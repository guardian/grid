/** Label steps. Kupua shows labels as pills that search, not links. */
import type { Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import { storedLabels } from '../../../e2e-tests/setup/seed-labels.ts';
import { nthUpload, uploadedImageIds } from '../../../e2e-tests/steps/upload/helpers.ts';
import { resultCard, selectedImageIds } from '../../../e2e-tests/steps/utils/search-selection.ts';
import {
  addLabelButton,
  addLabels,
  expectLabelsSaved,
  labelLink,
  labelLinks,
  labelsRegion,
  removeUploadLabelButton,
  uploadLabelLinks,
  uploadLabels,
} from '../../../e2e-tests/steps/labels/helpers.ts';
import { Given, Then, When } from '../lib/bdd.ts';
import { expectNoSearchPills, expectSearchPillValues } from '../lib/pills.ts';

const nthUploadLabels = (page: Page, index: number) => uploadLabels(nthUpload(page, index));
const BOTH = [0, 1];

Then('no labels are shown', async ({ page }) => {
  const region = labelsRegion(page);
  await expect(region).toBeVisible();
  await expect(labelLinks(region)).toHaveCount(0);
  await expectNoSearchPills(region);
});

When('I follow the {string} label link', async ({ page }, label: string) => {
  const region = labelsRegion(page);
  await region.getByRole('button', { name: label, exact: true }).and(region.locator('[data-search-pill]')).click();
});

Then(
  "the second image's result card shows {string} as plain text, not a link",
  async ({ page, testContext }, label: string) => {
    const card = resultCard(page, selectedImageIds(testContext)[1]);
    await expect(card.getByText(label, { exact: true })).toBeVisible();
    await expect(labelLinks(card)).toHaveCount(0);
    await expectNoSearchPills(card, label);
  },
);

async function giveUploadLabels(page: Page, uploadedIds: string[], index: number, labels: string[]): Promise<void> {
  await addLabels(nthUploadLabels(page, index), labels.join(', '));
  await expectSearchPillValues(nthUploadLabels(page, index), labels);
  await expectLabelsSaved([uploadedIds[index]], labels);
}

Given(
  'the {uploadOrdinal} upload has the label(s) {quotedList}',
  async ({ page, testContext }, index: number, labels: string[]) => {
    await giveUploadLabels(page, uploadedImageIds(testContext), index, labels);
  },
);

Given('both uploads have the label(s) {quotedList}', async ({ page, testContext }, labels: string[]) => {
  for (const index of BOTH) await giveUploadLabels(page, uploadedImageIds(testContext), index, labels);
});

Given('the {uploadOrdinal} upload has no labels', async ({ page }, index: number) => {
  const labels = nthUploadLabels(page, index);
  await expect(addLabelButton(labels)).toBeVisible();
  await expect(uploadLabelLinks(labels)).toHaveCount(0);
  await expectNoSearchPills(labels);
});

Given(
  'I( have) remove(d) the label {string} from the {uploadOrdinal} upload',
  async ({ page, testContext }, label: string, index: number) => {
    await removeUploadLabelButton(nthUpload(page, index), label).click();
    await expect(labelLink(nthUploadLabels(page, index), label)).toBeHidden();
    await expectNoSearchPills(nthUploadLabels(page, index), label);
    const id = uploadedImageIds(testContext)[index];
    await expect.poll(() => storedLabels(id), { message: `the stored labels of ${id}` }).not.toContain(label);
  },
);

Then('neither uploaded image has any labels', async ({ page, testContext }) => {
  for (const index of BOTH) {
    const field = nthUploadLabels(page, index);
    await expect(uploadLabelLinks(field)).toHaveCount(0);
    await expectNoSearchPills(field);
  }
  await expectLabelsSaved(uploadedImageIds(testContext), []);
});
