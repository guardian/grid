package com.gu.mediaservice.lib.auth

import org.scalatest.funsuite.AnyFunSuiteLike
import org.scalatest.matchers.should.Matchers
import play.api.libs.json.Json

class ApiKeyConfigTest extends AnyFunSuiteLike with Matchers {

  test("V2 configurations serialize and round-trip each access tier without permissions") {
    List(Administrator, Internal, ReadOnly, Syndication).foreach { tier =>
      val config = ApiKeyConfig("test", tier, None, Machine)
      val json = Json.toJson(config)
      (json \ "tier").as[String] shouldEqual tier.toString.toLowerCase(java.util.Locale.ROOT)
      (json \ "permissions").toOption shouldBe None
      json.as[ApiKeyConfig] shouldEqual config
    }
  }

  test("missing V2 tier defaults to read-only") {
    val json = Json.parse("""{"name":"test","principalType":"Machine"}""")
    json.as[ApiKeyConfig].tier shouldEqual ReadOnly
  }

  test("rejects V2 configurations containing permissions, regardless of value or tier") {
    List(
      """{"name":"test","principalType":"Machine","permissions":["delete_image"]}""",
      """{"name":"test","principalType":"Machine","permissions":[]}""",
      """{"name":"test","principalType":"Machine","permissions":null}""",
      """{"name":"test","principalType":"Machine","tier":"internal","permissions":[]}"""
    ).foreach { content =>
      Json.parse(content).validate[ApiKeyConfig].isError shouldBe true
    }
  }

  test("developer keys default to a one-day expiry when no expiryDays is given") {
    ApiKeyConfig.resolveExpiry(None, Developer) shouldEqual Some(Day)
  }

  test("machine keys have no expiry when no expiryDays is given") {
    ApiKeyConfig.resolveExpiry(None, Machine) shouldEqual None
  }

  test("an explicit expiryDays is honoured for developer keys") {
    ApiKeyConfig.resolveExpiry(Some(Week), Developer) shouldEqual Some(Week)
  }

  test("an explicit expiryDays is honoured for machine keys") {
    ApiKeyConfig.resolveExpiry(Some(Week), Machine) shouldEqual Some(Week)
  }
}
