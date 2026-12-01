package lib.elasticsearch

import org.apache.pekko.actor.{ActorSystem, Scheduler}
import com.gu.mediaservice.lib.ImageStorageProps
import com.gu.mediaservice.lib.auth.Authentication.{MachinePrincipal, Principal}
import com.gu.mediaservice.lib.auth.{ApiAccessor, Internal, ReadOnly, Syndication}
import com.gu.mediaservice.lib.config.GridConfigResources
import com.gu.mediaservice.lib.elasticsearch.{ElasticSearchAliases, ElasticSearchConfig, ElasticSearchExecutions}
import com.gu.mediaservice.lib.logging.{LogMarker, MarkerMap}
import com.gu.mediaservice.model._
import com.gu.mediaservice.model.leases.{DenySyndicationLease, LeasesByMedia}
import com.gu.mediaservice.model.usage._
import com.sksamuel.elastic4s.ElasticDsl
import com.sksamuel.elastic4s.ElasticDsl._
import lib.querysyntax._
import lib.{MediaApiConfig, MediaApiMetrics, UsageStore}
import org.apache.http.client.utils.URIBuilder
import org.joda.time.DateTime
import org.scalatest.concurrent.Eventually
import org.scalatestplus.mockito.MockitoSugar
import play.api.Configuration
import play.api.inject.ApplicationLifecycle
import play.api.libs.json.{JsString, Json}
import play.api.mvc.AnyContent
import play.api.mvc.Security.AuthenticatedRequest
import play.api.test.FakeRequest

import java.net.URI
import scala.concurrent.duration._
import scala.concurrent.{Await, Future}
import scala.concurrent.ExecutionContext.Implicits.global

class ElasticSearchTest extends ElasticSearchTestBase with Eventually with ElasticSearchExecutions with MockitoSugar {

  implicit val request: AuthenticatedRequest[AnyContent, Principal] = mock[AuthenticatedRequest[AnyContent, Principal]]

  private val index = "images"

  private val applicationLifecycle = new ApplicationLifecycle {
    override def addStopHook(hook: () => Future[_]): Unit = {}
    override def stop(): Future[_] = Future.successful(())
  }

  private val mediaApiConfig = new MediaApiConfig(GridConfigResources(
    Configuration.from(USED_CONFIGS_IN_TEST ++ MOCK_CONFIG_KEYS.map(_ -> NOT_USED_IN_TEST).toMap),
    null,
    applicationLifecycle
  ))
  private val actorSystem: ActorSystem = ActorSystem()
  private val mediaApiMetrics = new MediaApiMetrics(mediaApiConfig, actorSystem, applicationLifecycle)
  val elasticConfig = ElasticSearchConfig(
    aliases = ElasticSearchAliases(
      current = "Images_Current",
      migration = "Images_Migration"
    ),
    url = esTestUrl,
    shards = 1,
    replicas = 0
  )


  private lazy val ES = new ElasticSearch(mediaApiConfig, mediaApiMetrics, elasticConfig, () => List.empty, mock[Scheduler])
  lazy val client = ES.client

  private val expectedNumberOfImages = images.size

  private val oneHundredMilliseconds = Duration(100, MILLISECONDS)
  private val fiveSeconds = Duration(5, SECONDS)

  override def beforeAll(): Unit = {
    super.beforeAll()

    ES.ensureIndexExistsAndAliasAssigned()
    purgeTestImages

    Await.ready(saveImages(images), 1.minute)
    // allow the cluster to distribute documents... eventual consistency!
    eventually(timeout(fiveSeconds), interval(oneHundredMilliseconds))(totalImages shouldBe expectedNumberOfImages)
  }

  override def afterAll(): Unit = purgeTestImages

  describe("Native elastic search sanity checks") {

    def eventualMatchAllSearchResponse = client.execute(ElasticDsl.search(index) size expectedNumberOfImages * 2)

    it("images are actually persisted in Elastic search") {
      val searchResponse = Await.result(eventualMatchAllSearchResponse, fiveSeconds)

      searchResponse.result.totalHits shouldBe expectedNumberOfImages
      searchResponse.result.hits.size shouldBe expectedNumberOfImages
    }

    it("image hits read back from Elastic search can be parsed as images") {
      val searchResponse = Await.result(eventualMatchAllSearchResponse, fiveSeconds)

      val reloadedImages = searchResponse.result.hits.hits.flatMap(h => Json.parse(h.sourceAsString).validate[Image].asOpt)

      reloadedImages.size shouldBe expectedNumberOfImages
    }

  }

  describe("get by id") {
    it("can load a single image by id") {
      val expectedImage = images.head
      implicit val logMarker: LogMarker = MarkerMap()

      whenReady(ES.getImageById(expectedImage.id), timeout, interval) { r =>
        r.get.id shouldEqual expectedImage.id
      }
    }
  }

  describe("persistence") {
    it("should not persist unedited or unused images") {
      val searchParams = SearchParams(
        tier = Internal,
        length = 100,
        until = Some(DateTime.now.minusDays(20)),
        persisted = Some(false)
      )

      val searchResult = ES.search(searchParams)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 1

        val imageId = result.hits.map(_._1)
        imageId.size shouldBe 1
        imageId.contains("test-image-14-unedited") shouldBe true
      }
    }

    it("should persist edited or used images") {
      val searchParams = SearchParams(
        tier = Internal,
        length = 100,
        until = Some(DateTime.now.minusDays(20)),
        persisted = Some(true)
      )

      val searchResult = ES.search(searchParams)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 2

        val imageIds = result.hits.map(_._1)
        imageIds.size shouldBe 2
        imageIds.contains("persisted-because-edited") shouldBe true
        imageIds.contains("persisted-because-usage") shouldBe true
      }
    }

    describe("persistence identifiers") {
      val identifierImages = Seq(
        "none" -> Map.empty[String, String],
        "primary" -> Map("picdarUrn" -> "urn-1"),
        "derivative" -> Map(ImageStorageProps.derivativeOfMediaIdsIdentifierKey -> "parent-1"),
        "replaces" -> Map(ImageStorageProps.replacesMediaIdIdentifierKey -> "original-1"),
        "derivative-and-replaces" -> Map(
          ImageStorageProps.derivativeOfMediaIdsIdentifierKey -> "parent-1",
          ImageStorageProps.replacesMediaIdIdentifierKey -> "original-1"
        )
      ).map { case (suffix, identifiers) =>
        createImageUploadedInThePast(s"persistence-identifier-$suffix").copy(identifiers = identifiers)
      }

      def expectMatches(queryText: String, expected: Set[String]): Unit = {
        val identifierConfig = new MediaApiConfig(GridConfigResources(
          Configuration.from(USED_CONFIGS_IN_TEST ++ MOCK_CONFIG_KEYS.map(_ -> NOT_USED_IN_TEST).toMap ++
            Map("persistence.identifier" -> "picdarUrn")),
          null,
          applicationLifecycle
        ))
        val identifierSearch = new ElasticSearch(identifierConfig, mediaApiMetrics, elasticConfig, () => Nil, mock[Scheduler])
        val params = SearchParams(
          tier = Internal,
          length = identifierImages.size,
          ids = Some(identifierImages.map(_.id).toList),
          structuredQuery = Parser.run(queryText)
        )
        try {
          whenReady(identifierSearch.search(params), timeout, interval) { result =>
            result.hits.map(_._1) should contain theSameElementsAs expected.toSeq.map(suffix => s"persistence-identifier-$suffix")
          }
        } finally identifierSearch.client.close()
      }

      it("matches images carrying any one of the persistence identifiers") {
        withQuotaImages(identifierImages) {
          expectMatches("persisted:persistence-identifier", Set("primary", "derivative", "replaces", "derivative-and-replaces"))
        }
      }

      it("does not treat images carrying any one of the persistence identifiers as reapable") {
        withQuotaImages(identifierImages) {
          expectMatches("is:reapable", Set("none"))
        }
      }
    }
  }

  describe("usage timestamp comparisons") {
    val cutoff = DateTime.parse("2020-06-15T14:30:45.123Z")
    val fixtures = Seq("before" -> cutoff.minusMillis(1), "equal" -> cutoff, "after" -> cutoff.plusMillis(1))
      .map { case (position, date) =>
        createImage(s"usage-timestamp-$position", Handout(), usages = List(
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, date)
        ))
      }

    Seq(">" -> Set("equal", "after"), "<" -> Set("before", "equal")).foreach {
      case (operator, expected) =>
        it(s"preserves millisecond precision and includes equality for $operator") {
          withQuotaImages(fixtures) {
            Seq("2020-06-15T14:30:45.123Z", "2020-06-15T15:30:45.123+01:00").foreach { value =>
              val params = SearchParams(
                tier = Internal,
                ids = Some(fixtures.map(_.id).toList),
                structuredQuery = Parser.run(s"usages@${operator}added:\"$value\"")
              )
              whenReady(ES.search(params), timeout, interval) { result =>
                result.hits.map(_._1).toSet shouldBe expected.map(position => s"usage-timestamp-$position")
              }
            }
          }
        }
    }
  }

  describe("usages for supplier") {
    it("can count published agency images within the last number of days") {
      implicit val logMarker: LogMarker = MarkerMap()

      val publishedAgencyImages = images.filter(i => i.usageRights.isInstanceOf[Agency] && i.usages.exists(_.status == PublishedUsageStatus))
      publishedAgencyImages.size shouldBe 7

      // Reporting date range is implemented as round down to last full day
      val withinReportedDateRange = publishedAgencyImages.filter(i => i.usages.
        exists(u => u.dateAdded.exists(_.isBefore(DateTime.now.withTimeAtStartOfDay()))))
      withinReportedDateRange.size shouldBe 6

      val results = Await.result(ES.usageForSupplier("ACME", 5), fiveSeconds)

      results.count shouldBe 1
    }
  }

  // Saves images for a single quota test and deletes them by ID afterwards, leaving the
  // shared image set (loaded in beforeAll) untouched.
  private def withQuotaImages[A](images: Seq[Image])(test: => A): A = {
    implicit val logMarker: LogMarker = MarkerMap()
    Await.ready(saveImages(images), 1.minute)
    eventually(timeout(fiveSeconds), interval(oneHundredMilliseconds))(totalImages shouldBe expectedNumberOfImages + images.size)
    try test finally {
      val deletes = images.map(i => executeAndLog(deleteById(index, i.id), s"Deleting quota test image ${i.id}"))
      Await.ready(Future.sequence(deletes), fiveSeconds)
      eventually(timeout(fiveSeconds), interval(oneHundredMilliseconds))(totalImages shouldBe expectedNumberOfImages)
    }
  }

  describe("usage search") {
    val usageDate = DateTime.parse("2020-06-15T00:00:00Z")

    def usage(platform: UsageType, status: UsageStatus): Usage =
      createUsage(ComposerUsageReference, platform, status, usageDate)

    val digitalPublished = usage(DigitalUsage, PublishedUsageStatus)
    val printPublished = usage(PrintUsage, PublishedUsageStatus)
    val digitalReplaced = usage(DigitalUsage, ReplacedUsageStatus)
    val imageUsages = Seq(
      "none" -> List.empty[Usage],
      "digital" -> List(digitalPublished),
      "print" -> List(printPublished),
      "replaced" -> List(digitalReplaced),
      "print-replaced" -> List(usage(PrintUsage, ReplacedUsageStatus)),
      "removed" -> List(usage(PrintUsage, RemovedUsageStatus)),
      "split" -> List(usage(PrintUsage, PendingUsageStatus), digitalPublished),
      "mixed-replaced" -> List(printPublished, digitalReplaced),
      "both" -> List(printPublished, digitalPublished)
    )
    val usageImages = imageUsages.zipWithIndex.map { case ((suffix, usages), position) =>
      val image = createImage(s"usage-search-$suffix", Handout(),
        uploadedBy = "usage-search@example.test", usages = usages)
      val keywords = if (Set("digital", "print", "replaced").contains(suffix)) Set("keep") else Set.empty[String]
      image.copy(uploadTime = usageDate.plusMinutes(position), metadata = image.metadata.copy(keywords = Some(keywords)))
    }
    val eligible = Set("none", "digital", "print", "removed", "split", "both")

    def searchParams(query: Option[String], fixtureImages: Seq[Image] = usageImages): SearchParams = {
      val parameters = Seq(
        "ids" -> fixtureImages.map(_.id).mkString(","),
        "length" -> fixtureImages.size.toString,
        "countAll" -> "true"
      ) ++ query.map("q" -> _)
      val requestUri = new URIBuilder("/images")
      parameters.foreach { case (name, value) => requestUri.addParameter(name, value) }
      val searchRequest = new AuthenticatedRequest[AnyContent, Principal](
        MachinePrincipal(ApiAccessor("usage-search-test", Internal)),
        FakeRequest("GET", requestUri.build().toString)
      )
      SearchParams(searchRequest)
    }

    def expectMatches(queryText: String, expected: Set[String], fixtureImages: Seq[Image] = usageImages): Unit = {
      withClue(queryText) {
        whenReady(ES.search(searchParams(Some(queryText), fixtureImages)), timeout, interval) { result =>
          result.hits.map(_._1) should contain theSameElementsAs expected.toSeq.map(suffix => s"usage-search-$suffix")
          result.total shouldBe expected.size.toLong
        }
      }
    }

    it("matches positive usage conditions on the same record") {
      withQuotaImages(usageImages) {
        expectMatches("usages@platform:print", Set("print", "removed", "split", "both"))
        expectMatches("usages@status:published", Set("digital", "print", "split", "both"))
        expectMatches("usages@platform:print usages@status:published", Set("print", "both"))
        expectMatches("usages@status:published usages@platform:print", Set("print", "both"))
        expectMatches("usages@platform:print usages@platform:digital", Set.empty)
      }
    }

    it("excludes images independently for each negative usage condition") {
      withQuotaImages(usageImages) {
        Seq(
          "-usages@platform:print" -> Set("none", "digital"),
          "-usages@platform:digital" -> Set("none", "print", "removed"),
          "-usages@status:published" -> Set("none", "removed"),
          "-usages@status:pending" -> Set("none", "digital", "print", "removed", "both"),
          "-usages@status:replaced" -> eligible,
          "-usages@platform:print -usages@status:replaced" -> Set("none", "digital"),
          "-usages@status:replaced -usages@platform:print" -> Set("none", "digital"),
          "-usages@platform:print -usages@status:removed" -> Set("none", "digital"),
          "-usages@platform:print -usages@platform:digital" -> Set("none"),
          "-usages@platform:print -usages@platform:print" -> Set("none", "digital")
        ).foreach { case (queryText, expected) => expectMatches(queryText, expected) }
      }
    }

    it("applies exclusions image-wide alongside positive and ordinary conditions") {
      withQuotaImages(usageImages) {
        expectMatches("usages@platform:print -usages@platform:digital", Set("print", "removed"))
        expectMatches("-usages@platform:digital usages@platform:print", Set("print", "removed"))
        expectMatches("usages@platform:print -usages@status:published", Set("removed"))
        expectMatches("usages@status:replaced -usages@platform:print", Set("replaced"))
        expectMatches("keyword:keep -usages@platform:print", Set("digital"))
        expectMatches("keyword:keep", Set("digital", "print"))
        expectMatches("-keyword:keep", Set("none", "removed", "split", "both"))
      }
    }

    it("recognizes replaced intent without mistaking literal text or prefixes for it") {
      withQuotaImages(usageImages) {
        Seq("replaced", "\"replaced\"", "'replaced'").foreach { value =>
          expectMatches(s"usages@status:$value", Set("replaced", "print-replaced", "mixed-replaced"))
          expectMatches(s"-usages@status:$value", eligible)
        }
        expectMatches("-description:\"usages@status:replaced\"", eligible)
        expectMatches("-usages@status:replacedx", eligible)
      }
    }

    it("matches reference URIs and phrases and excludes matching usages independently") {
      val matchingUsage = digitalPublished.copy(references = List(UsageReference(
        ComposerUsageReference, Some(URI.create("https://example.test/usage/a")), Some("alpha beta")
      )))
      val otherUsage = digitalPublished.copy(references = List(UsageReference(
        ComposerUsageReference, Some(URI.create("https://example.test/usage/b")), Some("alpha gamma beta")
      )))
      val referenceImages = Seq(
        "reference-none" -> List.empty[Usage],
        "reference-match" -> List(matchingUsage),
        "reference-other" -> List(otherUsage),
        "reference-replaced-match" -> List(matchingUsage.copy(status = ReplacedUsageStatus)),
        "reference-replaced-other" -> List(otherUsage.copy(status = ReplacedUsageStatus)),
        "reference-split" -> List(matchingUsage, otherUsage.copy(status = ReplacedUsageStatus))
      ).map { case (suffix, usages) =>
        createImage(s"usage-search-$suffix", Handout(), uploadedBy = "usage-search@example.test", usages = usages)
      }
      withQuotaImages(referenceImages) {
        Seq("\"https://example.test/usage/a\"", "https://example.test/usage/a", "\"alpha beta\"").foreach { value =>
          expectMatches(s"usages@reference:$value", Set("reference-match"), referenceImages)
          expectMatches(s"-usages@reference:$value", Set("reference-none", "reference-other"), referenceImages)
          expectMatches(s"usages@status:replaced -usages@reference:$value", Set("reference-replaced-other"), referenceImages)
        }
      }
    }

    it("preserves inclusive usage dates and positive correlation while excluding each negative bound") {
      val boundary = DateTime.parse("2020-06-15")
      val dateImages = Seq(
        "date-none" -> List.empty[DateTime],
        "date-before" -> List(boundary.minusDays(1)),
        "date-boundary" -> List(boundary),
        "date-after" -> List(boundary.plusDays(1)),
        "date-future" -> List(boundary.plusYears(80)),
        "date-split" -> List(boundary.minusDays(1), boundary.plusDays(2))
      ).map { case (suffix, dates) =>
        createImage(s"usage-search-$suffix", Handout(), uploadedBy = "usage-search@example.test",
          usages = dates.map(date => createDigitalUsage(date)))
      }
      withQuotaImages(dateImages) {
        expectMatches("usages@>added:2020-06-15", Set("date-boundary", "date-after", "date-split"), dateImages)
        expectMatches("-usages@>added:2020-06-15", Set("date-none", "date-before", "date-future"), dateImages)
        expectMatches("usages@<added:2020-06-15", Set("date-before", "date-boundary", "date-split"), dateImages)
        expectMatches("-usages@<added:2020-06-15", Set("date-none", "date-after", "date-future"), dateImages)
        expectMatches("usages@>added:2020-06-15 usages@<added:2020-06-16", Set("date-boundary", "date-after"), dateImages)
        expectMatches("-usages@>added:2020-06-15 -usages@<added:2020-06-16", Set("date-none", "date-future"), dateImages)
      }
    }

    it("preserves absent and empty GET queries, ordering, offsets and totals") {
      withQuotaImages(usageImages) {
        expectMatches("", eligible)
        whenReady(ES.search(searchParams(None)), timeout, interval) { result =>
          result.hits.map(_._1) should contain theSameElementsAs usageImages.map(_.id)
          result.total shouldBe usageImages.size.toLong
        }
        val page = searchParams(Some("-usages@platform:print")).copy(
          orderBy = Some("uploadTime"), offset = 1, length = 1
        )
        whenReady(ES.search(page), timeout, interval) { result =>
          result.hits.map(_._1) shouldBe Seq("usage-search-digital")
          result.total shouldBe 2L
        }
      }
    }

    describe("print fields") {
      val otherMetadata = PrintUsageMetadata(
        sectionName = "Other Section",
        issueDate = usageDate,
        pageNumber = 1,
        storyName = "Fixture story",
        publicationCode = "OTHER",
        publicationName = "Other Publication",
        edition = None,
        orderedBy = Some("OTHER"),
        sectionCode = "OTHER"
      )

      Seq(
        "usages@section:SEC1" -> otherMetadata.copy(sectionCode = "SEC1"),
        "usages@section:\"Morning Section\"" -> otherMetadata.copy(sectionName = "Morning Section"),
        "usages@publication:PUB1" -> otherMetadata.copy(publicationCode = "PUB1"),
        "usages@publication:\"Morning Publication\"" -> otherMetadata.copy(publicationName = "Morning Publication"),
        "usages@orderedBy:DESK1" -> otherMetadata.copy(orderedBy = Some("DESK1"))
      ).foreach { case (queryText, matchingMetadata) =>
        it(s"matches and excludes $queryText through its own mapped field") {
          val matchingUsage = printPublished.copy(printUsageMetadata = Some(matchingMetadata))
          val otherUsage = printPublished.copy(printUsageMetadata = Some(otherMetadata))
          val fieldImages = Seq(
            "field-none" -> List.empty[Usage],
            "field-match" -> List(matchingUsage),
            "field-other" -> List(otherUsage),
            "field-replaced-match" -> List(matchingUsage.copy(status = ReplacedUsageStatus)),
            "field-replaced-other" -> List(otherUsage.copy(status = ReplacedUsageStatus)),
            "field-split" -> List(matchingUsage, otherUsage.copy(status = ReplacedUsageStatus))
          ).map { case (suffix, usages) =>
            createImage(s"usage-search-$suffix", Handout(), uploadedBy = "usage-search@example.test", usages = usages)
          }

          withQuotaImages(fieldImages) {
            expectMatches(queryText, Set("field-match"), fieldImages)
            expectMatches(s"-$queryText", Set("field-none", "field-other"), fieldImages)
            expectMatches(s"usages@status:replaced -$queryText", Set("field-replaced-other"), fieldImages)
          }
        }
      }

      it("keeps code and name conditions on one print usage without adding digital section IDs") {
        val together = printPublished.copy(printUsageMetadata = Some(otherMetadata.copy(
          sectionCode = "SEC1", sectionName = "Morning Section", publicationCode = "PUB1"
        )))
        val sectionOnly = printPublished.copy(printUsageMetadata = Some(otherMetadata.copy(sectionCode = "SEC1")))
        val nameAndPublication = printPublished.copy(printUsageMetadata = Some(otherMetadata.copy(
          sectionName = "Morning Section", publicationCode = "PUB1"
        )))
        val digitalSection = digitalPublished.copy(digitalUsageMetadata = Some(DigitalUsageMetadata(
          URI.create("https://example.test/article"), "Fixture article", "SEC1"
        )))
        val fieldImages = Seq(
          "fields-together" -> List(together),
          "fields-split" -> List(sectionOnly, nameAndPublication),
          "fields-digital" -> List(digitalSection)
        ).map { case (suffix, usages) =>
          createImage(s"usage-search-$suffix", Handout(), uploadedBy = "usage-search@example.test", usages = usages)
        }

        withQuotaImages(fieldImages) {
          expectMatches("usages@section:SEC1", Set("fields-together", "fields-split"), fieldImages)
          expectMatches("usages@section:SEC1 usages@section:\"Morning Section\"", Set("fields-together"), fieldImages)
          expectMatches("usages@section:SEC1 usages@publication:PUB1", Set("fields-together"), fieldImages)
          expectMatches("-usages@section:SEC1 -usages@publication:PUB1", Set("fields-digital"), fieldImages)
          expectMatches("usages@section:\"morning section\"", Set.empty, fieldImages)
        }
      }

      Seq(
        ("no alias", None, "alias-print", Set("alias-none", "alias-digital")),
        ("canonical alias", Some("usages.printUsageMetadata.orderedBy"), "alias-print", Set("alias-none", "alias-digital")),
        ("redirected alias", Some("usages.digitalUsageMetadata.sectionId"), "alias-digital", Set("alias-none", "alias-print"))
      ).foreach { case (description, aliasPath, positiveMatch, negativeMatches) =>
        it(s"uses the orderedBy field selected by $description") {
          val aliases = aliasPath.toSeq.map { path =>
            Map("alias" -> "orderedBy", "elasticsearchPath" -> path, "label" -> "Ordered by")
          }
          val aliasConfig = new MediaApiConfig(GridConfigResources(
            Configuration.from(USED_CONFIGS_IN_TEST ++ MOCK_CONFIG_KEYS.map(_ -> NOT_USED_IN_TEST).toMap ++
              Map("field.aliases" -> aliases)),
            null,
            applicationLifecycle
          ))
          val aliasedSearch = new ElasticSearch(aliasConfig, mediaApiMetrics, elasticConfig, () => Nil, mock[Scheduler])
          val orderedPrint = printPublished.copy(printUsageMetadata = Some(otherMetadata.copy(orderedBy = Some("DESK1"))))
          val digitalSection = digitalPublished.copy(digitalUsageMetadata = Some(DigitalUsageMetadata(
            URI.create("https://example.test/article"), "Fixture article", "DESK1"
          )))
          val aliasImages = Seq(
            "alias-none" -> List.empty[Usage],
            "alias-print" -> List(orderedPrint),
            "alias-digital" -> List(digitalSection)
          ).map { case (suffix, usages) =>
            createImage(s"usage-search-$suffix", Handout(), uploadedBy = "usage-search@example.test", usages = usages)
          }

          withQuotaImages(aliasImages) {
            try {
              Seq(
                "usages@orderedBy:DESK1" -> Set(positiveMatch),
                "-usages@orderedBy:DESK1" -> negativeMatches
              ).foreach { case (queryText, expected) =>
                whenReady(aliasedSearch.search(searchParams(Some(queryText), aliasImages)), timeout, interval) { result =>
                  result.hits.map(_._1) should contain theSameElementsAs expected.toSeq.map(suffix => s"usage-search-$suffix")
                  result.total shouldBe expected.size.toLong
                }
              }
            } finally aliasedSearch.client.close()
          }
        }
      }
    }

    it("filters metadata and date aggregations with the same usage exclusions") {
      implicit val logMarker: LogMarker = MarkerMap()
      val queryText = "uploader:usage-search@example.test -usages@platform:print"
      val aggregateRequest = FakeRequest("GET", new URIBuilder("/images/aggregations")
        .addParameter("q", queryText).build().toString)
      val params = AggregateSearchParams("keywords", aggregateRequest)

      withQuotaImages(usageImages) {
        whenReady(ES.metadataSearch(params), timeout, interval) { result =>
          result.results shouldBe Seq(BucketResult("keep", 1L))
          result.total shouldBe 1L
        }
        whenReady(ES.dateHistogramAggregate(params.copy(field = "uploadTime")), timeout, interval) { result =>
          result.results.map(_.count) shouldBe Seq(2L)
          result.total shouldBe 1L
        }
      }
    }

    it("preserves ticker and AI filter-pool counts under usage exclusions") {
      implicit val logMarker: LogMarker = MarkerMap()
      val tickerConfig = new MediaApiConfig(GridConfigResources(
        Configuration.from(USED_CONFIGS_IN_TEST ++ MOCK_CONFIG_KEYS.map(_ -> NOT_USED_IN_TEST).toMap ++ Map(
          "filters.shouldDisplayOrgOwnedCountAndFilterCheckbox" -> true,
          "branding.staffPhotographerOrganisation" -> "FixtureOrg"
        )),
        null,
        applicationLifecycle
      ))
      val tickerSearch = new ElasticSearch(tickerConfig, mediaApiMetrics, elasticConfig, () => Nil, mock[Scheduler])
      val ownedIds = Set("usage-search-digital", "usage-search-print", "usage-search-mixed-replaced")
      val ownedRights = StaffPhotographer("Fixture Photographer", "FixtureOrg")
      val ownedImages = usageImages.map { image =>
        if (ownedIds.contains(image.id)) image.copy(usageRights = ownedRights, originalUsageRights = ownedRights)
        else image
      }

      withQuotaImages(ownedImages) {
        try {
          whenReady(tickerSearch.search(searchParams(None, ownedImages)), timeout, interval) { result =>
            result.total shouldBe 9L
            result.extraCounts.get.tickerCounts("FixtureOrg-owned").value shouldBe 2L
          }
          whenReady(tickerSearch.search(searchParams(Some("-usages@platform:print"), ownedImages)), timeout, interval) { result =>
            result.hits.map(_._1) should contain theSameElementsAs Seq("usage-search-none", "usage-search-digital")
            result.total shouldBe 2L
            result.extraCounts.get.tickerCounts("FixtureOrg-owned").value shouldBe 1L
          }

          val aiParams = searchParams(Some("sunlight -usages@platform:print"), ownedImages)
          val parts = aiParams.aiQueryParts.fold(error => fail(s"Expected AI query parts, got $error"), identity)
          parts.semanticQuery shouldBe Some("sunlight")
          val requestFilters = tickerSearch.queryBuilder.buildFilterOpt(
            aiParams, tickerSearch.searchFilters, tickerSearch.syndicationFilter
          )
          val filter = boolQuery().filter(
            tickerSearch.queryBuilder.makeQuery(parts.filterConditions) +: requestFilters.toList
          )
          whenReady(tickerSearch.countMatchingFilterWithExtraCounts(Some(filter)), timeout, interval) {
            case (total, counts) =>
              total shouldBe 2L
              counts.tickerCounts("FixtureOrg-owned").value shouldBe 1L
          }
        } finally tickerSearch.client.close()
      }
    }

    it("preserves independent ordinary keyword exclusions") {
      val keywordImages = Seq(
        "keyword-cat" -> Set("cat"),
        "keyword-dog" -> Set("dog"),
        "keyword-both" -> Set("cat", "dog"),
        "keyword-neither" -> Set.empty[String]
      ).map { case (suffix, keywords) =>
        val image = createImage(s"usage-search-$suffix", Handout(), uploadedBy = "usage-search@example.test")
        image.copy(metadata = image.metadata.copy(keywords = Some(keywords)))
      }
      withQuotaImages(keywordImages) {
        expectMatches("-keyword:cat -keyword:dog", Set("keyword-neither"), keywordImages)
      }
    }
  }

  describe("quotaCountBySupplier") {
    // "quota-agency" is not in Agencies.all so Agencies.get("quota-agency").supplier falls back to "quota-agency"
    val supplier = "quota-agency"
    val inRange  = DateTime.now.minusDays(UsageStore.countPeriodInDays / 2)

    it("counts a single composer usage as 1") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-composer-1", Agency(supplier),
        usages = List(createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, inRange))))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 1
      }
    }

    it("counts multiple composer usages on the same image individually") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-composer-2", Agency(supplier),
        usages = List(
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, inRange),
          createUsage(ComposerUsageReference, DigitalUsage, UnknownUsageStatus, inRange)
        )))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 2
      }
    }

    it("counts multiple fronts usages on the same image as 1") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-fronts-multi", Agency(supplier),
        usages = List(
          createUsage(FrontUsageReference, DigitalUsage, PublishedUsageStatus, inRange),
          createUsage(FrontUsageReference, DigitalUsage, RemovedUsageStatus, inRange)
        )))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 1
      }
    }

    it("counts each qualifying print usage individually") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-print-multi", Agency(supplier),
        usages = List(
          createUsage(InDesignUsageReference, PrintUsage, PublishedUsageStatus, inRange),
          createUsage(InDesignUsageReference, PrintUsage, RemovedUsageStatus, inRange)
        )))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 2
      }
    }

    it("composer precedence: only counts composer usages when an image has both composer and fronts usages") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-composer-and-fronts", Agency(supplier),
        usages = List(
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, inRange),
          createUsage(FrontUsageReference, DigitalUsage, PublishedUsageStatus, inRange)
        )))
      withQuotaImages(images) {
        // fronts usage must not be counted — if it were, result would be 2
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 1
      }
    }

    it("composer precedence: only counts composer usages when an image has both composer and print usages") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-composer-and-print", Agency(supplier),
        usages = List(
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, inRange),
          createUsage(InDesignUsageReference, PrintUsage, PublishedUsageStatus, inRange)
        )))
      withQuotaImages(images) {
        // print usage must not be counted — if it were, result would be 2
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 1
      }
    }

    it("counts both fronts (as 1) and print (per usage) when there are no composer usages") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-fronts-and-print", Agency(supplier),
        usages = List(
          createUsage(FrontUsageReference, DigitalUsage, PublishedUsageStatus, inRange),
          createUsage(InDesignUsageReference, PrintUsage, PublishedUsageStatus, inRange)
        )))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 2
      }
    }

    it("returns 0 when all usages are outside the date range") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-out-of-range", Agency(supplier),
        usages = List(createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, DateTime.now.minusDays(UsageStore.countPeriodInDays + 1)))))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 0
      }
    }

    it("excludes usages with a non-qualifying status") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-pending-status", Agency(supplier),
        usages = List(createUsage(ComposerUsageReference, DigitalUsage, PendingUsageStatus, inRange))))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 0
      }
    }

    it("excludes usages with a non-qualifying platform") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-syndication-platform", Agency(supplier),
        usages = List(createUsage(ComposerUsageReference, SyndicationUsage, PublishedUsageStatus, inRange))))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 0
      }
    }

    it("excludes images belonging to a different supplier") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-wrong-supplier", Agency("completely-different-agency"),
        usages = List(createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, inRange))))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 0
      }
    }

    it("includes Composite images matched via the usageRights.suppliers field") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-composite", Composite(s"$supplier, other-supplier"),
        usages = List(createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, inRange))))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 1
      }
    }

    it("qualifies all three counting statuses: published, unknown, and removed") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-all-statuses", Agency(supplier),
        usages = List(
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, inRange),
          createUsage(ComposerUsageReference, DigitalUsage, UnknownUsageStatus, inRange),
          createUsage(ComposerUsageReference, DigitalUsage, RemovedUsageStatus, inRange)
        )))
      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 3
      }
    }

    it("uses explicit inclusive dates instead of the default period for every quota bucket") {
      implicit val logMarker: LogMarker = MarkerMap()
      val start = DateTime.parse("2020-06-01T00:00:00Z")
      val end = DateTime.parse("2020-06-30T23:59:59.999Z")
      val images = Seq(
        createImage("qc-date-composer", Agency(supplier), usages = List(
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, start),
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, end),
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, start.minusMillis(1)),
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, end.plusMillis(1))
        )),
        createImage("qc-date-fronts", Agency(supplier), usages = List(
          createUsage(FrontUsageReference, DigitalUsage, PublishedUsageStatus, start),
          createUsage(FrontUsageReference, DigitalUsage, PublishedUsageStatus, end),
          createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, end.plusMillis(1))
        )),
        createImage("qc-date-print", Agency(supplier), usages = List(
          createUsage(InDesignUsageReference, PrintUsage, PublishedUsageStatus, start),
          createUsage(InDesignUsageReference, PrintUsage, PublishedUsageStatus, end),
          createUsage(InDesignUsageReference, PrintUsage, PublishedUsageStatus, end.plusMillis(1))
        )),
        createImage("qc-date-excluded", Agency(supplier), usages = List(
          createUsage(FrontUsageReference, DigitalUsage, PublishedUsageStatus, end.plusMillis(1))
        ))
      )
      val query = Parser.run("usages@>added:2020-06-01 usages@<added:2020-06-30")

      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier), fiveSeconds).count shouldBe 0
        Await.result(ES.quotaCountBySupplier(supplier, query), fiveSeconds).count shouldBe 5
      }
    }

    it("intersects multiple date bounds on the same usage") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-date-intersection", Agency(supplier), usages = List(
        createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, DateTime.parse("2020-06-05")),
        createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, DateTime.parse("2020-06-15")),
        createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, DateTime.parse("2020-06-25"))
      )))
      val query = Parser.run(
        "usages@>added:2020-06-01 usages@>added:2020-06-10 usages@<added:2020-06-30 usages@<added:2020-06-20"
      )

      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier, query), fiveSeconds).count shouldBe 1
      }
    }

    it("returns zero for contradictory date bounds even when separate usages satisfy each bound") {
      implicit val logMarker: LogMarker = MarkerMap()
      val images = Seq(createImage("qc-date-contradictory", Agency(supplier), usages = List(
        createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, DateTime.parse("2020-06-05")),
        createUsage(ComposerUsageReference, DigitalUsage, PublishedUsageStatus, DateTime.parse("2020-06-25"))
      )))
      val query = Parser.run("usages@>added:2020-06-20 usages@<added:2020-06-10")

      withQuotaImages(images) {
        Await.result(ES.quotaCountBySupplier(supplier, query), fiveSeconds).count shouldBe 0
      }
    }
  }

  describe("images usages by supplier") {
    it("only returns images with a qualifying usage status/platform for the given supplier, with the full usages list and supplier populated per item") {
      implicit val logMarker: LogMarker = MarkerMap()

      val expectedIds = Set(
        "usages-by-supplier-qualified-published-digital",
        "usages-by-supplier-qualified-unknown-print",
        "usages-by-supplier-qualified-removed-digital",
        "usages-by-supplier-multi-usage",
        "usages-by-supplier-out-of-date-range",
        "usages-by-supplier-composite"
      )

      val result = Await.result(ES.imageUsagesBySupplier("test-wire", length = 100), fiveSeconds)

      result.total shouldBe expectedIds.size
      result.images.map(_.id).toSet shouldBe expectedIds
      result.images.filterNot(_.id == "usages-by-supplier-composite").foreach(_.supplier shouldBe "test-wire")

      // wrong supplier, non-qualifying status and non-qualifying platform are all excluded
      result.images.map(_.id) should not contain "usages-by-supplier-wrong-supplier"
      result.images.map(_.id) should not contain "usages-by-supplier-non-qualifying-status"
      result.images.map(_.id) should not contain "usages-by-supplier-non-qualifying-platform"

      // distinctBy(_.id) collapses multiple qualifying usages into one result. Only the qualifying
      // usages should be returned - the non-qualifying (pending status) usage on this image is excluded.
      val multiUsageResult = result.images.find(_.id == "usages-by-supplier-multi-usage").get
      multiUsageResult.usages should have size 2
      multiUsageResult.usages.map(_.status) should contain theSameElementsAs List(PublishedUsageStatus, RemovedUsageStatus)
    }

    it("only returns usages within the requested date range on a matching image, excluding out-of-range usages on the same image") {
      implicit val logMarker: LogMarker = MarkerMap()

      val dateRangeQuery = List(Nested(
        SingleField("usages"),
        SingleField("dateAdded"),
        DateRange(DateTime.parse("2020-06-20"), DateTime.parse("2020-06-30"))
      ))

      // the multi-usage image has one qualifying usage in range (2020-06-25, removed/print) and
      // one qualifying usage out of range (2020-06-01, published/digital) - only the in-range one should be returned.
      val result = Await.result(ES.imageUsagesBySupplier("test-wire", dateRangeQuery, length = 100), fiveSeconds)

      val multiUsageResult = result.images.find(_.id == "usages-by-supplier-multi-usage").get
      multiUsageResult.usages should have size 1
      multiUsageResult.usages.head.status shouldBe RemovedUsageStatus
    }

    it("applies an inclusive date range filter on usages.dateAdded and paginates the results") {
      implicit val logMarker: LogMarker = MarkerMap()

      val dateRangeQuery = List(Nested(
        SingleField("usages"),
        SingleField("dateAdded"),
        DateRange(DateTime.parse("2020-06-01"), DateTime.parse("2020-06-30"))
      ))

      val filteredResult = Await.result(ES.imageUsagesBySupplier("test-wire", dateRangeQuery, length = 100), fiveSeconds)
      filteredResult.images.map(_.id).toSet shouldBe Set(
        "usages-by-supplier-qualified-published-digital",
        "usages-by-supplier-qualified-unknown-print",
        "usages-by-supplier-qualified-removed-digital",
        "usages-by-supplier-multi-usage",
        "usages-by-supplier-composite"
      )

      // pagination: paging through with a small length shouldn't drop or duplicate results
      val pageSize = 2
      val pages = (0 until 3).map { page =>
        Await.result(ES.imageUsagesBySupplier("test-wire", offset = page * pageSize, length = pageSize), fiveSeconds)
      }
      pages.map(_.images.size) shouldBe Seq(2, 2, 2)
      pages.foreach(_.total shouldBe 6)
      pages.flatMap(_.images.map(_.id)).toSet shouldBe Set(
        "usages-by-supplier-qualified-published-digital",
        "usages-by-supplier-qualified-unknown-print",
        "usages-by-supplier-qualified-removed-digital",
        "usages-by-supplier-multi-usage",
        "usages-by-supplier-out-of-date-range",
        "usages-by-supplier-composite"
      )
    }

    it("includes composite images whose suppliers field contains the given supplier name") {
      implicit val logMarker: LogMarker = MarkerMap()

      val result = Await.result(ES.imageUsagesBySupplier("test-wire", length = 100), fiveSeconds)

      val compositeResult = result.images.find(_.id == "usages-by-supplier-composite")
      compositeResult shouldBe defined
      // supplier field is populated from usageRights.suppliers for composite images
      compositeResult.get.supplier shouldBe "test-wire, other-supplier"
    }
  }

  describe("aggregations") {
    it("can load date aggregations") {
      implicit val logMarker: LogMarker = MarkerMap()

      val aggregateSearchParams = AggregateSearchParams(field = "uploadTime", q = None, structuredQuery = List.empty)

      val results = Await.result(ES.dateHistogramAggregate(aggregateSearchParams), fiveSeconds)

      results.total shouldBe 2
      results.results.foldLeft(0: Long)((a, b) => a + b.count) shouldBe images.size
    }

    it("can load metadata aggregations") {
      implicit val logMarker: LogMarker = MarkerMap()

      val aggregateSearchParams = AggregateSearchParams(field = "keywords", q = None, structuredQuery = List.empty)

      val results = Await.result(ES.metadataSearch(aggregateSearchParams), fiveSeconds)

      results.total shouldBe 2
      results.results.find(b => b.key == "es").get.count shouldBe images.size
      results.results.find(b => b.key == "test").get.count shouldBe images.size
    }
  }

  describe("Tiered API access") {
    it("ES should return only rights acquired pictures with an allow syndication lease for a syndication tier search") {
      val searchParams = SearchParams(tier = Syndication)
      val searchResult = ES.search(searchParams)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 3

        val imageIds = result.hits.map(_._1)
        imageIds.size shouldBe 3
        imageIds.contains("test-image-1") shouldBe true
        imageIds.contains("test-image-2") shouldBe true
        imageIds.contains("test-image-4") shouldBe true
      }
    }

    it("ES should return all pictures for internal tier search") {
      val searchParams = SearchParams(tier = Internal)
      val searchResult = ES.search(searchParams)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe images.size
      }
    }

    it("ES should return all pictures for readonly tier search") {
      val searchParams = SearchParams(tier = ReadOnly)
      val searchResult = ES.search(searchParams)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe images.size
      }
    }
  }

  describe("syndicationStatus query on the Syndication tier") {
    it("should return 0 results if a Syndication tier queries for SentForSyndication images") {
      val search = SearchParams(tier = Syndication, syndicationStatus = Some(SentForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 0
      }
    }

    it("should return 3 results if a Syndication tier queries for QueuedForSyndication images") {
      val search = SearchParams(tier = Syndication, syndicationStatus = Some(QueuedForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 3

        val imageIds = result.hits.map(_._1)
        imageIds.size shouldBe 3
        imageIds.contains("test-image-1") shouldBe true
        imageIds.contains("test-image-2") shouldBe true
        imageIds.contains("test-image-4") shouldBe true
      }
    }

    it("should return 0 results if a Syndication tier queries for BlockedForSyndication images") {
      val search = SearchParams(tier = Syndication, syndicationStatus = Some(BlockedForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 0
      }
    }

    it("should return 0 results if a Syndication tier queries for AwaitingReviewForSyndication images") {
      val search = SearchParams(tier = Syndication, syndicationStatus = Some(AwaitingReviewForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 0
      }
    }
  }

  describe("syndicationStatus query on the internal tier") {
    it("should return 1 image if an Internal tier queries for SentForSyndication images") {
      val search = SearchParams(tier = Internal, syndicationStatus = Some(SentForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 1
      }
    }

    it("should return 3 images if an Internal tier queries for QueuedForSyndication images") {
      val search = SearchParams(tier = Internal, syndicationStatus = Some(QueuedForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 3
      }
    }

    it("should return 3 images if an Internal tier queries for BlockedForSyndication images") {
      val search = SearchParams(tier = Internal, syndicationStatus = Some(BlockedForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.hits.forall(h => h._2.instance.leases.leases.nonEmpty) shouldBe true
        result.hits.forall(h => h._2.instance.leases.leases.forall(l => l.access == DenySyndicationLease)) shouldBe true
        result.total shouldBe 3
      }
    }

    it("should return 3 images if an Internal tier queries for AwaitingReviewForSyndication images") {
      // Elastic1 implementation is returning the images with reviewed and blocked syndicationStatus
      val search = SearchParams(tier = Internal, syndicationStatus = Some(AwaitingReviewForSyndication))
      val searchResult = ES.search(search)
      whenReady(searchResult, timeout, interval) { result =>
        result.total shouldBe 3
      }
    }
  }

  describe("has field filter") {
    it("can filter images which have a specific field") {
      val hasTitleCondition = Match(HasField, HasValue("title"))
      val unknownFieldCondition = Match(HasField, HasValue("unknownfield"))

      val hasTitleSearch = SearchParams(tier = Internal, structuredQuery = List(hasTitleCondition))
      whenReady(ES.search(hasTitleSearch), timeout, interval) { result =>
        result.total shouldBe expectedNumberOfImages
      }

      val hasUnknownFieldTitleSearch = SearchParams(tier = Internal, structuredQuery = List(unknownFieldCondition))
      whenReady(ES.search(hasUnknownFieldTitleSearch), timeout, interval) { result =>
        result.total shouldBe 0
      }
    }

    it("should be able to filter images with fileMetadata even though fileMetadata fields are not indexed") {
      val hasFileMetadataCondition = Match(HasField, HasValue("fileMetadata"))
      val hasFileMetadataSearch = SearchParams(tier = Internal, structuredQuery = List(hasFileMetadataCondition))
      whenReady(ES.search(hasFileMetadataSearch), timeout, interval) { result =>
        result.total shouldBe 1
        result.hits.head._2.instance.fileMetadata.xmp.nonEmpty shouldBe true
      }
    }

    it("should be able to filter images which have specific fileMetadata fields even though fileMetadata fields are not indexed") {
      val hasFileMetadataCondition = Match(HasField, HasValue("fileMetadata.xmp.foo"))
      val hasFileMetadataSearch = SearchParams(tier = Internal, structuredQuery = List(hasFileMetadataCondition))
      whenReady(ES.search(hasFileMetadataSearch), timeout, interval) { result =>
        result.total shouldBe 1
        result.hits.head._2.instance.fileMetadata.xmp.get("foo") shouldBe Some(JsString("bar"))
      }
    }

    it("file metadata files which are too long cannot by persisted as keywords and will not contribute to has field search results") {
      val hasFileMetadataCondition = Match(HasField, HasValue("fileMetadata.xmp.toolong"))
      val hasFileMetadataSearch = SearchParams(tier = Internal, structuredQuery = List(hasFileMetadataCondition))
      whenReady(ES.search(hasFileMetadataSearch), timeout, interval) { result =>
        result.total shouldBe 0
      }
    }
  }

  describe("is field filter") {
    it("should return no images with an invalid search") {
      val search = SearchParams(tier = Internal, structuredQuery = List(isInvalidCondition))
      whenReady(ES.search(search), timeout, interval) { result => {
        result.total shouldBe 0
      }
      }
    }

    it("should return owned photographs") {
      val search = SearchParams(tier = Internal, structuredQuery = List(isOwnedPhotoCondition), length = 50)
      whenReady(ES.search(search), timeout, interval) { result => {
        val expected = List(
          "iron-suit",
          "green-leaf",
          "test-image-1",
          "test-image-2",
          "test-image-3",
          "test-image-4",
          "test-image-5",
          "test-image-6",
          "test-image-7",
          "test-image-8",
          "test-image-12",
          "test-image-13"
        )

        val imageIds = result.hits.map(_._1)
        imageIds.size shouldBe expected.size
        expected.foreach(imageIds.contains(_) shouldBe true)
      }
      }
    }

    it("should return owned illustrations") {
      val search = SearchParams(tier = Internal, structuredQuery = List(isOwnedIllustrationCondition))
      whenReady(ES.search(search), timeout, interval) { result => {
        val expected = List(
          "green-giant",
          "hammer-hammer-hammer"
        )

        val imageIds = result.hits.map(_._1)
        imageIds.size shouldBe expected.size
        expected.foreach(imageIds.contains(_) shouldBe true)
      }
      }
    }

    it("should return all owned images") {
      val search = SearchParams(tier = Internal, structuredQuery = List(isOwnedImageCondition), length = 50)
      whenReady(ES.search(search), timeout, interval) { result => {
        val expected = List(
          "iron-suit",
          "green-leaf",
          "test-image-1",
          "test-image-2",
          "test-image-3",
          "test-image-4",
          "test-image-5",
          "test-image-6",
          "test-image-7",
          "test-image-8",
          "test-image-12",
          "test-image-13",
          "green-giant",
          "hammer-hammer-hammer"
        )

        val imageIds = result.hits.map(_._1)
        imageIds.size shouldBe expected.size
        expected.foreach(imageIds.contains(_) shouldBe true)
      }
      }
    }

    it("should return all images when no agencies are over quota") {
      val search = SearchParams(tier = Internal, structuredQuery = List(isUnderQuotaCondition))

      whenReady(ES.search(search), timeout, interval) { result => {
        result.total shouldBe images.size
      }
      }
    }

    it("should return any image whose agency is not over quota") {
      def overQuotaAgencies = List(Agency("Getty Images"), Agency("AP"))

      val search = SearchParams(tier = Internal, structuredQuery = List(isUnderQuotaCondition), length = 50)
      val elasticsearch = new ElasticSearch(mediaApiConfig, mediaApiMetrics, elasticConfig, () => overQuotaAgencies, mock[Scheduler])

      whenReady(elasticsearch.search(search), timeout, interval) { result => {
        val overQuotaImages = List(
          "getty-image-1",
          "getty-image-2",
          "ap-image-1"
        )
        val expectedUnderQuotaImages = images.map(_.id).filterNot(overQuotaImages.contains)
        result.total shouldBe expectedUnderQuotaImages.size
        val imageIds = result.hits.map(_._1)
        expectedUnderQuotaImages.foreach(imageIds.contains(_) shouldBe true)
      }
      }
    }
  }

  describe("search chips against indexed data") {
    def chip(suffix: String, usageRights: UsageRights = Handout(), uploadedBy: String = testUser,
             usages: List[Usage] = Nil, softDeletedMetadata: Option[SoftDeletedMetadata] = None): Image =
      createImage(s"chip-$suffix", usageRights, uploadedBy = uploadedBy, usages = usages, softDeletedMetadata = softDeletedMetadata)

    def withMetadata(image: Image)(update: ImageMetadata => ImageMetadata): Image =
      image.copy(metadata = update(image.metadata))

    def expectChipMatches(fixtures: Seq[Image], configOverrides: Map[String, Any] = Map.empty)(expectations: (String, Set[String])*): Unit = {
      val config = new MediaApiConfig(GridConfigResources(
        Configuration.from(USED_CONFIGS_IN_TEST ++ MOCK_CONFIG_KEYS.map(_ -> NOT_USED_IN_TEST).toMap ++ configOverrides),
        null,
        applicationLifecycle
      ))
      val search = new ElasticSearch(config, mediaApiMetrics, elasticConfig, () => Nil, mock[Scheduler])
      try withQuotaImages(fixtures) {
        expectations.foreach { case (queryText, expected) =>
          withClue(queryText) {
            val params = SearchParams(
              tier = Internal,
              length = fixtures.size,
              ids = Some(fixtures.map(_.id).toList),
              structuredQuery = Parser.run(queryText)
            )
            whenReady(search.search(params), timeout, interval) { result =>
              result.hits.map(_._1) should contain theSameElementsAs expected.toSeq.map(suffix => s"chip-$suffix")
            }
          }
        }
      } finally search.client.close()
    }

    it("matches each persistence reason against only the image carrying it") {
      val now = DateTime.now
      val edits = Edits(metadata = ImageMetadata())
      val fixtures = Seq(
        chip("none"),
        chip("exports").copy(exports = List(Crop.createFromCropSource(
          by = Some(testUser),
          timeRequested = Some(now),
          specification = CropSpec("http://file/chip-exports", Bounds(0, 0, 100, 100), Some("1:1"), rotation = None)
        ))),
        chip("archived").copy(userMetadata = Some(edits.copy(archived = true))),
        chip("photographer-category", StaffPhotographer("Example Photographer", "Example publication")),
        chip("illustrator-category", StaffIllustrator("Example Illustrator")),
        chip("commissioned-agency", CommissionedAgency("Alamy")),
        chip("leases").copy(leases = LeasesByMedia.build(List(createSyndicationLease(allowed = true, "chip-leases")))),
        chip("persisted-collection").copy(collections = List(Collection.build(List("chips"), ActionData(testUser, now)))),
        chip("photoshoot").copy(userMetadata = Some(edits.copy(photoshoot = Some(Photoshoot("Harbour Shoot"))))),
        chip("labeled").copy(userMetadata = Some(edits.copy(labels = List("featured")))),
        chip("edited").copy(userMetadata = Some(Edits(metadata = ImageMetadata(title = Some("Edited title")))))
      )

      expectChipMatches(fixtures)(
        Seq("exports", "archived", "photographer-category", "illustrator-category", "commissioned-agency",
          "leases", "persisted-collection", "photoshoot", "labeled", "edited")
          .map(reason => s"persisted:$reason" -> Set(reason)): _*
      )
    }

    it("expands replacement categories to the legacy categories they replace") {
      val fixtures = Seq(
        chip("pay-to-use", PayToUse()),
        chip("chargeable", Chargeable()),
        chip("staff-photographer", StaffPhotographer("Example Photographer", "Example publication")),
        chip("commissioned-agency", CommissionedAgency("Alamy")),
        chip("bylines", Bylines()),
        chip("pr-and-third-party", PRAndThirdParty(source = "Example PR office")),
        chip("handout", Handout())
      )
      val applicable = Seq("PayToUse", "PublisherPhotography", "PRAndThirdParty").map(name => s"com.gu.mediaservice.model.$name")

      expectChipMatches(fixtures, Map("usageRights" -> Map("applicable" -> applicable)))(
        "category:pay-to-use" -> Set("pay-to-use", "chargeable"),
        "category:publisher-photography" -> Set("staff-photographer", "commissioned-agency", "bylines"),
        "category:pr-and-third-party" -> Set("pr-and-third-party", "handout")
      )
    }

    it("matches agency picks only through the configured ingredients") {
      val fixtures = Seq(
        withMetadata(chip("pick"))(_.copy(description = Some("Harbour festival topshot"))),
        withMetadata(chip("not-pick"))(_.copy(description = Some("Harbour festival")))
      )

      // Quoted so Typesafe config keeps the dotted field name as a single key.
      expectChipMatches(fixtures, Map("agencyPicks.ingredients" -> Map("\"metadata.description\"" -> Seq("topshot"))))(
        "is:agency-pick" -> Set("pick")
      )
      expectChipMatches(fixtures)("is:agency-pick" -> Set.empty)
    }

    it("resolves configured top-level field aliases, including existence matching") {
      val fixtures = Seq(
        withMetadata(chip("with-person"))(_.copy(
          subjects = Some(List("sport")),
          suppliersReference = Some("chips-reference"),
          peopleInImage = Some(Set("Alex Example"))
        )),
        withMetadata(chip("without-person"))(_.copy(subjects = Some(List("news"))))
      )
      val aliases = Seq(
        Map("alias" -> "fixtureSubject", "elasticsearchPath" -> "metadata.subjects", "label" -> "Fixture subject"),
        Map("alias" -> "fixtureReference", "elasticsearchPath" -> "metadata.suppliersReference", "label" -> "Fixture reference"),
        Map("alias" -> "fixtureHasPerson", "elasticsearchPath" -> "metadata.peopleInImage", "label" -> "Fixture has person",
          "matchViaExistence" -> true)
      )

      expectChipMatches(fixtures, Map("field.aliases" -> aliases))(
        "fixtureSubject:sport" -> Set("with-person"),
        "fixtureReference:chips-reference" -> Set("with-person"),
        "fixtureHasPerson:true" -> Set("with-person"),
        "fixtureHasPerson:false" -> Set("without-person")
      )
    }

    it("excludes soft-deleted images unless is:deleted is requested") {
      val otherUser = "other-uploader@example.test"
      val fixtures = Seq(
        chip("own-live"),
        chip("own-deleted", softDeletedMetadata = Some(deletionData(testUser))),
        chip("other-deleted", uploadedBy = otherUser, softDeletedMetadata = Some(deletionData(otherUser)))
      )

      expectChipMatches(fixtures)(
        s"uploader:$testUser" -> Set("own-live"),
        s"is:deleted uploader:$testUser" -> Set("own-deleted"),
        s"is:deleted uploader:$otherUser" -> Set("other-deleted")
      )
    }

    it("searches the syndication platform as Added to Photo Sales") {
      val fixtures = Seq(
        chip("syndicated", usages = List(createSyndicationUsage())),
        chip("digital", usages = List(createDigitalUsage()))
      )

      expectChipMatches(fixtures)(
        "usages@platform:\"Added to Photo Sales\"" -> Set("syndicated"),
        "usages@platform:\"Added to Photo Sales\" usages@status:syndicated" -> Set("syndicated")
      )
    }

    it("matches images leased by the requested user") {
      def leasedBy(suffix: String, user: String): Image =
        chip(suffix).copy(leases = LeasesByMedia.build(List(
          createSyndicationLease(allowed = true, s"chip-$suffix").copy(leasedBy = Some(user))
        )))
      val fixtures = Seq(
        leasedBy("leased-by-me", testUser),
        leasedBy("leased-by-other", "other-leaser@example.test"),
        chip("not-leased")
      )

      expectChipMatches(fixtures)(
        s"leasedBy:$testUser" -> Set("leased-by-me"),
        s"leasedBy:$testUser persisted:leases" -> Set("leased-by-me")
      )
    }

    it("matches single and multi-word supplier names exactly") {
      val fixtures = Seq(
        chip("aap", Agency("AAP")),
        chip("getty-images", Agency("Getty Images")),
        chip("getty", Agency("Getty")),
        chip("rex-features", Agency("Rex Features"))
      )

      expectChipMatches(fixtures)(
        "supplier:AAP" -> Set("aap"),
        "supplier:\"Getty Images\"" -> Set("getty-images"),
        "supplier:\"Rex Features\"" -> Set("rex-features")
      )
    }
  }

  private def saveImages(images: Seq[Image]) = {
    implicit val logMarker: LogMarker = MarkerMap()

    Future.sequence(images.map { i =>
      executeAndLog(indexInto(index) id i.id source Json.stringify(Json.toJson(i)), s"Indexing test image")
    })
  }

  private def totalImages: Long = Await.result(ES.client.execute(ElasticDsl.search(ES.imagesCurrentAlias)).map {
    _.result.totalHits
  }, oneHundredMilliseconds)

  private def purgeTestImages = {
    implicit val logMarker: LogMarker = MarkerMap()

    def deleteImages = executeAndLog(deleteByQuery(index, matchAllQuery()), s"Deleting images")

    Await.result(deleteImages, fiveSeconds)
    eventually(timeout(fiveSeconds), interval(oneHundredMilliseconds))(totalImages shouldBe 0)
  }

}
