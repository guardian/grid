import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { KAHUNA_APP_URL } from '../setup.ts';
import { OIDC_ISSUER } from '../../setup/constants.ts';
import type { TestAccount } from '../../setup/constants.ts';

export async function authenticate(page: Page, loginAccount: TestAccount): Promise<void> {
  const providerOrigin = OIDC_ISSUER;

  await expect(page).toHaveURL((url) => url.origin === providerOrigin);
  await page.locator('input[name="login"]').fill(loginAccount);
  await page.locator('input[name="password"]').fill('e2e-password');
  await page.locator('form').getByRole('button').click();

  if (new URL(page.url()).origin === providerOrigin) {
    await page.locator('input[name="prompt"][value="consent"]').locator('..').getByRole('button').click();
  }

  await expect(page).toHaveURL((url) => url.origin === KAHUNA_APP_URL);
}

/** Sign in as `account`, landing on the search page. */
export async function signIn(page: Page, account: TestAccount): Promise<void> {
  // Accept the default of blurring graphic images up front. Kahuna otherwise shows a
  // first-run explainer overlay that covers the top bar (see services/graphic-image-blur.js).
  await page.context().addCookies([
    {
      name: 'SHOULD_BLUR_GRAPHIC_IMAGES',
      value: 'true',
      domain: `.${new URL(KAHUNA_APP_URL).hostname}`,
      path: '/',
    },
  ]);

  await page.goto(KAHUNA_APP_URL);
  await authenticate(page, account);
}

/** Panda's session cookie: `<base64 data>.<signature>`, the data a query string of the user's details. */
const PANDA_COOKIE = 'gutoolsAuth-assym';

/** The account the page's Panda session is for, or undefined if it has none that is unexpired. */
async function signedInAccount(page: Page): Promise<string | undefined> {
  const cookie = (await page.context().cookies(KAHUNA_APP_URL)).find((c) => c.name === PANDA_COOKIE);
  if (!cookie) return undefined;
  const [data] = decodeURIComponent(cookie.value).split('.');
  const user = new URLSearchParams(Buffer.from(data, 'base64').toString());
  return Number(user.get('expires')) > Date.now() ? user.get('email') ?? undefined : undefined;
}

/**
 * Does nothing if `account` is already signed in, as it is for most scenarios: they start
 * from the full-access session saved by setup/auth.setup.ts.
 *
 * Otherwise clearing cookies drops both the Panda and OIDC sessions, so we sign in afresh.
 * Signing in lands on the search page, so we return to the Kahuna page the scenario was on.
 */
export async function switchAccount(page: Page, account: TestAccount): Promise<void> {
  if ((await signedInAccount(page)) === account) return;

  const previousUrl = page.url();

  await page.context().clearCookies();
  await signIn(page, account);

  if (new URL(previousUrl).origin === KAHUNA_APP_URL && page.url() !== previousUrl) {
    await page.goto(previousUrl);
  }
}
