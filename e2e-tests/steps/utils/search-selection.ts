/** Showing images in search results and selecting them, as the search page's info panel acts on a selection. */
import type { Page } from '@playwright/test';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import type { ImageOverrides } from '../../setup/seed-image.ts';
import { KAHUNA_APP_URL, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { PLAIN_IMAGE } from './single-image.ts';

const results = (page: Page) => page.getByRole('region', { name: 'Matched image search results' });

/**
 * Search results' cards: the list items holding a thumbnail. The pop-out link each holds,
 * shown on hover, sits in a list item of its own, which has none.
 */
const resultCards = (page: Page) =>
  results(page).getByRole('listitem').filter({ has: page.getByRole('img') });

/** The card of `imageId`, found by its pop-out link, which is there even while selecting. */
export const resultCard = (page: Page, imageId: string) =>
  resultCards(page).filter({ has: page.locator(`a[href="/images/${imageId}"]`) });

export const infoPanel = (page: Page) => page.getByRole('region', { name: 'Image information' });

/**
 * Search for exactly the images `ids`, and wait for them all to be shown. With a `query`, the
 * search is for that too, so the images must match it.
 */
export async function showInSearch(page: Page, ids: string[], query?: string): Promise<void> {
  // Include non-free images, which the default free-only search leaves out, e.g. copies with
  // no usage rights.
  const params = new URLSearchParams({ ...(query ? { query } : {}), ids: ids.join(','), nonFree: 'true' });
  await page.goto(`${KAHUNA_APP_URL}/search?${params}`);
  await expect(resultCards(page)).toHaveCount(ids.length);
}

/** Show exactly the images `ids` in search results, as the images later steps select. */
export async function showForSelection(page: Page, testContext: TestContext, ids: string[], query?: string): Promise<void> {
  testContext.selectedImages = ids;
  await showInSearch(page, ids, query);
}

/**
 * Seed a disposable copy of `source` for each entry of `overridesPerImage`, and show them in
 * search results, in order, as the images later steps select. Returns their ids.
 */
export async function seedForSelection(
  { page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext },
  overridesPerImage: ImageOverrides[],
  source: ImageSource = PLAIN_IMAGE._source,
): Promise<string[]> {
  const ids = await Promise.all(overridesPerImage.map((overrides) => seedImage(source, overrides)));
  await showForSelection(page, testContext, ids);
  return ids;
}

/** The images an earlier step showed in search results for selecting, in order. */
export function selectedImageIds(testContext: TestContext): string[] {
  expect(testContext.selectedImages, 'no images were shown in search results by an earlier step').toBeDefined();
  return testContext.selectedImages!;
}

/**
 * Toggle the selection of `imageId` by its checkbox. The checkbox only shows while the card is
 * hovered. Kahuna hides the input itself with `visibility: hidden` (main.css), so it has no role
 * to find it by; users click the icon label that sits over it.
 */
async function clickSelectCheckbox(page: Page, imageId: string): Promise<void> {
  const card = resultCard(page, imageId);
  await card.hover();
  await card.locator('.result__select__checkbox__label').click();
}

/** Deselect `imageId` by its checkbox, as a user would. */
export async function deselectImage(page: Page, imageId: string): Promise<void> {
  await clickSelectCheckbox(page, imageId);
  await expect(resultCard(page, imageId).getByRole('checkbox', { includeHidden: true })).not.toBeChecked();
}

/** Select `imageId` by its checkbox, as a user would, leaving the info panel as it is. */
export async function selectImage(page: Page, imageId: string): Promise<void> {
  await clickSelectCheckbox(page, imageId);
  await expect(resultCard(page, imageId).getByRole('checkbox', { includeHidden: true })).toBeChecked();
}

/**
 * Select each image, as a user would: the first by its checkbox, the rest by clicking them, then
 * open the info panel.
 */
export async function selectImages(page: Page, ids: string[]): Promise<void> {
  for (const [index, id] of ids.entries()) {
    const card = resultCard(page, id);
    if (index === 0) {
      await clickSelectCheckbox(page, id);
    } else {
      // Once an image is selected, clicking another image toggles its selection.
      await card.click();
    }
    // The checkbox only shows while the card is hovered.
    await expect(card.getByRole('checkbox', { includeHidden: true })).toBeChecked();
  }
  // The info panel starts collapsed off-screen, so open it to work with the selection.
  await page.getByRole('button', { name: 'Show info panel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hide info panel', exact: true })).toBeVisible();
}
