package model

import com.gu.contentapi.client.model.v1.{Asset, AssetType, Element, ElementType}
import org.scalatest.funspec.AnyFunSpec
import org.scalatest.matchers.should.Matchers

class UsageGroupTest extends AnyFunSpec with Matchers {
  private def image(id: String, files: Option[String]*) =
    Element(id = id, relation = "main", `type` = ElementType.Image, assets = files.map(file => Asset(`type` = AssetType.Image, file = file)))

  describe("isGridImage") {
    it("accepts an image whose asset url contains the media id") {
      val id = "953f8b795a2257efc8f3d235c31e8663f7841cf4"
      UsageGroup.isGridImage(image(id, Some(s"https://media.guim.co.uk/$id/457_0_4553_3645/1000.jpg"))) shouldBe true
    }

    it("rejects an image embedded by url with a made-up media id") {
      val id = "417172e34ee234b72822aead1694c2c74ca5d5aa"
      UsageGroup.isGridImage(image(id, Some("https://uploads.guim.co.uk/NON_GRID_IMAGE.jpg"))) shouldBe false
    }

    it("rejects an image with no assets") {
      UsageGroup.isGridImage(image("abc")) shouldBe false
    }
  }
}
