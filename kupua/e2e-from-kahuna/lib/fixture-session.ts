import type { Browser, Page } from '@playwright/test';
import { AUTH_STATE_PATH, TEST_ACCOUNTS } from '../../../e2e-tests/setup/constants.ts';
import { signedInAccount, switchAccount } from '../../../e2e-tests/steps/utils/auth.ts';

export async function ensureFixtureSession(browser: Browser, page: Page): Promise<void> {
  const account = await signedInAccount(page);
  if (account === TEST_ACCOUNTS.fullAccess) return;
  if (account !== undefined) throw new Error('Expected a full-access Grid fixture session before the scenario');

  // Keep the scenario page untouched by the login navigation, and reuse the refreshed state across workers.
  const login = await browser.newContext({ storageState: AUTH_STATE_PATH, ignoreHTTPSErrors: true });
  try {
    const loginPage = await login.newPage();
    await switchAccount(loginPage, TEST_ACCOUNTS.fullAccess);
    if (await signedInAccount(loginPage) !== TEST_ACCOUNTS.fullAccess) {
      throw new Error('Grid fixture sign-in did not restore a full-access session');
    }
    const { cookies } = await login.storageState({ path: AUTH_STATE_PATH });
    await page.context().clearCookies();
    await page.context().addCookies(cookies);
  } finally {
    await login.close();
  }
}
