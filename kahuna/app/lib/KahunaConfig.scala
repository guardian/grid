package lib

import com.gu.mediaservice.lib.auth.Permissions.Pinboard
import com.gu.mediaservice.lib.auth.SimplePermission
import com.gu.mediaservice.lib.config.{CommonConfig, GridConfigResources}
import play.api.libs.json._

case class ScriptToLoad(
  host: String,
  path: String,
  async: Option[Boolean],
  permission: Option[SimplePermission],
  shouldLoadWhenIFramed: Option[Boolean]
)

class KahunaConfig(resources: GridConfigResources) extends CommonConfig(resources) {
  val rootUri: String = services.kahunaBaseUri
  val mediaApiUri: String = services.apiBaseUri
  val authUri: String = services.authBaseUri

  // the `webpack-livereload-plugin` server (started by `npm run watch`), proxied by dev-nginx so it
  // can be reached over https from the `hmr.media.*` hostname alongside the app itself (see `dev/nginx-mappings.yml.template`)
  val liveReloadUri: Option[String] = if (isDev) Some(rootUri.replaceFirst("://media\\.", "://hmr.media.")) else None

  val thumbOrigin: String = string("origin.thumb")
  val fullOrigin: String = string("origin.full")
  val cropOrigin: String = string("origin.crops")
  val imageOrigin: String = string("origin.images")

  val costFilterLabel: Option[String] = stringOpt("costFilter.label")
  val costFilterChargeable: Option[Boolean] = booleanOpt("costFilter.chargeable")
  val additionalLinks: Seq[AdditionalLink] = configuration.getOptional[Seq[AdditionalLink]]("links.additional").getOrElse(Seq.empty)
  val feedbackFormLink: Option[String]= stringOpt("links.feedbackForm").filterNot(_.isEmpty)
  val usageRightsHelpLink: Option[String]= stringOpt("links.usageRightsHelp").filterNot(_.isEmpty)
  val invalidSessionHelpLink: Option[String]= stringOpt("links.invalidSessionHelp").filterNot(_.isEmpty)
  val supportEmail: Option[String]= stringOpt("links.supportEmail").filterNot(_.isEmpty)
  val uploadImagesPermissionSupportEmail: Option[String] = stringOpt("links.uploadImagesPermissionSupportEmail").filterNot(_.isEmpty)
  val telemetryUri: Option[String] = stringOpt("links.telemetryUri").filterNot(_.isEmpty)

  val homeLinkHtml: Option[String] = stringOpt("branding.homeLinkHtml").filterNot(_.isEmpty)

  val canDownloadCrop: Boolean = boolean("canDownloadCrop")
  val restrictDownload: Option[Boolean] = booleanOpt("restrictDownload")
  val useReaper: Option[Boolean] = booleanOpt("useReaper")

  // interim permissions filter configuration settings
  val usePermissionsFilter: Option[Boolean] = booleanOpt("usePermissionsFilter")
  val usageRightsSummary: Option[Boolean] = booleanOpt("usageRightsSummary")
  val permissionsDefault: Option[String] = stringOpt("permissionsDefault").filterNot(_.isEmpty)
  val interimFilterOptions: Seq[InterimFilterOption] = configuration.getOptional[Seq[InterimFilterOption]]("interimFilterOptions").getOrElse(Seq.empty)

  val showDenySyndicationWarning: Option[Boolean] = booleanOpt("showDenySyndicationWarning")
  val showSendToPhotoSales: Option[Boolean] = booleanOpt("showSendToPhotoSales")
  val aiSearchResultLimit: Int = intOpt("ai.search.resultLimit").getOrElse(200)

  val frameAncestors: Set[String] = getStringSet("security.frameAncestors")
  // The Sentry ingest origin is derived from the DSN so the policy stays correct without
  // committing the org identifier to this public repository.
  val connectSources: Set[String] = getStringSet("security.connectSources") ++ maybeBucketForUIUploads.map { bucket =>
    if (isDev) "https://localstack.media.local.dev-gutools.co.uk"
    else s"https://$bucket.s3.$awsRegion.amazonaws.com"
  } ++ telemetryUri ++ sentryConfig.ingestOrigin
  val fontSources: Set[String] = getStringSet("security.fontSources")
  val styleSources: Set[String] = getStringSet("security.styleSources")
  val imageSources: Set[String] = getStringSet("security.imageSources")

  val scriptsToLoad: List[ScriptToLoad] = getConfigList("scriptsToLoad").map(entry => ScriptToLoad(
    host = entry.getString("host"),
    path = entry.getString("path"),
    async = if (entry.hasPath("async")) Some(entry.getBoolean("async")) else None,
    // FIXME ideally the below would not hardcode reference to pinboard - hopefully future iterations of the pluggable authorisation will support evaluating permissions without a corresponding case object
    permission = if (entry.hasPath("permission") && entry.getString("permission") == "pinboard") Some(Pinboard) else None,
    shouldLoadWhenIFramed = if (entry.hasPath("shouldLoadWhenIFramed")) Some(entry.getBoolean("shouldLoadWhenIFramed")) else None,
  ))

  val metadataTemplates: Seq[MetadataTemplate] = configuration.get[Seq[MetadataTemplate]]("metadata.templates")

  val announcements: Seq[Announcement] = configuration.getOptional[Seq[Announcement]]("announcements").getOrElse(Seq.empty)

  val imageTypes: Seq[String] = configuration.getOptional[Seq[String]]("imageTypes").getOrElse(Seq.empty)

  val hiddenIdentifiers: Seq[String] = configuration.getOptional[Seq[String]]("hiddenIdentifiers").getOrElse(Seq.empty)

  //BBC custom warning text
  val warningTextHeader: String = configuration.getOptional[String]("warningText.header")
    .getOrElse("This image can be used, but has warnings:")
  val warningTextHeaderNoRights: String = configuration.getOptional[String]("warningText.headerNoRights")
    .getOrElse("This image can be used, but has warnings:")
  val unusableTextHeader: String = configuration.getOptional[String]("warningText.unusableHeader")
    .getOrElse("Unusable image")
  val denySyndicationTextHeader: String = configuration.getOptional[String]("warningText.denySyndicationHeader")
    .getOrElse("Syndication denied")
  val enableWarningFlags: Boolean = configuration.getOptional[Map[String, String]]("warningText.imagePreviewFlag").isDefined
  val imagePreviewFlagAlertCopy: String = configuration.getOptional[String]("warningText.imagePreviewFlag.alertCopy")
    .getOrElse("Not configured")
  val imagePreviewFlagWarningCopy: String = configuration.getOptional[String]("warningText.imagePreviewFlag.warningCopy")
    .getOrElse("Not configured")
  val imagePreviewFlagLeaseAttachedCopy: String = configuration.getOptional[String]("warningText.imagePreviewFlag.leaseAttachedCopy")
    .getOrElse("Not configured")

  val shouldUploadStraightToBucket: Boolean = maybeIngestBucket.isDefined
}
