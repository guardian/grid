# End-to-end tests

Playwright + [`playwright-bdd`](https://vitalets.github.io/playwright-bdd/) e2e tests that
run against a full Grid stack. Scenarios live in [`features/`](features) (Gherkin) with the
step definitions in [`steps/`](steps).

Stack code lives in [`setup/`](setup), static data in [`fixtures/`](fixtures), and
Dockerfiles and entrypoints in [`container-images/`](container-images). Search scenario
planning notes live in [`docs/search/`](docs/search), and generated files go under
`target/`. The stack also uses Grid's [`dev/`](../dev) CloudFormation templates, local
OIDC provider, and imgops image, and builds Grid from the repository root.

## Running the tests

Before starting the stack, run `mkcert -install`. Testcontainers pulls the published
Chekov image `ghcr.io/guardian/chekov/nginx:<tag>`
from GHCR when it is not already cached locally; no Chekov checkout or image build is
required. Network access to GHCR is required for the initial pull. CI installs the CA
in its workflow. Set `CAROOT` to select another mkcert CA directory.

Run these commands from the repository root. Devcontainer setup runs `mise trust`
for you. Outside the devcontainer, run `mise trust mise.toml` once from the repository
root. The tasks delegate to npm in the standalone e2e package, which keeps its own lockfile.

| Command                   | Purpose                                                                    |
| ------------------------- | -------------------------------------------------------------------------- |
| `mise run test`           | Generate BDD specs and run Playwright, starting or reusing a local stack.  |
| `mise run test:ci`        | Run with CI settings and the staged image.                                 |
| `mise run test:ui`        | Open Playwright UI on port 6080.                                           |
| `mise run test:report`    | Serve the latest Playwright HTML report.                                   |
| `mise run dev:local`      | Keep a local stack running with live recompilation.                        |
| `mise run dev:local:prod` | Keep a local stack running with staged services and LocalStack.            |
| `mise run debug`          | Run tests with detailed stack and container logs.                          |
| `mise run help`           | List all npm scripts, including Grid-specific video and coverage commands. |

Pass Playwright flags after `--`, for example `mise run test -- --grep 'Clearing the search'`.
For development against remote AWS, see [Grid's AWS setup](../docs/01-setup/02-aws-dependencies.md);
the e2e tasks use local AWS services.

### 1. CI (production mode)

This is what [`.github/workflows/e2e.yml`](../.github/workflows/e2e.yml) does,
and how you reproduce a CI failure locally:

```bash
# From the repo root: build the CI image the harness runs.
DOCKER_BUILDKIT=1 docker build --target ci -f e2e-tests/container-images/Dockerfile -t grid-e2e-ci .

cd e2e-tests
npm ci
mkcert -install
npx playwright install --with-deps chromium
npm run test:ci
```

`grid-e2e-ci` ([`container-images/Dockerfile`](container-images/Dockerfile)) bind-mounts the repo over
`/build`, builds Kahuna's production bundle once (`bun install --frozen-lockfile` +
`GRID_BROWSER_COVERAGE=true npm run dist`), stages
the services with `sbt e2eStage` and runs the staged applications in production mode,
so it exercises the same code paths as a deployed Grid. No source or compiled artefacts
are baked into the image, so the build is quick and staging happens on first run.
The test bundle includes source map references so Playwright can report coverage of
the original Kahuna sources. Release builds still use hidden maps.
The stack starts the published Chekov image on ports `80` and `443` in both dev and CI.
Chekov discovers each Grid service at its primary hostname from the port label and
registers only additional hostnames as aliases (for example, `loader-projection.media`
aliases `loader.media`). These names retain the existing browser origins under `<domain>`.
Core-stack S3 buckets get `<bucket>.s3.<domain>` aliases of the LocalStack route.
Image and crop URLs use these aliases, allowing LocalStack to select the bucket from
the Host header without custom nginx configuration. External dev-nginx mode retains
the existing `images.media` and `public.media` origins. Grid's runtime AWS calls and
configured SQS queue URLs use `https://localstack.media.<domain>` through Chekov.
The LocalStack and S3 bucket aliases are registered and checked over verified HTTPS
before Grid starts. Bootstrap provisioning and seeding still connect directly to
LocalStack; imgops retains its direct `http://localstack:4566` upstream.
With `GRID_PROXY=false`, Grid's runtime AWS calls retain their direct LocalStack endpoints.
Chekov uses the local mkcert CA; its public certificate is installed into the Grid
container's JVM and OS trust stores. Only Chekov receives the CA private-key directory.
The proxy also mounts the Docker socket for discovery, so run only a trusted image
against a local development Docker daemon.

Chekov joins only the stack's user-defined network, without network aliases. It publishes
ports 80 and 443 on `127.0.0.1` only, for the browser and test process: some GitHub-hosted
runners have an egress proxy listening on `127.0.0.2:443`, which blocks a bind to every
host address. Chekov starts first, so the Grid container can be created with its HTTPS
service hostnames mapped to Chekov's address on the stack network. Startup polls Chekov's
health endpoint from inside its container, rather than waiting for its 30-second Docker
healthcheck interval.
With Testcontainers 12.2, adding network aliases also attaches Chekov to Docker's
default bridge, where it can discover Ryuk as a shared-network upstream whose name
cannot resolve. Keep Ryuk enabled and keep Chekov off that bridge. The proxy smoke
test asserts this network isolation; no Chekov source changes are needed.

Imgops is discovered directly at `https://media-imgops.local.dev-gutools.co.uk`
from its port label, without a Chekov alias or Docker network alias. Stack startup
checks its health endpoint over verified HTTPS. With `GRID_PROXY=false`, its `imgops`
network alias and port 9008 remain available. The shared local-development nginx
configuration and imgops-to-LocalStack upstream are unchanged.

The harness applies both development CloudFormation templates to LocalStack, seeds Panda
settings and permissions from [`fixtures/`](fixtures), and builds the local provider from
[`dev/oidc-provider`](../dev/oidc-provider). Browser scenarios sign in through Panda and
OIDC as `grid-e2e-account@guardian.co.uk`; authentication is not bypassed. The provider
is served through Chekov at `https://oidc.local.dev-gutools.co.uk`, which forwards to
the provider's HTTP port 9014. Chekov discovers the `oidc` hostname directly, without
an extra alias. Grid resolves the issuer to Chekov's address on the stack network, not a
provider network alias. Stack startup checks OIDC discovery over verified HTTPS,
and only Chekov mode sets `OIDC_TRUST_PROXY=true` for secure cookies and redirects.
With `GRID_PROXY=false`, OIDC retains its direct `http://oidc.localhost:9014` issuer
and container network alias; no OIDC dev-nginx mapping is needed. Use the same
`GRID_PROXY=false` setting when running tests against that stack. Normal local
development retains the provider's `http://localhost:9014` default and does not
enable proxy trust.

Sign-in happens once per run, in the `auth` setup project
([`setup/auth.setup.ts`](setup/auth.setup.ts)), which signs in every test account and saves
their sessions to `target/.auth/`. Every `chromium` scenario starts from the full-access
account's session. Scenarios that need a different user's permissions call `switchAccount()`
(or `openUploadPageAs()`), which swaps in that account's saved cookies, or signs in again if
they have expired. In `npm run test:ui`, select the `auth` project as well, or the saved
sessions won't exist.

### 2. Dev (live recompilation)

For iterating on failing tests you can run the services from source with live reload using
the dev image, which runs
`sbt <svc>/run` (recompiling on change) and rebuilds Kahuna's webpack bundle via
`npm run watch`. See [`container-images/README.md`](container-images/README.md) for how to build and run it.

Useful commands:

```bash
npm run test:headed     # run with a visible browser
npm run test:video      # run and keep videos for all tests, including passing tests
npm run test:report     # open the last Playwright HTML report
npm run test:ui         # open browser and test suite, run tests at your leisure
```

Videos are saved under `target/test-results/` and attached to the HTML report. Playwright
clears previous test results on the next run, so move recordings elsewhere to archive them.

### Reports

An unsharded run writes a Playwright HTML report to `target/playwright-report/`
and a Cucumber HTML report to `target/cucumber-report/index.html`. A sharded run
writes a blob report instead. CI merges the shard blobs to generate both HTML reports.

Traces and videos are captured on the first retry, and screenshots only on failure.
Local runs have no retries by default; use `npm test -- --retries=1` to capture
first-retry traces and videos, or `npm run test:video` to record all tests.

Serve either report from this directory:

```bash
npm run test:report           # Playwright: http://localhost:9323
npm run test:report:cucumber  # Cucumber: http://localhost:9324
```

Each run writes timed startup and cleanup messages to `target/logs/<timestamp>/stack.log`.
A fresh stack also saves Docker build output in `builds/` and container output in
`containers/`. Check `stack.log` first if startup fails. Set `E2E_DEBUG=1` to also
see build and container output in the terminal. When Chekov runs, its own file
log is saved in `extra/chekov/chekov.log` inside the run directory.

CI splits the suite into 8 shards with Playwright's native `--shard` option. Each shard
boots its own stack and writes a blob report instead of the HTML reports. A
`merge-reports` job then combines the blobs with
`playwright merge-reports --config playwright.config.ts`. To reproduce one shard locally,
run, for example, `mise run test:ci -- --shard=2/8` from the repo root. The `playwright-result` job passes
only when every shard passes, so use it as the required status check.

CI installs the e2e-tests dependencies with `bun install --frozen-lockfile`, which reads
`package-lock.json` directly and is quicker than `npm ci`. Node still runs the tests, and
`package-lock.json` stays the only lockfile, so `npm ci` works the same locally.

CI also adds GitHub failure annotations. The merged reports and their captured attachments
are uploaded together as `e2e-report`, retained for 14 days after successful or failed
runs, excluding cancelled runs. Failures before report generation may leave no reports to
upload. Each shard uploads its stack logs as `stack-logs-<shard>` when available.
A failed shard links to its logs from an annotation on the job page.

### Feature library

For architecture, source ownership, extension recipes and troubleshooting, see the
[feature library developer guide](feature-library/README.md).

Browse the Gherkin specifications alongside their recorded scenarios:

```bash
npm run features:serve
```

Open the printed URL (normally `http://localhost:4173`) in a browser. The library
uses the existing `features/` files and `target/playwright-report/`; it does not boot the
Grid stack or run tests. Use `npm run test:video` first to capture fresh recordings,
then restart the viewer to rebuild its snapshot. No recordings are required to
browse the specifications, including scenarios marked `@todo`.

Search scenario names and steps, filter by feature or outcome, and use the link
button to share a scenario within a hosted snapshot. Each scenario includes its
background, steps, tables and examples, plus available recordings across browser
projects and retries. Videos have native playback, seeking and fullscreen controls,
a speed selector, and a download button. Use a regular browser for WebM playback;
some embedded editor browsers do not support its video codecs.

```bash
npm run features:serve -- --port 4180
npm run features:serve -- --report /path/to/archived/playwright-report
npm run features:build       # export a static snapshot, including its videos
npm run features:test        # parser, report matching and HTTP tests; no Grid stack
npm run features:typecheck   # strict TypeScript check for the viewer and tooling
npm run features:test:browser # React viewer workflows and video playback in Chromium
```

The viewer uses plain React and TypeScript, with `lucide-react` icons and an esbuild
browser bundle. Its importer, static exporter, local server and tests are also
TypeScript, executed with `tsx`. Both build and serve commands run the strict
typecheck first. No React routing or server-side rendering framework is required.
The browser test uses temporary fixtures, needs Playwright Chromium installed
(`npx playwright install chromium`), and does not start the Grid stack.

The export is written to `target/feature-library/`. Serve or archive the whole directory
to keep its recordings independently of later test runs. It has no CDN or network
dependencies, but needs an HTTP static host rather than opening `index.html` directly.
Builds replace the snapshot and remove videos no longer referenced by it.

Results are matched by feature path, rule and scenario name using the embedded
Playwright HTML report data. Ambiguous names are left unmatched instead of guessing.
Definitions come from the current working tree, so use the matching feature revision
when viewing an older report. The run date identifies the report snapshot; it does
not imply that the current specification has been rerun. Renamed or unrun scenarios
remain visible without results. The importer supports the current Playwright report
format and fails explicitly if a future format cannot be read.

Exports include feature text and captured browser contents. Review recordings for
sensitive data and use an appropriately restricted host before sharing them.

## Running the stack without the tests

`mise run dev:local` boots the same stack the tests use, prints the service URLs and
holds it open until you press Ctrl-C, which tears it all down.

```bash
mise run dev:local                   # starts Chekov for HTTPS routing
GRID_PROXY=false mise run dev:local  # use an existing external dev-nginx instead
```

Use `mise run dev:local:prod` for the same local stack with staged Grid services and
the production Kahuna bundle. The devcontainer builds only `grid-e2e-dev`; build the
staged image separately from the repository root before using this mode:

```bash
DOCKER_BUILDKIT=1 docker build --target ci -f e2e-tests/container-images/Dockerfile -t grid-e2e-ci .
mise run dev:local:prod
```

The command checks that the image exists before starting the stack. This mode does
not enable Playwright's CI settings. Restart the stack to pick up source changes.
`npm run dev:e2e` remains an alias for `npm run dev:local` inside this package.

| Environment variable | Effect                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `E2E_DEBUG=1`        | Stream stack and container logs. Set by `mise run debug`; for a reused stack, set it when starting the stack. |
| `GRID_PROXY=false`   | Use an existing external dev-nginx rather than bundled Chekov.                                                |
| `GRID_APP_MODE=prod` | Select the staged image without setting `CI`. Set by `dev:local:prod`.                                        |
| `SLOWMO=<ms>`        | Slow down Playwright browser actions.                                                                         |
| `STEP_DELAY=<ms>`    | Pause after each Gherkin step. Use for debugging, not timing-sensitive tests.                                 |

The stack binds fixed host ports, so two stacks cannot run
at once. Starting a second one fails immediately rather than timing out.

Chekov diagnostics are available at `https://chekov.local.dev-gutools.co.uk`.
The proxy, aliases and generated leaf certificates are recreated on each fresh stack
and torn down with it. Its built image is retained for Docker layer caching.

The Grid container starts as soon as Chekov is running (immediately without Chekov) and
builds Kahuna and stages the services while LocalStack, Elasticsearch and the OIDC and
imgops images start. It is started with the two S3 bucket hosts Grid resolves
(`GRID_S3_HOSTS` in [setup/chekov.ts](setup/stack/chekov.ts)), which are checked once
LocalStack is provisioned. The harness then generates Grid's config into the mounted config
directory and, once Elasticsearch is up, writes `.stack-ready` there; the
container launches the services when it appears. With Chekov enabled, it checks the
LocalStack routes while the services start and the remaining HTTPS routes once they are ready.

[Grid defines its startup and cleanup tasks](setup/stack/index.ts) using
[its container definitions](setup/stack/containers.ts). The
[shared package](https://github.com/guardian/end-to-end-testing) runs the tasks,
tracks the resources they start, and writes the logs.

If startup fails or you press Ctrl-C, Grid waits for containers that are still
starting. It stops the containers it started, removes the network, and deletes
its generated config. From `e2e-tests`, `npm run test:stack` exercises failures
such as interrupted startup and failed cleanup without running Docker.

### Running the tests against a stack you already started

Leave `mise run dev:local` running in one terminal, then use `mise run test` or
`mise run test:ui` in another. Both reuse the stack and leave it running when they
finish. `mise run test:ci` requires a fresh stack, so stop the local stack first.

Playwright starts a fresh stack only if every checked port refuses the connection.
If only some services are ready, or an endpoint times out or returns an
HTTP error, setup reports the affected ports.

| Variable           | Effect                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `GRID_RESEED=true` | Reload the Elasticsearch fixtures (and their image files in S3) and seeded collections into the reused stack. |

**Watch out for stale provisioning.** A reused live-reload stack picks up Scala changes (the repo is
bind-mounted and services run under `sbt run`), but _not_ changes to anything applied at
boot: generated service config, CloudFormation templates, bucket contents, OIDC users,
permissions, Elasticsearch fixtures or seeded collections. After changing any of those, restart the local stack.

Uploads and edits persist in a reused stack. Stop it before running the tests if
you need fresh data.
