import type { Locator, Page } from '@playwright/test';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { switchAccount } from '../utils/auth.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import { openSearchLink, openSearchPage, searchBoxReady, searchCheckbox, searchRegion } from './helpers.ts';

const param = (page: Page, name: string): string | null => new URL(page.url()).searchParams.get(name);

/** Wait for Kahuna to move to a new page address, after an action that changes the filters. */
async function afterAddressChange(page: Page, action: () => Promise<void>): Promise<void> {
  const before = page.url();
  await action();
  await page.waitForURL((url) => url.href !== before);
}

/**
 * The "Show payable images" toggle in the permissions filter (gr-permissions-filter.tsx). It has a
 * full and a short copy for different screen widths, and only one of them is displayed.
 */
const payableToggle = (page: Page, name: string): Locator =>
  page.getByRole('banner', { name: 'Second top bar' }).getByLabel(name).filter({ visible: true });

// The toggle's label ends "Selected" or " Not Selected".
const TOGGLE_ON = (name: string) => new RegExp(`^${name} Selected$`);
const TOGGLE_OFF = (name: string) => new RegExp(`^${name}\\s+Not Selected$`);

const logo = (page: Page): Locator => page.getByRole('link', { name: 'Go to Home' });

/** Click the logo and wait for Kahuna to finish resetting the filters (search/index.js onLogoClick). */
async function clickLogo(page: Page): Promise<void> {
  const reset = page.evaluate(
    () => new Promise<void>((resolve) => window.addEventListener('logoClick', () => resolve(), { once: true })),
  );
  await logo(page).click();
  await reset;
}

Given('I am signed in with show paid permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.fullAccess);
  await searchBoxReady(page);
});

Given('I am signed in without show paid permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.restricted);
  await searchBoxReady(page);
});

Given('I am signed in without upload permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.noUpload);
  await searchBoxReady(page);
});

Given('I am signed in with upload permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.fullAccess);
  await searchBoxReady(page);
});

Given('AI search is enabled', async ({ page }) => {
  await setTestClientConfig(page, { aiSearchEnabled: true });
  await searchBoxReady(page);
});

Given('the GNM-owned filter is turned off', async ({ page }) => {
  // The stack turns it on (dev/script/generate-config/service-config.js).
  await setTestClientConfig(page, { maybeOrgOwnedValue: null });
  await searchBoxReady(page);
});

Given('the GNM-owned filter is turned on', async ({ page }) => {
  await setTestClientConfig(page, { maybeOrgOwnedValue: 'GNM-owned' });
  await searchBoxReady(page);
});

// GNM is the stack's default staffPhotographerOrganisation; Kahuna shows the org-owned checkbox
// only when shouldDisplayOrgOwnedCountAndFilterCheckbox is set (KahunaController.scala).
Given('all the search filter checkboxes are shown', async ({ page }) => {
  await setTestClientConfig(page, { aiSearchEnabled: true, maybeOrgOwnedValue: 'GNM-owned' });
  await searchBoxReady(page);
});

Given('I open a search link that includes payable images', async ({ page }) => {
  await openSearchLink(page, { nonFree: 'true' });
});

// openSearchLink waits for a non-AI search, which an AI search link never runs.
When('I open a search link that asks for AI search', async ({ page }) => {
  await page.goto(`${KAHUNA_APP_URL}/search?useAISearch=true`);
  await searchBoxReady(page);
});

When('I open a search link that has me as the uploader', async ({ page }) => {
  await openSearchLink(page, { uploadedBy: TEST_ACCOUNTS.fullAccess });
});

When('I open a search link that excludes payable images', async ({ page }) => {
  await openSearchLink(page, { nonFree: 'false' });
});

When('I open the image search page again', async ({ page }) => {
  await openSearchPage(page);
});

When('I open the image search page in a new browser tab', async ({ page, testContext }) => {
  const newTab = await page.context().newPage();
  testContext.search.newTab = newTab;
  await openSearchPage(newTab);
});

When('I tick the {string} checkbox', async ({ page }, name: string) => {
  await (await searchCheckbox(page, name)).check();
});

When('I untick the {string} checkbox', async ({ page }, name: string) => {
  await (await searchCheckbox(page, name)).uncheck();
});

Given('I have ticked the {string} checkbox', async ({ page }, name: string) => {
  const checkbox = await searchCheckbox(page, name);
  await afterAddressChange(page, () => checkbox.check());
});

Given('I have unticked the {string} checkbox', async ({ page }, name: string) => {
  const checkbox = await searchCheckbox(page, name);
  await afterAddressChange(page, () => checkbox.uncheck());
});

Given('I have turned off the {string} toggle', async ({ page }, name: string) => {
  const toggle = payableToggle(page, name);
  await expect(toggle).toHaveAttribute('aria-label', TOGGLE_ON(name));
  await afterAddressChange(page, () => toggle.click());
  await expect(toggle).toHaveAttribute('aria-label', TOGGLE_OFF(name));
});

When('I click the logo', async ({ page }) => {
  await clickLogo(page);
});

Given('I have clicked the logo', async ({ page }) => {
  await clickLogo(page);
});

Then('the {string} checkbox should be ticked', async ({ page }, name: string) => {
  await expect(await searchCheckbox(page, name)).toBeChecked();
});

Then('the {string} checkbox should not be ticked', async ({ page }, name: string) => {
  await expect(await searchCheckbox(page, name)).not.toBeChecked();
});

// Kahuna removes a checkbox it doesn't show (ng-if, or the whole classic filters list in the
// permissions filter layout); includeHidden also counts one in the closed filters dropdown.
Then('the {string} checkbox should not be shown', async ({ page }, name: string) => {
  // Wait for the search box first so "not shown" isn't just "not rendered yet".
  await expect(searchRegion(page).locator('gr-structured-query')).toBeVisible();
  await expect(
    searchRegion(page).getByRole('checkbox', { name, exact: true, includeHidden: true }),
  ).toHaveCount(0);
});

Then('the {string} checkbox should be ticked in the new tab', async ({ testContext }, name: string) => {
  await expect(await searchCheckbox(testContext.search.newTab!, name)).toBeChecked();
});

Then('the {string} toggle should be on', async ({ page }, name: string) => {
  await expect(payableToggle(page, name)).toHaveAttribute('aria-label', TOGGLE_ON(name));
});

Then('the {string} toggle should be off', async ({ page }, name: string) => {
  await expect(payableToggle(page, name)).toHaveAttribute('aria-label', TOGGLE_OFF(name));
});

Then('the page address should include payable images', async ({ page }) => {
  await expect.poll(() => param(page, 'nonFree')).toBe('true');
});

// Kahuna leaves out nonFree or sets it to "false" for free images only; media-api treats both alike.
Then('the page address should not include payable images', async ({ page }) => {
  await expect.poll(() => param(page, 'nonFree') ?? 'false').toBe('false');
});

Then('the page address should have me as the uploader', async ({ page }) => {
  await expect.poll(() => param(page, 'uploadedBy')).toBe(TEST_ACCOUNTS.fullAccess);
});

Then('the page address should not have an uploader', async ({ page }) => {
  await expect.poll(() => param(page, 'uploadedBy')).toBeNull();
});

Then('the page address should ask for AI search', async ({ page }) => {
  await expect.poll(() => param(page, 'useAISearch')).toBe('true');
});

Then('the page address should not ask for AI search', async ({ page }) => {
  await expect.poll(() => param(page, 'useAISearch')).not.toBe('true');
});
