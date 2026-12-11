package lib

import com.gu.contentapi.client.ScheduledExecutor
import com.gu.contentapi.client.model.ContentApiError
import com.gu.contentapi.client.model.v1.Content
import com.gu.crier.model.event.v1.{Event, EventPayload, EventType}
import com.gu.mediaservice.lib.logging.{GridLogging, LogMarker, MarkerMap}
import com.gu.mediaservice.model.usage.{PendingUsageStatus, PublishedUsageStatus}
import com.gu.thrift.serializer.ThriftDeserializer
import com.twitter.scrooge.ThriftStructCodec
import model.{UsageGroup, UsageGroupOps}
import org.joda.time.DateTime
import software.amazon.kinesis.exceptions.ShutdownException
import software.amazon.kinesis.leases.exceptions.InvalidStateException
import software.amazon.kinesis.lifecycle.events._
import software.amazon.kinesis.processor.ShardRecordProcessor
import software.amazon.kinesis.retrieval.KinesisClientRecord

import scalaz.std.list._
import scalaz.std.scalaFuture._
import scalaz.syntax.foldable._

import java.util.UUID
import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.duration.Duration
import scala.concurrent.{Await, Future}
import scala.jdk.CollectionConverters._
import scala.util.{Failure, Success, Try}

trait ContentContainer extends GridLogging {
  val content: Content
  val lastModified: DateTime
  val isReindex: Boolean

  private lazy val isEntirePieceTakenDown =
    content.fields.exists(fields => fields.firstPublicationDate.isDefined && fields.isLive.contains(false))

  def emitAsUsageGroup(
    usageRecorder: UsageGroupRecorder, usageGroupOps: UsageGroupOps
  )(implicit logMarker: LogMarker): Future[Unit] = {
    usageGroupOps.build(
      content,
      status = this match {
        case PreviewContentItem(_,_,_) => PendingUsageStatus
        case LiveContentItem(_,_,_) => PublishedUsageStatus
      },
      lastModified,
      isReindex
    ) match {
      case None =>
        logger.debug(logMarker, s"No fields in content of crier update for payload with content ID ${content.id}")
        Future.unit
      case Some(usageGroup) =>
        val groupingLogMarker = logMarker ++ Map("usageGroup" -> usageGroup.grouping)
        val recorded = usageRecorder.record(WithLogMarker(groupingLogMarker, usageGroup))

        if (this.isInstanceOf[PreviewContentItem] && isEntirePieceTakenDown) {
          recorded.flatMap { _ =>
            logger.info(groupingLogMarker, s"${usageGroup.grouping} is taken down so producing empty UsageGroup to ensure any 'published' DB records are marked as removed")
            usageRecorder.record(WithLogMarker(groupingLogMarker, usageGroup.copy(
              usages = Set.empty,
              maybeStatus = Some(PublishedUsageStatus)
            )))
          }
        } else {
          recorded
        }
    }
  }
}

case class LiveContentItem(content: Content, lastModified: DateTime, isReindex: Boolean = false) extends ContentContainer
case class PreviewContentItem(content: Content, lastModified: DateTime, isReindex: Boolean = false) extends ContentContainer

abstract class CrierEventProcessor(
  config: UsageConfig,
  usageGroupOps: UsageGroupOps,
  usageRecorder: UsageGroupRecorder
) extends ShardRecordProcessor with GridLogging {

  implicit val codec: ThriftStructCodec[Event] = Event

  val contentApiClient: UsageContentApiClient

  private var pendingRecords: List[KinesisClientRecord] = Nil

  override def initialize(initializationInput: InitializationInput): Unit = {
    logger.debug(s"Initialized an event processor for shard ${initializationInput.shardId}")
  }

  override def processRecords(processRecordsInput: ProcessRecordsInput): Unit = {
    val allRecords = pendingRecords ++ processRecordsInput.records.asScala
    if (allRecords.nonEmpty) {
      var remaining = allRecords
      val processing = allRecords.foldLeftM(()) { (_, record) =>
        ThriftDeserializer.deserialize(record.data).fold(
          { error =>
            logger.error("Failed to deserialize crier event", error)
            remaining = remaining.tail
            Future.unit
          },
          processEvent(_).map { _ =>
            remaining = remaining.tail
          }
        )
      }

      try {
        Await.result(processing, Duration.Inf)
        pendingRecords = Nil
      } catch {
        case e: Throwable =>
          pendingRecords = remaining
          throw e
      }

      val lastRecord = allRecords.last
      processRecordsInput.checkpointer.checkpoint(lastRecord.sequenceNumber(), lastRecord.subSequenceNumber())
    }
  }

  override def leaseLost(leaseLostInput: LeaseLostInput): Unit = {
    logger.debug("Lost lease, so stopping processing Crier")
  }

  override def shardEnded(shardEndedInput: ShardEndedInput): Unit = {
    if (pendingRecords.nonEmpty) {
      logger.warn(s"Skipping checkpoint on shard end with ${pendingRecords.size} unprocessed records")
    } else {
      try {
        shardEndedInput.checkpointer.checkpoint()
        logger.debug("Shard ended, so stopping processing Crier")
      } catch {
        case _: ShutdownException | _: InvalidStateException =>
          ()
      }
    }
  }

  override def shutdownRequested(shutdownRequestedInput: ShutdownRequestedInput): Unit = {
    if (pendingRecords.nonEmpty) {
      logger.warn(s"Skipping checkpoint on shutdown with ${pendingRecords.size} unprocessed records")
    } else {
      try {
        shutdownRequestedInput.checkpointer.checkpoint()
        logger.debug("Shutdown requested, so stopping processing Crier")
      } catch {
        case _: ShutdownException | _: InvalidStateException =>
          ()
      }
    }
  }

  def getContentItem(content: Content, time: DateTime): ContentContainer

  private def processEvent(event: Event): Future[Unit] = {
    implicit val logMarker: LogMarker = MarkerMap(
      "payloadId" -> event.payloadId,
      "requestId" -> UUID.randomUUID().toString
    )

    Try(new DateTime(event.dateTime)) match {
      case Failure(error) =>
        logger.error(logMarker, s"Failed to process event ${event.payloadId}", error)
        Future.unit
      case Success(dateTime) =>
        event.eventType match {
          case EventType.Update =>
            event.payload match {
              case Some(content: EventPayload.Content) =>
                getContentItem(content.content, dateTime)
                  .emitAsUsageGroup(usageRecorder, usageGroupOps)
              case _ =>
                logger.warn(logMarker, s"Received crier update for ${event.payloadId} without payload")
                Future.unit
            }
          case EventType.Delete =>
            Future.unit
          case EventType.RetrievableUpdate =>
            event.payload match {
              case Some(retrievableContent: EventPayload.RetrievableContent) =>
                val capiUrl = retrievableContent.retrievableContent.capiUrl
                val query = contentApiClient.usageQuery(retrievableContent.retrievableContent.id)

                logger.info(logMarker, s"retrieving content event at $capiUrl parsed to id ${query.toString}")

                contentApiClient.getResponse(query).transformWith {
                  case Success(response) =>
                    response.content match {
                      case Some(content) =>
                        getContentItem(content, dateTime)
                          .emitAsUsageGroup(usageRecorder, usageGroupOps)
                      case _ =>
                        logger.debug(
                          logMarker,
                          s"Received retrievable update for ${retrievableContent.retrievableContent.id} without content"
                        )
                        Future.unit
                    }
                  case Failure(e: ContentApiError) =>
                    logger.error(logMarker, s"CAPI error when fetching content update for ${event.payloadId}: ${e.httpStatus} ${e.httpMessage} ${e.errorResponse}", e)
                    Future.unit
                  case Failure(e) =>
                    logger.error(logMarker, s"Failed to fetch or process content update for ${event.payloadId}", e)
                    Future.unit
                }
              case _ =>
                logger.warn(logMarker, s"Received crier update for ${event.payloadId} without payload")
                Future.unit
            }
          case _ =>
            logger.warn(logMarker, s"Unsupported event type $EventType")
            Future.unit
        }
    }
  }
}

private class CrierLiveEventProcessor(
  config: UsageConfig,
  usageGroupOps: UsageGroupOps,
  usageRecorder: UsageGroupRecorder
) extends CrierEventProcessor(config, usageGroupOps, usageRecorder) {

  def getContentItem(content: Content, date: DateTime): ContentContainer = LiveContentItem(content, date)

  override val contentApiClient: LiveContentApi = new LiveContentApi(config)(ScheduledExecutor())
}

private class CrierPreviewEventProcessor(
  config: UsageConfig,
  usageGroupOps: UsageGroupOps,
  usageRecorder: UsageGroupRecorder
) extends CrierEventProcessor(config, usageGroupOps, usageRecorder) {

  def getContentItem(content: Content, date: DateTime): ContentContainer = PreviewContentItem(content, date)

  override val contentApiClient: PreviewContentApi = new PreviewContentApi(config)(ScheduledExecutor())
}
