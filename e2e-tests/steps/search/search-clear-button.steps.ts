import type { Locator, Page } from '@playwright/test';
import { Given, Then, When, KAHUNA_APP_URL, expect } from '../setup.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import { isSearchRun, searchBoxReady, searchRegion } from './search-box.ts';

const ORG_OWNED_VALUE = 'GNM-owned';

/** The clear button next to the search box (kahuna/public/js/search/query.html). */
const clearSearchButton = (page: Page): Locator =>
  searchRegion(page).getByRole('button', { name: 'Clear search' });

Then('the clear search button should not be shown', async ({ page }) => {
  await expect(clearSearchButton(page)).toBeHidden();
});

Then('the clear search button should be shown', async ({ page }) => {
  await expect(clearSearchButton(page)).toBeVisible();
});

When('I clear the search with the clear search button', async ({ page }) => {
  await clearSearchButton(page).click();
});

Given('the organisation-owned filter is configured', async ({ page }) => {
  // The org-owned checkbox only exists in the classic layout.
  await setTestClientConfig(page, { maybeOrgOwnedValue: ORG_OWNED_VALUE, usePermissionsFilter: false });
  await searchBoxReady(page);
});

Given('I open a search link with the organisation-owned filter chip', async ({ page }) => {
  const searched = page.waitForRequest(isSearchRun);
  await page.goto(`${KAHUNA_APP_URL}/search?query=${encodeURIComponent(`is:${ORG_OWNED_VALUE}`)}`);
  await searched;
  await searchBoxReady(page);
  // The checkbox is inside the filters dropdown, which is hidden until opened.
  await searchRegion(page).getByRole('button', { name: 'Search filters' }).click();
  await expect(searchRegion(page).getByRole('checkbox', { name: ORG_OWNED_VALUE })).toBeChecked();
});

Then('the organisation-owned checkbox should not be ticked', async ({ page }) => {
  await expect(searchRegion(page).getByRole('checkbox', { name: ORG_OWNED_VALUE })).not.toBeChecked();
});
