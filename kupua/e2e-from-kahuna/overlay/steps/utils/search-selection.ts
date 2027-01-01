import type { Page } from '@playwright/test';
import type { ImageSource } from '../../../../../e2e-tests/setup/image-fixtures.ts';
import type { ImageOverrides } from '../../../../../e2e-tests/setup/seed-image.ts';
import { KAHUNA_APP_URL, expect } from '../../../../../e2e-tests/steps/setup.ts';
import type { SeedImage, TestContext } from '../../../../../e2e-tests/steps/setup.ts';
import { PLAIN_IMAGE } from './single-image.ts';

export * from '../../../../../e2e-tests/steps/utils/search-selection.ts';

const results = (page: Page) => page.getByRole('region', { name: 'Image results grid', exact: true });

export const resultCard = (page: Page, imageId: string) =>
  results(page).locator(`[data-grid-cell][data-image-id="${imageId}"]`);

export const infoPanel = (page: Page) => page.locator('#section-right-metadata');

export async function showInSearch(page: Page, ids: string[], query?: string): Promise<void> {
  const params = new URLSearchParams({ ...(query ? { query } : {}), ids: ids.join(','), nonFree: 'true' });
  await page.goto(`${KAHUNA_APP_URL}/search?${params}`);
  await expect(results(page).locator('[data-grid-cell][data-image-id]')).toHaveCount(ids.length);
  for (const id of ids) await expect(resultCard(page, id)).toBeVisible();
}

export async function showForSelection(page: Page, testContext: TestContext, ids: string[], query?: string): Promise<void> {
  testContext.selectedImages = ids;
  await showInSearch(page, ids, query);
}

export async function seedForSelection(
  { page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext },
  overridesPerImage: ImageOverrides[],
  source: ImageSource = PLAIN_IMAGE._source,
): Promise<string[]> {
  const ids = await Promise.all(overridesPerImage.map((overrides) => seedImage(source, overrides)));
  await showForSelection(page, testContext, ids);
  return ids;
}

export async function deselectImage(page: Page, imageId: string): Promise<void> {
  const card = resultCard(page, imageId);
  await card.getByRole('button', { name: 'Deselect image', exact: true }).click();
  await expect(card.locator('button[data-tickbox]')).toHaveAttribute('aria-checked', 'false');
}

export async function selectImage(page: Page, imageId: string): Promise<void> {
  const card = resultCard(page, imageId);
  await card.hover();
  await card.getByRole('button', { name: 'Select image', exact: true }).click();
  await expect(card.locator('button[data-tickbox]')).toHaveAttribute('aria-checked', 'true');
}

export async function selectImages(page: Page, ids: string[]): Promise<void> {
  for (const id of ids) await selectImage(page, id);
  const show = page.getByRole('button', { name: 'Show Details panel', exact: true });
  const hide = page.getByRole('button', { name: 'Hide Details panel', exact: true });
  await expect(show.or(hide)).toBeVisible();
  if (await show.isVisible()) await show.click();
  await expect(infoPanel(page)).toBeVisible();
}
