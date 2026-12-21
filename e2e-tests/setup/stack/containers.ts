import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ApplicationContainer } from '@guardian/end-to-end-testing';
import { LocalstackContainer } from '@testcontainers/localstack';
import { GenericContainer, Wait } from 'testcontainers';
import type { StartedNetwork } from 'testcontainers';
import { CHEKOV_IMAGE } from './chekov.ts';
import {
  DOMAIN, EMAIL_DOMAIN, ELASTICSEARCH_ALIAS, ELASTICSEARCH_IMAGE, ELASTICSEARCH_PORT,
  GRID_IMAGE, IMGOPS_ALIAS, IMGOPS_NGINX_CONF, IMGOPS_PORT,
  LOCALSTACK_ALIAS, LOCALSTACK_IMAGE, LOCALSTACK_PORT,
  OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_HOST, OIDC_LOCAL_HOST, OIDC_PORT,
  REGION, REPO_ROOT, SERVICE_CONFIGS, getOidcIssuer,
} from '../constants.ts';

const ROLE_LABEL = 'uk.co.guardian.grid.role';
const LOCALSTACK_SERVICES = 'cloudformation,cloudwatch,dynamodb,kinesis,s3,sns,sqs,iam';

export function elasticsearchContainer(network: StartedNetwork): GenericContainer {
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

export function localstackContainer(network: StartedNetwork): LocalstackContainer {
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
export function imgopsContainer(image: GenericContainer, network: StartedNetwork, proxy: boolean): GenericContainer {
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
 * Resolves a host dependency cache dir so the container does not re-download dependencies
 * on every run, or undefined when it is absent so runs without an existing cache are unaffected.
 */
function hostCacheDir(dir: string): string | undefined {
  return fs.existsSync(dir) ? fs.realpathSync.native(dir) : undefined;
}

/**
 * All Grid services under test run inside this single container and talk to each
 * other over its localhost. Chekov uses the service labels and published host
 * ports for routing. The same ports are used with the developer's dev-nginx.
 */
export function gridContainer(
  network: StartedNetwork,
  configDir: string,
  proxyHosts: string[],
): GenericContainer {
  const bunCacheDir = hostCacheDir(path.join(os.homedir(), '.bun', 'install', 'cache'));

  return new ApplicationContainer({
    image: GRID_IMAGE,
    name: 'grid-services',
    network,
    exposedPorts: Object.values(SERVICE_CONFIGS).map(({ port, primaryHostname }) => ({
      port: { container: port, host: port },
      hostNames: [primaryHostname],
    })),
    healthCheckPort: SERVICE_CONFIGS.kahuna.port,
    healthCheckPath: '/management/healthcheck',
    // Both images run the services from source with sbt, so mount the repo over
    // /build. CI compiles once and runs; dev recompiles live on host edits.
    projectHostPath: REPO_ROOT,
    projectContainerPath: '/build',
    coursierCacheDir: hostCacheDir(
      process.env.DEVENV_COURSIER_CACHE_MOUNT_DIR ?? path.join(os.homedir(), '.cache', 'coursier', 'v1'),
    ),
    ivyCacheDir: hostCacheDir(process.env.DEVENV_IVY_CACHE_MOUNT_DIR ?? path.join(os.homedir(), '.ivy2', 'cache')),
    npmCacheDir: hostCacheDir(path.join(os.homedir(), '.npm', '_cacache')),
  })
    .withExtraHosts(proxyHosts.map((host) => ({ host, ipAddress: 'host-gateway' })))
    .withLabels({ [ROLE_LABEL]: 'the Grid services' })
    .withBindMounts([
      // Services read config from ~/.grid; /etc/grid is honoured too. Mount both.
      { source: configDir, target: '/root/.grid', mode: 'ro' },
      { source: configDir, target: '/etc/grid', mode: 'ro' },
      ...(bunCacheDir ? [{ source: bunCacheDir, target: '/root/.bun/install/cache', mode: 'rw' as const }] : []),
    ])
    .withEnvironment({
      AWS_ACCESS_KEY_ID: 'test',
      AWS_SECRET_ACCESS_KEY: 'test',
      AWS_REGION: REGION,
      AWS_DEFAULT_REGION: REGION,
      AWS_CBOR_DISABLE: 'true',
      // The entrypoint builds, then waits for GRID_READY_FILE before launching the services.
      GRID_WAIT_FOR_STACK: 'true',
    })
    // Replaces ApplicationContainer's healthcheck wait: the services only launch once the
    // stack is ready, and the per-service checks below report each one separately.
    .withWaitStrategy(Wait.forLogMessage(/./))
    .withStartupTimeout(10_000);
}

export function oidcContainer(image: GenericContainer, network: StartedNetwork, proxy: boolean): GenericContainer {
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
    .withWaitStrategy(
      Wait.forHttp('/.well-known/openid-configuration', OIDC_PORT, { abortOnContainerExit: true })
        .withHeaders(proxy ? { Host: OIDC_HOST, 'X-Forwarded-Proto': 'https' } : {})
        .forStatusCode(200),
    )
    .withStartupTimeout(60_000);

  return proxy ? container : container.withNetworkAliases(OIDC_LOCAL_HOST);
}

export function chekovContainer(
  network: StartedNetwork,
  caRoot: string,
  logsDir?: string,
): GenericContainer {
  return new GenericContainer(CHEKOV_IMAGE)
    .withName('grid-chekov-nginx')
    .withNetwork(network)
    .withExtraHosts([{ host: 'host.docker.internal', ipAddress: 'host-gateway' }])
    .withLabels({ [ROLE_LABEL]: 'Chekov reverse proxy' })
    .withBindMounts([
      { source: process.env.TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE ?? '/var/run/docker.sock', target: '/var/run/docker.sock', mode: 'ro' },
      { source: caRoot, target: '/etc/nginx/mkcert', mode: 'ro' },
      ...(logsDir ? [{ source: logsDir, target: '/var/log/chekov', mode: 'rw' as const }] : []),
    ])
    .withEnvironment({
      BASE_DOMAIN: DOMAIN,
      DOCKER_SOCKET: '/var/run/docker.sock',
      NGINX_CONFIG_PATH: '/etc/nginx/conf.d/generated.conf',
      TLS_CERT: '/etc/nginx/certs/wildcard.crt',
      TLS_KEY: '/etc/nginx/certs/wildcard.key',
      LOCAL_CA_CERT: '/etc/nginx/mkcert/rootCA.pem',
      LOCAL_CA_KEY: '/etc/nginx/mkcert/rootCA-key.pem',
      DEBOUNCE_MS: '500',
    })
    .withExposedPorts({ container: 80, host: 80 }, { container: 443, host: 443 })
    .withWaitStrategy(Wait.forHealthCheck())
    .withStartupTimeout(120_000);
}
