import { expect } from '../../../e2e-tests/steps/setup.ts';
import { expectLabelsSaved } from '../../../e2e-tests/steps/labels/helpers.ts';
import { batchJobs, filesToUpload, gifImage, nthUpload, testImages, uniqueBatch, uniqueImage, uploadImages, uploadedImageIds } from '../../../e2e-tests/steps/upload/helpers.ts';
import { setTestClientConfig } from '../../../e2e-tests/steps/utils/test-config.ts';
import { Given, Then, When } from '../lib/bdd.ts';
import { expectSearchPillValues, uploadPillField } from '../lib/pills.ts';

Given('an upload has completed', async ({ page, testContext }) => {
  testContext.uploadedImageIds = await uploadImages(page, [uniqueImage().path]);
});

When('I view my current uploads', async ({ page }) => {
  await expect(page.getByRole('combobox', { name: 'Upload batch', exact: true })).toBeVisible();
});

Then('the job should switch to the image metadata editor', async ({ page }) => {
  await expect(nthUpload(page, 0).getByRole('textbox', { name: 'Description', exact: true })).toBeEditable();
});

When('I upload a file that is not a JPG, PNG or TIFF', async ({ page, testContext }) => {
  const gif = gifImage();
  testContext.upload.uploadedImagePath = gif.path;
  await setTestClientConfig(page, { shouldUploadStraightToBucket: false });
  await page.locator('input[type="file"][aria-label="Upload files"]').setInputFiles(gif.path);
});

When('I select a file that is larger than the size limit', async ({ page }) => {
  await page.locator('input[type="file"][aria-label="Upload files"]').setInputFiles(filesToUpload.map(file => file.path));
});

Then('the job should show an error explaining only JPG, PNG and TIFF are supported', async ({ page }) => {
  await page.getByRole('button', { name: /^Activity: .*needs you$/ }).click();
  const activity = page.getByRole('region', { name: 'Activity', exact: true });
  await activity.getByRole('button', { name: 'Show problem', exact: true }).click();
  await expect(activity.getByText('Not uploaded', { exact: true })).toBeVisible();
  await expect(activity.getByText('Grid only supports JPG, PNG and TIFF images. Please convert the image and try again.', { exact: true })).toBeVisible();
});

When('I add a preset label via the "Add label to all uploads" button', async ({ page, testContext }) => {
  const label = 'e2e-preset-label';
  testContext.upload.presetLabels = [label];
  await page.getByRole('textbox', { name: 'Preset label', exact: true }).fill(label);
  await page.getByRole('button', { name: 'Add label to all uploads', exact: true }).click();
  await expect(page.getByRole('button', { name: `Remove preset ${label}`, exact: true })).toBeVisible();
});

When('I upload more than one image', async ({ page, testContext }) => {
  testContext.uploadedImageIds = await uploadImages(page, uniqueBatch(testImages.withMetadata));
});

Then('that label should be applied to all my uploads', async ({ page, testContext }) => {
  for (const job of await batchJobs(page)) {
    await expectSearchPillValues(uploadPillField(job, 'labels'), testContext.upload.presetLabels!);
  }
  await expectLabelsSaved(uploadedImageIds(testContext), testContext.upload.presetLabels!);
});