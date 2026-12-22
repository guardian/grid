package controllers

import java.net.URI
import com.gu.contentapi.client.model.ItemQuery
import com.gu.mediaservice.lib.argo.ArgoHelpers
import com.gu.mediaservice.lib.argo.model.{EntityResponse, Link, Action => ArgoAction}
import com.gu.mediaservice.lib.auth.{Authentication, Authorisation}
import com.gu.mediaservice.lib.aws.UpdateMessage
import com.gu.mediaservice.lib.logging.{LogMarker, MarkerMap}
import com.gu.mediaservice.lib.play.RequestLoggingFilter
import com.gu.mediaservice.lib.usage.UsageBuilder
import com.gu.mediaservice.model.usage.{MediaUsage, SyndicatedUsageStatus, Usage, UsageNotice, UsageStatus}
import com.gu.mediaservice.syntax.MessageSubjects
import lib._
import model._
import play.api.libs.json.{JsArray, JsError, JsValue, Json}
import play.api.mvc._
import play.utils.UriEncoding

import scalaz.std.list._
import scalaz.std.scalaFuture._
import scalaz.syntax.foldable._
import scalaz.syntax.functor._

import scala.concurrent.{ExecutionContext, Future}
import scala.util.Try
import scala.util.control.NonFatal

class UsageApi(
  auth: Authentication,
  authorisation: Authorisation,
  usageTable: UsageTable,
  usageGroupOps: UsageGroupOps,
  notifications: Notifications,
  config: UsageConfig,
  usageRecorder: UsageGroupRecorder,
  liveContentApi: LiveContentApi,
  override val controllerComponents: ControllerComponents,
  playBodyParsers: PlayBodyParsers
)(
  implicit val ec: ExecutionContext
) extends BaseController with MessageSubjects with ArgoHelpers {

  private val AuthenticatedAndAuthorisedToDeleteCropsOrUsages = auth andThen authorisation.CommonActionFilters.authorisedForDeleteCropsOrUsages

  private def wrapUsage(usage: Usage): EntityResponse[Usage] = {
    EntityResponse(
      uri = usageUri(usage.id),
      data = usage
    )
  }

  private def usageUri(usageId: String): Option[URI] = {
    val encodedUsageId = UriEncoding.encodePathSegment(usageId, "UTF-8")
    Try { URI.create(s"${config.usageUri}/usages/$encodedUsageId") }.toOption
  }

  val indexResponse = {
    val indexData = Map("description" -> "This is the Usage Recording service")
    val indexLinks = List(
      Link("usages-by-media", s"${config.usageUri}/usages/media/{id}"),
      Link("usages-by-id", s"${config.usageUri}/usages/{id}")
    )

    val printPostUri = URI.create(s"${config.usageUri}/usages/print")
    val syndicationPostUri = URI.create(s"${config.usageUri}/usages/syndication")
    val actions = List(
      ArgoAction("print-usage", printPostUri, "POST"),
      ArgoAction("syndication-usage", syndicationPostUri, "POST"),
    )

    respond(indexData, indexLinks, actions)
  }
  def index = auth { indexResponse }

  def forUsage(usageId: String) = auth.async { req =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "get-usage",
      "requestId" -> RequestLoggingFilter.getRequestId(req),
      "usageId" -> usageId,
    )
    logger.info(logMarker, s"Request for single usage $usageId")
    val usageFuture = usageTable.queryByUsageId(usageId)

    usageFuture.map[play.api.mvc.Result]((mediaUsageOption: Option[MediaUsage]) => {
      mediaUsageOption.foldLeft(
        respondNotFound("No usages found.")
      )((_, mediaUsage: MediaUsage) => {
        val usage = UsageBuilder.build(mediaUsage)
        val mediaId = mediaUsage.mediaId

        val uri = usageUri(usage.id)
        val links = List(
          Link("media", s"${config.services.apiBaseUri}/images/$mediaId"),
          Link("media-usage", s"${config.services.usageBaseUri}/usages/media/$mediaId")
        )

        respond[Usage](data = usage, uri = uri, links = links)
      })
    }).recover { case error: Exception =>
      logger.error(logMarker, "UsageApi returned an error.", error)
      respondError(InternalServerError, "usage-retrieve-failed", error.getMessage)
    }

  }

  private def recordUsageGroups(groups: Seq[WithLogMarker[UsageGroup]]): Future[Result] =
    groups.toList
      .foldLeftM(())((_, group) =>
        usageRecorder.record(group).recoverWith { case NonFatal(error) =>
          logger.error(group.logMarker, s"Failed to record usage group ${group.value.grouping}", error)
          Future.failed(error)
        }
      )
      .as(Accepted)
      .recover { case NonFatal(error) =>
        respondError(
          InternalServerError,
          "usage-group-record-failed",
          Option(error.getMessage).getOrElse("Failed to record usage group")
        )
      }

  def reindexForContent(contentId: String) = auth.async { req =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "reindex-for-content",
      "requestId" -> RequestLoggingFilter.getRequestId(req),
      "contentId" -> contentId,
    )

    val query = liveContentApi.usageQuery(contentId)

    liveContentApi.getResponse(query).flatMap { response =>
      response.content match {
        case Some(content) =>
          ContentHelpers
            .getContentFirstPublished(content)
            .map(LiveContentItem(content, _, isReindex = true))
            .fold(Future.unit)(_.emitAsUsageGroup(usageRecorder, usageGroupOps))
            .map(_ => Accepted)
        case _ =>
          Future.successful(NotFound)
      }
    }.recover { case NonFatal(error) =>
      logger.error(logMarker, s"UsageApi reindex for content ($contentId) failed!", error)
      InternalServerError
    }
  }

  def forMedia(mediaId: String) = auth.allowInnerService.async { req =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "usages-for-media-id",
      "requestId" -> RequestLoggingFilter.getRequestId(req),
      "image-id" -> mediaId,
    )

    val usagesFuture = usageTable.queryByImageId(mediaId)

    usagesFuture.map[play.api.mvc.Result]((mediaUsages: List[MediaUsage]) => {
      val usages = mediaUsages.map(UsageBuilder.build)

      usages match {
        case Nil => respondNotFound("No usages found.")
        case _ =>
          val uri = Try { URI.create(s"${config.services.usageBaseUri}/usages/media/$mediaId") }.toOption
          val links = List(
            Link("media", s"${config.services.apiBaseUri}/images/$mediaId")
          )

          respondCollection[EntityResponse[Usage]](
            uri = uri,
            links = links,
            data = usages.map(wrapUsage)
          )
      }
    }).recover {
      case error: BadInputException =>
        logger.error(logMarker, "UsageApi returned an error.", error)
        respondError(BadRequest, "image-usage-retrieve-failed", error.getMessage)
      case error: Exception =>
        logger.error(logMarker, "UsageApi returned an error.", error)
        respondError(InternalServerError, "image-usage-retrieve-failed", error.getMessage)
    }
  }

  val maxPrintRequestLength: Int = 1024 * config.maxPrintRequestLengthInKb
  val setPrintRequestBodyParser: BodyParser[JsValue] = playBodyParsers.json(maxLength = maxPrintRequestLength)

  def setPrintUsages = auth.async(setPrintRequestBodyParser) { req =>
    val printUsageRequestResult = req.body.validate[PrintUsageRequest]
    printUsageRequestResult.fold(
      e => Future.successful(
        respondError(BadRequest, "print-usage-request-parse-failed", JsError.toJson(e).toString)
      ),
      printUsageRequest => {
        implicit val logMarker: LogMarker = MarkerMap(
          "requestType" -> "set-print-usages",
          "requestId" -> RequestLoggingFilter.getRequestId(req),
        )
        val usageGroups = usageGroupOps.build(printUsageRequest.printUsageRecords)
        recordUsageGroups(usageGroups.map(WithLogMarker.includeUsageGroup))
      }
    )
  }

  def setSyndicationUsages() = auth.async(parse.json) { req =>
    val syndicationUsageRequest = (req.body \ "data").validate[SyndicationUsageRequest]
    syndicationUsageRequest.fold(
      e => Future.successful(respondError(
        BadRequest,
        errorKey = "syndication-usage-parse-failed",
        errorMessage = JsError.toJson(e).toString
      )),
      sur => {
        implicit val logMarker: LogMarker = MarkerMap(
          "requestType" -> "set-syndication-usages",
          "requestId" -> RequestLoggingFilter.getRequestId(req),
          "image-id" -> sur.mediaId,
        ) ++ apiKeyMarkers(req.user.accessor)

        logger.info(logMarker, "recording syndication usage")
        val group = usageGroupOps.build(sur)
        recordUsageGroups(Seq(WithLogMarker.includeUsageGroup(group)))
      }
    )
  }

  def setFrontUsages() = auth.async(parse.json) { req =>
    val request = (req.body \ "data").validate[FrontUsageRequest]
    request.fold(
      e => Future.successful(respondError(
        BadRequest,
        errorKey = "front-usage-parse-failed",
        errorMessage = JsError.toJson(e).toString
      )),
      fur => {
        implicit val logMarker: LogMarker = MarkerMap(
          "requestType" -> "set-front-usages",
          "requestId" -> RequestLoggingFilter.getRequestId(req),
          "image-id" -> fur.mediaId,
        ) ++ apiKeyMarkers(req.user.accessor)
        logger.info(logMarker, "recording front usage")
        val group = usageGroupOps.build(fur)
        recordUsageGroups(Seq(WithLogMarker.includeUsageGroup(group)))
      }
    )
  }

  def setDownloadUsages() = auth.async(parse.json) { req =>
    val request = (req.body \ "data").validate[DownloadUsageRequest]
    request.fold(
      e => Future.successful(respondError(
        BadRequest,
        errorKey = "download-usage-parse-failed",
        errorMessage = JsError.toJson(e).toString
      )),
      usageRequest => {
        implicit val logMarker: LogMarker = MarkerMap(
          "requestType" -> "set-download-usages",
          "requestId" -> RequestLoggingFilter.getRequestId(req),
          "image-id" -> usageRequest.mediaId,
        ) ++ apiKeyMarkers(req.user.accessor)
        logger.info(logMarker, "recording download usage")
        val group = usageGroupOps.build(usageRequest)
        recordUsageGroups(Seq(WithLogMarker.includeUsageGroup(group)))
      }
    )
  }

  def setChildUsages() = auth.allowInnerService.async(parse.json) { req =>
    val request = (req.body \ "data").validate[ChildUsageRequest]
    request.fold(
      e => Future.successful(respondError(
        BadRequest,
        errorKey = "child-usage-parse-failed",
        errorMessage = JsError.toJson(e).toString
      )),
      usageRequest => {
        implicit val logMarker: LogMarker = MarkerMap(
          "requestType" -> "set-child-usages",
          "requestId" -> RequestLoggingFilter.getRequestId(req),
          "image-id" -> usageRequest.mediaId,
          "child-id" -> usageRequest.childMediaId,
          "status" -> usageRequest.status
        ) ++ apiKeyMarkers(req.user.accessor)
        logger.info(logMarker, "recording child usage")
        val group = usageGroupOps.build(usageRequest)
        recordUsageGroups(Seq(WithLogMarker.includeUsageGroup(group)))
      }
    )
  }

  def updateUsageStatus(mediaId: String, usageId: String) =
    AuthenticatedAndAuthorisedToDeleteCropsOrUsages.async(parse.json) { req => {
    val request = (req.body \ "data").validate[UsageStatus]
    request.fold(
      e => Future.successful(
        respondError(
          BadRequest,
          errorKey = "update-image-usage-status-failed",
          errorMessage = JsError.toJson(e).toString()
        )
      ),
      usageStatus => {
        implicit val logMarker: LogMarker = MarkerMap(
          "requestType" -> "update-usage-status",
          "requestId" -> RequestLoggingFilter.getRequestId(req),
          "usageStatus" -> usageStatus.toString,
          "image-id" -> mediaId,
          "usage-id" -> usageId,
        ) ++ apiKeyMarkers(req.user.accessor)
        logger.info(logMarker, "recording usage status  update")

        usageTable.queryByUsageId(usageId).map {
          case Some(mediaUsage) if mediaUsage.mediaId == mediaId =>
            val updatedStatusMediaUsage = mediaUsage.copy(status = usageStatus)
            usageTable.update(updatedStatusMediaUsage)
            val usageNotice = UsageNotice(mediaId,
              JsArray(Seq(Json.toJson(UsageBuilder.build(updatedStatusMediaUsage)))))
            val updateMessage = UpdateMessage(
              subject = UpdateUsageStatus, id = Some(mediaId),
              usageNotice = Some(usageNotice)
            )
            notifications.publish(updateMessage)
            Ok
          case _ =>
            NotFound
        }
      }
    )
  }}

  def deleteSingleUsage(mediaId: String, usageId: String) = AuthenticatedAndAuthorisedToDeleteCropsOrUsages.async { req =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "delete-usage",
      "requestId" -> RequestLoggingFilter.getRequestId(req),
      "image-id" -> mediaId,
      "usage-id" -> usageId,
    )

    usageTable.queryByUsageId(usageId).map {
      case Some(mediaUsage) =>
        usageTable.deleteRecord(mediaUsage)
        val updateMessage = UpdateMessage(subject = DeleteSingleUsage, id = Some(mediaId), usageId = Some(usageId))
        notifications.publish(updateMessage)
        Ok
      case None =>
        NotFound
    }

  }

  def deleteUsagesByIds(mediaId: String) = AuthenticatedAndAuthorisedToDeleteCropsOrUsages.async(parse.json) { req =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "delete-usages-by-ids",
      "requestId" -> RequestLoggingFilter.getRequestId(req),
      "image-id" -> mediaId,
    )

    (req.body \ "data").validate[DeleteUsagesByIdsRequest].fold(
      errors => Future.successful(
        respondError(
          BadRequest,
          errorKey = "delete-usages-by-ids-parse-failed",
          errorMessage = JsError.toJson(errors).toString
        )
      ),
      request => {
        val usageIds = request.usageIds.map(_.trim).filter(_.nonEmpty).distinct

        if (usageIds.isEmpty) {
          Future.successful(
            respondError(BadRequest, "delete-usages-by-ids-empty", "At least one usage ID is required")
          )
        } else {
          Future.sequence(
            usageIds.map(usageId => usageTable.queryByUsageId(usageId).map(usageId -> _))
          ).map { resolvedUsages =>
            val missingUsageIds = resolvedUsages.collect { case (usageId, None) => usageId }
            val usagesForOtherMedia = resolvedUsages.collect {
              case (usageId, Some(mediaUsage)) if mediaUsage.mediaId != mediaId => usageId
            }

            if (missingUsageIds.nonEmpty) {
              respondError(
                NotFound,
                "usages-not-found",
                s"No usages found for IDs: ${missingUsageIds.mkString(", ")}"
              )
            } else if (usagesForOtherMedia.nonEmpty) {
              respondError(
                BadRequest,
                "usage-media-mismatch",
                s"Usages do not belong to media $mediaId: ${usagesForOtherMedia.mkString(", ")}"
              )
            } else {
              resolvedUsages.collect { case (usageId, Some(mediaUsage)) => (usageId, mediaUsage) }.foreach {
                case (usageId, mediaUsage) =>
                usageTable.deleteRecord(mediaUsage)
                notifications.publish(
                  UpdateMessage(subject = DeleteSingleUsage, id = Some(mediaId), usageId = Some(usageId))
                )
              }
              Ok
            }
          }.recover { case error: Exception =>
            logger.error(logMarker, "Failed to delete usages by ID", error)
            respondError(InternalServerError, "delete-usages-by-ids-failed", error.getMessage)
          }
        }
      }
    )
  }

  def deleteUsages(mediaId: String) = AuthenticatedAndAuthorisedToDeleteCropsOrUsages.async { req =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "delete-usages",
      "requestId" -> RequestLoggingFilter.getRequestId(req),
      "image-id" -> mediaId,
    )
    usageTable.queryByImageId(mediaId).map(usages => {
      usages.foreach(usageTable.deleteRecord)
    }).recover {
      case error: BadInputException =>
        logger.warn(logMarker, "UsageApi returned an error.", error)
        respondError(BadRequest, "image-usage-delete-failed", error.getMessage)
      case error: Exception =>
        logger.error(logMarker, "UsageApi returned an error.", error)
        respondError(InternalServerError, "image-usage-delete-failed", error.getMessage)
    }

    val updateMessage = UpdateMessage(subject = DeleteUsages, id = Some(mediaId))
    notifications.publish(updateMessage)
    Future.successful(Ok)
  }
}
