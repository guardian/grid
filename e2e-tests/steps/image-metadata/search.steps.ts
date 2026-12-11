/** Steps for searching from the values the "Image metadata" section shows. */
import type { Page } from '@playwright/test';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import { infoPanel, selectImages, selectedImageIds } from '../utils/search-selection.ts';
import { fieldNamed, fieldValue, fieldWithLabel, imageMetadata, metadataWith, searchLink } from './helpers.ts';
import type { MetadataField } from './helpers.ts';

When(
  'I search for other images with the {metadataField} {string}',
  async ({ page }, field: MetadataField, value: string) => {
    await searchLink(page, field, value).click();
  },
);

When('I search for other images uploaded by {string}', async ({ page }, shown: string) => {
  await imageMetadata(page)
    .getByRole('link', { name: /^Search images uploaded by / })
    .filter({ hasText: shown })
    .click();
});

Then('I see search results for( the query) {string}', async ({ page }, query: string) => {
  await expect(page).toHaveURL((url) => url.pathname === '/search' && url.searchParams.get('query') === query);
});

// The image is seeded after the search, so search again to show it among the results. It
// matches the search by its description, and it is shown with non-free images, as it has no
// usage rights.
Given(
  'I have selected an image with the credit {string} in the search results',
  async ({ page, seedImage, testContext }, credit: string) => {
    const query = new URL(page.url()).searchParams.get('query');
    expect(query, 'no search was run by an earlier step').toBeTruthy();
    const id = await seedImage(PLAIN_IMAGE._source, {
      uploadTime: new Date().toISOString(),
      metadata: { ...metadataWith(fieldNamed('credit'), credit), description: `E2E ${query}` },
    });
    testContext.selectedImages = [id];
    await page.goto(`${KAHUNA_APP_URL}/search?${new URLSearchParams({ query: query!, nonFree: 'true' })}`);
    await selectImages(page, selectedImageIds(testContext));
  },
);

async function clickInInfoPanel(page: Page, value: string, label: string, modifier: 'Shift' | 'Alt') {
  const field = fieldWithLabel(label);
  await fieldValue(infoPanel(page), label)
    .getByRole('link', { name: `Search images by ${value} ${field.searchName}`, exact: true })
    .click({ modifiers: [modifier] });
}

When(
  'I shift-click the {string} link in the {string} field of the info panel',
  async ({ page }, value: string, label: string) => {
    await clickInInfoPanel(page, value, label, 'Shift');
  },
);

When(
  'I alt-click the {string} link in the {string} field of the info panel',
  async ({ page }, value: string, label: string) => {
    await clickInInfoPanel(page, value, label, 'Alt');
  },
);
