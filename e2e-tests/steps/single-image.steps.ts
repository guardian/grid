/** Steps for the single image view that more than one feature uses. */
import { Given, Then, expect } from './setup.ts';
import { PLAIN_IMAGE, imageInformation, openSeededImage } from './utils/single-image.ts';

// A disposable copy, so scenarios that save rights, leases or templates don't change a shared
// fixture. A fresh copy has no leases.
Given(
  'I( have) open(ed) the single image view of an image( with no leases)',
  async ({ page, seedImage, testContext }) => {
    testContext.imageId = await seedImage(PLAIN_IMAGE._source);
    await openSeededImage(page, testContext);
  },
);

Given('I( have) open(ed) the single image view of the/that image', async ({ page, testContext }) => {
  await openSeededImage(page, testContext);
});

Then('I see a(n) {string} region', async ({ page, testContext }, name: string) => {
  testContext.region = page.getByRole('region', { name, exact: true });
  await expect(testContext.region).toBeVisible();
});

Then('I see {string} in the {string} region', async ({ page }, text: string, region: string) => {
  await expect(page.getByRole('region', { name: region, exact: true })).toContainText(text);
});

Then('I do not see a(n) {string} region', async ({ page }, name: string) => {
  // Once a sibling region has rendered, a missing region is not one still loading. The
  // "Image metadata" section holds the other regions, so for it wait for the surface that
  // would host it: the single image view's information, or the search results.
  const sibling =
    name === 'Image metadata'
      ? imageInformation(page).or(page.getByRole('region', { name: 'Matched image search results' })).first()
      : page.getByRole('region', { name: 'Rights and restrictions', exact: true });
  await expect(sibling).toBeVisible();
  await expect(page.getByRole('region', { name, exact: true })).toBeHidden();
});

Then('it is headed/labelled {string}', async ({ testContext }, heading: string) => {
  expect(testContext.region, 'no region was found by an earlier step').toBeDefined();
  // Kahuna heads metadata regions with the key (<dt>) of their description list.
  await expect(testContext.region!.getByRole('term').first()).toHaveText(heading);
});
