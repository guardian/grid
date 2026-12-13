<img align="right" width="250px" src="https://github.com/user-attachments/assets/0649d9f1-a25d-4173-b054-a3e9ff77e530">

# Kupua (kʊˈpʊ.wə)

**Modern frontend WIP PROPOSAL for [Grid](https://github.com/guardian/grid)** – the Guardian's image DAM. Or just a plaything, really.

Kupua is a React-based replacement for Kahuna (AngularJS). It lives inside the Grid monorepo and
can read from local/TEST Elasticsearch directly or route every image-data read through media-api.

Kupua is also a supernatural shape-shifting being from Hawaiian mythology, usually of cruel and vindictive character, ready to destroy and devour any persons they can catch, oftentimes of kindly spirit giving watchful care to others. One time a man, a vegetable, an animal or a mineral form.

Kupua is also written entirely using Claude Opus 4.6 shamelessly reusing work of every human who worked on Grid over the years, including those who forked it. And everyone else who ever used the internet.

<br>

## Quick Start

### Local mode (sample data)

```bash
./kupua/scripts/start.sh
```

Starts a local ES on port 9220, loads 10k sample images, and opens at **http://localhost:3000**.

Leave the interactive app running for [ordinary synthetic E2E](e2e/README.md#local-projects-and-ports):
Playwright owns separate app ports and reads the local sample fixture on 9220.

### TEST mode (real data)

```bash
./kupua/scripts/start.sh --use-TEST
```

Connects to the Guardian's TEST Elasticsearch cluster via SSH tunnel. Requires:

- **AWS CLI v2** – `brew install awscli`
- **Session Manager Plugin** – `brew install session-manager-plugin`
- **Janus credentials** – you need the `media-service` AWS profile. Fetch credentials from [Janus](https://janus.gutools.co.uk) before running.
- **`ssm`** _(optional)_ – [ssm-scala](https://github.com/guardian/ssm-scala) is used if available, otherwise the script falls back to raw AWS CLI. Guardian devs likely have it already.

TEST mode automatically:
1. Establishes an SSH tunnel to TEST ES (port 9200)
2. Discovers the live index alias
3. Starts an **S3 thumbnail proxy** (port 3001) – proxies thumbnail requests using your AWS credentials
4. Starts **imgproxy** (port 3002) – resizes full-size originals from S3 on the fly
5. Enables **write protection** – only read operations (`_search`, `_count`, `_cat/aliases`) are allowed against the real cluster
6. Starts the Vite dev server on port 3000

Kupua needs **9200 free before TEST startup**. It does not adopt an existing tunnel
or stop Grid. If the launcher identifies `grid-elasticsearch-1`, stop the local
Grid Play apps first, then run:

```sh
docker stop grid-elasticsearch-1
lsof -nP -iTCP:9200 -sTCP:LISTEN
```

`docker stop` leaves the container and its index in place. When `lsof` shows no
listener, rerun the original Kupua command. For a different owner, inspect the
listener and stop it from its own terminal only when safe. No `setup.sh --clean`,
Compose teardown or credential refresh is needed for a port collision. The
synthetic E2E fixture on 9220 is unrelated.

All image access is read-only and uses your existing developer AWS credentials. See `exploration/docs/infra-safeguards.md` for the full safety framework.

### Options

```bash
./kupua/scripts/start.sh --use-TEST        # Connect to TEST ES cluster via SSH tunnel
./kupua/scripts/start.sh --use-media-api --canonical-media # Local Grid API; no Kupua ES/tunnel/proxy setup
./kupua/scripts/start.sh --use-media-api   # Local Grid API plus legacy TEST setup for Kupua's image proxies
./kupua/scripts/start.sh --use-deployed-media-api # All image reads via deployed TEST media-api
./kupua/scripts/start.sh --skip-es         # Skip starting Elasticsearch
./kupua/scripts/start.sh --skip-data       # Skip sample data check
./kupua/scripts/start.sh --skip-install    # Skip npm install check
```

## Prerequisites

### Local mode (everyone)

- **Docker** (with Compose) – `brew install --cask docker` or [Docker Desktop](https://www.docker.com/products/docker-desktop/). Both Compose v2 (`docker compose`) and v1 (`docker-compose`) are supported.
- **Node.js** `^20.19.0`, `^22.13.0` or `≥24.0.0` – `brew install node` or use `nvm use` (Grid's `.nvmrc` is provided)
- **Python 3** – used by the sample data loader. macOS includes it; check with `python3 --version`
- **Sample data** – `kupua/exploration/mock/sample-data.ndjson` (115MB, not in git). Ask a team member or check S3.

> **First run?** The ES Docker image is ~1.3GB — first `docker compose up` may take a few minutes to download.

### TEST mode (adds)

- **AWS CLI v2** – `brew install awscli`
- **Session Manager Plugin** – `brew install session-manager-plugin`
- **Janus credentials** – `media-service` AWS profile
- **`ssm-scala`** _(optional)_ – used if available, otherwise falls back to raw AWS CLI

### Quick dependency check

```bash
node -v                         # ^20.19.0 || ^22.13.0 || >=24.0.0
docker compose version          # v2.x
python3 --version               # 3.x
aws --version                   # (TEST mode only)
session-manager-plugin          # (TEST mode only — prints version)
```

## Manual Setup (if you prefer)

```bash
# 1. Start Elasticsearch
cd kupua && docker compose up -d

# 2. Load sample data
./kupua/scripts/load-sample-data.sh

# 3. Install dependencies
cd kupua && npm install

# 4. Start dev server
cd kupua && npm run dev
```

## Stopping

```bash
# Stop the dev server: Ctrl+C
# (In TEST mode, this also stops the S3 proxy)

# Stop Elasticsearch / imgproxy
cd kupua && docker compose down

# Stop ES and remove data volume (full reset)
cd kupua && docker compose down -v
```

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Kupua (React SPA)"]
        direction TB
        UI["Views · Grid · Table · Detail"]
        Stores["Zustand stores"]
        DAL["Data Access Layer"]
        UI --> Stores --> DAL
    end

    subgraph Vite["Vite Dev Server :3000"]
        direction TB
        P1["/es"]
        P2["/s3"]
        P3["/imgproxy"]
        P4["/api"]
    end

    subgraph External["External Systems"]
        direction TB
        ES[("Elasticsearch\n:9220 local\n:9200 tunnel")]
        S3T["S3 Proxy :3001\n(thumbnails)"]
        IMG["imgproxy :3002\n(full-size → AVIF)"]
        APIL["Local media-api"]
        APIT["Deployed TEST media-api"]
    end

    subgraph S3["S3"]
        S3T_B[("image-thumb")]
        S3O_B[("image-origin")]
    end

    DAL -- "search · count · mget" --> P1
    DAL -- "thumbnail URLs" --> P2
    DAL -- "resized originals" --> P3
    DAL -- "local API mode" --> P4
    DAL -. "deployed TEST mode\ncredentialed direct reads" .-> APIT

    P1 -- "read-only\nguardrails" --> ES
    P2 --> S3T
    P3 --> IMG
    P4 -- "guarded reads" --> APIL

    S3T --> S3T_B
    IMG --> S3O_B
```

## Isolation from Grid

Kupua is fully isolated from the main Grid application:

- **Separate Elasticsearch** – port 9220 (Grid uses 9200), separate Docker container (`kupua-elasticsearch`), separate data volume (`kupua-es-data`)
- **No writes to real clusters** – TEST mode enforces read-only access at the adapter level
- **Independent start** – `start.sh` does not interfere with Grid's `dev/script/start.sh`
- **Separate npm** – own `package.json`, own `node_modules`

## Developing with local media-api

To develop features that talk to Grid's media-api (e.g. the media-api gap closure work),
you need Grid running locally alongside Kupua. The Vite dev server proxies `/api/...`
to `https://api.media.local.dev-gutools.co.uk` automatically — no Kupua config change needed.

**One-time setup:** `dev/nginx-mappings.yml.template` in the Grid repo needs a Kupua entry.
Add the following to the mappings list (it is **not** in the committed version):

```yaml
- prefix: kupua.media
  port: 3000
```

Then run `dev-nginx setup-app dev/nginx-mappings.yml.template` from the Grid root (or re-run
`dev/script/setup.sh`) to apply it. Kupua will then also be available at
`https://kupua.media.local.dev-gutools.co.uk`.

**Collections and authentication:** API-mode collections follow media-api's advertised
`collections` service, not a separate laptop env override. Authenticate against the
service environment selected by Grid; all-local Grid does not require TEST collections.

**Grid chooses its backing services independently of Kupua.** Start Grid in the mode
you need; Kupua's local API mode neither restarts nor reconfigures it. For example,
Grid's `dev/script/start.sh --use-TEST` selects TEST-backed Grid services, whereas
Grid's no-flag startup selects its local development stack. Check the actual Grid
configuration before any write trial; a local API hostname alone proves no isolation.

**Existing TEST-backed Grid setup** (from Grid repo root; not needed merely to start
Kupua against an already-running local stack):

```bash
dev/script/setup.sh                  # provisions Docker, localstack, nginx, config
dev/script/start.sh --use-TEST       # starts auth + media-api with TEST domain config
```

### `--use-media-api` flag

This flag routes every image-data read through an already-running local Grid media-api.
It does not select that API's Elasticsearch target. Grid may serve local data or TEST
data according to Grid's own startup/configuration.

```bash
./kupua/scripts/start.sh --use-media-api --canonical-media
```

This combination starts Vite without Kupua checking or managing Elasticsearch, SSH,
Docker, S3/imgproxy processes or bucket discovery. Returned API URLs supply the media;
an empty Grid needs no startup image or bucket sample. Existing services and tunnels
are left alone. The unused direct-ES transport remains write-protected.

Without `--canonical-media`, `--use-media-api` retains its legacy TEST tunnel/index/bucket
setup for Kupua's S3/imgproxy delivery; that legacy delivery assumes TEST images.
For an all-local Grid corpus, restart with `--canonical-media` to use Grid's returned
media URLs. API selectors cannot be combined with Kupua's `--use-TEST`; only Grid's own
launcher selects the backing data of the already-running local API.

`ApiDataSource` owns the API path; it has no Elasticsearch fallback and API mode constructs no ES
datasource. Browser requests use relative `/api` URLs, so Vite supplies the local-domain cookie and
enforces the Grid API write guard.

Label editing is off by default. Settings > **Hi, Joshua** (also Shift+F12) offers one
temporary **Allow editing** preference; **Apply and reload** saves it in localStorage
and reloads the page. It persists for that frontend origin, in Vite and hosted builds;
other tabs pick it up on reload. Drafts and receipts remain page-memory-only. There are
no per-operation or bulk rollout flags. Direct-ES stays read-only.

Media-api's existing root directory supplies `edits` and `session` once per page load.
Laptop API mode selects local metadata/auth proxies or direct allowlisted TEST
requests independently, preserving the browser's environment-specific login cookies.
Known destinations need no manual targets. See the
[startup map and transport guide](exploration/docs/00%20Architecture%20and%20philosophy/09-deployed-via-Kahuna.md#startup-decision-map)
for flags, cookie/CORS requirements and verification limits. Optional custom targets
remain routing settings, not editing switches. Direct-ES stays read-only.
Hosted builds use the discovered addresses directly, without Kahuna editing configuration.
Do not change actual running configuration or enable shared-system edits by implication.

One label action captures its complete eligible selection, then processes groups of
up to 100 within session capacity. Search shows confirmed edits in one progress
slot across selection changes. Open the warning to see which fields were not saved
or could not be confirmed. Opening it leaves the selection unchanged. **Select only**
narrows the selection to the affected images and reveals the first result without
resending any edits. Upload Form keeps its own per-field feedback. On installed
phones, the photo-stack icon beside Upload opens My recent uploads.
See the [batch contract](src/dal/grid-api/README.md#step-6-bounded-label-execution) for
bounded dispatch/readback, truthful outcomes and activation limits. These are prototype
bounds, not measured service capacity; the prior local trial does not authorize shared
TEST/PROD activation.

### `--use-deployed-media-api` flag

This temporary measurement mode keeps local `/s3` and `/imgproxy` delivery but sends image-data
reads directly to the deployed TEST media-api:

```bash
./kupua/scripts/start.sh --use-deployed-media-api
```

Only this flag selects the allowlisted absolute TEST API base. Direct browser requests use the
TEST-domain Panda cookie, so first sign in to `https://media.test.dev-gutools.co.uk`; TEST must
allow the Kupua local origin through CORS. The Vite `/api` write guard is not on this direct path:
Kupua defaults to reads only, but this is not a transport-enforced read-only guarantee and is not a
permanent hosting/ingress design. The TEST ES tunnel remains startup-only bucket discovery for the
local image proxies. For automated authentication and performance commands, see
[the performance handbook](e2e-perf/README.md#authentication-state).

### `--canonical-media` flag

Valid only with `--use-media-api` or `--use-deployed-media-api`. Media uses what media-api returns
instead of the local S3 proxy and imgproxy: thumbnails from `thumbnail.secureUrl` (CloudFront or
signed S3), full images from the imgops `optimisedPng`/`optimised` link templates:

```bash
./kupua/scripts/start.sh --use-deployed-media-api --canonical-media
```

The imgops links embed signed source URLs that expire after roughly 15-25 minutes; reload to
recover. Both API canonical paths skip Kupua's ES/tunnel/media-proxy setup.
TEST S3 site-settings loading still
runs automatically. Without the flag every mode keeps its existing delivery. Hosted Kupua
uses returned URLs; see
[Deployed via Kahuna](exploration/docs/00%20Architecture%20and%20philosophy/09-deployed-via-Kahuna.md).

### Hosted build (Kupua served by Kahuna)

Temporary experiment, DEV/TEST stages only. Build Kupua into Kahuna's public folder (gitignored):

```bash
npm --prefix kupua run build:hosted
```

Then, with local Grid running (`dev/script/start.sh`, optionally `--use-TEST`), open
`https://media.local.dev-gutools.co.uk/kupua/on` to opt in, or toggle "Use the Kupua prototype
frontend" in Kahuna's feature-switch panel and reload. Kahuna then serves Kupua's page for `/`,
`/search` and `/images/:id`; crop, upload and other routes stay Kahuna's, and iframe requests always
get Kahuna. Settings → "Back to Kahuna" (or `/kupua/off`) opts out. The page uses media-api and
collections at the addresses Kahuna injects as `window.__KUPUA_CONFIG__` and canonical media.
Settings come only from [hosted/.env.hosted](hosted/.env.hosted), never `.env`/`.env.local`. Rebuild
and reload to see Kupua changes; Kahuna re-reads the page per request.

## Key Documentation

- **[AGENTS.md](AGENTS.md)** – agent context: system summary, architecture decisions, context routing, current phase
- **[Scroll Architecture](exploration/docs/00%20Architecture%20and%20philosophy/03-scroll-architecture.md)** – three-tier scroll system (scroll/indexed/seek), windowed buffer, swimming
- **[Frontend Philosophy](exploration/docs/00%20Architecture%20and%20philosophy/01-frontend-philosophy.md)** – density continuum, "Never Lost", interaction patterns
- **[Selections Architecture](exploration/docs/00%20Architecture%20and%20philosophy/05-selections.md)** – multi-image selection, click semantics, reconciliation
- **[Component Detail](exploration/docs/00%20Architecture%20and%20philosophy/component-detail.md)** – per-component/hook technical reference
- **[Deviations](exploration/docs/deviations.md)** – intentional differences from Grid/kahuna
- **[Safeguards](exploration/docs/infra-safeguards.md)** – Elasticsearch & S3 safety documentation

## Current Status

**Phase 3 – media-api migration (default-off single-image label editing)**

Grid/table views with three-tier scroll architecture (≤1k/1k–65k/>65k), multi-image selection,
CQL search, keyboard navigation, touch gestures and image detail with zoom. API mode now routes all
image reads, including AI, through media-api; U8/M2a deployed TEST measurement is complete and U7
canonical media delivery is next. See [AGENTS.md](AGENTS.md) for full details.
