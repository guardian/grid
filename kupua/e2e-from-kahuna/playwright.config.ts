/** Runs Kahuna's scenarios against Kupua on a fresh disposable Grid stack. See README.md. */
import './overlay.ts';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PlaywrightTestConfig } from '@playwright/test';
// From the overlay directly: static imports resolve before the hook above is registered.
import { AUTH_STATE_PATH, KAHUNA_URL } from './overlay/setup/constants.ts';

const fromGrid = createRequire(new URL('../../e2e-tests/package.json', import.meta.url));
const { devices } = fromGrid('@playwright/test') as typeof import('@playwright/test');
const { defineBddConfig } = fromGrid('playwright-bdd') as {
  defineBddConfig: (options: {
    features: string;
    featuresRoot: string;
    steps: string[];
    outputDir: string;
    tags: string;
  }) => string;
};

const runDir = process.env.GRID_E2E_RUN_DIR;
if (!runDir) throw new Error('Use npm run test:e2e:kahuna (or test:e2e:kahuna:check)');
const quick = process.env.KUPUA_E2E_QUICK === 'true';
const gridRoot = fileURLToPath(new URL('../../e2e-tests/', import.meta.url));

// run.mjs and check.mjs link both feature folders under target/.features/@kupua, so every
// scenario is tagged @kupua.
const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const testDir = defineBddConfig({
  features: local('./target/.features/**/*.feature'),
  featuresRoot: local('./target/.features'),
  steps: [join(gridRoot, 'steps/**/*.ts'), local('./steps/**/*.ts')],
  outputDir: local('./target/.features-gen'),
  tags: 'not @todo',
});

export default {
  testDir,
  outputDir: join(runDir, 'test-results'),
  globalSetup: '../../e2e-tests/setup/global-setup.ts',
  globalTeardown: '../../e2e-tests/setup/global-teardown.ts',
  reporter: [
    ['list'],
    ['json', { outputFile: join(runDir, 'report.json') }],
    ['html', { outputFolder: join(runDir, 'playwright-report'), open: 'never' }],
  ],
  workers: 1,
  retries: 0,
  timeout: quick ? 20_000 : 60_000,
  expect: { timeout: quick ? 5_000 : 30_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: KAHUNA_URL,
    ignoreHTTPSErrors: true,
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: process.env.KUPUA_E2E_VIDEO === 'true' ? 'on' : 'off',
    ...(quick ? { actionTimeout: 8_000 } : {}),
  },
  projects: [
    { name: 'auth', testDir: './setup', testMatch: '**/auth.setup.ts' },
    // Proves the signed-in session is served Kupua, not Kahuna.
    {
      name: 'gate', testDir: './setup', testMatch: '**/gate.setup.ts', dependencies: ['auth'],
      use: { storageState: AUTH_STATE_PATH },
    },
    { name: 'features', dependencies: ['gate'], use: { storageState: AUTH_STATE_PATH } },
  ],
} satisfies PlaywrightTestConfig;
