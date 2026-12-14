package lib.querysyntax

import scala.annotation.tailrec

object Parser {

  private val thingsToHideByDefault = List(
    "is:deleted",
    "usages@status:replaced"
  )

  private val replacedUsage = Nested(SingleField("usages"), SingleField("usages.status"), Phrase("replaced"))

  def runResult(input: String): Either[String, List[Condition]] =
    parseResult(input).flatMap { parsedInput =>
      val mentionsReplaced = parsedInput.exists {
        case `replacedUsage` | NegationNested(`replacedUsage`) => true
        case _ => false
      }
      val mentionsDeleted = hasExplicitDeletedCondition(parsedInput)

      val defaultsToAdd = thingsToHideByDefault.filterNot {
        case "is:deleted" => mentionsDeleted
        case "usages@status:replaced" => mentionsReplaced
        case _ => false
      }
      val inputWithDefaults = defaultsToAdd.foldLeft(input) { (query, condition) =>
        query.concat(s" -$condition").trim
      }

      parseResult(inputWithDefaults).map(normalise)
    }

  def run(input: String): List[Condition] =
    runResult(input).fold(message => throw InvalidQuery(message), identity)

  def parseResult(input: String): Either[String, List[Condition]] =
    if (input.trim.isEmpty) Right(Nil)
    else new QuerySyntax(input.trim).Query.run().toOption.map(_.toList).toRight("Invalid query syntax")

  def parse(input: String): List[Condition] =
    parseResult(input).fold(message => throw InvalidQuery(message), identity)

  def explicitlyIncludesDeleted(conditions: List[Condition]): Boolean =
    conditions.exists {
      case Match(IsField, IsValue(value)) => isDeletedValue(value)
      case _ => false
    }

  private def hasExplicitDeletedCondition(conditions: List[Condition]): Boolean =
    conditions.exists {
      case Match(IsField, IsValue(value)) => isDeletedValue(value)
      case Negation(Match(IsField, IsValue(value))) => isDeletedValue(value)
      case _ => false
    }

  private def isDeletedValue(value: String): Boolean =
    value.equalsIgnoreCase("deleted")

  // Post-hoc normalisation that are harder to do via the PEG grammar
  def normalise(conditions: List[Condition]): List[Condition] = {
    @tailrec
    def loop(remaining: List[Condition], reversed: List[Condition]): List[Condition] = remaining match {
      // Merge consecutive terms into a single match (e.g. "cats and dogs")
      case Match(AnyField, Words(first)) :: Match(AnyField, Words(second)) :: rest =>
        loop(Match(AnyField, Words(s"$first $second")) :: rest, reversed)
      // Else, recursively match the next list tail while reversing the list
      case condition :: rest => loop(rest, condition :: reversed)
      // Until we reach the end of the list, and unreverse it
      case Nil => reversed.reverse
    }

    loop(conditions, Nil)
  }

}
