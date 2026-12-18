package com.gu.mediaservice.lib.auth

import com.gu.mediaservice.lib.config.Services
import org.scalatest.funspec.AnyFunSpec
import org.scalatestplus.mockito.MockitoSugar.mock
import org.mockito.Mockito.when
import play.api.mvc.RequestHeader

class ApiAccessorTest extends AnyFunSpec {
  describe("ApiAccessor") {
    describe("v1 key format") {
      it("ApiAccessor should parse a key without a tier") {
        val key = "name"
        val apiAccessor = ApiAccessor(key)
        assert(apiAccessor.identity == "name")
        assert(apiAccessor.tier == Internal)
      }
      it("ApiAccessor should parse a key with a tier") {
        val key = "name\nsyndication"
        val apiAccessor = ApiAccessor(key)
        assert(apiAccessor.identity == "name")
        assert(apiAccessor.tier == Syndication)
      }
      it("ApiAccessor should parse a key with an unknown tier") {
        val key = "name\nunknown"
        val apiAccessor = ApiAccessor(key)
        assert(apiAccessor.identity == "name")
        assert(apiAccessor.tier == ReadOnly)
      }
    }

    describe("v2 key format") {
      it("defaults keys without a tier or permissions to read-only while preserving expiry and version") {
        val apiAccessor = ApiAccessor("""{"name":"name","principalType":"machine","expiresAt":"2027-02-01T00:00:00Z"}""")
        assert(apiAccessor.identity == "name")
        assert(apiAccessor.tier == ReadOnly)
        assert(apiAccessor.version == 2)
        assert(apiAccessor.expiresAt.contains(java.time.Instant.parse("2027-02-01T00:00:00Z")))
      }
      it("rejects legacy keys with non-empty or empty permissions") {
        List(TestKeys.v2KeyWithPermissions, TestKeys.v2KeyNoPermissions).foreach { key =>
          intercept[IllegalArgumentException](ApiAccessor(key))
        }
      }
      it("uses explicit tiers and sets the principal type") {
        val tiers = List("internal" -> Internal, "administrator" -> Administrator, "readonly" -> ReadOnly, "syndication" -> Syndication)
        tiers.foreach { case (name, tier) =>
          val key = s"""{"name":"test","principalType":"machine","tier":"$name"}"""
          val accessor = ApiAccessor(key)
          assert(accessor.tier == tier)
          assert(accessor.version == 2)
          assert(accessor.principalType.contains(Machine))
        }
      }
      it("rejects malformed or invalid V2 keys instead of falling back to V1") {
        List(
          """{"name":"test","principalType":"machine","tier":"unknown"}""",
          """{"name":"test","principalType":"machine","tier":42}""",
          """{"name":"test","principalType":"machine","tier":null}""",
          """{"name":"test","principalType":"machine","tier":"internal","permissions":[]}""",
          """{"name":"test","principalType":"machine","permissions":null}""",
          """{"name":"test","principalType":"invalid"}""",
          """{"name":"test","principalType":"machine","expiresAt":"invalid"}""",
          """{"name":"test","tier":"internal"}""",
          """{"name":"test""""
        ).foreach(key => intercept[IllegalArgumentException](ApiAccessor(key)))
      }
    }

    describe("hasAccess") {
      def mockRequest(method: String, host: String, path: String): RequestHeader = {
        val request = mock[RequestHeader]
        when(request.method).thenReturn(method)
        when(request.host).thenReturn(host)
        when(request.path).thenReturn(path)
        request
      }

      it("should allow Administrator tier access to any request") {
        val apiAccessor = ApiAccessor("administrator-user", Administrator)
        val request = mockRequest("DELETE", "api.example.com", "/images/some-image")
        val services = mock[Services]
        when(services.apiHost).thenReturn("api.example.com")
        assert(ApiAccessor.hasAccess(apiAccessor, request, services))
      }
      it("should allow Internal tier access to unrelated POST requests") {
        val apiAccessor = ApiAccessor("internal-user", Internal)
        val request = mockRequest("POST", "api.example.com", "/images/some-image")
        val services = mock[Services]
        when(services.apiHost).thenReturn("api.example.com")
        assert(ApiAccessor.hasAccess(apiAccessor, request, services))
      }
      it("should deny Internal tier access to DELETE requests") {
        val apiAccessor = ApiAccessor("internal-user", Internal)
        val request = mockRequest("DELETE", "api.example.com", "/images/some-image")
        val services = mock[Services]
        when(services.apiHost).thenReturn("api.example.com")
        assert(!ApiAccessor.hasAccess(apiAccessor, request, services))
      }
      it("should deny Internal tier access to image upload and restore endpoints") {
        val apiAccessor = ApiAccessor("internal-user", Internal)
        val services = mock[Services]
        List("/prepare", "/images", "/enqueueDerivativeImage", "/images/restore").foreach { path =>
          assert(!ApiAccessor.hasAccess(apiAccessor, mockRequest("POST", "loader.example.com", path), services), path)
        }
      }
      it("should not block other methods or similar paths for Internal tier") {
        val apiAccessor = ApiAccessor("internal-user", Internal)
        val services = mock[Services]
        val requests = List(
          mockRequest("GET", "loader.example.com", "/images"),
          mockRequest("PUT", "loader.example.com", "/images"),
          mockRequest("POST", "loader.example.com", "/images/other"),
          mockRequest("POST", "loader.example.com", "/prepare-extra"),
          mockRequest("POST", "cropper.example.com", "/crops"),
          mockRequest("POST", "usage.example.com", "/usages/print")
        )
        requests.foreach(request => assert(ApiAccessor.hasAccess(apiAccessor, request, services)))
      }
      it("should not change other tiers' access to image upload paths") {
        val services = mock[Services]
        List("/prepare", "/images", "/enqueueDerivativeImage", "/images/restore").foreach { path =>
          val request = mockRequest("POST", "loader.example.com", path)
          assert(ApiAccessor.hasAccess(ApiAccessor("admin", Administrator), request, services))
          assert(!ApiAccessor.hasAccess(ApiAccessor("readonly", ReadOnly), request, services))
          assert(!ApiAccessor.hasAccess(ApiAccessor("syndication", Syndication), request, services))
        }
      }
      it("should allow ReadOnly tier access to GET requests") {
        val apiAccessor = ApiAccessor("readonly-user", ReadOnly)
        val request = mockRequest("GET", "api.example.com", "/images/some-image")
        val services = mock[Services]
        when(services.apiHost).thenReturn("api.example.com")
        assert(ApiAccessor.hasAccess(apiAccessor, request, services))
      }
      it("should deny ReadOnly tier access to non-GET requests") {
        val apiAccessor = ApiAccessor("readonly-user", ReadOnly)
        val request = mockRequest("POST", "api.example.com", "/images/some-image")
        val services = mock[Services]
        when(services.apiHost).thenReturn("api.example.com")
        assert(!ApiAccessor.hasAccess(apiAccessor, request, services))
      }
      it("should allow Syndication tier access to GET requests on /images path from the correct host") {
        val apiAccessor = ApiAccessor("syndication-user", Syndication)
        val request = mockRequest("GET", "api.example.com", "/images/some-image")
        val services = mock[Services]
        when(services.apiHost).thenReturn("api.example.com")
        assert(ApiAccessor.hasAccess(apiAccessor, request, services))
      }
      it("should deny Syndication tier access to non-GET requests or incorrect paths or hosts") {
        val apiAccessor = ApiAccessor("syndication-user", Syndication)
        val invalidRequests = List(
          mockRequest("POST", "api.example.com", "/images/some-image"),
          mockRequest("GET", "api.example.com", "/other-path"),
          mockRequest("GET", "otherhost.com", "/images/some-image")
        )
        val services = mock[Services]
        when(services.apiHost).thenReturn("api.example.com")
        invalidRequests.foreach { request =>
          assert(!ApiAccessor.hasAccess(apiAccessor, request, services))
        }
      }
    }
  }
}
