# Kupua backend → main: PR-impact checklist

A living reminder of **what future backend PR descriptions must disclose**, not a
merge diary, implementation plan or proof of compatibility. Include only the items
relevant to the proposed PR's actual diff against current main. Recheck code and
tests before making any claim; old branch commits are not the review boundary.

## Keeping this lean

- Update in place when a non-trivial main integration or backend change alters
  existing-caller behaviour, isolation, authorization, response shape or resource use.
- Do not record import conflicts, unrelated upstream changes, conflict resolutions,
  commit histories, test-run totals or draft PR descriptions. Remove obsolete items.
- Upstream fixes belong to the baseline: disclose our adaptations, not main's work
  as a new Kupua feature. A clean textual merge does not establish compatibility.

## Must disclose when included in the PR

- **Kupua-only hosting configuration:** [KupuaPage](../../../kahuna/app/lib/KupuaPage.scala)
  injects initial API/collections bootstrap, per-user paid-image default and allowlisted
  site settings, including existing upload transport and optional byte limit.
  Existing-root service discovery replaces former metadata/auth injection; independent
  default-off editing/upload startup preferences do not grant server authority.
  The existing Kupua-only WebAssembly script allowance remains; active hosting
  preserves inherited `connect-src` without an upload-storage addition. Ordinary
  Kahuna policy
  generation (`KahunaConfig`), editing, stage/iframe boundaries, authorization
  and service CORS/CSRF remain unchanged.
  Distinguish representative local and deployed TEST ingestion success from blocked
  laptop-to-TEST trials and broader unverified workflows;
  source/fixture tests do not certify every deployment's effective configuration.
- **Local Kupua development routing and upload CORS:**
  [the nginx template](../../../dev/nginx-mappings.yml.template) maps `kupua.media`
  to port 3000 for the local Vite frontend. The
  [development storage template](../../../dev/cloudformation/grid-dev-core.yml)
  adds only `https://kupua.media.local.dev-gutools.co.uk` to the local ingest
  bucket's existing allowed origins. Existing Kahuna origin, methods and headers
  remain; no wildcard or TEST/PROD bucket-policy change is included. This is a
  separate local-development policy addition, not unchanged CORS everywhere.
- **Existing AI/API surface:** [MediaApi](../../../media-api/app/controllers/MediaApi.scala)
  adds conditional `ai-search` discovery and opt-in `aiQuery` ranking text to
  `GET /images`. Explain ranking-text versus filter-query meaning, response embedding
  omission for explicit AI requests, and preservation of main's behaviour without
  the opt-in. Include the discovery change even when ordinary search is unchanged.
- **Shared response code:** [ImageResponse](../../../media-api/app/lib/ImageResponse.scala)
  accepts `includeEmbedding`, defaulting to `true`. Identify callers selecting another
  value and show that existing callers retain their response shape.
- **Shared query/model changes:** [SearchParams](../../../media-api/app/lib/elasticsearch/ElasticSearchModel.scala)
  and [QueryBuilder](../../../media-api/app/lib/elasticsearch/QueryBuilder.scala)
  carry/apply `hasRightsAcquired` for POST reads; GET deliberately leaves it unset.
  State that boundary and its legacy regression coverage—not “no shared-code changes.”
- **New endpoint admission:** [ImageQueryController](../../../media-api/app/controllers/ImageQueryController.scala)
  uses main's `deletedImageUploaderScope`; its body decoder uses `Parser.runResult`
  for defaults and rejects malformed queries before dispatch with HTTP 422 and
  `invalid-uri-parameters`. Disclose the replacement of the POST-only composition
  logic and prior malformed-query fallback. Absent POST q still applies defaults;
  unchanged legacy GET absent-q behaviour is not a promise of whole-path parity.
  Kupua's mapper forwards original q, explicitly using empty q when absent; do not
  describe that client contract as changing legacy GET's omitted-q behaviour.
  The shared body decoder is strict: the body must be an object, every field has a JSON
  type, and `null` reads as absent except `ids`. A wrong type answers 400
  `invalid-params`; a well-typed but unacceptable value (date, status, empty ID list,
  vector weight, invalid q) answers 422. `ids` and list filters are string arrays (as
  mget); absent `ids` means no ID restriction, so a malformed scope can never widen to
  the whole library. Unknown fields are ignored. Legacy GET keeps its comma-separated
  query parameters; there is no comma-string compatibility in POST.
- **New read contracts and cost:** for the included [POST routes](../../../media-api/conf/routes),
  state access controls, input/work bounds, response omissions, incomplete-execution
  handling and PIT lifetime where applicable. Explain extra Elasticsearch work and
  cancellation limitations; new routes still share service resources. Separate lean
  read handling in [ElasticSearch](../../../media-api/app/lib/elasticsearch/ElasticSearch.scala)
  from existing GET response handling.
  Branch-only `POST /images/mget` is one realtime Elasticsearch multi-get by ID (not a
  search, so no search query timeout applies), up to 200 IDs; during a running index
  migration both indices are requested, preferring the migration copy as
  `GET /images/:id` does. Per-document failures answer 503. Existing GET and Kahuna
  paths are unchanged.
  The branch-only search-after, window, rank, sort-profile, keys and count actions
  accept up to 192 KiB of JSON instead of Play's default 100 KiB. Disclose the larger
  per-request buffer and the existing query work now admitted for large Upload scopes.
  This is a byte budget, not a batch-size or concurrent-capacity guarantee. The
  query model, authentication, legacy GET, aggregations, mget and global Play
  configuration are unchanged by this adjustment.
  U6c optionally matches literal prefix/contains on one field before popularity limiting,
  and acknowledges only matched reads with `matchedField`. Describe the separate text/size
  bounds, fragment-specific typing traffic and shared-cluster cost. Neither the limited
  TEST probes nor the result cap establish concurrent capacity. No mappings or legacy
  suggestion endpoints change; Kupua uses prefix only in media-api modes.

## Before describing a change as additive

- [ ] Identify every changed path reachable by existing GET/Kahuna callers, including
      discovery, shared models/builders and serializers; name intentional changes.
- [ ] Cite relevant legacy controls and new-path tests. For integration repairs,
      confirm the regression failed first, then passed; report untested boundaries.
- [ ] Obtain a cold review of the proposed diff against current main and its tests,
      specifically checking upstream preservation and existing-caller effects.
- [ ] Distinguish backend acceptance, Kupua API-mode integration and direct-ES parity.
      Direct-ES alignment comes last; do not imply whole-mode parity from API tests.

Issue status and detailed acceptance belong in the [bug backlog](bug-backlog.md),
not here. This checklist is not authorization to merge, implement, commit or use live systems.
