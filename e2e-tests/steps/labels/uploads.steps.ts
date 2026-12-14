/** Steps for the labels of uploads on the upload page, including applying them to all current uploads. */
import type { Page } from '@playwright/test';
import { storedLabels } from '../../setup/seed-labels.ts';
import { Given, Then, When, expect } from '../setup.ts';
import { nthUpload, uploadedImageIds } from '../upload/helpers.ts';
import { pauseClock } from '../utils/clock.ts';
import {
  addLabelButton,
  addLabels,
  applyLabelsToAllUploadsButton,
  expectLabelsSaved,
  expectLabelsShown,
  expectOnlyLabelsShown,
  labelLink,
  removeAllLabelsPrompt,
  removeUploadLabelButton,
  uploadLabelLinks,
  uploadLabels,
} from './helpers.ts';

const nthUploadLabels = (page: Page, index: number) => uploadLabels(nthUpload(page, index));

/** Both of a scenario's current uploads, in page order. */
const BOTH = [0, 1];

/** Add `labels` to the nth upload, and wait for them to be shown and saved. */
async function giveUploadLabels(page: Page, uploadedIds: string[], index: number, labels: string[]): Promise<void> {
  await addLabels(nthUploadLabels(page, index), labels.join(', '));
  await expectLabelsShown(nthUploadLabels(page, index), labels);
  await expectLabelsSaved([uploadedIds[index]], labels);
}

// ---------------------------------------------------------------------------
// Uploads with labels
// ---------------------------------------------------------------------------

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
});

// ---------------------------------------------------------------------------
// Adding and removing
// ---------------------------------------------------------------------------

When('I add the label {string} to the upload', async ({ page }, label: string) => {
  await addLabels(nthUploadLabels(page, 0), label);
});

Then('the upload shows the label {string}', async ({ page }, label: string) => {
  await expect(labelLink(nthUploadLabels(page, 0), label)).toBeVisible();
});

Given(
  'I( have) remove(d) the label {string} from the {uploadOrdinal} upload',
  async ({ page, testContext }, label: string, index: number) => {
    await removeUploadLabelButton(nthUpload(page, index), label).click();
    await expect(labelLink(nthUploadLabels(page, index), label)).toBeHidden();
    const id = uploadedImageIds(testContext)[index];
    await expect.poll(() => storedLabels(id), { message: `the stored labels of ${id}` }).not.toContain(label);
  },
);

// ---------------------------------------------------------------------------
// Applying to all current uploads
// ---------------------------------------------------------------------------

When(
  "I( have) apply/applied the {uploadOrdinal} upload's labels to all current uploads",
  async ({ page }, index: number) => {
    await applyLabelsToAllUploadsButton(nthUpload(page, index)).click();
  },
);

Then('both uploads show the label(s) {quotedList}', async ({ page }, labels: string[]) => {
  for (const index of BOTH) await expectLabelsShown(nthUploadLabels(page, index), labels);
});

Then('both uploads show only the label(s) {quotedList}', async ({ page }, labels: string[]) => {
  for (const index of BOTH) {
    const scope = nthUploadLabels(page, index);
    await expectOnlyLabelsShown(scope, labels, uploadLabelLinks(scope));
  }
});

Then('I am not offered to apply the labels to all current uploads', async ({ page }) => {
  const upload = nthUpload(page, 0);
  await expect(addLabelButton(uploadLabels(upload))).toBeVisible();
  await expect(applyLabelsToAllUploadsButton(upload)).toHaveCount(0);
});

Then('I am asked to confirm {string}', async ({ page }, prompt: string) => {
  const upload = nthUpload(page, 0);
  await expect(removeAllLabelsPrompt(upload)).toContainText(prompt);
  await expect(applyLabelsToAllUploadsButton(upload)).toBeHidden();
});

Then('I am no longer asked to confirm {string}', async ({ page }, prompt: string) => {
  await expect(nthUploadLabels(page, 0).getByRole('button', { name: prompt })).toBeHidden();
});

When('I confirm removing all labels in the job', async ({ page }) => {
  await removeAllLabelsPrompt(nthUpload(page, 0)).click();
});

// The prompt reverts on Kahuna's timer (ListEditorCtrl.batchApply), so run the paused clock on.
When('{int} seconds pass without confirming', async ({ page }, seconds: number) => {
  await pauseClock(page);
  await expect(removeAllLabelsPrompt(nthUpload(page, 0))).toBeVisible();
  await page.clock.runFor(seconds * 1_000);
});

Then('I am offered to apply the labels to all current uploads again', async ({ page }) => {
  const upload = nthUpload(page, 0);
  await expect(applyLabelsToAllUploadsButton(upload)).toBeVisible();
  await expect(removeAllLabelsPrompt(upload)).toBeHidden();
});

Then('neither uploaded image has any labels', async ({ page, testContext }) => {
  for (const index of BOTH) await expect(uploadLabelLinks(nthUploadLabels(page, index))).toHaveCount(0);
  await expectLabelsSaved(uploadedImageIds(testContext), []);
});
