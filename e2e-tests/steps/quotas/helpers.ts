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

function colourName([r, g, b]: number[]): string {
  if (g > r && g > b) return 'green';
  if (r > 150 && g > 100 && b < 100) return 'amber';
  if (r > g && r > b) return 'red';
  return `unrecognised rgb(${r}, ${g}, ${b})`;
}

/**
 * The colour the browser painted a meter's value bar in. Chromium picks it from the meter's
 * value, low, high and optimum and paints it in a closed shadow root, so read it from a
 * screenshot: a pixel near the bar's start, which any value above zero fills.
 */
export async function meterColour(page: Page, meter: Locator): Promise<string> {
  const screenshot = (await meter.screenshot({ animations: 'disabled' })).toString('base64');
  const rgb = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const x = Math.floor(image.width * 0.05);
    const y = Math.floor(image.height / 2);
    return Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3));
  }, screenshot);
  return colourName(rgb);
}
