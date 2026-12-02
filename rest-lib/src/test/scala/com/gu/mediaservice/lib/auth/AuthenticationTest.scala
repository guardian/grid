package com.gu.mediaservice.lib.auth

import com.gu.mediaservice.GridClient
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.{Materializer, SystemMaterializer}
import com.gu.mediaservice.lib.auth.Authentication.{MachinePrincipal, OnBehalfOfPrincipal, UserPrincipal}
import com.gu.mediaservice.lib.auth.provider.AuthenticationProvider.RedirectUri
import com.gu.mediaservice.lib.auth.provider._
import com.gu.mediaservice.lib.config.{CommonConfig, GridConfigResources, ServiceHosts, Services}
import com.gu.mediaservice.lib.play.RequestLoggingFilter
import org.joda.time.{DateTime, DateTimeZone}
import org.scalatest.freespec.AsyncFreeSpec
import org.scalatest.matchers.should.Matchers
import org.scalatest.{BeforeAndAfterAll, EitherValues}
import org.scalatestplus.play.PlaySpec
import play.api.{Configuration, Environment}
import play.api.http.Status
import play.api.inject.ApplicationLifecycle
import play.api.libs.crypto.CookieSigner
import play.api.libs.json.{Format, Json}
import play.api.libs.typedmap.{TypedKey, TypedMap}
import play.api.libs.ws.{DefaultWSCookie, WSRequest}
import play.api.mvc.{Cookie, DiscardingCookie, PlayBodyParsers, RequestHeader, Result, Results}
import play.api.test.Helpers.defaultAwaitTimeout
import play.api.test.{FakeRequest, Helpers, WsTestClient}
import play.libs.ws.WSCookie

import java.lang.IllegalStateException
import scala.concurrent.ExecutionContext.global
import scala.concurrent.Future
import scala.util.Try

//noinspection NotImplementedCode,SpellCheckingInspection
class AuthenticationTest extends AsyncFreeSpec with Matchers with EitherValues with BeforeAndAfterAll {

  implicit val actorSystem: ActorSystem = ActorSystem()
  private implicit val materializer: Materializer = SystemMaterializer(actorSystem).materializer

  private val signer = new CookieSigner {
    override def sign(message: String, key: Array[Byte]): String = "signature"
    override def sign(message: String): String = "signature"
  }

  private val COOKIE_NAME = "TestGridAuth"
  private val HEADER_NAME = "X-TestMachine-Auth"
  private case class AuthToken(firstName: String, lastName: String, email: String, expired: Boolean, veryExpired: Boolean) {
    def user: UserPrincipal = UserPrincipal(firstName, lastName, email)
  }
  private implicit val cookieFormats: Format[AuthToken] = Json.format[AuthToken]
  private def makeCookie(firstName: String = "Test", lastName: String = "User", email: String = "test@user", expired: Boolean = false, veryExpired: Boolean = false): Cookie = {
    val data = AuthToken(firstName, lastName, email, expired, veryExpired)
    val value = Json.stringify(Json.toJson(data))
    Cookie(COOKIE_NAME, value)
  }
  private def parseCookie(cookie: Cookie): Option[AuthToken] = {
    Try(Json.parse(cookie.value)).toOption.flatMap(_.asOpt[AuthToken])
  }

  def makeAuthenticationInstance(testProviders: AuthenticationProviders): Authentication = {
    val applicationLifecycle = new ApplicationLifecycle {
      override def addStopHook(hook: () => Future[_]): Unit = {}
      override def stop(): Future[_] = Future.successful(())
    }
    val config = new CommonConfig(GridConfigResources(
      Configuration.load(Environment.simple()),
      actorSystem,
      applicationLifecycle
    )){}
    new Authentication(
      config = config,
      providers = testProviders,
      parser = PlayBodyParsers().default,
      executionContext = global
    )
  }

  "authenticationStatus" - {
    val testProviders = AuthenticationProviders(
      new UserAuthenticationProvider {
        override def authenticateRequest(request: RequestHeader): AuthenticationStatus = {
          request.cookies.get(COOKIE_NAME) match {
            case None => NotAuthenticated
            case Some(cookie) =>
              parseCookie(cookie) match {
                case None => Invalid("Token not valid")
                case Some(token@AuthToken(_, _, _, true, false)) => GracePeriod(token.user)
                case Some(token@AuthToken(_, _, _, _, true)) => Expired(token.user)
                case Some(token) if token.email == "test@user" => Authenticated(token.user)
                case Some(token) => NotAuthorised(s"${token.email} not authorised")
              }
          }
        }

        override def sendForAuthentication: Option[RequestHeader => Future[Result]] = ???
        override def sendForAuthenticationCallback: Option[(RequestHeader, Option[RedirectUri]) => Future[Result]] = ???
        override def flushToken: Option[(RequestHeader, Result) => Result] = Some({(_: RequestHeader, result: Result) =>
          result.discardingCookies(DiscardingCookie(COOKIE_NAME))
        })
        override def onBehalfOf(request: Authentication.Principal): Either[String, WSRequest => WSRequest] = ???
      },
      new MachineAuthenticationProvider {
        override def authenticateRequest(request: RequestHeader): ApiAuthenticationStatus = {
          request.headers.get(HEADER_NAME) match {
            case None => NotAuthenticated
            case Some(key) if key.startsWith("key-") && key.endsWith("-blocked") => NotAuthorised(s"$key is blocked")
            case Some(key) if key.startsWith("key-") => Authenticated(MachinePrincipal(ApiAccessor(key, Internal)))
            case Some(_) => Invalid("Key doesn't start with 'key-'")
          }
        }
        override def onBehalfOf(request: Authentication.Principal): Either[String, WSRequest => WSRequest] = ???
      },
      new InnerServiceAuthenticationProvider(signer, serviceName = "tests")
    )

    val auth = makeAuthenticationInstance(testProviders)

    def serviceRequest = FakeRequest().withBody("").withHeaders(
      "X-Inner-Service-Identity" -> "thrall",
      "X-Inner-Service-UUID" -> "test-uuid",
      "X-Inner-Service-Timestamp" -> DateTime.now(DateTimeZone.UTC).toString,
      "X-Inner-Service-Signature" -> "signature"
    )

    "allowInnerService" - {
      "should reject service credentials without endpoint opt-in" in {
        val action = auth.async(_ => Future.successful(Results.Ok))
        Helpers.call(action, serviceRequest).map { result =>
          result.header.status shouldBe Status.UNAUTHORIZED
        }
      }

      "should accept service credentials and log the principal when opted in" in {
        val action = auth.allowInnerService.async { request =>
          Future.successful(Results.Ok(request.user.accessor.identity))
        }
        Helpers.call(action, serviceRequest).map { result =>
          result.header.status shouldBe Status.OK
          Helpers.contentAsString(Future.successful(result)) shouldBe "thrall"
          result.attrs.get(RequestLoggingFilter.requestPrincipal).map(_.accessor.identity) shouldBe Some("thrall")
        }
      }

      "should preserve user and API authentication when opted in" in {
        val action = auth.allowInnerService.async { request =>
          Future.successful(Results.Ok(request.user.accessor.identity))
        }
        for {
          userResult <- Helpers.call(action, FakeRequest().withBody("").withCookies(makeCookie()))
          apiResult <- Helpers.call(action, FakeRequest().withBody("").withHeaders(HEADER_NAME -> "key-client"))
        } yield {
          userResult.header.status shouldBe Status.OK
          Helpers.contentAsString(Future.successful(userResult)) shouldBe "test@user"
          apiResult.header.status shouldBe Status.OK
          Helpers.contentAsString(Future.successful(apiResult)) shouldBe "key-client"
        }
      }

      "should not run an opted-in handler without credentials" in {
        val action = auth.allowInnerService.async(_ => fail("Unauthenticated handler ran"))
        Helpers.call(action, FakeRequest().withBody("")).map { result =>
          result.header.status shouldBe Status.UNAUTHORIZED
        }
      }

      "should reject invalid service signatures without falling back to user credentials" in {
        val action = auth.allowInnerService.async(_ => fail("Invalid service signature reached handler"))
        val request = serviceRequest.withCookies(makeCookie())
          .withHeaders("X-Inner-Service-Signature" -> "invalid")
        Helpers.call(action, request).map { result =>
          result.header.status shouldBe Status.UNAUTHORIZED
        }
      }

      "should bind signatures to raw request paths and methods" in {
        val contentSigner = new CookieSigner {
          override def sign(message: String, key: Array[Byte]): String = message
          override def sign(message: String): String = message
        }
        val provider = new InnerServiceAuthenticationProvider(contentSigner, "tests")
        WsTestClient.withClient { client =>
          val path = "/images/a%2Fb?include=fileMetadata"
          val signed = provider.signRequest(client.url(s"https://example.com$path").withMethod("GET"))
          val headers = signed.headers.toSeq.flatMap { case (name, values) => values.map(name -> _) }

          provider.authenticateRequest(FakeRequest("GET", path).withHeaders(headers: _*)) shouldBe a[Authenticated]
          provider.authenticateRequest(
            FakeRequest("GET", "/images/different?include=fileMetadata").withHeaders(headers: _*)
          ) shouldBe Invalid("Invalid inner service signature")
          provider.authenticateRequest(
            FakeRequest("POST", path).withHeaders(headers: _*)
          ) shouldBe Invalid("Invalid inner service signature")
          provider.authenticateRequest(
            FakeRequest("GET", "/images/%").withHeaders(headers: _*)
          ) shouldBe Invalid("Invalid inner service signature")
          provider.authenticateRequest(
            FakeRequest("GET", path).withHeaders(headers.filterNot(_._1 == "X-Inner-Service-Identity"): _*)
          ) shouldBe Invalid("Invalid inner service signature")
        }
      }

      Seq("stale" -> -10000, "future" -> 10000).foreach { case (label, offset) =>
        s"should reject $label service timestamps outside the clock-skew window" in {
          val request = serviceRequest.withHeaders(
            "X-Inner-Service-Timestamp" -> DateTime.now(DateTimeZone.UTC).plusMillis(offset).toString
          )
          testProviders.innerServiceProvider.authenticateRequest(request) shouldBe Invalid("Invalid inner service signature")
        }
      }

      "should reject malformed service timestamps" in {
        val request = serviceRequest.withHeaders("X-Inner-Service-Timestamp" -> "invalid")
        testProviders.innerServiceProvider.authenticateRequest(request) shouldBe Invalid("Invalid inner service signature")
      }

      "should allow service timestamps slightly ahead of the receiver clock" in {
        val request = serviceRequest.withHeaders(
          "X-Inner-Service-Timestamp" -> DateTime.now(DateTimeZone.UTC).plusSeconds(1).toString
        )
        testProviders.innerServiceProvider.authenticateRequest(request) shouldBe a[Authenticated]
      }

      "should preserve the selected body parser for opted-in service requests" in {
        val action = auth.allowInnerService.async(PlayBodyParsers().json) { request =>
          Future.successful(Results.Ok(request.body))
        }
        val payload = Json.obj("data" -> "child-usage")
        Helpers.call(action, serviceRequest.withMethod("POST").withBody(payload)).map { result =>
          result.header.status shouldBe Status.OK
          Helpers.contentAsJson(Future.successful(result)) shouldBe payload
        }
      }
    }

    "should return unauthorised if request is empty (no headers)" in {
      val authStatus = auth.authenticationStatus(FakeRequest(), gracePeriodCountsAsAuthenticated = true)
      authStatus.left.value.map { result =>
        result.header.status shouldBe Status.UNAUTHORIZED
        Helpers.contentAsJson(Future.successful(result)).\("errorKey").as[String] shouldBe "authentication-failure"
      }
    }
    "should return invalid if the cookie is present but invalid" in {
      val request = FakeRequest().withCookies(Cookie(COOKIE_NAME, "garbage"))
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.left.value.map { result =>
        result.header.status shouldBe Status.UNAUTHORIZED
        Helpers.contentAsJson(Future.successful(result)).\("errorKey").as[String] shouldBe "authentication-failure"
      }
    }
    "should return user when valid" in {
      val request = FakeRequest().withCookies(makeCookie())
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.value shouldBe UserPrincipal("Test", "User", "test@user")
    }
    "should return user when expired but in grace period" in {
      val request = FakeRequest().withCookies(makeCookie(expired = true))
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.value shouldBe UserPrincipal("Test", "User", "test@user")
    }
    "should return expired when in grace period but authenticatedInGracePeriod is false" in {
      val request = FakeRequest().withCookies(makeCookie(expired = true))
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = false)
      authStatus.left.value.map { result =>
        result.header.status shouldBe 419
        Helpers.contentAsJson(Future.successful(result)).\("errorKey").as[String] shouldBe "authentication-expired"
      }
    }
    "should return 419 when expired" in {
      val request = FakeRequest().withCookies(makeCookie(veryExpired = true))
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.left.value.map { result =>
        result.header.status shouldBe 419
        Helpers.contentAsJson(Future.successful(result)).\("errorKey").as[String] shouldBe "authentication-expired"
      }
    }
    "should return forbidden when user is not authorised by provider" in {
      val request = FakeRequest().withCookies(makeCookie(email = "l33t@hacker"))
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.left.value.map { result =>
        result.header.status shouldBe Status.FORBIDDEN
        Helpers.contentAsJson(Future.successful(result)).\("errorKey").as[String] shouldBe "principal-not-authorised"
      }
    }
    "should authenticate with an API key" in {
      val request = FakeRequest().withHeaders(HEADER_NAME -> "key-client")
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.value shouldBe MachinePrincipal(ApiAccessor("key-client", Internal))
    }
    "should return unauthorised when the API key is garbage" in {
      val request = FakeRequest().withHeaders(HEADER_NAME -> "garbage")
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.left.value.map { result =>
        result.header.status shouldBe Status.UNAUTHORIZED
        Helpers.contentAsJson(Future.successful(result)).\("errorKey").as[String] shouldBe "authentication-failure"
      }
    }
    "should return forbidden if valid key is blocked" in {
      val request = FakeRequest().withHeaders(HEADER_NAME -> "key-is-blocked")
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.left.value.map { result =>
        result.header.status shouldBe Status.FORBIDDEN
        Helpers.contentAsJson(Future.successful(result)).\("errorKey").as[String] shouldBe "principal-not-authorised"
      }
    }
    "should prioritise machine authentication over user authentication" in {
      val request = FakeRequest().withCookies(makeCookie()).withHeaders(HEADER_NAME -> "key-client")
      val authStatus = auth.authenticationStatus(request, gracePeriodCountsAsAuthenticated = true)
      authStatus.value shouldBe MachinePrincipal(ApiAccessor("key-client", Internal))
    }
  }

  "GridClient should set write methods before signing" in {
    WsTestClient.withClient { client =>
      val services = new Services("example.com", ServiceHosts.guardianPrefixes, Set.empty)
      val gridClient = GridClient(services, services.apiBaseUri)(client)
      val stop = new IllegalStateException("Stop before sending HTTP")

      def checkMethod(expected: String)(request: WSRequest): WSRequest = {
        request.method shouldBe expected
        throw stop
      }

      intercept[IllegalStateException] {
        gridClient.postUsage("child", Json.obj(), checkMethod("POST"))
      } shouldBe stop
      intercept[IllegalStateException] {
        gridClient.putArchived("image-id", checkMethod("PUT"))
      } shouldBe stop
    }
  }

  "getOnBehalfOfPrincipal" - {
    val CookieKey: TypedKey[Cookie] = TypedKey("cookie-key")
    val HeaderKey: TypedKey[(String, String)] = TypedKey("header-key")
    val testProviders = AuthenticationProviders(
      new UserAuthenticationProvider {
        override def authenticateRequest(request: RequestHeader): AuthenticationStatus = ???
        override def sendForAuthentication: Option[RequestHeader => Future[Result]] = ???
        override def sendForAuthenticationCallback: Option[(RequestHeader, Option[RedirectUri]) => Future[Result]] = ???
        override def flushToken: Option[(RequestHeader, Result) => Result] = ???
        override def onBehalfOf(request: Authentication.Principal): Either[String, WSRequest => WSRequest] = request match {
          case UserPrincipal(_,_,_,attributes) if attributes.contains(CookieKey) => Right(req => req.addCookies(DefaultWSCookie(COOKIE_NAME, attributes.get(CookieKey).get.value)))
          case UserPrincipal(_, _, email, _) => Left(s"Unable to build onBehalfOf function for $email")
          case _ => throw new RuntimeException("Unexpected onBehalfOf case for test UserAuthenticationProvider")
        }
      },
      new MachineAuthenticationProvider {
        override def authenticateRequest(request: RequestHeader): ApiAuthenticationStatus = ???
        override def onBehalfOf(request: Authentication.Principal): Either[String, WSRequest => WSRequest] = request match {
          case MachinePrincipal(_, attributes) if attributes.contains(HeaderKey) => Right(req => req.addHttpHeaders(attributes.get(HeaderKey).get))
          case MachinePrincipal(ApiAccessor(identity, _, _, _), _) => Left(s"Unable to build onBehalfOf function for $identity")
          case _ => throw new RuntimeException("Unexpected onBehalfOf case for test MachineAuthenticationProvider")
        }
      },
      new InnerServiceAuthenticationProvider(signer, serviceName = "tests")
    )
    val auth: Authentication = makeAuthenticationInstance(testProviders)

    "sign originating service requests without pre-existing authentication headers" in {
      WsTestClient.withClient { client =>
        val request = auth.innerServiceCall(client.url("https://example.com/images/1"))
        request.headers.get("X-Inner-Service-Identity").flatMap(_.headOption) shouldBe Some("tests")
        request.headers.get("X-Inner-Service-Signature").flatMap(_.headOption) shouldBe Some("signature")
      }
    }

    "preserve the caller chain when signing on behalf of a service" in {
      val onBehalfOfFn = auth.getOnBehalfOfPrincipal(Authentication.InnerServicePrincipal("thrall"))
      WsTestClient.withClient { client =>
        val request = onBehalfOfFn(client.url("https://example.com/images/1"))
        request.headers.get("X-Inner-Service-Identity").flatMap(_.headOption) shouldBe Some("thrall via tests")
        request.headers.get("X-Inner-Service-Signature").flatMap(_.headOption) shouldBe Some("signature")
      }
    }

    "return function for user principal" in {
      val testUser = UserPrincipal("Test", "User", "test@user", TypedMap(CookieKey -> Cookie(COOKIE_NAME, "this is my cookie value")))
      val onBehalfOfFn: OnBehalfOfPrincipal = auth.getOnBehalfOfPrincipal(testUser)
      WsTestClient.withClient{ client =>
        val req = client.url("https://example.com")
        val modifiedReq = onBehalfOfFn(req)
        val maybeCookie = modifiedReq.cookies.find(_.name == COOKIE_NAME)
        maybeCookie.nonEmpty shouldBe true
        maybeCookie.get.name shouldBe COOKIE_NAME
        maybeCookie.get.value shouldBe "this is my cookie value"
      }
    }

    "fail to get function for user principal if the user doesn't have the cookie" in {
      val testUser = UserPrincipal("Test", "User", "test@user")
      the [IllegalStateException] thrownBy {
        val onBehalfOfFn: OnBehalfOfPrincipal = auth.getOnBehalfOfPrincipal(testUser)
      } should have message "Unable to build onBehalfOf function for test@user"
    }

    "return function for machine principal" in {
      val apiAccessor = MachinePrincipal(ApiAccessor("my-client-id", Internal), TypedMap(HeaderKey -> (HEADER_NAME -> "my-client-id-key")))
      val onBehalfOfFn: OnBehalfOfPrincipal = auth.getOnBehalfOfPrincipal(apiAccessor)
      WsTestClient.withClient{ client =>
        val req = client.url("https://example.com")
        val modifiedReq = onBehalfOfFn(req)
        val maybeHeader = modifiedReq.headers.get(HEADER_NAME)
        maybeHeader.nonEmpty shouldBe true
        maybeHeader.get.head shouldBe "my-client-id-key"
      }
    }

    "fail to get function for user principal if the api accessor doesn't have the header" in {
      val apiAccessor = MachinePrincipal(ApiAccessor("my-client-id", Internal))
      the [IllegalStateException] thrownBy {
        val onBehalfOfFn: OnBehalfOfPrincipal = auth.getOnBehalfOfPrincipal(apiAccessor)
      } should have message "Unable to build onBehalfOf function for my-client-id"
    }
  }
}
