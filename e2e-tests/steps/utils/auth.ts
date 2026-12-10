import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import type { Cookie, Page } from '@playwright/test';
import { KAHUNA_APP_URL } from '../setup.ts';
import { OIDC_ISSUER, authStatePath } from '../../setup/constants.ts';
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

/**
 * The account a Panda session in `cookies` is for, or undefined if there is none that stays
 * unexpired for at least another minute, long enough for a scenario's steps to use it.
 */
function pandaAccount(cookies: Cookie[]): string | undefined {
  const cookie = cookies.find((c) => c.name === PANDA_COOKIE);
  if (!cookie) return undefined;
  const [data] = decodeURIComponent(cookie.value).split('.');
  const user = new URLSearchParams(Buffer.from(data, 'base64').toString());
  return Number(user.get('expires')) > Date.now() + 60_000 ? user.get('email') ?? undefined : undefined;
}

/** The cookies setup/auth.setup.ts saved for `account`, if its session is still unexpired. */
async function savedSession(account: TestAccount): Promise<Cookie[] | undefined> {
  try {
    const { cookies } = JSON.parse(await readFile(authStatePath(account), 'utf8')) as { cookies: Cookie[] };
    return pandaAccount(cookies) === account ? cookies : undefined;
  } catch {
    return undefined;
  }
}

/** The account the page's Panda session is for, or undefined if it has no unexpired one. */
export async function signedInAccount(page: Page): Promise<string | undefined> {
  return pandaAccount(await page.context().cookies(KAHUNA_APP_URL));
}

/**
 * Does nothing if `account` is already signed in, as it is for most scenarios: they start
 * from the full-access session saved by setup/auth.setup.ts.
 *
 * Otherwise swaps in the cookies that setup saved for `account`, reloading any Kahuna page so
 * it runs as the new account. If that session has expired, as it can in a long `test:ui`
 * session, clears cookies and signs in afresh, then returns to the Kahuna page the scenario
 * was on.
 */
export async function switchAccount(page: Page, account: TestAccount): Promise<void> {
  const context = page.context();
  if ((await signedInAccount(page)) === account) return;

  const previousUrl = page.url();
  const onKahuna = new URL(previousUrl).origin === KAHUNA_APP_URL;
  await context.clearCookies();

  const cookies = await savedSession(account);
  if (cookies) {
    await context.addCookies(cookies);
    if (onKahuna) await page.reload();
    return;
  }

  await signIn(page, account);
  if (onKahuna && page.url() !== previousUrl) {
    await page.goto(previousUrl);
  }
}
