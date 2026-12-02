package com.gu.mediaservice.lib.auth

import com.gu.permissions.PermissionDefinition
import play.api.libs.json.{Format, JsError, JsNull, JsString, JsSuccess, OFormat, Reads, Writes, __}
import java.time.Instant

sealed trait Expiry {
  val days: Int
}

case object Day extends Expiry {
  val days: Int = 1
}
case object Week extends Expiry {
  val days: Int = 7
}
case object Month extends Expiry {
  val days: Int = 30
}

object Expiry {
  def fromString(s: String): Option[Int] = s.toLowerCase match {
    case "day" => Some(1)
    case "week" => Some(7)
    case "month" => Some(30)
    case _ => None
  }
}


sealed trait PrincipalType
case object Developer extends PrincipalType
case object Machine extends PrincipalType


object PrincipalType {
  def fromString(s: String): PrincipalType = s.toLowerCase match {
    case "developer" => Developer
    case "machine" => Machine
  }

  implicit val format: Format[PrincipalType] = Format(
    Reads {
      case JsString(value) => value.toLowerCase(java.util.Locale.ROOT) match {
        case "developer" => JsSuccess(Developer)
        case "machine" => JsSuccess(Machine)
        case _ => JsError("Invalid principal type")
      }
      case _ => JsError("Invalid principal type")
    },
    Writes(p => JsString(p.toString))
  )
}

case class ApiKeyConfig(name: String, tier: Tier, expiresAt: Option[Instant], principalType: PrincipalType) {
  def isExpired: Boolean = expiresAt.exists(_.isBefore(Instant.now()))
}


object ApiKeyConfig {

  val defaultExpiry: Expiry= Day

  def resolveExpiry(requested: Option[Expiry], principalType: PrincipalType): Option[Expiry] =
    requested.orElse(Option.when(principalType == Developer)(defaultExpiry))

  private def expiresAt(expiry: Option[Expiry]): Option[Instant] =
    expiry.map(e => Instant.now().plusSeconds(60L * 60 * 24 * e.days))

  def apply(name: String, tier: Tier,
            principalType: PrincipalType, requestedExpiry: Option[Expiry]): ApiKeyConfig = {
    val resolved = resolveExpiry(requestedExpiry, principalType)
    ApiKeyConfig(name, tier, expiresAt(resolved), principalType)
  }

  // Temporary compatibility for the permission-based key creator: such keys are read-only.
  def apply(name: String, permissions: Seq[PermissionDefinition],
            principalType: PrincipalType, requestedExpiry: Option[Expiry]): ApiKeyConfig =
    apply(name, ReadOnly, principalType, requestedExpiry)

  def apply(name: String, permissions: Seq[PermissionDefinition],
            expiresAt: Option[Instant], principalType: PrincipalType): ApiKeyConfig =
    ApiKeyConfig(name, ReadOnly, expiresAt, principalType)

  private val tierFormat: Format[Tier] = Format(
    Reads {
      case JsString(value) => Tier.parse(value).fold[play.api.libs.json.JsResult[Tier]](JsError("Invalid access tier"))(JsSuccess(_))
      case _ => JsError("Invalid access tier")
    },
    Writes(tier => JsString(tier.toString.toLowerCase(java.util.Locale.ROOT)))
  )

  implicit val apiKeyConfigFormat: OFormat[ApiKeyConfig] = {
    import play.api.libs.functional.syntax._
    val format: OFormat[ApiKeyConfig] = (
      (__ \ "name").format[String] and
        (__ \ "tier").formatWithDefault[Tier](ReadOnly)(tierFormat) and
        (__ \ "expiresAt").formatNullable[Instant] and
        (__ \ "principalType").format[PrincipalType]
      )((name, tier, expiresAt, principalType) => ApiKeyConfig(name, tier, expiresAt, principalType),
        a => (a.name, a.tier, a.expiresAt, a.principalType))
    OFormat(
      Reads { json =>
        (json \ "tier").toOption match {
          case Some(JsNull) => JsError("Invalid access tier")
          case _ => format.reads(json)
        }
      },
      format
    )
  }
}
