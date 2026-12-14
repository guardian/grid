/**
 * Signs each test account in once per run and saves its session. Every browser scenario
 * starts from the full-access account's (see the `auth` project in playwright.config.ts), and
 * switchAccount swaps in another account's saved cookies rather than signing in again.
 */
import { test as setup } from '@playwright/test';
import { TEST_ACCOUNTS, authStatePath } from './constants.ts';
import { signIn } from '../steps/utils/auth.ts';

for (const account of Object.values(TEST_ACCOUNTS)) {
  setup(`sign in as ${account}`, async ({ page }) => {
    await signIn(page, account);
    await page.context().storageState({ path: authStatePath(account) });
  });
}
