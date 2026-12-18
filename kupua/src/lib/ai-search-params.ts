import type { SearchParams } from "@/dal/types";
import { parseFieldChips, removeAllFieldTerms, splitFieldTerms } from "@/dal/adapters/elasticsearch/cql-query-edit";

export function isSimilaritySearch(query: string | undefined): boolean {
  return !!query?.includes("similar") && parseFieldChips(query).some(
    ({ key, value, negated }) => key === "similar" && !!value && !negated,
  );
}

export function isRankedSearch(params: Pick<SearchParams, "query" | "aiQuery">): boolean {
  return !!params.aiQuery || isSimilaritySearch(params.query);
}

export function hasSimilarityTextConflict(params: Pick<SearchParams, "query" | "aiQuery">): boolean {
  return isSimilaritySearch(params.query) && (!!params.aiQuery || !!splitFieldTerms(params.query ?? "").text);
}

/**
 * For a ranked search, scope the aggregation/count query to
 * the given result IDs. When no AI query is active, returns params unchanged
 * (no-op in normal search). Null means known-empty membership: callers must
 * publish an empty result without sending a query.
 *
 * Every store action that calls a `dataSource.*` aggregation or count
 * method MUST pass params through this first. See:
 * exploration/docs/zz Archive/ai-search-aggregation-problem.md
 */
export function decorateParamsForAggregations(
  params: SearchParams,
  resultIds: readonly string[],
): SearchParams | null {
  if (!isRankedSearch(params)) return params;
  if (resultIds.length === 0) return null;
  return {
    ...params,
    ...(isSimilaritySearch(params.query) && { query: removeAllFieldTerms(params.query ?? "", "similar") }),
    // Facet aggregations are set-based. Keep the scope stable when the same
    // AI result set is re-sorted in memory.
    ids: [...resultIds].sort().join(","),
  };
}
