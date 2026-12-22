import type { DataTable } from 'playwright-bdd';
import type { Page } from '@playwright/test';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { E2E_UPLOAD_SUPPORT_EMAIL } from '../../setup/config.ts';
import { switchAccount } from '../utils/auth.ts';
import { expectNoUploadPermission, expectUploadPermission } from '../utils/api/media-api.ts';
import {
  batchJobs,
  filesToUpload,
  grouping,
  holdIngest,
  testImages,
  uniqueBatch,
  uploadImages,
  uploadPage,
} from './helpers.ts';
import { setTestClientConfig } from '../utils/test-config.ts';

/**
 * Upload page shell
 */

Given('I am permitted to upload images', async ({ page }) => {
  // Kahuna decides whether to show the upload tools by looking for a `loader` link on the
  // media API root, which the API only emits for users holding the upload permission.
  await expectUploadPermission(page);
});

When('the upload page loads', async ({ page }) => {
  await expect(uploadPage(page).main).toBeVisible({ timeout: 5000 });
});

Then('I should see the file upload prompt', async ({ page }) => {
  await expect(uploadPage(page).prompt).toBeVisible();
});

Then('I should see my past {int} uploads', async ({ page }, count: number) => {
  await expect(page.getByRole('region', { name: `Your past ${count} uploads` })).toBeVisible();
});

Then('the drag-and-drop uploader should be active', async ({ page }) => {
  // The dropzone overlay only renders mid-drag, so "active" means mounted and listening.
  await expect(uploadPage(page).dragAndDropUploader).toBeAttached();
});

Then('I should not see the current uploads section', async ({ page }) => {
  await expect(uploadPage(page).currentUploads).not.toBeVisible();
});

Given('I am not permitted to upload images', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.noUpload);
  await expectNoUploadPermission(page);
  // Search hides its "My recent uploads" link from this account, so deep-link instead.
  await page.goto(`${KAHUNA_APP_URL}/upload`);
});

Then('I should see a message that I am not authorised to upload images', async ({ page }) => {
  await expect(uploadPage(page).main).toContainText('You are not authorised to upload images.');
});

Then('I should see a link to email support', async ({ page }) => {
  await expect(
    uploadPage(page).main.getByRole('link', { name: 'Send an email to support' }),
  ).toHaveAttribute('href', E2E_UPLOAD_SUPPORT_EMAIL);
});

Then('I should not see the file upload prompt', async ({ page }) => {
  await expect(uploadPage(page).prompt).not.toBeVisible();
});

Then('I should not see the drag-and-drop uploader', async ({ page }) => {
  await expect(uploadPage(page).dragAndDropUploader).not.toBeAttached();
});

Given(
  'I had searched for {string} before opening the upload page',
  async ({ page, testContext }, query: string) => {
    await page.goto(`${KAHUNA_APP_URL}/search?query=${encodeURIComponent(query)}`);
    await expect(page.getByRole('main', { name: 'Image search results' })).toBeVisible();
    testContext.upload.previousSearchQuery = query;

    await page.getByRole('banner').getByRole('link', { name: 'My recent uploads' }).click();
    await page.waitForURL('**/upload');
  },
);

When('I choose {string} from the top bar', async ({ page }, label: string) => {
  await uploadPage(page).topBarLink(label).click();
});

Then('I should be taken to the image search page', async ({ page }) => {
  await expect(page).toHaveURL((url) => url.origin === KAHUNA_APP_URL && url.pathname === '/search');
});

Then('my previous search should be intact', async ({ page, testContext }) => {
  // The `search` state is a deep-state redirect, so entering it without params sends us
  // back to the `search.results` params we left behind.
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('query') === testContext.upload.previousSearchQuery,
  );
});

Given('I have an upload in progress', async ({ page }) => {
  // Hold the transfer open, otherwise the job reaches a terminal state within a second or so
  // and is no longer "in progress" by the time we assert.
  await holdIngest(page);

  await uploadPage(page).fileInput.setInputFiles(testImages.smaller.path);
  await expect(uploadPage(page).job(testImages.smaller.fileName)).toBeVisible();
});

Then('I should see my current uploads section', async ({ page }) => {
  await expect(uploadPage(page).currentUploads).toBeVisible();
});

When('I choose {string}', async ({ page }, label: string) => {
  const link = uploadPage(page).pastUploads.getByRole('link', { name: label });
  // Its href holds the signed-in user's email, which loads after the link renders.
  await expect(link).toHaveAttribute('href', /uploadedBy=[^&]+/);
  await link.click();
});

Then('I should be taken to a search filtered to images I uploaded', async ({ page }) => {
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('uploadedBy') === TEST_ACCOUNTS.fullAccess,
  );
});

When(
  'I try to navigate away from the upload page via the following buttons:',
  async ({ page, dialogs }, buttons: DataTable) => {
    for (const [label] of buttons.raw()) {
      const dialogsBefore = dialogs.messages.length;
      await uploadPage(page).leaveLink(label).click();
      await expect
        .poll(() => dialogs.messages.length, { message: label, timeout: 5_000 })
        .toBe(dialogsBefore + 1);
      // Dismissing the confirm answers "no", so each button leaves us here for the next one.
      await expect(page, label).toHaveURL(/\/upload/);
    }
  },
);

Then('I should be warned that uploads are in progress and asked to confirm', async ({ dialogs }) => {
  expect(dialogs.messages.length).toBeGreaterThan(0);
  for (const message of dialogs.messages) {
    expect(message).toBe('You have uploads in progress. Are you sure you want to leave this page?');
  }
});

/**
 * File upload prompt
 */

Then('I should see a message telling me to drag and drop or click to upload to the system', async ({ page }) => {
  const systemName = await page.evaluate(() => window._clientConfig.systemName);

  await expect(uploadPage(page).prompt).toContainText(
    `Either drag 'n drop images onto this screen or click`,
  );
  await expect(uploadPage(page).prompt).toContainText(`to get your images on ${systemName}.`);
});

Given('I have not applied any preset labels', async ({ page }) => {
  await page.evaluate(() => window.localStorage.removeItem('preset-labels'));
  await page.reload();
});

Then('I should see a suggested example label to apply to all uploads', async ({ page }) => {
  // The example label offered by the prompt comes from kahuna/public/js/strings.json.
  await expect(uploadPage(page).prompt).toContainText(`label e.g. culture`);
});

async function addPresetLabels(page: Page, labels: string[]): Promise<void> {
  const upload = uploadPage(page);
  await upload.addPresetLabelButton.click();
  // The prompt splits on commas, so several labels can go in one entry.
  await upload.newPresetLabelInput.fill(labels.join(', '));
  await upload.savePresetLabelButton.click();
  for (const label of labels) {
    await expect(upload.presetLabel(label)).toBeVisible();
  }
}

When(
  'I add a preset label via the "Add label to all uploads" button',
  async ({ page, testContext }) => {
    testContext.upload.presetLabels = ['e2e-preset-label'];
    await addPresetLabels(page, testContext.upload.presetLabels);
  },
);

When('I upload more than one image', async ({ page }) => {
  // Embedded descriptions skip the filename-description save, which races the preset labels.
  await uploadImages(page, uniqueBatch(testImages.withMetadata));
});

Then('that label should be applied to all my uploads', async ({ page, testContext }) => {
  for (const job of await batchJobs(page)) {
    for (const label of testContext.upload.presetLabels!) {
      await expect(grouping(job).getByRole('link', { name: label, exact: true })).toBeVisible();
    }
  }
});

When('I add preset label\\(s) in the prompt', async ({ page, testContext }) => {
  testContext.upload.presetLabels = ['e2e-preset-a', 'e2e-preset-b'];
  await addPresetLabels(page, testContext.upload.presetLabels);
});

Then(
  'those label\\(s) should already be selected when I reload the page',
  async ({ page, testContext }) => {
    await page.reload();
    for (const label of testContext.upload.presetLabels!) {
      await expect(uploadPage(page).presetLabel(label)).toBeVisible();
    }
  },
);

/**
 * Select-files uploader
 */

When('I click the {string} button', async ({ page, testContext }, label: string) => {
  testContext.upload.fileChooser = page.waitForEvent('filechooser');
  await uploadPage(page).uploadButton(label).click();
});

Then('the system file picker should open', async ({ testContext }) => {
  const fileChooser = await testContext.upload.fileChooser;

  expect(fileChooser?.isMultiple()).toBe(true);
});

When('I select one or more image files to upload', async ({ page }) => {
  await uploadPage(page).fileInput.setInputFiles(filesToUpload.map(({ path }) => path));
});

Then('those files should be queued for upload', async ({ page }) => {
  for (const { fileName } of filesToUpload) {
    await expect(uploadPage(page).job(fileName)).toBeVisible();
  }
});

Then('I should be taken to the upload progress view', async ({ page }) => {
  await expect(uploadPage(page).currentUploads).toBeVisible();
});

Given('an upload size limit is configured', async ({ page }) => {
  const limit = Math.round((testImages.smaller.bytes + testImages.larger.bytes) / 2);
  await setTestClientConfig(page, { maybeUploadLimitInBytes: limit });
});

When('I select a file that is larger than the size limit', async ({ page }) => {
  await uploadPage(page).fileInput.setInputFiles(filesToUpload.map(({ path }) => path));
});

Then('I should be warned that the oversized file will be skipped', async ({ dialogs }) => {
  await dialogs.expect('are above the size limit');
  expect(dialogs.messages.join('\n')).toContain(testImages.larger.fileName);
});

Then('only the files within the limit should be queued for upload', async ({ page }) => {
  await expect(uploadPage(page).job(testImages.smaller.fileName)).toBeVisible();
  await expect(uploadPage(page).job(testImages.larger.fileName)).toBeHidden();
});
