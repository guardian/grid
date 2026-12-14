package com.gu.mediaservice.lib.telemetry

import com.gu.mediaservice.lib.auth.ApiAccessor

import java.time.Instant

case class ApiKeyData(apiAccessor: ApiAccessor, lastModified: Instant, version: String, ttl: Option[String])
class ApiKeyTelemetry(telemetry: Telemetry, telemetrySecret: String) {
  require(telemetrySecret.nonEmpty, "Telemetry secret must not be empty")

  def send(apiKeyData: List[ApiKeyData]): Unit = {
    apiKeyData.foreach(d => telemetry.sendTelemetryEvent(
      "GRID_API_KEY",
      Map(
        "identity" -> d.apiAccessor.identity,
        "lastModified" -> d.lastModified.toString,
        "version" -> d.version,
        "ttl" -> d.ttl.getOrElse("none"),
        "tier" -> d.apiAccessor.tier.toString,
        "principalType" -> d.apiAccessor.principalType.map(_.toString).getOrElse("unknown"),
      ),
      "grid"
    ))
  }
}
