package com.gu.mediaservice.lib.config

import org.scalatest.freespec.AnyFreeSpec
import org.scalatest.matchers.should.Matchers
import play.api.Configuration

class OrQueryConfigTest extends AnyFreeSpec with Matchers {

  private def load(entries: List[Map[String, Any]]): Seq[OrQueryConfig] =
    Configuration.from(Map("search" -> Map("orQueries" -> entries))).get[Seq[OrQueryConfig]]("search.orQueries")

  "The or query config loader" - {
    "loads valid entries in order, trimming clauses and defaulting the label to the name" in {
      load(List(
        Map("name" -> "chargeable", "label" -> "Chargeable", "clauses" -> List("category:chargeable", " category:agency ", "")),
        Map("name" -> "archives", "clauses" -> List("~\"archives/scotland\""))
      )) shouldBe Seq(
        OrQueryConfig("chargeable", "Chargeable", List("category:chargeable", "category:agency")),
        OrQueryConfig("archives", "archives", List("~\"archives/scotland\""))
      )
    }

    "skips invalid entries without failing the others" in {
      load(List(
        Map("name" -> "Bad,Name", "clauses" -> List("category:chargeable")),
        Map("name" -> "no-clauses", "clauses" -> List(" ")),
        Map("name" -> "missing-clauses"),
        Map("clauses" -> List("category:chargeable")),
        Map("name" -> "ok", "clauses" -> List("category:chargeable")),
        Map("name" -> "ok", "clauses" -> List("category:agency"))
      )) shouldBe Seq(OrQueryConfig("ok", "ok", List("category:chargeable")))
    }
  }
}
