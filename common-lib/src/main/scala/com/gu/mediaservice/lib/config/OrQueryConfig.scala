package com.gu.mediaservice.lib.config

import com.typesafe.config.Config
import com.typesafe.scalalogging.StrictLogging
import play.api.ConfigLoader
import play.api.libs.json._

import scala.jdk.CollectionConverters._
import scala.util.{Failure, Success, Try}

/**
  * A named, pre-defined set of search clauses that are combined with OR and then ANDed with the
  * user's query, selected on the search API via `orQuery=<name>`.
  * Each clause uses the normal search query syntax (e.g. `category:chargeable`, `~"some/collection"`).
  */
case class OrQueryConfig(name: String, label: String, clauses: List[String])

object OrQueryConfig extends StrictLogging {
  // Names are used as comma-separated values in the orQuery URL parameter, so must not contain commas
  private val ValidName = "^[a-z0-9][a-z0-9-]*$".r

  implicit val writes: Writes[OrQueryConfig] = Json.writes[OrQueryConfig]

  // Invalid entries are logged and skipped rather than failing startup
  implicit val configLoader: ConfigLoader[Seq[OrQueryConfig]] =
    ConfigLoader(_.getConfigList).map(configs => fromConfigs(configs.asScala.toSeq))

  private def fromConfigs(configs: Seq[Config]): Seq[OrQueryConfig] = {
    val parsed = configs.zipWithIndex.flatMap { case (config, index) =>
      fromConfig(config) match {
        case Success(orQuery) => Some(orQuery)
        case Failure(e) =>
          logger.warn(s"Skipping invalid search.orQueries entry at index $index: ${e.getMessage}")
          None
      }
    }

    parsed.foldLeft(Vector.empty[OrQueryConfig]) { (acc, orQuery) =>
      if (acc.exists(_.name == orQuery.name)) {
        logger.warn(s"Skipping duplicate search.orQueries entry '${orQuery.name}'")
        acc
      } else acc :+ orQuery
    }
  }

  private def fromConfig(config: Config): Try[OrQueryConfig] = Try {
    val name = config.getString("name").trim
    val label = if (config.hasPath("label")) config.getString("label").trim else ""
    val clauses = config.getStringList("clauses").asScala.toList.map(_.trim).filter(_.nonEmpty)
    (name, label, clauses)
  }.flatMap {
    case (name, _, _) if ValidName.findFirstIn(name).isEmpty =>
      Failure(new IllegalArgumentException(s"name '$name' must contain only lowercase letters, digits and hyphens"))
    case (name, _, Nil) =>
      Failure(new IllegalArgumentException(s"'$name' has no clauses"))
    case (name, label, clauses) =>
      Success(OrQueryConfig(name, if (label.isEmpty) name else label, clauses))
  }
}
