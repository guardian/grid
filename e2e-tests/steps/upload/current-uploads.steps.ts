import * as path from 'node:path';
import type { Page } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { openUploadPageAs } from '../common.steps.ts';
import { expectNoDeletePermission } from '../utils/api/media-api.assertions.ts';
import {
  failDelete,
  failIngest,
  filesToUpload,
  gifImage,
  holdIngest,
  testImages,
  uniqueImage,
  uploadPage,
} from './setup.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
const { fileName: uploadingFile } = testImages.smaller;

Given('I have several uploads in progress', async ({ page }) => {
  await holdIngest(page);
  await uploadPage(page).fileInput.setInputFiles(filesToUpload.map(({ path }) => path));
  for (const { fileName } of filesToUpload) {
    await expect(uploadPage(page).job(fileName)).toBeVisible();
  }
});

Given('a file is uploading', async ({ page }) => {
  await holdIngest(page);
  await uploadPage(page).fileInput.setInputFiles(testImages.smaller.path);
  await expect(uploadPage(page).job(uploadingFile)).toBeVisible();
});

Given('an upload has failed', async ({ page }) => {
  await failIngest(page);
  await uploadPage(page).fileInput.setInputFiles(testImages.smaller.path);
});

Given('an upload has completed', async ({ page }) => {
  await uploadPage(page).fileInput.setInputFiles(testImages.smaller.path);
});

Given('an uploaded image has no description', async ({ page, testContext }) => {
  // The fixture carries no embedded description, so the app falls back to the file name.
  const image = uniqueImage();
  testContext.upload.uploadedImagePath = image.path;
  await uploadPage(page).fileInput.setInputFiles(image.path);
});

When('the upload completes', async ({ page }) => {
  await expect(uploadPage(page).metadataEditor).toBeVisible();
});

Then('the description should default to the file name without its extension', async ({ page, testContext }) => {
  const fileName = path.basename(testContext.upload.uploadedImagePath!);
  const expected = fileName.substring(0, fileName.lastIndexOf('.')).replace(/_/g, ' ');
  await expect(uploadPage(page).metadataField.description).toHaveValue(expected);
});

Given('an uploaded image is shown in my current uploads', async ({ page, testContext }) => {
  // A unique image so deleting it can't affect other scenarios or re-runs.
  await uploadPage(page).fileInput.setInputFiles(uniqueImage().path);
  await expect(uploadPage(page).deleteJobButton).toBeVisible();
  testContext.upload.deleteButton = uploadPage(page).deleteJobButton;
});

When('I view my current uploads', async ({ page }) => {
  await expect(uploadPage(page).currentUploads).toBeVisible();
});

Then('I should see a count of how many uploads remain', async ({ page }) => {
  await expect(uploadPage(page).currentUploads).toContainText(`${filesToUpload.length} remaining`);
});

Then('I should see a preview thumbnail with the file name and size', async ({ page }) => {
  const job = uploadPage(page).job(uploadingFile);
  await expect(job.locator('img.preview__image')).toBeVisible();
  await expect(job).toContainText(uploadingFile);
  await expect(job).toContainText(/\d+(\.\d+)?\s*(Bytes|KB|MB)/);
});

Then("I should see the job's status", async ({ page }) => {
  await expect(uploadPage(page).jobStatus(uploadingFile)).toBeVisible();
});

Then('the job should be marked as an upload error with the error message', async ({ page }) => {
  await expect(uploadPage(page).jobStatus(uploadingFile)).toContainText('upload error');
});

When('I upload a file that is not a JPG, PNG or TIFF', async ({ page, testContext }) => {
  const gif = gifImage();
  testContext.upload.uploadedImagePath = gif.path;
  await setTestClientConfig(page, {
    shouldUploadStraightToBucket: false,
  });
  await uploadPage(page).fileInput.setInputFiles(gif.path);
});

Then(
  'the job should show an error explaining only JPG, PNG and TIFF are supported',
  async ({ page, testContext }) => {
    const systemName = await page.evaluate(() => window._clientConfig.systemName);
    const capitalised = systemName.charAt(0).toUpperCase() + systemName.slice(1);
    const status = uploadPage(page).jobStatus(path.basename(testContext.upload.uploadedImagePath!));

    await expect(status).toContainText('upload error');
    await expect(status).toContainText(
      `${capitalised} only supports JPG, PNG and TIFF images. Please convert the image and try again.`,
    );
  },
);

Then('I should be able to remove the failed job after confirming', async ({ page }) => {
  const job = uploadPage(page).job(uploadingFile);
  const remove = job.getByRole('button', { name: 'Delete image' });
  await remove.click(); // arms the confirm
  await remove.click(); // confirms
  await expect(job).toBeHidden();
});

Then('the job should switch to the image metadata editor', async ({ page }) => {
  await expect(uploadPage(page).metadataEditor).toBeVisible();
});

When('the image is deleted using the delete button at the bottom of the job form', async ({ page }) => {
  const remove = uploadPage(page).deleteJobButton;
  await remove.click();
  await remove.click();
});

Then('it should be removed from my current uploads', async ({ page }) => {
  // It was the only current upload, so the section drops out entirely when it goes.
  await expect(uploadPage(page).currentUploads).toBeHidden();
});

Given('an image is uploaded', async ({ page, testContext }) => {
  const image = uniqueImage();
  testContext.upload.uploadedImagePath = image.path;
  await uploadPage(page).fileInput.setInputFiles(image.path);
  await expect(uploadPage(page).deleteJobButton).toBeVisible();
});

async function deleteCurrentUpload(page: Page): Promise<void> {
  const remove = uploadPage(page).deleteJobButton;
  await remove.click();
  await remove.click();
  // The section clears only once the soft-delete is committed (the app polls for it), so
  // waiting for it to disappear guarantees the re-upload below sees the image as deleted.
  await expect(uploadPage(page).currentUploads).toBeHidden();
}

Given('then deleted using the delete button at the bottom of the job form', async ({ page }) => {
  await deleteCurrentUpload(page);
});

Given('the same image is uploaded again', async ({ page, testContext }) => {
  await uploadPage(page).fileInput.setInputFiles(testContext.upload.uploadedImagePath!);
});

Given('I have delete permission', async () => {
  // Precondition satisfied by the default e2e permissions (delete_image is granted).
});

Then('it should be present in (my )current uploads', async ({ page }) => {
  await expect(uploadPage(page).metadataEditor).toBeVisible();
});

Given('an image is uploaded by a user that is not me', async ({ page, testContext }) => {
  // Uploaded as the full-access account; the scenario switches to the restricted one after.
  const image = uniqueImage();
  testContext.upload.uploadedImagePath = image.path;
  await uploadPage(page).fileInput.setInputFiles(image.path);
  await expect(uploadPage(page).deleteJobButton).toBeVisible();
});

Given('then deleted', async ({ page }) => {
  await deleteCurrentUpload(page);
});

Given('the same image is uploaded again by me', async ({ page, testContext }) => {
  await openUploadPageAs(page, TEST_ACCOUNTS.restricted);
  await uploadPage(page).fileInput.setInputFiles(testContext.upload.uploadedImagePath!);
});

Given('I do not have delete permissions', async ({ page, testContext }) => {
  await expectNoDeletePermission(page, testContext.upload.uploadedImagePath!, TEST_ACCOUNTS.fullAccess);
});

Then('I should see the undelete button', async ({ page }) => {
  await expect(uploadPage(page).undeleteJobButton).toBeVisible();
});

Then('the undelete button is disabled', async ({ page }) => {
  await expect(uploadPage(page).undeleteJobButton).toBeDisabled();
});

Then(
  'there should be a message indicating that I do not have permission to undelete',
  async ({ page }) => {
    const { deletionStatus, undeleteJobButton } = uploadPage(page);
    const message = 'Only the uploader or a user with delete permission can';
    await expect(deletionStatus).toContainText(message);
    await expect(undeleteJobButton).toHaveAccessibleDescription(new RegExp(message));
  },
);

Then('I should be able to undelete it', async ({ page }) => {
  const undelete = uploadPage(page).undeleteJobButton;
  await expect(undelete).toBeVisible();
  await undelete.click();
  await expect(undelete).toBeHidden();
});

When('deleting the image fails', async ({ page, testContext }) => {
  await failDelete(page);
  // The delete control is chosen by whichever Given set up the image under test.
  const remove = testContext.upload.deleteButton!;
  await remove.click(); // arms the confirm
  await remove.click(); // confirms
});

Then('I should see an alert explaining the deletion failed', async ({ dialogs }) => {
  await dialogs.expect('Failed to delete image');
});
