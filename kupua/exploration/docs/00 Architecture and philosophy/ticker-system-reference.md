# Grid Ticker System Reference

Reference for the ticker system as implemented in Kupua and its relationship to the
Grid backend. Covers wire format, backend pipeline, Kahuna UI, and Kupua implementation.

---

## Section 1: Wire Format

The `actions` field in a search response (top level of `CollectionResponse`) carries the ticker data.

**Case class chain** (`CollectionResponse.scala:9-33`):
- `ExtraCountConfig` — config-time struct (searchClause, backgroundColour, optional sub-agg)
- `ExtraCount` — result-time struct (value, searchClause, backgroundColour, optional subCounts)
- `ExtraCounts(tickerCounts: Map[String, ExtraCount])` — the `actions` payload

**Serialisation** uses `Json.writes[ExtraCount]` and `Json.writes[ExtraCounts]` (Play JSON, camelCase field names). The `subCounts` `Option` is omitted from JSON when `None`. The `subCounts` value is filtered to `None` if all counts are zero (`ElasticSearch.scala:357-359`).

```json
{
  "total": 1234,
  "data": [],
  "actions": {
    "tickerCounts": {
      "GNM-owned": {
        "value": 450,
        "searchClause": "is:GNM-owned",
        "backgroundColour": "#005689"
      },
      "agency picks": {
        "value": 12,
        "searchClause": "is:agency-pick",
        "backgroundColour": "#7d0068",
        "subCounts": {
          "Reuters": 5,
          "AP": 4,
          "Getty Images": 2,
          "other": 1
        }
      }
    }
  }
}
```

`subCounts` for agency picks: buckets sorted descending by count, with an `"other"` key for the ES `otherDocCount` (`ElasticSearch.scala:351-357`). `"other"` is omitted if 0.

Kupua decodes ticker counts from media-api search/count and AI responses. Direct-ES
mode computes counts from its configured ticker definitions; both paths feed the
same store and display components.

---

## Section 2: Backend Pipeline

**Config** (`CommonConfig.scala:46-49, 218-220`):
- `staffPhotographerOrganisation`: defaults `"GNM"`. Used as the org-owned ticker key and searchClause prefix.
- `shouldDisplayOrgOwnedCountAndFilterCheckbox`: boolean; gates the org-owned ticker entirely.
- `agencyPicksIngredients: Option[Map[String, Seq[String]]]`: field→values map for matching agency images (e.g. `metadata.description → ["topshot", "bestpix"]`).
- `agencyPicksColour: String`: defaults `"#7d0068"`.

**`maybeAgencyPickQuery`** (`MediaApiConfig.scala:82-90`): maps `agencyPicksIngredients` to a boolean-OR of `matchPhraseQuery` calls. Returns `None` if config absent.

**`IsQueryFilter`** (`IsQueryFilter.scala:26-40`): maps `is:X` tokens to ES queries. `is:gnm-owned` → terms query on `usageRights.category` against `UsageRights.whollyOwned` categories. `is:agency-pick` → wraps `maybeAgencyPickQuery` in `IsAgencyPick`. Config-keyed: `organisation` is lowercased, client sends uppercase `GNM`.

**Aggregation wiring** (`ElasticSearch.scala:44-68`): two `Option[(String, ExtraCountConfig)]` values composed via `List(...).flatten.toMap`. Each ticker is a named `filterAgg` whose filter is the compiled `searchClause` query.

**Request** (`ElasticSearch.scala:314-321`): `.aggregations(aggregationsNameToSearchClauseMap.map { case (name, ExtraCountConfig(searchClause, _, maybeSubAgg)) => filterAgg(name, queryBuilder.makeQuery(Parser.run(searchClause))).subAggregations(maybeSubAgg) })`.

**Result mapping** (`ElasticSearch.scala:331-360`): for each agg name, extracts `aggResult.docCount` and optionally the `byAgency` terms sub-agg buckets. Sub-buckets are sorted descending; `otherDocCount` is stored under key `"other"`. Wraps everything in `ExtraCounts` and attaches to `SearchResults.extraCounts`.

**Response dispatch** (`ArgoHelpers.scala:28-40`): `respondCollection` takes `maybeExtraCounts` and passes it as `actions` on the `CollectionResponse`.

---

## Section 3: Kahuna UI

**Initial load** (`results.js:235`):
```js
ctrl.tickerCounts = images.$response?.$$state?.value?.actions?.tickerCounts;
```
The `$$state.value` unwrap is needed because Kahuna uses AngularJS `$resource`, which wraps responses in a promise-like object.

**Polling merge** (`results.js:443-458`): `checkForNewImages()` fires a length-0 search with `since: latestTime`. On response, it adds `newTickerCounts[key].value` into `ctrl.tickerCounts[key].value` and merges `subCounts` by key, with unknowns folded into `"other"`.

**Badge template** (`results.html:35-55`): `ng-repeat="(name, tickerCount) in ctrl.tickerCounts"` with `ng-if="tickerCount.value !== ctrl.totalResults && tickerCount.value > 0"`. Hides when the ticker matches all results (meaningless) or zero results.

**Badge click** (`results.js:480-493`): `applyFilter(searchClause)` — idempotent append of the searchClause to `$stateParams.query`, then `$state.transitionTo` with `reload: true`.

**Tooltip** (`results.html:43-54`): shows "last updated X ago", then a table of `subCounts` if present (non-zero entries only).

**OrgOwned checkbox** (`query.js:60, 172-191`): `ctrl.maybeOrgOwnedValue` is set from `window._clientConfig.maybeOrgOwnedValue`. When ticked, `manageOrgOwnedSetting` inserts an `is:GNM-owned` chip into the CQL query bar. Unticking removes it.

**Image borders**: no dedicated ticker code — borders are driven by `usageRights.category` CSS classes in Kahuna. The `#005689` colour is applied to staff/contract/commissioned photographer images.

---

## Section 4: Kupua Implementation

Kupua uses ticker counts returned by media-api in API mode and computes them from
Elasticsearch aggregations in direct-ES mode.

| Component | Status | Location |
|-----------|--------|----------|
| `gridConfig.tickerDefinitions` array | ✅ Implemented | `grid-config.ts` |
| `is:gnm-owned` CQL compilation | ✅ Implemented | `cql.ts` |
| `is:agency-pick` CQL compilation | ✅ Implemented | `cql.ts` — bool/should of match_phrase across `agencyPicksIngredients` fields |
| `is:` case-insensitive matching | ✅ Present | `cql.ts` `buildIsQuery` lowercases both sides; ES standard analyser lowercases at index time |
| Ticker filter aggs in `_doSearch` | ✅ Implemented | `es-adapter.ts` — injected on initial search only (`includeTickers=true`), not on `searchRange` page-fills |
| `countWithTickers` for polling | ✅ Implemented | `es-adapter.ts` — `size:0` + ticker filter aggs; replaces `count()` |
| `getFilterAggregations` in `ImageDataSource` | ✅ Implemented | `es-adapter.ts` — fires named `filter` aggs for composite queries (not simple terms fields); used by `fetchAggregations` (parallel with main agg) and typeahead cold path |
| `tickerCounts` / `tickersLastUpdated` in store | ✅ Implemented | `search-store.ts` — reset on new search; browse baseline plus latest accepted cumulative poll contribution |
| `isFilterCounts` in store | ✅ Implemented | `search-store.ts` — deleted/under-quota counts from `fetchAggregations`; read by `FacetFilters` `Is` section and typeahead warm path |
| `getImageBorderColour(image)` | ✅ Implemented | `image-borders.ts` — wraps all border logic; `isAgencyPick` checks case-insensitively |
| StatusBar ticker badges | ✅ Implemented | `StatusBar.tsx` — hides when 0 or equals total; native tooltip with "last updated X ago" + subCounts table |
| Filters panel `Is` section | ✅ Implemented | `FacetFilters.tsx` — all `is:` values from `buildIsOptions()`; ticker-backed values annotated with counts; zero-count values hidden unless active/excluded |
| `is:` typeahead counts | ✅ Implemented | `typeahead-fields.ts` — ticker store (ticker-backed), category agg buckets (photo/illustration), `isFilterCounts` cache (warm path); direct `getFilterAggregations` cold fallback issues 4 requests (deleted, under-quota, photo, illustration) |
| `is:reapable` | ❌ Unsupported | `buildIsQuery` has no reapable case, so this unrecognized `is:` value compiles to `match_none`; the mock config also disables the reaper option |
| OrgOwned checkbox | ❌ Unsupported | Kupua has no persistent checkbox; the `GNM-owned` ticker and `Is` filter provide the query filter |

**`gridConfig.tickerDefinitions` shape** (`grid-config.ts`):
```ts
{ name: string; searchClause: string; backgroundColour: string; subAggField?: string }
```
Adding a new ticker = one array entry. ES query builder, store, and UI all iterate the definitions.

**Returned metadata and display order** (`ticker-display.ts`): count results carry optional
`searchClause`/`backgroundColour`. media-api's are decoded by `decodeTickerCounts` (`dal/types.ts`)
for both `/images/count` and AI responses; direct-ES fills them from the definitions; poll merges
keep them (arrival wins). `displayTickers` orders configured definitions first, then server-only
names in response order; returned metadata wins and configured fills gaps. Only `is:<value>`
clauses render. StatusBar, the Filters `Is` section and the `is:` typeahead all use it; server-only
tickers appear only in the StatusBar. See deviations "Ticker display order".

**`_doSearch` ticker injection**: `buildTickerAggs()` (`es-adapter.ts`) compiles each definition's `searchClause` via `parseCql` and builds named `filter` agg objects. Definitions with `subAggField` get a nested `byAgency` terms agg (size 9), mirroring Scala. Only injected when `includeTickers=true`; `searchRange` passes `false`.

**Polling**: `countWithTickers` fires `_search` with `size:0`, `track_total_hits:true`, and ticker filter aggs. Returns `{ count, tickerCounts }` for the requested interval. The store retains the browse baseline and combines it with the latest accepted cumulative arrival contribution, including subcounts. It does not add the same fixed interval repeatedly or advance `newCountSince`; result membership stays frozen. Immutable upload time does not make repeated intervals disjoint.

Ordinary search/refresh awaits its ticker baseline before starting a new poll lifetime and
invalidates the previous lifetime before replacement. A local accepted-response sequence
prevents older overlapping completions from replacing newer accepted counts; failures preserve
accepted data. A failed baseline stays `null`, distinct from a successful zero baseline.
Optional subcounts retain the DAL's no-sub-aggregation/no-returned-buckets meaning. Each
successful response supplies the current contribution, so omitted categories/buckets cannot
retain earlier poll additions; baseline-only categories remain baseline-only, without inferring
stronger backend completeness. Ordinary/hidden-tab schedules and AI no-poll remain unchanged.
This is bounded accounting, not an immutable metadata or exact historical snapshot contract.

**`is:agency-pick` query**: bool/should of `match_phrase` clauses across `gridConfig.agencyPicksIngredients` fields (`metadata.description`, `metadata.keywords`, `metadata.title`). These are editorial metadata fields, not `usageRights.*` — wire agencies embed selection keywords (e.g. "topshot", "epaselect") in image metadata. `minimum_should_match: 1`.

**`is:under-quota` in local/mock mode**: `parseCql("is:under-quota")` calls `getOverQuotaSuppliers()` and builds `mustNot: { terms: { "usageRights.supplier": [...] } }`. When the quota-store has no over-quota suppliers (local Docker ES, mock data source, Playwright), the terms array is empty and ES treats `mustNot: { terms: { field: [] } }` as a no-op — the query matches all documents (`match_all` semantics). This is correct for local dev (no suppliers are over-quota), but means the `is:under-quota` filter panel entry will show the total count and the typeahead option will have a full-index count. Not a bug; expected local behaviour.

---

## Section 5: Current Capability Boundaries

**`is:reapable`**: Kupua does not implement the Scala-side reaper query. The `is:reapable` token is unrecognized by `buildIsQuery` and compiles to `match_none`; the mock configuration also disables the reaper option.

**OrgOwned checkbox**: Kahuna has a persistent checkbox that injects `is:GNM-owned` as a CQL chip. Kupua does not expose that checkbox; users can apply the same query through the StatusBar ticker or the Filters panel's `Is` section.

**Stale counts when editing an `is:` chip**: While an existing `is:X` chip is being edited, the displayed ticker and `Is` counts can still reflect the preceding query until the next search completes.

---

## Section 6: Design Notes

**Home state**: When the query is empty (match_all), ticker counts represent global totals across the entire index — same as Kahuna. No special-casing needed; `buildQuery(params)` on an empty query produces match_all, and filter aggs run over that.

**Direct-ES aggregation layout**: `_doSearch` attaches configured ticker filter aggs; `getFilterAggregations` fetches the `is:deleted` and `is:under-quota` counts alongside the main aggregation request; the agency-picks ticker can include a `usageRights.supplier` sub-aggregation. Polling uses a separate size-zero search with ticker filter aggs.

**Data-source boundary**: Media-api mode uses ticker metadata returned with API responses. Direct-ES mode computes counts from configured definitions and ES filter aggregations. API mode does not fall back to direct ES when ticker data or another API response is unavailable.

**Ticker visibility rule** (matches Kahuna): hidden when value = 0 or when value equals total results (the ticker matches everything — adding the filter would be a no-op).

