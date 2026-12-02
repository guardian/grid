package com.gu.mediaservice.lib.telemetry

import com.gu.mediaservice.lib.auth.PrincipalType

import java.time.Instant
import java.nio.charset.StandardCharsets.UTF_8
import java.util.HexFormat
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import com.gu.mediaservice.lib.auth.Tier

case class ApiKeyData(identity: String, lastModified: Instant, version: String, ttl: Option[String], principalType: Option[PrincipalType], description: Option[String], tier: Tier)

class ApiKeyTelemetry(telemetry: Telemetry, identitySecret: String) {
  require(identitySecret.nonEmpty, "Telemetry identity secret must not be empty")

  private val identityKey = new SecretKeySpec(identitySecret.getBytes(UTF_8), "HmacSHA256")

  private def keyId(identity: String): String = {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(identityKey)
    HexFormat.of().formatHex(mac.doFinal(identity.getBytes(UTF_8)))
  }

  def send(apiKeyData: List[ApiKeyData]): Unit = {
    apiKeyData.foreach(d => telemetry.sendTelemetryEvent(
      "GRID_API_KEY",
      Map(
        "keyId" -> keyId(d.identity),
        "lastModified" -> d.lastModified.toString,
        "version" -> d.version,
        "ttl" -> d.ttl.getOrElse("none"),
        "principalType" -> d.principalType.map(_.toString).getOrElse("unknown"),
        "description" -> d.description.getOrElse("none"),
        "tier" -> Tier.toString(d.tier)
      ),
      "grid"
    ))
  }
}
