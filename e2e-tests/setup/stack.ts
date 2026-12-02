/**
 * Boots and tears down the full local Grid stack with Testcontainers:
 *   1. a shared network,
 *   2. Elasticsearch + LocalStack + imgops (infrastructure),
 *   3. the CloudFormation core/auth stacks + seeded buckets (provisioning),
 *   4. generated per-service config (reusing dev/script/generate-config),
 *   5. the pre-built `grid-e2e-ci` / `grid-e2e-dev` image running the Grid services,
 * with the local OIDC provider booting alongside steps 2-5 on the shared network and host port 9014.
 *
 * Used by Playwright's global setup/teardown and by `dev.ts`, which runs the same
 * stack interactively outside the test runner.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { LocalstackContainer } from '@testcontainers/localstack';
import { GenericContainer, Network, Wait, getContainerRuntimeClient } from 'testcontainers';
import type { StartedNetwork, StartedTestContainer } from 'testcontainers';
import {
  ADMIN_API_KEY,
  API_KEY,
  CONFIG_DIR,
  DOMAIN,
  E2E_ROOT,
  EMAIL_DOMAIN,
  ELASTICSEARCH_ALIAS,
  ELASTICSEARCH_IMAGE,
  ELASTICSEARCH_PORT,
  GRID_IMAGE,
  IMGOPS_ALIAS,
  IMGOPS_CONTEXT,
  IMGOPS_IMAGE,
  IMGOPS_NGINX_CONF,
  IMGOPS_PORT,
  KAHUNA_PORT,
  LOCALSTACK_ALIAS,
  LOCALSTACK_IMAGE,
  LOCALSTACK_PORT,
  MEDIA_API_PORT,
  OIDC_CLIENT_ID,
  OIDC_CLIENT_SECRET,
  OIDC_CONTEXT,
  OIDC_IMAGE,
  OIDC_LOCAL_HOST,
  OIDC_PORT,
  REGION,
  REPO_ROOT,
  SERVICE_CONFIGS,
  getOidcIssuer,
} from './constants.ts';
import { generateServiceConfig, PLAY_HTTP_SECRET } from './config.ts';
import { CHEKOV_HOSTS, chekovContainer, gridRouteLabels, prepareChekov, registerChekovAliases, registerLocalstackAliases, s3BucketHosts } from './chekov.ts';
import { buildImage, dockerBuildEnvironment } from './docker-build.ts';
import { reportTo, runTasks } from './progress.ts';
import type { ListrTask } from './progress.ts';
import {
  createAuthStack,
  createCoreStack,
  describeCoreStack,
  provisioningClients,
  seedAuthBuckets,
  seedBuckets,
  seedKclLeaseTable,
} from './provision.ts';
import type { StackProps } from './provision.ts';
import { seedCollections } from './seed-collections.ts';
import { seedElasticsearch } from './seed-elasticsearch.ts';
import { seedImageFiles } from './seed-image-files.ts';
import { createStackDiagnostics, type StackDiagnostics } from './stack-diagnostics.ts';
import type { GridEnvironment } from './state.ts';
import type { ListrTaskFn } from 'listr2';

const LOCALSTACK_SERVICES = [
  "cloudformation",
  "cloudwatch",
  "dynamodb",
  "kinesis",
  "s3",
  "sns",
  "sqs",
  "iam",
].join(",");

export interface StartStackOptions {
  /**
  * Start Chekov instead of relying on the developer's dev-nginx. Defaults to true.
   */
  proxy?: boolean;
  /** Seed Elasticsearch with the image fixtures (and S3 with their files). Defaults to true. */
  seed?: boolean;
  diagnostics?: StackDiagnostics;
}

// Every service is bound to a fixed host port, so its URL is the same whether this process
// started the stack or attached to one already running.
const KAHUNA_URL = `http://localhost:${KAHUNA_PORT}`;
const MEDIA_API_URL = `http://localhost:${MEDIA_API_PORT}`;
const ELASTICSEARCH_URL = `http://localhost:${ELASTICSEARCH_PORT}`;
const LOCALSTACK_URL = `http://localhost:${LOCALSTACK_PORT}`;

/** How much of the stack is already listening on the fixed host ports. */
type StackProbe = 'none' | 'healthy' | 'partial';

const PROBE_OUTCOMES: Record<StackProbe, string> = {
  none: 'No running Grid stack found',
  healthy: `Found a Grid stack already running on ${KAHUNA_URL}`,
  partial: 'Found a partially running Grid stack',
};

const PROBE_TIMEOUT_MS = 2_000;

/** Names a container by its role in the stack, since Docker otherwise assigns a random one. */
const ROLE_LABEL = 'uk.co.guardian.grid.role';

/** The subset of a started stack that teardown needs; a partially-booted stack also fits. */
interface StoppableStack {
  diagnostics: StackDiagnostics;
  network?: StartedNetwork;
  containers: StartedTestContainer[];
  configDir?: string;
}

/** What the boot tasks build up. Each task mutates it in place for the ones that follow. */
interface BootContext extends StoppableStack {
  coreStackProps?: StackProps;
  authStackProps?: StackProps;
  caRoot?: string;
  chekov?: StartedTestContainer;
  /** Rejects as soon as the Grid services container dies, so readiness waits fail fast. */
  gridCrashed?: Promise<never>;
}

/**
 * Set while this process owns the config directory, so the exit hook below never deletes
 * the config of a stack started elsewhere and still running (see `attachToStack`).
 */
let ownedConfigDir: string | undefined;

// Catches the exits that bypass `stopStack`, such as a Ctrl-C mid-boot in dev.ts.
// Must stay synchronous: async work in an `exit` handler never runs.
process.on('exit', () => {
  if (ownedConfigDir) {
    fs.rmSync(ownedConfigDir, { recursive: true, force: true });
  }
});

function elasticsearchContainer(network: StartedNetwork): GenericContainer {
  return new GenericContainer(ELASTICSEARCH_IMAGE)
    .withName('grid-elasticsearch')
    .withNetwork(network)
    .withNetworkAliases(ELASTICSEARCH_ALIAS)
    .withLabels({ [ROLE_LABEL]: 'Elasticsearch' })
    .withEnvironment({
      'discovery.type': 'single-node',
      'xpack.security.enabled': 'false',
      ES_JAVA_OPTS: '-Xms1024m -Xmx1024m',
    })
    .withExposedPorts({ container: ELASTICSEARCH_PORT, host: ELASTICSEARCH_PORT })
    .withWaitStrategy(
      Wait.forHttp('/_cluster/health', ELASTICSEARCH_PORT).forStatusCodeMatching((code) => code < 300),
    )
    .withStartupTimeout(180_000);
}

function localstackContainer(network: StartedNetwork): LocalstackContainer {
  return new LocalstackContainer(LOCALSTACK_IMAGE)
    .withNetwork(network)
    .withNetworkAliases(LOCALSTACK_ALIAS)
    .withLabels({ [ROLE_LABEL]: 'LocalStack', 'devcontainer.hostname': 'grid-localstack', 'devcontainer.application.port': String(LOCALSTACK_PORT) })
    .withExposedPorts({ container: LOCALSTACK_PORT, host: LOCALSTACK_PORT })
    .withEnvironment({
      SERVICES: LOCALSTACK_SERVICES,
      DEFAULT_REGION: REGION,
      KINESIS_ERROR_PROBABILITY: '0.0',
      // Make resource URLs resolve via the network alias so the
      // app container can reach them, and keep queue URLs path-style.
      LOCALSTACK_HOST: `${LOCALSTACK_ALIAS}:${LOCALSTACK_PORT}`,
      SQS_ENDPOINT_STRATEGY: 'path',
    })
    .withStartupTimeout(120_000);
}

/**
 * imgops: standalone nginx image resizer, built from dev/imgops. Its nginx.conf proxies to
 * the `localstack` alias on 4566, so it shares the stack network.
 */
function imgopsContainer(image: GenericContainer, network: StartedNetwork, proxy: boolean): GenericContainer {
  const container = image
    .withNetwork(network)
    .withLabels({
      [ROLE_LABEL]: 'imgops',
      ...(proxy ? {
        'devcontainer.metadata': JSON.stringify({
          forwardPorts: [80],
          portsAttributes: { '80': { label: 'media-imgops' } },
        }),
      } : {}),
    })
    .withCopyFilesToContainer([{ source: IMGOPS_NGINX_CONF, target: '/etc/nginx/nginx.conf' }])
    .withExposedPorts({ container: 80, host: IMGOPS_PORT })
    .withWaitStrategy(Wait.forHttp('/_', 80).forStatusCode(200))
    .withStartupTimeout(120_000);

  return proxy ? container : container.withNetworkAliases(IMGOPS_ALIAS);
}

/**
 * Reuse the host's npm and sbt dependency caches so the container does not re-download
 * dependencies on every run. The devenv exposes persistent sbt cache dirs via env vars;
 * we also accept the standard user locations. Mounts are skipped when the host dir is
 * absent, so local runs without an existing cache remain unaffected.
 */
function dependencyCacheBindMounts(): { source: string; target: string; mode: 'rw' }[] {
  const candidates: { host: string | undefined; target: string }[] = [
    {
      host: path.join(os.homedir(), '.npm'),
      target: '/root/.npm',
    },
    {
      host: process.env.DEVENV_COURSIER_CACHE_MOUNT_DIR ?? path.join(os.homedir(), '.cache', 'coursier', 'v1'),
      target: '/root/.cache/coursier/v1',
    },
    {
      host: process.env.DEVENV_IVY_CACHE_MOUNT_DIR ?? path.join(os.homedir(), '.ivy2', 'cache'),
      target: '/root/.ivy2/cache',
    },
  ];

  return candidates.flatMap(({ host, target }) => {
    if (!host || !fs.existsSync(host)) {
      return [];
    }
    const source = fs.realpathSync.native(host);
    return [{ source, target, mode: 'rw' as const }];
  });
}

/**
 * All Grid services under test run inside this single container and talk to each
 * other over its localhost. Each is published on the fixed host port its
 * dev-nginx mapping expects (dev/nginx-mappings.yml), so the developer's
 * dev-nginx routes the https://*.media.<domain> domains straight into this
 * container.
 */
function gridContainer(
  network: StartedNetwork,
  configDir: string,
  proxyHosts: string[],
): GenericContainer {
  return new GenericContainer(GRID_IMAGE)
    .withNetwork(network)
    .withExtraHosts(proxyHosts.map((host) => ({ host, ipAddress: 'host-gateway' })))
    .withLabels({ [ROLE_LABEL]: 'the Grid services', ...gridRouteLabels() })
    .withExposedPorts(
      ...Object.values(SERVICE_CONFIGS).map(({ port }) => ({ container: port, host: port })),
    )
    .withBindMounts([
      // Services read config from ~/.grid; /etc/grid is honoured too. Mount both.
      { source: configDir, target: '/root/.grid', mode: 'ro' },
      { source: configDir, target: '/etc/grid', mode: 'ro' },
      // Both images run the services from source with sbt, so mount the repo over
      // /build. CI compiles once and runs; dev recompiles live on host edits.
      { source: REPO_ROOT, target: '/build', mode: 'rw' as const },
      // Reuse host dependency caches when present, so runs avoid re-downloading deps.
      ...dependencyCacheBindMounts(),
    ])
    .withEnvironment({
      AWS_ACCESS_KEY_ID: 'test',
      AWS_SECRET_ACCESS_KEY: 'test',
      AWS_REGION: REGION,
      AWS_DEFAULT_REGION: REGION,
      AWS_CBOR_DISABLE: 'true',
    })
    // Waiting on the healthchecks here would collapse every service into one opaque wait;
    // the first line of output is enough to hand over to the per-service checks below.
    .withWaitStrategy(Wait.forLogMessage(/./))
    .withStartupTimeout(10_000);
}

/**
 * Reject as soon as the container exits, the Docker-native equivalent of `docker wait`.
 * The readiness tasks race this, so a dead container aborts the boot at once instead of
 * polling healthchecks until the startup timeout elapses.
 */
async function rejectWhenExited(container: StartedTestContainer): Promise<never> {
  const client = await getContainerRuntimeClient();
  const { StatusCode } = await client.container.getById(container.getId()).wait();
  throw new Error(
    `Grid services container exited with status ${StatusCode} before its services became healthy.`,
  );
}

/** Resolve with `work`, or reject early if the Grid container dies first. */
function failFastOnCrash<T>(work: Promise<T>, crashed: Promise<never>): Promise<T> {
  return Promise.race([work, crashed]);
}

function oidcContainer(image: GenericContainer, network: StartedNetwork, proxy: boolean): GenericContainer {
  const container = image
    .withNetwork(network)
    .withLabels({
      [ROLE_LABEL]: 'the local OIDC provider',
      ...(proxy ? { 'devcontainer.hostname': 'oidc', 'devcontainer.application.port': String(OIDC_PORT) } : {}),
    })
    .withEnvironment({
      DOMAIN,
      EMAIL_DOMAIN,
      OIDC_CLIENT_ID,
      OIDC_CLIENT_SECRET,
      OIDC_ISSUER: getOidcIssuer(proxy),
      OIDC_TRUST_PROXY: String(proxy),
    })
    .withCopyFilesToContainer([
      {
        source: path.join(REPO_ROOT, 'e2e-tests', 'fixtures', 'auth', 'users.json'),
        target: '/etc/grid/users.json',
      },
    ])
    .withExposedPorts({ container: OIDC_PORT, host: OIDC_PORT })
    .withWaitStrategy(Wait.forLogMessage(/local oidc provider listening/))
    .withStartupTimeout(60_000);

  return proxy ? container : container.withNetworkAliases(OIDC_LOCAL_HOST);
}

/** Poll a fixed host port until its healthcheck passes, reporting how long it has waited. */
async function waitForHealthy(
  port: number,
  healthPath: string,
  timeoutMs: number,
  report: (message: string) => void,
): Promise<void> {
  const startedAt = Date.now();
  const deadline = startedAt + timeoutMs;

  for (; ;) {
    const { healthy } = await isServiceHealthy(healthPath)(port);
    if (healthy) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`localhost:${port}/${healthPath} did not pass its healthcheck within ${timeoutMs}ms`);
    }

    report(`waiting on localhost:${port} (${Math.round((Date.now() - startedAt) / 1000)}s)`);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

function startContainer<T extends StartedTestContainer>(
  name: string,
  definition: Pick<GenericContainer, 'withLogConsumer'> & { start(): Promise<T> },
  diagnostics: StackDiagnostics,
): Promise<T> {
  definition.withLogConsumer((stream) => diagnostics.capture('containers', name, stream));
  return diagnostics.step(`start:${name}`, () => definition.start());
}

/**
 * Start LocalStack and provision everything held in it. Sequential: each step needs the
 * resources the one before it created.
 */
function localstackTasks(seed: boolean, proxy: boolean): ListrTask<BootContext>[] {
  let clients: ReturnType<typeof provisioningClients>;

  return [
    {
      title: 'Start container',
      task: async (ctx) => {
        const localstack = await startContainer('localstack', localstackContainer(ctx.network!), ctx.diagnostics);
        ctx.containers.push(localstack);
        clients = provisioningClients(localstack.getConnectionUri());
      },
    },
    {
      title: 'Apply core CloudFormation template',
      task: async (ctx) => {
        ctx.coreStackProps = await createCoreStack(clients.cfn);
      },
    },
    {
      title: 'Apply auth CloudFormation template',
      task: async (ctx) => {
        ctx.authStackProps = await createAuthStack(clients.cfn);
      },
    },
    {
      title: 'Seed config buckets',
      task: (ctx) => seedBuckets(clients.s3, ctx.coreStackProps!),
    },
    {
      title: 'Seed auth buckets',
      task: (ctx) => seedAuthBuckets(clients.s3, ctx.authStackProps!, {
        oidcIssuer: getOidcIssuer(proxy),
        addSecrets: ctx.diagnostics.addSecrets,
      }),
    },
    {
      title: 'Seed image files',
      skip: () => !seed && 'seeding not requested',
      task: (ctx, task) => seedImageFiles(clients.s3, ctx.coreStackProps!, reportTo(task)),
    },
    {
      title: 'Seed KCL lease tables',
      task: async (ctx) => {
        await Promise.all(
          [
            ctx.coreStackProps!.ThrallMessageStream,
            ctx.coreStackProps!.ThrallLowPriorityMessageStream,
          ].map((stream) => seedKclLeaseTable(clients.dynamo, clients.kinesis, stream)),
        );
      },
    },
  ];
}

/** Start the whole stack, tearing down anything already started if a later step fails. */
export async function startStack(options: StartStackOptions = {}): Promise<GridEnvironment> {
  const { proxy = process.env.GRID_PROXY !== 'false', seed = true, diagnostics = createStackDiagnostics(E2E_ROOT) } = options;
  diagnostics.addSecrets([API_KEY, ADMIN_API_KEY, OIDC_CLIENT_SECRET, PLAY_HTTP_SECRET]);

  const startupTimeoutMs = Number(process.env.GRID_STARTUP_TIMEOUT_MS ?? 300_000);
  const context: BootContext = { containers: [], diagnostics };

  const gridTasks: ListrTask<BootContext>[] = [
    {
      title: 'Start infrastructure',
      task: (_, task) =>
        task.newListr(
          [
            {
              title: 'Elasticsearch',
              task: async (ctx) => {
                ctx.containers.push(await startContainer('elasticsearch', elasticsearchContainer(ctx.network!), diagnostics));
              },
            },
            {
              // nginx resolves the `localstack` alias per request, so this need not wait for it.
              title: 'imgops',
              task: (_, imgopsTask) => {
                let image: GenericContainer;

                return imgopsTask.newListr(
                  [
                    {
                      title: 'Build image',
                      task: async () => {
                        image = await buildImage({
                          name: 'imgops',
                          context: IMGOPS_CONTEXT,
                          tag: IMGOPS_IMAGE,
                          diagnostics,
                          env: await dockerBuildEnvironment(),
                        });
                      },
                    },
                    {
                      title: 'Start container',
                      task: async (ctx) => {
                        ctx.containers.push(await startContainer('imgops', imgopsContainer(image, ctx.network!, proxy), diagnostics));
                      },
                    },
                  ],
                  { concurrent: false },
                );
              },
            },
            {
              title: 'LocalStack',
              task: (_, task) => task.newListr(localstackTasks(seed, proxy), { concurrent: false }),
            },
          ],
          { concurrent: true },
        ),
    },
    {
      title: 'Generate service config',
      task: (ctx) => {
        // Reaching here means the probe found no live stack, so recreating the shared path is
        // safe and clears anything a killed run left behind.
        fs.rmSync(CONFIG_DIR, { recursive: true, force: true });
        fs.mkdirSync(CONFIG_DIR, { recursive: true });
        ctx.configDir = CONFIG_DIR;
        ownedConfigDir = CONFIG_DIR;
        generateServiceConfig(CONFIG_DIR, ctx.coreStackProps!, ctx.authStackProps!, proxy);

        if (proxy) {
          ctx.caRoot = prepareChekov(CONFIG_DIR);
        }
      },
    },
    {
      title: 'Start Grid services',
      task: (_, task) =>
        task.newListr([
          {
            title: 'Start container',
            task: async (ctx) => {
              const proxyHosts = proxy ? [...CHEKOV_HOSTS, ...s3BucketHosts(ctx.coreStackProps!)] : [];
              const definition = gridContainer(ctx.network!, ctx.configDir!, proxyHosts);
              const started = await startContainer('grid', definition, diagnostics);
              ctx.containers.push(started);
              // A clean boot never awaits this, so sink it to avoid an unhandled rejection
              // when the container finally stops during teardown.
              ctx.gridCrashed = rejectWhenExited(started);
              ctx.gridCrashed.catch(() => { });
            },
          },
          {
            title: 'Wait for services',
            task: (ctx, services) => {
              const crashed = ctx.gridCrashed!;
              const readiness: ListrTask<BootContext>[] = [
                ...Object.entries(SERVICE_CONFIGS).map(([service, { port }]): { title: string, task: ListrTaskFn<BootContext, any, any> } => ({
                  title: service,
                  task: (_, serviceTask) =>
                    failFastOnCrash(
                      waitForHealthy(port, 'management/healthcheck', startupTimeoutMs, reportTo(serviceTask)),
                      crashed,
                    ),
                })),
                {
                  // Waits for the `Images_Current` alias the app assigns on startup, so this
                  // only needs the container running, not every service healthy.
                  title: 'Seed Elasticsearch',
                  skip: () => !seed && 'seeding not requested',
                  task: (_, seedTask) =>
                    failFastOnCrash(
                      seedElasticsearch(ELASTICSEARCH_URL, startupTimeoutMs, reportTo(seedTask)),
                      crashed,
                    ),
                },
                {
                  title: 'Seed collections',
                  skip: () => !seed && 'seeding not requested',
                  task: (_, seedTask) => {
                    const report = reportTo(seedTask);
                    return failFastOnCrash(
                      waitForHealthy(SERVICE_CONFIGS.collections.port, 'management/healthcheck', startupTimeoutMs, report)
                        .then(() => seedCollections(report)),
                      crashed,
                    );
                  },
                },
                {
                  title: 'Start Chekov reverse proxy',
                  task: (_, task) => task.newListr([
                    {
                      title: 'Start Chekov reverse proxy',
                      skip: () => !proxy && 'using external dev-nginx',
                      task: async (ctx) => {
                        ctx.chekov = await startContainer('chekov', chekovContainer(ctx.network!, ctx.caRoot!), diagnostics);
                        ctx.containers.push(ctx.chekov);
                      },
                    },
                    {
                      title: 'Register LocalStack routes',
                      skip: () => !proxy && 'using direct LocalStack endpoints',
                      task: (ctx) => registerLocalstackAliases(ctx.chekov!, ctx.coreStackProps!),
                    },
                  ],
                    { concurrent: false })
                }
              ];

              return services.newListr(readiness, { concurrent: true });
            },
          },
        ]),
    },
  ];

  const tasks: ListrTask<BootContext>[] = [
    {
      title: 'Create network',
      task: async (ctx) => {
        ctx.network = await new Network().start();
      },
    },
    {
      // Grid only contacts the OIDC provider at login, so neither waits on the other.
      title: 'Start services',
      task: (_, task) =>
        task.newListr(
          [
            {
              title: 'OIDC provider',
              task: (_, oidcTask) => {
                let image: GenericContainer;

                return oidcTask.newListr(
                  [
                    {
                      title: 'Build image',
                      task: async () => {
                        image = await buildImage({
                          name: 'oidc',
                          context: OIDC_CONTEXT,
                          tag: OIDC_IMAGE,
                          diagnostics,
                          env: await dockerBuildEnvironment(),
                        });
                      },
                    },
                    {
                      title: 'Start container',
                      task: async (ctx) => {
                        ctx.containers.push(await startContainer('oidc', oidcContainer(image, ctx.network!, proxy), diagnostics));
                      },
                    },
                  ],
                  { concurrent: false },
                );
              },
            },
            {
              title: 'Grid',
              task: (_, gridTask) => gridTask.newListr(gridTasks, { concurrent: false }),
            },
          ],
          { concurrent: true },
        ),
    },
    {
      title: 'Register Chekov routes',
      skip: () => !proxy && 'using external dev-nginx',
      task: async (ctx) => {
        await registerChekovAliases(ctx.chekov!);
      },
    },
  ];

  try {
    await runTasks(tasks, context);

    return {
      network: context.network,
      containers: context.containers,
      configDir: context.configDir,
      diagnostics,
      baseUrl: KAHUNA_URL,
      mediaApiUrl: MEDIA_API_URL,
    };
  } catch (error) {
    // Leave nothing running if we failed part-way through the boot.
    await stopStack(context);
    throw error;
  }
}

/** Is a service answering its healthcheck on this fixed host port? */
const isServiceHealthy = (path: string) => async (port: number): Promise<{ port: number, healthy: boolean }> => {
  try {
    const response = await fetch(`http://localhost:${port}/${path}`, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return { port, healthy: response.ok };
  } catch {
    return { port, healthy: false };
  }
}

/**
 * Probe the fixed host ports for an already-running stack.
 *
 * The ports are pinned, so a live stack is always reachable at localhost:<service port>.
 * That makes the probe, rather than the presence of the URLs file, the source of truth:
 * the file outlives a `SIGKILL`ed run and would otherwise point tests at nothing.
 */
export async function probeStack(): Promise<{ state: StackProbe; healthy: number[]; ports: number[] }> {
  const healthchecks = [
    ...Object.values(SERVICE_CONFIGS).map(({ port }) => isServiceHealthy('management/healthcheck')(port)),
    isServiceHealthy('.well-known/openid-configuration')(OIDC_PORT),
    isServiceHealthy('_cluster/health')(ELASTICSEARCH_PORT),
    isServiceHealthy('_localstack/health')(LOCALSTACK_PORT),
    isServiceHealthy('_')(IMGOPS_PORT)
  ];

  const results = await Promise.all(healthchecks);
  const healthy = results.filter(({ healthy }) => healthy).map(({ port }) => port);
  const ports = results.map(({ port }) => port);

  if (healthy.length === 0) return { state: 'none', healthy, ports };
  if (healthy.length === ports.length) return { state: 'healthy', healthy, ports };
  return { state: 'partial', healthy, ports };
}

/**
 * Attach to a running stack if there is a healthy one, otherwise boot a fresh one.
 *
 * The returned environment holds handles only for what this call created, so teardown
 * never stops a stack started by `npm run dev:e2e`.
 */
export async function ensureStack(options: StartStackOptions = {}): Promise<GridEnvironment> {
  const { diagnostics = createStackDiagnostics(E2E_ROOT) } = options;
  // Nothing pre-exists in CI, and silently attaching there would undermine the run.
  const reuseAllowed = !process.env.CI;

  const { state, healthy, ports } = await probeStack();
  diagnostics.log(PROBE_OUTCOMES[state]);

  if (state === 'partial') {
    const missing = ports.filter((port) => !healthy.includes(port));
    throw new Error(
      `A partial Grid stack is running: ports ${healthy.join(', ')} are healthy but ` +
      `${missing.join(', ')} are not. Stop it (or wait for it to finish booting) and retry.`,
    );
  }

  if (state === 'healthy') {
    if (!reuseAllowed) {
      throw new Error(
        'A Grid stack is already running and reuse is disabled, as we are running in CI. ' +
        'Stop it before starting a fresh one; the fixed host ports cannot be shared.',
      );
    }
    return attachToStack(options, diagnostics);
  }

  return startStack({ ...options, diagnostics });
}

/**
 * Build an environment for a stack this process did not start. It owns no containers,
 * so `stopStack` leaves everything running.
 */
async function attachToStack(options: StartStackOptions, diagnostics: StackDiagnostics): Promise<GridEnvironment> {
  // Re-seeding is opt-in: whoever started the stack already seeded it, and the fixtures
  // are only reloaded on request because tests may have since changed the data.
  const reseed = options.seed === true || process.env.GRID_RESEED === 'true';

  await runTasks(
    [
      {
        title: 'Re-seed Elasticsearch',
        skip: () => !reseed && 'reseeding not requested',
        task: async (_, task) => {
          await seedElasticsearch(ELASTICSEARCH_URL, 60_000, reportTo(task));
        },
      },
      {
        title: 'Re-seed image files',
        skip: () => !reseed && 'reseeding not requested',
        task: async (_, task) => {
          const { cfn, s3 } = provisioningClients(LOCALSTACK_URL);
          await seedImageFiles(s3, await describeCoreStack(cfn), reportTo(task));
        },
      },
      {
        title: 'Re-seed collections',
        skip: () => !reseed && 'reseeding not requested',
        task: async (_, task) => {
          await seedCollections(reportTo(task));
        },
      },
    ],
    {},
  );

  return { containers: [], baseUrl: KAHUNA_URL, mediaApiUrl: MEDIA_API_URL, diagnostics };
}

/** Stop what this process started and delete what it wrote; anything else is left alone. */
export async function stopStack(environment: StoppableStack | undefined): Promise<void> {
  if (!environment) {
    return;
  }

  const { containers, network, configDir, diagnostics } = environment;

  const tasks: ListrTask<object>[] = [
    // Reverse start order, so nothing is stopped before whatever depends on it.
    ...[...containers].reverse().map((container) => ({
      title: `Stop ${container.getLabels()[ROLE_LABEL] ?? container.getName()}`,
      task: () => diagnostics.step(`stop:${container.getLabels()[ROLE_LABEL] ?? container.getName()}`, () => container.stop()),
    })),
    ...(network ? [{ title: 'Remove network', task: () => diagnostics.step('remove:network', () => network.stop()) }] : []),
    ...(configDir
      ? [
        {
          title: 'Remove generated config',
          task: () => diagnostics.step('remove:config', async () => {
            fs.rmSync(configDir, { recursive: true, force: true });
            ownedConfigDir = undefined;
          }),
        },
      ]
      : []),
  ];

  if (tasks.length === 0) {
    return;
  }

  // Every step is best-effort: a failure is reported against its task and the rest still run.
  await runTasks(tasks, {}, { exitOnError: false });
}
