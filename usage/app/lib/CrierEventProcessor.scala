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

import java.util.UUID
import scala.annotation.tailrec
import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.duration._
import scala.concurrent.{Await, Future}
import scala.jdk.CollectionConverters._
import scala.util.{Failure, Success, Try}
import scala.util.control.NonFatal

trait ContentContainer extends GridLogging {
  val content: Content
  val lastModified: DateTime
  val isReindex: Boolean

  private lazy val isEntirePieceTakenDown =
    content.fields.exists(fields => fields.firstPublicationDate.isDefined && fields.isLive.contains(false))

  def emitAsUsageGroup(
    usageRecorder: UsageGroupRecorder, usageGroupOps: UsageGroupOps
  )(implicit logMarker: LogMarker): Future[Unit] = {
    Try(usageGroupOps.build(
      content,
      status = this match {
        case PreviewContentItem(_,_,_) => PendingUsageStatus
        case LiveContentItem(_,_,_) => PublishedUsageStatus
      },
      lastModified,
      isReindex
    )) match {
      case Failure(error) =>
        logger.error(logMarker, s"Failed to build usage group for content ID ${content.id}", error)
        Future.unit
      case Success(None) =>
        logger.debug(logMarker, s"No fields in content of crier update for payload with content ID ${content.id}")
        Future.unit
      case Success(Some(usageGroup)) =>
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
  usageRecorder: UsageGroupRecorder,
  isStopping: () => Boolean = () => false
) extends ShardRecordProcessor with GridLogging {

  implicit val codec: ThriftStructCodec[Event] = Event

  val contentApiClient: UsageContentApiClient

  override def initialize(initializationInput: InitializationInput): Unit = {
    logger.debug(s"Initialized an event processor for shard ${initializationInput.shardId}")
  }

  override def processRecords(processRecordsInput: ProcessRecordsInput): Unit = {
    val records = processRecordsInput.records.asScala

    @tailrec
    def deliverWithRetry(event: Event, retryDelayMs: Long): Unit =
      if (!isStopping()) {
        Try(Await.result(processEvent(event), 30.seconds)) match {
          case Success(_) => ()
          case Failure(error) if NonFatal(error) =>
            logger.error(s"Failed to process crier event ${event.payloadId}; retrying", error)
            if (!isStopping()) {
              Thread.sleep(retryDelayMs)
              deliverWithRetry(event, (retryDelayMs * 2).min(5000L))
            }
          case Failure(fatal) => throw fatal
        }
      }

    def processRecord(record: KinesisClientRecord): Unit =
      ThriftDeserializer.deserialize(record.data).fold(
        error => logger.error("Failed to deserialize crier event", error),
        event => deliverWithRetry(event, 100L)
      )

    @tailrec
    def processBatch(remaining: List[KinesisClientRecord]): Unit = remaining match {
      case _ if isStopping() => ()
      case Nil =>
        records.lastOption.foreach { lastRecord =>
          processRecordsInput.checkpointer.checkpoint(lastRecord.sequenceNumber(), lastRecord.subSequenceNumber())
        }
      case head :: tail =>
        processRecord(head)
        processBatch(tail)
    }

    processBatch(records.toList)
  }

  override def leaseLost(leaseLostInput: LeaseLostInput): Unit = {
    logger.debug("Lost lease, so stopping processing Crier")
  }

  override def shardEnded(shardEndedInput: ShardEndedInput): Unit = {
    try {
      shardEndedInput.checkpointer.checkpoint()
      logger.debug("Shard ended, so stopping processing Crier")
    } catch {
      case _: ShutdownException | _: InvalidStateException =>
        ()
    }
  }

  override def shutdownRequested(shutdownRequestedInput: ShutdownRequestedInput): Unit = {
    if (!isStopping()) {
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

    Try(new DateTime(event.dateTime)).fold(
      error => {
        logger.error(logMarker, s"Failed to process event ${event.payloadId}", error)
        Future.unit
      },
      dateTime =>
        (event.eventType, event.payload) match {
          case (EventType.Update, Some(content: EventPayload.Content)) =>
            getContentItem(content.content, dateTime)
              .emitAsUsageGroup(usageRecorder, usageGroupOps)
          case (EventType.RetrievableUpdate, Some(retrievableContent: EventPayload.RetrievableContent)) =>
            processRetrievableUpdate(event.payloadId, retrievableContent.retrievableContent, dateTime)
          case (EventType.Update | EventType.RetrievableUpdate, _) =>
            logger.warn(logMarker, s"Received crier update for ${event.payloadId} without payload")
            Future.unit
          case (EventType.Delete, _) =>
            Future.unit
          case (eventType, _) =>
            logger.warn(logMarker, s"Unsupported event type $eventType")
            Future.unit
        }
    )
  }

  private def processRetrievableUpdate(
    payloadId: String,
    retrievableContent: com.gu.crier.model.event.v1.RetrievableContent,
    dateTime: DateTime
  )(implicit logMarker: LogMarker): Future[Unit] = {
    val query = contentApiClient.usageQuery(retrievableContent.id)
    logger.info(logMarker, s"retrieving content event at ${retrievableContent.capiUrl} parsed to id ${query.toString}")

    contentApiClient.getResponse(query).transformWith {
      case Success(response) =>
        response.content.fold {
          logger.debug(logMarker, s"Received retrievable update for ${retrievableContent.id} without content")
          Future.unit
        } { content =>
          getContentItem(content, dateTime).emitAsUsageGroup(usageRecorder, usageGroupOps)
        }
      case Failure(e: ContentApiError) =>
        logger.error(logMarker, s"CAPI error when fetching content update for $payloadId: ${e.httpStatus} ${e.httpMessage} ${e.errorResponse}", e)
        Future.unit
      case Failure(e) =>
        logger.error(logMarker, s"Failed to fetch or process content update for $payloadId", e)
        Future.unit
    }
  }
}

private class CrierLiveEventProcessor(
  config: UsageConfig,
  usageGroupOps: UsageGroupOps,
  usageRecorder: UsageGroupRecorder,
  isStopping: () => Boolean = () => false
) extends CrierEventProcessor(config, usageGroupOps, usageRecorder, isStopping) {

  def getContentItem(content: Content, date: DateTime): ContentContainer = LiveContentItem(content, date)

  override val contentApiClient: LiveContentApi = new LiveContentApi(config)(ScheduledExecutor())
}

private class CrierPreviewEventProcessor(
  config: UsageConfig,
  usageGroupOps: UsageGroupOps,
  usageRecorder: UsageGroupRecorder,
  isStopping: () => Boolean = () => false
) extends CrierEventProcessor(config, usageGroupOps, usageRecorder, isStopping) {

  def getContentItem(content: Content, date: DateTime): ContentContainer = PreviewContentItem(content, date)

  override val contentApiClient: PreviewContentApi = new PreviewContentApi(config)(ScheduledExecutor())
}
