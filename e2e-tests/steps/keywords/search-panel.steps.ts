/** Steps for keywords in the search page's info panel, for one or several selected images. */
import type { Page } from '@playwright/test';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import { infoPanel, selectImages } from '../utils/search-selection.ts';
import {
  addKeywords,
  expectOnlyKeywordsShown,
  keywordItem,
  keywordLink,
  keywordsRegion,
  removeKeywordButtons,
  seedImageWithKeywords,
  showImagesWithKeywords,
} from './helpers.ts';

const infoPanelKeywords = (page: Page) => keywordsRegion(infoPanel(page));

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given(
  'an image with the keyword(s) {quotedList} is shown in search results',
  async ({ page, seedImage, testContext }, keywords: string[]) => {
    await showImagesWithKeywords({ page, seedImage, testContext }, [keywords]);
  },
);

Given(
  '2 images with the keywords {string} and {string} are shown in search results',
  async ({ page, seedImage, testContext }, first: string, second: string) => {
    await showImagesWithKeywords({ page, seedImage, testContext }, [[first], [second]]);
  },
);

Given(
  '2 images both with the keywords {quotedList} are shown in search results',
  async ({ page, seedImage, testContext }, keywords: string[]) => {
    await showImagesWithKeywords({ page, seedImage, testContext }, [keywords, keywords]);
  },
);

// The image is seeded after the search, so search again to show it among the results. It
// matches the search by its description, and it is shown with non-free images, as it has no
// usage rights.
Given(
  'I have selected an image with the keyword(s) {quotedList} in the search results',
  async ({ page, seedImage, testContext }, keywords: string[]) => {
    const query = new URL(page.url()).searchParams.get('query');
    expect(query, 'no search was run by an earlier step').toBeTruthy();
    const id = await seedImageWithKeywords(seedImage, keywords, { description: `E2E ${query}` });
    testContext.selectedImages = [id];
    await page.goto(`${KAHUNA_APP_URL}/search?${new URLSearchParams({ query: query!, nonFree: 'true' })}`);
    await selectImages(page, [id]);
  },
);

// ---------------------------------------------------------------------------
// The info panel
// ---------------------------------------------------------------------------

Then('the keywords in the info panel are listed as( only) {quotedList}', async ({ page }, keywords: string[]) => {
  await expectOnlyKeywordsShown(infoPanelKeywords(page), keywords);
});

When(
  'I {clickModifier}-click the {string} keyword link in the info panel',
  async ({ page }, modifier: 'Shift' | 'Alt', keyword: string) => {
    await keywordLink(infoPanelKeywords(page), keyword).click({ modifiers: [modifier] });
  },
);

When('I add the keyword {string} from the info panel', async ({ page }, keyword: string) => {
  await addKeywords(infoPanelKeywords(page), keyword);
});

When(
  'I remove the keyword {string} from all selected images in the info panel',
  async ({ page }, keyword: string) => {
    const button = removeKeywordButtons(keywordItem(infoPanelKeywords(page), keyword));
    // A keyword on more than one selected image offers to remove it from all of them.
    await expect(button).toHaveAccessibleDescription('Remove keyword from all');
    await button.click();
  },
);
