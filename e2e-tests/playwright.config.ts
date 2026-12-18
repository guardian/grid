import { defineConfig, devices } from '@playwright/test';
import { cucumberReporter, defineBddConfig } from 'playwright-bdd';
import { AUTH_STATE_PATH, KAHUNA_PORT } from './setup/constants.ts';

/* Steps compute expected dates in Node's time zone, so match the browser's (timezoneId below).
   Set before workers start, which inherit it. */
const timezoneId = 'UTC';
process.env.TZ = timezoneId;

/* Generate Playwright test files from the Gherkin feature files and step definitions.
   Run via `bddgen` (see package.json scripts) before `playwright test`. */
const testDir = defineBddConfig({
  features: './features/**/*.feature',
  steps: './steps/**/*.ts',
  outputDir: './target/.features-gen',
  /* @todo marks scenarios that are specified but not yet implemented. Excluding them keeps
     bddgen's "undefined step" failures meaningful for the scenarios we do implement.
     @timing-sensitive scenarios rely on keystrokes beating Kahuna's 500ms search debounce;
     coverage instrumentation slows the page enough to break them, so skip them when
     collecting coverage. They still run uninstrumented in the main Playwright job. */
  tags: process.env.GRID_ENABLE_COVERAGE === 'true'
    ? 'not @todo and not @timing-sensitive'
    : 'not @todo',
});

/* CI splits the suite with `--shard=n/N`. Each shard writes a blob report, which the
   merge-reports job combines into the HTML and Cucumber reports using this config. */
const isShardRun = process.argv.some((arg) => arg.startsWith('--shard'));

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir,
  outputDir: './target/test-results',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [
    ...(process.env.CI ? [['github'] as ['github']] : []),
    ['list', { printFailuresInline: true }],
    ...(isShardRun
      ? [['blob', { outputDir: 'target/blob-report' }] as ['blob', { outputDir: string }]]
      : [
          ['html', { outputFolder: 'target/playwright-report', open: 'never' }] as ['html', { outputFolder: string; open: 'never' }],
          cucumberReporter('html', {
            outputFile: 'target/cucumber-report/index.html',
            externalAttachments: true,
          }),
        ]),
  ],
  /* Boot the Grid stack with Testcontainers before tests, and tear it down after. */
  globalSetup: './setup/global-setup.ts',
  globalTeardown: './setup/global-teardown.ts',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL (Kahuna) to use in actions like `await page.goto('/')`. Set by global-setup. */
    baseURL: process.env.GRID_BASE_URL ?? `http://localhost:${KAHUNA_PORT}`,
    launchOptions: { slowMo: Number(process.env.SLOWMO ?? 0) },

    /* The Grid service domains are served over https by the developer's dev-nginx, which
       terminates TLS with a locally-generated (self-signed) certificate. Ignore cert
       validation so browser tests can load the https://*.media.<domain> origins. */
    ignoreHTTPSErrors: true,

    /* Kahuna formats dates in the browser's time zone, so pin it for date assertions to
       mean the same on every machine. */
    timezoneId,

    video: {
      mode: process.env.GRID_RECORD_VIDEO === 'true' ? 'on' : 'on-first-retry',
      size: { width: 1280, height: 720 },
      show: {
        actions: {
          duration: 1500,
          position: 'top-right',
          fontSize: 20,
        }
      }
    },

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'auth',
      testDir: './setup',
      testMatch: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'features',
      dependencies: ['auth'],
      grepInvert: /@fail/,
      use: { ...devices['Desktop Chrome'], storageState: AUTH_STATE_PATH },
    },
    /* @fail scenarios document known bugs and are expected to fail, so fail them fast rather
       than waiting out the full expect timeout. A shorter test timeout wouldn't do: a test that
       times out is reported as "timedOut", not the "failed" that test.fail() expects. */
    {
      name: 'expected-failures',
      dependencies: ['auth'],
      grep: /@fail/,
      expect: { timeout: 5_000 },
      use: { ...devices['Desktop Chrome'], storageState: AUTH_STATE_PATH, actionTimeout: 5_000 },
    },
  ],
  timeout: 60 * 1000,
  expect: {
    timeout: 30_000,
  },
});
