package lib

import play.api.{ConfigLoader, Configuration}
import play.api.libs.json._
import scala.jdk.CollectionConverters._
import scala.util.{Try, Success, Failure}
import java.time.{LocalDate, Period}
import java.nio.charset.StandardCharsets
import java.util.UUID

case class Announcement(
   announceId: String,
   description: String,
   endDate: LocalDate,
   url: String,
   urlText: String,
   category: String,
   lifespan: String
)

object Announcement {

  val announceCategory = Set("announcement", "information", "warning", "error", "success")
  val announceLifespan = Set("transient", "session", "persistent")

  implicit val writes: Writes[Announcement] = Json.writes[Announcement]

  def fromConfiguration(configuration: Configuration, today: LocalDate = LocalDate.now()): Seq[Announcement] = {
    val configured = configuration.getOptional[Seq[Announcement]]("announcements").getOrElse(Seq.empty)
    val simple = configuration.getOptional[String]("announcement.message")
      .filter(_.trim.nonEmpty)
      .map { description =>
        val id = UUID.nameUUIDFromBytes(description.getBytes(StandardCharsets.UTF_8))
        val url = configuration.getOptional[String]("announcement.url").filter(_.trim.nonEmpty)
        Announcement(s"config-information-$id", description, today.plusDays(2), url.getOrElse(""),
          url.map(_ => "click for further details").getOrElse(""), "information", "persistent")
      }
    configured ++ simple.toSeq
  }

  def inlineJson(announcements: Seq[Announcement]): String =
    Json.stringify(Json.toJson(announcements)).replace("<", "\\u003c")

  implicit val configLoader: ConfigLoader[Seq[Announcement]] = {
      ConfigLoader(_.getConfigList).map(
        _.asScala.toSeq.map(config => {

          val endDate = if (config.hasPath("endDate")) {
            val dte = Try(LocalDate.parse(config.getString("endDate")))
            dte match {
              case Success(value) => value
              case Failure(_) => LocalDate.now().plus(Period.ofYears(1))
            }
          } else {
            LocalDate.now().plus(Period.ofYears(1))
          }

          val announceUrl = if (config.hasPath("url")) {
            config.getString("url")
          } else ""

          val urlText = if (config.hasPath("urlText")) {
            config.getString("urlText")
          } else ""

          val category = if (announceCategory.contains(config.getString("category"))) {
            config.getString("category")
          } else "announcement" // the expected category applicationConf announcements

          val lifespan = if (announceLifespan.contains(config.getString("lifespan"))) {
            config.getString("lifespan")
          } else "persistent" // the expected lifespan for applicationConf announcements

          Announcement(config.getString("announceId"),
            config.getString("description"),
            endDate,
            announceUrl,
            urlText,
            category,
            lifespan
          )
        }))
  }

}
