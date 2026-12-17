package lib.elasticsearch

import com.gu.mediaservice.lib.ImageFields
import com.gu.mediaservice.lib.config.OrQueryConfig
import com.gu.mediaservice.lib.elasticsearch.filters
import com.gu.mediaservice.lib.formatting.printDateTime
import com.gu.mediaservice.lib.logging.GridLogging
import com.gu.mediaservice.model.{Agency, ReplacementUsageRightsSpec}
import com.sksamuel.elastic4s.ElasticDsl
import com.sksamuel.elastic4s.ElasticDsl._
import com.sksamuel.elastic4s.requests.common.Operator
import com.sksamuel.elastic4s.requests.searches.queries.Query
import com.sksamuel.elastic4s.requests.searches.queries.compound.BoolQuery
import com.sksamuel.elastic4s.requests.searches.queries.matches.{MultiMatchQuery, MultiMatchQueryBuilderType}
import lib.querysyntax._
import lib.{ImagePersistenceReasons, MediaApiConfig}
import scalaz.NonEmptyList
import scalaz.syntax.std.list._

class QueryBuilder(matchFields: Seq[String], overQuotaAgencies: () => List[Agency], config: MediaApiConfig) extends ImageFields with GridLogging {

  // Users can search by either the friendly alias (e.g. "c2paMetadataAvailable") or the underlying
  // Elasticsearch path it resolves to (e.g. "fileMetadata.c2pa.isAvailable"), so field alias configs
  // are looked up by whichever of the two was typed.
  private def findFieldAliasConfig(field: String) =
    config.fieldAliasConfigs.find(fieldAlias => fieldAlias.alias == field || fieldAlias.elasticsearchPath == field)

  def resolveFieldPath(field: String): String =
    findFieldAliasConfig(field).map(_.elasticsearchPath).getOrElse(getFieldPath(field))

  private def isMatchViaExistence(field: String): Boolean =
    findFieldAliasConfig(field).exists(_.matchViaExistence)

  private def isBooleanPhrase(value: String): Boolean =
    value.equalsIgnoreCase("true") || value.equalsIgnoreCase("false")

  private def booleanValueOf(value: Value): String = value match {
    case Words(v) => v
    case Phrase(v) => v
    case _ => ""
  }

  // Searching for one of these categories should also surface images still stored under the legacy
  // categories it replaced (agency, handout, staff-photographer, etc.) - those images haven't been
  // rewritten in the index, so we expand the search into a terms query across all of them rather
  // than relying on an exact match against the new category alone. Only categories actually present
  // in config.applicableUsageRights are expanded, so this has no effect for orgs that haven't opted in.
  private val usageRightsLegacyCategoryExpansions: Map[String, NonEmptyList[String]] =
    config.applicableUsageRights.collect {
      case spec: ReplacementUsageRightsSpec => spec.category -> spec.allCategories
    }.toMap

  private val usageRightsCategorySearchAliases: Map[String, String] =
    config.applicableUsageRights.flatMap(spec => spec.searchAlias(config).map(_ -> spec.category)).toMap

  private def resolveUsageRightsCategorySearchAlias(value: String): String =
    usageRightsCategorySearchAliases.getOrElse(value, value)

  // For some sad reason, there was no helpful alias for this in the ES library
  private def multiMatchPhraseQuery(value: String, fields: Seq[String]): MultiMatchQuery =
    ElasticDsl.multiMatchQuery(value).fields(fields).matchType(MultiMatchQueryBuilderType.PHRASE)

  private def multiMatchWordQuery(value: String, fields: Seq[String]): MultiMatchQuery = {
    val multiMatchQuery = ElasticDsl.multiMatchQuery(value).fields(fields).operator(Operator.AND)

    if (config.fuzzySearchEnabled) {
      multiMatchQuery.matchType(MultiMatchQueryBuilderType.BEST_FIELDS)
        .fuzziness(config.fuzzySearchEditDistance)
        .maxExpansions(config.fuzzyMaxExpansions)
        .prefixLength(config.fuzzySearchPrefixLength)
    } else {
      multiMatchQuery.matchType(MultiMatchQueryBuilderType.CROSS_FIELDS)
    }
  }

  private def makeMultiQuery(value: Value, fields: Seq[String]): MultiMatchQuery = value match {
    case Words(value) => multiMatchWordQuery(value, fields)
    case Phrase(string) => multiMatchPhraseQuery(string, fields)
    // That's OK, we only do date queries on a single field at a time
    case e => throw InvalidQuery(s"Cannot do multiQuery on $e")
  }

  private def makeQueryBit(condition: Match): Query = condition.field match {
    case AnyField => makeMultiQuery(condition.value, matchFields)
    case MultipleField(fields) => makeMultiQuery(condition.value, fields)
    case SingleField("persisted") => condition.value match {
      case Words(value) => makePersistedQuery(value)
      case Phrase(value) => makePersistedQuery(value)
      case _ =>
        logger.info(s"Cannot perform PERSISTED query on ${condition.value}")
        matchNoneQuery()
    }
    case SingleField(field) => condition.value match {
      // Some fields are only ever indexed when true (see FieldAlias.matchViaExistence) - for these,
      // translate a literal true/false value query into an exists/not-exists query so both values
      // behave intuitively, rather than a literal term match (which could never match "false").
      case v @ (Words(_) | Phrase(_)) if isMatchViaExistence(field) && isBooleanPhrase(booleanValueOf(v)) =>
        val existsQ = boolQuery().filter(existsQuery(resolveFieldPath(field)))
        if (booleanValueOf(v).equalsIgnoreCase("true")) existsQ else boolQuery().not(existsQ)
      case Words(value) if field == usageRightsField("category") && usageRightsLegacyCategoryExpansions.contains(resolveUsageRightsCategorySearchAlias(value)) =>
        filters.terms(resolveFieldPath(field), usageRightsLegacyCategoryExpansions(resolveUsageRightsCategorySearchAlias(value)))
      case Words(value) if field == usageRightsField("category") && usageRightsCategorySearchAliases.contains(value) =>
        matchQuery(resolveFieldPath(field), resolveUsageRightsCategorySearchAlias(value)).operator(Operator.AND)
      // Force AND operator else it will only require *any* of the words, not *all*
      case Words(value) =>
        matchQuery(resolveFieldPath(field), value).operator(Operator.AND)
      case Phrase(value) => value match {
        case "Added to Photo Sales" =>
          matchPhraseQuery(resolveFieldPath(field), "syndication")
        case _ => matchPhraseQuery(resolveFieldPath(field), value)
      }
      case DateRange(start, end) => rangeQuery(resolveFieldPath(field)).gte(printDateTime(start)).lte(printDateTime(end))
      case e => throw InvalidQuery(s"Cannot do single field query on $e")
    }
    case HierarchyField => condition.value match {
      case Phrase(value) => termQuery(resolveFieldPath("pathHierarchy"), value)
      case _ => throw InvalidQuery("Cannot accept non-Phrase value for HierarchyField Match")
    }
    case HasField => condition.value match {
      case HasValue(value) => boolQuery().filter(existsQuery(resolveFieldPath(value)))
      case _ => throw InvalidQuery(s"Cannot perform has field on ${condition.value}")
    }
    case IsField => condition.value match {
      case IsValue(value) => IsQueryFilter.apply(value, overQuotaAgencies, config) match {
        case Some(isQuery) => isQuery.query
        case _ => {
          logger.info(s"Cannot perform IS query on ${condition.value}")
          matchNoneQuery()
        }
      }
      case _ => {
        logger.info(s"Cannot perform IS query on ${condition.value}")
        matchNoneQuery()
      }
    }
    case SimilarField =>
      logger.info(s"Cannot perform SIMILAR query on ${condition.value} outside AI search mode")
      matchNoneQuery()
  }

  private def makePersistedQuery(value: String): Query =
    ImagePersistenceReasons(config.maybePersistOnlyTheseCollections, config.persistenceIdentifiers)
      .allReasons.find(_.reason.equalsIgnoreCase(value)) match {
      case Some(reason) => reason.query
      case _ =>
        logger.info(s"Cannot perform PERSISTED query on $value")
        matchNoneQuery()
    }

  private def addMustQueries(query: BoolQuery, queries: Seq[Query]): BoolQuery =
    queries.foldLeft(query) { (combinedQuery, requiredQuery) => combinedQuery.withMust(requiredQuery) }

  private def addMustNotQueries(query: BoolQuery, queries: Seq[Query]): BoolQuery =
    queries.foldLeft(query) { (combinedQuery, excludedQuery) => combinedQuery.withNot(excludedQuery) }

  val orQueries = new OrQueries(config.orQueryConfigs, config.orQueryMaxPerRequest)

  def validateOrQueries(params: SearchParams): Either[List[InvalidUriParams], SearchParams] =
    orQueries.validate(params.orQueries).left.map(List(_)).map(_ => params)

  // Clauses are re-parsed per request so relative dates (e.g. date:today) stay current.
  // minimumShouldMatch is explicit because ES makes should optional when must/filter clauses are present.
  def makeOrQuery(orQuery: OrQueryConfig): Query =
    boolQuery()
      .should(orQuery.clauses.map(clause => makeQuery(Parser.parse(clause))))
      .minimumShouldMatch(1)

  def makeQuery(conditions: List[Condition]) = conditions match {
    case Nil => matchAllQuery()
    case condList => {

      val (nested: List[Nested], negationNested: List[Nested], normal: List[Condition]) = (
        condList collect { case n: Nested => n },
        condList collect { case NegationNested(n) => n },
        condList collect { case c: Condition => c }
      )

      def listOfNestedToQueries(nested: List[Nested]): List[Query] = nested
        .groupBy(_.parentField)
        .map {
          case (parent: SingleField, n: List[Nested]) => {
            val nestedPrefix = s"${parent.name}."

            val nested = n.foldLeft(boolQuery()) {
              // Resolve usages@orderedBy to printUsageMetadata.orderedBy unless a field.aliases entry
              // redirects orderedBy onto another field inside the nested usages object (e.g. sectionId).
              case (query, Nested(_, SingleField("orderedBy"), value))
                if parent.name == "usages" && !findFieldAliasConfig("orderedBy").exists(_.elasticsearchPath.startsWith(nestedPrefix)) =>
                query.withMust(makeQueryBit(Match(SingleField(usagesField("printUsageMetadata.orderedBy")), value)))
              case (query, Nested(_, f, v)) => query.withMust(makeQueryBit(Match(f, v)))
              case (query, _) => query
            }

            nestedQuery(parent.name, nested)
          }

          case _ => throw InvalidQuery("Can only accept SingleField for Nested Query parent")

        }.toList

      val queryWithNormal = normal.foldLeft(boolQuery()) {
        case (query, Negation(cond)) => query.withNot(makeQueryBit(cond))
        case (query, cond@Match(_, _)) => query.withMust(makeQueryBit(cond))
        case (query, _) => query
      }

      val queryWithNestedAndNormal = addMustQueries(queryWithNormal, listOfNestedToQueries(nested))

      val negativeQueries = negationNested.flatMap(condition => listOfNestedToQueries(List(condition)))
      addMustNotQueries(queryWithNestedAndNormal, negativeQueries)
    }
  }

  def buildFilterOpt(params: SearchParams, searchFilters: SearchFilters, syndicationFilter: SyndicationFilter): Option[Query] = {

    val uploadTimeFilter = filters.date("uploadTime", params.since, params.until)
    val lastModTimeFilter = filters.date("lastModified", params.modifiedSince, params.modifiedUntil)
    val takenTimeFilter = filters.date("metadata.dateTaken", params.takenSince, params.takenUntil)
    // we only inject filters if there are actual date parameters
    val dateFilterList = List(uploadTimeFilter, lastModTimeFilter, takenTimeFilter).flatten.toNel
    val dateFilter = dateFilterList.map(dateFilters => filters.and(dateFilters.list.toList: _*))

    val idsFilter = params.ids.map(filters.ids)
    val labelFilter = params.labels.toNel.map(filters.terms("labels", _))
    val metadataFilter = params.hasMetadata.map(metadataField).toNel.map(filters.exists)
    val archivedFilter = params.archived.map(filters.existsOrMissing(editsField("archived"), _))
    val hasExports = params.hasExports.map(filters.existsOrMissing("exports", _))
    val hasIdentifier = params.hasIdentifier.map(idName => filters.exists(NonEmptyList(identifierField(idName))))
    val missingIdentifier = params.missingIdentifier.map(idName => filters.missing(NonEmptyList(identifierField(idName))))
    val uploadedByFilter = params.uploadedBy.map(uploadedBy => filters.terms("uploadedBy", NonEmptyList(uploadedBy)))
    val simpleCostFilter = params.free.flatMap(free => if (free) searchFilters.freeFilter else searchFilters.nonFreeFilter)
    val costFilter = params.payType match {
      case Some(PayType.Free) => searchFilters.freeFilter
      case Some(PayType.MaybeFree) => searchFilters.maybeFreeFilter
      case Some(PayType.Pay) => searchFilters.nonFreeFilter
      case _ => None
    }

    val printUsageFilter = params.printUsageFilters.map(searchFilters.printUsageFilters)

    val hasRightsCategory = params.hasRightsCategory.filter(_ == true).map(_ => searchFilters.hasRightsCategoryFilter)

    val validityFilter = params.valid.map(valid => if (valid) searchFilters.validFilter else searchFilters.invalidFilter)

    val persistFilter = params.persisted map {
      case true => searchFilters.persistedFilter
      case false => searchFilters.nonPersistedFilter
    }

    val usageFilter: Iterable[Query] =
      params.usageStatus.toNel.map(status => filters.terms("usagesStatus", status.map(_.toString))).toOption ++
        params.usagePlatform.toNel.map(filters.terms("usagesPlatform", _)).toOption

    val syndicationStatusFilter = params.syndicationStatus.map(status => syndicationFilter.statusFilter(status))

    // Names are validated before searching (see validateOrQueries); unknown ones are ignored here
    val orQueryFilters = params.orQueries.flatMap(orQueries.available.get).map(makeOrQuery)

    // Port of special case code in elastic1 sorts. Using the dateAddedToCollection sort implies an additional filter for reasons unknown
    val dateAddedToCollectionFilter = {
      params.orderBy match {
        case Some("dateAddedToCollection") => {
          val pathHierarchyOpt = params.structuredQuery.flatMap {
            case Match(HierarchyField, Phrase(value)) => Some(value)
            case _ => None
          }.headOption

          pathHierarchyOpt.map { pathHierarchy =>
            termQuery("collections.pathHierarchy", pathHierarchy)
          }
        }
        case _ => None
      }
    }

    val filterOpt = (
      metadataFilter.toOption.toList
        ++ persistFilter
        ++ labelFilter.toOption
        ++ archivedFilter
        ++ uploadedByFilter
        ++ idsFilter
        ++ validityFilter
        ++ simpleCostFilter
        ++ costFilter
        ++ hasExports
        ++ hasIdentifier
        ++ missingIdentifier
        ++ dateFilter.toOption
        ++ usageFilter
        ++ hasRightsCategory
        ++ searchFilters.tierFilter(params.tier)
        ++ syndicationStatusFilter
        ++ dateAddedToCollectionFilter
        ++ printUsageFilter
        ++ orQueryFilters
      ).toNel.map(filter => filter.list.toList.reduceLeft(filters.and(_, _))).toOption
    filterOpt
  }
}
