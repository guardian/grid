package com.gu.mediaservice.scripts.key

import com.gu.mediaservice.lib.auth.{Administrator, ApiAccessor, ApiKeyConfig, Day, Developer, Internal, Machine, ReadOnly, Syndication, Week}
import org.scalatest.funsuite.AnyFunSuite
import org.scalatest.matchers.should.Matchers
import play.api.libs.json.Json

class KeyArgsTest extends AnyFunSuite with Matchers {
  test("defaults to a read-only developer key") {
    KeyArgs.parse(Array("--name=test")) shouldBe Right(KeyArgs("test", Developer, ReadOnly, None))
  }

  test("accepts each tier case-insensitively and preserves type and expiry") {
    List("readonly" -> ReadOnly, "INTERNAL" -> Internal, "syndication" -> Syndication, "administrator" -> Administrator)
      .foreach { case (name, tier) =>
        val parsed = KeyArgs.parse(Array("--name=test", "--type=machine", s"--tier=$name", "--expiry=week"))
        parsed shouldBe Right(KeyArgs("test", Machine, tier, Some(Week)))
        val config = ApiKeyConfig("test", tier, Machine, Some(Week))
        val accessor = ApiAccessor(Json.stringify(Json.toJson(config)))
        accessor.tier shouldBe tier
        accessor.version shouldBe 2
        accessor.expiresAt shouldBe config.expiresAt
      }
  }

  test("rejects unknown tiers and obsolete permissions rather than silently changing access") {
    KeyArgs.parse(Array("--name=test", "--tier=admin")).swap.toOption.get should include ("unknown --tier")
    KeyArgs.parse(Array("--name=test", "--permissions=delete_image")).swap.toOption.get should include ("--permissions is no longer supported")
    KeyArgs.parse(Array("--name=test", "--tiers=administrator")).swap.toOption.get should include ("unknown option")
  }

  test("validates name, type, expiry and duplicate options") {
    KeyArgs.parse(Array("--name=")).isLeft shouldBe true
    KeyArgs.parse(Array("--name=test", "--type=other")).isLeft shouldBe true
    KeyArgs.parse(Array("--name=test", "--expiry=other")).isLeft shouldBe true
    KeyArgs.parse(Array("--name=test", "--tier=readonly", "--tier=administrator")).isLeft shouldBe true
    KeyArgs.parse(Array("--name=test", "--expiry=day")) shouldBe Right(KeyArgs("test", Developer, ReadOnly, Some(Day)))
  }
}
