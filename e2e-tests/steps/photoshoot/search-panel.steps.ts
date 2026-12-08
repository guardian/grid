/** Steps for the photoshoot section of the search page's info panel, for one or several selected images. */
import { openSearchLink } from '../search/helpers.ts';
import { Given, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import type { Page } from '@playwright/test';
import { infoPanel, showForSelection } from '../utils/search-selection.ts';
import {
  MULTIPLE_PHOTOSHOOTS,
  UNKNOWN_PHOTOSHOOT,
  expectSectionShows,
  expectShownAs,
  openEditor,
  photoshootRegion,
  seedPhotoshootImage,
  setPhotoshoot,
} from './helpers.ts';

const infoPanelPhotoshoot = (page: Page) => photoshootRegion(infoPanel(page));

/**
 * Seed a copy for each entry of `titles` (undefined for no photoshoot) and show them in search
 * results, in order, as the images later steps select. The first is also "the image".
 */
async function showImagesWithPhotoshoots(
  { page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext },
  titles: (string | undefined)[],
): Promise<void> {
  const ids = await Promise.all(titles.map((title) => seedPhotoshootImage(seedImage, { title })));
  testContext.imageId = ids[0];
  await showForSelection(page, testContext, ids);
}

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given('an image with the photoshoot {string} is shown in search results', async ({ page, seedImage, testContext }, title: string) => {
  await showImagesWithPhotoshoots({ page, seedImage, testContext }, [title]);
});

Given('an image with no photoshoot is shown in search results', async ({ page, seedImage, testContext }) => {
  await showImagesWithPhotoshoots({ page, seedImage, testContext }, [undefined]);
});

Given('2 images both with the photoshoot {string} are shown in search results', async ({ page, seedImage, testContext }, title: string) => {
  await showImagesWithPhotoshoots({ page, seedImage, testContext }, [title, title]);
});

Given(
  '2 images with the photoshoots {string} and {string} are shown in search results',
  async ({ page, seedImage, testContext }, first: string, second: string) => {
    await showImagesWithPhotoshoots({ page, seedImage, testContext }, [first, second]);
  },
);

Given(
  '2 images are shown in search results and only one has the photoshoot {string}',
  async ({ page, seedImage, testContext }, title: string) => {
    await showImagesWithPhotoshoots({ page, seedImage, testContext }, [title, undefined]);
  },
);

Given('2 images with no photoshoot are shown in search results', async ({ page, seedImage, testContext }) => {
  await showImagesWithPhotoshoots({ page, seedImage, testContext }, [undefined, undefined]);
});

// A search link that includes payable images is one way to choose them: Kahuna remembers it.
Given('I have chosen to include paid images in search results', async ({ page }) => {
  await openSearchLink(page, { nonFree: 'true' });
});

// ---------------------------------------------------------------------------
// What the info panel shows
// ---------------------------------------------------------------------------

Then('the photoshoot is shown as {string} in the info panel', async ({ page }, title: string) => {
  await expectShownAs(infoPanelPhotoshoot(page), title);
});

Then('the photoshoot is shown as unknown in the info panel', async ({ page }) => {
  await expectSectionShows(infoPanelPhotoshoot(page), UNKNOWN_PHOTOSHOOT);
});

Then('the photoshoot is shown as multiple in the info panel', async ({ page }) => {
  await expectSectionShows(infoPanelPhotoshoot(page), MULTIPLE_PHOTOSHOOTS);
});

Then("the info panel's photoshoot section shows {string}", async ({ page }, text: string) => {
  await expectSectionShows(infoPanelPhotoshoot(page), text);
});

// ---------------------------------------------------------------------------
// Following the link and editing
// ---------------------------------------------------------------------------

When('I follow the photoshoot link in the info panel', async ({ page }) => {
  await infoPanelPhotoshoot(page).getByRole('link').click();
});

Then('the search still includes paid images', async ({ page }) => {
  await expect(page).toHaveURL((url) => url.pathname === '/search' && url.searchParams.get('nonFree') === 'true');
});

When('I choose to edit the photoshoot in the info panel', async ({ page }) => {
  await openEditor(infoPanelPhotoshoot(page));
});

When('I set the photoshoot to {string} from the info panel and save', async ({ page }, title: string) => {
  await setPhotoshoot(infoPanelPhotoshoot(page), title);
});

When('I set the photoshoot to be blank from the info panel and save', async ({ page }) => {
  await setPhotoshoot(infoPanelPhotoshoot(page), '');
});
