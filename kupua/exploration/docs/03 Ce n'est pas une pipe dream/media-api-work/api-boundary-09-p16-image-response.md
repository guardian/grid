# P16: Image Response and Caller Compatibility

19 September 2026. Strong fresh-context migration-decision reviewer; explicit delegated authority under amended protocol 05. Report-only. Coordinator acceptance is pending.

> **Current-status correction, 2 November 2026:** the body and receipts below describe the
> September revision, not unfinished implementation. Shared normalization, standalone GET,
> bounded API mget and caller-owned enrichment are implemented; selection reads attach their
> own enrichment rather than publishing into the search map. Canonical media links are used.
> Read-only editing step 1 additionally retains optional image URI and edits/crops relations;
> nested write controls and download-link consumers remain future work. See the
> [current API contract](../../../../src/dal/grid-api/README.md),
> [hosted guide](../../00%20Architecture%20and%20philosophy/09-deployed-via-Kahuna.md) and
> [editing plan](../../zz%20Archive/editing/2026-12-consolidation/gradually-growing-teeth.kupua-edits-steps.md).
> F1/F2/F5 still matter: validity, downloadability and deletability differ, lean responses omit
> original metadata, and cropper needs full expanded singleton data. No historical measurement
> or receipt is promoted to new runtime/deployment evidence by this correction.

## 1. Deciding Answer and Decision Table

**Accept this bounded review with the named corrections and unresolved contracts below.** Reuse Grid's image model, response writer, Argo entities and existing visibility policy. Add bounded ordinary-operation bulk image reads; do not invent a second image JSON format or treat raw ES hits as already-authorized, already-normalized images. Reuse existing single-image GET for standalone detail rather than requiring D9 to replace it. Kupua needs a real shared response normalizer and caller-owned overlay publication, not another cast to `Image`.

This preserves arbitrary-position browsing among millions, stable position and traversal through the density continuum. Image delivery, enrichment and hydration must support that experience without redefining ordered coordinates. Accepted approximate landing/presentation and useful selection limits remain intact. No universal snapshot, durable session, index migration, Thrall hook, implementation or D3 readiness restart is proposed.

The table compares the preserved [capability inventory](media-api-01-capability-inventory.md#L17), [D9 workplan](media-api-02-next-endpoints-d7-d8-d9-workplan.md#L289) and [performance investigation](d3-search-after-04-performance.md#L222). F1-F8 below provide original evidence and distinguish current source from proposals.

| Relevant Old-Plan Item | Disposition | Necessary Grid Additions | Exact Kupua Changes | Existing Shared Callers | Performance Evidence and Limits | Remaining Blocker |
| --- | --- | --- | --- | --- | --- | --- |
| D3 and future image-returning windows; shared `hitToImageEntity` foundation | Keep/reuse, qualify completion | Reuse canonical enrichment after established query/visibility scope. Future window contracts must distinguish raw scan progress, emitted images, aligned per-image tuples and genuine exhaustion; do not infer exhaustion from enriched length. Exact wire addition belongs to P17 integration, not a new endpoint design here. | Reuse one normalizer for every image path; keep tuples paired with entities through filtering/reversal. Retain the store's session total and guarded window publication. Do not independently compact an image array while leaving tuple indices unchanged. | No non-additive change to shared GET search, sort, nested resources or visibility policy. | F6: current resolver can omit invalid hits. F7: canonical enrichment has measured per-page cost; a source call count is not a latency estimate. | P15/P17 join on query membership, raw continuation and partial execution; coordinate implications of omitted images. |
| A `getById` / B2 F4; D9 proposes routing singleton through bulk | Change compulsory fusion; reuse existing GET | No new singleton endpoint is necessary. Existing `GET /images/:id` already checks visibility and returns canonical detail. Keep expanded file-metadata behavior for existing callers. | Route standalone detail to normalized GET result, retaining top-level actions/links in the appropriate overlay/delivery result. Update the detail effect to publish the returned overlay only after its cancellation/identity guard. Keep direct-ES mode. | Cropper's `include=fileMetadata` and Kahuna resource shape remain unchanged. No shared getter migration rewrite. | One existing request avoids a new server capability, but its full source/signing work is not measured here; this is not a singleton latency claim. | Decide success-missing versus primary-read failure; media URL reachability; full-versus-lean detail field contract. |
| D9 `getByIds` / Gap 12 | Keep additive bulk capability; change implicit sizing and completion assumptions | Authenticated bounded body read, ordinary target, shared lean projection/parser, per-found-image `isVisibleToAccessor`, canonical `EmbeddedEntity` output. Missing and hidden IDs have indistinguishable omissions. Validate request limits and distinguish item/execution failures from legitimate omissions. Do not reuse pinned search as bulk hydration. | Route/inject selection's datasource as well as overriding Strangler. API client owns abort-aware chunking and a chosen concurrency bound; do not inherit ES's 1,000-ID/all-chunks-parallel policy blindly. Match returned images by ID, not array position. Preserve selection on failed/aborted/incomplete logical reads. | New route does not change GET `?ids=`, `lookupIds`, existing singleton routing or satellite APIs. New work still shares process/ES resources. | F7: about 137ms historical envelope work per 200 hits warns against assuming 1,000 enriched images are cheap. No linear 1,000-image latency prediction or accepted cap follows. | Cap/concurrency/resource acceptance and malformed/item-failure policy. Preserve useful total selection size via chunks, not a lower user limit. |
| Lean projection / old Gap 11 described as removed | Reuse mechanism; change claim that response shape needs no further work | Extract the D3 projection and strip-before-validate parser only for new lean reads. Preserve original projected source in `SourceWrapper` for aliases; keep legacy `mapImageFrom` separate. Retain complete usages/collections arrays and every required policy input. | Normalize edits/labels, file metadata, usages, leases and collections explicitly; correct alias value typing and retain all consumed source/metadata/media fields. Do not reconstruct cursors from display aliases when authoritative tuples exist. | Never apply a lean parser/projection globally to full GET or return empty expanded file metadata as though it were complete. | Lean projection historically reduced bytes substantially; include-versus-exclude delta was noise. New required leaves are not proved costless at every payload/cardinality. | Field-by-field projection/config parity, original-metadata-dependent advisory behavior, and special-date/alias cursor assertions. |
| D9 section 0 item 4: enrichment ownership | Keep both detail/selection overlays; choose caller ownership | Return canonical server-computed fields; no additional enrichment service or per-image satellite fan-out required by this decision. | Extend image-read result contracts in DAL types to carry normalized image(s) plus optional per-ID overlays. Update ES/mock implementations as required by those types, Strangler/API mapping, selection `ensureMetadata`/`hydrate`, and standalone detail commit. Search keeps its existing result-plus-overlay pattern. Do not add adapter-side store writes. | Server cost/validity/actions remain authoritative when present. Direct-ES baseline and optional satellite absence remain supported. | No repeated background request per visible image is proposed. Local normalization/merge cost and freshness policy are not benchmarked here. | Explicit cancellation/current-owner guards and overlay lifetime; existing hydration assertions need future review before implementation. |
| F5 one-pass writer / browse link-signing omission | Keep canonical `create` now; optional later mechanism optimization | No replacement writer required for this packet. A future output-equivalent optimization inside the canonical helper is preferable to parallel image serializers, but needs separate approval and output-contract assertions. Any browse-only omission must be explicit and default-compatible. | Do not assume signed URLs/links remain unused after delivery migration. Consume required delivery links before deciding they can be omitted. | Kahuna uses links/actions and nested data; cropper needs expanded metadata. Global link removal is incompatible. | F7 separates measured bundled writer saving from inferred transform-only saving, shipped gzip and reverted code. `includeLinks=false` alone cannot remove the signing done earlier by `create`. | Actual chosen delivery needs, compatible output fixtures and deployed load acceptance; no remeasurement authorized now. |
| Media-delivery/current checklist and HATEOAS bootstrap | Change endpoint-only completion claim | Reuse existing secure asset URLs, optimized links, root service links and satellite APIs where suitable. Agree deployment routing/configuration; root discovery alone does not deliver client config. No new image-policy authority. | Update `image-urls` and delivery plumbing to use the approved deployed image path, preserving orientation, native-size caps, DPR/zoom and format behavior. Retain necessary per-image links during normalization. Wire startup discovery/config and service-specific proxy routing; do not derive every satellite from one root origin. | Preserve `download` link gating, optimized image links and download handlers, including their possible usage-recording side effect. | Removing browser ES traffic does not remove development S3/imgproxy dependencies. Existing D3 measurements do not certify an API-only media topology. | Reachability/auth, URL expiry/refresh, compatible transforms and config source remain unverified deployment obligations. |

**What would actually be built differently:** one shared canonical-to-Kupua normalizer; explicit image-read results with caller-published overlays; existing GET reuse for standalone detail; bounded visible bulk hydration with honest completion; and an explicit delivery contract. Not a parallel image writer, unconditional 1,000-image enrichment, positional interpretation of missing IDs, or a blanket fallback from primary failure to an empty successful result. These are bounded recommendations for provisional report 10, not another global plan.

## 2. Material Original Findings

### F1. Canonical image creation is policy and delivery work, not a free envelope

**Source:** [ImageResponse](../../../../../media-api/app/lib/ImageResponse.scala#L58), lines 58-132, builds response data from the parsed `Image` plus response fields, signs source/optional PNG and sometimes thumbnail URLs, computes validity/downloadability/persistence/cost/syndication/aliases, wraps edits, adds index provenance and custom instructions/restrictions, then emits tier-dependent links and actions. [The response writer](../../../../../media-api/app/lib/ImageResponse.scala#L325), lines 325-390, wraps file metadata, usages, leases and collections and translates crops to exports. [ArgoHelpers](../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/argo/ArgoHelpers.scala#L16), lines 16-42, distinguishes single entities from collections; collection `length` is emitted data size, not ES total. [EmbeddedEntity](../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/argo/model/EmbeddedEntity.scala#L11) and [EntityResponse](../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/argo/model/EntityResponse.scala#L11) carry data, URI, links and actions separately and omit optional empty lists through their writers.

[ImageExtras](../../../../../media-api/app/lib/ImageExtras.scala#L44), lines 44-90, separates validity from downloadability: missing credit/description are non-overridable image checks, not download checks. Invalid reasons report invalid conditions even when an override makes the image valid. [CostCalculator](../../../../../media-api/app/lib/usagerights/CostCalculator.scala#L12), lines 12-52, considers restrictions, category, supplier exclusions and quota. [ImagePersistenceReasons](../../../../../media-api/app/lib/ImagePersistenceReasons.scala#L9), lines 9-136, includes edits, labels, collections, leases, usages and exports; it is not the deletion predicate. `Image.canBeDeleted` only checks exports/usages, then response actions apply permissions and tier. [Image](../../../../../common-lib/src/main/scala/com/gu/mediaservice/model/Image.scala#L34), lines 34-66; [actions](../../../../../media-api/app/lib/ImageResponse.scala#L160), lines 160-196.

The writer's cost calculation merges root rights with raw user overrides before wrapping, while other checks consume the parsed image. Do not silently replace this established behavior with client recomputation or assume it is equivalent to deriving every property from the final rights object. [Cost merge](../../../../../media-api/app/lib/ImageResponse.scala#L198), lines 198-211. [UsageQuota](../../../../../media-api/app/lib/UsageQuota.scala#L38), lines 38-43, synchronously awaits usage status with a default 100ms budget and converts failures to no exceeded quota before the feature-toggle check. This is source evidence of possible work, not a claim that every image waits 100ms or that every call makes a remote request; the usage-store implementation was not read. [S3 signing](../../../../../common-lib/src/main/scala/com/gu/mediaservice/lib/aws/S3.scala#L75), lines 75-104, constructs a presigned GET; credential-provider internals were not accessed.

**Consequence:** reuse the canonical semantics and existing policy authorities. A count, key stream or rank response does not need image enrichment; an image-returning response does. Keep those costs separate without deleting image fields/workflows.

### F2. Lean projection requires two representations and a scoped parser

**Source:** [D3 lean resolver](../../../../../media-api/app/lib/elasticsearch/ElasticSearch.scala#L727), lines 727-746 and 847-856, selects schema-derived image fields minus embedding/originalMetadata/fileMetadata, adding configured alias paths. It removes those top-level dropped fields from a copy before validation and retains the original projected JSON for aliases. [SourceWrapper](../../../../../media-api/app/lib/elasticsearch/SourceWrapper.scala#L6) carries both representations plus index and response fields. [Image's reader](../../../../../common-lib/src/main/scala/com/gu/mediaservice/model/Image.scala#L81), lines 81-132, defaults absent file/original metadata and several legacy fields, but requires identity, upload information fields, source and metadata as specified by the reader. [FileMetadata's reader](../../../../../common-lib/src/main/scala/com/gu/mediaservice/model/FileMetadata.scala#L55), lines 55-66, requires iptc/exif/exifSub/xmp maps when that object exists. A partial alias-only object therefore is not interchangeable with a complete `FileMetadata` object.

[Alias extraction](../../../../../media-api/app/lib/ImageResponse.scala#L411), lines 411-431, walks the original JSON, keeps actual JSON values and supplies false for absent existence aliases. Booleans are demonstrated in [alias assertions](../../../../../media-api/test/lib/ImageResponseTest.scala#L95), lines 95-174. Both [Kupua Image](../../../../src/types/image.ts#L205) and [API ImageData](../../../../src/dal/grid-api/types.ts#L403) nevertheless type aliases as string-valued. Prefer preserving JSON value meaning and converting only for display/search where needed, not coercing false into a truthy display string at the transport boundary.

The lean projection is not universally equivalent to full GET: absent original metadata defaults to an empty model, embedding becomes absent/empty, and expanded file metadata can only describe that defaulted model. `ImageExtras` also examines original byline for one advisory reason ([source](../../../../../media-api/app/lib/ImageExtras.scala#L59)). This is a source-level projection qualification, not a newly reproduced failure or a demand to restore the entire heavy payload. New lean readers need an explicit required-field decision; full GET must retain its existing contract.

[Kupua's source include list](../../../../src/dal/es-config.ts#L71), lines 71-127, includes labels, dimensions/orientation, several raw file-metadata leaves, rights, complete usages/leases and collection dates. [Field accessors](../../../../src/lib/field-registry.tsx#L969), lines 969-990, prefer server aliases and fall back to raw paths. Configured alias coverage of every consumed raw leaf was not established here. Keep this as a finite projection/configuration join, not a broad model audit. Preserve complete relationship arrays for maximum-date cursor synthesis; this report does not newly verify the sort extractor or its assertions.

**Consequence:** extract a shared lean parser/projection for D9, keeping ordinary `mapImageFrom` and existing GET behavior separate. Do not synthesize replacement image JSON or claim any field lost by projection is harmless because the remaining document validates.

### F3. Kupua normalization is incomplete; overlays do not repair nested baseline shape

**Source:** [D3 mapper](../../../../src/dal/grid-api-search-adapter.ts#L31), lines 31-48, unwraps usages, leases and collections but spreads all other fields unchanged. [EditsResponse](../../../../../common-lib/src/main/scala/com/gu/mediaservice/model/Edits.scala#L57), lines 57-106, nests archived/labels/metadata/rights/photoshoot inside `userMetadata.data`, and labels are individually embedded. [The flat Image contract](../../../../src/types/image.ts#L179), lines 179-191, expects flat archived/labels/metadata/etc. [The actual labels accessor](../../../../src/lib/field-registry.tsx#L792), lines 792-807, directly reads and joins `img.userMetadata.labels`. Thus a canonical D3 entity is not normalized for that accessor merely by the current cast. This is a source-established shape mismatch, not a browser reproduction.

The new shared normalizer should unwrap all those fields, optional expanded `fileMetadata.data`, usages, leases and collections; retain metadata, identity, upload/soft-delete data, assets and complete relationship fields; and separately preserve wrapper actions/needed links. Do not manufacture defaults for missing required asset dimensions/MIME merely because Kupua types require them: [Asset](../../../../../common-lib/src/main/scala/com/gu/mediaservice/model/Asset.scala#L10), lines 10-14 and 61-82, permits absent size/MIME/dimensions. Existing view fallbacks and the accepted legacy-data surface need compatibility assertions before changing the internal type.

[Enrichment extraction](../../../../src/dal/grid-api-search-adapter.ts#L59), lines 59-79 and 178-198, already returns an optional per-ID map without mutating the store. [deriveImage](../../../../src/lib/derive-enriched-image.ts#L90), lines 90-123, computes local baseline values and gives overlay cost/validity/reasons/rights/persistence/actions/syndication/usages precedence where present; it does not flatten edits or file metadata. [Enrichment store](../../../../src/stores/enrichment-store.ts#L62), lines 62-79, supports replacement and ID upsert, not automatic lifetime/cancellation policy. An old overlay can remain until its owner replaces it; global cache freshness is not proven here.

[The existing detail adapter](../../../../src/dal/grid-api/grid-api-adapter.ts#L49), lines 49-103, unwraps only top-level `data` and returns `ImageData`; [mergeReconciledFields](../../../../src/dal/grid-api/argo.ts#L81) is an identity function. It is neither the required flat normalizer nor an `ImageDataSource`. Its unwrap loses top-level actions/links unless the caller retains them first. Both singleton and collection wrappers carry actions in current Scala; a type comment saying actions are not on GET's data must not be read as saying the GET envelope lacks actions.

**Consequence:** one common normalizer plus result-carried overlay/delivery metadata, with publication remaining in the caller. Existing pure unwrap/link helpers are reusable components, not a completed normalization layer.

### F4. Detail and selection need different successful-absence handling from failed reads

**Source:** [Standalone detail](../../../../src/components/ImageDetail.tsx#L238), lines 238-273, uses resident results first, otherwise `dataSource.getById`, with a local cancellation guard before setting standalone state. [DAL single/bulk contracts](../../../../src/dal/types.ts#L279) and [bulk contract](../../../../src/dal/types.ts#L494), lines 494-505, return images without overlays. [Strangler](../../../../src/dal/strangler-adapter.ts#L27), lines 27-38, delegates both ID methods to ES. [Direct singleton](../../../../src/dal/es-adapter.ts#L730), lines 730-733, wraps bulk; [direct bulk](../../../../src/dal/es-adapter.ts#L2198), lines 2198-2244, runs 1,000-ID chunks concurrently, filters found documents, and turns aborted chunks into empty arrays. Comments equating all-parallel work with one round-trip latency are not measurements.

[Selection's constructor](../../../../src/stores/selection-store.ts#L344), lines 344-358, directly constructs ES. [ensureMetadata/hydrate](../../../../src/stores/selection-store.ts#L538), lines 538-650, populate an ID-keyed cache and increment publication revisions. `ensureMetadata` tolerates failure as absent metadata; `hydrate` returns on thrown failure but, on success, removes omitted IDs, repairs anchor ownership and may notify once. It captures selected IDs before awaiting. These are the specific owners to change; this partial read does not certify all late-result guards, panel lifecycle or range behavior.

**Recommendation/inference:** return normalized images and overlay maps together from the DAL image-read path and publish them at the guarded cache/detail commit. Keep false/empty server values authoritative, preserve membership on read failure, and let successful missing/hidden omissions drive existing hydration repair. Do not turn transport failure, cancellation, an errored multi-get item or incomplete batch into a successful empty set. The existing optional-enrichment null contract remains valid for supplemental data but cannot stand in for primary-read completeness. The existing Grid adapter throws on several auth/server failures; its comments and the development absence directive are not proof of one already-uniform contract.

### F5. Shared callers prevent global flattening, link removal or lean GET substitution

**Source:** [Visibility](../../../../../media-api/app/controllers/MediaApi.scala#L160), lines 160-186, hides non-syndicatable images from syndication-tier accessors with not-found behavior. [Single response assembly](../../../../../media-api/app/controllers/MediaApi.scala#L775), lines 775-800, checks that policy before permission derivation and canonical creation. [Metadata/crop/export handlers](../../../../../media-api/app/controllers/MediaApi.scala#L242), lines 242-291 and 309-340, apply the same visibility predicate. Keep it as the existing authority; helper reuse alone does not add authorization.

[Kahuna accessors](../../../../../kahuna/public/js/services/image-accessor.js#L11), lines 11-105, consume nested labels, leases, collection data, persisted reasons and syndication. [Image-list helpers](../../../../../kahuna/public/js/services/image-list.js#L35), lines 35-58, apply those readers to selection summaries. [Image logic](../../../../../kahuna/public/js/services/image-logic.js#L17), lines 17-35, checks action presence and persisted reasons separately. [Downloads](../../../../../kahuna/public/js/services/image/downloads.js#L43), lines 43-96, refuses the download stream without the `download` link, reads source secure URLs and obtains optimized links. [Usages](../../../../../kahuna/public/js/services/image/usages.js#L15), lines 15-107, reads nested usage resources and checks delete action presence. [Imgops](../../../../../kahuna/public/js/imgops/service.js#L41), lines 41-57, follows optimized/optimized-PNG and optimized-download links. These are actual read consumers, not guessed compatibility requirements.

[SourceImage](../../../../../common-lib/src/main/scala/com/gu/mediaservice/model/SourceImage.scala#L10), lines 10-17, reads `data.id/source/valid/metadata/fileMetadata.data`. [Cropper](../../../../../cropper/app/controllers/CropperController.scala#L189), lines 189-219, requests `include=fileMetadata` then parses that model. The cropper's write workflow was not executed or audited; only this shared read dependency is established.

[Download handlers](../../../../../media-api/app/controllers/MediaApi.scala#L441), lines 441-467 and 492-557, stream/redirect media and can record usage when configured. Replacing downloads with direct asset fetching may bypass that behavior; it is not an automatic read-only optimization. None was invoked. Downstream satellite implementations were not read, so compatibility here means retaining their advertised links/resources and caller contract, not certifying every satellite.

### F6. Raw hits, validated images and emitted entities have different cardinality

**Source:** [Lean resolution and result assembly](../../../../../media-api/app/lib/elasticsearch/ElasticSearch.scala#L737), lines 737-746 and 858-895, drops `JsError` results with `flatMap`, unzips surviving image/tuple pairs, reverses both together, and sets `nextSortValues` from the surviving tuples. Total comes from ES only when requested, otherwise zero. It is not the emitted count. Parsing/writing may also throw; those failures are not successful omissions. [D3 controller](../../../../../media-api/app/controllers/MediaApi.scala#L853), lines 853-912, maps resolved hits through the shared helper; that helper checks permissions but does not itself call `isVisibleToAccessor`. Existing search filtering supplies policy scope elsewhere; this report does not claim D3 currently leaks hidden images or audit that query policy.

New bulk reads must check each found image's visibility. A future ordered window that drops hits due to validation or visibility must not report a short enriched page as end-of-stream, or silently compact positions while retaining raw ranks/totals. Even the current `nextSortValues` is survivor-based, not an explicit raw-scan completion signal. Kupua's mapper further skips missing entity data while passing `json.sortValues` unchanged ([source](../../../../src/dal/grid-api-search-adapter.ts#L180)); current server entities normally contain data, but future partial/link-only output must not break alignment.

**Recommendation/inference:** P17 must decide the smallest endpoint-local completion/progress contract, including behavior when every raw hit is omitted, bounded extra work and incomplete ES execution. Do not prescribe unbounded refill loops or filter hidden IDs in the browser. Validation/visibility semantics must be compatible with total/rank/key-stream membership. This does not demand a shared universal snapshot or reopen all existing GET/D3 behavior.

E033 remains centrally qualified. [Report 04 F1](api-boundary-04-reconciled-recommendation.md#L25) and [R6](api-boundary-04-reconciled-recommendation.md#L226) record a synthetic short HTTP-200 timeout/failed-shard response returning the same non-null map as its complete control. Thrown-error/observed-abort handling is not execution-completeness validation. P16 read that recorded evidence and the current central statement, not the fixture/collector anew; no rerun or independent reproduction is claimed.

### F7. Recorded costs constrain the choice; they do not certify deployed capacity

**Historical measurement, full investigation read:** [D3 performance](d3-search-after-04-performance.md#L1), all 439 lines, including corrections, shipped status, projections and unexecuted reproduction appendix.

| Evidence | Supported Use in This Decision | Limit |
| --- | --- | --- |
| F1, lines 104-164; follow-up 365-409: lean 200-hit payload about 373KB raw/70KB gzip; direct projection about 308KB/63KB; historical local reload about 988ms to 486ms | Compression materially explained the historical tunnel difference; gzip later shipped via the shared client. | Not current uncompressed behavior. Prod-like TEST was not PROD sustained-load CPU/capacity certification; no new transport measurement here. |
| F2-F4, lines 167-220: script about +30ms ES took; exact first-page count about +28ms; include/exclude about +2ms noise | Retain required exact totals; do not mistake projection spelling for a dominant cost. Current inspected D3 uses alias leaves and has no old per-hit graphic script in its request. | Dated query-specific measurements; the investigation's completed-script recommendation supersedes its earlier present-tense wording. Shared GET is not thereby script-free. |
| F5, lines 222-262: about 129ms image creation plus 8ms serialization for 200 images; signing about 29ms; one-pass browse writer measured 68-81ms then reverted | Canonical wrapping/enrichment costs real CPU/work; do not label D9 S-sized or blindly choose the ES bulk chunk size. | Bundled optimization removed links too. The transform-only 30-40ms estimate is an inference, not separately measured. No current bulk endpoint or 1,000-image capacity measured. |
| F6/projection, lines 266-328 | Historical shared-tunnel contention and estimated co-located server times explain topology limits. | Production estimates, not observations of a deployed API-only Kupua workflow. Removing several browser requests does not prove lower action latency. |

The current writer signs URLs before constructing links ([source](../../../../../media-api/app/lib/ImageResponse.scala#L78)); therefore a bare link-list gate does not eliminate presigning. The investigation's proposal to skip links is a design lead, not evidence that a two-line gate realizes the entire historical saving. Shared mechanism optimization may be worthwhile later, but no new writer, performance campaign or capacity claim follows here. Existing recorded browsing/focus/density/traversal measurements remain the working baseline; P16 did not re-read the canonical campaign logs or re-prove the core.

### F8. Delivery and bootstrap remain independent completion obligations

**Source:** [Image URL helpers](../../../../src/lib/image-urls.ts#L31), lines 31-55 and 195-282, gate thumbnails on a development proxy and full/zoom images on imgproxy plus bucket configuration. They derive paths from IDs and apply orientation/DPR/native-size behavior; API secure URLs and optimized links are not used. [Service discovery](../../../../src/dal/grid-api/service-discovery.ts#L33), lines 33-121, reads root links once, falls back to proxy-relative singleton paths and leaves client config undefined. Its implementation was read, but its actual application-startup caller was not. [Media root](../../../../../media-api/app/controllers/MediaApi.scala#L110), lines 110-140, supplies service links, not Kupua's client configuration.

**Consequence:** preserve image assets and useful links during normalization, then choose authenticated/reachable deployed delivery and service-specific proxy/bootstrap plumbing. Do not drop signed URLs because today's local helper ignores them, or assume every returned URI shares the media-api origin. Exact credential transport/configuration, URL expiry/refresh and production transform equivalence remain named deployment questions; no auth file, credential link, live response or service was accessed. D033 is separate and nonblocking, with no guidance or workflow repair requested here.

### Assertions Read, Not Executed

The four fully read assertion files cover newline normalization/deletability/alias extraction, validity versus downloadability and override reasons, persistence reasons, and supplier/category/restriction/quota cost precedence. Originals: [ImageResponseTest](../../../../../media-api/test/lib/ImageResponseTest.scala#L54), [ImageExtrasTest](../../../../../media-api/test/lib/ImageExtrasTest.scala#L80), [ImagePersistenceReasonsTest](../../../../../media-api/test/lib/ImagePersistenceReasonsTest.scala#L13), [CostCalculatorTest](../../../../../media-api/test/usagerights/CostCalculatorTest.scala#L12). Quota/cost assertions use mocks or overrides. They do not establish full `create` output equivalence, bulk visibility/completion, lean-versus-full policy parity, cancellation publication or delivery reachability. Other tests may cover some of these; they were not surveyed or executed here.

## 3. Complete Actual Coverage Receipt

Paths are repository-relative; SHA-256 identifies bytes examined. Ranges are physical, 1-based and inclusive. `unread` is the complement of the actual text read, including trailing lines not fetched from prior reports. Hashing whole files does not credit unread content. All 31 assignments are accounted for: **26 full-text, five partial**. The 23 assigned source/assertion files total 2,997 lines; the full 439-line performance investigation, 91-line index and 457-line workplan are additional. Controller and prior-report reads remain explicitly partial. No file is promoted to verified.

Assigned inputs:

```json
[
  {"path":"media-api/app/lib/ImageResponse.scala","sha256":"a90a092a2283b3cee9267b7820da9908ada5a51f4f338a4a1bc95508db27d5c9","method":"full-text","ranges":[[1,455]],"unread":[]},
  {"path":"media-api/app/lib/ImageExtras.scala","sha256":"56c761f8360f29d4ffa4d6d8a0f0ae0ef3b86873b6e65e8589f1862d9615d9f0","method":"full-text","ranges":[[1,99]],"unread":[]},
  {"path":"media-api/app/lib/ImagePersistenceReasons.scala","sha256":"d3a3294b250f6f9739fd43027c1888427f6c74b53f77d068839eaff7897d3c17","method":"full-text","ranges":[[1,136]],"unread":[]},
  {"path":"media-api/app/lib/usagerights/CostCalculator.scala","sha256":"150256d12b05fa5e37f9c14ce6d1691f94d822d53f8619b25ad4ed2a840cb7fc","method":"full-text","ranges":[[1,53]],"unread":[]},
  {"path":"media-api/app/lib/elasticsearch/SourceWrapper.scala","sha256":"2adbd3d263a61b24c38ba8f387eae29211dc608237727708d4f2013da77ebeb1","method":"full-text","ranges":[[1,6]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/model/Image.scala","sha256":"0e82f245232bda467169d2396368e50bd9e19db3de0495f461358ca26f973035","method":"full-text","ranges":[[1,169]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/model/SourceImage.scala","sha256":"2de07e4e53b4a131d7ca744314145741520c3817ecae3b26798e8134a0183e02","method":"full-text","ranges":[[1,17]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/model/Asset.scala","sha256":"341733f761f2157a3053daf70bb6796d0e28dc43ff89739dfd313cdb43504d46","method":"full-text","ranges":[[1,128]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/model/ImageMetadata.scala","sha256":"50cbc7ddb511e9d9c580e2fc631d0cf858983b4a9e8d310981f48560e96282d8","method":"full-text","ranges":[[1,106]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/lib/argo/ArgoHelpers.scala","sha256":"e6866a555bb155a0a28dc7869759c583bfbc31a5dae5ba7755ba46cf4fd73dd4","method":"full-text","ranges":[[1,88]],"unread":[]},
  {"path":"media-api/test/lib/ImageResponseTest.scala","sha256":"fb6ef5600bda4c40d123204a3c0996a1749a4ae4b871b8a10139d87971f01a8a","method":"full-text","ranges":[[1,175]],"unread":[]},
  {"path":"media-api/test/lib/ImageExtrasTest.scala","sha256":"20321ab741369be2ff5482c9a4731e1c2427553bc24b8c956b2cd2c9dc913381","method":"full-text","ranges":[[1,250]],"unread":[]},
  {"path":"media-api/test/lib/ImagePersistenceReasonsTest.scala","sha256":"ef6c1dd037c27cf6c35e47aed3905bcf30961c5ee13bb339ff020e70d645e1fe","method":"full-text","ranges":[[1,59]],"unread":[]},
  {"path":"media-api/test/usagerights/CostCalculatorTest.scala","sha256":"77a1544069d803ce5497d22e2d8f7bc1fbd12566c1fd30ae08d96c83c7215380","method":"full-text","ranges":[[1,76]],"unread":[]},
  {"path":"kahuna/public/js/services/image-accessor.js","sha256":"e59b93d48807408b1521861de599dd2a0b7371bc9287636b806b1ebb21a07a84","method":"full-text","ranges":[[1,109]],"unread":[]},
  {"path":"kahuna/public/js/services/image-list.js","sha256":"3eb207d4789dc9424e8cdae7a52092424fa4cdd646a42d05051f3c1327257286","method":"full-text","ranges":[[1,88]],"unread":[]},
  {"path":"kahuna/public/js/services/image-logic.js","sha256":"2c42bc858a7fda5f5531c66719fb1986d281a62beb9d552dc4bbcc4d39d7ef5c","method":"full-text","ranges":[[1,136]],"unread":[]},
  {"path":"kahuna/public/js/services/image/downloads.js","sha256":"0202d4d78dfa2dea0373cfd6e5d9ee7995de298e5ebc7ba1f47954cac34895a0","method":"full-text","ranges":[[1,100]],"unread":[]},
  {"path":"kahuna/public/js/services/image/usages.js","sha256":"56b13f560511907aaa416275ee4e8e743ce0ace2acb0005a9cd543e5a3f37203","method":"full-text","ranges":[[1,116]],"unread":[]},
  {"path":"kupua/src/dal/grid-api-search-adapter.ts","sha256":"05e675e63ce4a50a94f010d09a2f0e2861274bc04e56584ccc2d52451b05bbeb","method":"full-text","ranges":[[1,198]],"unread":[]},
  {"path":"kupua/src/types/image.ts","sha256":"c849e620c3a36dd188cfa4ef6c086508ccd360886575e01d8a89280c05daf9be","method":"full-text","ranges":[[1,231]],"unread":[]},
  {"path":"kupua/src/lib/derive-enriched-image.ts","sha256":"dee45701f3951e3cf3141d10d8169cd8728b7fab3712738cf7619b9bc7f6fa61","method":"full-text","ranges":[[1,123]],"unread":[]},
  {"path":"kupua/src/stores/enrichment-store.ts","sha256":"1fd4a6d396b85c51bc52ef6da48cceb82cee7c1395fa05feb70d55c541461e6e","method":"full-text","ranges":[[1,79]],"unread":[]},
  {"path":"media-api/app/controllers/MediaApi.scala","sha256":"859610f8fa50e925082125cb9c7a19f92941725add7a87e771619c160e4f7a26","method":"line-ranges","ranges":[[1,217],[242,340],[428,912]],"unread":[[218,241],[341,427]]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/d3-search-after-04-performance.md","sha256":"ac51c521c307c9fb8b5b7d2583b193b431e27ee2b80ca5f43038ada7e32b5394","method":"full-text","ranges":[[1,439]],"unread":[]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/media-api-00-index.md","sha256":"84d80ec7e7d8bcb17d263d54883bcbe2e2cc117b9264daab88af9dc39b05234c","method":"full-text","ranges":[[1,91]],"unread":[]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/media-api-01-capability-inventory.md","sha256":"c16cc0be5448393df78978cd962b7b60ab953f2c74804f06e7ae9ed57794f83e","method":"line-ranges","ranges":[[1,270],[379,405],[584,627],[864,899],[1122,1213]],"unread":[[271,378],[406,583],[628,863],[900,1121],[1214,1261]]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/media-api-02-next-endpoints-d7-d8-d9-workplan.md","sha256":"86dbaa4406fd0c75402487922b9b1e32cb1e4803e6b7e7929716b5a7bdcf9220","method":"full-text","ranges":[[1,457]],"unread":[]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/api-boundary-09-p09-core-store.md","sha256":"243170a57c38e4404e2424df002e2af7a14f5f8dc5b465d3ec66e72608afbc0c","method":"line-ranges","ranges":[[1,115],[308,358]],"unread":[[116,307],[359,359]]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/api-boundary-09-p10-core-view.md","sha256":"47e2fc887ad3b0c2916cabd8ffb2b231d9a3a2a268b009f2e3e721e75990ad08","method":"line-ranges","ranges":[[1,108],[177,212]],"unread":[[109,176],[213,213]]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/api-boundary-09-p13-data-producers.md","sha256":"2a86eac5c0eea42c2dc4a5d703488ef38643d01d14472ad8b337a4d7e25974c1","method":"line-ranges","ranges":[[1,126],[319,375]],"unread":[[127,318],[376,376]]}
]
```

Assigned coverage meaning: the first 23 rows are complete source or assertion reading, not execution. Controller ranges include complete root/single-image/metadata/crop/download/usage helper/search/D3 functions and response helpers; the undelete tail encountered at 428-440 is not a review of the whole mutation function. Diff projection and the other mutation branches remain unread. Prior reports were routing/context inputs, not substitutes for the original evidence cited in section 2; P15's draft was not read or used.

Supplemental originals, limited to the response, caller, delivery and recorded-completion joins:

```json
[
  {"path":"media-api/app/lib/elasticsearch/ElasticSearch.scala","sha256":"c563114420f0297cd5c61566258d45608886759a0cee167840a14e0899ce052d","method":"line-ranges","ranges":[[99,192],[701,900]],"unread":[[1,98],[193,700],[901,933]]},
  {"path":"kupua/src/dal/grid-api/grid-api-adapter.ts","sha256":"6c9ff98d38b51ceaa26d0edeb3999c14ded5b4fbc9fdeb7a4a6b684d220e6c10","method":"full-text","ranges":[[1,105]],"unread":[]},
  {"path":"kupua/src/dal/grid-api/argo.ts","sha256":"2197741eabdec7e58cca82f7933786063efcc960d79eb87ea108459820f421ad","method":"full-text","ranges":[[1,117]],"unread":[]},
  {"path":"kupua/src/dal/grid-api/service-discovery.ts","sha256":"863c7f3fbc345262b7b1e31a5fea53a0de4466018dfa1c258c9a173852e4a240","method":"full-text","ranges":[[1,121]],"unread":[]},
  {"path":"kupua/src/lib/image-urls.ts","sha256":"34d20901d4be59f39a25c2792f167e9e7a678bc28290ac0618a0f44fc69ecc57","method":"full-text","ranges":[[1,282]],"unread":[]},
  {"path":"kupua/src/stores/selection-store.ts","sha256":"0a4585831e65de79eb69de17a9d725dc771470013ffb26c5352bf66bc37c8394","method":"line-ranges","ranges":[[340,368],[515,690]],"unread":[[1,339],[369,514],[691,718]]},
  {"path":"kupua/src/components/ImageDetail.tsx","sha256":"96ef263e395375da1c0939ca8f613e6a403e1b551934de80c0cae1abb41ee71b","method":"line-ranges","ranges":[[235,280]],"unread":[[1,234],[281,897]]},
  {"path":"kupua/src/dal/es-adapter.ts","sha256":"7ddcd36711bd5fc5a8edd6e2e35270bd51a554e210bf7ace8db2b194ed4573f5","method":"line-ranges","ranges":[[726,737],[2194,2255]],"unread":[[1,725],[738,2193],[2256,2340]]},
  {"path":"cropper/app/controllers/CropperController.scala","sha256":"84d64046b0168f4e3edde4f55115b986cca0d3eac0150146920c7c6f6381a98d","method":"line-ranges","ranges":[[175,226]],"unread":[[1,174],[227,227]]},
  {"path":"kupua/src/lib/field-registry.tsx","sha256":"6bda5cb7c8109878003365bf8e24aa4caacbed08c179281320a22786d013adbb","method":"line-ranges","ranges":[[782,813],[954,1003]],"unread":[[1,781],[814,953],[1004,1129]]},
  {"path":"kahuna/public/js/imgops/service.js","sha256":"fe4a50bebfcdbcbe3d6de715cccff36402c892958fdc02f540825dfa333fbb03","method":"full-text","ranges":[[1,66]],"unread":[]},
  {"path":"kupua/src/dal/grid-api/types.ts","sha256":"e9714e2261da6240f25b5a911ebe03cd8c9f8ea405de65005355f8df4815f542","method":"line-ranges","ranges":[[1,83],[266,414]],"unread":[[84,265],[415,505]]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/model/Edits.scala","sha256":"104065f52d26ff27483fba938b0794226056a4458be03a4bccd8ef0e3cd64ed9","method":"full-text","ranges":[[1,106]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/model/FileMetadata.scala","sha256":"d5d1087c516f76c9d8805afc71ab2b8d717a9e1db06c2f665ff3b9475d07ad13","method":"full-text","ranges":[[1,79]],"unread":[]},
  {"path":"media-api/app/lib/UsageQuota.scala","sha256":"ffce97416d029bc2acabd2cba1282661aab0ebb47be7535d468473f3fab8c6b7","method":"full-text","ranges":[[1,44]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/lib/argo/model/EmbeddedEntity.scala","sha256":"c59c124a2b79e6f9c91cebb0c480cbb8f87ca7196b9a7694a62316aebdd11409","method":"full-text","ranges":[[1,27]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/lib/argo/model/EntityResponse.scala","sha256":"e9d0fd5ea7110269dc71827a603b31333185cc4d4ab09ad64f7801eee3add35e","method":"full-text","ranges":[[1,27]],"unread":[]},
  {"path":"common-lib/src/main/scala/com/gu/mediaservice/lib/aws/S3.scala","sha256":"aedf9d13b7dbd3b43d2275c0281e7621d8c37749e219c9046a98a70b76b04d37","method":"line-ranges","ranges":[[75,134]],"unread":[[1,74],[135,238]]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/api-boundary-04-reconciled-recommendation.md","sha256":"e94214d6207006a39a68f7bce48b730964b0877585a22e353b629e21b44df0e6","method":"line-ranges","ranges":[[18,42],[212,232]],"unread":[[1,17],[43,211],[233,245]]},
  {"path":"kupua/src/dal/types.ts","sha256":"eee76d90dd39062b25aa85de9f27df1fdd777093c4ea13ef4893d2d8680c809d","method":"line-ranges","ranges":[[270,289],[300,340],[485,515]],"unread":[[1,269],[290,299],[341,484],[516,530]]},
  {"path":"kupua/src/dal/strangler-adapter.ts","sha256":"530547cf2430d174e84693b3a705a18e5dbee1edd1bb8e90a692cbb0963fa7f3","method":"full-text","ranges":[[1,85]],"unread":[]},
  {"path":"kupua/src/dal/es-config.ts","sha256":"b52eda68db0e9a03cc51a9808ad008943d5435ae22bd2a9776806d2472a00c89","method":"line-ranges","ranges":[[62,155]],"unread":[[1,61],[156,168]]}
]
```

These are 11 full and 11 partial supplemental originals. Partial ranges may include neighboring tails/headers encountered during function-boundary reads; no claim of full neighboring-function review follows. Search-result navigation also exposed names in cropper's crops implementation, but no source body there was read or credited. The initial attempted standalone EditsResponse path did not exist; its actual implementation was subsequently read in the complete Edits model above. No auth implementation or credential file was followed.

Administrative text inputs, excluded from application coverage:

```json
[
  {"path":".github/copilot-instructions.md","sha256":"765de30857a0cc81cff1219d8fad37b4971ccab88c97d2b127f85326eee261c7","method":"full-text","ranges":[[1,154]],"unread":[]},
  {"path":".github/instructions/media-api.instructions.md","sha256":"0bcceb19a34ad34d957c5d3e3065ba7b5e061fa1d3c681d4939bab26be21635b","method":"full-text","ranges":[[1,152]],"unread":[]},
  {"path":"kupua/AGENTS.md","sha256":"deee38530977bf1c6d2b0a7af84a7ed32069f48d17f514a08e1182b95da9d076","method":"full-text","ranges":[[1,226]],"unread":[]},
  {"path":"kupua/exploration/docs/worklog-current.md","sha256":"783c1bc51248461eaf492f409b521a464175f74e9d5ca73f8d4d190619b606a5","method":"full-text","ranges":[[1,48]],"unread":[]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/api-boundary-05-review-protocol.md","sha256":"755278dfb5277098515103444541a6cb32b2266130a2d75a8f91aea247e84c49","method":"full-text","ranges":[[1,315]],"unread":[]},
  {"path":"kupua/exploration/docs/03 Ce n'est pas une pipe dream/media-api-work/api-boundary-08-review-prompt.md","sha256":"03f2b9aac8906c0a67e9c5e5ecf10dc5209d65d8e4b99b7052b65bdc919370d8","method":"full-text","ranges":[[1,189]],"unread":[]}
]
```

Structured administrative access: coverage register `packets` filtered by `id == P16`, its assignments and assigned-file metadata/prior receipts via the packet command; evidence register `claims` filtered by `id == E033`, selecting statement/scope/limits. The read-only `check` command inspected bookkeeping internally; its progress output is not semantic reading of the registers or corpus. These excluded registers have no self-referential coverage hash requirement. Other claims, dependency objects and register contents were not semantically reviewed. Generated terminal output was used only for the named projections; truncated packet output was supplemented by a bounded assignment extraction, not counted as full register reading.

## 4. Qualified Evidence Dispositions

- **E033: retain the coordinator's qualified statement.** Report 04's recorded R6 exception defeats universal complete-map wording. P16 does not re-verify the collector or promote its report to new executed evidence.
- **P09/P10/P13 joins:** retain their store/view/producer findings and actual prior coverage. P16 supplies original response/model and bounded hydration/delivery joins, not end-to-end verification of their entire state machines. Prior complete-map prose remains subject to E033's central qualification.
- **Historical D3 performance:** reuse the original investigation with F7's shipped/reverted/projection distinctions. No new measurement claim, global performance verdict, deployed capacity certification or new baseline request.
- **Old-plan corrections:** current banners supersede compulsory migration fixtures, obsolete D3/sort prescriptions and tiny-endpoint sizing. Preserve the originals; integrate this decision table in provisional 10 rather than editing historical plans.

Proposed new claims below use current record fields without permanent E IDs. Merge overlaps centrally; source support is not independent verification. Report-local F labels identify the reasoning, not a parallel evidence register.

```json
[
  {
    "packetId":"P16","kind":"source","status":"supported",
    "statement":"Canonical ImageResponse creation performs policy enrichment, nested Argo wrapping, alias extraction and delivery signing; existing Kahuna and cropper read consumers depend on those shapes and links.",
    "scope":"P16 F1/F5: assigned writer/model/caller reads plus bounded original cropper and signing reads.",
    "limits":["No live execution or complete satellite audit.","Output-preserving mechanism optimization remains a proposal, not implemented or verified."],
    "sources":[
      {"path":"media-api/app/lib/ImageResponse.scala","sha256":"a90a092a2283b3cee9267b7820da9908ada5a51f4f338a4a1bc95508db27d5c9","lines":[58,211]},
      {"path":"kahuna/public/js/services/image/downloads.js","sha256":"0202d4d78dfa2dea0373cfd6e5d9ee7995de298e5ebc7ba1f47954cac34895a0","lines":[43,96]},
      {"path":"cropper/app/controllers/CropperController.scala","sha256":"84d64046b0168f4e3edde4f55115b986cca0d3eac0150146920c7c6f6381a98d","lines":[189,219]}
    ]
  },
  {
    "packetId":"P16","kind":"source","status":"supported",
    "statement":"D3's lean image path preserves projected source for aliases but strips heavy fields before model validation; failed validation removes image/tuple pairs, and nextSortValues derives from surviving tuples rather than explicit raw-scan progress.",
    "scope":"P16 F2/F6: current resolver, projection and result assembly.",
    "limits":["No observed live omission or disclosure asserted.","Query policy and completion integration remain P15/P17 joins; no universal snapshot requirement."],
    "sources":[
      {"path":"media-api/app/lib/elasticsearch/ElasticSearch.scala","sha256":"c563114420f0297cd5c61566258d45608886759a0cee167840a14e0899ce052d","lines":[727,746]},
      {"path":"media-api/app/lib/elasticsearch/ElasticSearch.scala","sha256":"c563114420f0297cd5c61566258d45608886759a0cee167840a14e0899ce052d","lines":[847,895]},
      {"path":"media-api/app/controllers/MediaApi.scala","sha256":"859610f8fa50e925082125cb9c7a19f92941725add7a87e771619c160e4f7a26","lines":[853,912]}
    ]
  },
  {
    "packetId":"P16","kind":"source","status":"supported",
    "statement":"The current API mapper unwraps usages, leases and collections but leaves canonical nested userMetadata unchanged; Kupua's labels accessor expects a flat labels array, and its alias string typing is narrower than server-emitted boolean alias values.",
    "scope":"P16 F2/F3: concrete source/type mismatch, not browser reproduction.",
    "limits":["No claim that every rendered field is broken.","A complete replacement normalizer and its assertions are proposed future work."],
    "sources":[
      {"path":"kupua/src/dal/grid-api-search-adapter.ts","sha256":"05e675e63ce4a50a94f010d09a2f0e2861274bc04e56584ccc2d52451b05bbeb","lines":[31,48]},
      {"path":"common-lib/src/main/scala/com/gu/mediaservice/model/Edits.scala","sha256":"104065f52d26ff27483fba938b0794226056a4458be03a4bccd8ef0e3cd64ed9","lines":[57,106]},
      {"path":"kupua/src/lib/field-registry.tsx","sha256":"6bda5cb7c8109878003365bf8e24aa4caacbed08c179281320a22786d013adbb","lines":[792,807]},
      {"path":"kupua/src/types/image.ts","sha256":"c849e620c3a36dd188cfa4ef6c086508ccd360886575e01d8a89280c05daf9be","lines":[179,206]},
      {"path":"media-api/app/lib/ImageResponse.scala","sha256":"a90a092a2283b3cee9267b7820da9908ada5a51f4f338a4a1bc95508db27d5c9","lines":[411,431]}
    ]
  },
  {
    "packetId":"P16","kind":"source","status":"supported",
    "statement":"Selection owns a directly constructed ES datasource; hydration preserves selection on thrown failure but removes successful omissions, while standalone detail uses a cancellation-guarded datasource singleton read. Strangler-only routing and empty-on-failure bulk mapping are insufficient migration changes.",
    "scope":"P16 F4: bounded original constructor, hydration, singleton and adapter reads.",
    "limits":["Not a full selection/history lifecycle review or executed test.","Guarded overlay publication and logical batch failure semantics remain a recommended contract."],
    "sources":[
      {"path":"kupua/src/stores/selection-store.ts","sha256":"0a4585831e65de79eb69de17a9d725dc771470013ffb26c5352bf66bc37c8394","lines":[344,358]},
      {"path":"kupua/src/stores/selection-store.ts","sha256":"0a4585831e65de79eb69de17a9d725dc771470013ffb26c5352bf66bc37c8394","lines":[538,650]},
      {"path":"kupua/src/components/ImageDetail.tsx","sha256":"96ef263e395375da1c0939ca8f613e6a403e1b551934de80c0cae1abb41ee71b","lines":[238,273]},
      {"path":"kupua/src/dal/strangler-adapter.ts","sha256":"530547cf2430d174e84693b3a705a18e5dbee1edd1bb8e90a692cbb0963fa7f3","lines":[27,38]}
    ]
  },
  {
    "packetId":"P16","kind":"source","status":"supported",
    "statement":"Kupua's current media URL builders depend on development S3/imgproxy configuration rather than returned API URLs, and service discovery leaves client configuration undefined; replacing browser ES reads does not establish deployed media/bootstrap completion.",
    "scope":"P16 F8: helper implementations, not live deployment or startup-call verification.",
    "limits":["No auth files, credentials, proxies or services accessed.","Production reachability, transform equivalence and URL expiry handling remain unverified."],
    "sources":[
      {"path":"kupua/src/lib/image-urls.ts","sha256":"34d20901d4be59f39a25c2792f167e9e7a678bc28290ac0618a0f44fc69ecc57","lines":[31,55]},
      {"path":"kupua/src/lib/image-urls.ts","sha256":"34d20901d4be59f39a25c2792f167e9e7a678bc28290ac0618a0f44fc69ecc57","lines":[195,282]},
      {"path":"kupua/src/dal/grid-api/service-discovery.ts","sha256":"863c7f3fbc345262b7b1e31a5fea53a0de4466018dfa1c258c9a173852e4a240","lines":[33,121]}
    ]
  }
]
```

## 5. Exact Coordinator Integration and Dependencies

1. Check the 31 assigned and 22 supplemental receipts against current bytes, then accept P16 only as bounded reading. Append P16 full-text/line-range receipts using the existing schema. Preserve every prior P01-P14 receipt and current read/partial/stale state; partial P16 reads must not downgrade earlier full reads or clear staleness by implication. No `verified` promotion. Administrative inputs confer no product coverage. Allocate permanent claim IDs centrally only after checking originals and merging overlap.
2. Carry section 1's decisions into coordinator-owned **PROVISIONAL report 10**, not into the old plans. Do not reopen candidate drafting, dispatch more packets or extend tooling/schema. Stop for operator review after integrating P15-P17.

| Integration Request | Exact Open Question / Consequence | Owner at This Bounded Checkpoint |
| --- | --- | --- |
| Image membership/completion join | How do P15 query policy and P17 ordinary paging distinguish raw hits, emitted images, aligned tuples and complete execution, including a page where every raw hit is omitted? Keep rank/key/window coordinates coherent without browser-side visibility filtering or an unbounded refill loop. | Coordinator integrating P15/P17 with F2/F5/F6. P15 draft was not a source for this report. |
| D9 / existing selection-owner dependency | Adopt result-carried overlays and route the direct constructor. Set cap, concurrency, duplicate/order policy and distinction between missing/hidden IDs versus failed/malformed items; guard hydration and detail commits before adding overlay writes. No useful selection-limit reduction. | Coordinator's D017/selection-enrichment integration; unresolved parts explicit in provisional 10, no new dispatch. |
| Projection/model/config join | Check every consumed source leaf and configured alias, boolean/heterogeneous alias values, optional asset dimensions/MIME, complete relationship dates and original-metadata advisory behavior. Preserve shared GET's full include contract. | Coordinator's D024/configuration/model join, retaining unread config and assertion work. |
| Bulk and writer cost decision | Existing 200-image measurements rule out calling enrichment free, but do not choose a new cap. Treat output-equivalent canonical optimization separately from delivery/link omission. Name a precise bulk/deployed unanswered question before seeking authorization for future measurement. | Coordinator/operator decision; no experiment, writer implementation or D3 hold created by P16. |
| Delivery/bootstrap | Choose reachable/authenticated API/satellite/media routing, startup config source, required image links, URL expiry/refresh and transform equivalence. Preserve optional satellite absence and download semantics. | Coordinator's deployment/delivery join; auth implementation and live infrastructure remain unread/unobserved here. D033 separate. |
| E033 and incomplete execution | Preserve the already-qualified central record and report 04/R6 provenance. Do not use P13's old complete-map prose or a short enriched page as proof of complete traversal. | Coordinator plus P17 integration; no repair or rerun. |

Future implementation assertions should exercise canonical-to-flat edits/labels/file metadata and false aliases, top-level singleton actions/links, mixed missing/hidden/errored bulk items, chunk cancellation without selection loss, guarded detail/hydration overlays, complete special-date arrays, and survivor-versus-raw continuation. Existing assigned tests establish only the narrower assertion families listed above. These are contract acceptance needs, not an instruction to create/run tests in this mandate or redo established browsing performance.

## 6. Checks and Limits

- Executed the exact authorized `node kupua/exploration/experiments/api-boundary/api-boundary-review.mjs packet P16`; ID, ready status, strong class, 31 assignments and report path matched. Confirmed the report did not exist before writing. Large packet output was truncated by tooling; bounded structured extraction recovered the full assignment list without reading unrelated register contents.
- Executed read-only `node kupua/exploration/experiments/api-boundary/api-boundary-review.mjs check`: **no errors**, five warning messages concerning three stale documents, and **readyForSynthesis: false**. The warnings concern AGENTS receipt/inventory/current-byte mismatch and existing human-directive-copy/changelog staleness. They remain intact. P16 was not integrated by this delegate.
- Fingerprints were captured after the declared text reads using Node `fs`/`crypto`, with regular-file/symlink checks on named inputs. No Node Git child process, suite, operational script or network request was used. Metadata extraction does not constitute semantic reading. The report's immediate post-write check validates JSON, exact assignment accounting, hashes, full/partial/unread partitions, local references and claim-source-within-receipt boundaries; actual results are returned at handoff.
- Immediate post-write validation passed with no errors: 31 assigned receipts (26 full, five partial), 22 supplemental receipts (11 full, 11 partial), six administrative receipts, all 59 current hashes, five claim proposals with 18 source triples, 71 local links, complete read/unread partitions and the six-section structure. The sensitive-pattern check found no matches. These are document/bookkeeping checks, not semantic or runtime verification.
- Only this exact report was written, via `apply_patch`. No registers/evidence, worklog, routing, AGENTS, changelog, old plan/report, product, tooling, configuration or safeguard was edited. No Git mutation, subdelegation, app/browser/service, test/build/performance run, live-system operation, credential access or auth-link traversal occurred.
- Source assertions were read, not executed. Historical measurements retain date/topology/version/projection limits. Full assigned scope is accounted for, not the whole repository or complete transitive dependency graph. No semantic coverage from path/hash counts; no verified promotion, comprehensive claim, deployed API-only readiness or production-capacity conclusion.
- No real identities, emails, hosts, signed URLs, credentials or raw live bodies are reproduced. Public code fixtures were read without copying identity values. D033 remains untouched and nonblocking. Stop after this report and integration handoff.