/** Steps for the lease widget in the search page's info panel, for one or several selected images. */
import type { Page } from '@playwright/test';
import type { SeedLease } from '../../setup/seed-leases.ts';
import { Given, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import {
  accessOfLabel,
  addLease,
  leaseItem,
  leaseItems,
  pollLeasesOf,
  seedLeasedImage,
} from './helpers.ts';
import { infoPanel, selectImages, selectedImageIds, showForSelection } from '../utils/search-selection.ts';

const infoPanelRegion = (page: Page, name: string) =>
  infoPanel(page).getByRole('region', { name, exact: true });

const infoPanelLeases = (page: Page) => infoPanelRegion(page, 'Leases');

<<<<<<< HEAD
const searchImageIds = (testContext: TestContext): string[] => {
  expect(testContext.searchImageIds, 'no images were shown in search results by an earlier step').toBeDefined();
  return testContext.searchImageIds!;
};

=======
>>>>>>> ee2e8aef3 (Write initial steps, add metadata fixture helper (strategy for checking API edits is still in question), and add/adjust helpers for remaining planned steps)
/** Seed an image for each entry of `leasesPerImage`, and search for exactly those images. */
async function showLeasedInSearch(
  { page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext },
  leasesPerImage: SeedLease[][],
): Promise<void> {
  const ids = await Promise.all(leasesPerImage.map((leases) => seedLeasedImage(seedImage, leases)));
<<<<<<< HEAD
  testContext.searchImageIds = ids;
  await showInSearch(page, ids);
=======
  await showForSelection(page, testContext, ids);
>>>>>>> ee2e8aef3 (Write initial steps, add metadata fixture helper (strategy for checking API edits is still in question), and add/adjust helpers for remaining planned steps)
}

Given('an image with no leases is shown in search results', async ({ page, seedImage, testContext }) => {
  await showLeasedInSearch({ page, seedImage, testContext }, [[]]);
});

Given('{int} images with leases are shown in search results', async ({ page, seedImage, testContext }, count: number) => {
  await showLeasedInSearch({ page, seedImage, testContext }, Array.from({ length: count }, () => [{ access: 'allow-use' as const }]));
});

Given('{int} images with no leases are shown in search results', async ({ page, seedImage, testContext }, count: number) => {
  await showLeasedInSearch({ page, seedImage, testContext }, Array.from({ length: count }, () => []));
});

Given(
  '{int} images are shown in search results and one has a syndication lease',
  async ({ page, seedImage, testContext }, count: number) => {
    await showLeasedInSearch({ page, seedImage, testContext }, [
      [{ access: 'deny-syndication' }],
      ...Array.from({ length: count - 1 }, () => []),
    ]);
  },
);

When('I add a(n) {string} lease from the info panel', async ({ page, dialogs, testContext }, access: string) => {
  await addLease(dialogs, testContext, infoPanelLeases(page), access);
});

When(
  'I select both images and add a(n) {string} lease',
  async ({ page, dialogs, testContext }, access: string) => {
    await selectImages(page, selectedImageIds(testContext));
    await addLease(dialogs, testContext, infoPanelLeases(page), access);
  },
);

Then(
  "the info panel's {string} region shows a(n) {string} lease",
  async ({ page, testContext }, region: string, label: string) => {
    await expect(leaseItem(infoPanelRegion(page, region), label)).toBeVisible();
    for (const id of selectedImageIds(testContext)) {
      await pollLeasesOf(id).toContainEqual(expect.objectContaining({ access: accessOfLabel(label) }));
    }
  },
);

Then("the info panel's {string} region shows {string}", async ({ page }, region: string, text: string) => {
  // getByText normalises whitespace, so the blank counts' doubled spaces match either way.
  await expect(infoPanelRegion(page, region).getByText(text, { exact: true })).toBeVisible();
});

Then('no individual leases are listed', async ({ page }) => {
  await expect(leaseItems(infoPanelLeases(page))).toHaveCount(0);
});

Then('each image has a(n) {string} lease', async ({ testContext }, label: string) => {
  for (const id of selectedImageIds(testContext)) {
    await pollLeasesOf(id).toContainEqual(expect.objectContaining({ access: accessOfLabel(label) }));
  }
});
