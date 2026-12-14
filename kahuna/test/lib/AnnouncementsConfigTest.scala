package lib

import java.time.LocalDate
import org.scalatest.freespec.AnyFreeSpec
import org.scalatest.matchers.should.Matchers
import play.api.Configuration
import play.api.libs.json.Json

class AnnouncementsConfigTest extends AnyFreeSpec with Matchers {
  private val today = LocalDate.parse("2026-12-08")

  "Simple announcement configuration" - {
    "adds a persistent information announcement alongside existing announcements" in {
      val configuration = Configuration.from(Map(
        "announcement.message" -> "Service update",
        "announcements" -> List(Map(
          "announceId" -> "existing",
          "description" -> "Existing announcement",
          "category" -> "warning",
          "lifespan" -> "session"
        ))
      ))
      val announcements = Announcement.fromConfiguration(configuration, today)

      announcements.map(_.announceId).head shouldBe "existing"
      val simple = announcements.last
      simple.announceId should startWith ("config-information-")
      simple.description shouldBe "Service update"
      simple.endDate shouldBe LocalDate.parse("2026-12-10")
      simple.category shouldBe "information"
      simple.lifespan shouldBe "persistent"
      simple.url shouldBe ""
      simple.urlText shouldBe ""
    }

    "does not add an announcement when the message is missing or blank" in {
      Announcement.fromConfiguration(Configuration.empty, today) shouldBe empty
      Announcement.fromConfiguration(Configuration.from(Map("announcement.message" -> "  ")), today) shouldBe empty
      Announcement.fromConfiguration(Configuration.from(Map("announcement.url" -> "https://example.com")), today) shouldBe empty
      Announcement.fromConfiguration(Configuration.from(Map(
        "announcement.message" -> "  ",
        "announcement.url" -> "https://example.com"
      )), today) shouldBe empty
    }

    "includes an optional URL with the configured link text" in {
      val configuration = Configuration.from(Map(
        "announcement.message" -> "Service update",
        "announcement.url" -> "https://example.com/details"
      ))
      val announcement = Announcement.fromConfiguration(configuration, today).head
      announcement.url shouldBe "https://example.com/details"
      announcement.urlText shouldBe "click for further details"
    }

    "omits a blank URL" in {
      val configuration = Configuration.from(Map(
        "announcement.message" -> "Service update",
        "announcement.url" -> "  "
      ))
      val announcement = Announcement.fromConfiguration(configuration, today).head
      announcement.url shouldBe ""
      announcement.urlText shouldBe ""
    }

    "uses a stable ID for the same text and a different ID for changed text" in {
      def id(message: String, date: LocalDate) =
        Announcement.fromConfiguration(Configuration.from(Map("announcement.message" -> message)), date).head.announceId

      id("First", today) shouldBe id("First", today.plusDays(1))
      id("First", today) should not be id("Second", today)
    }

    "safely embeds text containing a closing script tag in the page" in {
      val message = "</script><script>alert('test')</script>"
      val announcements = Announcement.fromConfiguration(Configuration.from(Map("announcement.message" -> message)), today)
      val json = Announcement.inlineJson(announcements)

      json should not include "</script>"
      (Json.parse(json)(0) \ "description").as[String] shouldBe message
    }
  }
}
