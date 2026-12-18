import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  createCleanupTaskRunner, createStackResourceTracker, createStartupTaskRunner, createTrackedContainerStarter,
  formatDuration, parallel, sequence,
  type StackDiagnostics,
} from '@guardian/end-to-end-testing';
import { GenericContainer, Network, getContainerRuntimeClient } from 'testcontainers';
import type { StartedNetwork, StartedTestContainer } from 'testcontainers';
import {
  assertGridS3Hosts, CHEKOV_HOSTS, findCaRoot, GRID_S3_HOSTS, prepareChekov, registerChekovAliases,
  registerLocalstackAliases, waitForChekov,
} from './chekov.ts';
import { generateServiceConfig, PLAY_HTTP_SECRET } from '../config.ts';
import {
  ADMIN_API_KEY, CONFIG_DIR, DOMAIN, ELASTICSEARCH_URL, GRID_READY_FILE, IMGOPS_CONTEXT, IMGOPS_IMAGE, KAHUNA_URL,
  MEDIA_API_URL, OIDC_CONTEXT, OIDC_IMAGE, SERVICE_CONFIGS, getOidcIssuer,
} from '../constants.ts';
import { buildImage, resolveDockerBuildEnv } from '../docker-build.ts';
import {
  createAuthStack, createCoreStack, provisioningClients, seedAuthBuckets, seedBuckets, seedKclLeaseTable,
  type StackProps,
} from '../provision.ts';
import { seedCollections } from '../seed-collections.ts';
import { seedElasticsearch } from './seed-elasticsearch.ts';
import { seedImageFiles } from '../seed-image-files.ts';
import {
  chekovContainer, elasticsearchContainer, gridContainer, imgopsContainer, localstackContainer, oidcContainer,
} from './containers.ts';
import type { GridEnvironment } from '../state.ts';

export interface StartStackOptions {
  /** Start the bundled Chekov proxy. Defaults to true unless GRID_PROXY=false. */
  proxy?: boolean;
  /** Load Elasticsearch, S3 image and collection fixtures. Defaults to true. */
  seed?: boolean;
}

async function waitForHealthy(
  port: number,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  const url = `http://localhost:${port}/management/healthcheck`;

  while (true) {
    signal.throwIfAborted();

    try {
      const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(2_000)]);
      const response = await fetch(url, { signal: requestSignal });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // Connection errors are expected while the service boots. A shutdown ends the wait.
      signal.throwIfAborted();
    }
    if (performance.now() >= deadline) {
      throw new Error(`${url} did not pass its healthcheck within ${timeoutMs}ms`);
    }
    await delay(1_000, undefined, { signal });
  }
}

/** Docker wait lets readiness checks report the actual exit instead of a later HTTP timeout. */
async function watchGridExit(container: StartedTestContainer, startup: AbortController): Promise<void> {
  try {
    const client = await getContainerRuntimeClient();
    const { StatusCode } = await client.container.getById(container.getId()).wait();

    startup.abort(new Error(`Grid services container exited with status ${StatusCode} during startup.`));
  } catch (error) {
    startup.abort(error);
  }
}

/** Results that earlier startup steps hand to later ones. */
interface StartupContext {
  network: StartedNetwork;
  buildEnv: NodeJS.ProcessEnv;
  aws: ReturnType<typeof provisioningClients>;
  core: StackProps;
  auth: StackProps;
  /** Only set when the Chekov proxy is enabled. */
  chekov?: StartedTestContainer;
}

export async function startStack(
  options: StartStackOptions,
  diagnostics: StackDiagnostics,
  shutdownSignal?: AbortSignal,
): Promise<GridEnvironment> {
  const { proxy = process.env.GRID_PROXY !== 'false', seed = true } = options;
  const timeoutMs = Number(process.env.GRID_STARTUP_TIMEOUT_MS ?? 300_000);
  const startup = new AbortController();
  const { signal } = startup;
  const resources = createStackResourceTracker();
  const startContainer = createTrackedContainerStarter(resources, diagnostics, signal);
  const interrupt = () => startup.abort(shutdownSignal?.reason);
  const { step, run } = createStartupTaskRunner<StartupContext>(diagnostics, startup);
  let removeConfigDirectory: (() => Promise<void>) | undefined;
  let cleanup: Promise<void> | undefined;

  shutdownSignal?.throwIfAborted();
  shutdownSignal?.addEventListener('abort', interrupt, { once: true });
  diagnostics.addSecrets([ADMIN_API_KEY, PLAY_HTTP_SECRET]);

  async function cleanupStack(): Promise<void> {
    const label = 'cleanup'.padEnd(24);
    const started = performance.now();
    diagnostics.log(`${label} STARTED`, { plainOnly: true });
    const { step, run, ownedResourceSteps } = createCleanupTaskRunner(diagnostics);
    const failures = await run([
      sequence('Cleanup', [
        ...ownedResourceSteps(resources),
        { ...step('remove:config', async () => removeConfigDirectory?.()), enabled: removeConfigDirectory !== undefined },
      ]),
    ], {}, shutdownSignal);
    const duration = formatDuration((performance.now() - started) / 1000);
    const status = failures ? 'FAILED' : 'DONE';
    diagnostics.log(`${label} ${status.padEnd(7)} [${duration}] failures=${failures}`, { plainOnly: true });
    if (diagnostics.live) console.log();
    diagnostics.log(`diagnostics retained: ${diagnostics.directory}`);

    if (failures) {
      throw new Error(`Grid e2e cleanup failed. See ${diagnostics.directory}/stack.log`);
    }
  }

  function stop(): Promise<void> {
    return cleanup ??= cleanupStack();
  }

  function createBuildAndStartTask(
    name: string,
    context: string,
    tag: string,
    define: (image: GenericContainer, network: StartedNetwork) => GenericContainer,
    title = name,
  ) {
    let image: GenericContainer;

    return sequence(title, [
      step(`build:${name}`, async ({ buildEnv }) => {
        image = await buildImage({ name, context, tag, diagnostics, signal, env: buildEnv });
      }),
      step(`start:${name}`, ({ network }) => startContainer(name, define(image, network))),
    ]);
  }

  /**
   * Create the config directory the Grid container mounts. Config is written into it later,
   * so it must not be recreated: the mount would keep showing the replaced directory.
   */
  function prepareGridConfigDirectory(): void {
    const removeConfig = () => rmSync(CONFIG_DIR, { recursive: true, force: true });
    removeConfig();

    // A forced exit cannot await stack teardown.
    const removeConfigOnExit = () => {
      try {
        removeConfig();
      } catch (error) {
        diagnostics.error('remove:config', error);
      }
    };
    process.once('exit', removeConfigOnExit);
    removeConfigDirectory = async () => {
      removeConfig();
      process.off('exit', removeConfigOnExit);
    };

    mkdirSync(CONFIG_DIR, { recursive: true });
  }

  function createKclSeedTask(stream: 'ThrallMessageStream' | 'ThrallLowPriorityMessageStream') {
    return step(`seed:kcl:${stream}`, ({ aws: { dynamo, kinesis }, core }) => (
      seedKclLeaseTable({ dynamo, kinesis, streamName: core[stream], signal })
    ));
  }

  function createServiceHealthCheckTask(name: string) {
    return step(`check:${name}`, () => waitForHealthy(SERVICE_CONFIGS[name].port, timeoutMs, signal));
  }

  const otherServices = Object.keys(SERVICE_CONFIGS).filter((name) => name !== 'collections');

  const startupTasks = [
    step('create:network', async (ctx) => {
      ctx.network = await resources.startNetwork(() => new Network().start());
      signal.throwIfAborted();
      ctx.buildEnv = await resolveDockerBuildEnv();
    }),
    step('prepare:config', async () => prepareGridConfigDirectory()),
    parallel('Stack components', [
      sequence('Grid', [
        parallel('Grid prerequisites', [
          sequence('Grid and Chekov containers', [
            // The Grid container maps the proxied hostnames to Chekov's address when it is
            // created, so Chekov starts first; its healthcheck is awaited afterwards.
            {
              ...step('start:chekov', async (ctx) => {
                let logsDir: string | undefined;
                try {
                  logsDir = diagnostics.createExtraLogDirectory('chekov');
                } catch (error) {
                  diagnostics.error('chekov:log-directory', error);
                }
                ctx.chekov = await startContainer('chekov', chekovContainer(ctx.network, findCaRoot(), logsDir));
              }),
              enabled: proxy,
            },
            // The container builds Kahuna and stages the services while LocalStack and
            // Elasticsearch start, then waits for release:grid before launching them.
            step('start:grid', async ({ network, chekov }) => {
              const proxyRoute = chekov && {
                hosts: [...CHEKOV_HOSTS, ...GRID_S3_HOSTS],
                ipAddress: chekov.getIpAddress(network.getName()),
              };
              const grid = await startContainer('grid', gridContainer(network, CONFIG_DIR, proxyRoute));

              void watchGridExit(grid, startup);
            }),
            { ...step('check:chekov', ({ chekov }) => waitForChekov(chekov!, signal)), enabled: proxy },
          ]),
          sequence('LocalStack', [
            step('start:localstack', async (ctx) => {
              const localstack = await startContainer('localstack', localstackContainer(ctx.network));
              ctx.aws = provisioningClients(localstack.getConnectionUri());
            }),
            step('provision:core', async (ctx) => {
              ctx.core = await createCoreStack(ctx.aws.cfn, signal);
            }),
            step('provision:auth', async (ctx) => {
              ctx.auth = await createAuthStack(ctx.aws.cfn, signal);
            }),
            step('seed:config', ({ aws, core }) => seedBuckets(aws.s3, core, signal)),
            step('seed:auth', ({ aws, auth }) => seedAuthBuckets(aws.s3, auth, {
              oidcIssuer: getOidcIssuer(proxy),
              addSecrets: diagnostics.addSecrets,
              signal,
            })),
            { ...step('seed:images', ({ aws, core }) => seedImageFiles(aws.s3, core, signal)), enabled: seed },
            parallel('seed:kcl', [
              createKclSeedTask('ThrallMessageStream'),
              createKclSeedTask('ThrallLowPriorityMessageStream'),
            ]),
            step('generate:config', async (ctx) => {
              if (proxy) assertGridS3Hosts(ctx.core);
              generateServiceConfig(CONFIG_DIR, ctx.core, ctx.auth, proxy);
              if (proxy) prepareChekov(CONFIG_DIR);
            }),
          ]),
          step('start:elasticsearch', ({ network }) => startContainer('elasticsearch', elasticsearchContainer(network))),
        ]),
        sequence('Grid services', [
          step('release:grid', async () => writeFileSync(join(CONFIG_DIR, GRID_READY_FILE), '')),
          parallel('Service readiness', [
            ...otherServices.map(createServiceHealthCheckTask),
            sequence('Collections', [
              createServiceHealthCheckTask('collections'),
              { ...step('seed:collections', () => seedCollections(signal)), enabled: seed },
            ]),
            // Media API creates Images_Current as it boots. Other services can still be coming up.
            {
              ...step('seed:elasticsearch', () => seedElasticsearch(ELASTICSEARCH_URL, timeoutMs, signal)),
              enabled: seed,
            },
            {
              ...step('check:localstack-routes', ({ chekov, core }) => registerLocalstackAliases(chekov!, core, signal)),
              enabled: proxy,
            },
          ]),
        ]),
      ]),
      createBuildAndStartTask('imgops', IMGOPS_CONTEXT, IMGOPS_IMAGE,
        (image, network) => imgopsContainer(image, network, proxy)),
      createBuildAndStartTask('oidc', OIDC_CONTEXT, OIDC_IMAGE,
        (image, network) => oidcContainer(image, network, proxy), 'OIDC provider'),
    ]),
    { ...step('check:routes', ({ chekov }) => registerChekovAliases(chekov!, signal)), enabled: proxy },
  ];

  try {
    await diagnostics.recordStep('startup', async () => {
      if (diagnostics.live) console.log();
      // Each step fills in the context that later steps read.
      await run(startupTasks, {} as StartupContext, shutdownSignal);
      if (diagnostics.live) console.log();
      diagnostics.log(`stack ready at https://media.${DOMAIN}`);
    }, { plainOnly: true });

    return { configDir: CONFIG_DIR, baseUrl: KAHUNA_URL, mediaApiUrl: MEDIA_API_URL, stop };
  } catch (error) {
    // An interrupted retry may throw a generic AbortError. Keep the original crash or signal.
    const cause = signal.aborted ? signal.reason : error;
    try {
      if (diagnostics.live) console.log();
      await stop();
    } catch (cleanupError) {
      diagnostics.error('cleanup:stack', cleanupError);
    }
    throw cause;
  } finally {
    shutdownSignal?.removeEventListener('abort', interrupt);
  }
}
