import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { StartedTestContainer } from 'testcontainers';
import {
  DOMAIN, IMGOPS_HOST, LOCALSTACK_HOST, OIDC_HOST, SERVICE_CONFIGS, s3BucketHost,
} from '../constants.ts';

const SERVICE_ALIAS_HOSTS = Object.values(SERVICE_CONFIGS).flatMap(({ additionalHostnames }) =>
  additionalHostnames.map((host) => `${host}.${DOMAIN}`),
);

export const CHEKOV_HOSTS = [
  ...Object.values(SERVICE_CONFIGS).map(({ primaryHostname }) => `${primaryHostname}.${DOMAIN}`),
  ...SERVICE_ALIAS_HOSTS,
  LOCALSTACK_HOST,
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
export const GRID_S3_HOSTS = ['grid-dev-imagebucket', 'grid-dev-imageoriginbucket'].map(s3BucketHost);

/** Fails if the provisioned image buckets are not the ones the Grid container was started with. */
export function assertGridS3Hosts({ ImageBucket, ImageOriginBucket }: Record<string, string>): void {
  const missing = [ImageBucket, ImageOriginBucket]
    .map(s3BucketHost)
    .filter((host) => !GRID_S3_HOSTS.includes(host));
  if (missing.length) {
    throw new Error(`Update GRID_S3_HOSTS in e2e-tests/setup/chekov.ts: it is missing ${missing.join(', ')}`);
  }
}

export function prepareChekov(configDir: string): string {
  const caRoot = process.env.CAROOT ?? execFileSync('mkcert', ['-CAROOT'], { encoding: 'utf8' }).trim();
  for (const file of ['rootCA.pem', 'rootCA-key.pem']) {
    if (!fs.existsSync(path.join(caRoot, file))) {
      throw new Error(`Missing ${file} in ${caRoot}. Run mkcert -install before starting the stack.`);
    }
  }
  fs.copyFileSync(path.join(caRoot, 'rootCA.pem'), path.join(configDir, 'ca.crt'));
  return path.resolve(caRoot);
}

/** Chekov discovers LocalStack and its bucket hosts from the container's labels. */
export async function waitForLocalstackRoutes(container: StartedTestContainer, signal: AbortSignal): Promise<void> {
  await waitForRoutes(container, [
    { host: LOCALSTACK_HOST, healthPath: '/_localstack/health' },
    ...GRID_S3_HOSTS.map((host) => ({ host, healthPath: '/' })),
  ], signal);
}

/** Chekov discovers these from container labels; wait until each serves over verified HTTPS. */
export async function waitForChekovRoutes(container: StartedTestContainer, signal: AbortSignal): Promise<void> {
  await waitForRoutes(container, [
    ...SERVICE_ALIAS_HOSTS.map((host) => ({ host, healthPath: '/management/healthcheck' })),
    { host: IMGOPS_HOST, healthPath: '/_' },
    { host: OIDC_HOST, healthPath: '/.well-known/openid-configuration' },
  ], signal);
}

async function waitForRoutes(
  container: StartedTestContainer,
  routes: { host: string; healthPath: string }[],
  signal: AbortSignal,
): Promise<void> {
  for (const { healthPath, host } of routes) {
    const deadline = Date.now() + 30_000;
    for (;;) {
      signal.throwIfAborted();
      const result = await container.exec([
        'curl', '--fail-with-body', '--silent', '--show-error', '--max-time', '10',
        '--cacert', '/etc/nginx/mkcert/rootCA.pem',
        '--resolve', `${host}:443:127.0.0.1`,
        `https://${host}${healthPath}`,
      ]);
      if (result.exitCode === 0) break;
      if (Date.now() >= deadline) {
        const nginx = await container.exec(['nginx', '-t']);
        const diagnostics = await container.exec(['sh', '-c', 'tail -n 100 /var/log/chekov/*.log /var/log/devcontainer-nginx/*.log 2>/dev/null']);
        throw new Error(`Chekov route ${host} is not serving: ${result.output}\n${nginx.output}\n${diagnostics.output}`);
      }
      await delay(500, undefined, { signal });
    }
  }
}
