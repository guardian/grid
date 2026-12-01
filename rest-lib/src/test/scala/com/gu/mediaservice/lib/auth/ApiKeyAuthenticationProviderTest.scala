package com.gu.mediaservice.lib.auth

import org.apache.pekko.actor.ActorSystem
import com.gu.mediaservice.lib.auth.Authentication.MachinePrincipal
import com.gu.mediaservice.lib.auth.provider.{ApiKeyAuthenticationProvider, Authenticated, AuthenticationProviderResources, ExpiredMachine, Invalid, NotAuthenticated, NotAuthorised}
import com.gu.mediaservice.lib.config.{CommonConfig, GridConfigResources}
import com.gu.mediaservice.lib.telemetry.Telemetry
import org.scalatest.Inside.inside
import org.scalatest.freespec.AsyncFreeSpec
import org.scalatest.matchers.should.Matchers
import org.scalatest.{BeforeAndAfterAll, EitherValues}
import org.scalatestplus.mockito.MockitoSugar.mock
import play.api.inject.ApplicationLifecycle
import play.api.mvc.DefaultControllerComponents
import play.api.test.{FakeRequest, WsTestClient}
import play.api.{Configuration, Environment}

import java.time.Instant
import scala.concurrent.ExecutionContext.global
import scala.concurrent.Future

//noinspection NotImplementedCode,SpellCheckingInspection
class ApiKeyAuthenticationProviderTest extends AsyncFreeSpec with Matchers with EitherValues with BeforeAndAfterAll {

  private val actorSystem: ActorSystem = ActorSystem()
  private val wsClient = new WsTestClient.InternalWSClient("https", 443)
  private val applicationLifecycle = new ApplicationLifecycle {
    override def addStopHook(hook: () => Future[_]): Unit = {}
    override def stop(): Future[_] = Future.successful(())
  }
  private val config = new CommonConfig(GridConfigResources(
    Configuration.load(Environment.simple()),
    actorSystem,
    applicationLifecycle
  )){}
  private val controllerComponents: DefaultControllerComponents = DefaultControllerComponents(null, null, null, null, null, global)
  private val resources = AuthenticationProviderResources(config, actorSystem, wsClient, controllerComponents, mock[Authorisation], mock[Telemetry])
  private def makeProvider(providerConfig: Configuration): ApiKeyAuthenticationProvider = new ApiKeyAuthenticationProvider(providerConfig, resources) {
    override def initialise(): Unit = { /* do nothing */ }

    override def shutdown(): Future[Unit] = { /* do nothing */
      Future.successful(())
    }

    override def keyStore: KeyStore = new KeyStore("not-used", resources.commonConfig) {
      override def lookupIdentity(key: String): Option[ApiAccessor] = {
        key match {
          case "key-chuckle" => Some(ApiAccessor("brothers", Internal))
          case "key-limited" => Some(ApiAccessor("locked-down", ReadOnly))
          case "key-expired" => Some(ApiAccessor("old-timer", Internal, Some(Instant.now().minusSeconds(60))))
          case "key-valid-future" => Some(ApiAccessor("future-timer", Internal, Some(Instant.now().plusSeconds(60))))
          case _ => None
        }
      }
    }
  }
  private val provider = makeProvider(Configuration.empty)

  "requestAuthentication" - {
    "should authenticate a valid key when explicitly enabled" in {
      val enabledProvider = makeProvider(Configuration("enabled" -> true))
      val request = FakeRequest().withHeaders(ApiKeyAuthenticationProvider.apiKeyHeaderName -> "key-chuckle")
      enabledProvider.authenticateRequest(request) shouldBe a[Authenticated]
    }
    "should reject keys without accessing the key store when disabled" in {
      val disabledProvider = new ApiKeyAuthenticationProvider(Configuration("enabled" -> false), resources) {
        override def keyStore: KeyStore = fail("Disabled API access must not look up keys")
      }
      Seq("key-chuckle", "key-banana").foreach { key =>
        val request = FakeRequest().withHeaders(ApiKeyAuthenticationProvider.apiKeyHeaderName -> key)
        disabledProvider.authenticateRequest(request) shouldBe NotAuthorised("API key access is disabled")
      }
      succeed
    }
    "should allow user authentication to proceed without an API key when disabled" in {
      val disabledProvider = makeProvider(Configuration("enabled" -> false))
      disabledProvider.authenticateRequest(FakeRequest()) shouldBe NotAuthenticated
    }
    "should return Authenticated if the key is valid" in {
      val testHeader = ApiKeyAuthenticationProvider.apiKeyHeaderName -> "key-chuckle"
      val status = provider.authenticateRequest(FakeRequest().withHeaders(testHeader))
      inside(status) {
        case Authenticated(MachinePrincipal(apiAccessor, attributes)) =>
          apiAccessor shouldBe ApiAccessor("brothers", Internal)
          attributes.contains(ApiKeyAuthenticationProvider.ApiKeyHeader) shouldBe true
          attributes.get(ApiKeyAuthenticationProvider.ApiKeyHeader) shouldBe Some(testHeader)
      }
    }
    "should return NotAuthenticated if the header is missing" in {
      val status = provider.authenticateRequest(FakeRequest())
      status shouldBe NotAuthenticated
    }
    "should return Invalid if the key is invalid" in {
      val testHeader = ApiKeyAuthenticationProvider.apiKeyHeaderName -> "key-banana"
      val status = provider.authenticateRequest(FakeRequest().withHeaders(testHeader))
      inside(status) {
        case Invalid(message, _) =>
          message shouldBe "API key not valid"
      }
    }
    "should return NotAuthorised if the key doesn't have enough permissions" in {
      val testHeader = ApiKeyAuthenticationProvider.apiKeyHeaderName -> "key-limited"
      val status = provider.authenticateRequest(FakeRequest().withHeaders(testHeader).withMethod("POST"))
      inside(status) {
        case NotAuthorised(message) =>
          message shouldBe "API key locked-down valid but not authorised for this request"
      }
    }
    "should return Invalid if the key has expired" in {
      val testHeader = ApiKeyAuthenticationProvider.apiKeyHeaderName -> "key-expired"
      val status = provider.authenticateRequest(FakeRequest().withHeaders(testHeader))
      inside(status) {
        case ExpiredMachine(apiAccessor) =>
          apiAccessor.identity shouldBe "old-timer"
      }
    }
    "should authenticate a key whose expiry is in the future" in {
      val testHeader = ApiKeyAuthenticationProvider.apiKeyHeaderName -> "key-valid-future"
      provider.authenticateRequest(FakeRequest().withHeaders(testHeader)) shouldBe a[Authenticated]
    }
  }
}
