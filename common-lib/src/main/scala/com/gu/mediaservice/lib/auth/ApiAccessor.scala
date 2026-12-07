package com.gu.mediaservice.lib.auth

import com.gu.mediaservice.lib.argo.ArgoHelpers
import com.gu.mediaservice.lib.config.Services
import com.gu.mediaservice.lib.logging.GridLogging
import play.api.libs.json.{JsError, JsSuccess, Json}
import play.api.mvc.RequestHeader

import java.time.Instant
import java.util.Locale
import scala.util.control.NonFatal

sealed trait Tier
case object Administrator extends Tier
case object Internal extends Tier
case object ReadOnly extends Tier
case object Syndication extends Tier

object Tier {
  def parse(value: String): Option[Tier] = value.toLowerCase(Locale.ROOT) match {
    case "internal" => Some(Internal)
    case "syndication" => Some(Syndication)
    case "administrator" => Some(Administrator)
    case "readonly" => Some(ReadOnly)
    case _ => None
  }

  def parseV1(value: String): Tier = parse(value).getOrElse(ReadOnly)
}

case class ApiAccessor(identity: String, tier: Tier,  expiresAt: Option[Instant] = None, version: Int = 1, principalType: Option[PrincipalType] = None) {
  def hasExpired: Boolean = expiresAt.exists(_.isBefore(Instant.now()))
}

object ApiAccessor extends ArgoHelpers with GridLogging {
  private val imageUploadPaths = Set("/prepare", "/images", "/enqueueDerivativeImage", "/images/restore")

  def apply(content: String): ApiAccessor = {
    // Determine if the content is in V1 or V2 format based on the presence of JSON structure
    if (content.trim.startsWith("{") || content.trim.startsWith("[")) parseContentV2(content)
    else parseContentV1(content)
  }

  private def parseContentV2(content: String): ApiAccessor = {
    val json = try Json.parse(content) catch {
      case NonFatal(_) => throw new IllegalArgumentException("Invalid V2 API key JSON")
    }
    json.validate[ApiKeyConfig] match {
      case JsSuccess(config, _) =>
        ApiAccessor(config.name, config.tier, config.expiresAt, version = 2, principalType = Some(config.principalType))
      case JsError(_) =>
        throw new IllegalArgumentException("Invalid V2 API key configuration")
    }
  }

  private def parseContentV1(content: String): ApiAccessor = {
    val rows = content.split("\n")
    val name = rows.headOption.getOrElse("")
    val tier = rows.tail.headOption.map(Tier.parseV1).getOrElse(Internal)
    ApiAccessor(name, tier)
  }

  def hasAccess(apiKey: ApiAccessor, request: RequestHeader, services: Services): Boolean = (apiKey.tier, request.method) match {
    case (Internal, "DELETE") => false
    case (Internal, "POST")   => !imageUploadPaths.contains(request.path)
    case (Internal, _)        => true
    case (ReadOnly, method)   => method == "GET"
    case (Syndication, method) =>
      method == "GET" && request.host == services.apiHost && request.path.startsWith("/images")
    case (Administrator, _) => true
  }
}
