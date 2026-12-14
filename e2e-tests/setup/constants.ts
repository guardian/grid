import * as os from 'os';
import * as path from 'path';

export const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
export const E2E_ROOT = path.join(REPO_ROOT, 'e2e-tests');
export const E2E_TARGET_DIR = path.join(E2E_ROOT, 'target');
export const E2E_LOG_ROOT = path.join(E2E_TARGET_DIR, 'logs');

export const DOMAIN = 'local.dev-gutools.co.uk';
export const EMAIL_DOMAIN = 'guardian.co.uk';
export const REGION = 'eu-west-1';

export const CORE_STACK_NAME = 'grid-dev-core';
export const AUTH_STACK_NAME = 'grid-dev-auth';

export const OIDC_CLIENT_ID = 'grid-local-id';
export const OIDC_CLIENT_SECRET = 'grid-local-secret';
export const OIDC_PORT = 9014;
export const OIDC_HOST = `oidc.${DOMAIN}`;
export const OIDC_LOCAL_HOST = 'oidc.localhost';
export function getOidcIssuer(proxy: boolean): string {
  return proxy ? `https://${OIDC_HOST}` : `http://${OIDC_LOCAL_HOST}:${OIDC_PORT}`;
}
export const OIDC_ISSUER = getOidcIssuer(process.env.GRID_PROXY !== 'false');
export const OIDC_CONTEXT = path.join(REPO_ROOT, 'dev', 'oidc-provider');
export const OIDC_IMAGE = 'grid-e2e-oidc-provider';
export const TEST_ACCOUNTS = {
  fullAccess: `grid-e2e-account@${EMAIL_DOMAIN}`,
  restricted: `grid-e2e-restricted-account@${EMAIL_DOMAIN}`,
  noUpload: `grid-e2e-no-upload-account@${EMAIL_DOMAIN}`,
  /** Can upload but must never do so, and owns no seeded images, so its upload history stays empty. */
  noHistory: `grid-e2e-no-history-account@${EMAIL_DOMAIN}`,
} as const;
export type TestAccount = (typeof TEST_ACCOUNTS)[keyof typeof TEST_ACCOUNTS];
/** Saved browser session for `account`, written by setup/auth.setup.ts. */
export const authStatePath = (account: TestAccount) =>
  path.join(E2E_TARGET_DIR, '.auth', `${account}.json`);
/** Saved browser session for TEST_ACCOUNTS.fullAccess, which every browser scenario starts from. */
export const AUTH_STATE_PATH = authStatePath(TEST_ACCOUNTS.fullAccess);

/** Pre-built application image (see e2e-tests/container-images/Dockerfile). Assumed to exist. */
export const GRID_IMAGE = process.env.CI || process.env.GRID_APP_MODE === 'prod' ? 'grid-e2e-ci' : 'grid-e2e-dev';
export const ELASTICSEARCH_IMAGE = 'docker.elastic.co/elasticsearch/elasticsearch:8.18.3';
export const LOCALSTACK_IMAGE = 'localstack/localstack:4.5.0';
/**
 * imgops: standalone nginx on-the-fly image resizer, built from dev/imgops at setup time.
 * Its nginx.conf proxies to the `localstack` alias on 4566, so it shares the stack network.
 * Published on IMGOPS_PORT, the fixed host port dev-nginx maps `media-imgops` to.
 */
export const IMGOPS_ALIAS = 'imgops';
export const IMGOPS_HOST = `media-imgops.${DOMAIN}`;
export const IMGOPS_PORT = 9008;
export const IMGOPS_CONTEXT = path.join(REPO_ROOT, 'dev', 'imgops');
export const IMGOPS_NGINX_CONF = path.join(IMGOPS_CONTEXT, 'nginx.conf');
/** Stable tag for the imgops image so it persists across runs and Docker reuses cached layers. */
export const IMGOPS_IMAGE = 'grid-e2e-imgops';

/** Network aliases the app container uses to reach the infrastructure containers. */
export const ELASTICSEARCH_ALIAS = 'elasticsearch';
/** Fixed host port, so a stack started by `dev.ts` can be reached without a container handle. */
export const ELASTICSEARCH_PORT = 9200;
export const LOCALSTACK_ALIAS = 'localstack';
export const LOCALSTACK_PORT = 4566;

export type ServiceConfig = {
  port: number;
  primaryHostname: string;
  additionalHostnames: string[];
};

/** Service hostnames and HTTP ports, matching e2e-tests/container-images/entrypoint.ci.sh. */
export const SERVICE_CONFIGS: Record<string, ServiceConfig> = {
  'media-api': { port: 9001, primaryHostname: 'api.media', additionalHostnames: [] },
  thrall: { port: 9002, primaryHostname: 'thrall.media', additionalHostnames: [] },
  'image-loader': { port: 9003, primaryHostname: 'loader.media', additionalHostnames: ['loader-projection.media'] },
  kahuna: { port: 9005, primaryHostname: 'media', additionalHostnames: [] },
  cropper: { port: 9006, primaryHostname: 'cropper.media', additionalHostnames: [] },
  'metadata-editor': { port: 9007, primaryHostname: 'media-metadata', additionalHostnames: [] },
  collections: { port: 9010, primaryHostname: 'media-collections', additionalHostnames: [] },
  auth: { port: 9011, primaryHostname: 'media-auth', additionalHostnames: [] },
  leases: { port: 9012, primaryHostname: 'media-leases', additionalHostnames: [] },
};

export const KAHUNA_PORT = SERVICE_CONFIGS.kahuna.port;
export const MEDIA_API_PORT = SERVICE_CONFIGS['media-api'].port;

export const KAHUNA_URL = `http://localhost:${KAHUNA_PORT}`;
export const MEDIA_API_URL = `http://localhost:${MEDIA_API_PORT}`;
export const ELASTICSEARCH_URL = `http://localhost:${ELASTICSEARCH_PORT}`;
export const LOCALSTACK_URL = `http://localhost:${LOCALSTACK_PORT}`;

/**
 * Generated per-service config, bind-mounted into the app container.
 */
export const CONFIG_DIR = path.join(os.tmpdir(), 'grid-e2e-config');

/**
 * Written into CONFIG_DIR once LocalStack is provisioned and seeded, Grid's config is generated
 * and Elasticsearch is up. The Grid container builds the services straight away but launches
 * them only once it appears. Must match the path in wait_for_stack (images/entrypoint.common.sh).
 */
export const GRID_READY_FILE = '.stack-ready';

/** The API key value uploaded to the KeyBucket (dev/.env API_KEY). */
export const API_KEY = 'e2e-dev';
/** The API_KEY's name, which services record as the author of what it changes (e.g. `leasedBy`). */
export const API_KEY_NAME = 'DEV Key';

/**
 * A second key, in the administrator tier, which may also delete. Only cleanup uses it, so a
 * seeding or test step that deletes by mistake is still refused.
 */
export const ADMIN_API_KEY = 'e2e-admin';
/** The ADMIN_API_KEY's name, as services log it. */
export const ADMIN_API_KEY_NAME = 'E2E Cleanup Key';

/** Headers that authenticate a request to a Grid service with `key`. */
export const mediaKeyHeaders = (key: string = API_KEY) => ({ 'X-Gu-Media-Key': key });
