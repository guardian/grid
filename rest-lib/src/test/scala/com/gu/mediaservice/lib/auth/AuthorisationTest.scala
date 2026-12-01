package com.gu.mediaservice.lib.auth

import com.gu.mediaservice.lib.auth.Authentication.{MachinePrincipal, Request, UserPrincipal}
import com.gu.mediaservice.lib.auth.provider.AuthorisationProvider
import com.gu.permissions.PermissionDefinition
import org.scalamock.scalatest.AsyncMockFactory
import org.scalatest.freespec.AsyncFreeSpec
import org.scalatest.matchers.should.Matchers
import org.scalatest.{BeforeAndAfterAll, EitherValues}
import play.api.mvc.{AnyContent, Result, Results, Security}

import scala.concurrent.Future

class AuthorisationTest extends AsyncFreeSpec with Matchers with EitherValues with BeforeAndAfterAll with AsyncMockFactory {
  private val dave = UserPrincipal("Dave", "Bowman", "dave")
  private val internalMachine = MachinePrincipal(ApiAccessor("hal", Internal))
  private val adminMachine = MachinePrincipal(ApiAccessor("admin", Administrator))
  private val roMachine = MachinePrincipal(ApiAccessor("machine", ReadOnly))
  private val syndicationMachine = MachinePrincipal(ApiAccessor("machine", Syndication))
  private val editMetadata = Permissions.EditMetadata
  private val uploadImages = Permissions.UploadImages
  private val machineWithEditPermission = MachinePrincipal(ApiAccessor("machine", PermissionTier(Seq(editMetadata.definition).flatten)))
  "hasPermissionTo (context)" - {
    "delegates to provider when a user principal" in {
      val mockProvider = mock[AuthorisationProvider]
      (mockProvider.hasPermissionTo _).expects(editMetadata, dave).returning(true).once()
      val auth = new Authorisation(mockProvider, executionContext)
      val filter = auth.hasPermissionTo(editMetadata)
      filter(dave) shouldBe true
    }
    "shortcuts when a machine principal is presented with an internal tier or permission tier" - {
      val mockProvider = mock[AuthorisationProvider]
      val auth = new Authorisation(mockProvider, executionContext)
      "internal should always be allowed" in {
        (mockProvider.hasPermissionTo _).expects(editMetadata, *).returns(true).never()
        val filter = auth.hasPermissionTo(editMetadata)
        filter(internalMachine) shouldBe true
      }

      "isUploaderOrHasPermission for machine principals" - {
        "uses tier permissions without delegating to the provider" in {
          val mockProvider = mock[AuthorisationProvider]
          val auth = new Authorisation(mockProvider, executionContext)
          val deleteImage = Permissions.DeleteImage
          auth.isUploaderOrHasPermission(adminMachine, "", deleteImage) shouldBe true
          auth.isUploaderOrHasPermission(internalMachine, "", editMetadata) shouldBe true
          auth.isUploaderOrHasPermission(internalMachine, "", deleteImage) shouldBe false
          auth.isUploaderOrHasPermission(machineWithEditPermission, "", editMetadata) shouldBe true
          auth.isUploaderOrHasPermission(machineWithEditPermission, "", uploadImages) shouldBe false
          auth.isUploaderOrHasPermission(roMachine, "", editMetadata) shouldBe false
          auth.isUploaderOrHasPermission(syndicationMachine, "", editMetadata) shouldBe false
        }
      }

      "permission tier with the correct permission should always be allowed" in {
        val filter = auth.hasPermissionTo(editMetadata)
        filter(machineWithEditPermission) shouldBe true
      }

      "permission tier with the incorrect permission should not be allowed" in {
        (mockProvider.hasPermissionTo _).expects(uploadImages, *).returns(true).never()
        val filter = auth.hasPermissionTo(uploadImages)
        filter(machineWithEditPermission) shouldBe false
      }

      "others should be delegated to the provider" in {
        (mockProvider.hasPermissionTo _).expects(editMetadata, *).returns(false).twice()
        val filter = auth.hasPermissionTo(editMetadata)
        filter(roMachine) shouldBe false
        filter(syndicationMachine) shouldBe false
      }
    }
  }

  "actionFilterFor" - {
    val badResult = Results.Unauthorized("Sorry dave, I'm afraid I can't do that")
    val block: Request[AnyContent] => Future[Result] = _ => Future.successful(Results.Ok("OK"))

    "should delegate to provider and return result if allowed" in {
      val mockProvider = mock[AuthorisationProvider]
      (mockProvider.hasPermissionTo _).expects(editMetadata, dave).returning(true).once()
      val auth = new Authorisation(mockProvider, executionContext)
      val filter = auth.actionFilterFor(editMetadata, badResult)
      val req: Request[AnyContent] = new Security.AuthenticatedRequest(dave, null)
      filter.invokeBlock(req, block).map { result =>
        result shouldBe Results.Ok("OK")
      }
    }

    "should delegate to provider and return badResult if not allowed" in {
      val mockProvider = mock[AuthorisationProvider]
      (mockProvider.hasPermissionTo _).expects(editMetadata, dave).returning(false).once()
      val auth = new Authorisation(mockProvider, executionContext)
      val filter = auth.actionFilterFor(editMetadata, badResult)
      val req: Request[AnyContent] = new Security.AuthenticatedRequest(dave, null)
      filter.invokeBlock(req, block).map { result =>
        result shouldBe badResult
      }
    }
  }

}
