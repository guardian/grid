import { expect } from '../../../e2e-tests/steps/setup.ts';
import { keywordsRegion } from '../../../e2e-tests/steps/keywords/helpers.ts';
import { leasesRegion } from '../../../e2e-tests/steps/leases/helpers.ts';
import { expectNoEditPermissionForImage } from '../../../e2e-tests/steps/utils/api/media-api.ts';
import { imageInformation, PLAIN_IMAGE } from '../../../e2e-tests/steps/utils/single-image.ts';
import { Then } from '../lib/bdd.ts';
import { kupuaImageMetadataPanel, waitForMetadataAuthority } from '../lib/panel.ts';

Then('I see {string} in the {string} region', async ({ page }, text: string, region: string) => {
  const target = region === 'Title'
    ? kupuaImageMetadataPanel(page).getByRole('term').filter({ hasText: /^\s*Title\s*$/ }).locator('..')
    : page.getByRole('region', { name: region, exact: true });
  await expect(target).toContainText(text);
});

Then('I see a(n) {string} region', async ({ page, testContext }, name: string) => {
  testContext.region = name === 'Leases'
    ? leasesRegion(page)
    : name === 'Keywords'
    ? keywordsRegion(page)
    : page.getByRole('region', { name, exact: true });
  await expect(testContext.region).toBeVisible();
});

Then('I do not see a(n) {string} region', async ({ page, testContext }, name: string) => {
  if (name === 'Keywords') {
    await waitForMetadataAuthority(page, testContext.imageId ? [testContext.imageId] : []);
    await expect(kupuaImageMetadataPanel(page)).toBeVisible();
    await expect(keywordsRegion(page)).toBeHidden();
    return;
  }
  if (name !== 'Leases') {
    const sibling = name === 'Image metadata'
      ? imageInformation(page).or(page.getByRole('region', { name: 'Matched image search results' })).first()
      : page.getByRole('region', { name: 'Rights and restrictions', exact: true });
    await expect(sibling).toBeVisible();
    await expect(page.getByRole('region', { name, exact: true })).toBeHidden();
    return;
  }
  const uploader = PLAIN_IMAGE._source.uploadedBy;
  if (!testContext.imageId || typeof uploader !== 'string') throw new Error('Missing seeded image or uploader');
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled();
  await expectNoEditPermissionForImage(page, testContext.imageId, uploader);
  await expect(leasesRegion(page)).toBeHidden();
});