/** Label steps. Kupua shows labels as pills that search, not links. */
import type { Page, Request } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import { storedLabels } from '../../../e2e-tests/setup/seed-labels.ts';
import { nthUpload, uploadedImageIds } from '../../../e2e-tests/steps/upload/helpers.ts';
import { infoPanel, resultCard, selectedImageIds } from '../../../e2e-tests/steps/utils/search-selection.ts';
import {
  addLabelButton,
  addLabels,
  applyLabelsToAllUploadsButton,
  expectLabelsSaved,
  labelLink,
  labelLinks,
  labelsRegion,
  removeUploadLabelButton,
  uploadLabelLinks,
  uploadLabels,
} from '../../../e2e-tests/steps/labels/helpers.ts';
import { Given, Then, When } from '../lib/bdd.ts';
import { expectNoSearchPills, expectSearchPillValues, pillField, removePill } from '../lib/pills.ts';

const nthUploadLabels = (page: Page, index: number) => uploadLabels(nthUpload(page, index));
const BOTH = [0, 1];
const clearWatches = new WeakMap<Page, { peerId: string; writes: Request[]; listener: (request: Request) => void }>();

function isLabelWrite(request: Request, imageId: string): boolean {
  const url = new URL(request.url());
  return url.hostname.startsWith('media-metadata.') && url.pathname.startsWith(`/metadata/${imageId}/labels`)
    && ['POST', 'PUT', 'DELETE'].includes(request.method());
}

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

When('I remove the label {string} from all selected images', async ({ page }, label: string) => {
  await removePill(pillField(infoPanel(page), 'Labels'), label, true).click();
});

Then('only the label(s) {quotedList} is/are shown in the info panel', async ({ page }, labels: string[]) => {
  await expectSearchPillValues(pillField(infoPanel(page), 'Labels'), labels, true);
});

Then('the upload shows the label {string}', async ({ page }, label: string) => {
  await expectSearchPillValues(nthUploadLabels(page, 0), [label]);
});

Then('both uploads show the label(s) {quotedList}', async ({ page }, labels: string[]) => {
  for (const index of BOTH) await expectSearchPillValues(nthUploadLabels(page, index), labels);
});

Then('both uploads show only the label(s) {quotedList}', async ({ page }, labels: string[]) => {
  for (const index of BOTH) await expectSearchPillValues(nthUploadLabels(page, index), labels, true);
});

When("I( have) apply/applied the {uploadOrdinal} upload's labels to all current uploads", async ({ page, testContext }, index: number) => {
  const upload = nthUpload(page, index);
  if (await uploadLabels(upload).locator('[data-search-pill]').count() === 0) {
    const ids = uploadedImageIds(testContext);
    expect(ids).toHaveLength(2);
    const peerId = ids[1 - index];
    const writes: Request[] = [];
    const listener = (request: Request) => { if (isLabelWrite(request, peerId)) writes.push(request); };
    page.on('request', listener);
    clearWatches.set(page, { peerId, writes, listener });
  }
  await applyLabelsToAllUploadsButton(upload).click();
});

When('I confirm removing all labels in the job', async ({ page, testContext }) => {
  const watch = clearWatches.get(page);
  if (!watch || watch.peerId !== uploadedImageIds(testContext)[1]) throw new Error('No label-clear confirmation is pending');
  try {
    await expectSearchPillValues(nthUploadLabels(page, 1), ['harbour'], true);
    await expect.poll(() => storedLabels(watch.peerId)).toEqual(['harbour']);
    expect(watch.writes).toHaveLength(0);
    const confirm = nthUploadLabels(page, 0).getByRole('button', { name: 'Remove ALL labels from the 1 other image?', exact: true });
    const [response] = await Promise.all([
      page.waitForResponse(result => isLabelWrite(result.request(), watch.peerId) && result.request().method() === 'DELETE'),
      confirm.click(),
    ]);
    expect(response.ok()).toBe(true);
  } finally {
    page.off('request', watch.listener);
    clearWatches.delete(page);
  }
});

Then('neither uploaded image has any labels', async ({ page, testContext }) => {
  for (const index of BOTH) {
    const field = nthUploadLabels(page, index);
    await expect(uploadLabelLinks(field)).toHaveCount(0);
    await expectNoSearchPills(field);
  }
  await expectLabelsSaved(uploadedImageIds(testContext), []);
});
