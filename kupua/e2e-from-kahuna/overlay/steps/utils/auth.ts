/** Every session opts into Kupua; without it the suite would be testing Kahuna. */
import type { Page } from '@playwright/test';
import * as upstream from '../../../../../e2e-tests/steps/utils/auth.ts';
import type { TestAccount } from '../../../../../e2e-tests/setup/constants.ts';
import { KAHUNA_APP_URL } from '../../../../../e2e-tests/steps/setup.ts';

export * from '../../../../../e2e-tests/steps/utils/auth.ts';

async function optIntoKupua(page: Page): Promise<void> {
  const response = await page.goto(new URL('/kupua/on', KAHUNA_APP_URL).href);
  if (!response?.ok()) throw new Error('Could not opt the Grid test session into Kupua');
}

export async function signIn(page: Page, account: TestAccount): Promise<void> {
  await upstream.signIn(page, account);
  await optIntoKupua(page);
}

export async function switchAccount(page: Page, account: TestAccount): Promise<void> {
  const previousUrl = page.url();
  await upstream.switchAccount(page, account);
  // When no saved session is usable, upstream signs in without the opt-in.
  const cookies = await page.context().cookies(KAHUNA_APP_URL);
  if (cookies.some(cookie => cookie.name === 'feature-switch-use-kupua')) return;
  await optIntoKupua(page);
  if (new URL(previousUrl).origin === KAHUNA_APP_URL) await page.goto(previousUrl);
}
