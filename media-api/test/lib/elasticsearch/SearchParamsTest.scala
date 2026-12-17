package lib.elasticsearch

import com.gu.mediaservice.lib.auth.Authentication.{Principal, UserPrincipal}
import org.scalatest.funspec.AnyFunSpec
import org.scalatest.matchers.should.Matchers
import play.api.mvc.{AnyContentAsEmpty, Security}
import play.api.test.FakeRequest

class SearchParamsTest extends AnyFunSpec with Matchers {

  it("reads comma-separated orQuery names from the request and keeps them for pagination links") {
    val rawRequest = FakeRequest("GET", "/images?q=cats&orQuery=staff,%20illustrators,,staff").withBody[Any](AnyContentAsEmpty)
    val request = new Security.AuthenticatedRequest[Any, Principal](
      UserPrincipal("Test", "User", "test@example.test"),
      rawRequest
    )
    val params = SearchParams(request)

    params.orQueries shouldBe List("staff", "illustrators")
    SearchParams.toStringMap(params).get("orQuery") shouldBe Some("staff,illustrators")
  }
}
