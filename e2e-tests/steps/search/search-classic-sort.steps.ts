import type { Locator, Page } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import { addressParam, openSearchLink, resultMarker, searchRegion, searchResults } from './helpers.ts';

/** The classic layout's sort control (gr-sort-control/base-sort-control.tsx), labelled "Sort by:". */
const sortControl = (page: Page): Locator => searchRegion(page).getByLabel('Sort by:', { exact: true });

/** The control that opens the sort options. Wide screens show the chosen order; narrower ones just "Sort order". */
const sortToggle = (page: Page): Locator =>
  sortControl(page)
    .locator('.sort-dropdown-toggle-advanced, .sort-dropdown-toggle-basic')
    .filter({ visible: true });

const sortOption = (page: Page, label: string): Locator =>
  sortControl(page).getByRole('row', { name: label, exact: true });

/** The chosen sort option is marked with a tick, the only polyline in the options. */
const chosenSortOption = (page: Page): Locator =>
  sortControl(page).getByRole('row').filter({ has: page.locator('polyline') });

async function openSortOptions(page: Page): Promise<void> {
  if (!(await sortOption(page, 'Upload date (new to old)').isVisible())) {
    await sortToggle(page).click();
  }
  await expect(sortOption(page, 'Upload date (new to old)')).toBeVisible();
}

async function chooseSortOrder(page: Page, label: string): Promise<void> {
  await openSortOptions(page);
  await sortOption(page, label).click();
}

Given('I open a search link sorted by {string}', async ({ page }, orderBy: string) => {
  await openSearchLink(page, { orderBy });
});

When('I open the sort options', async ({ page }) => {
  await openSortOptions(page);
});

When('I choose the {string} sort order', async ({ page }, label: string) => {
  await chooseSortOrder(page, label);
});

Given('I have chosen the {string} sort order', async ({ page }, label: string) => {
  const before = addressParam(page, 'orderBy');
  await chooseSortOrder(page, label);
  await expect.poll(() => addressParam(page, 'orderBy')).not.toBe(before);
});

Then('the sort control should be shown', async ({ page }) => {
  await expect(sortControl(page)).toBeVisible();
});

Then('the sort control should not be shown', async ({ page }) => {
  // Wait for the search box first so "not shown" isn't just "not rendered yet".
  await expect(searchRegion(page).locator('gr-structured-query')).toBeVisible();
  await expect(sortControl(page)).toHaveCount(0);
});

Then('the sort order should be {string}', async ({ page }, label: string) => {
  // Retry opening the options: the choice can change while they're open (e.g. a collection search).
  await expect(async () => {
    await openSortOptions(page);
    await expect(chosenSortOption(page)).toHaveAccessibleName(label, { timeout: 1_000 });
  }).toPass();
  await page.keyboard.press('Escape');
});

Then('the sort options should include {string}', async ({ page }, label: string) => {
  await expect(sortOption(page, label)).toBeVisible();
});

Then('the sort options should not include {string}', async ({ page }, label: string) => {
  await expect(sortOption(page, 'Upload date (new to old)')).toBeVisible();
  await expect(sortOption(page, label)).toHaveCount(0);
});

Then('the page address should sort by {string}', async ({ page }, orderBy: string) => {
  await expect.poll(() => addressParam(page, 'orderBy')).toBe(orderBy);
});

Then('the page address should not have a sort order', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'orderBy')).toBeNull();
});

When('I search the {string} collection from the collections panel', async ({ page }, collection: string) => {
  const panelButton = page.getByRole('button', { name: /^(Show|Hide) collections panel$/ });
  await expect(panelButton).toBeVisible();
  if ((await panelButton.getAttribute('aria-label')) === 'Show collections panel') {
    await panelButton.click();
  }
  await page.getByRole('region', { name: 'Collections' }).getByRole('link', { name: collection, exact: true }).click();
});

Then('the image dated {relativeTime} should be shown first', async ({ page, testContext }, time: string) => {
  const id = testContext.search.seededImages![time];
  await expect(searchResults(page).first().locator(resultMarker(id))).toBeAttached();
});
