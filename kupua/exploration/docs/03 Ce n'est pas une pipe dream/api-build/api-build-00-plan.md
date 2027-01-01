# API Build Plan: Kupua on media-api, built locally first

**Active build plan, 23 September 2026.** This is the document executing agents work from. Start
every build session with [the session prompt](api-build-01-session-prompt.md). The research
mountain under `../media-api-work/` is background; section 9 says exactly which parts to open,
and when.

**Goal:** Kupua runs with zero browser Elasticsearch traffic, through additive media-api
endpoints. First on the operator's laptop against local modified media-api (TEST ES via tunnel),
then against the same media-api deployed to TEST. We measure and iterate on the endpoint shapes
freely. Only once it works do we split the media-api code into small human-reviewable PRs.
Hosting Kupua for other users is a later, separate decision.

**Current milestone (operator, 29 September):** U8 deployed the cumulative media-api build to TEST
as temporary build `15470`; M2a and its matched-home local control are complete. Deployed API mode
made no browser Elasticsearch/Bedrock reads, and the bounded AI check passed. U9-C remains
deferred. Team review gates merge/PROD for U9-A, not the completed operator-authorized TEST
experiment. The active sequence is now U7 -> M2b; permanent hosting/ingress remains separate.

## 1. Decisions (operator, 23 September 2026)

1. **Build locally first; split late.** No endpoint PR is opened while shapes are still changing.
   Nothing becomes one big PR: the final split is 6-9 small PRs (section 7).
2. **D3 is moldable.** The D3 code on this branch is identical to PR #4849, which is in draft and
   not under review. Reshape it as needed; it becomes one of the split PRs. Link #4849's review
   history from the eventual PR. **Update 24 September:** #4849 will be closed, never merged; its
   amendments to Kahuna's `GET /images` path are removed, not ported (section 7).
3. **Grid PR #4957 is merged.** Server reads reuse main's parser/defaults and admission helper.
  P1 aligns the API mapper by forwarding original q and separately aligns direct-ES defaults,
  negative usages and print fields. KUP-011 retains the direct parser's single-quote grammar
  divergence; do not turn that into a new API-path gate or infer whole-mode parity.
4. **Build without PIT; add PIT later, after measurement.** Kupua already browses correctly
   without a PIT: local mode, PIT-open failure and expiry all take that path. New uploads are
   excluded by the frozen-until cap. PIT open/close endpoints are unit L1, added only if
   measurement or observed drift gives a concrete reason. Three choices keep that door open (section 3).
5. **Index migrations remain unsupported.** Running without a PIT does not make them safe:
   duplicates can appear during backfill. A PIT pinned to one index is a possible *later* route
   to migration availability; it is not part of this plan.
6. **Hosting later.** Tom's point stands: deploying to AWS needs the media-api route. Laptop,
   then TEST, then hosting.

Why this shape: [P34 assessment](../media-api-work/api-boundary-09-p34-whole-migration-critical-assessment.md)
findings F1-F6. Contract and invariant detail lives in [candidate 11](../media-api-work/api-boundary-11-candidate-plan.md).

## 2. What Must Not Break (short form)

Read the linked sections when a unit touches them; this list is the checklist.

- **Browsing:** three tiers (≤1k scroll, 1k-65k indexed, >65k seek), both page directions, End
  and null tail, deep seek, sort-around-focus, restore, density switches, traversal. The store,
  virtualizer and geometry are not redesigned; the new datasource plugs in behind `ImageDataSource`.
  [Candidate section 5](../media-api-work/api-boundary-11-candidate-plan.md#5-workflow-preservation).
- **Useful limits:** 1,000 buffer, 65,000 indexed threshold, 5,000 range walk, 200 AI results.
  Do not lower them to fit an endpoint.
- **One semantic sort.** Keep D3's Option B sort-clause transport with server validation of the
  supported clause shapes. No second server sort builder. Never call or modify Kahuna's `createSort`.
- **Authoritative tuples:** sort values paired with images, retained through eviction, history and
  ranges. Public tuples never contain `_shard_doc`; read the
  [D-6 review](../../zz%20Archive/media-api-work/phase-3-d3-searchafter-post-pr-review.md) before touching this.
- **Accepted approximations stay approximate:** deep landing, special-date histograms. Exact
  coverage, rank and null boundaries stay exact.
- **Authorization:** caller tier, the deleted-search uploader restriction and syndication
  visibility are applied by Grid on every read. No client-supplied ES DSL, index or target.
- **Grid callers unchanged:** no behavior change to `GET /images`, `createSort`, `prepareSearch`,
  getters, `ImageResponse.create` or existing routes. New code is additive. **U9-A is the explicit
  exception:** it may add an opt-in `aiQuery` branch and opt-in no-vector response projection to
  `GET /images`/`ImageResponse.create`; requests without `aiQuery` must retain exact legacy
  behavior and shape.
- **Completed client repairs keep their contracts:** KUP-001/002/003/004/009/024/025 and the rest,
  as recorded in the [backlog](../../bug-backlog.md). The restore path keeps the accepted
  conditional-rank cost.

## 3. Engineering Choices Baked In

**The shared helper.** One place, written once, that every Kupua-facing read calls:

1. Decode the JSON body into `SearchParams` with the caller's tier (today `SearchParamsBody.fromJson`).
2. Apply the deleted-search uploader restriction (today inline in `searchAfterImages`) and validate.
3. Build the query: `makeQuery` + `buildFilterOpt` (tier filter included) + the conditional
   syndication runtime mapping.
4. Validate Option B sort clauses and tuple arity for ordered operations.
5. **Choose the target:** no snapshot id → live, migration-aware `prepareSearch`; snapshot id →
   `search(Nil).pit(...)`, exactly as D3 does today. Apply the query timeout either way.
6. For image-returning reads, the lean projection and strip-before-validate hit resolution.

D3 is refactored onto the helper first, with its existing tests unchanged. Consistency between
endpoints comes from this helper, not from separate alignment work.

**PIT-ready without PIT:**
- (a) the helper's target choice above;
- (b) **every read goes through `_search`, never `_count`**; `_count` cannot bind to a PIT, so
  rank is a size-0 `_search` with exact total hits;
- (c) public tuples stay PIT-independent, and request bodies may carry an optional `pitId`
  that the helper honors.

Kupua keeps its existing PIT plumbing; in API mode `openPit` resolves `null`.

**Code placement.** New handlers go in a new controller named by function, not "Kupua"
(for example `ImageQueryController`), wired in `MediaApiComponents`. D3 may move there too, so
long as existing handlers keep their behavior. Routes go before `GET /images/:id`. Pattern:
`auth.async(parse.json)`, logMarker first, typed `*Params`/`*Results` with `OWrites`. Follow
[the instructions](../media-api-work/media-api-91-instructions-for-agents.md) and
[conventions](../media-api-work/media-api-90-conventions.md).

**Kupua datasource.** A new `ApiDataSource` implementing `ImageDataSource`, selected by a mode
flag. Existing direct-ES and current hybrid (`VITE_USE_MEDIA_API=true`) modes must keep working.
- **During the build:** API mode may use a *development fallback* ES datasource for methods not
  yet migrated. After U6d the tested list is exactly `searchByAi`; retain that sole exception
  through U6z. No non-AI operation may use ES, including after refusal or recovery (KUP-010).
- **At U6z:** verify actual startup, selection/collection ownership and CQL first registration,
  not only adapters injected into an already-imported store. ES construction needed by existing
  AI is allowed; do not refactor or disable AI merely to remove that construction.
- **At eventual full API-only completion:** remove the final AI ES dependency and prove no ES
  construction or traffic across all owners. This is not U6z's present acceptance criterion.
  **Done by U9-B (27 September):** the fallback is removed and API mode constructs no
  `ElasticsearchDataSource`; cold-start and composed tests assert no `/es` or `/bedrock` traffic.
- **Store:** the store is not rewritten; method signatures stay.

**Composed tests.** Capture real Kupua mapper request bodies (golden JSON) in Kupua unit tests
and replay the same bodies in Scala ES integration tests. A hand-written request that bypasses
the mapper does not prove the real path. The usage investigation used this pattern.

## 4. Build Units

One unit per session unless noted. Scala and Kupua work stay in separate commits. Status is
maintained here by the executing agent at completion (section 8).

| ID | Unit | Side | Depends on | Status |
|---|---|---|---|---|
| U1 | Shared helper (D3 refactored onto it) + `POST /images/window` | Scala | — | done |
| U2 | `POST /images/rank` | Scala | U1 | done |
| U3a | `POST /images/sort-profile`: scalar-anchor, date-stats, date-buckets | Scala | U1 | done |
| U3b | sort-profile: keyword-page | Scala | U3a | done |
| U4 | `POST /images/keys` (source-free, for maps and ranges) | Scala | U1 | done |
| U5 | `ApiDataSource` for all ordered reads; PIT-less; mode flag | Kupua | U1-U4 | done |
| M1 | Laptop measurement and iteration gate | Both | U5 | accepted by operator (confirmed 26 September) |
| U6a | Standalone detail via existing `GET /images/:id` | Kupua | U5 | done |
| U6b | `POST /images/count` (count + tickers) | Scala + Kupua | U1 | done |
| U6c | `POST /images/aggregations` + typeahead + collection counts | Scala + Kupua | U1 | done |
| U6d | `POST /images/mget` + selection injection (hydration and ranges) | Scala + Kupua | U1, U4 | done |
| U6z | Non-AI media-api coverage and recovery verification; existing AI retained | Kupua | U6a-d | done |
| U9-A | Additive media-api text-AI contract, capability and opt-in projection | Scala | U6c, operator authorization | done locally (`804ca1191`); team review before merge |
| U9-B | Kupua media-api AI client and two-mode pool metadata parity | Kupua | U9-A | done locally (`887814ccc`); cold review accepted with fixes |
| U9-C | Shared ordinary-search MLT contract and clients | Both | separate team approval | deferred; do not build |
| U10-A | Characterize server-derived data/config ownership and duplicate computation | Docs/evidence | operator sequencing exception | done; post-U9 evidence rechecked at `2aad7ddba`; no new execution |
| U10-B | Skip unused cost/validity/syndication fallback derivation | Kupua | U9-B, U10-A | done locally; cold review accepted with fixes |
| U8 | Deploy to TEST; `start.sh` switch for TEST media-api (cookie routing as in e2e-perf) | Both | U9-B, selected U10-B | done; temporary TEST build `15470` |
| M2a | TEST API measurement, retaining current local image delivery | Both | U8 | done; deployed + matched-home local campaigns |
| U7 | Media from canonical entity links (no `/s3`, `/imgproxy`) | Kupua | M2a | done locally behind `--canonical-media` (23 Oct); renewal deferred, reload recovers |
| M2b | Canonical media delivery checks and targeted measurement | Both | U7 | not started |
| P1 | Import #4957; API mapper and bounded direct-ES query alignment | Both | merge | implemented locally; residual grammar scope in KUP-011 |
| L1 | PIT open/close (only if M1/M2a/M2b justify) | Both | M1 | deferred |
| S | Split into reviewable PRs (section 7) | Both | M2b | later |

**Sequencing amendment (operator, 29 September):** U10-A/B, U9-A/B, U8 and M2a are complete. The
remaining active sequence is U7 -> M2b.
U9-C remains deferred and outside the active sequence. Only characterization proposal B1 is
selected for U10-B; the rest is not a deployment prerequisite or blanket implementation approval. Measure
the deployed API after convergence and before changing
image delivery, so those effects can be assessed separately. M1 uses the modified branch's
media-api on the laptop against TEST ES
through the tunnel; U8/M2a use that branch deployed to TEST. Neither requires merging to main.
U7 follows M2a by choice, not because deploying the API technically requires canonical media
delivery. Local U9-A then U9-B implementation proceeds as two separate units before U8/M2a and
U7/M2b. Team review remains a gate before merging/PROD U9-A; the operator separately authorized
the completed temporary TEST measurement deployment. U6z preserves today's working
AI, including its ES path, until the replacement is validated. Do not fold filter text into AI
ranking, change established server
pool semantics or hide the controls merely to satisfy a gate. Kupua has no AI URL compatibility
obligation; U9-B may validate and canonicalize its AI parameters.
[AI workplan](../../ai-search-catching-up-workplan.md) now recommends an additive `aiQuery`
contract whose absence preserves Kahuna, plus a separately approved shared MLT path. It is the
owning implementation contract for U9-A/B and does not authorize U9-C. KUP-030's evidenced overlay
retention is an acceptance case for U9-B and must not be selected as a separate repair.

**Pitstop order (operator, 26 September):** amend this plan, then investigate/fix
[KUP-033](../../bug-backlog.md#kup-033) (backward null-zone crossing), separately
[KUP-034](../../bug-backlog.md#kup-034) if confirmed (near-top backward-page sizing), then
[KUP-036](../../bug-backlog.md#kup-036) (incomplete D3/window execution), before U6z's final
verification. These are separate fixes, not permission to sweep section 11. Each session
confirms its implementation scope and any required Scala write permission before editing.

**Completed pitstop (26 September):** [KUP-033](../../bug-backlog.md#kup-033) DONE; backward null-boundary crossing repaired in both modes, cold review accepted.

**Completed pitstop (26 September):** [KUP-034](../../bug-backlog.md#kup-034) DONE; near-top predecessor bounds repaired with parallel focus loading preserved; gates and direct-TEST checks passed, cold review resolved; natural-workflow incidence unproved.

**Completed pitstop (26 September):** [KUP-036](../../bug-backlog.md#kup-036) DONE; D3/window reject explicit incomplete execution with 503. Synthetic failure tests, full gates and ordinary API-mode browsing passed; cold review's documentation-only finding resolved. No live failure incident claimed.

### Unit notes (what "done" means)

**U1: helper + window.**
- **Request:** the D3 body fields, plus `offset` and `length`.
- **Response:** canonical image entities, a tuple per hit, `total` when counted, and a raw hit
  count so that dropped undecodable hits are visible.
- **Refusals:** `offset + length` above the result window (10,000) → 422.
- **Tests:**
  - D3's existing Scala tests pass unchanged.
  - `window(k, n)` returns exactly positions `[k, k+n)` of a D3 cursor walk (ids and tuples),
    on a fixture with ties, nulls, reverse ordering and one special sort.
  - Deleted-intent and tier controls give identical results through D3 and window.
  - A default query and a GRID-001 witness give the same membership through both (consistency,
    not correctness).
- **Algorithm source:** current D3.
- **As built (operator decisions, 24 September 2026):**
  - **Placement:** D3 and window both live in a new `ImageQueryController`; every later Kupua read
    goes there too. `MediaApi.scala` is byte-identical to `main` (D3's lift of the GET search's
    `hitToImageEntity` is undone; the new controller keeps its own copy, per instructions item 9).
    D3's test assertions are unchanged; its controller tests moved to `ImageQueryControllerTest`.
  - **Shallow rule:** refuse `offset >= 10,000` (422). The refusal is on the start position, not
    `offset + length`: Kupua's shallow seek centres a 200-image page, so starts up to 9,999 must
    work (up to 10,199 end). `length <= 200` stays enforced by `SearchParams.validate`.
  - **Body:** `sortValues`, `reverse: true` and `seekToEnd: true` are refused with 400 (defaults
    accepted); optional `pitId` is honoured through the helper and returns D3's 410 expiry contract.
  - **Response:** `data`, `offset`, `total` (omitted when `countAll` is false), `sortValues`
    (one public tuple per decoded hit, no `_shard_doc`), `rawHitCount`, `pitId` (when present).
  - **Helper (ES side):** `admittedSearch` (query + filters + runtime mapping + live/PIT target +
    timeout), `admitSortClause`, `requireTupleMatches`, `requireSuccessfulRead`, `publicTuple`,
    `withLeanImageSource`/`resolveLeanHit`. Controller side: `admitSearchParams`.
  - **Sort admission** (D3 and window): non-empty, no duplicates, no unresolved aliases, and no
    explicit `_shard_doc` (its PIT-specific value would otherwise survive in public tuples).
  - **GRID-001 test:** asserts D3/window agreement only. Current grouped negation also swallows
    the default replaced-usage hiding once user usage negatives are present; that is GRID-001 and
    changes with #4957, so it is deliberately not asserted.

**KUP-036: image-page execution completeness (26 September).**
- **Commit grouping (operator):** one Scala-only commit for both endpoints, followed by client
  tests and documentation together. Per-endpoint PR extraction remains unit S; no intermediate
  endpoint split or temporary-worktree validation is needed for this repair.
- Search-after and window reuse `requireCompleteExecution` immediately after request-success/PIT
  classification, before decoding hits. Timeout or any failed shard returns 503 with
  `search-after-incomplete` or `window-incomplete`; no successful page payload accompanies it.
- Complete response shapes, individual undecodable-hit omission and window `rawHitCount` stay
  unchanged. The existing 410 PIT-expiry contract remains distinct. No shared execution, target,
  timeout, sort, PIT policy or retry change; legacy GET and AI are untouched.
- Synthetic ES responses pass through the real readers/controllers: empty, short and full pages,
  timeout alone, shard failure alone, counted/uncounted complete controls and decode omission.
  Failing-first and independent flag/mapping break-and-revert checks discriminate the contract.
  Real-adapter/store tests retain buffers on 503 and allow only API-backed restore recovery.
- Full Scala and Kupua unit/build/local-E2E gates passed. Ordinary read-only TEST browsing through
  modified local media-api passed bounded initial/deep/shallow/detail/scroll checks; no live failure
  was induced or observed. Fresh read-only cold review found no S1/S2 issues; its sole changelog
  formatting finding is corrected. M1 acceptance, U6z and U7 remain separate.

**U2: rank.**
- **Algorithm:** port `countBefore` from [es-adapter.ts](../../../../src/dal/es-adapter.ts#L1282)
  (live TypeScript is the algorithm source), including null handling, selected-maximum special
  dates and nested usage dates. Implement as a size-0 `_search`.
- **Tests:** rank of the tuple at window position `k` equals `k`, across every supported sort.
- **Decisions (operator, 24 September 2026):**
  - **Incomplete execution:** if the rank search times out or any shard fails, respond with an
    error (503), never a partial count. Kupua's existing countBefore-failure paths handle it
    (sort-around-focus degrades, seek shows its error state, restore falls back to approximate
    seek). A returned "incomplete" flag was rejected: the client could only treat it as a failure
    or use the wrong number.
  - **Shared `sortValues` parser:** D3's inline element check is extracted into one shared body
    parser used by D3 and rank (and later keys), in its own behavior-preservation commit.
  - **Contract (agreed at intake):** body = D3 fields + `sort` + required `sortValues` + optional
    `pitId`; response `{rank, pitId?}`. Nulls allowed in any tuple slot; tuple length must equal
    the sort length. Refused: `reverse`/`seekToEnd` true (400); `missing` other than `_last`,
    `mode` other than `max`, `_shard_doc`, length mismatch, more than 10 sort clauses (422; tie
    predicates grow quadratically). `offset`/`length` pass the same shared validation as D3 and
    window (offset >= 0, length <= 200) but do not affect the count; `countAll` is ignored. The
    count is always exact (`track_total_hits`). Nested path comes from the
    clause, not a client table. Golden-body replay waits for U5 (no Kupua caller yet).

**U3a/U3b: profiles.**
- **Scope:** fixed operation enum only, no generic aggregation DSL. Port from es-adapter.ts
  `estimateSortValue`, `getDateDistribution`, `getKeywordDistribution` and `findKeywordSortValue`.
- **Walk loops:** the page loops and their time/page caps stay in Kupua. The server executes one
  bounded page per call.
- **Exactness:** keep the exact-coverage versus approximate-bucket distinction
  ([inventory 01](../media-api-work/media-api-01-capability-inventory.md), `getDateDistribution` section).
- **Watch:** keyword walks at PROD cardinality (inventory 01, Gap 5); measure in M1.
- **U3a decisions (operator, 25 September 2026):**
  - **Field admission:** `field`, `missingField` and `scope` fields must come from the admitted
    `sort`; `missingField` must be its first (primary) field. Nested path, direction and
    multi-valued (`mode: max`) semantics are read from that clause, never sent separately.
  - **Incomplete execution:** timeout or any failed shard → 503 for every profile operation,
    as for rank. Kupua's existing null paths (no labels, approximate seek fallback) handle it.
  - **Interval:** Kupua keeps choosing the `date-buckets` interval from `date-stats` (fixed enum
    month/day/hour/30m/10m/5m); no server-side stats-then-buckets fusion. ES `search.max_buckets`
    bounds a mistaken fine interval.
- **U3a as built:** `POST /images/sort-profile` in `ImageQueryController`, through `admitSearchParams`
  and `admittedSearch`; size-0 `_search`, `track_total_hits: false`; optional `pitId` (410 on expiry).
  - **Body:** D3 fields + `sort` + `operation` + `field`; `scalar-anchor` adds `percentile` (0-100)
    and optional `scope: [{field, value}]` (term filters); `date-stats` and `date-buckets` add
    optional `missingField`; `date-buckets` adds `interval`.
  - **Responses:** `{value}` (null when no value); `{valueCount, min, max, coveredCount?}` (epoch ms,
    null when no values; `coveredCount` only for max-mode clauses, from an exists filter);
    `{buckets: [{key, count, startPosition}], positionKind, evidenceCount}`, `positionKind`
    `exact-rank` or, for max-mode clauses, `approximate-evidence`; `pitId` when present.
  - **Ports:** tdigest compression 200; nested wrapper and `reverse_nested` parent counts from the
    clause's nested path; zero-count buckets dropped; `min_doc_count: 1`, key order from the clause.
  - **Refusals:** 400 for missing/unknown operation, missing field, bad interval/percentile/scope/
    missingField types, and `sortValues`, `reverse: true` or `seekToEnd: true`; 422 for a field or
    scope field outside the sort, `missingField` other than the primary, percentile outside 0-100,
    `usages.dateAdded`/`collections.actionData.date` profiled without `mode: max` (review fix),
    and the rank sort admission (missing `_last`, mode `max`, at most 10 clauses); 503
    `sort-profile-incomplete` on timeout or failed shard.
- **U3b decisions (operator, 25 September 2026):**
  - **Continuation:** the response's `after` is the last page's composite key as a plain JSON
    scalar; Kupua sends it back for the next page. No sealed server token (inventory 01's D5/D6
    token assumed a server-owned walk; the plan keeps loops in Kupua). Drift between pages without
    a PIT matches today's direct-ES walk; optional `pitId` still pins pages.
  - **Page size:** optional `size`, default and maximum 10,000 (today's value). The dev-only
    `VITE_KEYWORD_SEEK_BUCKET_SIZE` above 10,000 is refused in API mode.
  - **Covered count:** opt-in `includeCoveredCount: true` (the distribution's first page only), so
    the seek walk does not pay for it.
  - **Field admission:** `field` must be the primary sort field; nested and `mode: max` clauses are
    refused (422), since composite counts would be per value, not per image. All eight Kupua
    keyword/numeric sorts are single-valued and not nested. **Review fix (operator, option B):** the
    reviewer found that clause flags cannot prove a field is single-valued or flat (omitting
    `mode`/`nested` on `metadata.keywords` or `usages.platform` passed). A server list of the
    fields one consumer walks was tried and rejected as consumer coupling. Instead: a field inside
    a nested path of Grid's own mapping (`Mappings.imageMapping`) is refused, and counts are
    defined as images per value, so an image holding several values counts once per value.
    Counts equal positions only for single-valued fields, which the caller chooses. This matches
    D3/window/rank, which also trust clause flags (readiness finding N1).
- **U3b as built:** `operation: "keyword-page"` on the same `POST /images/sort-profile` (no new route).
  - **Body:** `field` (the primary sort field), optional `after` (string or number), `size`
    (integer, default 10,000) and `includeCoveredCount` (boolean, default false).
  - **Execution:** one size-0 `_search`, `track_total_hits: false`, a composite aggregation with one
    `terms` source on `field`, ordered by the clause's direction, `after` when given; no
    `missing_bucket`, so images without the value are skipped exactly as today. With
    `includeCoveredCount`, an `exists` filter aggregation on the field. Optional `pitId` as U3a.
  - **Response:** `{buckets: [{key, count}], after, coveredCount?, pitId?}`. A count is the number
    of admitted images holding that value (an image with several values counts in each). Keys and
    `after` are JSON
    scalars as stored (strings for keyword fields, numbers for width/height); `after` is
    Elasticsearch's `after_key` value, `null` when it reports none. No `startPosition`: Kupua
    accumulates it. Kupua's walk conditions (empty page, no `after`, short page) are unchanged.
  - **Refusals:** 400 for a non-scalar `after`, a non-integer `size` and a non-boolean
    `includeCoveredCount`; 422 for `size` outside 1-10,000, a field other than the primary, a
    field inside a nested path of Grid's mapping, and a nested or `mode: max` clause; 503 on
    timeout or failed shard.
  - **Cross-check:** walking pages of size 2 reproduces the runs of primary values in the order the
    window returns them (credit and width, both directions); tier and deleted scope match D3.

**U4: keys.**
- **Response:** ordered `{id, sortValues}` pages without `_source`, for both the valued and
  null-zone phases, plus a continuation.
- **Page size:** use the current map chunk size (10,000). Key pages have their own bounds; they
  do not inherit the 200-image cap.
- **Consumers:** the Kupua map and range collectors keep their loops.
- **Algorithm source:** `fetchPositionIndex` and `getIdRange` (es-adapter.ts:1986, :2258).
- **Decisions (operator, 25 September 2026):**
  - **Phase from the tuple (option A):** no `phase` field. As in D3, a tuple whose primary value
    is null continues in the null zone; a page that runs past the last valued image carries on
    into the null zone. The range walk keeps its loop; the map's two passes become one walk
    returning the same ids and tuples.
  - **Shared null-zone code:** D3's null-zone cursor handling moves into one shared helper used
    by D3 and keys, in its own behavior-preservation commit.
  - **Incomplete execution:** timeout or any failed shard → 503, as for rank and profiles. The
    map already treats it as failure; the range walk shows its error state instead of a short
    selection.
  - **Contract (agreed at intake):** body = D3 fields + `sort` + optional `sortValues` (exclusive
    start) + `size` (1-10,000, default 10,000) + optional `pitId`; response
    `{keys: [{id, sortValues}], after, pitId?}`, `id` the document `_id`, `after` the tuple to
    continue from or `null` once a page is shorter than `size`. Refused: `reverse`/`seekToEnd`
    true and a non-integer `size` (400); `size` out of range, non-zero `offset`, tuple length or
    non-primary null, and rank's nulls-last sort admission (422). No total is counted.
  - **Inherited limit:** a tuple with a null outside the primary slot (a configured alias
    expanding to several clauses) cannot be continued from, exactly as in D3.
  - **Shared sort admission (operator, 25 September, after review):** the review's sort gaps are
    branch-only code, not existing Grid behavior, so they are fixed once in the shared admission
    for every ordered read (D3, window, rank, profiles, keys), in their own commit: the sort must
    end with `id`; each clause's `nested` path must match Grid's mapping; `usages.dateAdded` and
    `collections.actionData.date` need `mode: max` (rank's predicates assume it; U3a parked item).
- **U4 as built:** `POST /images/keys` in `ImageQueryController`, through `admitSearchParams` and
  `admittedSearch`; one `_search` with `_source: false`, `track_total_hits: false`, `size` from the
  body, `search_after` from the start tuple; optional `pitId` (410 on expiry).
  - **Shared cursor rule:** D3's null-zone handling is now `cursorRead` (branch-only helper, D3
    behavior unchanged): a null-primary tuple reads without the primary clause, filtered to images
    lacking it (nested `exists` for nested clauses), and published tuples get the null re-inserted.
  - **Sort admission:** rank's nulls-last rule (`missing` only `_last`, `mode` only `max`, at most
    10 clauses) on top of the shared admission; the walk relies on nulls sorting last.
  - **Shared admission as built** (`admitSortClause`, every ordered read): non-empty, no duplicate,
    no unresolved alias, no `_shard_doc` (as before); then each clause's `nested` path must equal
    its field's innermost nested path in Grid's mapping (`Mappings.imageMapping`), or be absent for
    a flat field; `usages.dateAdded` and `collections.actionData.date` need `mode: max`; and the
    last clause must be `id`. Clause-shape errors from `jsonToSort` still come first. The
    profile-only special-date check and keyword-page mapping check became unreachable and were
    removed (their refusals now come from admission; one keyword-page test's expected message
    changed from "nested or max-mode" to "nested path none").
  - **Response:** `{keys: [{id, sortValues}], after, pitId?}`; `id` is `_id`; tuples truncated to
    the sort length (no `_shard_doc`); `after` is the last tuple of a full page, `null` otherwise.
  - **Refusals:** 400 `reverse`/`seekToEnd` true, non-integer `size`; 422 `size` outside 1-10,000,
    `offset` ≠ 0, tuple length mismatch or non-primary null, the sort admissions above; 503
    `keys-incomplete` on timeout or failed shard. `length` passes the shared validation (≤ 200) but
    does not size key pages; `countAll` is ignored.
  - **Cross-check:** for 16 supported sorts (all but the multi-clause expansion), walks of page size
    2, 9 and 100 equal the window's ids and tuples, and a page started from the tuple at every
    position k returns positions k+1 onward (null-zone starts and crossings included); under a PIT
    too. Tier and deleted scope match D3. Omitting `missing` or `mode` keeps walks equal to the
    window (null tails included); omitting or misstating `nested` is refused with 422, on a first
    page and on a null-zone start.

**U5: Kupua ordered reads.**
- **Routing:** D3/window/rank/profiles/keys via `ApiDataSource`; `openPit` → `null`; position
  maps built live from keys (still optional).
- **Tests:** golden bodies shared with the Scala tests; the existing store tests pass against
  `ApiDataSource`; direct-mode unit/build/E2E unchanged.
- **Operator check:** a browsing check in API mode.
- **Harness:** teach the e2e-perf runner's environment check to recognize the new API mode, as it
  recognizes `--use-media-api` today, so the smoke check in section 5 works from U5 on. Keep the
  runs labelled distinctly from hybrid runs.
- **Must handle (from U1, operator-required):** the degraded seek fallback
  ([search-store.ts:3510](../../../../src/stores/search-store.ts#L3510),
  [:3521](../../../../src/stores/search-store.ts#L3521)) asks from/size for offsets up to
  `MAX_RESULT_WINDOW - PAGE_SIZE` (~99,800) when the keyword walk's first page fails or no
  estimator exists. Window refuses offsets >= 10,000, so in API mode this would show the error
  state instead of today's approximate landing. Decide the API-mode behaviour (for example land
  via the deep path, or clamp) in U5; do not raise the server limit to fit it.
- **Browser check (from U1):** in API mode, jump to positions around 9,800-10,200 and confirm the
  landing looks right and requests go to `/images/window` below 10,000 and deep paths above.

**Pre-U5 review recommendations (25 September): these must be critically assessed, not taken as gospel.**
They are hypotheses and preferred approaches, not approved implementation requirements or new
gates. Check current source, consumers and discriminating tests; reject or revise a recommendation
if its premise or trade-off does not hold. Seek operator approval before changing endpoint outcomes,
DAL contracts or accepted fallback behaviour. Existing obligations above and section 5 remain in force.

1. **Incomplete image pages.** Rank, keys and profiles reject explicit ES timeouts/failed shards;
  D3 and window currently do not. Window exposes `rawHitCount` but drops undecodable hits, while
  keys/rank still include those documents ([existing regression](../../../../../media-api/test/lib/elasticsearch/ElasticSearchTest.scala#L1012)).
  Assess whether publishing the surviving images as consecutive positions would misstate
  coordinates or exhaustion. If confirmed, prefer explicit failure/no publication for incomplete
  or decode/tuple-mismatched image pages on these new-read paths, not empty success, placeholders
  or unbounded refill. This would change the current omission contract and needs an explicit
  decision; do not alter legacy GET or shared Grid execution behaviour.
2. **Degraded deep seek.** The required fallback decision above remains open. Prefer an explicitly
  degraded shallow landing, with its actual coordinates, when no usable deep estimate remains.
  Critically assess the reduced emergency reach compared with today's roughly 100k fallback and
  obtain operator acceptance. Any clamp must be reflected where the store assigns `actualOffset`;
  silently clamping inside `ApiDataSource` would label the returned images with the wrong position.
  Do not raise the server limit or add an expensive cursor walk to hide the failure.
3. **Composed client tests.** Exercise the actual mapper and `ApiDataSource` with the consuming
  store, using controlled transport responses alongside the existing Scala golden-body replay.
  Prioritize both page directions, null tails, map failure, restore, cancellation and refusal.
  Prove migrated methods never rescue themselves through ES; keep explicitly unmigrated methods
  on the tested development-fallback list. Distinguish authorization refusals and core-read
  failures from optional profile absence. This is not a request for a duplicate browser suite;
  section 5's existing API preflights remain, and the additional E2E run is parked in section 11.
4. **Truthful small contracts and counting intent.** Assess narrow DAL adjustments instead of a
  store rewrite. For example, [openPit's current contract](../../../../src/dal/types.ts#L314) promises
  `Promise<string>`, but API mode is intended to return `null`: prefer an explicitly nullable
  result over a cast, fake ID or deliberate exception, subject to approval of that exception to
  section 3's signature-preservation rule. Also assess the smaller performance opportunity in
  [the current API mapper](../../../../src/dal/grid-api-search-adapter.ts#L119):
  `countAll: !searchAfterValues` requests exact totals for cursor-less non-startup reads too,
  including End. Prefer explicit counting intent in the new adapter after checking which callers
  consume totals. Preserve the required exact initial total and existing total ownership; do not
  assume every other count is redundant or promise an unmeasured saving.

**U5 decisions (operator, 25 September 2026):**
- **openPit:** the DAL contract becomes `Promise<string | null>`; API mode resolves `null` (no fake
  ID, no rejection, no warning). Approved exception to section 3's signature rule.
- **Counting intent:** API-mode reads send `countAll` explicitly, true only when the caller sets
  `trackTotalHits` (as direct ES counts). The hybrid mapper is unchanged.
- **Incomplete pages (review item 1):** not in U5. Timeouts/failed shards on D3/window are parked
  (section 11) for a decision after M1; undecodable images are not turned into failures.
- **Tests:** `ApiDataSource` contract tests with controlled responses; a composed store suite
  (real `ApiDataSource` and mapper over a fetch stand-in answering from `MockDataSource`) for
  both directions, End/null tail, deep seek, sort-around-focus, restore, map build/failure,
  range walks, cancellation and refusal versus absent profiles; golden bodies as media-api test
  fixtures replayed in Scala. Not a rerun of the whole store suite through the stand-in. The
  existing unit, build and direct-ES E2E gates still run unchanged.
- **Write guard:** the local Vite Grid API guard admits POST `/images/window`, `/rank`,
  `/sort-profile` and `/keys` as read-only, alongside `/search-after`.
- **Degraded deep seek (review item 2):** when no deep estimate exists, land at the data source's
  declared shallow limit minus one page (API mode: 10,000 - 200 = 9,800), and the store records that
  actual position. Direct ES keeps its `MAX_RESULT_WINDOW` reach. The 10,000 server limit is one
  branch-only constant (U1) and can be raised later up to the cluster's `max_result_window`.
- **Mode flag:** no new switch. `--use-media-api` (`VITE_USE_MEDIA_API=true`) stays the hybrid
  mode and now routes every ordered read through media-api via `ApiDataSource`, with the tested
  development fallback for unmigrated reads; the one-route `StranglerAdapter` path is replaced.
  Migrated reads no longer fall back to ES when media-api is unreachable. `--use-TEST` and local
  mode are unchanged. The perf runner's existing `--use-media-api` check needs no new mode; runs
  are told apart by label and git revision. A future switch for TEST-deployed media-api is U8.

**U5 as built:** `kupua/src/dal/api-data-source.ts` (`ApiDataSource`), built by `createDataSource()`
when `VITE_USE_MEDIA_API=true` over a development-fallback `ElasticsearchDataSource`; the one-route
`StranglerAdapter` and its tests are deleted.
- **Routing:** cursor-less, forward, non-End reads with `offset > 0` → `POST /images/window`
  (`offset`, `length`); every other page → `POST /images/search-after` without `offset`;
  `countBefore` → `/rank`; `estimateSortValue` → `sort-profile` `scalar-anchor`;
  `findKeywordSortValue`/`getKeywordDistribution` → `keyword-page` pages (the direct-ES walk loops,
  caps and completion rules unchanged; coverage only on the first distribution page);
  `getDateDistribution` → `date-stats` then `date-buckets` with the client-chosen interval (shared
  `chooseDateHistogramInterval`); `fetchPositionIndex` → one `/keys` walk (size
  `min(10,000, MAX_RESULT_WINDOW)`) following `after`; `getIdRange` → `/keys` pages of 1,000 from
  the start tuple, stopping at the first key strictly after the end tuple (shared
  `sortValuesStrictlyAfter`), cap 5,000 with one lookahead.
- **Bodies:** `buildReadBody` (the former D3 mapper's query/filter fields plus `sort`) is shared by
  every read; only page reads send `length`; `countAll` is `trackTotalHits === true`, also for the
  hybrid D3 path it replaced.
- **Failures:** pages, rank and range walks throw (refusals, 503 incomplete, unreachable), so the
  store's existing error/degradation paths run; profiles and maps return `null`, as direct ES does,
  without a console warning for media-api refusals, incomplete reads or unreachability (quiet
  absence; unexpected errors still warn). No migrated read calls the fallback. A 410 PIT expiry is
  retried once without the PIT on search-after and window reads (unreachable in practice:
  `openPit` returns `null`); a supplied PIT is forwarded with the window's offset.
- **DAL:** `openPit(): Promise<string | null>`; optional `offsetReadLimit` (API mode 10,000). The
  store's two no-estimate deep-seek fallbacks land at `min(fetchStart, limit - 200)`.
- **Fallback list** (tested exactly): `count`, `countWithTickers`, `getById`, `getByIds`,
  `getAggregation`, `getAggregations`, `searchByAi`. Selection and collections still construct
  their own ES data sources (U6d). The Vite Grid API guard admits the four new POST read paths.
- **Tests:** contract tests (`api-data-source.test.ts`); a composed store suite
  (`search-store-api-mode.test.ts`) through a fetch stand-in answering from `MockDataSource`, with a
  fallback that fails if a migrated read reaches it; 15 golden body files in
  `media-api/test/resources/ordered-read-bodies/`, written/compared by `ordered-read-bodies.test.ts`
  and replayed through `ImageQueryController` on the Elasticsearch fixture by `ElasticSearchTest`:
  every recording answers 200, and each must agree with a search-after walk of its own recorded
  scope (pages, window positions, ranks, keys, keyword and date profiles), substituting only
  tuples, ids or scope values the recording cannot know (review fix).
- **Not built:** API-mode E2E (parked, operator-deferred); keyword walk for alias sorts (parked).

**M1: laptop measurement.** Run the existing perceived suites (PP1-PP9, JA/JB) and the jank
suite in API mode.
- **Comparisons:**
  - the 12 September media-api baseline ([perceived-log](../../../../e2e-perf/results/perceived-log.md#L1151));
  - a direct-ES run **through the same HTTPS origin** (`KUPUA_PERF_BASE_URL`,
    [handbook](../../../../e2e-perf/README.md#L166)), which removes the origin confound in the old pair.
- **Questions to answer:** (1) what do sort-around-focus, seek and search cost once rank and
  profiles are server-side (PP3/PP4/PP7/PP8); (2) is PIT-less drift visible in practice;
  (3) are keyword walks acceptable.
- **Output:** iterate endpoint shapes if needed. Record results and interpretation in the
  normal perf history; label runs `local-media-api api-mode`.
- **Measured 25 September:** four-run API and direct-ES baselines used the same HTTPS origin,
  browser/viewport/DPR and corpus pin. Resident P14 traversal remained client-owned, issued zero
  hydration reads and was broadly equivalent at normal/fast cadence. API-backed perceived actions
  were consistently about 0.2-0.6 seconds slower locally (seek, sort-around-focus, search and
  restore), while client-only actions remained close; this is material but still includes the
  local JVM and SSH-tunnel topology, so it is not production/deployed-TEST capacity evidence.
  No visible PIT-less drift appeared in the pinned core; default seek totals differed by only a
  handful of live documents. Bare `sport` membership differed persistently (API 292,034 versus
  direct 285,238), confirming P23/P28's known Grid/Kupua free-text-policy difference and making
  PP8 a policy-plus-performance comparison rather than equal workload. P13c still used the direct
  ES singleton fallback in both modes, as expected before U6a. Carry the local latency delta and
  query-policy context explicitly to M2a; no endpoint redesign is selected by M1 alone.
- **Operator acceptance confirmed 26 September:** M1 was satisfactory and is complete. The
  operator has also run and committed newer baselines in both modes; use the current
  [jank history](../../../../e2e-perf/results/audit-log.md) and
  [perceived history](../../../../e2e-perf/results/perceived-log.md), with their revisions and
  topology qualifications, rather than treating the 25 September summary as the latest evidence.
  No repeat baseline is required to reopen this accepted gate. This does not claim query-policy
  equivalence or deployed-TEST measurement; M2a remains separate.

**U6a-U6d.**
- Detail reuses `GET /images/:id` through the S1 normalizer, bound to the requested ID
  (KUP-004 contract).
- **U6a recommendation to assess, not a new gate:** aim to preserve zero singleton
  requests during resident detail/fullscreen traversal, using buffered images and existing
  page extension. Prefer normalizing each singleton response once through S1 and publishing
  its image/enrichment only while the originating requested ID and request lifetime remain
  current. Consider a focused request-count regression alongside the existing identity tests.
  Check the actual consumers and revise the approach if needed; this does not prohibit U7's
  separate bounded expired-media renewal or weaken the existing KUP-004 contract.
- **U6a decisions (operator, 25 September 2026):**
  - **Overlay ownership (option A):** the singleton's server enrichment (cost, validity,
    persisted, actions, rights, syndication, usages) stays with ImageDetail's requested-ID-bound
    standalone state and is passed to the metadata panel; it is not written to the shared
    enrichment store, whose fresh-search `setEnrichment` would otherwise wipe it on pasted links.
  - **DAL change (approved exception to section 3's signature rule):** `getById(id, signal?)`
    resolves `{ image, enrichment? } | undefined`, mirroring `SearchAfterResult.enrichment`;
    direct ES and the mock return no enrichment. The signal cancels an obsolete request.
  - **No `include=fileMetadata`:** standalone images carry the same fields as page images.
- **U6a as built:** `ApiDataSource.getById` → `apiGetImage` (`grid-api-search-adapter.ts`):
  `GET /api/images/{encodeURIComponent(id)}`, sharing the ordered reads' fetch/failure/JSON
  helpers (extracted from `postImageRead`, behavior unchanged). The entity goes through the S1
  normalizer (`mapApiImageToImage`) and `extractEnrichment` (envelope `actions` included).
  - **Outcomes:** 404 (missing or hidden from the caller) and an entity whose `id` differs from
    the requested one → `undefined` ("Image not found", quiet); other non-2xx → `refused`,
    network failure → `unavailable` (both reject; ImageDetail shows "Image not found", no
    warning); an aborted signal rejects with `AbortError`. No ES fallback.
  - **ImageDetail:** the standalone state is `{imageId, image, enrichment, failed}`; each request
    has its own `AbortController`, aborted on identity change or when the image becomes resident.
    `ImageMetadata` receives `overlay` only while the standalone image is displayed;
    `useEnrichedImage(image, ownOverlay?)` prefers it to the shared store. Resident images and
    traversal are unchanged and issue no singleton request (new regression test).
  - **Fallback list:** `count`, `countWithTickers`, `getByIds`, `getAggregation`, `getAggregations`,
    `searchByAi`. The perf harness's P13c already switches to expecting media-api from this list.
  - **Review fix (P13c):** cancelling on identity change aborts the first read of a development
    Strict Mode replay, so the P13c probe now accepts exactly one aborted (`net::ERR_ABORTED`) first
    read of two, followed by a successful one; target, route and count checks are unchanged.
  - **Left for later:** `getByIds` still returns `Image[]` without enrichment; U6d chooses its
    shape (the `{image, enrichment?}` pattern here is precedent, not a decision). The overlay
    reaches only the detail metadata panel; any later detail consumer of server actions (for
    example editing) must take it from the same standalone state.
- **Legacy-reader retirement (operator, 8 October 2026):** remove only the unused `gridApi`
  allocation, `GridApiDataSource.getImageDetail` implementation/suite and identity-only
  `mergeReconciledFields`. This narrowly supersedes finding 21 / Phase 3's keep decision in
  the [archived audit](../../zz%20Archive/dead-code-and-over-abstraction-audit-findings.md);
  its historical record stays unchanged. Private discovery, `initGridApi`, AI capability
  detection, shared Argo helpers, API types and auth/session/server/write-guard vocabulary
  remain. U6a's live path and requested-ID-owned enrichment/actions are unchanged; P25's
  singleton GET reuse denotes the server endpoint, not the retired class. Current reads
  retain top-level actions but flatten nested metadata resource links/actions. Future editing
  must retain required nested capabilities, respect permission-aware availability and use
  the same standalone owner; no new transport, write client, fan-out or failure policy is
  introduced. U7 delivery/renewal, downloads and editing remain separately authorized work.
- Count keeps baseline-plus-latest polling (KUP-006).
- **U6b decisions (operator, 25 September 2026):**
  - **Tickers are Grid's:** the count endpoint returns the tickers Grid's configuration defines
    (the same ones `GET /images` reports), not client-supplied ticker queries. API-mode badges are
    therefore whatever Grid enables, as in Kahuna. Accepted difference: Grid's ticker clauses carry
    the default hidden-image conditions, so tickers read 0 while browsing `is:deleted`.
  - **Incomplete execution:** timeout or any failed shard → 503, as for rank, keys and profiles.
    Kupua then shows no tickers or keeps its previous new-images count, never a low number.
  - **Contract (agreed at intake):** body = the shared query fields (no `sort` sent) + optional
    `pitId`; response `{total, tickerCounts, pitId?}`, each ticker `{value, searchClause,
    backgroundColour, subCounts?}` as Grid's existing ticker writer produces. Refused:
    `sortValues`, `reverse: true`, `seekToEnd: true` (400); shared validation (422); PIT expiry
    (410). `sort`, `offset`, `length`, `countAll` do not affect the count.
- **U6b as built:** `POST /images/count` in `ImageQueryController`, through `admitSearchParams` and
  `admittedSearch`; one size-0 `_search`, `track_total_hits: true`, with Grid's existing ticker
  aggregations (`extraCountAggregations`, read with `extraCountsFrom`, both unchanged); optional
  `pitId` (410 on expiry).
  - **Response:** `{total, tickerCounts, pitId?}`; `tickerCounts` is `{}` when Grid configures no
    tickers; a ticker with no matching images reports `value: 0` without `subCounts`; sub-counts
    include `other` (possibly 0), as on `GET /images`.
  - **Refusals:** 400 `sortValues`, `reverse: true`, `seekToEnd: true`; 422 shared validation;
    503 `count-incomplete` on timeout or failed shard.
  - **Cross-checks:** total equals D3's total for the same body (also for a `since` interval, which
    excludes an image uploaded exactly then); each ticker equals D3's total with the ticker's clause
    as the query; total and tickers equal `GET /images` for the same scope; tier and deleted scope
    match D3; identical under a PIT.
  - **Kupua:** `ApiDataSource.countWithTickers` posts `buildReadBody` without `sort` and keeps each
    ticker's `value`/`subCounts`; `count` returns its total. Failures reject (callers already treat
    them as no tickers/no update). The Vite guard admits the path. **Review fix:** the guard's
    read-via-POST allowlist (now `src/dal/grid-api/read-via-post.ts`) matched by prefix, so every
    listed path also admitted write routes whose image ID equalled it (for example
    `/images/count/partner/true/syndicateImage`); it now matches exact paths, query string allowed,
    with a unit test. Fallback list: `getByIds`,
    `getAggregation`, `getAggregations`, `searchByAi`. Recorded bodies `count-tickers` and
    `count-poll-since` are replayed in Scala against a walk of the same scope.
- **U6c decisions (operator, 26 September 2026):**
  - **Performance risk noted:** the facet panel stops auto-refreshing once one aggregation fetch takes
    longer than `AGG_CIRCUIT_BREAKER_MS` (2,000 ms); media-api's extra hop (M1: +0.2-0.6 s locally)
    makes that likelier on large scopes. The limit may need raising after M2a; not changed in U6c.
  - **Usage counts from Grid's rollups (Q1):** no server nested/`reverse_nested` support. Kupua's
    platform/status counts request plain terms on the root copies `usagesPlatform`/`usagesStatus`
    (copy_to from the nested usages, already used by Grid's filters), which count each image once
    per value, as direct ES's nested+`reverse_nested` does.
  - **Unknown `is:` names count 0 (Q2),** compiled with Grid's own `is:` rules (as a query would match nothing).
  - **Uncountable fields refused (Q3):** 422 for a field inside a nested path of Grid's mapping (a
    root terms aggregation would silently count nothing) and for a field Elasticsearch cannot
    aggregate (for example a text field). Kupua already treats both as absent suggestions/facets.
  - **Incomplete execution (Q4):** timeout or any failed shard → 503, as for rank, keys, profiles, count.
  - **`getAggregation` removed (Q5):** dead in both modes (only reachable when typeahead has no
    search params, which no construction does). Removed from the DAL, adapters, mock and typeahead.
  - **Collections (Q6):** the collection store takes the app's data source, so API mode counts via
    media-api; scope unchanged (default free filter, deleted/replaced hidden: accepted compromise).
  - **No `total` or `took` (Q7):** `AggregationResult.total` becomes optional (direct ES still sets
    it); API mode shows no aggregation ES time in the dev search-bar readout.
  - **Limits (Q8):** at most 50 fields, `size` 1-10,000 (default 10), at most 20 `is:` names, no
    duplicates. Kupua's largest request is collections (6,000 buckets); the facet batch is ~17 fields.
- **U6c as built:** `POST /images/aggregations` in `ImageQueryController`, through `admitSearchParams`
  and `admittedSearch`; one size-0 `_search`, `track_total_hits: false`, one `terms` aggregation per
  field (verbatim path, the field's `size`) and one `filter` aggregation per `is:` name, compiled by
  Grid's own `is:` rules (`queryBuilder.makeQuery` of a single `is:` condition); positional
  aggregation names; optional `pitId` (410 on expiry).
  - **Body:** the shared query fields (no `sort` sent; one is ignored) + optional
    `fields: [{field, size?, match?}]` + optional `isFilters: [string]` + optional `pitId`.
    The [suggestion enhancement](../../zz%20Archive/better-suggestions-aggregation-endpoint-enhancement.md) extends this same U6c route:
    one field may match literal text by prefix or contains before limiting (1–128 UTF-16 units, at most 50 buckets).
    A successful matched read adds `matchedField`; requests without matching retain the original contract.
  - **Response:** `{fields: {<field>: {buckets: [{key, count}]}}, isFilterCounts: {<name>: count}, pitId?}`,
    fields in request order, keys as strings (Grid's existing `BucketResult`), counts the admitted
    images holding each value; names keyed exactly as sent.
  - **Refusals:** 400 `sortValues`/`reverse: true`/`seekToEnd: true`, `fields` not an array of
    `{field: string, size?: integer}`, `isFilters` not an array of strings; 422 shared validation,
    more than 50 fields or 20 names, `size` outside 1-10,000, an empty or duplicate field, a
    duplicate name, a field inside a nested path of Grid's mapping, and a field Elasticsearch cannot
    aggregate (its `illegal_argument_exception` root cause, for example a text field); 503
    `aggregations-incomplete` on timeout or failed shard.
  - **Found:** `ids: ""` makes Elasticsearch refuse every body read ("Ids can't be empty", 500), D3
    included: it fails closed, never widens. Kupua never sends it (known-empty AI membership sends no
    request). Parked.
  - **Cross-checks:** each value count equals D3's total with that value as a CQL clause; each
    `is:` count equals D3's total with the clause added; the usage rollups equal a nested
    `reverse_nested` parent count (and differ from usage-record counts); tier and deleted scope match
    D3; identical under a PIT; recorded bodies `aggregations-facets` and `aggregations-collections`
    replayed, the facets one against a walk of its own recorded scope.
  - **Kupua:** `ApiDataSource.getAggregations` posts `buildReadBody` without `sort`; `usageFilters`
    become `usagesPlatform`/`usagesStatus` terms (size 20, merged with any same field at the larger
    size) read back per value (absent value → 0); `is:` requests send each distinct `isFilter` once and
    map counts back to the caller's names; requested fields missing from the response are empty; no
    `took`/`total`. Failures reject (the store keeps its previous counts; typeahead and dynamic facets
    already isolate failures; collections show the tree without counts). `getAggregation` is removed
    from the DAL, the ES adapter, the mock, `ApiDataSource` and typeahead (which now always scopes to
    its params, `{}` if none). The collection store takes `loadCollections(dataSource)`, given the
    search store's data source by `main.tsx`, and no longer constructs `ElasticsearchDataSource`.
    The Vite guard admits the path. Fallback list: `getByIds`, `searchByAi`.
- Aggregations need:
  - verbatim field paths (no `metadata.` prefix);
  - named `is:` filters;
  - nested usage counts with `reverse_nested`;
  - an explicitly empty allowed-ID set distinguished from no restriction.
  See inventory 01 section 7, notes 11-13.
- mget: bounded ID list; per-found-image visibility before enrichment; hidden and missing IDs
  indistinguishable. Evaluate 200 images per request with two in flight; measure a large selection.
  Inject the datasource into selection and collections (today they construct ES directly:
  [selection-store.ts:358](../../../../src/stores/selection-store.ts#L358),
  [collection-store.ts:116](../../../../src/stores/collection-store.ts#L116)).
- **U6d decisions (operator, 26 September 2026):**
  - **Scope:** collections were already injected in U6c; U6d injects the app's data source into the
    selection store, which moves both detail hydration (`getByIds`) and shift-click range walks
    (`getIdRange`) onto media-api in API mode.
  - **No server enrichment for selection (Q1):** `getByIds` keeps returning `Image[]`; selection's
    Cost Summary keeps deriving off-screen images as in direct mode (KUP-029/030 stay deferred).
    *Superseded 30 October:* mget enrichment is now attached to each returned image object
    (selection-owned, not the shared store); KUP-029/030 were resolved on 27 September.
  - **Unreadable image = not found (Q2),** as Grid's `GET /images/:id` does; the server logs it. A
    restored selection then drops it with the existing "no longer available" toast.
  - **Visibility (Q3):** the singleton rule (`isVisibleToAccessor`, as `GET /images/:id` and U6a
    detail), not the search tier filter; hidden and missing IDs indistinguishable.
  - **Batching (Q4):** 200 IDs per request, two in flight, as tunable constants; measure 1,000 and
    5,000 selections in API mode in the browser before deciding any change.
  - **Contract (agreed at intake):** body `{ids: [string]}`, 1-200 IDs (422 outside, 400 malformed);
    duplicates allowed, each image once, request order; ID-only (no query scope, no `pitId`); one
    `_search` through the shared target choice with the lean projection; 503 on timeout or failed
    shard, never a partial list. Any failed chunk fails the whole `getByIds`; abort rejects.
- **U6d as built:** `POST /images/mget` in `ImageQueryController` (no `admitSearchParams`: ID-only).
  *Superseded 27 December:* the `_search` below is now one realtime multi-get by ID (no query
  timeout; both indices during a running migration, preferring the migration copy; a per-document
  failure answers 503 `mget-incomplete`).
  One `_search` of `ids` through `readTarget` (the helper's target choice, extracted from
  `admittedSearch` in its own behaviour-preserving commit: live migration-aware `prepareSearch` with
  the query timeout), `size` = distinct ID count, `track_total_hits: false`, lean projection and
  `resolveLeanHit`.
  - **Body/response:** `{ids: [string]}` → `{data: [entity]}`, each entity built by the controller's
    `hitToImageEntity`, in request order, each found image once; `?include=` honoured as elsewhere.
  - **Visibility:** applied in the ES layer from `ImageMgetParams.tier` with `MediaApi.isVisibleToAccessor`'s
    rule. Note: `ApiAccessor.hasAccess` already refuses every POST from syndication and read-only
    machine keys (403), so for mget, as for every other POST route, only internal callers arrive;
    the rule is defence in depth, tested at the ES layer.
  - **Refusals:** 400 `ids` absent or not an array of strings; 422 no IDs or more than 200 distinct
    IDs; 503 `mget-incomplete` on timeout or failed shard. Search fields in the body are ignored.
  - **Tests:** found images once in request order with missing omitted; membership equals
    `GET /images/:id`'s for every requested ID, including deleted and replaced images a default search
    hides (D3 control); syndication tier sees exactly the images available for syndication; alias
    leaves survive the projection; every usage and collection date survives; request shape; refusals;
    completeness; recorded body `mget-selection` replayed, and relationally (request order, no scope).
  - **Kupua:** `ApiDataSource.getByIds` → `apiGetByIds` (`grid-api-search-adapter.ts`): chunks of
    `MGET_CHUNK_SIZE` (200), at most `MGET_CONCURRENCY` (4, raised from 2 after the browser check) in flight, images normalized through S1,
    no enrichment; any failed chunk aborts the rest and rejects; an aborted call rejects. The selection
    store's default `dataSource` is the search store's, so hydration, `ensureMetadata` and range walks
    use the app's data source (media-api in API mode) and it constructs no ES data source. The Vite
    guard admits the path. Fallback list: `searchByAi`. Composed tests: hydration through the real
    `ApiDataSource` drops only IDs a complete lookup omitted and keeps membership on 503.
  - **Alias cursors (cold review S1, fixed):** media-api images carry configured fileMetadata values
    only under `aliases`, so an mget-hydrated anchor with no retained tuple extracted a null primary
    under an alias sort (such as Edit Status), and a range walk from it would have selected the wrong
    images. `extractSortValues` now falls back to the configured alias value when the raw path is
    absent (string or number only, as for raw paths). Tests: API hydration, then an off-buffer walk
    with a populated alias and a genuinely missing one; alias fallback and tuple-preference unit
    cases.
  - **Perf harness:** P18's route attribution now also owns `/api/images/mget`, and its route
    expectation follows the app mode. Before, it was hard-coded to `direct-es`, so it would have
    failed in API mode. New P19 is a 1,000-item out-of-buffer range with Details open, which covers
    the range walk and chunked hydration.
  - **Browser check (TEST via local media-api, 26 September 2026, dev build, warm tab):** reload
    hydration, range walks and the removal toast use only `/api/images/mget` and `/api/images/keys`,
    with no ES `_mget`. A planted non-existent ID gives exactly one "1 item … no longer available"
    message. Fetches happen whether or not Details is open, as before U6d. Dev StrictMode runs the
    mount hydration twice, which does not happen in production. Timings for one `hydrate()` call:
    1,003 IDs about 2.0 s; 4,953 IDs about 7.7-8.1 s (25 chunks, median about 560 ms per chunk);
    direct-ES `getByIds` of the same 4,953 about 2.5 s. For 4,953 IDs at 200 per chunk, two in flight
    took 7.2 s, four took 3.8 s and six took 3.3 s. A 1,003-image shift-click range settled in about
    3.6 s (keys 1.2 s); a 4,953-image range settled in about 8.7 s (keys 1.7 s). Operator chose four
    in flight (26 September 2026).

**U6z: non-AI media-api coverage and recovery verification.**
- **Promise:** in media-api mode, every non-AI image-data operation uses media-api, including
  recovery after failure. Existing `searchByAi` is the sole deliberate direct-ES exception.
  Preserve its implementation, UI, availability checks, ranking/filter semantics and saved URLs.
  Keep direct/local modes working; do not require zero ES construction while AI depends on it.
- **Startup and ownership:** set API mode before importing/initializing the app in tests. Check
  the real factory, search store, default selection owner, collection loading and CQL's first
  registered resolver. Exercise cold suggestions (including aliases/dotted fields) and Home/Clear
  remounts. Injecting an adapter after store import is not sufficient proof; no runtime hot-swap
  framework is required. Resolve the API-initialization part of KUP-026 on that evidence.
- **Recovery:** use the real store, adapter and mapper over controlled transport responses;
  exercise ordinary search, seek, restore rank/target/neighbour failures and their follow-up reads.
  Assert zero non-AI ES calls on refusal, unavailability and incomplete-read failure, plus the
  resulting UI/store state. Test cancellation and stale completion where the touched paths need
  it. Legitimate recovery through another admitted API read stays allowed. Scope KUP-010 closure
  to this demonstrated boundary; do not claim absolute API-only completion or wider private triage.
- **Failure is not empty success:** preserve existing caller-specific outcomes. Failed core reads
  use their existing error/recovery path; failed hydration retains selection membership; failed
  ranges publish no partial selection; maps/profiles may be absent; polling keeps previous values;
  a collection tree may remain without counts. Preserve quiet optional satellite absence, not a
  new global error policy. Keep successful empty results distinct from request failure.
- **AI exception:** the fallback list remains exactly `searchByAi`. Test that existing AI still
  dispatches there and that switching between AI and ordinary searches does not leak ES into
  non-AI operations. Counts, facets, detail and selection still use their migrated methods even
  when their scope originates in an AI result set. No AI migration or capability redesign here.
- **Enrichment:** reassess KUP-030's original stale same-ID fallback trigger and relevant
  AI/ordinary transitions, then offer only evidence-supported closure. U5 removed ordinary page
  fallback, but retained AI still returns baseline images. U6d deliberately keeps `getByIds`
  without enrichment: do not require every image read to carry an overlay, add selection
  enrichment, or silently clear selected overlays. KUP-029 remains deferred; any newly confirmed
  display repair needs a separate operator decision, not an automatic U6z blocker.
- **Verification:** extend existing test homes; retain section 5's unit/build/direct-ES E2E gates
  and operator API preflights. Include startup-to-completion request attribution for the selected
  non-AI browser workflows; the perf report's scenario-scoped ES counters alone are not proof.
  Preserve P13/P14 singleton/traversal and P19 selection coverage. A new general API-mode E2E
  configuration remains separately deferred, not a gate added by this amendment.
- **Separate fixes before final verification:** KUP-033, confirmed KUP-034 and KUP-036 follow
  the pitstop order above. KUP-036 targets 503 on explicit timeout/failed shards only, not
  rejection of individual undecodable images. No changes to AI, U7, PIT policy, accepted
  approximations, useful limits or unrelated section-11 observations follow from U6z.

**U6z verification result (26 September 2026):** tests-only; no production repair needed.
Base revision `c6df78b51`; the operator reported a clean cold review and approved the commit.
The new changelog entry's indentation was corrected before committing.
No Scala/Grid change, section-7 inventory addition, runtime guard, endpoint, datasource switching,
AI behavior change or API-mode E2E configuration was introduced.
- **Startup/CQL:** `src/main.test.tsx` selects API mode before imports, executes real main-module
  initialization and checks factory/default selection ownership, collection loading and hydration.
  Its top-level root render is held back; the actual CQL element and first registered resolver are
  exercised across keyed wrapper remounts without resetting registration. Cold registered, alias
  and dotted-field reads assert suggestions/counts, not just absence of fallback calls. Fully
  mounted Home/Clear behavior is separately covered by the browser check below.
- **Recovery/callers:** the existing `search-store-api-mode.test.ts` and `useRangeSelection.test.ts`
  compose real stores, `ApiDataSource` and mapper over controlled responses. Refusal, unavailable
  transport and 503 incomplete reads cover ordinary search, forward/backward extension, shallow
  seek, deep-seek rank and restore rank/target/neighbour failures. Successful and failed follow-up
  windows preserve the existing recovery/error contracts; obsolete recovery cannot overwrite a
  newer search. Empty success is distinct from failure. Failed hydration retains selected IDs;
  later-page range failure publishes no partial membership, including after Clear; maps/profiles
  can be absent, polling retains previous values and collections retain their tree without counts.
  Existing KUP-033/034 ordering and KUP-036 incomplete-page assertions remain covered.
- **AI/enrichment:** the real existing ES AI method runs over stubbed Bedrock/ES responses during
  ordinary -> AI -> ordinary transitions. Only `searchByAi` delegates; AI-scoped counts/facets,
  standalone detail and selection hydration remain API reads. Bulk hydration adds no overlay.
  KUP-030's ordinary unavailable-to-ES trigger is gone, but a same-ID AI image with a `free`
  baseline still derives the earlier API `overquota` overlay; returning to ordinary API results
  replaces it. This synthetic display residual stays open for a separate decision, not a U8 gate.
- **Negative controls:** wrong aggregation routing failed all six startup/CQL/collection cases;
  fabricated successful responses in place of failures failed 51 caller/recovery cases; wrong AI
  dispatch and partial/stale range publication failed seven cases; wrong totals/order/target
  absence failed five completion cases. Each probe was removed and its focused run passed again.
  Production files used for probes were confirmed identical to HEAD.
- **Gates:** baseline 2,028 tests; final 2,086 tests across 77 files (58 net additional cases),
  TypeScript/Vite build and 299 normal direct-ES E2E tests passed. Agent commands were
  `npm --prefix kupua test`, `npm --prefix kupua run build`, `npm --prefix kupua run test:e2e`,
  from repo root, unsandboxed with `set -o pipefail` and `tee`. E2E ports 3000/3030 were confirmed
  free and completion was awaited without competing commands. Existing bundle-size warning remains.
- **Ordinary browser evidence:** operator-authorized read-only TEST, local modified media-api
  through the tunnel, shared HTTPS embedded-browser tab, development build and existing local
  image-delivery proxies. API mode and five served raw startup/routing source hashes matched the
  local revision. Passive bounded resource observers were installed before stores existed on two
  document loads. Startup/collection counts/default ownership; cold credit, alias and dotted-field
  suggestions across Clear -> Home -> Clear with current `is:` counts; real deep scrubber navigation;
  resident detail/two forward steps/visible return; bounded store-driven shallow setup followed by
  a real 403-image Shift-click range; reload hydration/summary; and a nonresident saved-link detail
  all completed. No browser ES request was observed and neither collector overflowed. Resident
  traversal added no image reads. Reload had six successful mget chunks, consistent with StrictMode
  replay; singleton had one status-0 attempt then 200. Probe state/identities were removed. Home
  removed the initial date cap, so this is not a fixed-corpus comparison or performance measurement.
- **Operator preflights:** operator reported both two-run API dry runs passed:
  `npm --prefix kupua run test:perf -- P13,P14,P17,P18,P19 --use-media-api --dry-run --runs 2 --label "U6z API preflight"`
  and `npm --prefix kupua run test:perf -- --use-media-api --long-perceived-only --dry-run --runs 2 --label "U6z API long preflight"`.
  These are operator-reported results, not agent-run campaigns; M1 was not repeated.
- **Closures/limits:** KUP-010 closes only current non-AI API recovery; KUP-026 closes fixed-mode
  startup/first-registration/remount ownership alongside its earlier callback repair. Neither
  required a production patch. No absolute zero-ES claim, hot-swap support, historical security
  triage closure, live failure induction/interception, universal policy parity, snapshot guarantee
  or live AI ranking certification follows. Server deployment/binary identity is not independently
  fingerprinted by the client source checks. U8 and U7 remain separate; U8 is not executed here.

**U9-A: additive media-api text AI.** The owning contract is the
[AI workplan](../../ai-search-catching-up-workplan.md), especially sections 3, 6, 7.1 and 8-10.
This unit may change the existing authenticated `GET /images` implementation only through the
explicit opt-in `aiQuery` branch and its vector-free projection, plus the additive root
`ai-search` capability. Requests without `aiQuery`, the ordinary `search` template, shared
`SearchParams`, Kahuna behavior, existing pool-total/ticker computation and MLT remain unchanged.
Write absent-param preservation tests before implementation and cover explicit empty/nonempty,
conflict, filters, rights-flag non-effect, weights, capability and projection behavior. Run the
Scala gate and
complete the break-and-revert review protocol. The eventual main PR needs team review and the
section-7 disclosure; local implementation is not merge/deploy approval.

**U9-A decisions (operator, 27 September 2026, intake):**
- **U9-A rights-filter decision (revised by operator, 27 September):** do not add an explicit-
  `aiQuery` escape hatch for `hasRightsAcquired`. Both legacy and explicit-AI requests continue
  ignoring the parameter through shared GET parsing; U9-B may serialize it generically but it has no
  effect in media-api AI mode. All new POST image-query endpoints already honor it. GRID-014 owns any
  future shared GET fix, which must cover ordinary GET, legacy AI and explicit-`aiQuery` AI together.
  Neither app exposes a normal control and no URL usage is measured, so this remains a deliberately
  accepted manual-URL correctness/parity issue, not an authorization or M2a gate. `syndicationStatus`
  is independent and sufficient. The eventual U9-A PR description must disclose this non-fix and the
  working POST contrast.
- **Zero production effect:** the Scala addition is minimal and changes nothing for Kahuna or any
  request without `aiQuery`; routes, `SearchParams`, `createSort`, `prepareSearch`, getters and the
  default `ImageResponse.create` output stay identical.
- **`similar:` in the explicit branch:** whenever `aiQuery` is present (empty or not) and `q` has a
  valid `similar:<id>`, return the existing 422 conflict before any embedding or search. MLT stays
  out of the explicit branch (U9-C).
- **Classifier placement:** `AiQueryParts.fromExplicitText(conditions, text)` sits beside the
  unchanged `AiQueryParts.from`; the raw `aiQuery` parameter is read only in `MediaApi.imageSearch`.
- **Capability:** root advertises `ai-search` only when `ai.search.enabled` is on and ES has dense
  vector mappings (otherwise AI requests return empty results). Its href is the existing search
  template plus `aiQuery`; the `search` link is unchanged.
- **Inherited, not fixed:** both AI branches skip `SearchParams.validate` and the `is:deleted`
  uploader restriction, as legacy AI does today (section 11).

**U9-A as built (27 September 2026, base `fdeb35508`, committed `804ca1191`):** three production files; the
reviewer-facing safety narrative is the AI workplan's [U9a PR notes](../../ai-search-catching-up-workplan.md#12-u9a-pr-notes).
- **`MediaApi.imageSearch`:** reads raw `aiQuery` once. Present, the AI branch classifies `q` with
  `AiQueryParts.fromExplicitText`; absent, it uses the unchanged `params.aiQueryParts`. Everything
  after classification (`length=0` short-circuit, `buildAiFilter`, text/image search, `hybridSearch`,
  pool count/tickers, 422 mapping) is shared and unchanged. Explicit-branch entities render without
  `embedding`. Without `useAISearch=true` (or with AI disabled) `aiQuery` is ignored entirely.
- **Classification:** trimmed nonempty `aiQuery` is the only ranking text; every `q` condition
  except `similar:` (bare words, phrases, chips, negations) is a hard filter; empty or blank text
  gives the existing filter-pool guidance without embedding; any valid `similar:<id>` gives the
  existing 422 `invalid-uri-parameters` conflict before embedding or search. The explicit branch
  parses an absent `q` as empty, so the parser's default deleted/replaced exclusions always apply
  (cold-review S1 fix; without it `useAISearch=true&aiQuery=...` with no `q` returned deleted and
  replaced images as ranked hits).
- **Projection:** `ImageResponse.create` and `imageResponseWrites` take `includeEmbedding: Boolean =
  true`; only the explicit branch passes `false`, which drops only the `embedding` key. Every other
  caller keeps the default and byte-identical output.
- **Capability:** root adds `ai-search` = `${rootUri}/images{?<existing search params>,aiQuery}`,
  appended after the existing links, only when `ai.search.enabled` and dense-vector mappings.
- **Unchanged:** routes, `SearchParams` (no `aiQuery` field), POST bodies, the `search` link,
  `createSort`, `prepareSearch`, getters, `vecWeight` parsing and its 0.85 default, the 200-result
  cap, `k`/candidate tuning, `hasRightsAcquired` ignored on every GET path (GRID-014).
- **Tests:** new `MediaApiAiSearchTest` (21 cases, own ES container, real `ImageResponse`, recording
  embedder, mocked ES where no ES work may happen, deleted and replaced fixtures ranked highly):
  legacy text/filters-only/empty/omitted-q/MLT/conflict/
  `length=0`/weights/pool/tickers/rights and projection; explicit hard filters/chips/empty/conflict/
  omitted-versus-empty-q exclusions/`length=0`/weights/pool/tickers/rights/projection and
  ignored-without-AI; POST rights control;
  capability in all four enabled/dense combinations. Plus 3 `AiQueryPartsTest` and 1
  `ImageResponseTest` cases. Failing-first: the 12 legacy/control cases passed and the 7
  explicit/capability cases failed at runtime before implementation. The review fix also failed
  first: omitted `q` returned deleted `e` and replaced `f` (2 failures), then passed.
- **Gates:** Scala baseline 742/742 (14 suites); final `TZ=UTC sbt "media-api/test"` 767/767 (15).
- **Break/revert** (each restored and `cmp`-verified identical, focused rerun 42/42): bare words not
  filtering (6 failures), absent param through the explicit classifier (5), conflict removed (2),
  explicit embeddings rendered (2), legacy embeddings dropped (2), capability without the dense
  check (1), GET honouring `hasRightsAcquired` (2), total from returned hits (2); for the review
  fix, reverting to unparsed absent `q` is the recorded failing-first run (2).
- **Cold review (27 September):** reject with one new S1 (absent `q`, fixed above) and two inherited
  S1s recorded in section 11 (deleted-search uploader restriction; syndication visibility on
  search results), not fixed here by operator decision. Focused rerun after the fix 44/44. Fresh
  re-review of the fix: accept, no material findings.

**U9-B: Kupua media-api AI client.** Depends on the locally working U9-A contract and follows
AI-workplan sections 4, 6, 7.2 and 8-10. Add the media-api adapter, canonical image/enrichment
publication, fixed-set/pool metadata contract, mode-aware capability and graceful absence; remove
the final fallback only after composed tests prove no browser Bedrock/direct-ES AI traffic in API
mode. Preserve direct/local ranking and Bedrock availability while aligning its one existing count
request to the same prefilter-pool total/ticker semantics. KUP-008 and KUP-030 are acceptance cases.
Root capability reads must await/coalesce discovery initialization; root failure is session-scoped
graceful absence, never Bedrock fallback. Accepted API AI publication replaces enrichment exactly
for nonempty, empty and absent current generations; aborted/superseded work cannot mutate it and
selection hydration remains outside that policy.
Run unit, build and E2E gates plus the named targeted completion-timing comparison; do not build
MLT, change direct ranking or add per-ticker denominators.

**U9-B decisions (operator, 27 September 2026, intake):**
- **Direct-mode pool count:** the direct adapter's `searchByAi` runs its one undecorated
  `countWithTickers` in parallel with the embedding/KNN and awaits it, so hits, pool total and
  tickers publish atomically in both modes. A failed count publishes no pool label or tickers.
  The store issues no follow-up AI count in either mode.
- **`vecWeight`:** validated only in the media-api request mapper (finite, 0-1, else omitted); the
  URL is not rewritten. Direct mode keeps its own parsing, so invalid URL values may rank slightly
  differently between modes (accepted; AI workplan section 3.4).
- **Relevance ordinal:** the API mapper assigns every hit an ordinal from server order; a result
  with a missing ordinal is a contract failure through the existing AI error path, not a 0 score.
- **Naming:** the Bedrock-only availability flag becomes a mode-aware `aiSearchAvailable`.
- **Fallback removal:** once tests prove no API-mode owner needs ES, the empty fallback list and
  `ApiDataSource`'s fallback argument are removed and `ElasticsearchDataSource` is constructed only
  in direct mode.
- **Enrichment:** the replace-on-publish AI rule applies in both modes (direct mode's map holds no
  API data). Facets remain scoped to returned IDs; only the total and tickers move to the pool.

**U9-B as built (27 September 2026, on `804ca1191`, committed `887814ccc`):**
- **Request:** `apiSearchByAi` sends one authenticated `GET /api/images` with `useAISearch=true`,
  `q` (the same effective query ordinary reads build, including default clauses), separate
  `aiQuery`, `length=200`, the admitted filters, and `vecWeight` only when it is a finite 0-1
  number (canonical form; otherwise media-api's default applies). No Bedrock call from the browser.
- **Result:** hits keep server order and get `__aiScore = n - i`; sort values are `[score, id]`.
  The response's enrichment, `total` (as `aiPoolTotal`) and tickers (value/sub-counts only) come
  back with the hits. Non-2xx, unreadable or unreachable responses return `null`; abort rethrows.
- **Store:** `null` becomes an empty, error-free, quiet result (no toast or warning). A hit without
  a finite `__aiScore` throws into the existing AI error path. Accepted publication replaces the
  enrichment map (nonempty, empty or absent), then publishes hits, `aiPoolTotal`, tickers and
  timestamp together. The follow-up AI `countWithTickers` is gone in both modes. `aiPoolTotal` is
  cleared on every non-AI search. Aborted or superseded work publishes nothing.
- **Direct mode:** `ElasticsearchDataSource.searchByAi` starts its one undecorated
  `countWithTickers` before the embedding (and hybrid BM25 probe), so it overlaps all of them; a
  failed count gives no pool label or tickers. The count takes no signal, so the adapter rethrows
  an abort after awaiting it, and the store also refuses to publish once its captured signal is
  aborted. Ranking, Bedrock use and health checks are unchanged. Cost: when Bedrock fails, that
  one count has already been sent.
- **Capability:** `ServiceDiscovery.init()` returns one shared `Promise<boolean>` (true when the
  root loaded; failure is session-scoped absence, no retry). `apiAiSearchAvailable()` awaits it
  and checks the `ai-search` link. `main.tsx` uses it in API mode and the Bedrock health check in
  direct mode, feeding the renamed `aiSearchAvailable` flag.
- **Fallback removed:** `DEVELOPMENT_FALLBACK_METHODS` and `ApiDataSource`'s fallback argument are
  gone; `createDataSource` builds `ElasticsearchDataSource` only in direct mode.
- **Status bar:** "Best {n} of {pool} matches" when a pool total is known; a ticker is hidden only
  when it equals the pool total (or the page total when no pool is known).
- **Tests:** new `service-discovery.test.ts`, `grid-api-instance.test.ts`, `StatusBar.test.tsx`;
  `api-data-source.test.ts` routing (every read, AI included, goes only to `/api/`) and AI mapping,
  `vecWeight`, empty, 403/422/500/503/unreachable/unreadable and abort; `search-store-api-mode`
  KUP-030 ordinary -> AI -> ordinary replacement, successful empty, four absence cases,
  cancelled/superseded, KUP-008 and direct/API parity, with any non-`/api` URL failing the test;
  `main.test.tsx` cold start builds no ES datasource and makes no `/bedrock` call; direct
  pool-count and store publication tests. Two browser-history E2E AI stubs lacked `__aiScore` and
  were silently taking the new error path (tests still passed); they now supply it.
- **Gates:** unit 2141/2141 (81 files; baseline 2100/78), build green, E2E 299/299, then the
  corrected browser-history spec 72/72 with no AI error warnings. After the cold-review fixes:
  unit 2145/2145, build green, E2E 299/299.
- **Break/revert** (each restored and `cmp`-verified): upsert instead of replace (6 failures),
  `null` unhandled (4), ordinal check removed (1), `aiPoolTotal` not cleared (1), direct count
  serialized (initially uncaught; the test now holds the KNN response pending, 1), discovery
  re-reading the root (2), failed root treated as loaded (4), wrong mode gate in `main.tsx` (1),
  uncanonical `vecWeight` (7), `q` replaced by the raw query (2), ticker compared with the page
  total (1).
- **Cold review (27 September):** accept with fixes. Two S2s fixed failing-first (4 new tests
  failed before the fix): an abort-only cancellation (no newer search) could still publish once
  the pending direct count resolved; and the direct count started only after the embedding and
  BM25 probe, overlapping just the final search. The two inherited S1s are now
  [GRID-015](../../bug-backlog.md#grid-015) and [GRID-016](../../bug-backlog.md#grid-016),
  deferred by operator decision.
- **Not run:** no API-mode browser drive against TEST (no live access this session) — superseded
  by the browser checks below.
- **Browser check, `--use-media-api` on TEST (27 September, read-only):** only `/api` requests
  from startup through AI entry, cold load with `aiQuery`, a filter plus AI text, `vecWeight`
  "0.50" sent as "0.5" and "abc" omitted, local Relevance/Uploaded re-sorts (no requests),
  detail traversal, return focus and a table switch. The enrichment overlay held exactly the 200
  AI hits after an ordinary page (KUP-030 on real data) and was replaced on return. Status bar
  "Best 200 of N matches", tickers present, no `embedding` on hits. A `similar:` conflict (422),
  an intercepted 503 and a failed root read were all quiet (no toast or warning); the failed root
  hid the widget with one read and no Bedrock call. Home cancelled a held AI request and nothing
  published late. Timing: AI request about 2 s; its pool count alone about 0.1 s, so the count
  does not delay publication in this mode. `is:deleted` without delete permission gave an AI pool
  of 6,784 against an ordinary count of 8, which is GRID-015 on real data.
- **Browser check, direct mode (`--use-TEST`, 27 September, read-only):** `ElasticsearchDataSource`
  with a PIT and one Bedrock health check. On AI entry the pool-count `_search` starts at the
  same moment as `/bedrock/embed`, then the KNN follows; publication about 0.5 s after typing,
  label "Best 200 of N matches", overlay emptied, AI pool and tickers equal to the ordinary
  count and tickers. An intercepted embed 503 kept the documented red toast; the pool count had
  already been sent (accepted cost).
- **Completion-timing comparison (27 September, three runs each, same query):** media-api AI
  about 1.8-2.2 s against its pool count alone about 0.06-0.13 s; direct AI about 0.22-0.29 s
  against its count about 0.08 s, broad and `credit:Reuters` alike. The pool count does not
  delay publication in either mode on TEST. The media-api AI request is roughly 8x slower than
  direct; that server-side cost is for M2a to measure, not a U9-B regression.
- **Cross-mode ticker note:** "agency picks" is 6,443 in direct mode and 6,110 through media-api
  (PA 4,339 against 4,095, AP 91 against 6; GNM-owned equal). Direct mode uses Kupua's compiled
  agency ingredients, media-api TEST's deployed configuration. This is the configuration
  difference U10-A already routes to M2a, not an AI defect.

**U10-A result and post-U9 recheck (27 September):** initial source-only assessment
at `b2acc260f`, rechecked against U9-A/B at `2aad7ddba`, lives in
[runtime configuration and data sources](../../runtime-configuration-and-data-sources.md). The 38-row matrix now records
implemented AI enrichment replacement, pool metadata and coalesced discovery. Existing U9
browser/timing evidence is distinguished from that source-only recheck. The operator has since
selected only its B1 proposal for U10-B below; other candidates remain separately selectable.

#### U10-B: Skip Unused Fallback Derivation

**Direction selected by the operator, 27 September; implemented 28 September (as built below).** Stop calculating values
that the merge will discard because an existing overlay already supplies them. This is the
characterization's **B1 only**, not all of its section 8 or every possible client/server duplicate.
Do it before U8; deployment is not needed to establish this local duplication. Confirm the
executor's concrete file/test plan at intake before tests or code edits.

- **Read first:** the [characterization](../../runtime-configuration-and-data-sources.md),
  sections 1, 7.1 and B1 in 8.2; matrix rows 01-10 and 34; test ledger T1/T2/T7 and U9 preservation
  evidence T10/T13. Section 5 explains the existing publication owners; consult only the relevant
  workflow when a test needs it. Other matrix rows are context, not additional assignments.
- **Owning code / expected edits:** [derive-enriched-image.ts](../../../../src/lib/derive-enriched-image.ts)
  and its [existing tests](../../../../src/lib/derive-enriched-image.test.ts), plus required owning
  documentation. Read the imported cost/validity/syndication helpers and the existing
  [hook](../../../../src/hooks/useEnrichedImage.test.ts),
  [extractor/merge](../../../../src/dal/grid-api-search-adapter.test.ts) and
  [AI publication](../../../../src/stores/search-store-api-mode.test.ts) tests as preservation context.
  Reuse those test homes; no new framework, new production module or production instrumentation.
- **Behavior contract:** make fallback evaluation lazy per field, using the existing nullish
  precedence, not an API-mode flag, whole-overlay test or truthiness. Keep function signatures,
  returned fields and their values unchanged for the same inputs and controlled clock/quota state.

  | Derived output | Required computation rule |
  | --- | --- |
  | `cost` | Use supplied overlay cost; evaluate its local fallback only when that field is nullish. |
  | `valid` / `invalidReasons` | Build at most one validity map when either field needs fallback. Derive only the missing output(s); preserve supplied `false` and `{}` independently. |
  | `syndicationStatus` | Calculate local status only when the overlay status is nullish. |
  | Other fields | Preserve current `noRights`, rights, usages, leases, persisted state and actions handling. Empty arrays/objects and false values are not missing data. |

- **Preserve fallback meaning:** feed the original image/config/quota inputs into any required
  calculation. Do not start deriving fallback validity from overlay cost or overlay rights.
  `buildValidityMap` has its own cost check; that remains legitimate when validity fallback is
  needed, even when displayed cost came from an overlay. Do not change direct-mode policy, date-
  based lease rules, quota loading, memoization/invalidation or the baseline-only `noRights` rule.
- **Failing-first discriminator:** observe real helper implementations with spies/counters and
  explicit output assertions. A complete cost/valid/reasons/status overlay must trigger zero
  local cost, validity-map, validity/reasons-reduction and syndication calls; this must fail at
  runtime against the eager implementation before the fix. Cover missing-field combinations,
  absent/empty overlay, supplied false valid and empty reasons, and partial fallback with quota
  and lease-date controls. Existing value assertions should not need weakening. A call-count
  reduction without output-equivalence evidence is insufficient, and vice versa.
- **Structural/performance budget:** zero added requests, waits, timers, subscriptions, cache
  scans or result-copying passes. Preserve existing publication and request-count tests, including
  U9 exact AI overlay replacement/absence/cancellation. Claim fewer calls/allocations if proved;
  do not claim a measured browsing speedup or a fix for the larger API request time in report R5.
  No new benchmark harness, broad perf campaign or repeat of U9 timing is required or authorized.
- **Selection boundary:** a selected image that already has an overlay may benefit through this
  shared helper, but do not add selection enrichment, retain new fields in its cache or change
  hydration/reconciliation. Off-screen images without overlays keep current fallback behavior.
  Reconsider reuse of already-returned selection fields during a separately commissioned
  [KUP-035](../../bug-backlog.md#kup-035) investigation, without assuming it fixes the measured
  full-reconcile stall. Different lifetimes and the repaired selection ownership rules remain.
- **Not selected:** report B2 ticker metadata, B3 warning-copy precedence, M1's wider comment/type
  cleanup, runtime config, links/actions, media delivery/U7, server endpoints, KUP-035 repair,
  rights-policy changes, overlay lifetime redesign or removal of direct-ES support. Correct only
  comments made misleading by this local edit. Other proposals may become later U10-C/D units
  after explicit scope/behavior decisions; do not create or start those units automatically.
- **Client-only executor override:** this note scopes the endpoint-oriented session prompt for
  U10-B. Keep read-only HEAD/dirty-file and touched-Kupua/main checks, intake confirmation, safety
  and Git approvals; no cross-project Grid-diff audit, Scala/helper implementation, endpoint-body
  replay or per-endpoint commit split is needed. Use section 9's U10-B row, not its general D3
  source route. After confirmation, run the Kupua unit baseline once, then the failing-first check.
- **Completion:** run full Kupua unit, build and E2E gates after the change, with the prescribed
  runner/port confirmation rules; no Scala gate because no Scala changes. Existing section 5
  operator-run API preflights remain separate; the normal E2E suite is not API-mode proof.
  Report preserved fallback/overlay outputs, demonstrated helper-call reduction, tests and limits.
  No live access, automatic commit or U10-C follows. If current code no longer duplicates this
  work, stop and report that; if the fix needs policy, ownership, transport or broader production
  changes, stop for a scope decision rather than expanding the task.
- **As built (28 September, base `fc4fb9469`):** intake confirmed the eager duplication was still
  present; the operator approved the plan unchanged. `deriveImage` now evaluates `overlay?.cost ??`
  local cost, builds one validity map only when `valid` or `invalidReasons` is nullish and fills
  only the missing output with `??=`, and calls `calculateSyndicationStatus(image, Date.now())`
  only when the overlay status is nullish. Signature, returned fields, `noRights`, rights, usages,
  leases, persisted, actions and fallback inputs are unchanged; no other production file changed.
  Proven reduction (real helpers under spies): a complete overlay makes 0 of the previous 2 cost,
  1 map, 1 valid, 1 reasons and 1 status calls; partial overlays derive only the missing field(s),
  and a needed map still performs its internal cost check. A 32-case matrix (every supplied-field
  subset over two fixtures, including supplied `false`, `{}`, overquota and lease-date inputs under
  a fixed clock) equals the pre-change eager merge. Limit: an image whose unused helper would
  throw (for example a non-string `metadata.source`) no longer throws under a complete overlay.
  No speedup is claimed or measured by this unit. Cold review: accept with fixes (S2: no
  explicit-`null` case); five null cases added (each field, and both validity fields), shown to
  fail against a temporary undefined-only mutation, then restored byte-identical.

**U8 result (29 September 2026).** The operator deployed the cumulative media-api delta as
temporary TEST build `15470`. `--use-deployed-media-api` is the only start mode that sets the
allowlisted absolute TEST API base; direct/local modes keep their existing transports. A local
cookie forwarded through Vite is not a TEST principal, so deployed mode calls TEST media-api
directly with `credentials: include` and the TEST-domain Panda cookie. TEST CORS admits the Kupua
origin. This intentionally bypasses Vite's Grid API method guard: Kupua implements reads only, but
the transport is not physically read-only and is temporary measurement wiring, not permanent
hosting/ingress. Cookies remain in external Playwright storage state. The TEST ES tunnel remains
startup-only bucket discovery; `/s3` and `/imgproxy` stay local through M2a. API mode also skips
the unused direct-Bedrock Vite startup probe.

**M2a result: TEST API measurement before U7 (29 September 2026).** The existing perceived and
jank suites ran with Kupua
on the laptop calling the modified media-api deployed to TEST, while image files still use the
existing local proxies. Assess API-backed search, seek, focus, restore and traversal in this
topology. Record client/server revisions, origin, corpus pin and cache conditions; differences
from M1 are not attributable solely to deployment if U6 also changed the client/server path.
Label runs `TEST-media-api api-mode local-media-delivery`. These measurements include server
response construction/signing, but do not establish correct use or renewal of canonical media URLs.

Configuration and data ownership are a separate M2a axis; use the
[runtime configuration and data-source map](../../runtime-configuration-and-data-sources.md). The local browser bundle
still supplies `gridConfig.ts` vocabulary and presentation policy: organisation/typeahead labels,
syndication UI assumptions, agency-pick presentation, ticker definitions and field aliases. The
deployed TEST media-api supplies query/filter/admission semantics, alias parsing/projection,
counts/ticker values/aggregations, enrichment, links/actions and AI capability/ranking. Root
discovery supplies HATEOAS links, not Kahuna `clientConfig`. Record any client/server mismatch as
an M2a finding; do not copy private TEST config into source. KUP-037's free-only collection-count
scope is a separately parked correctness issue because both modes currently agree.

Four-run deployed and matched-home local campaigns used client `afa49dfdf`, the same corpus pin,
browser/origin/viewport/DPR and local media delivery; fingerprints distinguished `deployed-test`
from `local`. Recorded data routes were media-api or client-only, never ES. Deployed PP1-5 were
8-18% faster, PP11 restore 17% faster, JB2/JB3 filters 17%/34% faster, P18 100-item selection 19%
faster and singleton lookup 29% faster. Fresh JA1/JB1 were 18%/12% slower, PP7 click seek 13%
slower (p95 6% better), and P19's 1,000-item range/selection 25%/19% slower. P8/P9 jank matched
once network location was controlled; P8 remains the known client-rendering target. Likely costs
are cold cross-origin TLS/CORS/preflight and repeated browser-to-TEST round trips; warmed heavy
filters benefit from server/ES co-location. A deployed explicit-AI check returned scored hits,
pool/tickers and result-owned enrichment with no embedding, browser ES/Bedrock traffic or toast;
Home restored ordinary state. No hard perceived ceiling was breached. No endpoint redesign, PIT
work or further general M2a campaign is selected. Cache state remains uncontrolled. Two-run dry
preflights remain appropriate; empirical raw results retained four runs for recorded baselines.
Redeploying main removes code behavior after old instances drain; logs/metrics/deployment records
and external CORS config persist.

**U7.** After M2a, thumbnails and full images come from entity links (signed URLs, imgops),
replacing `/s3` and `/imgproxy` in API mode. Check the details that local imgproxy handles today:
rotation, format, DPR, transparency. Renew by re-fetching the singleton when a signed URL has expired.
Laptop API modes opt in with `--canonical-media` (default delivery unchanged); hosted Kupua always
uses entity links. Current delivery and expiry are described in
[Deployed via Kahuna](../../00%20Architecture%20and%20philosophy/09-deployed-via-Kahuna.md).

**M2b: canonical media delivery checks.** After U7, the operator verifies returned URLs, bounded
expiry renewal, visual/transform correctness and affected image-loading/traversal performance
against the TEST deployment. Use the existing harness for the journeys U7 changes and label runs
`TEST-media-api api-mode canonical-media-delivery`. This is not automatically another complete
baseline campaign; broader measurement needs a specific unanswered question. Hosting Kupua for
other users remains separate work.

## 5. Gates for Every Unit

- **Failing test first**, confirmed failing for the right reason. List the existing assertions
  the change may affect before editing.
- **Scala:** `TZ=UTC sbt "media-api/test"` from the repository root (Docker-backed ES tests).
- **Kupua:** `npm --prefix kupua test`, `npm --prefix kupua run build`, and
  `npm --prefix kupua run test:e2e` after store/hook/component/DAL changes. Use the repository's
  runner rules (pipefail + tee, unsandboxed, dedicated synthetic E2E ports; leave the interactive app running).
- **Direct-ES mode stays green.** The normal E2E suite is direct-ES, so it does not prove API mode.
- **API-mode smoke check (from U5 on):** the operator runs the existing e2e-perf media-api
  preflights: `P14d,P17,P18,P19 --use-media-api --dry-run --runs 2` and
  `--use-media-api --long-perceived-only --dry-run --runs 2`, or the same commands with
  `--use-deployed-media-api` for deployed TEST, about two minutes, writing no history
  ([handbook](../../../../e2e-perf/README.md#L84)). Add `--perceived --dry-run` for broader journey
  coverage when a unit touches browsing. These use TEST data and the operator's cookies through
  the modified media-api on the laptop, or its TEST deployment after U8; identify the topology
  in the run label. Agents suggest them; the operator runs them. Together with the golden-body
  tests and operator browsing, this is API mode's regression net.
- **No live system access** without the operator's per-session permission; read-only always.
- **Cold review before commit:** the operator runs the [review prompt](api-build-02-review-prompt.md)
  in a fresh chat, using the executing agent's handoff facts. Required for Scala units;
  recommended for Kupua units that touch the store or the DAL.
- **Stop and ask** if: the unit needs a change to existing Grid behavior; authorization differs
  between endpoints; a preservation test would have to be weakened; results disagree
  unexplainedly; or a cost looks material.

## 6. Performance Rules

Existing measurements are the baseline, with their topology limits: local JVM, SSH tunnel,
uncontrolled cache. Do not rerun general baselines without a question M1/M2a/M2b names. Do not
extrapolate the historical ~137 ms envelope cost per 200 hits linearly. Keep startup parallel;
add no mandatory serial hop, per-image request or lowered limit. PP6c and P8 remain qualified
watchpoints.

## 7. Splitting Into PRs (unit S)

**Scala to main only; Kupua client code stays on the prototype branch.** Each PR should answer
one coherent review question and be human-sized, not mirror build-unit or commit boundaries.
Provisional order (split large items or combine closely related small ones when useful):

1. Shared helper + D3.
2. Window.
3. Rank.
4. Profiles.
5. Keys.
6. Count.
7. Aggregations.
8. mget.
9. U9-A AI, after team review of the locally validated contract. U9-C MLT is a separate future PR.

- Keep each capability's implementation, routes, types, tests and fixtures together. Put shared
  prerequisites in the earliest PR needing them; fold later repairs into their owning PRs.
  Each cumulative PR must build and pass tests on main plus declared predecessors, without Kupua.
- Keep Scala commits separate during development. Use the inventory below to track PR ownership,
  repair commits and dependencies; avoid unrelated shared-file churn. Do not rewrite history or
  maintain parallel extraction branches merely to prepare the split.
- Once shapes settle, rehearse extraction against current main in an approved isolated worktree.
  Use `git merge-tree` as directed by instructions item 27, then build/test each cumulative tree
  and reconcile the final Scala diff. Clean cherry-picks alone are not verification.
- PR descriptions explain why, behavior/limits, effects on existing callers, risks, prerequisites
  and reviewer-run tests. Kupua is the intended caller, but shared media-api resource and behavior
  risks still count. Git mutations/extraction need operator approval; agents never push.

### Existing Grid code this branch touches

**Every split PR description must cover every row it contains:** what changes, why Kupua needs
it, and the effect on existing callers (Kahuna, `GET /images`, other services), even when that
effect is "none". Before opening any PR, rerun `git diff main -- media-api` and reconcile it with
this table; a difference not listed here is a finding to resolve first. Executors update the
table whenever a unit touches an existing file. State after U6d (26 September 2026):

| Existing file | Change | Effect on existing callers | Needed by | PR |
|---|---|---|---|---|
| `MediaApiComponents.scala` | Constructs `ImageQueryController` and adds it to the router list. | None: a new controller only. | Every Kupua endpoint | 1 |
| `conf/routes` | `POST /images/search-after`, `/window`, `/rank`, `/sort-profile`, `/keys`, `/count`, `/aggregations`, `/mget`, placed before `GET /images/:id`. | New paths only; the existing `POST /images/:id/...` route has more segments, so nothing is shadowed. | D3, window, rank, profiles, keys, count, aggregations, mget | 1, 2, 3, 4, 5, 6, 7, 8 |
| `ElasticSearchModel.scala`: new types | Params, results, body parsers and errors for D3, window, rank, sort profiles (`SortProfile*`, `DateStats`/`DateBuckets`/`ScalarAnchor`/`KeywordPage` and their results), keys (`ImageKeys*`, `ImageKey`), count (`ImageCount*`, importing common-lib's `ExtraCount`), aggregations (`FieldAggregation`, `ImageAggregations*`, reusing the existing `BucketResult` unchanged) and mget (`ImageMget*`). | None: new types only. | Their endpoint | 1-8 |
| `ElasticSearchModel.scala`: `SearchParams` | New field `hasRightsAcquired: Option[Boolean] = None`. `SearchParams.apply(request)` passes `None`, so `GET /images` never sets it. | None at runtime. Code that constructs `SearchParams` positionally must add the argument (compile-time only). | Kupua's rights filter, read from request bodies | 1 |
| `QueryBuilder.buildFilterOpt` | Adds a `syndicationRights.rights.acquired` filter when `hasRightsAcquired` is set. | None for `GET /images` (the field is always `None` there). Applies to any caller that sets it; today only Kupua's reads. Kahuna's own ignored parameter is [GRID-014](../../bug-backlog.md#grid-014), deliberately not fixed here. | Kupua | 1 |
| `sorts.scala` | Adds `jsonToSort` (client sort clause to elastic4s, refusing malformed shapes with 422) and `reverseSorts`. `createSort` and the collection-sort definitions are unchanged. | None. | D3, window, rank, profiles and keys sort admission | 1 |
| `ElasticSearch.scala` | Import changes (`duration._` replaces `FiniteDuration`; aggregation imports, including composite aggregation for U3b, and U3b's read-only use of common-lib `Mappings.imageMapping` to find nested paths); new private methods appended after the existing ones. Existing methods are unchanged; the new code calls `prepareSearch`, `withSearchQueryTimeout`, `executeAndLog` and `queryBuilder` as they are. U3a generalized branch-only rank helpers (`admitNullsLastSortClause`, `requireCompleteExecution`) with identical rank messages. U4 moved D3's branch-only null-zone cursor handling into `cursorRead`, shared by D3 and keys, with D3's behavior and tests unchanged, and tightened the branch-only shared sort admission (`id` suffix, mapped nested path, special-date `mode: max`) for every ordered read. U6b's count calls the existing private ticker helpers `extraCountAggregations`/`extraCountsFrom` without changing them. U6c's aggregations import common-lib's `ElasticSearchError` (to classify an unaggregatable field) and `IsField`/`IsValue`, and call the existing `queryBuilder.makeQuery` with one `is:` condition. U6d extracted the branch-only target choice of `admittedSearch` into `readTarget` (behaviour unchanged) and adds mget, importing common-lib's `Syndication`/`Tier` for its visibility rule (a copy of `MediaApi`'s private `isVisibleToAccessor`, which is unchanged). | None. | Every Kupua endpoint | 1 onward |
| Test support: `MediaApiTest.scala`, `SortsTest.scala`, `ElasticSearchTest.scala`, `ImageQueryControllerTest.scala` | Controller test helpers and new tests only. U5 adds a replay of recorded client request bodies (new `test/resources/ordered-read-bodies/`) through `ImageQueryController` against the Elasticsearch fixture; U6b adds the count recordings and a ticker-enabled test configuration; U6c adds the aggregation recordings; U6d adds the mget tests and recording. `ElasticSearchTestBase.scala` and all existing assertions are identical to `main`. | None. | Their endpoint's PR (the recorded bodies split by endpoint) | per PR |

**KUP-036 additions to the rows above (26 September):**

| File | Repair delta | Effect on callers | PR |
| --- | --- | --- | --- |
| `ElasticSearch.scala` | Two calls to the unchanged completeness helper before page decoding. | Only the new D3/window reads reject explicit timeout/failed-shard execution; legacy methods and shared execution remain unchanged. | 1, 2 |
| `ElasticSearchModel.scala` | `SearchAfterIncomplete` and `ImageWindowIncomplete` exceptions. | New-read errors only; successful types are unchanged. | 1, 2 |
| `ImageQueryController.scala` (branch-added) | Endpoint-local Argo 503 mappings, `search-after-incomplete` / `window-incomplete`. | D3/window failure instead of incomplete success; no change to Kahuna or `GET /images`. | 1, 2 |
| `ElasticSearchTest.scala` | Synthetic response/controller matrix and complete-but-undecodable controls. | Tests only; existing assertions retained. | 1, 2 |

**U9-A additions (27 September):**

| File | Change | Effect on existing callers | PR |
| --- | --- | --- | --- |
| `MediaApi.scala` (first change on this branch; was identical to `main`) | `imageSearch` reads raw `aiQuery` and, when present, classifies `Parser.run` of `q` (absent read as empty, so default exclusions apply) with `AiQueryParts.fromExplicitText`; explicit-branch entities render without `embedding`; the two `hitToImageEntity` call sites use a case lambda (same behaviour) so it can take `includeEmbedding`; root appends a gated `ai-search` link. | None without `aiQuery`: same classification, queries, counts, status, body and embedding calls (tested). Root JSON gains one link when AI is enabled with dense vectors; Kahuna ignores unknown relations. | 9 |
| `ElasticSearchModel.scala` | `AiQueryParts.fromExplicitText` beside the unchanged `from`; no `SearchParams` change. | None. | 9 |
| `ImageResponse.scala` | `create` and `imageResponseWrites` gain trailing `includeEmbedding: Boolean = true`. | None: every existing caller uses the default and output is unchanged. | 9 |
| Tests: `MediaApiTest.scala`, `ElasticSearchTest.scala`, `AiQueryPartsTest.scala`, `ImageResponseTest.scala`, new `MediaApiAiSearchTest.scala` | `mediaApiFor` takes optional `embedder`/`configure`; the one `writer.create` Mockito stub adds `anyBoolean()` for the new parameter; new cases only. | Tests only; no existing assertion changed. | 9 |

The intake comparison with local `main` also contains unrelated pre-existing differences in
build/CI, dev scripts, upload E2E, Kahuna and script documentation, plus the operator's dirty
nginx template. They are outside this API inventory and KUP-036's edits; no reconciliation or
legacy-behavior change is claimed for them. No relevant `media-api`/`kupua` commits were missing
from the working branch at intake.

**Removed from the branch on 24 September** (U2 session, operator decision, `8a60f495d`): abandoned PR #4849's
amendments to Kahuna's `GET /images` path. These were the `dateAddedToCollection` ascending sort,
`unmappedType` and filter widening, `GET /images` reading `hasRightsAcquired` (now GRID-014), and
an orphaned `graphic-image-1` test fixture. #4849 will be closed and none of this is ported.

## 8. Recording Progress

This is the single completion checklist; the session prompt points here. Record each operator
decision in the unit note when it is made, not only at the end. Items 2-4 are done **before the
handoff** (the cold review checks them); the rest after committing. The executing agent:

1. Sets the unit's status row in section 4 and adds a one-line result under section 10: done,
   commit hashes, anything deferred.
2. Updates the unit note: operator decisions and "as built" contract (shape, refusals, limits).
3. Updates the section 7 table for every existing Grid file the unit touched, and confirms
   `git diff main -- ':!kupua'` has no unlisted difference.
4. Appends to section 11 anything noticed but out of scope, and marks resolved entries.
5. Adds newly found Kupua or Grid bugs to the [backlog](../../bug-backlog.md) (next free ID,
   At a Glance row and counts, AGENTS.md ID count).
6. Adds a changelog entry for code changes.
7. Updates AGENTS.md only if architecture, routing or a stated status changed.
8. Resets the worklog to its scaffold before staging.

Endpoint shape changes are recorded in the unit note above, not in a new document. No new
planning documents.

## 9. What Executors Read

| Read | When |
|---|---|
| This plan + the session prompt, AGENTS.md, worklog | Always |
| [Instructions](../media-api-work/media-api-91-instructions-for-agents.md), [conventions](../media-api-work/media-api-90-conventions.md) sections 14-16 | Any Scala unit |
| Candidate 11 [section 2](../media-api-work/api-boundary-11-candidate-plan.md#2-ownership-and-invariants), [section 3](../media-api-work/api-boundary-11-candidate-plan.md#3-concrete-api-capabilities) row for the unit's endpoint, [section 5](../media-api-work/api-boundary-11-candidate-plan.md#5-workflow-preservation) | U1-U6 endpoint units only; not U9-A/B |
| Current source: `media-api` D3 path, `kupua/src/dal/es-adapter.ts` (algorithm source), `strangler-adapter.ts`, `grid-api-search-adapter.ts`, the consuming store code | Every unit except U10-B, which uses its bounded row below |
| [U10-B unit note](#u10-b-skip-unused-fallback-derivation), [characterization](../../runtime-configuration-and-data-sources.md) sections 1/7.1/8.2 B1, rows 01-10/34 and T1/T2/T7/T10/T13; current derive/helper source and named neighboring tests | U10-B only; no new report-wide audit or other section-8 implementation |
| [AI convergence workplan](../../ai-search-catching-up-workplan.md), its file map, current named source/tests and only KUP-008/KUP-030 from the backlog | U9-A and U9-B; this replaces candidate 11 as their implementation source |
| Inventory 01 per-method sections and section 7 notes 11-13; workplan 02 section 4 (mget projection/visibility) | U3, U6c, U6d |
| [Sort options](../media-api-work/d3-search-after-03-sort-options.md), D-6 review | Only if touching sort or tuples |
| [Backlog](../../bug-backlog.md) entries named in the unit | Only those entries |
| [Perf handbook](../../../../e2e-perf/README.md), [D3 performance](../media-api-work/d3-search-after-04-performance.md) | M1, M2a, M2b |
| [Usage investigation](../../grid-usage-search-investigation.md), candidate [section 15](../media-api-work/api-boundary-11-candidate-plan.md#15-post-merge-prototype-query-alignment-workplan) | P1 only |

**Do not read** unless a unit explicitly points there: registers 06/07 (JSON), the protocol and
packet prompts (05/08), reports P01-P34, report 10, challenge 12, the April plans or the
archived migration assessments. They are research history, not build input. Their useful
conclusions are already folded into candidate 11 and this plan.

### Known conflicts with candidate 11 (this plan wins)

Candidate 11 predates the 23 September decisions. When reading it, treat these statements as
superseded, not as gates:

| Candidate 11 says | Now |
|---|---|
| Header, section 13 and section 15: implementation paused; the next unit is post-merge query alignment; await #4957 before D3 work | Build now. Alignment is parallel unit P1, run when #4957 merges. |
| Section 3 "ordered-path" and "mapped-field" activation dependencies; window row "shared browse consumer may not activate"; S2 row gated on #4957/GRID-001/GRID-008 | The shared helper makes all server reads agree. GRID-001/008 behavior in API mode is a known limitation until P1. It gates usage-query parity claims only. |
| Sections 1-2: "ordinary PIT/map" work; maps use their own PIT; PIT opening parallel with page one | API mode runs without PIT. Maps are built live from keys. PIT is L1, after measurement. |
| Section 3 PIT open/close row, "PIT admission" and lifecycle-interoperability paragraphs; keys row "map context required for a map attempt"; S4 row | Deferred to L1. Keys take an optional `pitId` only through the helper. |
| Section 4 "do not expose a partially implemented API-only mode" | U6z proves non-AI API coverage with the tested `searchByAi` exception retained. Do not call this absolute API-only completion; zero ES construction/traffic waits for the separately agreed AI migration. |
| Sections 5/6 AI migration and S10 full cutover | Existing AI behavior stays unchanged through U6z. Local U9-A/B work is authorized under the AI convergence workplan; team review still gates merge/deployment and U9-C remains deferred. |
| S10 bundles deployed delivery, bootstrap, hosting and API-only activation | U8/M2a deploy and measure the modified API on TEST with existing local image delivery; U7/M2b then integrate and check canonical media delivery. Hosting remains later. |
| Section 3 execution policy: withholding windows on decode mismatch "requires explicit agreement" | U1 returns a raw hit count so drops are visible. Withholding stays a later decision; ask if a consumer needs it. |

Everything else in candidate 11 — invariants, endpoint contracts, authorization, limits, workflow
preservation, the restore and selection consumer contracts — still applies. If a candidate 11
statement looks like a gate and is not in this table, ask the operator rather than obeying or
ignoring it.

## 10. Progress Log

(One line per completed unit: date, unit, commits, notes.)

- 29 Sep 2026, U8/M2a: cumulative media-api delta deployed temporarily to TEST as build `15470`;
  Kupua added explicit direct deployed-API mode and topology-aware perf routing. Four-run deployed
  and matched-home local campaigns completed with zero browser ES routes; ordinary/filter/restore
  paths mostly improved, fresh startup/seek and 1,000-item selection remain watchpoints. Deployed
  AI contract passed. Unit 2196/2196, perf harness 84/84, both builds and normal E2E 299/299 green.
  No permanent ingress decision, U7 media cutover, PIT work or endpoint redesign selected.

- 28 Sep 2026, U10-B: one Kupua commit (code, tests, docs). `deriveImage` derives cost, validity and syndication fallbacks only for nullish overlay fields; outputs unchanged, zero helper calls under a complete overlay. Unit 2187/2187, build, E2E 299/299. Cold review: accept with fixes (explicit-null cases added, proven against an undefined-only mutation). No merge needed (main's new commit touches no Kupua files). Operator API preflights and perf campaign outstanding; no speedup claimed. B2/B3 not selected.
- 27 Sep 2026, U9-B: `887814ccc` (Kupua media-api AI client). API mode sends AI through `GET /api/images` with `aiQuery`, constructs no ES datasource and makes no browser Bedrock call; pool total/tickers publish with the hits in both modes; KUP-030 closed by composed replacement tests. Unit 2145/2145, build, E2E 299/299. Cold review: accept with fixes (two S2 abort/overlap fixes, failing-first); inherited S1s now GRID-015/016, deferred. Browser checks in both modes on TEST and the completion-timing comparison done (pool count never delays publication). New KUP-038 (code reading only).
- 27 Sep 2026, U9-A: `804ca1191` (additive explicit `aiQuery` branch, `ai-search` capability, no-vector projection; media-api files only). No merge needed (0 behind `main`). Cold review: reject (S1, absent `q` skipped default exclusions); fixed failing-first and the re-review accepted. Scala 767/767. Two inherited S1s recorded in section 11, not fixed (operator). Team review still gates merge/deploy.

- 26 Sep 2026, U6z: non-AI coverage/recovery verified with tests only on base `c6df78b51`; full local gates, bounded API browsing and operator-reported API preflights passed. Scoped KUP-010/026 closure; KUP-030 same-ID AI display residual remains. Operator reported a clean cold review and approved commit; changelog indentation corrected. U8 not started.
- 26 Sep 2026, KUP-036: `ca38c5032` (Scala); client composition tests and closure docs accompany
  this record. D3/window now return 503 for explicit incomplete execution, with decode omission
  preserved. Full gates and ordinary read-only API-mode browsing passed; cold review resolved.
  No live failure reproduction or operator API preflights; final U6z remains separate.
- 24 Sep 2026, U1: `6fad30e37` (helper, D3 moved to `ImageQueryController`, `_shard_doc` refused),
  `d0c9da7bf` (`POST /images/window`). Branch merged `main` first (`b45e9d9ab`). Not yet called
  by Kupua (U5); U5 must handle the degraded >10k seek fallback (see U5 note).
- 24 Sep 2026, U2: `5ee26d83f` (shared `sortValues` parser, behavior-preserving), `b24b9259f`
  (`POST /images/rank`). Branch merged `main` first (`d36a764ce`). Cold review: accept with
  fixes (arity cap, broader sort matrix; shared pagination validation kept). Mutation check
  strengthened the collection fixture. Not yet called by Kupua (U5). Same session: `8a60f495d`
  restored Kahuna's `GET /images` path to `main` (#4849 leftovers; section 7, GRID-014).
- 25 Sep 2026, U3a: `d7b2f84ab` (shared nulls-last sort admission and completeness check,
  behavior-preserving), `64afaabe9` (`POST /images/sort-profile`). No merge needed (main's new
  commits touch only `build.sbt` packaging/CI). Cold review: accept with fixes (special dates now
  require `mode: max`; section 7 updated). Not yet called by Kupua (U5); keyword-page is U3b.
- 25 Sep 2026, U3b: `c513fcafc` (`keyword-page` on `POST /images/sort-profile`). No merge needed
  (main's new commits touch no media-api or Kupua files). First cold review: accept with fixes
  (flag-only field guard); its suggested field list was replaced by operator option B (Grid
  mapping nested check, per-value counts); fresh re-review: accept. Not yet called by Kupua (U5).
- 25 Sep 2026, U4: `eb32ec1ad` (shared null-zone cursor handling, behavior-preserving),
  `7065015bc` (shared sort admission: `id` suffix, mapped nested path, special-date `mode: max`
  for every ordered read), `dd5ab9a52` (`POST /images/keys`). No merge needed (main's new commits
  touch no media-api or Kupua files). Cold review: accept with fixes (nested path, `id` suffix,
  omission tests); operator chose the shared-admission fix. Split commits tested in a temporary
  worktree. Not yet called by Kupua (U5).
- 25 Sep 2026, U5: `a06f583fb` (recorded client request bodies replayed through media-api, test-only),
  `3fdfeece2` (`ApiDataSource`; `--use-media-api` reused, `StranglerAdapter` removed). No merge needed
  (main's new commits touch no media-api or Kupua files). Cold review: accept with fixes (relational
  replay, quiet optional absence, window keeps a supplied PIT; the reviewer's `!pitId` route was
  replaced by forwarding the PIT so the offset is kept). Operator dry-run preflights and a TEST
  browser drive passed. Deferred: API-mode E2E, D3/window incomplete pages (M1), alias-sort keyword
  walk; new backlog KUP-033/034 (both modes).
- 25 Sep 2026, U6a: `10e5231db` (standalone detail via `GET /images/:id`; `getById` returns
  `{image, enrichment?}` with a signal; overlay held with the standalone state). No merge needed
  (main's new commits touch no media-api or Kupua files). Cold review: accept with fixes (P13c probe
  now accepts one aborted Strict Mode replay); the stale metadata click-to-search decode test was
  repaired with operator approval. Operator API-mode dry-run preflights passed. Deferred: `getByIds`
  enrichment shape (U6d); unused `GridApiDataSource.getImageDetail` (parked).
- 25 Sep 2026, U6b: `0940dd9ab` (`POST /images/count`), `6b8fc9a1b` (`ApiDataSource` counts and
  tickers through it; Vite guard exact-path fix). No merge needed (main's new commits touch no
  media-api or Kupua files). Operator: Grid-owned tickers, 503 on incomplete. Cold review: accept
  with fixes (the guard's prefix match admitted `/images/<listed path>/...` write routes, for all
  six read paths; now exact). Deferred: operator API-mode preflights; two parked items (unused
  `count()`, unread exact total on ticker-only reads).
- 26 Sep 2026, U6c: `e52aee642` (`POST /images/aggregations`), `6a2b3edd8` (`ApiDataSource` aggregations,
  typeahead and collection counts through it; `getAggregation` removed; collection store takes the app's
  data source). No merge needed (main's new commits touch no media-api or Kupua files). Operator: all
  recommendations (usage rollups, unknown `is:` = 0, 422 for uncountable fields, 503, limits). Cold
  review: accept, no findings. Operator API-mode dry-run preflights passed; `is:` filters and collections
  checked in the app. Deferred: facet circuit-breaker latency risk (M2a); two parked items (`ids: ""`
  500, error log on 422).
- 26 Sep 2026, U6d: `7f5dc7862` (`readTarget` extracted from `admittedSearch`, behaviour-preserving;
  media-api suite green at that commit in a temporary worktree), `4e021c655` (`POST /images/mget`),
  `d7bfd5100` (`ApiDataSource.getByIds` via mget, 200 per request and four in flight; selection store
  takes the app's data source; alias sort-cursor fallback), `2c615881f` (P18 mode-aware, new P19). No
  merge needed (main's new commits touch no media-api or Kupua files). Operator: all recommendations
  (Q1-Q4), then concurrency 4 after the browser check. Cold review: reject (S1: alias cursor of an
  mget-hydrated anchor); fixed, and the re-review accepted. Operator dry-run preflights passed in both
  modes. Deferred: KUP-035 (full reconcile stall, both modes); parked perf network metric, boolean
  alias cursor, ES `getByIds` abort `[]`, stale controller comment.

## 11. Parked Observations

**Not work items. Executors append; they never act on entries here.** One line each: date, unit,
file:line, what was noticed, and whether it looks like a bug, a risk or a clean-up. Keep at most
20 lines. The operator periodically moves real bugs to the [backlog](../../bug-backlog.md), turns
others into plan changes, or deletes them. Anything that blocks the current unit goes to the
operator in chat instead, not here.

- 25 Sep, U3a, `search-store.ts:3328`: deep seek on a configured keyword-alias primary (e.g. editStatus) asks for a percentile on a keyword field; ES refuses, so `scalar-anchor` answers 500 (logged error) where direct ES gives null. Kupua still degrades. Risk/clean-up for U5: skip the call for non-numeric, non-date primaries.
- 25 Sep, U3a, sbt test harness: a test failing with a raw `ElasticSearchException` can crash the forked test JVM (non-serializable throwable), truncating the run. Clean-up; seen only under deliberate breaks.
- 25 Sep, U3a review, `ElasticSearch.scala` `admitNullsLastSortClause`: rank still admits a special-date clause without `mode: max` (ES then defaults to min for asc), so its max-mode predicates would not apply. Latent; Kupua always sends max. Profiles now refuse it. **Resolved in U4:** shared admission requires `mode: max` for every ordered read.
- 25 Sep, U3b, keyword-page: each page is bounded by media-api's 10 s query timeout (503 on timeout), where direct ES has no per-page limit, only Kupua's 8 s walk cap. Risk at PROD cardinality; measure in M1.
- 27 Sep, U9-A intake, `MediaApi.scala` `imageSearch`: the AI branch (`useAISearch=true`) skips both `SearchParams.validate` and the deleted-search uploader restriction that ordinary GET applies (`canViewDeletedImages`). A caller without delete permission therefore appears (source reading, not executed) able to see other users' deleted images through `useAISearch=true&q=is:deleted <text>` (and filter-pool counts for them), and `length` above 200 is not refused (k is still capped by `ai.search.resultLimit`). Current Grid/Kahuna behavior; U9-A's explicit branch inherits it unchanged. Looks like a Grid authorization bug; now [GRID-015](../../bug-backlog.md#grid-015). Operator confirms (related to https://github.com/guardian/grid/pull/4957#discussion_r4067552315). U9-A cold review independently reported it as inherited (S1 in the reviewer's grading, `q=is:deleted&aiQuery=wildlife`); not fixed, legacy change needs separate approval.
- 27 Sep, U9-A cold review, `MediaApi.scala` `aiSearchResponseFromResults` / [SyndicationFilter.scala:75](../../../../../media-api/app/lib/elasticsearch/SyndicationFilter.scala#L75): for syndication-tier callers, search results rely on the tier filter, which treats a missing `syndicationRights.published` as allowed, while `isVisibleToAccessor` (`isAvailableForSyndication`: rights acquired and `published` present and past) rejects it. An image with acquired rights, an allow lease and no publication date can therefore appear, with signed URLs, in syndication-tier AI results (and apparently ordinary GET search results, which also skip the per-image check). Reviewer source reading, not executed; pre-existing for legacy AI, and the explicit branch inherits it unchanged. Looks like a Grid data-exposure bug; now [GRID-016](../../bug-backlog.md#grid-016).
- 27 Sep, U9-A cold review follow-up, `SearchParams.apply` / `Parser.run`: the default `-is:deleted -usages@status:replaced` exclusions come only from parsing `q`, so a GET without `q` gets none. Ordinary `GET /images` without `q` is match-all, and legacy AI filter-pool counts without `q` include deleted and replaced images (pinned by a preservation test, count only). Pre-existing, not changed. The new explicit branch was fixed in U9-A to parse an absent `q` as empty, since it could otherwise have returned them as ranked hits (reviewer S1).
- 27 Sep, U9-B cold review follow-up: a density switch or Home/End key during an in-flight search cancels it without a replacement; now [KUP-038](../../bug-backlog.md#kup-038) (code reading only).
- 27 Sep, U9-B browser check, TEST with a paused index migration: one image is stored in both indices, so ordinary media-api reads (migration-aware `prepareSearch`) count and return it twice with different `fromIndex`, while the AI pool counts it once. Ordinary total is therefore one higher than the AI pool for broad queries. Accepted unsupported migration state (decision 5), not a U9 defect; any duplicate-ID handling in browsing is out of scope.
- 25 Sep, U4, `ElasticSearch.scala` `admitSortClause`: a nested field without `nested` passed D3/window/rank admission (500 on a first page; on a D3 null-zone cursor, valued images returned as null-zone hits), and a sort without a unique `id` suffix was accepted (ties skipped). **Resolved in U4:** shared admission refuses both for every ordered read.
- 25 Sep, pre-U5 review, [e2e/shared/helpers.ts:27](../../../../e2e/shared/helpers.ts#L27): habitual E2E blocks `/api/**`, leaving a coverage risk. Consider an **additional API-mode test run** reusing selected core browsing scenarios under a second backend configuration, not a duplicate full suite; exercise the modified media-api on the laptop or deployed to TEST and verify expected API calls/no forbidden ES fallback. A fully local media-api + local ES arrangement would need a separate setup assessment. **Operator-deferred:** revisit only when the operator chooses after seeing API mode work and comparing its speed with direct ES; not a new U5, U6 or measurement gate. Existing section 5 preflights remain unchanged in scope.
- 25 Sep, U5 intake, `ElasticSearch.scala` `searchAfterQuery`/`imageWindowQuery`: explicit timeout/failed-shard responses could be published as complete image pages. **Resolved as [KUP-036](../../bug-backlog.md#kup-036), 26 September:** endpoint-local 503; complete responses and non-fatal undecodable-hit omission preserved. Synthetic failure contract and ordinary read-only TEST browsing verified separately; cold review resolved, no reproduced live incident. M1 remains accepted.
- 25 Sep, U5 intake, `search-store.ts:3312`: the 7 configured alias fields (e.g. Edit Status; sortable only by clicking their hidden-by-default table column header or via URL, not the sort dropdown) are not in `KEYWORD_SORT_ES_FIELDS`, so deep seek never uses the keyword walk and always takes the from/size fallback. The keyword-page endpoint could serve them. Clean-up/improvement for both modes.
- 25 Sep, U5 intake, `search-store.ts:1597`: the phantom neighbour batch sends `length = visibleNeighbours.length`; above 200 visible images D3 refuses (422) and the fallback clears focus. Existing hybrid limit, direct ES unaffected. Risk, likely rare.
- 25 Sep, U5 review, `_loadBufferAroundImage`: uncapped near-top backward reads could prepend null-tail images. **Resolved as [KUP-034](../../bug-backlog.md#kup-034).**
- 25 Sep, U6a, legacy `GridApiDataSource.getImageDetail`: unused outside its tests, dropped envelope actions and mixed `null`/thrown outcomes. **Resolved by bounded operator-authorized retirement, 8 October:** remove the reader/allocation/identity helper, not reserved API infrastructure; [apiGetImage](../../../../src/dal/grid-api-search-adapter.ts#L169) remains the standalone path (see U6a retirement decision above).
- 25 Sep, U6a E2E, [browser-history.spec.ts:1163](../../../../e2e/local/browser-history.spec.ts#L1163): "metadata search pushes once; Back restores the exact rendered detail image" fails deterministically since `b1239d26d` made `waitForDecodedDetailImage` a real bounded loop (the old async `waitForFunction` passed vacuously). Local E2E has no media, so the detail shows "Image preview not available" and never decodes; identity and metadata were correct (resident image, not the U6a path). Test-harness bug; needs a decision (stub the media route as the KUP-021 tests do, or assert rendered identity only). Not weakened here. **Resolved in U6a (operator-authorized):** the test stubs `image-urls.ts` with an identity-tagged pixel, as the KUP-021 tests do; the decode check is unchanged.
- 25 Sep, U6b intake, [types.ts](../../../../src/dal/types.ts) `ImageDataSource.count`: no production caller (only tests); every mode must still implement it. Clean-up: drop it from the interface when the DAL is next trimmed.
- 25 Sep, U6b intake, [search-store.ts:2331](../../../../src/stores/search-store.ts#L2331): the ticker request fired with the first page computes an exact total nobody reads (the page supplies it), in both modes. Possible saving: an opt-out of the exact total for ticker-only reads. Unmeasured; filter aggregations already visit every match, so the gain may be small. Improvement.
- 26 Sep, U6c, `SearchParamsBody.fromJson` `ids`: a body with `ids: ""` becomes an empty ids query, which Elasticsearch refuses ("Ids can't be empty"), so every body read answers 500 (fails closed, never widens). Kupua never sends it. Clean-up: refuse with 422, or read it as an explicitly empty scope. **Resolved 13 November (upload workplan UB8, B9/B10):** POST `ids` is an array of strings; a wrong shape answers 400, an empty list or empty ID 422, and absence stays unrestricted. All shared body fields are now strictly typed with the same 400/422 split.
- 26 Sep, U6c, `executeAndLog`: an aggregation on an unaggregatable field (e.g. a `has:` facet on a text field) answers 422 but still logs an error-level Elasticsearch failure. Log noise, likely rare. Clean-up.
- 26 Sep, U6d, [es-adapter.ts](../../../../src/dal/es-adapter.ts) `getByIds`: an aborted call (or chunk) resolves to `[]`, which `hydrate` would read as "every selected image is gone". No caller passes a signal today, so latent. The media-api path rejects instead. Risk/clean-up.
- 26 Sep, U6d, `ImageQueryController.scala` header comment: "Every action admits its body through admitSearchParams" is no longer true (mget is ID-only). Left alone per the comment-pruning rule. Clean-up.
- 26 Sep, U6d P19 preflight, [selection-store.ts:199](../../../../src/stores/selection-store.ts#L199) `requestFullReconcile`: the full reconcile over 1,000 selected images runs as one idle task of about 318 ms, a 360 ms frame, in both modes. It is client work, not media-api. It was already noted in the archived 13 September consolidation audit and the interaction catalogue L08. **Moved to the backlog as [KUP-035](../../bug-backlog.md#kup-035).**
- 26 Sep, U6d, [image-offset-cache.ts](../../../../src/lib/image-offset-cache.ts) `readFieldPath`/`readAliasValue`: boolean alias values (e.g. `cutout`) give a `null` cursor in both modes, while ES sorts them as 1/0, so a range or restore from such an anchor under that sort starts in the wrong place. Latent. The media-api `false` for a missing `matchViaExistence` alias also reads as null. media-api compiles those aliases (see [Deployed via Kahuna](../../00%20Architecture%20and%20philosophy/09-deployed-via-Kahuna.md)); direct-ES does not support them.
- 26 Sep, U6d P19 preflight, [perf.spec.ts](../../../../e2e-perf/perf.spec.ts) `esRequests`/`esBytes` (the "Network (ES requests)" report and metric): these count only `/es/` traffic, so in `--use-media-api` runs they read 0. No verdict, chart or assertion uses them. Clean-up: add media-api counts alongside them, keeping the ES fields' meaning for history. This changes the probe shared by every scenario, so validate it with a full operator run.
