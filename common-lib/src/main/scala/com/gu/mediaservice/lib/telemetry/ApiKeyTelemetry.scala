package com.gu.mediaservice.lib.telemetry

import java.time.Instant

case class ApiKeyData(identity: String, lastModified: Instant, version: String, ttl: Option[String])

class ApiKeyTelemetry(telemetry: Telemetry) {
  def send(apiKeyData: List[ApiKeyData]): Unit = {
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
}
