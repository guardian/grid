import type { Locator, Page } from '@playwright/test';
import { KAHUNA_APP_URL, expect } from '../setup.ts';
import { isQuotasRequest } from '../utils/quota-responses.ts';

export async function openQuotasPage(page: Page): Promise<void> {
  const loaded = page.waitForResponse((response) => isQuotasRequest(new URL(response.url())));
  await page.goto(`${KAHUNA_APP_URL}/quotas`);
  // A missing or expired saved session would have redirected us to the OIDC provider.
  await expect(page).toHaveURL(`${KAHUNA_APP_URL}/quotas`);
  await loaded;
}

/** A supplier's heading, e.g. "Getty Images – quota exceeded", relative to wherever it's used. */
const headingFor = (page: Page, supplier: string): Locator =>
  page.getByRole('heading', { level: 3 }).filter({ hasText: new RegExp(`^${supplier}\\s`) });

export const supplierHeading = (page: Page, supplier: string): Locator =>
  page.locator('#root').locator(headingFor(page, supplier));

/** The row under a supplier's heading, holding its usage count and meter. */
export const supplierUsageRow = (page: Page, supplier: string): Locator =>
  page
    .locator('#root tr')
    .filter({ has: headingFor(page, supplier) })
    .locator('xpath=following-sibling::tr[1]');

export const supplierMeter = (page: Page, supplier: string): Locator =>
  supplierUsageRow(page, supplier).locator('meter');
