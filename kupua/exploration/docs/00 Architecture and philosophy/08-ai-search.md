# AI Search

Kupua supports text-ranked search in both data modes and image similarity in
media-api mode. Both publish a finite ranked set for browsing. CQL and other
filters constrain the candidate pool; the ranking signal determines which
images from that pool appear in the result set.

## Inputs and Availability

Text search uses the separate URL parameter `aiQuery`; it is not part of the
CQL `query` string. The expandable [AI input](../../../src/components/AiSearchInput.tsx)
keeps its editing text locally and publishes it to the URL with a debounce.
Collapse or Escape stashes the text and removes `aiQuery`; reopening restores
it. Clear leaves the input open, and blurring an empty input collapses it.

The input is shown only when AI is available. In API mode, startup discovery
checks the media-api root's `ai-search` relation. A failed root read or missing
relation leaves the capability unavailable for the session. In direct-ES mode,
the startup health check uses the Vite Bedrock proxy. API mode does not use the
browser Bedrock client or the direct-ES datasource.

An optional URL-only `vecWeight` controls text ranking. Collection filters and
text AI cannot coexist: collection navigation clears AI. The API also supports
`similar:<image-id>` as a ranking signal, with filters but not free text or
`aiQuery`. A conflicting similarity/text query is rejected locally with a
message. Similarity is not supported by the direct-ES datasource.

## Ranking by Data Mode

The search store calls the selected datasource's `searchByAi`; the
[DAL contract](../../../src/dal/types.ts) returns ranked hits, browse metadata
and optional filtered-pool metadata.

### Media API

The [API adapter](../../../src/dal/grid-api-search-adapter.ts) sends one
`GET /images` with `useAISearch=true`, the original CQL in `q`, separate
`aiQuery` when present, admitted filters and `length=200`. It forwards
`vecWeight` only when it is a finite number in `[0, 1]`; otherwise the server
default applies. Search sort is not sent as the ranking order. For similarity,
the `similar:` term in `q` supplies the image ranking signal.

For text AI, [media-api](../../../../media-api/app/controllers/MediaApi.scala)
defaults `vecWeight` to `0.85`. At zero it uses lexical search; at one it uses
semantic KNN; between them it runs lexical and semantic searches in parallel.
The semantic side is rescored lexically, cosine similarities are calculated
for candidates, and [fusion](../../../../media-api/app/lib/elasticsearch/HybridResult.scala)
deduplicates and combines normalized scores using the requested weight. The
server ranks up to its configured result limit and truncates to the requested
length. Image similarity uses the source image's embedding for KNN; a missing
or inaccessible embedding yields no ranked hits.

The API response includes the total and ticker counts for the filtered pool,
not just ranked hits. The adapter preserves server order using descending
`__aiScore` ordinals and maps the pool metadata separately. API image
enrichment is published with the committed results.

### Direct Elasticsearch

The [ES adapter](../../../src/dal/es-adapter.ts) uses a browser request to
the [Bedrock proxy](../../../scripts/bedrock-embed-proxy.mjs) for the text
embedding, followed by an ES search with the remaining query and filters as a
pre-filter. The vector field is configurable; its default is
`embedding.cohereEmbedV4.image`.

The direct adapter defaults `vecWeight` to `1`, parses and clamps it to `[0, 1]`,
and returns at most 200 hits. At `1` it uses KNN; at `0` it uses BM25 without
an embedding request. For an intermediate weight it probes the maximum BM25
score, scales the lexical boost, and combines lexical and KNN clauses in one
filtered query. This is a different algorithm from media-api fusion. The adapter
retains ES scores as `__aiScore` and concurrently requests the filtered-pool
count and tickers; if that count fails, pool metadata is absent.

## Results, Sorting and Navigation

The [search store](../../../src/stores/search-store.ts) commits the ranked
hits as one in-memory buffer, with `total` equal to the number of loaded hits.
`aiPoolTotal` is separate and can be larger or unavailable. Ranked search does
not use PIT pagination, a position map or the new-images poll. Synthetic sort
tuples accommodate the store's cursor-shaped interface; they are not valid ES
pagination cursors. The finite buffer and its browse total prevent ordinary
extension and seek from using them.

Relevance and upload-time sorting are available for ranked results; other sort
choices remain visible but disabled. Entering AI selects relevance, and leaving
it restores the saved ordinary sort when relevance is still selected. Sorting
the same ranked set is local: `resortAiBuffer` uses `__aiScore` to restore
relevance or orders by upload time, without another ranking request. A pending
search adopts the latest supported sort for the same query; a superseded search
cannot publish its results.

Search transitions use the shared continuity and focus owners. An available
target in the finite ranked set can be placed and focused; a missing target
resets to the top rather than walking ordinary-search neighbours. On exit,
ordinary search resolves the target under the destination query and order;
the synthetic ranked tuple is not used as an ordinary cursor. Density changes,
detail traversal and history use the shared browsing machinery. See the
[focus and position guide](02-focus-and-position-preservation.md) and
[history guide](04-browser-history-architecture.md) for their policies.

## Counts and Facets

Pool totals and ticker badges describe the whole prefiltered population. Facet
and related aggregation requests instead describe the loaded ranked set. The
store's [aggregation decorator](../../../src/lib/ai-search-params.ts) adds
the loaded IDs to the request, sorted for stable scope across local re-sorts.
For similarity it removes the `similar:` term before the aggregation request.
Known-empty ranked membership returns `null`, so callers publish empty
aggregations locally rather than issuing an unrestricted request. Typeahead
uses its separately owned scope.

## Failure Handling

- API text AI treats refused, unreadable or unreachable responses as absence:
  the store publishes an empty ranked result without a toast or ES fallback.
- API similarity read failures produce a recognizable search error. A
  similarity/text conflict produces a separate message and no ranked request;
  similarity in direct mode produces no ranked request.
- Direct-mode embedding or ES errors reach the store's search error state; a
  `503` also shows an AI-unavailable toast. The URL retains the query.
- Cancellation and search-generation checks prevent obsolete ranked results
  from being published. Direct embedding requests receive the abort signal;
  the parallel direct pool-count request has no signal.

The [component reference](component-detail.md#ai-search-dal-storessearch-storets-libai-search-paramsts)
summarizes ownership, and the [API infrastructure guide](../../../src/dal/grid-api/README.md)
describes data-mode selection and discovery.
