import type { Locator, Page } from '@playwright/test';
import { Then, When, expect } from '../setup.ts';
import { searchRegion } from './helpers.ts';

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
