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
                             )(implicit ec: ExecutionContext) extends GridLogging {

  private var cancellable: Option[Cancellable] = None

  val s3 = new S3(config)
  def start(scheduler: Scheduler): Unit = {
    cancellable = Some(scheduler.scheduleAtFixedRate(Duration.Zero, 1.day)(() => {{
      logger.info("Running daily telemetry scheduler")
      Future {
        val apiData = fetchAll.values.toList
        logger.info(s"Sending telemetry for ${apiData.size} API keys")
        sendTelemetry(apiData)
      }.recover {
        case NonFatal(e) => logger.error(s"Daily telemetry failed", e)
      }
    }}))
  }

  val dateCompare = (p: Instant, before: Long, after: Long) => Instant.now().minusSeconds(before * 24 * 60 * 60).isBefore(p) && Instant.now().minusSeconds(after * 24 * 60 * 60).isAfter(p)

  case class S3Entity(key: String, lastModified: Instant)

  case class ApiKeyData(identity: String, lastModified: Instant, version: String, ttl: Option[String])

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
      s3.getObjectAsString(bucket, e.key).map(k => k -> {
        val tags = objectTags(bucket, e.key)

        val version = tags.getOrElse("schema", "v1")
        val ttl = tags.get("ttl")
        val accessor = ApiAccessor(k)
        ApiKeyData(accessor.identity, e.lastModified, version, ttl)
      })
    }).toMap
  }

  private def sendTelemetry(apiKeyData: List[ApiKeyData]): Unit = {
    telemetry.sendTelemetryEvent(
      "GRID_API_KEYS",
      Map(
        "totalKeys" -> apiKeyData.size.toString,
        "v2Keys" -> apiKeyData.count(_.version == "v2").toString,
        "v1Keys" -> apiKeyData.count(_.version == "v1").toString,
        "0-30d" -> apiKeyData.count(d => dateCompare(d.lastModified, 0, 30)).toString,
        "30-365d" -> apiKeyData.count(d => dateCompare(d.lastModified, 30, 365)).toString,
        "365-730d" -> apiKeyData.count(d => dateCompare(d.lastModified, 365, 730)).toString,
        "730d+" -> apiKeyData.count(d => dateCompare(d.lastModified, 730, Long.MaxValue)).toString,
      )
    )
    apiKeyData.foreach(d => telemetry.sendTelemetryEvent(
      "GRID_API_KEY",
      Map(
        "identity" -> d.identity,
        "lastModified" -> d.lastModified.toString,
        "version" -> d.version,
        "ttl" -> d.ttl.getOrElse("none")
      )
    ))
  }
  def stop(): Unit = cancellable.foreach(_.cancel())
}
