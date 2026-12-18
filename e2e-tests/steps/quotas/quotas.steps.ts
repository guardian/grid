/** Steps for the supplier quotas page (kahuna/app/views/quotas.scala.html, kahuna/public/js/quotas.js). */
import type { Page } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import { openQuotasPage, supplierHeading, supplierMeter, supplierUsageRow } from './helpers.ts';

Given('I( have) open(ed) the quotas page', async ({ page }) => {
  await openQuotasPage(page);
});

Given('{string} has a quota of {int} images', async ({ quotaResponses }, supplier: string, quota: number) => {
  quotaResponses.setQuota(supplier, quota);
});

Given('{string} has no quota configured', async ({ quotaResponses }, supplier: string) => {
  quotaResponses.setQuota(supplier, null);
});

Given(
  '{int} {string} images have been used in the last 30 days',
  async ({ quotaResponses }, usage: number, supplier: string) => {
    quotaResponses.setUsage(supplier, usage);
  },
);

Given('the quotas service is unavailable', async ({ quotaResponses }) => {
  quotaResponses.failAll();
});

When('I follow the home link in the quotas page header', async ({ page }) => {
  // The link has no text; main.css shows the Grid logo as its background.
  await page.locator('header').getByRole('link').click();
});

Then('the page title should be {string}', async ({ page }, title: string) => {
  await expect(page).toHaveTitle(title);
});

Then('the {string} heading should be shown', async ({ page }, name: string) => {
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
});

Then('the quotas page should list these suppliers:', async ({ page }, table: DataTable) => {
  const suppliers = table.raw().map(([name]) => name);
  const headings = page.locator('#root').getByRole('heading', { level: 3 });
  await expect(headings).toHaveCount(suppliers.length);
  for (const supplier of suppliers) {
    await expect.soft(supplierHeading(page, supplier)).toBeVisible();
  }
});

Then('{string} should be marked {string}', async ({ page }, supplier: string, status: string) => {
  await expect(supplierHeading(page, supplier)).toContainText(status);
});

Then('the usages for {string} should read {string}', async ({ page }, supplier: string, usages: string) => {
  const row = supplierUsageRow(page, supplier);
  await expect(row.getByRole('cell').first()).toHaveText('Usages:');
  await expect(row.getByRole('cell').nth(1)).toHaveText(usages);
});

Then(
  'a usage meter for {string} should show {int} out of {int}',
  async ({ page }, supplier: string, value: number, max: number) => {
    const meter = supplierMeter(page, supplier);
    await expect(meter).toBeVisible();
    await expect(meter).toHaveJSProperty('value', value);
    await expect(meter).toHaveJSProperty('max', max);
  },
);

Then('no usage meter should be shown for {string}', async ({ page }, supplier: string) => {
  await expect(supplierUsageRow(page, supplier)).toBeVisible();
  await expect(supplierMeter(page, supplier)).toHaveCount(0);
});

Then(
  'the usage meter for {string} should be defined with:',
  async ({ page }, supplier: string, table: DataTable) => {
    const meter = supplierMeter(page, supplier);
    await expect(meter).toBeVisible();
    // Attributes rather than properties, as the browser clamps the properties between min and max.
    for (const [attribute, expected] of Object.entries(table.rowsHash())) {
      await expect.soft(meter).toHaveAttribute(attribute, expected);
    }
  },
);

Then('the quotas page should show {string}', async ({ page }, message: string) => {
  await expect(page.locator('#root')).toHaveText(message);
});

// Secondary navigation menu (kahuna/public/js/common/user-actions.html)

const secondaryNavigation = (page: Page) =>
  page.getByRole('navigation', { name: 'Secondary' });

Given(/^(?:I open )?the secondary navigation menu(?: is open)?$/, async ({ page }) => {
  await page.getByRole('button', { name: 'Secondary navigation menu' }).click();
  await expect(secondaryNavigation(page).getByRole('link', { name: 'Logout' })).toBeVisible();
});

Then('a {string} link should be shown in the menu', async ({ page }, name: string) => {
  await expect(secondaryNavigation(page).getByRole('link', { name, exact: true })).toBeVisible();
});

When('I choose {string} from the menu', async ({ page, testContext }, name: string) => {
  const opened = page.context().waitForEvent('page');
  await secondaryNavigation(page).getByRole('link', { name, exact: true }).click();
  testContext.quotas.newTab = await opened;
});

Then('the quotas page should open in a new tab', async ({ page, testContext }) => {
  const newTab = testContext.quotas.newTab;
  expect(newTab, 'a tab opened from the menu').toBeDefined();
  await expect(newTab!).toHaveURL(`${KAHUNA_APP_URL}/quotas`);
  await expect(newTab!.getByRole('heading', { level: 1, name: 'Grid Quotas' })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === '/search');
});
