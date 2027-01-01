/** Upload page and upload metadata editor steps. */
import type { Page } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import { testImages, uniqueImage, uploadImages, uploadPage } from '../../../e2e-tests/steps/upload/helpers.ts';
import { Given, Then, When } from '../lib/bdd.ts';

When('the upload page loads', async ({ page }) => {
  await expect(page.locator('[data-upload-dropzone]')).toBeVisible();
  await expect(page.locator('[data-upload-dropzone] input[type="file"][aria-label="Upload files"]')).toBeAttached();
});

// Kupua's prompt names "the Grid"; Kahuna takes the name from its client configuration.
Then('I should see a message telling me to drag and drop or click to upload to the system', async ({ page }) => {
  await expect(uploadPage(page).prompt).toContainText(`Either drag 'n drop images onto this screen or click`);
  await expect(uploadPage(page).prompt).toContainText(`to get your images on the Grid.`);
});

/** Upload an image (a unique one by default) and wait for its metadata editor. */
async function uploadAndOpenEditor(page: Page, imagePath = uniqueImage().path): Promise<void> {
  await uploadImages(page, [imagePath]);
  await expect(uploadPage(page).metadataEditor).toBeVisible();
}

Given('an uploaded image is shown in the metadata editor', async ({ page }) => {
  await uploadAndOpenEditor(page);
});

Given('an uploaded image with no description', async ({ page }) => {
  await uploadAndOpenEditor(page);
});

Given('an uploaded image with the following embedded metadata:', async ({ page, testContext }, table: DataTable) => {
  testContext.upload.expectedMetadata = Object.fromEntries(table.hashes().map((row) => [row.field, row.value]));
  await uploadAndOpenEditor(page, uniqueImage(testImages.withMetadata).path);
});

Given('an uploaded image that already has usage instructions', async ({ page }) => {
  await uploadAndOpenEditor(page, uniqueImage(testImages.agency).path);
});

When('I view the metadata editor for an image I did not upload', async ({ page, testContext }) => {
  await uploadAndOpenEditor(page, testContext.upload.uploadedImagePath!);
});
