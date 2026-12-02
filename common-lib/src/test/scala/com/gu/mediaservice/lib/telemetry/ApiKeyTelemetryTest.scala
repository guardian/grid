package com.gu.mediaservice.lib.telemetry

import com.gu.mediaservice.auth.Permissions
import com.gu.mediaservice.lib.auth.{Developer, PermissionTier}
import com.gu.permissions.PermissionDefinition
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.{eq => eqTo}
import org.mockito.Mockito.verify
import org.scalatest.funspec.AnyFunSpec
import org.scalatest.matchers.should.Matchers
import org.scalatestplus.mockito.MockitoSugar

import java.time.Instant

class ApiKeyTelemetryTest extends AnyFunSpec with Matchers with MockitoSugar {
  private val apiKey = ApiKeyData("sample-name", Instant.EPOCH, "v2", Some("1"), Some(Developer), PermissionTier(Permissions.EditMetadata :: Nil))

  private def tagsFor(secret: String, data: ApiKeyData = apiKey): Map[String, String] = {
    val telemetry = mock[Telemetry]
    new ApiKeyTelemetry(telemetry, secret).send(List(data))
    val tags = ArgumentCaptor.forClass(classOf[Map[String, String]])
    verify(telemetry).sendTelemetryEvent(eqTo("GRID_API_KEY"), tags.capture(), eqTo("grid"))
    tags.getValue
  }

  describe("API key telemetry") {
    it("sends a domain-separated HMAC instead of the name") {
      tagsFor("test-secret") shouldBe Map(
        "keyId" -> "db0648cec2d55705da20584c277030a94cb6a5e652edb797f36bb692675342ff",
        "lastModified" -> Instant.EPOCH.toString,
        "version" -> "v2",
        "ttl" -> "1",
        "principalType" -> "Developer",
        "tier" -> "permissioned(edit_metadata)"
      )
    }

    it("keeps identifiers stable for the same secret and changes them after rotation") {
      val original = tagsFor("test-secret")("keyId")
      tagsFor("test-secret")("keyId") shouldBe original
      tagsFor("other-secret")("keyId") should not be original
      tagsFor("test-secret", apiKey.copy(identity = "other-name"))("keyId") should not be original
    }

    it("rejects an empty telemetry secret") {
      intercept[IllegalArgumentException] {
        new ApiKeyTelemetry(mock[Telemetry], "")
      }
    }
  }
}
