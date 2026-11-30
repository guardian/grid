import * as path from 'node:path';
import { Given, Then, When, expect } from '../setup.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { openUploadPageAs } from '../common.steps.ts';
import { expectInUploadHistory } from '../utils/api/media-api.assertions.ts';
import { PAST_UPLOADS, holdPastUploads, uniqueImage, uploadPage } from './setup.ts';

const LOADING_MESSAGE = 'Loading…';

When('my past uploads have not yet loaded', async ({ page, heldRequests }) => {
  await holdPastUploads(heldRequests);
  await page.reload();
});

Then('I should see a loading message', async ({ page, heldRequests }) => {
  const loading = uploadPage(page).pastUploads.getByText(LOADING_MESSAGE);
  await expect(loading).toBeVisible();
  heldRequests.release(PAST_UPLOADS);
  await expect(loading).toBeHidden();
});

Given('I have never uploaded an image', async ({ page }) => {
  // Other accounts gain history from uploads or seeded fixtures; this one never uploads.
  await openUploadPageAs(page, TEST_ACCOUNTS.noHistory);
});

Given('I have uploaded images before', async ({ page, testContext }) => {
  const image = uniqueImage();
  testContext.upload.uploadedImagePath = image.path;
  await uploadPage(page).fileInput.setInputFiles(image.path);
  await expect(uploadPage(page).metadataEditor).toBeVisible();

  await expectInUploadHistory(page, image.path, TEST_ACCOUNTS.fullAccess);
  // Past uploads are only fetched when the page loads.
  await page.reload();
});

When('my past uploads load', async ({ page }) => {
  const { pastUploads } = uploadPage(page);
  await expect(pastUploads).toBeVisible();
  await expect(pastUploads.getByText(LOADING_MESSAGE)).toBeHidden();
});

Then("I should see a message that I haven't uploaded anything yet", async ({ page }) => {
  await expect(
    uploadPage(page).pastUploads.getByText('You haven’t uploaded anything yet.'),
  ).toBeVisible();
});

Then('I should see each of my past uploaded images', async ({ page, testContext }) => {
  const fileName = path.basename(testContext.upload.uploadedImagePath!);
  await expect(uploadPage(page).pastUpload(fileName)).toBeVisible();
});

Then('I should be able to delete an image I am permitted to delete', async ({ page, testContext }) => {
  const pastUpload = uploadPage(page).pastUpload(path.basename(testContext.upload.uploadedImagePath!));
  const remove = pastUpload.getByRole('button', { name: 'Delete image' });
  await remove.click(); // arms the confirm
  await remove.click(); // confirms
  await expect(pastUpload).toBeHidden();
});

Given('a past uploaded image is listed', async ({ page, testContext }) => {
  const image = uniqueImage();
  testContext.upload.uploadedImagePath = image.path;
  await uploadPage(page).fileInput.setInputFiles(image.path);
  await expect(uploadPage(page).metadataEditor).toBeVisible();

  await expectInUploadHistory(page, image.path, TEST_ACCOUNTS.fullAccess);
  // Past uploads are only fetched when the page loads.
  await page.reload();
  const pastUpload = uploadPage(page).pastUpload(path.basename(image.path));
  await expect(pastUpload).toBeVisible();
  testContext.upload.deleteButton = pastUpload.getByRole('button', { name: 'Delete image' });
});
