package com.gu.mediaservice.scripts.key

import com.gu.mediaservice.lib.auth.{Day, Developer, Expiry, Machine, Month, PrincipalType, ReadOnly, Tier, Week}

import java.util.Locale

case class KeyArgs(name: String, principalType: PrincipalType, tier: Tier, expiry: Option[Expiry])

object KeyArgs {
  val usage: String =
    """Usage: CreateKeyV2 --name=<name> [--type=developer|machine] [--tier=<tier>]
      |
      |Options:
      |  --name=<name>   Name for the key (required)
      |  --type=<type>   'developer' (default) or 'machine'
      |  --tier=<tier>   'readonly' (default), 'internal', 'syndication', or 'administrator'
      |  --expiry=<days> 'day', 'week', or 'month' (default is 'day' for developer keys, no expiry for machine keys)
      |  --help          Show this message
      |""".stripMargin

  def parse(args: Array[String]): Either[String, KeyArgs] = {
    val options = args.foldLeft[Either[String, Map[String, String]]](Right(Map.empty)) {
      case (acc, arg) =>
        acc.flatMap { parsed =>
          if (!arg.startsWith("--") || !arg.contains("=")) {
            Left(s"unrecognised argument '$arg' (expected --key=value)")
          } else {
            val (key, value) = arg.stripPrefix("--").span(_ != '=')
            if (key == "permissions") Left("--permissions is no longer supported; use --tier instead")
            else if (!Set("name", "type", "tier", "expiry").contains(key)) Left(s"unknown option --$key")
            else if (parsed.contains(key)) Left(s"duplicate option --$key")
            else Right(parsed + (key -> value.stripPrefix("=")))
          }
        }
    }

    options.flatMap { values =>
      for {
        name <- values.get("name").filter(_.trim.nonEmpty).toRight("--name is required")
        principalType <- values.get("type").map(_.toLowerCase(Locale.ROOT)) match {
          case None | Some("developer") => Right(Developer)
          case Some("machine") => Right(Machine)
          case Some(other) => Left(s"unknown --type '$other' (expected 'developer' or 'machine')")
        }
        tier <- values.get("tier") match {
          case None => Right(ReadOnly)
          case Some(value) => Tier.parse(value).toRight(s"unknown --tier '$value' (expected 'readonly', 'internal', 'syndication', or 'administrator')")
        }
        expiry <- values.get("expiry") match {
          case None => Right(None)
          case Some("day") => Right(Some(Day))
          case Some("week") => Right(Some(Week))
          case Some("month") => Right(Some(Month))
          case Some(other) => Left(s"unknown --expiry '$other' (expected 'day', 'week', or 'month')")
        }
      } yield KeyArgs(name, principalType, tier, expiry)
    }
  }
}
