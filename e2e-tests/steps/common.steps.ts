import { Before, Given, KAHUNA_APP_URL, Then, When, expect } from './setup.ts';
import { TEST_ACCOUNTS } from '../setup/constants.ts';
import type { TestAccount } from '../setup/constants.ts';
import type { Page } from '@playwright/test';
import { signedInAccount, switchAccount } from './utils/auth.ts';

// Before any page loads, so steps can pause the clock and run on Kahuna's timers (see pauseClock)
// instead of waiting for them. Time passes as normal until a step pauses it.
Before({ tags: '@fake-clock' }, async ({ page }) => {
  await page.clock.install();
});

// Before any page loads, as Kahuna reads the date when its components start. Midday on the
// 15th of this month keeps "tomorrow" in the same month and day whatever the run's date or timezone.
Before({ tags: '@mid-month' }, async ({ page }) => {
  const now = new Date();
  await page.clock.setFixedTime(new Date(now.getFullYear(), now.getMonth(), 15, 12));
});

// Global setup waits for the stack to be healthy, so check once per worker, not per scenario.
let stackHealthy = false;

Given('the application stack is running', async ({ request }) => {
  if (stackHealthy) return;
  const response = await request.get('/management/healthcheck');
  expect(response.ok()).toBeTruthy();
  stackHealthy = true;
});

// The `auth` setup project signs in through Panda and OIDC once per run (setup/auth.setup.ts),
// so here we only confirm the saved session is for the full-access account and unexpired.
// Steps open the page they need, so this opens none.
Given('I am signed in through pan-domain auth', async ({ page }) => {
  expect(await signedInAccount(page), 'the Panda session saved by setup/auth.setup.ts').toBe(
    TEST_ACCOUNTS.fullAccess,
  );
});

Given('I am signed in without edit metadata permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.restricted);
});

Given('I am signed in with edit metadata permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.fullAccess);
});

When('I reload the page', async ({ page }) => {
  await page.reload();
});

Then('I see a(n) {string} button', async ({ page }, name: string) => {
  await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
});

Then('I do not see a(n) {string} button', async ({ page }, name: string) => {
  await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
});

Then('I am alerted/asked {string}', async ({ dialogs }, message: string) => {
  await dialogs.expect(message);
});

/** Open the upload page with the session saved by setup/auth.setup.ts. */
export async function openUploadPage(page: Page): Promise<void> {
  await page.goto(`${KAHUNA_APP_URL}/upload`);
  // A missing or expired saved session would have redirected us to the OIDC provider.
  await expect(page).toHaveURL(`${KAHUNA_APP_URL}/upload`);
}

/** Switch to `account` and open the upload page. */
export async function openUploadPageAs(page: Page, account: TestAccount): Promise<void> {
  await switchAccount(page, account);
  await openUploadPage(page);
}

Given('I have opened the image upload page', async ({ page }) => {
  await openUploadPage(page);
});
