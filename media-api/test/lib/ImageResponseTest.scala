package lib

import com.gu.mediaservice.lib.argo.model.Link
import com.gu.mediaservice.lib.auth.Internal
import com.gu.mediaservice.lib.aws.S3
import com.gu.mediaservice.lib.config.RuntimeUsageRightsConfig
import com.gu.mediaservice.lib.logging.MarkerMap
import com.gu.mediaservice.model._
import com.gu.mediaservice.model.leases.{AllowUseLease, DenyUseLease, LeasesByMedia, MediaLease}
import com.gu.mediaservice.model.usage.{PendingUsageStatus, PrintUsage, Usage}
import lib.elasticsearch.{Fixtures, SourceWrapper}
import org.joda.time.DateTime
import org.joda.time.DateTime.now
import org.mockito.Mockito.when
import org.scalatest.funspec.AnyFunSpec
import org.scalatest.matchers.should.Matchers
import org.scalatestplus.mockito.MockitoSugar
import play.api.libs.json._

import java.net.URI

class ImageResponseTest extends AnyFunSpec with Matchers with Fixtures with MockitoSugar {

  val mediaApiConfig: MediaApiConfig = buildMediaApiConfig(Map(
    "field.aliases" -> List(
      Map(
        "elasticsearchPath" -> "fileMetadata.xmp.org:ProgrammeMaker",
        "alias" -> "orgProgrammeMaker",
        "label" -> "Organization Programme Maker",
        "displaySearchHint" -> false
      ),
      Map(
        "elasticsearchPath" -> "fileMetadata.xmp.aux:Lens",
        "alias" -> "auxLens",
        "label" -> "Aux Lens",
        "displaySearchHint" -> false
      ),
      Map(
        "elasticsearchPath" -> "fileMetadata.iptc.Caption Writer/Editor",
        "alias" -> "captionWriter",
        "label" -> "Caption Writer / Editor",
        "displaySearchHint" -> true
      ),
      Map(
        "elasticsearchPath" -> "fileMetadata.c2pa.isAvailable",
        "alias" -> "c2paMetadataAvailable",
        "label" -> "C2PA Metadata Available",
        "displaySearchHint" -> true,
        "matchViaExistence" -> true
      )
    )
  ))

  private val imgproxySettings: Map[String, Any] = Map(
    "images.imgproxy.enabled" -> true,
    "images.imgproxy.key" -> "736563726574",
    "images.imgproxy.salt" -> "68656c6c6f",
    "domain.root" -> "example.test"
  )
  private val watermarkEnabled = "images.imgproxy.watermark.enabled"
  private val watermarkRestrictions = "images.imgproxy.watermark.restrictions"
  private val watermarkOpacity = "images.imgproxy.watermark.opacity"

  private def watermarkSettings(restrictions: String*): Map[String, Any] = Map(
    watermarkEnabled -> true,
    watermarkRestrictions -> restrictions.toList
  )

  private def previewImage(rights: UsageRights): Image = {
    val image = createImage("imgproxy-watermark-test", rights)
    image.copy(metadata = image.metadata.copy(credit = Some("Credit"), description = Some("Description")))
  }

  private def imageResponseFor(config: MediaApiConfig, quotas: UsageQuota = mock[UsageQuota]): ImageResponse = {
    val s3Client = new S3(config) {
      override def signUrl(
        bucket: String,
        url: URI,
        image: Image,
        expiration: DateTime,
        imageType: ImageFileType
      ): String = s"https://s3.example.com/$bucket${url.getPath}"
    }
    new ImageResponse(config, s3Client, quotas)
  }

  private def wrapped(image: Image): SourceWrapper[Image] = SourceWrapper(Json.toJson(image), image, "test_index")

  private def signedResponse(
    response: ImageResponse,
    image: Image,
    withWritePermission: Boolean = false
  ): (Seq[String], List[Link]) = {
    val (json, links, _) = response.create(
      id = image.id,
      imageWrapper = wrapped(image),
      withWritePermission = withWritePermission,
      withDeleteImagePermission = false,
      withDeleteCropsOrUsagePermission = false,
      tier = Internal,
      withSignedOptimisedUrls = true
    )(MarkerMap())
    val urls = (json \ "signedOptimisedUrls").as[Seq[JsObject]].map(url => (url \ "url").as[String])
    (urls, links)
  }

  private def previewUrls(response: ImageResponse, image: Image): Seq[String] =
    signedResponse(response, image)._1 ++ Seq(Source, OptimisedPng).map { assetType =>
      response.imgproxyResizedUrl(image, assetType, 640, 480, None)
    }

  private def signedPath(url: String, config: MediaApiConfig): String = {
    val urlPath = new URI(url).getPath
    val basePath = Option(new URI(config.imgproxyUri).getPath).getOrElse("").stripSuffix("/")
    val pathAndSignature = urlPath.stripPrefix(basePath).stripPrefix("/")
    val signatureEnd = pathAndSignature.indexOf('/')
    assert(signatureEnd > 0, s"Expected a signed imgproxy path in $url")
    val signature = pathAndSignature.take(signatureEnd)
    val path = pathAndSignature.drop(signatureEnd)
    config.imgproxySigning.map(_.sign(path)) shouldBe Some(signature)
    path
  }

  private def assertWatermarkedAndSigned(url: String, config: MediaApiConfig): Unit =
    signedPath(url, config) should include ("/wm:0.5:ce:0:0:0.25/")

  private def useLease(image: Image): MediaLease =
    MediaLease(id = None, leasedBy = None, notes = None, mediaId = image.id)

  describe("updateUsageRights (legacy category mapping)") {
    it("should map a legacy category onto its composite replacement when that replacement is in config.applicableUsageRights") {
      PayToUse.allCategories.list.toList should contain(Chargeable.category)

      val imageResponse = new ImageResponse(
        mediaApiConfigWithApplicableUsageRights(List("com.gu.mediaservice.model.PayToUse")),
        null, null
      )
      val source = Json.obj("usageRights" -> Json.obj("category" -> Chargeable.category))
      val result = source.transform(imageResponse.updateUsageRights(source)).get

      (result \ "usageRights" \ "category").as[String] shouldBe PayToUse.category
      (result \ "usageRights" \ "legacyCategory").as[String] shouldBe Chargeable.category
    }

    it("should leave a legacy category untouched when its composite replacement is not in config.applicableUsageRights") {
      val imageResponse = new ImageResponse(
        mediaApiConfigWithApplicableUsageRights(List("com.gu.mediaservice.model.Chargeable")),
        null, null
      )
      val source = Json.obj("usageRights" -> Json.obj("category" -> Chargeable.category))
      val result = source.transform(imageResponse.updateUsageRights(source)).get

      (result \ "usageRights" \ "category").as[String] shouldBe Chargeable.category
      (result \ "usageRights" \ "legacyCategory").toOption shouldBe None
    }

    describe("legacy category field mapping") {
      it("should map a legacy category's supplier field onto creator when replaced by PublisherPhotography") {
        PublisherPhotography.legacyCategories should contain(CommissionedAgency.category)

        val imageResponse = new ImageResponse(
          mediaApiConfigWithApplicableUsageRights(List("com.gu.mediaservice.model.PublisherPhotography")),
          null, null
        )
        val source = Json.obj("usageRights" -> Json.obj("category" -> CommissionedAgency.category, "supplier" -> "Corbis"))
        val result = source.transform(imageResponse.updateUsageRights(source)).get

        (result \ "usageRights" \ "category").as[String] shouldBe PublisherPhotography.category
        (result \ "usageRights" \ "legacyCategory").as[String] shouldBe CommissionedAgency.category
        (result \ "usageRights" \ "creator").as[String] shouldBe "Corbis"
      }

      it("should still map a legacy photographer field onto creator when replaced by PublisherPhotography") {
        val imageResponse = new ImageResponse(
          mediaApiConfigWithApplicableUsageRights(List("com.gu.mediaservice.model.PublisherPhotography")),
          null, null
        )
        val source = Json.obj("usageRights" -> Json.obj("category" -> StaffPhotographer.category, "photographer" -> "Jane Doe"))
        val result = source.transform(imageResponse.updateUsageRights(source)).get

        (result \ "usageRights" \ "creator").as[String] shouldBe "Jane Doe"
      }

      it("should map a legacy category's suppliers field onto source when replaced by PRAndThirdParty") {
        PRAndThirdParty.legacyCategories should contain(Composite.category)

        val imageResponse = new ImageResponse(
          mediaApiConfigWithApplicableUsageRights(List("com.gu.mediaservice.model.PRAndThirdParty")),
          null, null
        )
        val source = Json.obj("usageRights" -> Json.obj("category" -> Composite.category, "suppliers" -> "REX/Getty Images"))
        val result = source.transform(imageResponse.updateUsageRights(source)).get

        (result \ "usageRights" \ "category").as[String] shouldBe PRAndThirdParty.category
        (result \ "usageRights" \ "legacyCategory").as[String] shouldBe Composite.category
        (result \ "usageRights" \ "source").as[String] shouldBe "REX/Getty Images"
      }

      it("should pass a legacy category's own source field through untouched when replaced by PRAndThirdParty") {
        PRAndThirdParty.legacyCategories should contain(Screengrab.category)

        val imageResponse = new ImageResponse(
          mediaApiConfigWithApplicableUsageRights(List("com.gu.mediaservice.model.PRAndThirdParty")),
          null, null
        )
        val source = Json.obj("usageRights" -> Json.obj("category" -> Screengrab.category, "source" -> "BBC News"))
        val result = source.transform(imageResponse.updateUsageRights(source)).get

        (result \ "usageRights" \ "category").as[String] shouldBe PRAndThirdParty.category
        (result \ "usageRights" \ "legacyCategory").as[String] shouldBe Screengrab.category
        (result \ "usageRights" \ "source").as[String] shouldBe "BBC News"
      }
    }
  }

  it("should replace \\r linebreaks with \\n") {
    val text = "Here is some text\rthat spans across\rmultiple lines\r"
    val normalisedText = ImageResponse.normaliseNewlineChars(text)
    normalisedText shouldBe "Here is some text\nthat spans across\nmultiple lines\n"
  }

  it("should replace \\r\\n linebreaks with \\n") {
    val text = "Here is some text\r\nthat spans across\r\nmultiple lines\r\n"
    val normalisedText = ImageResponse.normaliseNewlineChars(text)
    normalisedText shouldBe "Here is some text\nthat spans across\nmultiple lines\n"
  }

  it("not cause a stack overflow when many consecutive newline characters are present") {
    val text = "\n\r\n\n\n\r\r\r\n" * 10000
    val normalisedText = ImageResponse.normaliseNewlineChars(text)
    normalisedText shouldBe "\n"
  }

  it("should not touch \\n linebreaks") {
    val text = "Here is some text\nthat spans across\nmultiple lines\n"
    val normalisedText = ImageResponse.normaliseNewlineChars(text)
    normalisedText shouldBe "Here is some text\nthat spans across\nmultiple lines\n"
  }

  it("should indicate if image can be deleted" +
    "(it can be deleted if there is no exports or usages)") {

    import TestUtils._

    val testCrop = Crop(Some("crop-id"), None, None, CropSpec("test-uri", Bounds(0, 0, 0, 0), None, rotation = None), None, Nil)
    val testUsage = Usage(id = "usage-id", references = Nil, platform = PrintUsage, media = "test", status = PendingUsageStatus, dateAdded = None, dateRemoved = None, now())

    val imgWithNoExportsAndUsages = img
    import ImageResponse.canImgBeDeleted
    canImgBeDeleted(imgWithNoExportsAndUsages) shouldEqual true
    val imgWithExportsAndUsages = img.copy(exports = List(testCrop)).copy(usages = List(testUsage))
    canImgBeDeleted(imgWithExportsAndUsages) shouldEqual false
    val imgWithOnlyUsages = img.copy(usages = List(testUsage))
    canImgBeDeleted(imgWithOnlyUsages) shouldEqual false
    val imgWithOnlyExports = img.copy(exports = List(testCrop))
    canImgBeDeleted(imgWithOnlyExports) shouldEqual false
  }

  it("should extract set of configured alias fields from sourcewrapper if fields exist in image") {
    val image = createImage(
      id = "test-image-with-filemetadata",
      agency,
      fileMetadata = Some(FileMetadata(
        iptc = Map(
          "Caption/Abstract" -> "the description",
          "Caption Writer/Editor" -> "the editor"
        ),
        exif = Map(
          "Copyright" -> "the copyright",
          "Artist" -> "the artist"
        ),
        xmp = Map(
          "foo" -> JsString("bar"),
          "toolong" -> JsString(stringLongerThan(100000)),
          "org:ProgrammeMaker" -> JsString("xmp programme maker"),
          "aux:Lens" -> JsString("xmp aux lens")
        )))
    )
    val json = Json.toJson(image)
    val sourceWrapper = SourceWrapper[Image](json, image, fromIndex="test_index")

    val extractedFields = ImageResponse.extractAliasFieldValues(mediaApiConfig, sourceWrapper)

    extractedFields.nonEmpty shouldEqual true
    // 3 regular fields plus c2paMetadataAvailable, which is always present for matchViaExistence
    // fields (as an explicit `false` here, since this image has no c2pa data - see below)
    extractedFields should have length 4

    extractedFields.contains("orgProgrammeMaker" -> JsString("xmp programme maker")) shouldEqual true
    extractedFields.contains("auxLens" -> JsString("xmp aux lens")) shouldEqual true
    extractedFields.contains("captionWriter" -> JsString("the editor")) shouldEqual true
    extractedFields.contains("c2paMetadataAvailable" -> JsBoolean(false)) shouldEqual true
  }

  it("should return only the matchViaExistence alias fields (as false) if no other configured alias fields exist in image") {
    val image = createImage(
      id = "test-image-with-no-filemetadata",
      agency,
      fileMetadata = Some(FileMetadata())
    )
    val json = Json.toJson(image)
    val sourceWrapper = SourceWrapper[Image](json, image, fromIndex="test_index")

    val extractedFields = ImageResponse.extractAliasFieldValues(mediaApiConfig, sourceWrapper)

    extractedFields shouldEqual Seq("c2paMetadataAvailable" -> JsBoolean(false))
  }

  it("should extract a matchViaExistence alias field as true when the underlying field is present") {
    val image = createImage(
      id = "test-image-with-c2pa",
      agency,
      fileMetadata = Some(FileMetadata(c2pa = FileMetadata.C2paAvailable))
    )
    val json = Json.toJson(image)
    val sourceWrapper = SourceWrapper[Image](json, image, fromIndex="test_index")

    val extractedFields = ImageResponse.extractAliasFieldValues(mediaApiConfig, sourceWrapper)

    extractedFields.contains("c2paMetadataAvailable" -> JsBoolean(true)) shouldEqual true
  }

  it("should extract a matchViaExistence alias field as false, rather than omitting it, when the underlying field is absent") {
    val image = createImage(
      id = "test-image-without-c2pa",
      agency,
      fileMetadata = Some(FileMetadata(c2pa = FileMetadata.NoC2PA))
    )
    val json = Json.toJson(image)
    val sourceWrapper = SourceWrapper[Image](json, image, fromIndex="test_index")

    val extractedFields = ImageResponse.extractAliasFieldValues(mediaApiConfig, sourceWrapper)

    extractedFields.contains("c2paMetadataAvailable" -> JsBoolean(false)) shouldEqual true
  }

  describe("imgproxy watermarking") {
    it("requires signing when watermarking is enabled") {
      val error = intercept[IllegalArgumentException] {
        buildMediaApiConfig(watermarkSettings("no_rights") + ("domain.root" -> "example.test"))
      }
      error.getMessage should include ("requires images.imgproxy.key and images.imgproxy.salt")
    }

    it("requires a non-empty list of download check IDs when enabled") {
      val missing = Map(watermarkEnabled -> true)
      val empty = watermarkSettings()
      Seq(missing, empty).foreach { settings =>
        val error = intercept[IllegalArgumentException](buildMediaApiConfig(imgproxySettings ++ settings))
        error.getMessage should include (s"$watermarkRestrictions must not be empty")
      }
      Seq("unknown_check", "missing_credit", "missing_description").foreach { id =>
        val error = intercept[IllegalArgumentException] {
          buildMediaApiConfig(imgproxySettings ++ watermarkSettings("no_rights", id))
        }
        error.getMessage should include (s"unknown download check IDs: $id")
      }
    }

    it("uses fractional opacity at the 0 and 100 percent boundaries and keeps the configured style") {
      Seq((0, "0.0"), (100, "1.0")).foreach { case (percent, fraction) =>
        val config = buildMediaApiConfig(imgproxySettings ++ watermarkSettings("no_rights") ++ Map(
          watermarkOpacity -> percent,
          "images.imgproxy.watermark.position" -> "soea",
          "images.imgproxy.watermark.scale" -> 0.5
        ))
        previewUrls(imageResponseFor(config), previewImage(NoRights)).foreach { url =>
          signedPath(url, config) should include (s"/wm:$fraction:soea:0:0:0.5/")
        }
      }
    }

    it("rejects out-of-range opacity only when enabled") {
      val image = previewImage(NoRights)
      val baseline = previewUrls(imageResponseFor(buildMediaApiConfig(imgproxySettings)), image)
      Seq(-1, 101).foreach { opacity =>
        val settings = imgproxySettings ++ watermarkSettings("no_rights") + (watermarkOpacity -> opacity)
        val error = intercept[IllegalArgumentException](buildMediaApiConfig(settings))
        error.getMessage should include (s"$watermarkOpacity must be between 0 and 100")

        val disabled = buildMediaApiConfig(settings + (watermarkEnabled -> false))
        previewUrls(imageResponseFor(disabled), image) shouldBe baseline
      }
    }

    it("signs a watermarked URL at every configured size and on both resized preview paths") {
      val config = buildMediaApiConfig(imgproxySettings ++ watermarkSettings("no_rights"))
      val response = imageResponseFor(config)
      val sourceImage = previewImage(NoRights)
      val pngImage = sourceImage.copy(optimisedPng = Some(sourceImage.source.copy(
        file = new URI(s"${sourceImage.source.file}-optimised.png"),
        mimeType = Some(Png)
      )))

      Seq(sourceImage, pngImage).foreach { image =>
        val (urls, _) = signedResponse(response, image)
        urls should have size (config.imgproxySignedSizes.size)
        urls.foreach(assertWatermarkedAndSigned(_, config))
      }
      Seq(Source, OptimisedPng).foreach { assetType =>
        assertWatermarkedAndSigned(response.imgproxyResizedUrl(pngImage, assetType, 640, 480, None), config)
      }
    }

    Seq(
      ("no rights", "no_rights", NoRights),
      ("chargeable category", "paid_image", Chargeable()),
      ("paid agency", "paid_image", agency),
      ("conditional category", "conditional_paid", Handout()),
      ("free-text restriction", "conditional_paid", staffPhotographer.copy(restrictions = Some("Limited use")))
    ).foreach { case (description, checkId, rights) =>
      it(s"watermarks a $description image when only $checkId is configured") {
        val config = buildMediaApiConfig(imgproxySettings ++ watermarkSettings(checkId))
        previewUrls(imageResponseFor(config), previewImage(rights)).foreach(assertWatermarkedAndSigned(_, config))
      }
    }

    it("watermarks when the quota check fails for a free agency supplier") {
      val config = buildMediaApiConfig(imgproxySettings ++ watermarkSettings("over_quota") + (
        "usageRightsConfigProvider" -> Map(
          "className" -> classOf[RuntimeUsageRightsConfig].getCanonicalName,
          "config" -> Map("freeSuppliers" -> List(agency.supplier))
        )
      ))
      val quotas = mock[UsageQuota]
      when(quotas.isOverQuota(agency)).thenReturn(true)
      val image = previewImage(agency)
      previewUrls(imageResponseFor(config, quotas), image).foreach(assertWatermarkedAndSigned(_, config))
      previewUrls(imageResponseFor(config), image).foreach { url =>
        signedPath(url, config) should not include ("/wm:")
      }
    }

    it("uses programme usage restrictions and honours an active allow-use lease") {
      val image = previewImage(ProgrammesOrganisationOwned())
      val leased = image.copy(leases = LeasesByMedia.build(List(useLease(image))))
      Seq("conditional_paid", "paid_image").foreach { id =>
        val config = buildMediaApiConfig(imgproxySettings ++ watermarkSettings(id) +
          ("usageRestrictions" -> Map(ProgrammesOrganisationOwned.category -> "Requires a lease")))
        val response = imageResponseFor(config)
        previewUrls(response, image).foreach(assertWatermarkedAndSigned(_, config))
        previewUrls(response, leased).foreach { url =>
          signedPath(url, config) should not include ("/wm:")
        }
      }
    }

    it("applies active deny-use leases but ignores expired, future and syndication-only leases") {
      val config = buildMediaApiConfig(imgproxySettings ++ watermarkSettings("paid_image", "current_deny_lease"))
      val response = imageResponseFor(config)
      val free = previewImage(staffPhotographer)
      val paid = previewImage(Chargeable())
      val allow = useLease(free)
      val deny = allow.copy(access = DenyUseLease)
      val ranAt = now()

      def withLeases(image: Image, leases: MediaLease*): Image =
        image.copy(leases = LeasesByMedia.build(leases.toList))

      val denied = withLeases(free, deny)
      previewUrls(response, denied).foreach(assertWatermarkedAndSigned(_, config))
      val denyOnly = buildMediaApiConfig(imgproxySettings ++ watermarkSettings("current_deny_lease"))
      previewUrls(imageResponseFor(denyOnly), denied).foreach(assertWatermarkedAndSigned(_, denyOnly))
      val freeUrls = previewUrls(response, free)
      Seq(
        deny.copy(endDate = Some(ranAt.minusDays(1))),
        deny.copy(startDate = Some(ranAt.plusDays(1))),
        createSyndicationLease(allowed = false, imageId = free.id)
      ).foreach { lease =>
        previewUrls(response, withLeases(free, lease)) shouldBe freeUrls
      }
      Seq(
        allow.copy(endDate = Some(ranAt.minusDays(1))),
        allow.copy(startDate = Some(ranAt.plusDays(1))),
        createSyndicationLease(allowed = true, imageId = paid.id)
      ).foreach { lease =>
        previewUrls(response, withLeases(paid, lease)).foreach(assertWatermarkedAndSigned(_, config))
      }
      previewUrls(response, withLeases(paid, allow, deny)).foreach { url =>
        signedPath(url, config) should not include ("/wm:")
      }
    }

    it("leaves URLs identical when watermarking is unset, disabled, or no listed check fails") {
      val absent = buildMediaApiConfig(imgproxySettings)
      val image = previewImage(NoRights)
      val baseline = previewUrls(imageResponseFor(absent), image)
      baseline.foreach { url => signedPath(url, absent) should not include ("/wm:") }

      Seq(
        watermarkSettings("no_rights") + (watermarkEnabled -> false),
        watermarkSettings("unknown_check", "missing_credit") + (watermarkEnabled -> false),
        watermarkSettings("conditional_paid")
      ).foreach { settings =>
        val config = buildMediaApiConfig(imgproxySettings ++ settings)
        previewUrls(imageResponseFor(config), image) shouldBe baseline
      }
    }

    Seq(false, true).foreach { restrictDownload =>
      it(s"watermarks every viewer's preview without changing links with restrictDownload=$restrictDownload") {
        val settings = imgproxySettings + ("restrictDownload" -> restrictDownload)
        val config = buildMediaApiConfig(settings ++ watermarkSettings("paid_image"))
        val enabled = imageResponseFor(config)
        val disabled = imageResponseFor(buildMediaApiConfig(settings))
        val image = previewImage(Chargeable())
        val (standardUrls, standardLinks) = signedResponse(enabled, image)
        val (writerUrls, writerLinks) = signedResponse(enabled, image, withWritePermission = true)

        writerUrls shouldBe standardUrls
        writerUrls.foreach(assertWatermarkedAndSigned(_, config))
        writerLinks shouldBe signedResponse(disabled, image, withWritePermission = true)._2
        writerLinks.map(_.rel) should contain allOf ("download", "downloadOptimised", "crops")
        standardLinks shouldBe signedResponse(disabled, image)._2
        standardLinks.exists(_.rel == "download") shouldBe !restrictDownload
      }
    }
  }
}
