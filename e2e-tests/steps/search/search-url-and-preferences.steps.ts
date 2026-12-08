import type { Locator, Page } from '@playwright/test';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { expectNoUploadPermission } from '../utils/api/media-api.ts';
import { switchAccount } from '../utils/auth.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import {
  addressParam,
  openSearchFilters,
  openSearchLink,
  openSearchPage,
  searchBoxReady,
  searchCheckbox,
  searchRegion,
} from './helpers.ts';

/** Another test account, standing in for someone else whose uploads a search link can name. */
const OTHER_UPLOADER = TEST_ACCOUNTS.restricted;

/** Wait for Kahuna to move to a new page address, after an action that changes the filters. */
async function afterAddressChange(page: Page, action: () => Promise<void>): Promise<void> {
  const before = page.url();
  await action();
  await page.waitForURL((url) => url.href !== before);
}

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
  await expectNoUploadPermission(page);
  // Wait for a search: by then media-api's root has loaded, so Kahuna knows whether I can upload.
  await openSearchLink(page, {});
});

Given('I am signed in with upload permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.fullAccess);
  await searchBoxReady(page);
});

Given('AI search is enabled', async ({ page }) => {
  await setTestClientConfig(page, { aiSearchEnabled: true });
  await searchBoxReady(page);
});

Given('AI search is disabled', async ({ page }) => {
  await setTestClientConfig(page, { aiSearchEnabled: false });
  await searchBoxReady(page);
});

Given('the classic layout is enabled', async ({ page }) => {
  await setTestClientConfig(page, { usePermissionsFilter: false });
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

Given('the cost checkbox is labelled {string} in the configuration', async ({ page }, label: string) => {
  await setTestClientConfig(page, { costFilterLabel: label });
  await searchBoxReady(page);
});

Given('I open a search link that has another person as the uploader', async ({ page }) => {
  await openSearchLink(page, { uploadedBy: OTHER_UPLOADER });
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

When('I click the logo', async ({ page }) => {
  await clickLogo(page);
});

Then('the {string} checkbox should be ticked', async ({ page }, name: string) => {
  await expect(await searchCheckbox(page, name)).toBeChecked();
});

Then('the {string} checkbox should not be ticked', async ({ page }, name: string) => {
  await expect(await searchCheckbox(page, name)).not.toBeChecked();
});

Then('the {string} checkbox should be shown', async ({ page }, name: string) => {
  await expect(await searchCheckbox(page, name)).toBeVisible();
});

Then('the {string} checkbox should not be shown', async ({ page }, name: string) => {
  // Wait for the search box first so "not shown" isn't just "not rendered yet".
  await searchBoxReady(page);
  // Open the filters dropdown, so a checkbox inside it would be shown. The permissions filter
  // layout has its dropdown in the second top bar instead (kahuna/public/js/search/view.html).
  const secondTopBar = page.getByRole('banner', { name: 'Second top bar' });
  await openSearchFilters(page, (await secondTopBar.count()) > 0 ? secondTopBar : searchRegion(page));
  await expect(page.getByRole('checkbox', { name, exact: true })).toHaveCount(0);
});

Then('the {string} checkbox should be ticked in the new tab', async ({ testContext }, name: string) => {
  await expect(await searchCheckbox(testContext.search.newTab!, name)).toBeChecked();
});

Then('the {string} checkbox should not be ticked in the new tab', async ({ testContext }, name: string) => {
  await expect(await searchCheckbox(testContext.search.newTab!, name)).not.toBeChecked();
});

Then('the page address should include payable images', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'nonFree')).toBe('true');
});

// Kahuna leaves out nonFree or sets it to "false" for free images only; media-api treats both alike.
Then('the page address should not include payable images', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'nonFree') ?? 'false').toBe('false');
});

Then('the page address should have me as the uploader', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'uploadedBy')).toBe(TEST_ACCOUNTS.fullAccess);
});

Then('the page address should not have an uploader', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'uploadedBy')).toBeNull();
});

Then('the page address should ask for AI search', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'useAISearch')).toBe('true');
});

Then('the page address should not ask for AI search', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'useAISearch')).not.toBe('true');
});
