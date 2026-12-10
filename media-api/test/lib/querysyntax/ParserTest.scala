package lib.querysyntax

import com.gu.mediaservice.lib.ImageFields
import org.joda.time.{DateTime, DateTimeUtils, DateTimeZone}
import org.scalatest.BeforeAndAfter
import org.scalatest.funspec.AnyFunSpec
import org.scalatest.matchers.should.Matchers

class ParserTest extends AnyFunSpec with Matchers with BeforeAndAfter with ImageFields {
  val creditField     = SingleField(getFieldPath("credit"))
  val bylineField     = SingleField(getFieldPath("byline"))
  val labelsField     = SingleField(getFieldPath("labels"))
  val uploadTimeField = SingleField(getFieldPath("uploadTime"))

  val standardNegations = List(
    Negation(Match(IsField,IsValue("deleted"))),
    NegationNested(Nested(SingleField("usages"), SingleField("usages.status"), Phrase("replaced")))
  )

  it("should parse persisted reason filters") {
    Parser.run("persisted:exports") should be (
      List(Match(SingleField("persisted"), Words("exports"))) ++ standardNegations
    )
  }

  it("preserves the order of a long list of query conditions during normalization") {
    val conditions = List.tabulate(50000)(index => Match(labelsField, Words(s"label-$index")))

    Parser.normalise(conditions) shouldBe conditions
  }

  describe("default exclusions") {
    val replacedUsage = Nested(SingleField("usages"), SingleField("usages.status"), Phrase("replaced"))

    Seq("replaced", "\"replaced\"", "'replaced'").foreach { value =>
      it(s"does not exclude replaced usages when explicitly requested as $value") {
        Parser.run(s"usages@status:$value") shouldBe List(replacedUsage, standardNegations.head)
      }

      it(s"does not duplicate an explicit replaced exclusion written as $value") {
        Parser.run(s"-usages@status:$value") shouldBe List(NegationNested(replacedUsage), standardNegations.head)
      }
    }

    Seq(
      "description:\"usages@status:replaced\"",
      "-description:\"usages@status:replaced\"",
      "usages@reference:\"usages@status:replaced\"",
      "-usages@status:replacedx"
    ).foreach { queryText =>
      it(s"retains replaced suppression for literal text or a different value: $queryText") {
        Parser.run(queryText) shouldBe Parser.parse(queryText) ++ standardNegations
      }
    }

    it("preserves the case-sensitive replaced status value") {
      Parser.run("usages@status:Replaced") shouldBe List(
        Nested(SingleField("usages"), SingleField("usages.status"), Phrase("Replaced"))
      ) ++ standardNegations
    }

    it("adds both defaults to empty and whitespace-only queries") {
      Parser.run("") shouldBe standardNegations
      Parser.run("   ") shouldBe standardNegations
    }

    it("preserves explicit deleted inclusion and exclusion") {
      Seq("is:deleted", "-is:deleted", "is:\"deleted\"", "-is:\"deleted\"").foreach { queryText =>
        Parser.run(queryText) shouldBe Parser.parse(queryText) ++ List(standardNegations(1))
      }
    }

    it("retains deleted suppression when is:deleted appears only as literal text") {
      Seq("cats \"is:deleted\"", "description:\"is:deleted\"").foreach { queryText =>
        Parser.run(queryText) shouldBe Parser.parse(queryText) ++ standardNegations
      }
    }

    it("detects only a positive deleted filter for uploader scoping") {
      Parser.explicitlyIncludesDeleted(Parser.run("is:deleted")) shouldBe true
      Parser.explicitlyIncludesDeleted(Parser.run("-is:deleted")) shouldBe false
      Parser.explicitlyIncludesDeleted(Parser.run("cats \"is:deleted\"")) shouldBe false
    }

    it("distinguishes malformed input from valid empty queries") {
      Parser.parseResult("first\tsecond") shouldBe Left("Invalid query syntax")
      Parser.runResult("first\tsecond") shouldBe Left("Invalid query syntax")
      Parser.runResult("-is:deleted\t") shouldBe Left("Invalid query syntax")
      Parser.runResult("   ") shouldBe Right(standardNegations)
      intercept[InvalidQuery](Parser.run("first\tsecond"))
    }
  }

  describe("text") {
    it("should match single terms") {
      Parser.run("cats") should be (List(Match(AnyField, Words("cats"))) ++ standardNegations)
    }

    it("should match single terms with accents") {
      Parser.run("séb") should be (List(Match(AnyField,Words("séb"))) ++ standardNegations)
    }
    it("should match single terms with curly apostrophe") {
      Parser.run("l’apostrophe") should be (List(Match(AnyField, Words("l’apostrophe"))) ++ standardNegations)
    }

    it("should ignore surrounding whitespace") {
      Parser.run(" cats ") should be (List(Match(AnyField, Words("cats"))) ++ standardNegations)
    }

    it("should match multiple terms") {
      Parser.run("cats dogs") should be (List(Match(AnyField, Words("cats dogs"))) ++ standardNegations)
    }

    it("should match multiple terms separated by multiple whitespace") {
      Parser.run("cats  dogs") should be (List(Match(AnyField, Words("cats dogs"))) ++ standardNegations)
    }

    it("should match multiple terms including 'in'") {
      Parser.run("cats in dogs") should be (List(Match(AnyField, Words("cats in dogs"))) ++ standardNegations)
    }

    it("should match multiple terms including 'by'") {
      Parser.run("cats by dogs") should be (List(Match(AnyField, Words("cats by dogs"))) ++ standardNegations)
    }

    it("should match multiple terms including apostrophes") {
      Parser.run("it's a cat") should be (List(Match(AnyField, Words("it's a cat"))) ++ standardNegations)
    }

    it("should match multiple terms including commas") {
      Parser.run("cats, dogs") should be (List(Match(AnyField, Words("cats, dogs"))) ++ standardNegations)
    }

    it("should match multiple terms including single double quotes") {
      Parser.run("5\" cats") should be (List(Match(AnyField, Words("5\" cats"))) ++ standardNegations)
    }

    // it("should match multiple terms including '#' character") {
    //   // FIXME: gets caught as label; exclude numeric?
    //   Parser.run("the #1 cat") should be (List(Match(AnyField, Words("the")), Match(AnyField, Words("#1")), Match(AnyField, Words("cat"))))
    // }

    it("should match a quoted phrase") {
      Parser.run(""""cats dogs"""") should be (List(Match(AnyField, Phrase("cats dogs"))) ++ standardNegations)
    }

    it("should match faceted terms") {
      Parser.run("credit:cats") should be (List(Match(creditField, Words("cats"))) ++ standardNegations)
    }

    it("should match multiple faceted terms on the same facet") {
      Parser.run("label:cats label:dogs") should be (List(
        Match(labelsField, Words("cats")),
        Match(labelsField, Words("dogs")),
        ) ++ standardNegations)
    }

    it("should match multiple faceted terms on different facets") {
      Parser.run("credit:cats label:dogs") should be (List(
        Match(creditField, Words("cats")),
        Match(labelsField, Words("dogs")),
        ) ++ standardNegations)
    }
  }


  describe("date") {

    describe("exact") {

      it("should match year") {
        Parser.run("date:2014") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-12-31T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match month, quoted") {
        Parser.run("""date:"january 2014"""") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-31T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match month, with dot") {
        Parser.run("date:january.2014") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-31T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match human date, quoted") {
        Parser.run("""date:"1 january 2014"""") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match human date, with dot") {
        Parser.run("date:1.january.2014") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match human date, with dot and capitals") {
        Parser.run("date:1.January.2014") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match date with slashes") {
        Parser.run("date:1/1/2014") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match date with slashes and zero-padding") {
        Parser.run("date:01/01/2014") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match date") {
        Parser.run("date:2014-01-01") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      // TODO: date:"1st january 2014"

    }


    describe("relative") {
      // Mock current time so we can assert based on the fake "now"
      before {
        val earlyMillenium = new DateTime("2000-01-02T03:04:05Z")
        DateTimeUtils.setCurrentMillisFixed(earlyMillenium.getMillis)
      }

      after {
        DateTimeUtils.setCurrentMillisSystem()
      }

      it("should match today") {
        Parser.run("date:today") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2000-01-02T00:00:00.000Z"),
              new DateTime("2000-01-02T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match yesterday") {
        Parser.run("date:yesterday") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2000-01-01T00:00:00.000Z"),
              new DateTime("2000-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      // TODO: date:"last week"
      // TODO: date:last.week
      // TODO: date:last.three.hours
      // TODO: date:two.days.ago (?)
      // TODO: date:2.days.ago (?)

      // TODO: date:2.january (this year)
    }

    describe("nested usage") {
      Seq(
        "section" -> List("usages.printUsageMetadata.sectionCode", "usages.printUsageMetadata.sectionName"),
        "publication" -> List("usages.printUsageMetadata.publicationName", "usages.printUsageMetadata.publicationCode")
      ).foreach { case (field, paths) =>
        it(s"resolves usages@$field to its print metadata fields") {
          Parser.parse(s"usages@$field:\"Morning Name\"") shouldBe List(
            Nested(SingleField("usages"), MultipleField(paths), Phrase("Morning Name"))
          )
        }

        it(s"resolves negative usages@$field to the same print metadata fields") {
          Parser.parse(s"-usages@$field:\"Morning Name\"") shouldBe List(
            NegationNested(Nested(SingleField("usages"), MultipleField(paths), Phrase("Morning Name")))
          )
        }
      }

      it("leaves ordinary section and publication fields unchanged") {
        Parser.parse("section:SEC1 publication:PUB1") shouldBe List(
          Match(MultipleField(List("sectionId", "sectionCode")), Words("SEC1")),
          Match(MultipleField(List("publicationName", "publicationCode")), Words("PUB1"))
        )
      }

      it("should match nested usage status query") {
        Parser.run("usages@status:pending") should be (List(
          Nested(
            SingleField("usages"),
            SingleField("usages.status"),
            Phrase("pending")
          ),
          ) ++ standardNegations
        )
      }

      it("should match nested usage reference query") {
        Parser.run("usages@reference:foo") should be (List(
          Nested(
            SingleField("usages"),
            MultipleField(List(
              "usages.references.uri",
              "usages.references.name"
            )),
            Phrase("foo")
          ),
          ) ++ standardNegations
        )
      }

      it("should match nested usage reference query with url supplied") {
        Parser.run("usages@reference:https://generic.cms/1234") should be (List(
          Nested(
            SingleField("usages"),
            MultipleField(List(
              "usages.references.uri",
              "usages.references.name"
            )),
            Phrase("https://generic.cms/1234")
          ),
          ) ++ standardNegations
        )
      }
    }

    describe("date constraint") {

      val cutoff = new DateTime("2000-01-01T14:30:45.123Z").withZone(DateTimeZone.UTC)
      val tomorrow = new DateTime("2000-01-03T00:00:00Z")

      Seq(
        "2000-01-01T14:30:45.123Z" -> cutoff,
        "2000-01-01T15:30:45.123+01:00" -> cutoff,
        "2000-01-01T14:30:45Z" -> cutoff.withMillisOfSecond(0)
      ).foreach { case (value, expected) =>
        Seq("date" -> "uploadTime", "uploaded" -> "uploadTime", "taken" -> "dateTaken", "usages@added" -> "dateAdded").foreach {
          case (key, field) =>
            Seq(">" -> DateRange(expected, tomorrow), "<" -> DateRange(new DateTime(0L), expected)).foreach {
              case (operator, range) =>
                Seq(value, s"\"$value\"").foreach { input =>
                  it(s"should parse $key $operator $input as an instant") {
                    val nested = key.startsWith("usages@")
                    val query = if (nested) s"usages@${operator}added:$input" else s"$operator$key:$input"
                    val condition = if (nested) Nested(SingleField("usages"), SingleField(field), range)
                      else Match(SingleField(field), range)
                    Parser.run(query) shouldBe List(condition) ++ standardNegations
                  }
                }
            }
        }
      }

      it("should preserve timestamp precision in negated comparisons") {
        Parser.run("""->taken:"2000-01-01T14:30:45.123Z"""") shouldBe
          List(Negation(Match(SingleField("dateTaken"), DateRange(cutoff, tomorrow)))) ++ standardNegations
        Parser.run("""-usages@<added:"2000-01-01T14:30:45.123Z"""") shouldBe
          List(NegationNested(Nested(SingleField("usages"), SingleField("dateAdded"), DateRange(new DateTime(0L), cutoff)))) ++ standardNegations
      }

      Seq("2.hours" -> 7200000L, "30.minutes" -> 1800000L, "1.day" -> 86400000L).foreach {
        case (duration, millis) =>
          it(s"should resolve $duration again for each parsed comparison") {
            val firstNow = new DateTime("2000-01-02T03:04:05Z")
            Seq(firstNow, firstNow.plusMinutes(10)).foreach { now =>
              DateTimeUtils.setCurrentMillisFixed(now.getMillis)
              Parser.run(s"usages@>added:$duration") shouldBe List(
                Nested(SingleField("usages"), SingleField("dateAdded"), DateRange(now.minus(millis), tomorrow))
              ) ++ standardNegations
            }
          }
      }

      Seq("2000-01-01", "1/1/2000", "01/01/2000", "1.January.2000", "\"1 January 2000\"").foreach { value =>
        it(s"should preserve the legacy date comparison $value") {
          Parser.run(s"usages@<added:$value") shouldBe List(
            Nested(SingleField("usages"), SingleField("dateAdded"), DateRange(new DateTime(0L), new DateTime("2000-01-01T00:00:00Z")))
          ) ++ standardNegations
        }
      }

      Seq("2000-01-01T14:30Z", "2000-01-01T14:30:45", "not-a-date").foreach { value =>
        it(s"should preserve the existing text fallback for invalid comparison value $value") {
          Parser.run(s"usages@>added:$value") shouldBe
            List(Match(SingleField("usages@>added"), Words(value))) ++ standardNegations
        }
      }

      Seq("Inf", "MinusInf", "Duration.Undefined").foreach { value =>
        Seq("usages@>added", "usages@<added", ">taken", "<date").foreach { key =>
          it(s"should preserve other terms and default exclusions for $key:$value") {
            Parser.run(s"cats $key:$value") shouldBe List(
              Match(AnyField, Words("cats")),
              Match(SingleField(key), Words(value))
            ) ++ standardNegations
          }
        }
      }

      it("should preserve local midnight for legacy dates in a non-UTC timezone") {
        val originalZone = DateTimeZone.getDefault
        try {
          val zone = DateTimeZone.forID("Europe/London")
          DateTimeZone.setDefault(zone)
          val syntax = new QuerySyntax("")
          syntax.parseDate("2000-07-01") shouldBe Some(new DateTime(2000, 7, 1, 0, 0, zone))
          syntax.parseDate("2000-07-01T00:00:00Z") shouldBe Some(new DateTime(2000, 7, 1, 0, 0, DateTimeZone.UTC))
        } finally {
          DateTimeZone.setDefault(originalZone)
        }
      }

      it("should leave whole-period parsing unchanged") {
        val syntax = new QuerySyntax("")
        syntax.parseDateRange("2000-01-01T14:30:45.123Z") shouldBe None
        syntax.parseDateRange("2.hours") shouldBe None
      }

      it("should match date constraint") {
        Parser.run("<date:2012-01-01") should be (List(
          Match(SingleField("uploadTime"),
            DateRange(
              new DateTime("1970-01-01T01:00:00.000+01:00"),
              new DateTime("2012-01-01T00:00:00.000Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      describe("nested") {

        it("should match date constraint with parent field") {
          Parser.run("usages@<added:2012-01-01") should be (List(
            Nested(SingleField("usages"), SingleField("dateAdded"),
              DateRange(
                new DateTime("1970-01-01T01:00:00.000+01:00"),
                new DateTime("2012-01-01T00:00:00.000Z")
              )
            ),
            ) ++ standardNegations
          )
        }

      }

    }

    describe("shortcut and facets") {

      it("should match '@' shortcut") {
        Parser.run("@2014-01-01") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match uploaded facet term") {
        Parser.run("uploaded:2014-01-01") should be (List(
          Match(uploadTimeField,
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

      it("should match taken facet term") {
        Parser.run("taken:2014-01-01") should be (List(
          Match(SingleField("dateTaken"),
            DateRange(
              new DateTime("2014-01-01T00:00:00.000Z"),
              new DateTime("2014-01-01T23:59:59.999Z")
            )
          ),
          ) ++ standardNegations
        )
      }

    }


    describe("error") {

      // TODO: or better, return parse error to client?
      it("should ignore an invalid date argument") {
        Parser.run("date:NAZGUL") should be (List(
          Match(SingleField("date"), Words("NAZGUL")),
          ) ++ standardNegations)
      }

    }
  }


  describe("negation") {

    it("should match negated single terms") {
      Parser.run("-cats") should be (List(Negation(Match(AnyField, Words("cats")))) ++ standardNegations)
    }

    it("should match negated quoted terms") {
      Parser.run("""-"cats dogs"""") should be (List(Negation(Match(AnyField, Phrase("cats dogs")))) ++ standardNegations)
    }

  }


  describe("aliases") {

    it("should match aliases to a single canonical field") {
      Parser.run("by:cats") should be (List(Match(bylineField, Words("cats"))) ++ standardNegations)
    }

    it("should match aliases to multiple fields") {
      Parser.run("in:berlin") should be (List(Match(MultipleField(List("subLocation", "city", "state", "country").map(getFieldPath)),
        Words("berlin"))) ++ standardNegations)
    }

    it("should match #terms as labels") {
      Parser.run("#cats") should be (List(Match(labelsField, Words("cats"))) ++ standardNegations)
    }

  }


  describe("combination") {

    it("should combination of terms (negated faceted word, word)") {
      Parser.run("""-credit:cats dogs""") should be (List(
        Negation(Match(creditField, Words("cats"))),
        Match(AnyField, Words("dogs")),
        ) ++ standardNegations
      )
    }

    it("should combination of terms (negated faceted phrase, word)") {
      Parser.run("""-credit:"cats dogs" unicorns""") should be (List(
        Negation(Match(creditField, Phrase("cats dogs"))),
        Match(AnyField, Words("unicorns")),
        ) ++ standardNegations
      )
    }

    it("should combination of terms (multiple words, label)") {
      Parser.run("""cats dogs #unicorns""") should be (List(
        Match(AnyField, Words("cats dogs")),
        Match(labelsField, Words("unicorns")),
        ) ++ standardNegations
      )
    }

    it("should combination of terms (multiple words, label interleaved)") {
      Parser.run("""cats #unicorns dogs""") should be (List(
        Match(AnyField, Words("cats")),
        Match(labelsField, Words("unicorns")),
        Match(AnyField, Words("dogs")),
        ) ++ standardNegations
      )
    }

    it("should combination of terms (negated word, word)") {
      Parser.run("""-cats dogs""") should be (List(
        Negation(Match(AnyField, Words("cats"))),
        Match(AnyField, Words("dogs")),
        ) ++ standardNegations
      )
    }

  }

  describe("has filter") {
    it("should find images with crops") {
      Parser.run("has:crops") should be (List(
        Match(HasField, HasValue("crops")),
        ) ++ standardNegations
      )
    }

    it("should match multiple terms and the has query") {
      Parser.run("cats dogs has:rightsSyndication") should be (List(
        Match(AnyField, Words("cats dogs")),
        Match(HasField, HasValue("rightsSyndication")),
        ) ++ standardNegations
      )
    }

    it("should match negated has queries") {
      Parser.run("-has:foo") should be (List(
        Negation(Match(HasField, HasValue("foo"))),
        ) ++ standardNegations
      )
    }

    it("should match aliases and a has query") {
      Parser.run("by:cats has:paws") should be (List(
        Match(bylineField, Words("cats")),
        Match(HasField, HasValue("paws")),
        ) ++ standardNegations
      )
    }
  }

  describe("similar filter") {
    it("should parse similar queries") {
      Parser.run("similar:abc123") should be (List(
        Match(SimilarField, SimilarValue("abc123")),
        ) ++ standardNegations
      )
    }

    it("should parse similar queries with other filters and text") {
      Parser.run("similar:abc123 fileType:jpeg hello") should be (List(
        Match(SimilarField, SimilarValue("abc123")),
        Match(SingleField(getFieldPath("mimeType")), Words("image/jpeg")),
        Match(AnyField, Words("hello")),
        ) ++ standardNegations
      )
    }
  }

  describe("fileType filter") {
    it("should find jpegs images") {
      Parser.run("fileType:jpeg") should be (List(
        Match(SingleField(getFieldPath("mimeType")), Words("image/jpeg")),
        ) ++ standardNegations
      )
    }

    it("should find png images") {
      Parser.run("fileType:png") should be (List(
        Match(SingleField(getFieldPath("mimeType")), Words("image/png")),
        ) ++ standardNegations
      )
    }

    it("should find tiff images when searching for file type 'tif'") {
      Parser.run("fileType:tif") should be (List(
        Match(SingleField(getFieldPath("mimeType")), Words("image/tiff")),
        ) ++ standardNegations
      )
    }

    it("should find tiff images when searching for file type 'tiff'") {
      Parser.run("fileType:tiff") should be (List(
        Match(SingleField(getFieldPath("mimeType")), Words("image/tiff")),
        ) ++ standardNegations
      )
    }

    it("should match multiple terms and the fileType query") {
      Parser.run("fileType:tiff cats dogs") should be (List(
        Match(SingleField(getFieldPath("mimeType")), Words("image/tiff")),
        Match(AnyField, Words("cats dogs")),
        ) ++ standardNegations
      )
    }

    it("should match negated fileType queries") {
      Parser.run("-fileType:jpeg") should be (List(
        Negation(Match(SingleField(getFieldPath("mimeType")), Words("image/jpeg"))),
        ) ++ standardNegations
      )
    }

    it("should match aliases and a fileType query") {
      Parser.run("by:cats fileType:tiff") should be (List(
        Match(bylineField, Words("cats")),
        Match(SingleField(getFieldPath("mimeType")), Words("image/tiff")),
        ) ++ standardNegations
      )
    }

    it("should not match unrelated file types") {
      Parser.run("fileType:catsdogs") should be (List(
        Match(SingleField("fileType"), Words("catsdogs")),
        ) ++ standardNegations
      )
    }
  }

  describe("quoted field search") {
    it("should match a quoted field search") {
      Parser.run(""""fieldDogs":cats""") should be (List(
        Match(SingleField("fieldDogs"), Words("cats")),
        ) ++ standardNegations
      )
    }

    it("should match a quoted field search with  colons") {
      Parser.run(""""fieldDogs:dinosaur:lemur":cats""") should be (List(
        Match(SingleField("fieldDogs:dinosaur:lemur"), Words("cats")),
        ) ++ standardNegations
      )
    }

    it("should match a quoted field search colons, and a search term with quotes and colons") {
      Parser.run(""""fieldDogs":"cats:are:fun"""") should be (List(
        Match(SingleField("fieldDogs"), Phrase("cats:are:fun")),
        ) ++ standardNegations
      )
    }

    it("should match a quoted field search with colons and spaces") {
      Parser.run(""""fieldDogs: dinosaur:lemur":cats""") should be (List(
        Match(SingleField("fieldDogs: dinosaur:lemur"), Words("cats")),
        ) ++ standardNegations
      )
    }

    it("should match a field search with colons and spaces") {
      Parser.run("fieldDogs : dinosaur:lemur:cats") should be (List(
        Match(AnyField,Words("fieldDogs :")),
        Match(SingleField("dinosaur"),Words("lemur:cats")),
        ) ++ standardNegations
      )
    }

    it("should match two field queries") {
      Parser.run("fieldDogs:dinosaur lemur:cats") should be (List(
        Match(SingleField("fieldDogs"),Words("dinosaur")),
        Match(SingleField("lemur"),Words("cats")),
        ) ++ standardNegations
      )
    }
  }
}
