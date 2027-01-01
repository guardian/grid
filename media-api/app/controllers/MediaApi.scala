package controllers

import com.github.blemale.scaffeine.{AsyncLoadingCache, Scaffeine}
import com.google.common.net.HttpHeaders
import com.gu.mediaservice.lib.argo._
import com.gu.mediaservice.lib.argo.model.{Action, _}
import com.gu.mediaservice.lib.auth.Authentication._
import com.gu.mediaservice.lib.auth.Permissions.{ArchiveImages, DeleteCropsOrUsages, EditMetadata, UploadImages, DeleteImage => DeleteImagePermission}
import com.gu.mediaservice.lib.auth._
import com.gu.mediaservice.lib.aws._
import com.gu.mediaservice.lib.config.Services
import com.gu.mediaservice.lib.formatting.printDateTime
import com.gu.mediaservice.lib.imaging.im4jwrapper.ExifTool
import com.gu.mediaservice.lib.imgproxy.ImgProxyUrlBuilder
import com.gu.mediaservice.lib.logging.{LogMarker, MarkerMap}
import com.gu.mediaservice.lib.metadata.SoftDeletedMetadataTable
import com.gu.mediaservice.lib.play.RequestLoggingFilter
import com.gu.mediaservice.model._
import com.gu.mediaservice.syntax.MessageSubjects
import com.gu.mediaservice.{GridClient, JsonDiff}
import com.sksamuel.elastic4s.requests.searches.queries.Query
import lib._
import lib.elasticsearch._
import lib.querysyntax.{Condition, Parser}
import models.UsagesInContent
import org.apache.http.entity.ContentType
import org.apache.pekko.stream.scaladsl.{FileIO, StreamConverters}
import org.http4s.UriTemplate
import org.joda.time.{DateTime, DateTimeZone}
import play.api.http.HttpEntity
import play.api.libs.json._
import play.api.libs.ws.WSClient
import play.api.mvc.Security.AuthenticatedRequest
import play.api.mvc._

import java.net.URI
import java.nio.file.{Files, Path, StandardCopyOption}
import scala.concurrent.duration.DurationInt
import scala.concurrent.{ExecutionContext, Future, blocking}
import scala.util.Try

object MediaApi {
  val InDesignOldIdentity = "InDesign (testing)"
  val InDesignIdentity = "InDesign"

  def shouldSkipUsageRecording(uri: String, user: String): Boolean =
    // We don't want to record usages for InDesign downloads for now
    uri.contains("download") && (user == InDesignIdentity || user == InDesignOldIdentity)

  def deletedImageUploaderScope(
    conditions: List[Condition],
    hasGlobalDeletePermission: Boolean,
    identity: String
  ): Option[String] =
    if (!hasGlobalDeletePermission && Parser.explicitlyIncludesDeleted(conditions)) Some(identity)
    else None
}

class MediaApi(
                auth: Authentication,
                messageSender: ThrallMessageSender,
                softDeletedMetadataTable: SoftDeletedMetadataTable,
                elasticSearch: ElasticSearch,
                imageResponse: ImageResponse,
                config: MediaApiConfig,
                previewContentApi: PreviewContentApi,
                override val controllerComponents: ControllerComponents,
                s3Client: S3,
                mediaApiMetrics: MediaApiMetrics,
                ws: WSClient,
                authorisation: Authorisation,
                embedder: Embedder,
)(implicit val ec: ExecutionContext) extends BaseController with MessageSubjects with ArgoHelpers with ContentDisposition {

  val services: Services = new Services(config.domainRoot, config.serviceHosts, Set.empty)
  val gridClient: GridClient = GridClient(services, services.apiBaseUri)(ws)

  // Process-local cache keyed on normalised query text. Stores the Bedrock Future so that
  // concurrent requests for the same query share a single in-flight Bedrock call, and
  // subsequent requests within the TTL window skip Bedrock entirely.
  private val embeddingCache: AsyncLoadingCache[String, List[Double]] = Scaffeine()
    .maximumSize(config.aiSearchEmbeddingCacheMaxSize)
    .buildAsyncFuture((normQuery: String) =>
      embedder.createQueryEmbedding(normQuery)(MarkerMap())
    )

  private val searchParamList = List(
    "q",
    "ids",
    "offset",
    "length",
    "orderBy",
    "since",
    "until",
    "modifiedSince",
    "modifiedUntil",
    "takenSince",
    "takenUntil",
    "uploadedBy",
    "archived",
    "valid",
    "free",
    "payType",
    "hasExports",
    "hasIdentifier",
    "missingIdentifier",
    "hasMetadata",
    "persisted",
    "usageStatus",
    "usagePlatform",
    "hasRightsAcquired",
    "syndicationStatus",
    "countAll",
    "persisted",
    "useAISearch",
    "vecWeight"
  ).mkString(",")

  private val searchLinkHref = s"${config.rootUri}/images{?$searchParamList}"

  private val searchLink = Link("search", searchLinkHref)


  private def indexResponse(user: Principal) = {
    val indexData = Json.obj(
      "description" -> "This is the Media API"
      // ^ Flatten None away
    )

    val userCanUpload: Boolean = authorisation.hasPermissionTo(UploadImages)(user)
    val userCanArchive: Boolean = authorisation.hasPermissionTo(ArchiveImages)(user)

    val maybeLoaderLink: Option[Link] = Some(Link("loader", config.loaderUri)).filter(_ => userCanUpload)
    val maybeArchiveLink: Option[Link] = Some(Link("archive", s"${config.metadataUri}/metadata/{id}/archived")).filter(_ => userCanArchive)
    val maybeCapiUsagesLink: Option[Link] = Some(Link("capiUsages", s"${config.rootUri}/capiUsages/{id}")).filter(_ => config.takedownEnabled)
    val maybeAiSearchLink: Option[Link] = Some(Link("ai-search", s"${config.rootUri}/images{?$searchParamList,aiQuery}"))
      .filter(_ => config.aiSearchEnabled && elasticSearch.includeDenseVectorMappings)
    val indexLinks = List(
      searchLink,
      Link("image",           s"${config.rootUri}/images/{id}"),
      // FIXME: credit is the only field available for now as it's the only on
      // that we are indexing as a completion suggestion
      Link("metadata-search", s"${config.rootUri}/suggest/metadata/{field}{?q}"),
      Link("label-search",    s"${config.rootUri}/images/edits/label{?q}"),
      Link("cropper",         config.cropperUri),
      Link("edits",           config.metadataUri),
      Link("session",         s"${config.authUri}/session"),
      Link("collections",     config.collectionsUri),
      Link("permissions",     s"${config.rootUri}/permissions"),
      Link("leases",          config.leasesUri),
      Link("syndicate-image", s"${config.rootUri}/images/{id}/{partnerName}/{startPending}/syndicateImage"),
      Link("undelete",        s"${config.rootUri}/images/{id}/undelete"),
      Link("usage",           config.usageUri),
    ) ++ maybeLoaderLink.toList ++ maybeArchiveLink.toList ++ maybeCapiUsagesLink.toList ++ maybeAiSearchLink.toList
    respond(indexData, indexLinks)
  }

  private def ImageCannotBeDeleted = respondError(MethodNotAllowed, "cannot-delete", "Cannot delete persisted images")
  private def ImageDeleteForbidden = respondError(Forbidden, "delete-not-allowed", "No permission to delete this image")
  private def ImageEditForbidden = respondError(Forbidden, "edit-not-allowed", "No permission to edit this image")
  private def ImageNotFound(id: String) = respondError(NotFound, "image-not-found", s"No image found with the given id $id")
  private def ExportNotFound = respondError(NotFound, "export-not-found", "No export found with the given id")

  def index = auth { request => indexResponse(request.user) }

  def getIncludedFromParams(request: AuthenticatedRequest[AnyContent, Principal]): List[String] = {
    val includedQuery: Option[String] = request.getQueryString("include")

    includedQuery.map(_.split(",").map(_.trim).toList).getOrElse(List())
  }

  def canUserDeleteCropsOrUsages(principal: Principal): Boolean =
    authorisation.hasPermissionTo(DeleteCropsOrUsages)(principal)

  private def isAvailableForSyndication(image: Image): Boolean = image.syndicationRights.exists(_.isAvailableForSyndication)

  // Syndication tier accessors should only be able to see/fetch details of images which
  // are available for syndication (according to their syndication rights status).
  // Any attempt to view/interact with other images should return a 404.
  // Other accessors should be able to view all images, though they may not be permitted
  // to make modifications, so other permission checks must be done and potentially result
  // in 403 Forbidden errors or equivalent.
  private def isVisibleToAccessor(principal: Principal, image: Image): Boolean = principal.accessor.tier match {
    case Syndication => isAvailableForSyndication(image)
    case _ => true
  }

  def getImage(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "get-image",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    getImageResponseFromES(id, request) map {
      case Some((_, imageData, imageLinks, imageActions)) =>
        respond(imageData, imageLinks, imageActions)
      case _ => ImageNotFound(id)
    }
  }
  def getCapiUsages(id: String) = auth.async { _ =>
    if(config.isDev) Future.successful(respond[List[UsagesInContent]](Nil))
    else {
      val composerDomain = config.composerDomain
      for {
        previewContent <- previewContentApi.findContentUsingImage(id)
        previewImages = previewContent.map(sr => UsagesInContent.fromSearchResponse(sr, composerDomain))
      } yield  {
        respond[List[UsagesInContent]](previewImages)
      }
    }
  }

  /**
    * Get the raw response from ElasticSearch.
    */
  def getImageFromElasticSearch(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "get-image-source",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    getImageResponseFromES(id, request) map {
      case Some((source, _, imageLinks, imageActions)) =>
        respond(source, imageLinks, imageActions)
      case _ => ImageNotFound(id)
    }
  }

  def uploadedBy(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "uploaded-by",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageUploaderById(id) map {
      case Some(uploadedBy) =>
        respond(uploadedBy)
      case _ => ImageNotFound(id)
    }
  }

  def diffProjection(id: String) = auth.allowInnerService.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "diff-projection",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    val onBehalfOfFn: OnBehalfOfPrincipal = auth.getOnBehalfOfPrincipal(request.user)
    for {
      maybeEsImage <- getImageResponseFromES(id, request)
      maybeEsJson = maybeEsImage.map{ case (source, _, _, _) => Json.toJson(source) }
      maybeProjectedImage <- gridClient.getImageLoaderProjection(id, onBehalfOfFn)
      maybeProjectedJson = maybeProjectedImage.map(Json.toJson(_))
    } yield {
      (maybeEsJson, maybeProjectedJson) match {
        case (None, None) => ImageNotFound(id)
        case (es, projected) => respond(JsonDiff.diff(
          es.getOrElse(JsObject.empty),
          projected.getOrElse(JsObject.empty)
        ))
      }
    }
  }

  def getImageFileMetadata(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "get-image-file-metadata",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) map {
      case Some(image) if isVisibleToAccessor(request.user, image) =>
        val links = List(
          Link("image", s"${config.rootUri}/images/$id")
        )
        respond(Json.toJson(image.fileMetadata), links)
      case _ => ImageNotFound(id)
    }
  }

  def getImageExports(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "get-image-exports",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) map {
      case Some(image) if isVisibleToAccessor(request.user, image) =>
        val links = List(
          Link("image", s"${config.rootUri}/images/$id")
        )
        respond(Json.toJson(image.exports), links)
      case _ => ImageNotFound(id)
    }
  }

  def getImageExport(imageId: String, exportId: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "get-image-export",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> imageId,
      "exportId" -> exportId,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(imageId) map {
      case Some(source) if isVisibleToAccessor(request.user, source) =>
        val exportOption = source.exports.find(_.id.contains(exportId))
        exportOption.foldLeft(ExportNotFound)((memo, export) => respond(export))
      case _ => ImageNotFound(imageId)
    }

  }

  def getSoftDeletedMetadata(id: String) = auth.allowInnerService.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "get-soft-deleted-metadata",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    softDeletedMetadataTable.getStatus(id)
      .map {
        case Some(scala.Right(record)) => respond(record)
        case Some(Left(error)) => respondError(BadRequest, "cannot-get", s"Cannot get soft-deleted metadata ${error}")
        case None => respondNotFound(s"No soft-deleted metadata found for image id: ${id}")
      }
      .recover{ case error => respondError(InternalServerError, "cannot-get", s"Cannot get soft-deleted metadata ${error}") }
  }

  def downloadImageExport(imageId: String, exportId: String, width: Int) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "download-image-export",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> imageId,
      "exportId" -> exportId,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(imageId) map {
      case Some(source) if isVisibleToAccessor(request.user, source) =>
        val maybeResult = for {
          export <- source.exports.find(_.id.contains(exportId))
          asset <- export.assets.find(_.dimensions.exists(_.width == width))
          s3Res = Try(s3Client.getObject(config.imgPublishingBucket, asset.file))
          _ = s3Res.failed.foreach { ex =>
            logger.error("Failed to fetch S3 object", ex)
          }
          s3Object  <- s3Res.toOption
          file = StreamConverters.fromInputStream(() => s3Object)
          entity = HttpEntity.Streamed(file, asset.size, asset.mimeType.map(_.name))
          result = Result(ResponseHeader(OK), entity).withHeaders("Content-Disposition" -> getContentDisposition(source, export, asset, config.shortenDownloadFilename))
        } yield {
          if(config.recordDownloadAsUsage) {
            postToUsages(config.usageUri + "/usages/download", auth.getOnBehalfOfPrincipal(request.user), source.id, Authentication.getIdentity(request.user))
          }
          result
        }
        maybeResult.getOrElse(ExportNotFound)
      case _ => ImageNotFound(imageId)
    }
  }

  def hardDeleteImage(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "hard-delete-image",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) map {
      case Some(image) if isVisibleToAccessor(request.user, image) =>
        val imageCanBeDeleted = imageResponse.canBeDeleted(image)

        if (imageCanBeDeleted) {
          val canDelete = authorisation.isUploaderOrHasPermission(request.user, image.uploadedBy, DeleteImagePermission)

          if (canDelete) {
            val updateMessage = UpdateMessage(subject = DeleteImage, id = Some(id))
            messageSender.publish(updateMessage)
            Accepted
          } else {
            ImageDeleteForbidden
          }
        } else {
          ImageCannotBeDeleted
        }

      case _ => ImageNotFound(id)
    }
  }

  def deleteImage(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "delete-image",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) flatMap {
      case Some(image) if isVisibleToAccessor(request.user, image) =>
        val imageCanBeDeleted = imageResponse.canBeDeleted(image)
        if (imageCanBeDeleted){
          val canDelete = authorisation.isUploaderOrHasPermission(request.user, image.uploadedBy, DeleteImagePermission)
          if(canDelete){
            val deleteTime = DateTime.now(DateTimeZone.UTC)
            val deletedBy = request.user.accessor.identity
            val imageStatusRecord = ImageStatusRecord(id, deletedBy, deleteTime.toString, isDeleted = true)
            softDeletedMetadataTable.setStatus(imageStatusRecord)
            .map { _ =>
              blocking {
                messageSender.publish(
                  UpdateMessage(
                    subject = SoftDeleteImage,
                    id = Some(id),
                    softDeletedMetadata = Some(SoftDeletedMetadata(
                      deleteTime = deleteTime,
                      deletedBy = deletedBy
                    ))
                  )
                )
              }
              Accepted
            }
          } else {
            Future.successful(ImageDeleteForbidden)
          }
        } else {
          Future.successful(ImageCannotBeDeleted)
        }
      case _ => Future.successful(ImageNotFound(id))
    }
  }

  def unSoftDeleteImage(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "soft-undelete-image",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) flatMap {
      case Some(image)
        if isVisibleToAccessor(request.user, image)
          && ImageExtras.userMayUndeleteImage(request.user, image, authorisation) =>
        logger.info(logMarker, s"undeleting image $id")

        for {
          // Take an "undeletion" as a marker that the file should be kept and not reaped.
          // Mark as archived before undeleting, to make sure the reaper doesn't immediately reap it.
          _ <- gridClient.putArchived(id, auth.getOnBehalfOfPrincipal(request.user))
          _ <- softDeletedMetadataTable.updateStatus(id, isDeleted = false)
          _ = messageSender.publish(
            UpdateMessage(
              subject = UnSoftDeleteImage,
              id = Some(id)
            )
          )
        } yield Accepted

      case Some(image) if isVisibleToAccessor(request.user, image) =>
        logger.info(logMarker, s"user ${request.user.accessor.identity} was not permitted to undelete image $id")
        Future.successful(ImageDeleteForbidden)
      case _ => Future.successful(ImageNotFound(id))
    }
  }

  def downloadOriginalImage(id: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "download-original-image",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) flatMap {
      case Some(image) if isVisibleToAccessor(request.user, image) => {
        val apiKey = request.user.accessor
        logger.info(logMarker, s"Download original image: $id from user: ${Authentication.getIdentity(request.user)}")
        mediaApiMetrics.incrementImageDownload(apiKey, mediaApiMetrics.OriginalDownloadType)

        if(config.recordDownloadAsUsage) {
          postToUsages(config.usageUri + "/usages/download", auth.getOnBehalfOfPrincipal(request.user), id, Authentication.getIdentity(request.user))
        }

        val contentDisposition = getContentDisposition(image, Source, config.shortenDownloadFilename)

        if (config.stripDownloadMetadata) {
          streamWithStrippedMetadata(image, contentDisposition)
        } else {
          streamOriginal(image, contentDisposition)
        }
      }
      case _ => Future.successful(ImageNotFound(id))
    }
  }

  /** Stream the original image bytes straight from S3, unmodified. */
  private def streamOriginal(image: Image, contentDisposition: String): Future[Result] =
    Future(blocking {
      val s3Object = s3Client.getObject(config.imageBucket, image.source.file)
      val data = StreamConverters.fromInputStream(() => s3Object)
      Result(ResponseHeader(OK), HttpEntity.Streamed(data, image.source.size, image.source.mimeType.map(_.name)))
        .withHeaders("Content-Disposition" -> contentDisposition)
    })

  /**
   * Stream the original image with its embedded metadata stripped - see
   * `ExifTool.stripMetadataRetaining` for exactly what is retained.
   *
   * ExifTool rewrites only the metadata marker segments, so the compressed pixel data is bit-for-bit
   * identical to the original - unlike a resizing proxy, which always decodes and re-encodes the image.
   * ExifTool needs a real file path rather than a stream, hence the temp file, which is deleted once
   * the response body has been consumed (or on failure).
   */
  private def streamWithStrippedMetadata(image: Image, contentDisposition: String)(implicit logMarker: LogMarker): Future[Result] =
    Future(blocking {
      val tempPath = Files.createTempFile("grid-download-", ".tmp")
      val inputStream = s3Client.getObject(config.imageBucket, image.source.file)
      try {
        Files.copy(inputStream, tempPath, StandardCopyOption.REPLACE_EXISTING)
        tempPath
      } catch {
        case e: Throwable =>
          deleteQuietly(tempPath)
          throw e
      } finally {
        Try(inputStream.close())
      }
    }).flatMap { tempPath =>
      ExifTool.stripMetadataRetaining(tempPath.toFile, DownloadMetadata.retainedTags(image)).map(_ => tempPath).recoverWith { case e =>
        logger.warn(logMarker, s"ExifTool metadata strip failed for image ${image.id} download", e)
        deleteQuietly(tempPath)
        Future.failed(e)
      }
    }.map { tempPath =>
      val data = FileIO.fromPath(tempPath).watchTermination() { (_, done) =>
        done.onComplete(_ => deleteQuietly(tempPath))
      }
      Result(ResponseHeader(OK), HttpEntity.Streamed(data, Some(Files.size(tempPath)), image.source.mimeType.map(_.name)))
        .withHeaders("Content-Disposition" -> contentDisposition)
    }

  private def deleteQuietly(path: Path): Unit = Try(Files.deleteIfExists(path))

  def syndicateImage(id: String, partnerName: String, startPending: String) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "syndicate-image",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
      "partnerName" -> partnerName,
      "startPending" -> startPending
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) flatMap {
      case Some(image) if isVisibleToAccessor(request.user, image) => {
        logger.info(logMarker, s"Syndicate image: $id from user: ${Authentication.getIdentity(request.user)}")

        postToUsages(config.usageUri + "/usages/syndication", auth.getOnBehalfOfPrincipal(request.user), id,
          Authentication.getIdentity(request.user), Option(partnerName), Option(startPending))

        Future.successful(Ok)
      }
      case _ => {
        Future.successful(ImageNotFound(id))}
    }
  }

  def downloadOptimisedImage(id: String, width: Integer, height: Integer, quality: Integer) = auth.async { request =>
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "download-optimised-image",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) flatMap {
      case Some(image) if isVisibleToAccessor(request.user, image) => {
        val apiKey = request.user.accessor
        logger.info(logMarker, s"Download optimised image: $id from user: ${Authentication.getIdentity(request.user)}")
        mediaApiMetrics.incrementImageDownload(apiKey, mediaApiMetrics.OptimisedDownloadType)

        val sourceImageUri =
          new URI(s3Client.signUrl(config.imageBucket, image.optimisedPng.getOrElse(image.source).file, image, imageType = image.optimisedPng match {
            case Some(_) => OptimisedPng
            case _ => Source
          }))

        if(config.recordDownloadAsUsage) {
          postToUsages(config.usageUri + "/usages/download", auth.getOnBehalfOfPrincipal(request.user), id, Authentication.getIdentity(request.user))
        }

        Future.successful(
          Redirect(config.imgopsUri + List(sourceImageUri.getPath, sourceImageUri.getRawQuery).mkString("?") + s"&w=$width&h=$height&q=$quality")
        )
      }
      case _ => Future.successful(ImageNotFound(id))
    }
  }

  private def resolvedImageUrl(
    id: String,
    assetType: ImageFileType,
    width: Int,
    height: Int,
    quality: Option[Int],
    request: AuthenticatedRequest[AnyContent, Principal]
  ): Future[Result] = {
    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "resolved-image-url",
      "requestId" -> RequestLoggingFilter.getRequestId(request),
      "imageId" -> id,
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    elasticSearch.getImageById(id) map {
      case Some(image) if isVisibleToAccessor(request.user, image) =>
        Found(imageResponse.imgproxyResizedUrl(image, assetType, width, height, quality))
      case _ => ImageNotFound(id)
    }
  }

  def getOptimisedImageUrl(id: String, width: Int, height: Int, quality: Option[Int]) = auth.async { request =>
    resolvedImageUrl(id, Source, width, height, quality, request)
  }

  def getOptimisedPngImageUrl(id: String, width: Int, height: Int, quality: Option[Int]) = auth.async { request =>
    resolvedImageUrl(id, OptimisedPng, width, height, quality, request)
  }

  def postToUsages(
    uri: String,
    onBehalfOfPrincipal: Authentication.OnBehalfOfPrincipal,
    mediaId: String,
    user: String,
    partnerName: Option[String] = None,
    startPending: Option[String] = None,
  )(implicit logMarker: LogMarker): Future[Unit] = {
    if (MediaApi.shouldSkipUsageRecording(uri, user)) {
      logger.info(logMarker, s"Skipping usages request to $uri for $user")
      Future.successful(())
    } else {
      val baseRequest = ws.url(uri)
        .withMethod("POST")
        .withHttpHeaders(Authentication.originalServiceHeaderName -> config.appName,
          HttpHeaders.ORIGIN -> config.rootUri,
          HttpHeaders.CONTENT_TYPE -> ContentType.APPLICATION_JSON.getMimeType)

      val request = onBehalfOfPrincipal(baseRequest)

      val usagesMetadata = uri match {
        case s if s.contains("download") =>  Map("mediaId" -> mediaId,
          "dateAdded" -> printDateTime(DateTime.now()),
          "downloadedBy" -> user)
        case s if s.contains("syndication") => Map("mediaId" -> mediaId,
          "dateAdded" -> printDateTime(DateTime.now()),
          "syndicatedBy" -> user,
          "startPending" -> startPending.getOrElse("false"),
          "partnerName" -> partnerName.getOrElse(
            throw new IllegalArgumentException("partnerName required for SyndicationUsageRequest"))
        )
      }
      logger.info(logMarker, s"Making usages request to $uri")
      request.post(Json.toJson(Map("data" -> usagesMetadata))).map(_ => ()) //fire and forget
    }
  }


  def imageSearch() = auth.async { implicit request =>
    val shouldFlagGraphicImages = request.cookies.get("SHOULD_BLUR_GRAPHIC_IMAGES")
      .map(_.value).getOrElse(config.defaultShouldBlurGraphicImages.toString) == "true"

    implicit val logMarker: LogMarker = MarkerMap(
      "requestType" -> "image-search",
      "shouldFlagGraphicImages" -> shouldFlagGraphicImages,
      "requestId" -> RequestLoggingFilter.getRequestId(request),
    ) ++ RequestLoggingFilter.loggablePrincipal(request.user)

    val include = getIncludedFromParams(request)

    def hitToImageEntity(elasticId: String, image: SourceWrapper[Image], includeEmbedding: Boolean = true): EmbeddedEntity[JsValue] = {
      val writePermission = authorisation.isUploaderOrHasPermission(request.user, image.instance.uploadedBy, EditMetadata)
      val deletePermission = authorisation.isUploaderOrHasPermission(request.user, image.instance.uploadedBy, DeleteImagePermission)
      val deleteCropsOrUsagePermission = canUserDeleteCropsOrUsages(request.user)

      val (imageData, imageLinks, imageActions) =
        imageResponse.create(elasticId, image, writePermission, deletePermission, deleteCropsOrUsagePermission, include, request.user.accessor.tier, includeEmbedding)
      val id = (imageData \ "id").as[String]
      val imageUri = URI.create(s"${config.rootUri}/images/$id")
      EmbeddedEntity(uri = imageUri, data = Some(imageData), imageLinks, imageActions)
    }

    def performSearchAndRespond(searchParams: SearchParams) = for {
      SearchResults(hits, totalCount, extraCounts) <- elasticSearch.search(
        searchParams.copy(
          shouldFlagGraphicImages = shouldFlagGraphicImages,
        )
      )
      imageEntities = hits map { case (id, image) => hitToImageEntity(id, image) }
      prevLink = getPrevLink(searchParams)
      nextLink = getNextLink(searchParams, totalCount)
      links = List(prevLink, nextLink).flatten
    } yield respondCollection(imageEntities, Some(searchParams.offset), Some(totalCount), extraCounts, links)

    val _searchParams = SearchParams(request)
    val hasDeletePermission = authorisation.isUploaderOrHasPermission(request.user, "", DeleteImagePermission)
    val searchParams = MediaApi.deletedImageUploaderScope(
      _searchParams.structuredQuery,
      hasDeletePermission,
      Authentication.getIdentity(request.user)
    ).fold(_searchParams) { uploader =>
      _searchParams.copy(uploadedBy = Some(uploader))
    }
    // Opt-in explicit ranking text; its absence keeps the legacy AI parse of q.
    val explicitAiQuery = request.getQueryString("aiQuery")

    sealed trait AiSearchMode
    case object TextSearch extends AiSearchMode
    case class SimilarSearch(imageId: String) extends AiSearchMode

    def parseAiSearchMode(parts: AiQueryParts): AiSearchMode =
      parts.similarImageId.map(SimilarSearch).getOrElse(TextSearch)

    def buildAiFilter(filterConditions: List[Condition], params: SearchParams): Option[Query] = {
      val chipFilterOpt =
        if (filterConditions.nonEmpty) Some(elasticSearch.queryBuilder.makeQuery(filterConditions))
        else None

      val requestFilterOpt = elasticSearch.queryBuilder.buildFilterOpt(
        params,
        elasticSearch.searchFilters,
        elasticSearch.syndicationFilter
      )

      elasticSearch.searchFilters.filterAndFilter(chipFilterOpt, requestFilterOpt)
    }

    def emptyAiSearchResponse =
      Future.successful(respondCollection(List.empty[EmbeddedEntity[JsValue]], Some(0), Some(0), None, List()))

    // Response for an AI search that only has filters (no text/similar-image query to
    // rank by). Rather than erroring, we return an empty result set annotated with how
    // many images are in the pool a query would rank over, so the client can prompt the
    // user to add a query.
    def filtersOnlyAiSearchResponse(filterConditions: List[Condition], params: SearchParams): Future[Result] = {
      val filteredPoolFilter = buildAiFilter(filterConditions, params)

      for {
        (filteredPool, extraCounts) <- elasticSearch.countMatchingFilterWithExtraCounts(filteredPoolFilter)
      } yield respondCollection(
        data = List.empty[EmbeddedEntity[JsValue]],
        offset = Some(0),
        total = Some(0),
        maybeExtraCounts = Some(extraCounts.copy(
          filterPoolCounts = Some(FilterPoolCounts(filteredPool = filteredPool))
        )),
        links = Nil
      )
    }

    def aiSearchResponseFromResults(searchResults: SearchResults): Result = {
      val imageEntities = searchResults.hits map { case (id, image) => hitToImageEntity(id, image, includeEmbedding = explicitAiQuery.isEmpty) }
      respondCollection(
        data = imageEntities,
        offset = Some(0),
        total = Some(searchResults.total),
        maybeExtraCounts = searchResults.extraCounts,
        links = Nil
      )
    }

    def semanticSearchByImage(imageId: String, k: Int, parts: AiQueryParts, params: SearchParams): Future[SearchResults] = {
      val outerMarker = logMarker

      {
        implicit val logMarker: LogMarker = outerMarker ++ Map(
          "imageId" -> imageId,
          "aiSearchType" -> "image"
        )

        val filterOpt = buildAiFilter(parts.filterConditions, params)

        // Compute the filtered pool total and ticker count badges in parallel with the
        // KNN search, so similar-image results show the same "Best k of N matches" total
        // and tickers as text/hybrid AI search.
        val filterTotalAndCounts = elasticSearch.countMatchingFilterWithExtraCounts(filterOpt)

        for {
          maybeImage <- elasticSearch.getImageById(imageId)
          maybeEmbedding = maybeImage
            .filter(image => isVisibleToAccessor(request.user, image))
            .flatMap(_.embedding)
            .flatMap(_.cohereEmbedV4)
            .map(_.image)
          searchResults <- maybeEmbedding match {
            // If we have an embedding, perform the KNN search. If not, return an empty result set.
            case Some(embedding) =>
              elasticSearch.semanticSearch(embedding, k = k, numCandidates = Math.max(k * 2, 100), filterOpt = filterOpt)
            case None =>
              Future.successful(SearchResults(Nil, total = 0, extraCounts = None))
          }
          (total, extraCounts) <- filterTotalAndCounts
        } yield searchResults.copy(total = total, extraCounts = Some(extraCounts))
      }
    }

    def semanticSearchByText(k: Int, parts: AiQueryParts, params: SearchParams): Future[SearchResults] = {
      // Separate the chips from the main query text
      // So that we can embed just the query text
      parts.semanticQuery match {
        case None =>
          logger.info(logMarker, s"No semantic query found in structured query; returning no AI results")
          Future.successful(SearchResults(Nil, total = 0, extraCounts = None))
        case Some(semanticQuery) =>
          val vecWeight = params.vecWeight.getOrElse(0.85)
          val outerMarker = logMarker

          {
            implicit val logMarker: LogMarker = outerMarker ++ Map(
              "query" -> semanticQuery,
              "vecWeight" -> vecWeight,
              "aiSearchType" -> "hybrid"
            )

            // Normalise key so that "Dogs" and "dogs " share a cache entry.
            val cacheKey = semanticQuery.trim.toLowerCase
            if (embeddingCache.getIfPresent(cacheKey).isDefined) {
              logger.info(logMarker, s"AI search embedding cache hit query=$semanticQuery")
            } else {
              logger.info(logMarker, s"AI search embedding cache miss query=$semanticQuery")
            }

            // cache.get(key) is atomic: if two requests race on the same key, only one
            // load fires and both callers receive the same Future.
            val embeddingFuture = embeddingCache.get(cacheKey)

            val filterOpt = buildAiFilter(parts.filterConditions, params)

            for {
              embedding <- embeddingFuture
              searchResults <- elasticSearch.hybridSearch(
                query = semanticQuery,
                queryEmbedding = embedding,
                k = k,
                numCandidates = Math.max(k * 2, 100),
                vecWeight = vecWeight,
                filterOpt = filterOpt
              )
            } yield searchResults
          }
      }
    }

    def performAiSearchAndRespond(params: SearchParams): Future[Result] = {
      // An absent q still gets the parser's default deleted/replaced exclusions.
      val aiQueryParts = explicitAiQuery.fold(params.aiQueryParts)(AiQueryParts.fromExplicitText(Parser.run(params.query.getOrElse("")), _))
      aiQueryParts match {
        case scala.util.Right(parts) =>
          // If we set `k` to `length`, we'll get a different top 5 depending on whether
          // we ask for just 5 results or 200. This is a problem when fetching
          // a preview of top AI search results when there are no text search results.
          // So let's always rank over the full pool, and truncate based on length.
          val k = config.aiSearchResultLimit
          val searchResultsFuture = parseAiSearchMode(parts) match {
            case SimilarSearch(imageId) => semanticSearchByImage(imageId, k, parts, params)
            case TextSearch => semanticSearchByText(k, parts, params)
          }

          searchResultsFuture
            .map(results => results.copy(hits = results.hits.take(params.length)))
            .map(aiSearchResponseFromResults)

        // No query to rank by, so we can't return ranked results. Instead return the
        // size of the pool we'd be searching over, so the client can prompt the user to
        // add a query.
        case Left(AiQueryError.NoRankingSignal(filterConditions)) =>
          logger.info(logMarker, s"AI search with no query to rank by; returning filter pool counts: $filterConditions")
          filtersOnlyAiSearchResponse(filterConditions, params)

        case Left(AiQueryError.ConflictingRankingSignals) =>
          logger.info(logMarker, "AI search combining a similar image with a text query; rankings can't be merged")
          Future.successful(respondError(
            UnprocessableEntity,
            InvalidUriParams.errorKey,
            AiQueryError.ConflictingRankingSignals.message
          ))
      }
    }

    SearchParams.validateQuerySyntax(searchParams).fold(
      errors => Future.successful(respondError(UnprocessableEntity, InvalidUriParams.errorKey,
        errors.map(_.message).mkString(", "))
      ),
      validQueryParams => {
        if (validQueryParams.useAISearch.contains(true) && config.aiSearchEnabled) {
          // Short-circuit polling requests (length=0) to avoid unnecessary Bedrock/KNN calls.
          // Everything else is handled by performAiSearchAndRespond, which falls back to
          // filter-pool counts when there's no query to rank by.
          if (validQueryParams.length == 0) emptyAiSearchResponse
          else performAiSearchAndRespond(validQueryParams)
        } else {
          SearchParams.validate(validQueryParams).fold(
            // TODO: respondErrorCollection?
            errors => Future.successful(respondError(UnprocessableEntity, InvalidUriParams.errorKey,
              errors.map(_.message).mkString(", "))
            ),
            params => performSearchAndRespond(params)
          )
        }
      }
    )
  }

  private def getImageResponseFromES(
    id: String, request: Authentication.Request[AnyContent]
  )(implicit logMarker: LogMarker): Future[Option[(Image, JsValue, List[Link], List[Action])]] = {
    val include = getIncludedFromParams(request)

    elasticSearch.getImageWithSourceById(id) map {
      case Some(source) if isVisibleToAccessor(request.user, source.instance) =>
        val writePermission = authorisation.isUploaderOrHasPermission(request.user, source.instance.uploadedBy, EditMetadata)
        val deleteImagePermission = authorisation.isUploaderOrHasPermission(request.user, source.instance.uploadedBy, DeleteImagePermission)
        val deleteCropsOrUsagePermission = canUserDeleteCropsOrUsages(request.user)

        val (imageData, imageLinks, imageActions) = imageResponse.create(
          id,
          source,
          writePermission,
          deleteImagePermission,
          deleteCropsOrUsagePermission,
          include,
          request.user.accessor.tier,
          // Search results don't need them: kahuna re-fetches the image for its image and crop views
          withSignedOptimisedUrls = true
        )

        Some((source.instance, imageData, imageLinks, imageActions))

      case _ => None
    }
  }

  private def getSearchUrl(searchParams: SearchParams, updatedOffset: Int, length: Int): String = {
    // Enforce a toDate to exclude new images since the current request
    val toDate = searchParams.until.getOrElse(DateTime.now)

    val paramMap: Map[String, String] = SearchParams.toStringMap(searchParams) ++ Map(
      "offset" -> updatedOffset.toString,
      "length" -> length.toString,
      "toDate" -> printDateTime(toDate)
    )

    paramMap.foldLeft(UriTemplate()){ (acc, pair) => acc.expandAny(pair._1, pair._2)}.toString
  }

  private def getPrevLink(searchParams: SearchParams): Option[Link] = {
    val prevOffset = List(searchParams.offset - searchParams.length, 0).max
    if (searchParams.offset > 0) {
      // adapt length to avoid overlapping with current
      val prevLength = List(searchParams.length, searchParams.offset - prevOffset).min
      val prevUrl = getSearchUrl(searchParams, prevOffset, prevLength)
      Some(Link("prev", prevUrl))
    } else {
      None
    }
  }

  private def getNextLink(searchParams: SearchParams, totalCount: Long): Option[Link] = {
    val nextOffset = searchParams.offset + searchParams.length
    if (nextOffset < totalCount) {
      val nextUrl = getSearchUrl(searchParams, nextOffset, searchParams.length)
      Some(Link("next", nextUrl))
    } else {
      None
    }
  }

}
