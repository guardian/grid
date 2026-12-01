package com.gu.mediaservice.lib.telemetry

import java.time.Instant

case class ApiKeyData(identity: String, lastModified: Instant, version: String, ttl: Option[String])

class ApiKeyTelemetry(telemetry: Telemetry) {
  def send(apiKeyData: List[ApiKeyData]): Unit = {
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
      ),
      "grid"
    )
    apiKeyData.foreach(d => telemetry.sendTelemetryEvent(
      "GRID_API_KEY",
      Map(
        "identity" -> d.identity,
        "lastModified" -> d.lastModified.toString,
        "version" -> d.version,
        "ttl" -> d.ttl.getOrElse("none")
      ),
      "grid"
    ))
  }

  private val dateCompare = (p: Instant, before: Long, after: Long) =>
    Instant.now().minusSeconds(before * 24 * 60 * 60).isBefore(p) &&
      Instant.now().minusSeconds(after * 24 * 60 * 60).isAfter(p)
}
