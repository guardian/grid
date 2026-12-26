import { createRequire } from 'node:module';
import { AUTH_STATE_PATH, DOMAIN, TEST_ACCOUNTS } from '../../../e2e-tests/setup/constants.ts';
import { findSeededImageId } from '../../../e2e-tests/setup/image-fixtures.ts';
import { KAHUNA_APP_URL, MEDIA_API_APP_URL } from '../../../e2e-tests/steps/setup.ts';
import { signedInAccount, switchAccount } from '../../../e2e-tests/steps/utils/auth.ts';
import { ensureFixtureSession } from '../lib/fixture-session.ts';

const fromGrid = createRequire(new URL('../../../e2e-tests/package.json', import.meta.url));
const { test, expect } = fromGrid('@playwright/test') as typeof import('@playwright/test');

test('hosted Kupua renews fixture sign-in and preserves opt-in across accounts and reload', async ({ browser, page }) => {
  // Simulate the browser discarding expired session cookies without changing fixture expiry.
  await page.context().clearCookies();
  await page.context().storageState({ path: AUTH_STATE_PATH });
  await ensureFixtureSession(browser, page);
  expect(page.url()).toBe('about:blank');

  const id = findSeededImageId('with a title', source => Boolean(source.metadata?.title));
  const imageUrl = `${KAHUNA_APP_URL}/images/${id}`;
  const loaded = page.waitForResponse(response => response.url() === `${MEDIA_API_APP_URL}/images/${id}` && response.ok());
  await Promise.all([page.goto(imageUrl), loaded]);
  const detail = page.getByTestId('detail-image-container');
  await expect(detail).toBeVisible();
  await expect.poll(async () => (await signedInAccount(page)) === TEST_ACCOUNTS.fullAccess).toBe(true);

  async function canDelete() {
    const response = await page.request.get(`https://media-auth.${DOMAIN}/session`);
    expect(response.ok(), 'auth session endpoint responded successfully').toBe(true);
    return (await response.json()).data.user.permissions.canDelete;
  }

  expect(await canDelete()).toBe(true);
  await switchAccount(page, TEST_ACCOUNTS.restricted);
  await expect(detail).toBeVisible();
  expect((await signedInAccount(page)) === TEST_ACCOUNTS.restricted).toBe(true);
  expect(await canDelete()).toBe(false);
  await page.reload();
  await expect(detail).toBeVisible();
});
