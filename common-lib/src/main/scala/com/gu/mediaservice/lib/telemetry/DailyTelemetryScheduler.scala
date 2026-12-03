package com.gu.mediaservice.lib.telemetry

import com.gu.mediaservice.lib.auth.ApiAccessor
import com.gu.mediaservice.lib.aws.S3
import com.gu.mediaservice.lib.config.CommonConfig
import com.gu.mediaservice.lib.logging.GridLogging
import org.apache.pekko.actor.{Cancellable, Scheduler}
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request

import java.time.Instant
import scala.concurrent.duration._
import scala.concurrent.{ExecutionContext, Future}
import scala.util.control.NonFatal

class DailyTelemetryScheduler(bucket: String,
                              config: CommonConfig,
                              telemetry: Telemetry,
                              telemetrySecret: String,
                             )(implicit ec: ExecutionContext) extends GridLogging {

  private var cancellable: Option[Cancellable] = None

  val s3 = new S3(config)
  private val apiKeyTelemetry = new ApiKeyTelemetry(telemetry, telemetrySecret)
  def start(scheduler: Scheduler): Unit = {
    cancellable = Some(scheduler.scheduleAtFixedRate(Duration.Zero, 1.day)(() => {{
      logger.info("Running daily telemetry scheduler")
      Future {
        val apiData = fetchAll.values.toList
        logger.info(s"Sending telemetry for ${apiData.size} API keys")
        apiKeyTelemetry.send(apiData)
      }.recover {
        case NonFatal(e) => logger.error(s"Daily telemetry failed", e)
      }
    }}))
  }

  case class S3Entity(key: String, lastModified: Instant)

  import software.amazon.awssdk.services.s3.model.GetObjectTaggingRequest
  import scala.jdk.CollectionConverters._

  def objectTags(bucket: String, key: String): Map[String, String] =
    s3.client.getObjectTagging(
      GetObjectTaggingRequest.builder().bucket(bucket).key(key).build()
    ).tagSet().asScala.map(t => t.key() -> t.value()).toMap


  private def fetchAll: Map[String, ApiKeyData] = {
    val contents = s3.client.listObjectsV2(ListObjectsV2Request.builder().bucket(bucket).build())
      .contents().asScala.toList

    val s3Entity = contents.map( c => S3Entity(c.key(), c.lastModified()))

    s3Entity.flatMap(e => {
      s3.getObjectAsString(bucket, e.key).flatMap { k =>
        val tags = objectTags(bucket, e.key)

        val version = tags.getOrElse("schema", "v1")
        val ttl = tags.get("ttl")
        try {
          val accessor = ApiAccessor(k)
          Some(k -> ApiKeyData(accessor.identity, e.lastModified, version, ttl))
        } catch {
          case NonFatal(_) =>
            logger.error("Skipping invalid API key configuration in telemetry")
            None
        }
      }
    }).toMap
  }

  def stop(): Unit = cancellable.foreach(_.cancel())
}
