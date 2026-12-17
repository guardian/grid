package lib.elasticsearch

import com.gu.mediaservice.lib.config.OrQueryConfig
import com.gu.mediaservice.lib.logging.GridLogging
import lib.querysyntax._

import scala.collection.immutable.ListMap
import scala.util.{Failure, Success}

class OrQueries(configs: Seq[OrQueryConfig], val maxPerRequest: Int) extends GridLogging {

  val available: ListMap[String, OrQueryConfig] = ListMap(configs.filter(isUsable).map(c => c.name -> c): _*)

  def validate(names: List[String]): Either[InvalidUriParams, List[OrQueryConfig]] = {
    val unknown = names.filterNot(available.contains)
    if (unknown.nonEmpty) {
      val options = if (available.isEmpty) "none are configured" else s"available: ${available.keys.mkString(", ")}"
      Left(InvalidUriParams(s"Unknown orQuery ${unknown.mkString(", ")} ($options)"))
    } else if (names.size > maxPerRequest) {
      Left(InvalidUriParams(s"orQuery cannot combine more than $maxPerRequest queries"))
    } else {
      Right(names.map(available))
    }
  }

  // Skip the whole entry if any clause is unusable: silently dropping one clause would change the OR's meaning
  private def isUsable(config: OrQueryConfig): Boolean =
    config.clauses.map(clause => clause -> clauseProblem(clause)).collectFirst {
      case (clause, Some(problem)) => (clause, problem)
    } match {
      case Some((clause, problem)) =>
        logger.warn(s"Skipping search.orQueries entry '${config.name}': clause '$clause' $problem")
        false
      case None => true
    }

  // Parser.parse returns Nil for invalid syntax, so run the grammar directly to tell the two apart
  private def clauseProblem(clause: String): Option[String] =
    new QuerySyntax(clause.trim).Query.run().map(_.toList) match {
      case Failure(_) => Some("is invalid (Invalid query syntax)")
      case Success(Nil) => Some("is empty")
      // Would bypass the deleted-image permission check, which only inspects the user's query
      case Success(conditions) if conditions.exists(includesDeleted) => Some("cannot use is:deleted")
      case Success(conditions) if conditions.exists(usesSimilar) => Some("cannot use similar:")
      case Success(_) => None
    }

  private def includesDeleted(condition: Condition): Boolean = condition match {
    case Match(IsField, IsValue(value)) => value.equalsIgnoreCase("deleted")
    case _ => false
  }

  private def usesSimilar(condition: Condition): Boolean = condition match {
    case Match(SimilarField, _) | Negation(Match(SimilarField, _)) => true
    case _ => false
  }
}
