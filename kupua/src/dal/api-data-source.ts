/**
 * ApiDataSource — Kupua's image reads through media-api (VITE_USE_MEDIA_API=true).
 *
 * Pages, ranks, sort profiles, position maps, range walks, counts, aggregations and images by ID use
 * media-api's POST endpoints; standalone images use GET /images/:id and AI search GET /images.
 * Walk loops and their caps stay here; each call is one bounded server read. No PIT is opened.
 * No read falls back to Elasticsearch or Bedrock.
 */

import type {
  AggregationRequest,
  AggregationsResult,
  AiSearchResult,
  CountWithTickersResult,
  FilterAggRequest,
  ImageDataSource,
  IdRangeResult,
  ImageByIdResult,
  SearchAfterResult,
  SearchParams,
  SearchResult,
  SortDistBucket,
  SortDistribution,
  SortValues,
  UsageFilterAggRequest,
} from "./types";
import { decodeTickerCounts } from "./types";
import type { PositionMap } from "./position-map";
import { POSITION_MAP_CHUNK_SIZE } from "./position-map";
import { buildSortClause } from "./adapters/elasticsearch/sort-builders";
import { chooseDateHistogramInterval, sortValuesStrictlyAfter } from "./es-adapter";
import { apiGetByIds, apiGetImage, apiImageWindow, apiSearchAfter, apiSearchByAi, buildReadBody, postImageRead, SearchAfterApiError } from "./grid-api-search-adapter";
import { getRangeHardCap, MAX_RESULT_WINDOW, PAGE_SIZE, RANGE_CHUNK_SIZE } from "@/constants/tuning";
import { attachedEnrichment, type EnrichmentFields } from "@/stores/enrichment-store";
import type { Image } from "@/types/image";
import { UploadPageReader } from "./upload-page-reader";

/** media-api's window refuses start offsets at or above this; deeper positions use cursor reads. */
export const API_WINDOW_OFFSET_LIMIT = 10_000;

type KeywordPage = { buckets: Array<{ key: string | number; count: number }>; after: string | number | null; coveredCount?: number };
type KeyPage = { keys: Array<{ id: string; sortValues: SortValues }>; after: SortValues | null };
type DateStats = { valueCount: number; min: number | null; max: number | null; coveredCount?: number };
type DateBuckets = { buckets: SortDistBucket[]; positionKind: "exact-rank" | "approximate-evidence"; evidenceCount: number };
type CountResponse = { total: number; tickerCounts: unknown };
type AggregationsResponse = {
  matchedField?: string;
  fields: Record<string, { buckets: Array<{ key: string; count: number }> }>;
  isFilterCounts: Record<string, number>;
};

/** Grid's per-image copies of the nested usage values, so plain terms count images rather than usages. */
const USAGE_ROLLUP_FIELDS: Record<UsageFilterAggRequest["subField"], string> = {
  platform: "usagesPlatform",
  status: "usagesStatus",
};
const USAGE_ROLLUP_SIZE = 20;
const DEFAULT_AGGREGATION_SIZE = 10;
const SUBMITTED_COUNT_CHUNK_SIZE = 1_000;

function isCancellation(error: unknown, signal?: AbortSignal): boolean {
  return signal?.aborted === true || (error instanceof DOMException && error.name === "AbortError");
}

// Refusals, incomplete reads and an unreachable media-api are quiet absence for optional data.
function warnIfUnexpected(label: string, error: unknown, signal?: AbortSignal): void {
  if (isCancellation(error, signal) || error instanceof SearchAfterApiError) return;
  console.warn(label, error);
}

function yieldToMain(): Promise<void> {
  return typeof scheduler !== "undefined" && scheduler.yield
    ? scheduler.yield()
    : new Promise((resolve) => setTimeout(resolve, 0));
}

export class ApiDataSource implements ImageDataSource {
  readonly supportsBucketNameMatching = true;
  readonly offsetReadLimit = API_WINDOW_OFFSET_LIMIT;
  readonly uploadPage: UploadPageReader = new UploadPageReader(this,
    (params, cursor, signal, reverse, total) => this.submittedPage(params, cursor, signal, reverse, total),
    async (params, signal) => {
      const ids = params.imageScope!.ids;
      const page = await apiSearchAfter({ ...params, length: ids.length, trackTotalHits: true }, null, signal, false, false);
      const positions = new Map(ids.map((id, index) => [id, index]));
      if (page.total !== page.hits.length || new Set(page.hits.map(image => image.id)).size !== page.total
        || page.hits.some(image => !positions.has(image.id))) throw new Error("Incomplete submitted page");
      const hits = [...page.hits].sort((left, right) => positions.get(left.id)! - positions.get(right.id)!);
      return { ...page, hits, sortValues: hits.map(image => [positions.get(image.id)!, image.id]) };
    });

  searchByAi(params: SearchParams, signal?: AbortSignal): Promise<AiSearchResult | null> {
    return apiSearchByAi(params, signal);
  }

  getByIds(ids: string[], signal?: AbortSignal) { return apiGetByIds(ids, signal); }

  async getAggregations(
    params: SearchParams,
    fields: AggregationRequest[],
    signal?: AbortSignal,
    isFilters?: FilterAggRequest[],
    usageFilters?: UsageFilterAggRequest[],
  ): Promise<AggregationsResult> {
    const t0 = Date.now();
    const sizes = new Map<string, number>();
    const request = (field: string, size: number) => sizes.set(field, Math.max(sizes.get(field) ?? 0, size));
    const matched = fields.filter(spec => spec.match);
    for (const { field, size, match } of fields) if (!match) request(field, size ?? DEFAULT_AGGREGATION_SIZE);
    for (const { subField } of usageFilters ?? []) request(USAGE_ROLLUP_FIELDS[subField], USAGE_ROLLUP_SIZE);
    const isValues = [...new Set((isFilters ?? []).map((f) => f.isFilter))];

    const body = buildReadBody(params);
    delete body.sort;
    const json = await postImageRead("/images/aggregations", {
      ...body,
      fields: Array.from(sizes, ([field, size]): AggregationRequest => ({ field, size })).concat(matched),
      ...(isValues.length > 0 ? { isFilters: isValues } : {}),
    }, signal) as AggregationsResponse;

    const bucketsOf = (field: string) => json.fields[field]?.buckets ?? [];
    return {
      fields: Object.fromEntries(fields.map(({ field, match }) => {
        const buckets = bucketsOf(field);
        if (!match || json.matchedField === field) return [field, { buckets }];
        const fragment = match.text.toLowerCase();
        return [field, { buckets: buckets.filter(({ key }) => match.mode === "prefix"
          ? key.toLowerCase().startsWith(fragment) : key.toLowerCase().includes(fragment)) }];
      })),
      ...(isFilters?.length
        ? { filters: Object.fromEntries(isFilters
            .filter(({ isFilter }) => typeof json.isFilterCounts?.[isFilter] === "number")
            .map(({ name, isFilter }) => [name, json.isFilterCounts[isFilter]])) }
        : {}),
      ...(usageFilters?.length
        ? {
            usageFilters: Object.fromEntries(usageFilters.map(({ name, subField, value }) => [
              name, bucketsOf(USAGE_ROLLUP_FIELDS[subField]).find((b) => b.key === value)?.count ?? 0,
            ])),
          }
        : {}),
      fetchDuration: Date.now() - t0,
    };
  }

  private readonly duplicateMembershipReads = new WeakMap<AbortSignal, WeakMap<ReadonlySet<string>, Promise<Set<string>>>>();

  private readableDuplicateIds(ids: ReadonlySet<string>, signal?: AbortSignal): Promise<Set<string>> {
    const read = () => apiGetByIds([...ids], signal).then(images => new Set(images.map(image => image.id)));
    if (!signal) return read();
    signal.throwIfAborted();
    let scopes = this.duplicateMembershipReads.get(signal);
    if (!scopes) this.duplicateMembershipReads.set(signal, scopes = new WeakMap());
    const cached = scopes.get(ids);
    if (cached) return cached;
    const pending = read().catch(error => { scopes.delete(ids); throw error; });
    scopes.set(ids, pending);
    return pending;
  }

  async count(params: SearchParams, signal?: AbortSignal): Promise<number> {
    const scope = params.imageScope;
    if (scope?.deletedDuplicateIds?.size) {
      const probe = params.ids ? new Set(params.ids.split(",")) : undefined;
      const ids = probe ? scope.ids.filter(id => probe.has(id)) : scope.ids;
      const deleted = ids.filter(id => scope.deletedDuplicateIds!.has(id));
      const live = ids.filter(id => !scope.deletedDuplicateIds!.has(id));
      const [ordinary, duplicates] = await Promise.all([
        live.length ? this.count({ ...params, ids: undefined, imageScope: { ...scope, ids: live, deletedDuplicateIds: undefined } }, signal) : 0,
        deleted.length ? this.readableDuplicateIds(scope.deletedDuplicateIds, signal) : undefined,
      ]);
      return ordinary + deleted.filter(id => duplicates?.has(id)).length;
    }
    if (scope?.submittedOrder && !params.orderBy && !params.ids && scope.ids.length > SUBMITTED_COUNT_CHUNK_SIZE) {
      const ids = [...new Set(scope.ids)];
      let count = 0;
      for (let start = 0; start < ids.length; start += SUBMITTED_COUNT_CHUNK_SIZE) {
        const part = { ...scope, ids: ids.slice(start, start + SUBMITTED_COUNT_CHUNK_SIZE) };
        count += (await this.countWithTickers({ ...params, imageScope: part }, signal)).count;
      }
      return count;
    }
    return (await this.countWithTickers(params, signal)).count;
  }

  async countWithTickers(params: SearchParams, signal?: AbortSignal): Promise<CountWithTickersResult> {
    if (params.recentUploadScope?.combined) {
      const bounds = await this.uploadPage.bounds(params, signal);
      return { count: bounds.batch + bounds.other, tickerCounts: {} };
    }
    const body = buildReadBody(params);
    delete body.sort;
    const json = await postImageRead("/images/count", body, signal) as CountResponse;
    return { count: json.total, tickerCounts: decodeTickerCounts(json.tickerCounts) };
  }

  async openPit(_keepAlive?: string): Promise<string | null> {
    return null;
  }

  async closePit(_pitId: string): Promise<void> {}

  getById(id: string, signal?: AbortSignal): Promise<ImageByIdResult | undefined> {
    return apiGetImage(id, signal);
  }

  searchRange(params: SearchParams, signal?: AbortSignal): Promise<SearchResult> {
    return this.searchAfter(params, null, null, signal);
  }

  async searchAfter(
    params: SearchParams,
    searchAfterValues: SortValues | null,
    _pitId?: string | null,
    signal?: AbortSignal,
    reverse?: boolean,
    seekToEnd?: boolean,
  ): Promise<SearchAfterResult> {
    if (params.recentUploadScope?.combined) return this.uploadPage.page(params, searchAfterValues, signal, reverse);
    if (params.imageScope?.submittedOrder && !params.orderBy) return this.submittedPage(params, searchAfterValues, signal, reverse);
    // media-api PIT support is dormant: openPit() returns null, so no PIT is ever sent.
    return !searchAfterValues && !reverse && !seekToEnd && (params.offset ?? 0) > 0
      ? apiImageWindow(params, signal)
      : apiSearchAfter(params, searchAfterValues, signal, reverse, seekToEnd);
  }

  async countBefore(params: SearchParams, sortValues: SortValues, signal?: AbortSignal): Promise<number> {
    if (params.recentUploadScope?.combined) return this.uploadPage.rank(params, sortValues, signal);
    if (params.imageScope?.submittedOrder && !params.orderBy) {
      const position = params.imageScope.ids.indexOf(String(sortValues.at(-1)).replace(/\u0000$/, ""));
      if (position <= 0) return 0;
      return this.count({ ...params, ids: undefined, imageScope: { ...params.imageScope, ids: params.imageScope.ids.slice(0, position) } }, signal);
    }
    const json = await postImageRead("/images/rank", { ...buildReadBody(params), sortValues }, signal) as { rank: number };
    return json.rank;
  }

  private async submittedPage(params: SearchParams, cursor: SortValues | null, signal?: AbortSignal, reverse = false, sectionTotal?: number): Promise<SearchAfterResult> {
    const started = Date.now();
    const scope = params.imageScope!;
    const probe = params.ids ? new Set(params.ids.split(",")) : undefined;
    const members = probe ? scope.ids.filter(id => probe.has(id)) : scope.ids;
    if (!members.length) return { hits: [], total: 0, sortValues: [] };
    const total = sectionTotal ?? await this.count({ ...params, ids: undefined, imageScope: { ...scope, ids: members } }, signal);
    const length = params.length ?? PAGE_SIZE;
    let position = reverse ? members.length : 0;
    if (cursor) {
      const cursorId = String(cursor.at(-1));
      const member = members.indexOf(cursorId.replace(/\u0000$/, ""));
      if (member < 0) return { hits: [], total, sortValues: [] };
      position = member + (reverse ? cursorId.endsWith("\u0000") ? 1 : 0 : 1);
    } else if ((params.offset ?? 0) > 0) {
      const skip = reverse ? Math.max(0, total - params.offset!) : Math.min(total, params.offset!);
      if (total === members.length) position = skip;
      else {
        let lower = 0;
        let upper = members.length;
        while (lower < upper) {
          const middle = Math.ceil((lower + upper) / 2);
          const before = await this.count({ ...params, ids: undefined, imageScope: { ...scope, ids: members.slice(0, middle) } }, signal);
          if (before <= skip) lower = middle; else upper = middle - 1;
        }
        position = lower;
      }
    }
    const hits: Image[] = [];
    const enrichment = new Map<string, EnrichmentFields>();
    while (hits.length < length && (reverse ? position > 0 : position < members.length)) {
      signal?.throwIfAborted();
      const size = Math.min(PAGE_SIZE, length - hits.length);
      const chunk = reverse ? members.slice(Math.max(0, position - size), position).reverse() : members.slice(position, position + size);
      position += reverse ? -chunk.length : chunk.length;
      const duplicates = chunk.filter(id => scope.deletedDuplicateIds?.has(id));
      const live = duplicates.length ? chunk.filter(id => !scope.deletedDuplicateIds?.has(id)) : chunk;
      const [page, exact] = await Promise.all([
        live.length ? apiSearchAfter({ ...params, ids: undefined, offset: undefined, length: live.length,
          imageScope: { ...scope, ids: live, deletedDuplicateIds: undefined }, trackTotalHits: false,
        }, null, signal, false, false) : undefined,
        duplicates.length ? apiGetByIds(duplicates, signal) : [],
      ]);
      const images = new Map([...(page?.hits ?? []), ...exact].map(image => [image.id, image]));
      for (const id of chunk) {
        const image = images.get(id);
        if (image) {
          hits.push(image);
          const fields = page?.enrichment?.get(id) ?? attachedEnrichment(image);
          if (fields) enrichment.set(id, fields);
        }
      }
    }
    if (reverse) hits.reverse();
    return { hits, total, sortValues: hits.map(image => [scope.ids.indexOf(image.id), image.id]), enrichment, fetchDuration: Date.now() - started };
  }

  async estimateSortValue(
    params: SearchParams,
    field: string,
    percentile: number,
    signal?: AbortSignal,
    scope?: Array<{ field: string; value: string }>,
  ): Promise<number | null> {
    try {
      const json = await this.sortProfile<{ value: number | null }>(params, {
        operation: "scalar-anchor", field, percentile, ...(scope && scope.length > 0 ? { scope } : {}),
      }, signal);
      return json.value != null && Number.isFinite(json.value) ? json.value : null;
    } catch (e) {
      if (isCancellation(e, signal)) return null;
      warnIfUnexpected("[api] estimateSortValue failed:", e, signal);
      return null;
    }
  }

  async findKeywordSortValue(
    params: SearchParams,
    field: string,
    targetPosition: number,
    _direction: "asc" | "desc",
    signal?: AbortSignal,
  ): Promise<string | null> {
    // Same walk and caps as the direct-ES adapter; the server derives direction from the sort.
    const size = Number(import.meta.env.VITE_KEYWORD_SEEK_BUCKET_SIZE ?? 10_000);
    const MAX_PAGES = 50;
    const TIME_CAP_MS = 8_000;
    const startTime = Date.now();
    let cumulative = 0;
    let after: string | number | null = null;
    let lastKeywordValue: string | null = null;

    for (let page = 0; page < MAX_PAGES; page++) {
      if (signal?.aborted) return null;
      if (page > 0 && Date.now() - startTime > TIME_CAP_MS) {
        console.warn(`[api] findKeywordSortValue: time cap hit after ${page} pages; returning an approximate value.`);
        return lastKeywordValue;
      }

      let result: KeywordPage;
      try {
        result = await this.keywordPage(params, field, after, size, false, signal);
      } catch (e) {
        if (isCancellation(e, signal)) return null;
        warnIfUnexpected("[api] findKeywordSortValue failed:", e, signal);
        return lastKeywordValue;
      }

      if (result.buckets.length === 0) return lastKeywordValue;
      for (const bucket of result.buckets) {
        const next = cumulative + bucket.count;
        if (next > targetPosition) return String(bucket.key);
        cumulative = next;
        lastKeywordValue = String(bucket.key);
      }
      if (result.after == null || result.buckets.length < size) return lastKeywordValue;
      after = result.after;
    }

    console.warn(`[api] findKeywordSortValue: exceeded ${MAX_PAGES} pages; returning an approximate value.`);
    return lastKeywordValue;
  }

  async getKeywordDistribution(
    params: SearchParams,
    field: string,
    _direction: "asc" | "desc",
    signal?: AbortSignal,
  ): Promise<SortDistribution | null> {
    if (params.recentUploadScope?.combined) return null;
    const BUCKET_SIZE = 10_000;
    const MAX_PAGES = 5;
    const buckets: SortDistBucket[] = [];
    let cumulative = 0;
    let coveredCount: number | null = null;
    let complete = false;
    let after: string | number | null = null;

    for (let page = 0; page < MAX_PAGES; page++) {
      if (signal?.aborted) return null;
      let result: KeywordPage;
      try {
        result = await this.keywordPage(params, field, after, BUCKET_SIZE, page === 0, signal);
      } catch (e) {
        warnIfUnexpected("[api] getKeywordDistribution failed:", e, signal);
        return null;
      }

      coveredCount ??= result.coveredCount ?? null;
      if (result.buckets.length === 0) {
        complete = true;
        break;
      }
      for (const bucket of result.buckets) {
        buckets.push({ key: String(bucket.key), count: bucket.count, startPosition: cumulative });
        cumulative += bucket.count;
      }
      if (result.after == null) {
        complete = true;
        break;
      }
      after = result.after;
    }

    return { buckets, coveredCount: coveredCount ?? cumulative, representedCount: cumulative, complete };
  }

  async getDateDistribution(
    params: SearchParams,
    field: string,
    _direction: "asc" | "desc",
    signal?: AbortSignal,
    missingField?: string,
  ): Promise<SortDistribution | null> {
    if (params.recentUploadScope?.combined) return null;
    const request = { field, ...(missingField ? { missingField } : {}) };
    try {
      const stats = await this.sortProfile<DateStats>(params, { operation: "date-stats", ...request }, signal);
      const multiValued = stats.coveredCount !== undefined;
      if (stats.valueCount === 0 || stats.min == null || stats.max == null) {
        return {
          buckets: [],
          coveredCount: stats.coveredCount ?? 0,
          ...(multiValued ? { bucketPositionKind: "approximate-evidence" as const, evidenceCount: 0 } : {}),
        };
      }

      const interval = chooseDateHistogramInterval(Math.abs(stats.max - stats.min));
      const result = await this.sortProfile<DateBuckets>(params, { operation: "date-buckets", ...request, interval }, signal);
      if (result.buckets.length === 0) return null;

      const approximate = result.positionKind === "approximate-evidence";
      return {
        dateInterval: interval,
        buckets: result.buckets,
        coveredCount: approximate ? stats.coveredCount ?? result.evidenceCount : result.evidenceCount,
        ...(approximate ? { bucketPositionKind: "approximate-evidence" as const, evidenceCount: result.evidenceCount } : {}),
      };
    } catch (e) {
      warnIfUnexpected("[api] getDateDistribution failed:", e, signal);
      return null;
    }
  }

  async fetchPositionIndex(params: SearchParams, signal: AbortSignal): Promise<PositionMap | null> {
    if (params.recentUploadScope?.combined) return this.uploadPage.positions(params, signal);
    const scope = params.imageScope;
    if (scope?.deletedDuplicateIds?.size) {
      const live = scope.ids.filter(id => !scope.deletedDuplicateIds!.has(id));
      try {
        const [ordinary, exact] = await Promise.all([
          live.length ? this.readPositionIndex({ ...params, imageScope: { ...scope, ids: live, deletedDuplicateIds: undefined } }, signal, true) : undefined,
          this.readableDuplicateIds(scope.deletedDuplicateIds, signal),
        ]);
        if (signal.aborted || ordinary === null) return null;
        const available = new Set([...(ordinary?.ids ?? []), ...exact]);
        const ids = scope.ids.filter(id => available.has(id));
        return { ids, length: ids.length, sortValues: ids.map(id => [scope.ids.indexOf(id), id]) };
      } catch { return null; }
    }
    return this.readPositionIndex(params, signal);
  }

  private async readPositionIndex(params: SearchParams, signal: AbortSignal, allowEmpty = false): Promise<PositionMap | null> {
    const size = Math.min(POSITION_MAP_CHUNK_SIZE, MAX_RESULT_WINDOW);
    const ids: string[] = [];
    const sortValues: SortValues[] = [];
    let after: SortValues | null = null;
    try {
      do {
        if (signal.aborted) return null;
        const page = await this.keyPage(params, after, size, signal);
        for (const key of page.keys) {
          ids.push(key.id);
          sortValues.push(key.sortValues);
        }
        after = page.after;
        if (after) await yieldToMain();
      } while (after);
    } catch (e) {
      warnIfUnexpected("[api] fetchPositionIndex failed:", e, signal);
      return null;
    }
    if (signal.aborted || (!allowEmpty && ids.length === 0)) return null;
    if (params.imageScope?.submittedOrder && !params.orderBy) {
      const available = new Set(ids);
      const ordered = params.imageScope.ids.filter(id => available.has(id));
      return { length: ordered.length, ids: ordered, sortValues: ordered.map(id => [params.imageScope!.ids.indexOf(id), id]) };
    }
    return { length: ids.length, ids, sortValues };
  }

  async getIdRange(
    params: SearchParams,
    fromCursor: SortValues,
    toCursor: SortValues,
    signal?: AbortSignal,
  ): Promise<IdRangeResult> {
    const sortClause = buildSortClause(params.orderBy);
    const hardCap = getRangeHardCap();
    const ids: string[] = [];
    let walked = 0;
    let cursor: SortValues | null = fromCursor;

    while (cursor) {
      if (signal?.aborted) break;
      let page: KeyPage;
      try {
        page = await this.keyPage(params, cursor, RANGE_CHUNK_SIZE, signal);
      } catch (e) {
        if (isCancellation(e, signal)) break;
        throw e;
      }
      for (const key of page.keys) {
        walked++;
        if (sortValuesStrictlyAfter(key.sortValues, toCursor, sortClause)) return { ids, truncated: false, walked };
        ids.push(key.id);
        if (ids.length > hardCap) return { ids: ids.slice(0, hardCap), truncated: true, walked };
      }
      cursor = page.after;
    }
    return { ids, truncated: false, walked };
  }

  private sortProfile<T>(params: SearchParams, operation: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
    return postImageRead("/images/sort-profile", { ...buildReadBody(params), ...operation }, signal) as Promise<T>;
  }

  private keywordPage(
    params: SearchParams,
    field: string,
    after: string | number | null,
    size: number,
    includeCoveredCount: boolean,
    signal?: AbortSignal,
  ): Promise<KeywordPage> {
    return this.sortProfile<KeywordPage>(params, {
      operation: "keyword-page", field, size,
      ...(after != null ? { after } : {}),
      ...(includeCoveredCount ? { includeCoveredCount } : {}),
    }, signal);
  }

  private keyPage(params: SearchParams, sortValues: SortValues | null, size: number, signal?: AbortSignal): Promise<KeyPage> {
    return postImageRead("/images/keys", {
      ...buildReadBody(params), ...(sortValues ? { sortValues } : {}), size,
    }, signal) as Promise<KeyPage>;
  }
}
