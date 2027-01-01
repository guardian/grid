/** Search bar and results summary steps. */
import { randomBytes } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../e2e-tests/steps/setup.ts';
import { openSearchLink, openSearchPage } from '../../../e2e-tests/steps/search/helpers.ts';
import { Given, Then, When } from '../lib/bdd.ts';

async function clearSearchButton(page: Page) {
  const toolbar = page.getByRole('toolbar', { name: 'Search and filter controls', exact: true });
  // Without the toolbar an absent button would prove nothing.
  await expect(toolbar).toBeVisible();
  return toolbar.getByRole('button', { name: 'Clear search' });
}

Then('the clear search button should not be shown', async ({ page }) => {
  await expect(await clearSearchButton(page)).toBeHidden();
});

Then('the clear search button should be shown', async ({ page }) => {
  await expect(await clearSearchButton(page)).toBeVisible();
});

When('I clear the search with the clear search button', async ({ page }) => {
  await (await clearSearchButton(page)).click();
});

const resultsSummary = (page: Page) => page.getByTestId('result-summary').getByRole('status')
  .filter({ hasText: /\bmatches$/ });

/** The same term Kahuna's steps seed the `label` images with. */
function searchTermFor(testContext: TestContext, label: string): string {
  const terms = (testContext.search.searchTerms ??= {});
  return (terms[label] ??= `e2e${randomBytes(6).toString('hex')}`);
}

async function searchForImages(page: Page, testContext: TestContext, label: string): Promise<void> {
  await openSearchLink(page, { query: searchTermFor(testContext, label), nonFree: 'true' });
  await expect(resultsSummary(page)).toBeVisible();
}

Given('I have searched for the {string} images', async ({ page, testContext }, label: string) => {
  await searchForImages(page, testContext, label);
});

When('I open a search link for the {string} images', async ({ page, testContext }, label: string) => {
  await searchForImages(page, testContext, label);
});

Given('I have reloaded the image search page', async ({ page }) => {
  await openSearchPage(page);
  await expect(resultsSummary(page)).toBeVisible();
});

Then('the results summary should read {string}', async ({ page }, text: string) => {
  await expect(resultsSummary(page)).toHaveText(text);
});
