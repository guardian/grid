/** Applies to every scenario in this run. */
import { After, Before } from '../../../e2e-tests/steps/setup.ts';
import { ensureFixtureSession } from '../lib/fixture-session.ts';
import { verifyKupuaTestClientConfig } from '../lib/test-client-config.ts';

Before(async ({ browser, page }) => {
  await ensureFixtureSession(browser, page);
});

After(async ({ page }) => {
  await verifyKupuaTestClientConfig(page);
});
