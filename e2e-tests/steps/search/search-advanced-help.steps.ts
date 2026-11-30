import type { DataTable } from 'playwright-bdd';
import type { Locator, Page } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import { searchRegion } from './search-box.ts';

/** The ⓘ toggle next to the search box (kahuna/public/js/search/query.html). */
const advancedSearchHelpButton = (page: Page): Locator =>
  searchRegion(page).getByRole('button', { name: 'Click to display advanced search information' });

/** The help panel rendered by gr-syntax (kahuna/public/js/search/syntax/syntax.html). */
const advancedSearchHelp = (page: Page): Locator => page.locator('.advanced-search-help');

Given('the advanced search help is open', async ({ page }) => {
  await advancedSearchHelpButton(page).click();
  await expect(advancedSearchHelp(page)).toBeVisible();
  // Move off the toggle: while it's hovered its tooltip covers the panel's close button.
  await page.mouse.move(0, 0);
});

When('I click the advanced search help button', async ({ page }) => {
  await advancedSearchHelpButton(page).click();
});

When('I close the advanced search help with its close button', async ({ page }) => {
  await advancedSearchHelp(page).locator('.advanced-search-help__cancel').click();
});

Then('the advanced search help should be shown', async ({ page }) => {
  await expect(advancedSearchHelp(page)).toBeVisible();
});

Then('the advanced search help should not be shown', async ({ page }) => {
  // Wait for the toggle first so "not shown" isn't just "not rendered yet".
  await expect(advancedSearchHelpButton(page)).toBeVisible();
  await expect(advancedSearchHelp(page)).toHaveCount(0);
});

Then('the advanced search help should have these sections:', async ({ page }, table: DataTable) => {
  const headings = table.raw().map(([heading]) => heading);
  await expect(advancedSearchHelp(page).getByRole('heading', { level: 3 })).toHaveText(headings);
});

Then(
  'the advanced search help should show an example {string} chip with {string}',
  async ({ page }, field: string, value: string) => {
    const example = advancedSearchHelp(page)
      .locator('gr-chip-example')
      .filter({ has: page.locator('.gr-filter-chip__key', { hasText: `${field}:` }) })
      .filter({ hasText: value });
    await expect(example).toBeVisible();
  },
);
