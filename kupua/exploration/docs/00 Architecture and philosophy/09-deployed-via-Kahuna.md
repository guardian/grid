# Deployed via Kahuna

How Kupua runs when Kahuna serves it, and where every piece of server-owned data comes from.
The startup map below separates Grid's backend choices from Kupua's frontend and
image-delivery choices. The implementation sections describe the current state.

## Data-mode policy

Hosted Kupua uses media-api, never the
direct-Elasticsearch datasource or direct ES requests. API failure, empty results
or missing/invalid hosted configuration must not select ES. Laptop builds can
explicitly select direct-ES mode; it is not a hosted architecture.

Failure must not crash the shell, but required API data is not optional enrichment
over an ES baseline. Distinguish failed requests from successful empty results and
show an appropriate unavailable/error state at the owning UI. Genuinely optional
enrichment may be omitted. Do not build alternate data paths or retry machinery
merely to conceal API failure. Existing display defaults and calculations on
already-returned fields are not datasource fallback.

## Serving and configuration

### Frontend bundle versus server settings

- `npm --prefix kupua run build:hosted` builds with `VITE_HOSTED=true` and
  `VITE_USE_MEDIA_API=true` into `kahuna/public/kupua`, with settings only from
  `hosted/.env.hosted` ([vite.config.ts](../../../vite.config.ts)).
- Kahuna serves that page to users who opted in: `/kupua/on` sets the cookie, `/kupua/off`
  clears it and returns to Kahuna ([KahunaController.scala](../../../../kahuna/app/controllers/KahunaController.scala)).
  The page carries its own Content Security Policy.

[KupuaPage](../../../../kahuna/app/lib/KupuaPage.scala) preserves Kahuna's inherited
`connect-src`. Its only active policy transformation adds the existing
`'wasm-unsafe-eval'` allowance to `script-src` for Justified layout; it does not
grant JavaScript eval. Upload storage must already be permitted by the inherited
policy. Transport and optional byte-limit injection do not add browser permissions.

Local Kahuna serves the last hosted bundle built from the local checkout, including
any uncommitted source at build time. It does not use Vite or the normal `kupua/dist`
output. The built page is reread per request, so a hosted rebuild followed by browser
reload does not require restarting local Grid. Grid's no-flags/`--use-TEST` choice
selects backing services, not a different frontend bundle. Remote hosting serves the
bundle packaged in the deployed artifact; pushing source alone does not update it.

The hosted build's env file supplies build-time settings, not editing rollout policy.
Kahuna supplies the initial API address and site settings, not editing gates or satellite
addresses. `/kupua/on`, building the bundle and choosing a TEST data source do not
themselves enable editing.

### Local and deployed upload boundaries

Upload destination configuration, loader authentication/CORS, document CSP and
storage CORS are independent boundaries. Hosted pages inherit Kahuna's CSP;
Vite does not. Each browser origin needs its own storage CORS allowance for the
PUT method and headers, including `content-type` and `x-amz-meta-media-id`.

Grid's `--use-TEST` selects local Kahuna/media-api/auth with TEST satellites and
backing resources. The launcher overlays TEST Kahuna and media-api configuration,
not TEST common configuration. Effective host upload settings can therefore
disagree with the loader. This mode does not itself grant storage CORS access or
change document policy.

Storage acknowledgement, queue-notification delivery, processing and image
visibility are separate outcomes. A failed browser transfer is uncertain, not
proof of rollback or permission to replay. The Search arrival ticker is a
separate poller, not an upload-success signal. The
[upload contract](../../../src/dal/grid-api/README.md#upload-transport-and-jobs)
owns submission, recovery and follow-up semantics.

### Startup decision map

Commands below are written from the repository root. The two `start.sh` scripts are
different programs; their identically named `--use-TEST` flags are not interchangeable.

**Grid chooses the services and backing resources. Kupua chooses how the frontend
connects and how images are delivered.** First choose a Grid mode if you need local
Grid, then a frontend. These examples do not authorize shared-environment work.

#### 1. Choose Grid's backend

```mermaid
flowchart TD
  GridChoice{"Grid backend?"}
  GridChoice -->|Local|GridLocal["./dev/script/start.sh"]
  GridChoice -->|TEST|GridTest["./dev/script/start.sh --use-TEST"]
  GridLocal --> AllLocal["All Grid services locally; local ES on 9200 and LocalStack"]
  GridTest --> Mixed["Local auth, media-api and Kahuna; TEST ES and other satellites"]
```

**Data-loss warning:** Grid's TEST branch runs `docker compose down`. The current
Grid ES container has no persistent data mount, so this can discard the local index
without `--clean`; see [GRID-021](../bug-backlog.md#grid-021). The local branch stops
matching TEST tunnel processes and starts Docker Compose. Neither branch repairs
missing LocalStack resources: that belongs to
[Grid setup](../../../../docs/01-setup/03-running-setup.md), which regenerates local
configuration. Preserve custom settings before rerunning setup.

#### 2. Choose Kupua's frontend

```mermaid
flowchart TD
  Frontend{"Which frontend?"}
  Frontend -->|Hosted|Hosted["Build hosted bundle; open Grid /kupua/on; no Vite"]
  Frontend -->|Vite|Source{"Image data connection?"}
  Source -->|Local API|LocalApi["--use-media-api --canonical-media"]
  Source -->|Deployed TEST API|DeployedApi["--use-deployed-media-api --canonical-media"]
  Source -->|Temporary direct ES|Direct{"Which ES? No editing"}
  Direct -->|Local samples|SampleEs["No mode flags; Kupua ES on 9220"]
  Direct -->|TEST|TestEs["--use-TEST; TEST ES tunnel"]
  LocalApi --> ViteOnly["Uses the Grid backend above; no Kupua ES/tunnel/media-proxy setup"]
  DeployedApi --> DeployedSetup["Bypasses local Grid; no Kupua ES/tunnel/media-proxy setup"]
```

The API examples above use **canonical media**: image URLs returned by media-api.
Omitting `--canonical-media` selects legacy local delivery proxies and TEST setup.
Kupua's `--use-TEST` cannot be combined with either API selector; Grid's own launcher
independently chooses the local API's backend. Both API modes with canonical media
skip Docker, ES discovery, tunnels and media proxies. Both canonical API paths still
load TEST site settings from S3 before Vite serves the application.
Legacy API proxy delivery assumes TEST images; use canonical media for an all-local corpus.

The diagrams show the simplest paths. The table includes the legacy variants:

| Command | What it starts or selects | Effect on Kupua |
|---|---|---|
| `./dev/script/start.sh` | Grid's local services and local dependencies | Kahuna can serve the existing hosted bundle after `/kupua/on`; no Kupua Vite server is needed. |
| `./dev/script/start.sh --use-TEST` | Local Grid services configured against TEST backing services; downloads media-api and Kahuna TEST configuration | Kahuna still serves the locally built Kupua bundle, but its API/data and effective server settings come from this Grid setup. |
| `./kupua/scripts/start.sh --use-media-api --canonical-media` | Kupua's Vite server, reading the already-running local Grid API and its returned media URLs | Does not select or change Grid's backing data and skips Kupua ES/tunnel/media-proxy setup. |
| `./kupua/scripts/start.sh --use-media-api` | Kupua's Vite server and legacy TEST discovery/setup for its media proxies | Reads the already-running local Grid API; the TEST setup does not reconfigure that Grid API. |
| `./kupua/scripts/start.sh --use-deployed-media-api --canonical-media` | Kupua's Vite server reading deployed TEST media-api directly, with returned media URLs and TEST S3 settings | No local Grid, Docker, ES discovery, tunnel or media proxy setup; omitting `--canonical-media` retains legacy setup. |
| `./kupua/scripts/start.sh --use-deployed-media-api` | Same deployed TEST API, with legacy TEST setup and local media proxies | Not the local-API path; live verification of this transport change is pending. |
| `./kupua/scripts/start.sh` | Kupua's sample ES, normally port 9220, separate from Grid's local ES on 9200 | Temporary direct-ES path; no editing. |
| `./kupua/scripts/start.sh --use-TEST` | Kupua's direct-Elasticsearch TEST mode | Not an API-mode editing topology; direct-ES editing is unavailable. |

Source: [Grid launcher](../../../../dev/script/start.sh) and
[Kupua launcher](../../../scripts/start.sh). Starting Grid against shared backing
services requires separate authorization; these examples do not grant it.

Ordinary [synthetic E2E](../../../e2e/README.md#local-projects-and-ports) uses its own
Vite servers and local sample ES, not the interactive Vite app, hosted bundle or TEST tunnel.

#### Every recognized start flag

The mode choices above compose with the modifiers below. These are the flags the
two start scripts recognize, not setup flags or every environment/config setting.

| Grid flag (`./dev/script/start.sh`) | Meaning |
|---|---|
| `--use-TEST` | Stop local Compose services; open/reuse TEST ES tunnel; download TEST API/Kahuna config; run local auth/API/Kahuna only (`runMinimal`). Without it, use local dependencies and `runAll`. |
| `--with-local-auth` | Skip the AWS credential precheck for an already configured local-auth setup. |
| `--no-auth` | Also skips that precheck. The launcher does not itself disable auth or rewrite its provider; generated configuration owns that. |
| `--debug` | Enable JVM debugging on port 5005. |
| `--ship-logs` | Set `LOCAL_LOG_SHIPPING=true`. |

Auth flags do not choose a data environment or grant TEST access. Grid's launcher
does not validate unknown arguments or use a positional service name to choose apps;
its mode chooses the [sbt service group](../../../../build.sbt#L82).

| Kupua flag (`./kupua/scripts/start.sh`) | Meaning |
|---|---|
| `--use-media-api` | Use the already-running local API. Without canonical media, also enter legacy TEST startup setup. |
| `--use-deployed-media-api` | Use deployed TEST media-api; legacy TEST setup only without canonical media. |
| `--use-TEST` | Select temporary direct-TEST ES mode; cannot combine with an API selector. Does not reconfigure local Grid. |
| `--canonical-media` | API modes only: use returned media URLs instead of local S3/imgproxy delivery. |
| `--skip-es` | In default local direct-ES mode, skip ES startup/wait and sample-data checking. Does not skip the TEST setup branch. |
| `--skip-data` | Skip local sample-data loading, not TEST discovery or other infrastructure setup. |
| `--skip-install` | Skip dependency installation/checks, not infrastructure setup. |

**Combination rules:** the two API selectors are mutually exclusive. Canonical
media without an API selector is rejected. Explicit `--use-TEST` with either API selector
is rejected before side effects. API modes without canonical media retain legacy TEST
media setup internally, without changing the selected image-data API. Canonical API paths omit ES/sample setup,
so `--skip-es` and `--skip-data` add nothing there. Use canonical media, not those skip
flags, to avoid deployed-API tunnel setup. Unknown Kupua flags are rejected; `--media-api` and
`--deployed-media-api` are not accepted spellings.

#### Login and verification are separate choices

Follow the [service transport rules](#local-test-and-hosted-service-transport): local
metadata/auth use local proxies; exact allowlisted TEST origins use direct requests
with TEST-scoped browser cookies. Hosted uses its discovered addresses directly.
Changing data or media-delivery flags does not enable editing: Joshua's startup
preference, image capabilities and server authorization still apply. Controls
dispatch through their operation-specific validated command boundaries.

### Editing support by frontend

This table describes implemented code support, **not enablement or live verification**.
Supported label editing captures one label and runs groups of up to 100 eligible images, requires
the temporary startup preference and valid service discovery, and remains subject to image capabilities and server
authorization. Thumbnail/full-image delivery does not change operation support.

The actual API-mode single/multi metadata panels also expose the ordinary text/date,
Location, People, Keywords, Photoshoot and collection-membership controls described in
the [component reference](component-detail.md#metadata-field-owners).
Ordinary metadata, Labels, Guardian Rights and [manual Leases](07-syndication-and-leases.md#manual-editing-in-api-backed-kupua) use the shared editing preference, pacing and per-image authority. The label matrix below describes topology support, not a separate flag for each field. Hosted commands follow discovered service origins directly; the Vite Leases proxy admits only supported methods and paths on its fixed destination. Collection membership, tree commands, Photoshoot and Library use the same editing preference and their operation-specific commands. Configured-domain editors are not connected.

| Frontend path | Add label | Remove label | Enablement source |
|---|---|---|---|
| Vite with `./kupua/scripts/start.sh --use-media-api`, with or without `--canonical-media`; local Grid may use local or TEST backing data | Code-supported | Code-supported | Saved origin-scoped startup preference |
| Vite with `./kupua/scripts/start.sh --use-deployed-media-api`, with or without `--canonical-media` | Code-supported | Code-supported | Same preference; browser cookie and CORS boundaries apply |
| Kahuna-hosted `/kupua/on`, local Grid or deployed DEV/TEST | Code-supported | Code-supported | Same preference, no Kahuna editing configuration |
| Direct-ES, including `./kupua/scripts/start.sh --use-TEST` alone | Unavailable | Unavailable | No editing enablement in this mode |

Kahuna's opt-in is limited to DEV/TEST and excludes iframe pickers.

### Editing preference and service discovery

Settings > **Hello, Joshua**, with the Material Vaping Rooms icon, and Shift+F12 open one
temporary **Allow editing** checkbox and an independent **Allow real uploads**
checkbox. **Apply and reload** saves `kupua-allow-editing` and
`kupua-allow-uploads` in localStorage and reloads. Missing, malformed or inaccessible storage is off. Each
preference is captured at startup, not rechecked as a live switch. Other same-origin
tabs pick it up on their next reload; different frontend origins are independent.
`/kupua/on` is a path, not another storage area. Changing backing data at an unchanged
frontend origin retains the preference. Editing drafts/receipts remain in-page.
Upload separately retains allowlisted tab-session descriptors with known canonical
members and lightweight attempt outcomes; reload marks unfinished work interrupted,
without retaining bytes, capabilities or authority. No automatic replay or durable
operation system is introduced.

Search/Upload file entry, local batch selection, recent-library browsing and recovery
use the same client owners in Vite and compiled hosted builds. They require no
Vite-only globals, new host setting or CSP allowance. The existing upload opt-in,
service discovery, current session and server authorization still govern ingestion;
recent-library reads do not enable mutations.

Upload additionally requires the optional allowlisted `gridConfig.upload` topology
and limit projection, the advertised loader contract and upload permission. The
laptop TEST-settings projection supplies this without retaining bucket names;
it does not verify that a local loader uses those TEST settings. Kahuna's hosted
configuration producer supplies transport and optional byte limits without
bucket names or capabilities. The
[topology section](#local-and-deployed-upload-boundaries) describes the independent
configuration, document-policy and storage-CORS boundaries. See the
[upload transport contract](../../../src/dal/grid-api/README.md#upload-transport-and-jobs).

The startup preference is a client admission gate, not server authorization.
Server permissions and resource capabilities still govern each command.
Direct-ES mode is read-only.

Media-api's existing root directory is read once per page and retained in memory,
including failure. Its `edits` relation supplies metadata-editor's service origin;
`session` supplies the exact auth `/session` URL. Reload picks up changed addresses.
There is no per-edit rediscovery, polling, localStorage address cache or guessed host.
Service discovery is not permission: every mutation still needs the captured image's
own edits resource and exact advertised label resource, plus server authorization.
Missing/invalid discovery leaves the dependent action unavailable, never selecting ES.

#### Local, TEST and hosted service transport

The advertised address selects each service's transport independently. Kupua's API
mode flag identifies media-api, not the location of every satellite or its backing
Elasticsearch. In particular, local Grid started with `--use-TEST` can advertise TEST
metadata-editor while auth remains local; guessing one shared domain suffix is wrong.

| Frontend and advertised service | Metadata/auth transport |
|---|---|
| Vite; exact allowlisted local service origin | Fixed local Vite proxy. |
| Vite; exact allowlisted TEST service origin | Direct credentialed browser request to TEST. |
| Vite; explicitly configured custom service origin | Matching fixed custom Vite proxy. |
| Hosted Kupua | Direct requests to validated discovered origins, unchanged by the laptop routing choice. |
| Direct-ES mode | No editing; no satellite proxies registered. |

The distinction matters for login cookies. A TEST-scoped cookie accompanies requests
to TEST, not requests to a local-origin Vite proxy. Signing into TEST in the same
browser does not make that cookie available to the local proxy. Direct TEST requests
let the browser attach the appropriate cookie normally; Kupua neither copies cookies
between environments nor acquires credentials for Vite. Local services retain local
authentication and proxy transport.

Direct requests also require the destination service to permit the frontend origin
through CORS, including credentials and the required methods/headers. Grid's effective
allowlist comes from `security.cors.allowedOrigins`; changing a local configuration
does not change a deployed TEST service's policy. TEST metadata-editor already permits
`https://kupua.media.local.dev-gutools.co.uk`: credentialed direct GET and POST/DELETE
preflight checks establish that no additional CORS configuration is needed for this
origin on that service. They do not establish mutation permission or successful writes,
and must not be generalized to other services. Normal TEST login is still required.

Service routing needs no unauthenticated startup directory request, ES lookup or SSH
tunnel. Optional `VITE_GRID_METADATA_ORIGIN` and `VITE_GRID_AUTH_ORIGIN` remain explicit
custom routing settings, not rollout switches. Known local/TEST destinations need no
manual settings. Reloading the page picks up changed advertised addresses without
restarting Vite; changing Vite's proxy configuration itself requires a restart.

Vite admits only supported exact method/path shapes for proxied traffic, never an
arbitrary request-supplied upstream URL. Direct TEST requests do not pass through
Vite's guard: command/resource validation, redirect refusal and server authorization
still apply. Transport selection is implemented in
[proxy-target.ts](../../../src/dal/grid-api/proxy-target.ts); the
[API contract](../../../src/dal/grid-api/README.md#step-2-command-boundary) owns the
detailed validation and command outcomes.

This command router currently covers metadata-editor and auth, not every Grid
service. Collections has a separate credentialed read path: Vite API mode follows
media-api's advertised `collections` link, while hosted builds retain Kahuna's injected
address. Neither uses a laptop collections override or falls back to another service
when discovery fails. Local direct-ES uses localhost:9010; direct-TEST has no tree.
Collection-count caching remains per tab and rights scope, but resets when the resolved
Collections service address changes. Unchanged addresses retain cached empty and
nonempty results; replacing an index behind the same addresses is not detected. See
the [Collections guide](06-collections.md#4-store-shape-collection-storets) for cache
identity, request coordination and a targeted development reset. Cropper saves use
the [crop command owners](mutation-architecture.md#2-who-owns-the-work), with
validated per-image resources and authentication/CORS checks. Service discovery
does not provide an unrestricted forwarding mechanism or authorize a write.

The directory does not replace site settings. Kahuna still supplies initial media-api
bootstrap, collections address, per-user paid-image default and allowlisted display/domain
settings below. Service locations are discoverable; display settings are supplied
through the separate validated settings payload.

### Common batch and observation policy

[batch-execution.ts](../../../src/lib/batch-execution.ts) owns **100 target images per group**
and shared execution/confirmation capacity. See the [current limits](../../../src/dal/grid-api/README.md#step-6-bounded-label-execution).
Labels, ordinary metadata and the other connected editor families share scheduling;
intent, command resources and postconditions remain operation-specific.

Concurrency limits unfinished work when services are slow; pacing limits starts when
responses are fast. They are colocated in `BATCH_POLICY.speed`, not dashboard controls;
the same policy owns the other editing admission, timeout and freshness limits.
Startup injects shared coordination into the connected editor store; disposing
one operation stops its own work without closing sibling admission.
Search Details and Upload use the same metadata coordination; the
[mutation architecture](mutation-architecture.md#admission-dispatch-and-observation)
owns admission, write-permit and readback behavior. Group size, scheduler permits
and read capacity are separate limits in
[tuning](../../../src/constants/tuning.ts). Concurrent executions do not mean
operator batches or HTTP requests per second: an item can include prerequisite
reads and a write, and Rights can release its permit during readback. A 429 delays unsent
starts by at least one second without replaying the uncertain write. These bounds
do not establish service capacity or protect against other clients/tabs.

Dispatch can start work for 120 seconds. Final canonical observation lasts up to ten
seconds after dispatch settles, with a hard 130-second observation cap from activation.
One group uses at most three mget attempts at least one second apart; after an early
read, remaining attempts wait for dispatch to settle. All 100 images fit in one existing
200-ID mget request per check, instead of individual polling loops. Early canonical
partial bodies can publish while other work remains. The 10,000-ID session freshness budget and
at most one current standalone full-projection follow-up remain. Stop remaining affects
only unsent commands; in-flight writes retain their eventual outcomes even after readback
ends. Acknowledgement, uncertainty and canonical visibility remain distinct.

These client policies do not establish safe shared capacity; the service capacity
constraint is recorded in [GRID-019](../bug-backlog.md#grid-019).
Ordinary metadata shares coordination and the startup Allow editing preference.
It reserves complete actions and executes bounded groups. Metadata PUTs preserve fresh unrelated overrides,
and filename/preset follow-ups retain outcomes separately from ingestion. See the
[command contract](../../../src/dal/grid-api/README.md#u5-ordinary-metadata).

### Runtime payload

Kahuna injects `window.__KUPUA_CONFIG__` before any module runs
([KupuaPage.scala](../../../../kahuna/app/lib/KupuaPage.scala)):

| Key | Used for |
|---|---|
| `mediaApiUri` | Base for every media-api call; satellite services are discovered from its root links |
| `collectionsUri` | Collections tree |
| `showPaid` | Initial and Home search defaults (`nonFree`) |
| `gridConfig` | Kahuna's client settings: staff organisation, field aliases, image types, download-as-usage, reaper, agency picks (ingredients, colour), ticker definitions, deny-syndication warning, graphic-image blurring |

Each value is validated ([hosted-config.ts](../../../src/lib/hosted-config.ts)); missing or
invalid display settings use [grid-config.ts](../../../src/lib/grid-config.ts) defaults.
An absent or invalid media-api address prevents API dispatch, never selecting ES. Service
API fetches send the user's session cookie (`credentials: "include"`); thumbnail `<img>` requests
follow the browser's separate image/CORS/cookie rules.

Hosted builds pin hosted/API mode even if the invoking shell has laptop-mode flags.
Kahuna does not read or inject Kupua editing preference, metadata-editor or auth fields.
Its ordinary editing, opt-in hosting, stage/iframe restrictions and existing CSP remain.
The startup preference connects existing Labels execution; otherwise Labels remains
disconnected. Connected metadata, membership and tree commands also require their own validated target and authority; the preference alone is not authorization.
The shared [command boundary](../../../src/dal/grid-api/README.md#step-2-command-boundary)
owns admission, authentication invalidation and explicit outcomes. Eligible
authentication-refused requests can be held and resent after verified same-account
sign-in; other unsent work remains unsent. Different or unconfirmed accounts
require reload. [Session handling](reauth.md) owns those distinctions.
Built-page fixtures use synthetic origins, cookies and browser-policy responses, not
the deployed ingress. Actual credentialed preflight, CSRF and login-return behavior
are enforced by the browser and deployment configuration.

## Server data sources

| Data | Server source | Kupua owner |
|---|---|---|
| Search results, positions, scrolling | media-api `POST /images/search-after`, `POST /images/window` | [grid-api-search-adapter.ts](../../../src/dal/grid-api-search-adapter.ts) |
| Totals and ticker counts | media-api `POST /images/count` | [api-data-source.ts](../../../src/dal/api-data-source.ts) |
| Facets, `is:` counts (deleted, under-quota, owned photo/illustration), usage counts | media-api `POST /images/aggregations` | [api-data-source.ts](../../../src/dal/api-data-source.ts), [search-store.ts](../../../src/stores/search-store.ts) |
| AI search | media-api `GET /images` with `aiQuery` | [grid-api-search-adapter.ts](../../../src/dal/grid-api-search-adapter.ts) |
| Single image (detail) | media-api `GET /images/:id` | [grid-api-search-adapter.ts](../../../src/dal/grid-api-search-adapter.ts) |
| Selected images | media-api `POST /images/mget` | [grid-api-search-adapter.ts](../../../src/dal/grid-api-search-adapter.ts) |
| Cost, validity, invalid reasons, rights, actions, syndication status, usages, leases, persistence | Fields of each media-api image entity, kept with the response that supplied them (see below) | [derive-enriched-image.ts](../../../src/lib/derive-enriched-image.ts) |
| Supplier quotas | media-api `GET /usage/quotas` | [quota-store.ts](../../../src/lib/cost/quota-store.ts) |
| Usage Rights categories (names, search aliases, replaced values) | metadata-editor `usage-rights-list`, found via media-api's `edits` root link | [usage-rights-catalogue.ts](../../../src/lib/usage-rights-catalogue.ts) |
| Collections tree | collections service `GET /collections` | [collection-store.ts](../../../src/stores/collection-store.ts) |
| Collection counts | media-api aggregations on `collections.pathId` | [collection-store.ts](../../../src/stores/collection-store.ts) |
| Thumbnails | `thumbnail.secureUrl` in each image | [image-urls.ts](../../../src/lib/image-urls.ts) |
| Full images | imgops `optimisedPng`/`optimised` link in each image | [image-urls.ts](../../../src/lib/image-urls.ts) |

**Server fields per image.** Search pages and AI results publish their entities' fields to the
shared enrichment store, replaced by each new search. Detail keeps its own for the open image.
Selection reads attach them to each returned image object, so they live as long as the selected
image's cached metadata. Consumers prefer, in order: the detail's own, the current search's, the
selection read's, then local rules.

**Categories.** Labels use server names. The `category:` typeahead lists Grid's configured
categories with counts that include the stored values each one replaces. The Filters Category
rows fold replaced values into their category; values no category claims keep their own row.
Searches send the category's search alias, which media-api expands.

**Counts follow the server.** Every count shown is either returned by media-api for the current
search or summed from its aggregation buckets using server-supplied category data. `is:` counts
are the server's own filter counts, so they always match what the `is:` search returns.

**Field aliases.** Searches on configured aliases, including `matchViaExistence` ones (e.g. C2PA,
where absence means `false`), are compiled by media-api, which also returns their values.

**Media delivery.** With the default hosted `VITE_MEDIA_DELIVERY=canonical` setting,
Kupua uses the URLs in each image. Laptop API modes opt in with `--canonical-media`. For thumbnails,
[media-api](../../../../media-api/app/lib/ImageResponse.scala) supplies an HTTPS CloudFront path
when a thumbnail domain is configured, otherwise a presigned S3 URL. The CloudFront branch does
not append a signing query; `secureUrl` does not mean every thumbnail URL is presigned, nor does
an unsigned-looking path establish public access. Full-image imgops links embed signed source
URLs that expire after roughly 15-25 minutes. Every read signs new ones. A page reload is not
needed: when the full picture fails in Detail or the fullscreen preview, Kupua reads that image
again by ID and takes the new link. Until then, or if that fails, it shows the thumbnail. Thumbnails
are also used, deliberately, during swiping; that is a separate thing. To avoid downloading a
picture again, a refreshed image keeps its held links while only their signature differs. A
full-picture link that has failed is replaced once a different one arrives.

An existing build-environment limitation remains: unlike the pinned hosted/API mode
flags, an explicit shell `VITE_MEDIA_DELIVERY` can override the hosted env file.
Do not build hosted assets with a laptop proxy-delivery override. Step 2 does not
change image delivery or certify that conflicting configuration.

Thumbnails use ordinary `<img>` elements without `crossOrigin`. Justified zoom reuses these
images as DOM tiles; it requires no origin-clean pixel access, CORS change or media proxy.

## Still local in deployed mode

| What | Why |
|---|---|
| Image border colours per category | Display only; no server source |
| Local cost and validity rules ([lib/cost/](../../../src/lib/cost/)), category label table, `grid-config.ts` defaults | Used only when a server value is missing |

## Configuration by mode

Vite API modes started through Kupua's launcher load TEST site settings from S3.
Hosted injection and temporary direct-ES modes stay unchanged. Direct-ES retains
[hardcoded defaults](../../../src/lib/grid-config.ts): eight field aliases and an empty
image-type vocabulary. Direct `npm run dev` does not enable the launcher-only S3 loader;
API fixtures can inject synthetic settings without AWS.

| Kupua mode | Image data | Site settings source | Configuration boundary |
|---|---|---|---|
| Vite, no API selector or TEST flag (direct-ES) | Local sample ES | Hardcoded defaults | No API settings loader |
| Vite, `--use-TEST` alone (direct-ES) | Direct TEST ES | Hardcoded defaults | No API settings loader |
| Vite, `--use-media-api`; Grid without `--use-TEST` | Local API / local ES | TEST S3 settings | Shared loader |
| Vite, `--use-media-api`; Grid with `--use-TEST` | Local API / TEST ES | Same TEST S3 settings | Shared loader |
| Vite, `--use-deployed-media-api` | Deployed TEST API | Same TEST S3 settings | No hosted KupuaPage dependency |
| Hosted by local Kahuna; Grid without `--use-TEST` | Local API / local ES | Effective local Kahuna settings, injected | Server injection |
| Hosted by local Kahuna; Grid with `--use-TEST` | Local API / TEST ES | Local settings plus downloaded TEST Kahuna overrides, injected | Server injection |
| Hosted by deployed DEV/TEST Kahuna | Deployment's API | Deployment's effective Kahuna settings, injected | Server injection |
| PROD | Not exposed through Kupua opt-in | PROD opt-in is disabled | No developer AWS credentials in hosted pages |

### Vite S3 loader

The launcher enables loading on every invocation with either API selector, before
application modules initialize, including the local-API canonical fast path.
`--canonical-media`, `--use-TEST` and skip modifiers must not select a different settings
source or bypass loading in API mode. Vite prints `[config] Loading TEST S3 site settings...`
and `[config] TEST S3 site settings loaded`, without config contents or credentials.
Fetch once per Vite startup; restart to refresh. Acquisition or validation failure stops
startup with a sanitized error, not silently substituted mock settings.

The [Node loader](../../../scripts/test-site-settings.ts) uses `AWS_PROFILE` (default
`media-service`) for two fixed GetObject reads in `eu-west-1`, independently of thumbnail
proxies, ES discovery and tunnels. It reads `s3://grid-conf/TEST/common.conf`, then
`s3://grid-conf/TEST/kahuna/kahuna.conf`, with a 15-second request timeout, no SDK retries
and a 1 MiB limit per object. Strict in-memory HOCON parsing merges common then Kahuna;
includes and transform resolution are explicitly blocked and environment lookup is
disabled; strict mode alone is not the executable-transform guard. It projects the
complete existing hosted `gridConfig` contract: organisation,
aliases, image types, download-as-usage, reaper, agency-pick rules/colour, tickers,
deny-syndication warning/text and default graphic-image blurring. Both acquisition paths
use [shared settings validation](../../../src/lib/site-settings.ts), with equivalent
ticker derivation. Only validated settings are injected before application modules run;
consumers do not depend on acquisition. Raw config and credentials stay out of browser
responses, logs and generated files. Service addresses, user permissions and editing gates
are not imported from S3. Changes to the stored files' syntax or read permissions can fail
startup and require operator investigation; no raw parser excerpts are logged.

This deliberately means **TEST frontend settings for every Vite API run**, not exact
introspection of the selected server. S3 contents can differ from a running process's
loaded snapshot. Usage Rights names, search aliases and replacement mappings remain on
the existing metadata-editor catalogue path; image policy/capabilities remain API-owned.
The loader exports only the validated settings contract; it does not expose a
backend configuration endpoint.

### Local Grid configuration remains separate

[Setup](../../../../dev/script/setup.sh) generates local configs; it has no TEST branch.
The [Grid launcher](../../../../dev/script/start.sh) with `--use-TEST` downloads only the
media-api and Kahuna service configs, not the deployed common config. Setup can overwrite
or remove `~/.grid/common.conf`. The operator must therefore continue restoring the needed
`field.aliases` and `imageTypes` settings after setup, for Grid both with and without
`--use-TEST` unless higher-priority config supplies them. Aliases configure API search/value
extraction as well as Kahuna's display catalogue; image types supply Kahuna's vocabulary.
Loading settings into Vite does not configure Grid or repair that setup gap.

Temporary direct-ES mode still computes policy/query inputs locally and can lag Grid; it
does not support `matchViaExistence` aliases. In API modes, media delivery remains independent:
canonical uses returned URLs; legacy delivery uses local proxies. Neither changes the
site-settings source above.
