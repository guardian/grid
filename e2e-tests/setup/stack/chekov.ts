import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { getContainerRuntimeClient } from 'testcontainers';
import type { StartedTestContainer } from 'testcontainers';
import { DOMAIN, IMGOPS_HOST, OIDC_HOST, SERVICE_CONFIGS } from '../constants.ts';

export const CHEKOV_IMAGE = 'ghcr.io/guardian/chekov/nginx:sha-4841ed355fb10451dc697ef164a59fba01f7dfbc';

const LOCALSTACK_ROUTE = {
  sourceHostname: `grid-localstack.${DOMAIN}`,
  alias: `localstack.media.${DOMAIN}`,
  healthPath: '/_localstack/health',
};

export const CHEKOV_ALIASES = [
  ...Object.values(SERVICE_CONFIGS).flatMap(({ primaryHostname, additionalHostnames }) =>
    additionalHostnames.map((host) => ({
      sourceHostname: `${primaryHostname}.${DOMAIN}`,
      alias: `${host}.${DOMAIN}`,
      healthPath: '/management/healthcheck',
    })),
  ),
  LOCALSTACK_ROUTE,
];

export const CHEKOV_HOSTS = [
  ...Object.values(SERVICE_CONFIGS).map(({ primaryHostname }) => `${primaryHostname}.${DOMAIN}`),
  ...CHEKOV_ALIASES.map(({ alias }) => alias),
  IMGOPS_HOST,
  OIDC_HOST,
  `chekov.${DOMAIN}`,
];

/**
 * The S3 bucket hosts Grid itself resolves: the image and image-origin URLs that
 * `rewriteEndpoints` writes into its config. Its S3 client is path-style, so it reaches no
 * other bucket by hostname. Hard-coded so the Grid container can start before LocalStack
 * has created the buckets; `assertGridS3Hosts` checks them once it has.
 */
export const GRID_S3_HOSTS = [
  `grid-dev-imagebucket.s3.${DOMAIN}`,
  `grid-dev-imageoriginbucket.s3.${DOMAIN}`,
];

/** Fails if the provisioned image buckets are not the ones the Grid container was started with. */
export function assertGridS3Hosts({ ImageBucket, ImageOriginBucket }: Record<string, string>): void {
  const missing = [ImageBucket, ImageOriginBucket]
    .map((bucket) => `${bucket}.s3.${DOMAIN}`)
    .filter((host) => !GRID_S3_HOSTS.includes(host));
  if (missing.length) {
    throw new Error(`Update GRID_S3_HOSTS in e2e-tests/setup/chekov.ts: it is missing ${missing.join(', ')}`);
  }
}

export function gridRouteLabels(): Record<string, string> {
  return {
    'devcontainer.metadata': JSON.stringify({
      forwardPorts: Object.values(SERVICE_CONFIGS).map(({ port }) => port),
      portsAttributes: Object.fromEntries(
        Object.values(SERVICE_CONFIGS).map(({ port, primaryHostname }) => [port, { label: primaryHostname }]),
      ),
    }),
  };
}

export function s3BucketHosts(coreStackProps: Record<string, string>): string[] {
  return Object.entries(coreStackProps)
    .filter(([resource]) => resource.endsWith('Bucket'))
    .map(([resource, bucket]) => {
      if (!bucket || !/^[a-z0-9][a-z0-9.-]+$/.test(bucket)) {
        throw new Error(`Invalid S3 bucket for ${resource}: ${bucket}`);
      }
      return `${bucket}.s3.${DOMAIN}`;
    });
}

/** The local mkcert CA directory that Chekov signs its certificates with. */
export function findCaRoot(): string {
  const caRoot = process.env.CAROOT ?? execFileSync('mkcert', ['-CAROOT'], { encoding: 'utf8' }).trim();
  for (const file of ['rootCA.pem', 'rootCA-key.pem']) {
    if (!fs.existsSync(path.join(caRoot, file))) {
      throw new Error(`Missing ${file} in ${caRoot}. Run mkcert -install before starting the stack.`);
    }
  }
  return path.resolve(caRoot);
}

/** Give the Grid services the CA certificate, so they trust Chekov. */
export function prepareChekov(configDir: string): void {
  fs.copyFileSync(path.join(findCaRoot(), 'rootCA.pem'), path.join(configDir, 'ca.crt'));
}

/**
 * Chekov starts without waiting, so the Grid container can map the proxied hostnames to its
 * address straight away. This waits for its Docker healthcheck afterwards.
 */
export async function waitForChekov(container: StartedTestContainer, signal: AbortSignal): Promise<void> {
  const { container: containers } = await getContainerRuntimeClient();
  const deadline = Date.now() + 120_000;
  for (;;) {
    signal.throwIfAborted();
    const { State } = await containers.inspect(containers.getById(container.getId()));
    const status = State.Health?.Status;
    if (status === 'healthy') return;
    if (status === 'unhealthy' || !State.Running) {
      throw new Error(`Chekov is ${State.Running ? status : State.Status}. See its container log.`);
    }
    if (Date.now() >= deadline) throw new Error('Chekov did not pass its healthcheck within 120s');
    await delay(250, undefined, { signal });
  }
}

export async function registerLocalstackAliases(
  container: StartedTestContainer,
  coreStackProps: Record<string, string>,
  signal: AbortSignal,
): Promise<void> {
  await registerRoutes(container, [
    LOCALSTACK_ROUTE,
    ...s3BucketHosts(coreStackProps).map((alias) => ({
      ...LOCALSTACK_ROUTE,
      alias,
    })),
  ], signal);
}

export async function registerChekovAliases(container: StartedTestContainer, signal: AbortSignal): Promise<void> {
  await registerRoutes(container, [
    ...CHEKOV_ALIASES.filter(({ alias }) => alias !== LOCALSTACK_ROUTE.alias),
    { sourceHostname: undefined, alias: IMGOPS_HOST, healthPath: '/_' },
    { sourceHostname: undefined, alias: OIDC_HOST, healthPath: '/.well-known/openid-configuration' },
  ], signal);
}

async function registerRoutes(
  container: StartedTestContainer,
  routes: { sourceHostname?: string; alias: string; healthPath: string }[],
  signal: AbortSignal,
): Promise<void> {
  for (const { healthPath, alias, sourceHostname } of routes) {
    const deadline = Date.now() + 30_000;
    for (;;) {
      signal.throwIfAborted();
      let result = sourceHostname ? await container.exec([
        'curl', '--fail-with-body', '--silent', '--show-error', '--max-time', '10',
        '--data', new URLSearchParams({ sourceHostname, alias }).toString(),
        'http://127.0.0.1:18080/api/aliases',
      ]) : { exitCode: 0, output: '' };
      if (result.exitCode === 0) {
        result = await container.exec([
          'curl', '--fail-with-body', '--silent', '--show-error', '--max-time', '10',
          '--cacert', '/etc/nginx/mkcert/rootCA.pem',
          '--resolve', `${alias}:443:127.0.0.1`,
          `https://${alias}${healthPath}`,
        ]);
        if (result.exitCode === 0) break;
      }
      if (Date.now() >= deadline) {
        const nginx = await container.exec(['nginx', '-t']);
        const diagnostics = await container.exec(['sh', '-c', 'tail -n 100 /var/log/chekov/*.log /var/log/devcontainer-nginx/*.log 2>/dev/null']);
        throw new Error(`Could not configure Chekov route ${alias}: ${result.output}\n${nginx.output}\n${diagnostics.output}`);
      }
      await delay(500, undefined, { signal });
    }
  }
}
