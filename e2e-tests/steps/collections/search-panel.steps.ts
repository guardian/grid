/** Steps for the Collections section of the search page's info panel. */
import type { Page } from '@playwright/test';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { infoPanel, showForSelection } from '../utils/search-selection.ts';
import {
  chooseInPicker,
  collectionLink,
  collectionsRegion,
  expectListed,
  expectNoneListed,
  openPicker,
  removeFromCollection,
  seedCollectionsImage,
} from './helpers.ts';

const infoPanelCollections = (page: Page) => collectionsRegion(infoPanel(page));

/** The query of the search the page shows, if an earlier step searched for one. */
function currentQuery(page: Page): string | undefined {
  const url = new URL(page.url());
  if (url.origin !== KAHUNA_APP_URL || url.pathname !== '/search') return undefined;
  return url.searchParams.get('query') || undefined;
}

/**
 * Seed a copy in each entry of `collectionsPerImage` and show them in search results, in order,
 * as the images later steps select. The first is also "the image". If an earlier step searched,
 * the copies match its query and are shown in its results, so later steps build on that search.
 */
async function showImagesInCollections(
  { page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext },
  collectionsPerImage: string[][],
): Promise<void> {
  const query = currentQuery(page);
  const ids = await Promise.all(
    collectionsPerImage.map((collections) =>
      seedCollectionsImage(seedImage, collections, query ? { description: `E2E ${query}` } : {}),
    ),
  );
  testContext.imageId = ids[0];
  await showForSelection(page, testContext, ids, query);
}

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given(
  'an image in the collection {string} is shown in search results',
  async ({ page, seedImage, testContext }, collection: string) => {
    await showImagesInCollections({ page, seedImage, testContext }, [[collection]]);
  },
);

Given(
  '{int} images in the collection {string} are shown in search results',
  async ({ page, seedImage, testContext }, count: number, collection: string) => {
    await showImagesInCollections({ page, seedImage, testContext }, Array.from({ length: count }, () => [collection]));
  },
);

Given('an image in no collections is shown in search results', async ({ page, seedImage, testContext }) => {
  await showImagesInCollections({ page, seedImage, testContext }, [[]]);
});

// ---------------------------------------------------------------------------
// What the info panel shows
// ---------------------------------------------------------------------------

Then("the info panel's {string} region lists {string}", async ({ page }, name: string, shown: string) => {
  await expectListed(infoPanel(page).getByRole('region', { name, exact: true }), shown);
});

Then("the info panel's {string} region lists no collections", async ({ page }, name: string) => {
  await expectNoneListed(infoPanel(page).getByRole('region', { name, exact: true }));
});

Then('I see a(n) {string} region in the info panel', async ({ page }, name: string) => {
  await expect(infoPanel(page).getByRole('region', { name, exact: true })).toBeVisible();
});

Then('I do not see a(n) {string} region in the info panel', async ({ page }, name: string) => {
  // Once a sibling section has rendered, a missing section is not one still loading.
  await expect(infoPanel(page).getByRole('region', { name: 'Rights and restrictions', exact: true })).toBeVisible();
  await expect(infoPanel(page).getByRole('region', { name, exact: true })).toBeHidden();
});

// ---------------------------------------------------------------------------
// Changing the collections
// ---------------------------------------------------------------------------

When(
  'I add the image to {string} under {string} from the info panel',
  async ({ page }, name: string, parent: string) => {
    const picker = await openPicker(infoPanelCollections(page));
    await chooseInPicker(picker, [parent, name]);
  },
);

When(
  'I remove the image from the {string} collection in the info panel',
  async ({ page }, shown: string) => {
    await removeFromCollection(infoPanelCollections(page), shown);
  },
);

// ---------------------------------------------------------------------------
// Following a collection link
// ---------------------------------------------------------------------------

When('I follow the {string} collection link in the info panel', async ({ page }, shown: string) => {
  await collectionLink(infoPanelCollections(page), shown).click();
});

When(
  'I {clickModifier}-click the {string} collection link in the info panel',
  async ({ page }, modifier: 'Shift' | 'Alt', shown: string) => {
    await collectionLink(infoPanelCollections(page), shown).click({ modifiers: [modifier] });
  },
);
