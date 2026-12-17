/** Steps for the keywords of uploads on the upload page, including applying them to all current uploads. */
import type { Page } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import { nthUpload, removeAllPrompt, uniqueImage, uploadImages, uploadedImageIds } from '../upload/helpers.ts';
import {
  REMOVE_ALL_KEYWORDS_PROMPT,
  addUploadKeywords,
  addUploadKeywordsButton,
  applyKeywordsToAllUploadsButton,
  cancelUploadKeywordButton,
  expectKeywordsSaved,
  expectOnlyUploadKeywordsShown,
  openUploadKeywordForm,
  removeUploadKeywordButton,
  saveUploadKeywordButton,
  servedKeywords,
  uploadKeywordField,
  uploadKeywordLink,
  uploadKeywordLinks,
  uploadKeywords,
} from './helpers.ts';

const nthUploadKeywords = (page: Page, index: number) => uploadKeywords(nthUpload(page, index));

/** Both of a scenario's current uploads, in page order. */
const BOTH = [0, 1];

/** Add `keywords` to the nth upload, and wait for them to be shown and saved. */
async function giveUploadKeywords(page: Page, uploadedIds: string[], index: number, keywords: string[]): Promise<void> {
  const field = nthUploadKeywords(page, index);
  await addUploadKeywords(field, keywords.join(', '));
  await expectOnlyUploadKeywordsShown(field, keywords);
  await expectKeywordsSaved(page, [uploadedIds[index]], keywords);
}

// ---------------------------------------------------------------------------
// Uploads with keywords
// ---------------------------------------------------------------------------

Given(
  'I have uploaded 1 image with the keyword(s) {quotedList}',
  async ({ page, testContext }, keywords: string[]) => {
    testContext.uploadedImageIds = await uploadImages(page, [uniqueImage().path]);
    await giveUploadKeywords(page, testContext.uploadedImageIds, 0, keywords);
  },
);

// The Grid identifies an image by its bytes, so this is the image a later upload of the same
// file brings back.
Given(
  'an image I uploaded earlier has the keyword(s) {quotedList}',
  async ({ page, testContext }, keywords: string[]) => {
    const { path } = uniqueImage();
    const ids = await uploadImages(page, [path]);
    await giveUploadKeywords(page, ids, 0, keywords);
    testContext.upload.uploadedImagePath = path;
  },
);

Given(
  'the {uploadOrdinal} upload has the keyword(s) {quotedList}',
  async ({ page, testContext }, index: number, keywords: string[]) => {
    await giveUploadKeywords(page, uploadedImageIds(testContext), index, keywords);
  },
);

Given('both uploads have the keyword(s) {quotedList}', async ({ page, testContext }, keywords: string[]) => {
  for (const index of BOTH) await giveUploadKeywords(page, uploadedImageIds(testContext), index, keywords);
});

// ---------------------------------------------------------------------------
// The add keywords form
// ---------------------------------------------------------------------------

When('I( have) choose/chosen to add keywords to the upload', async ({ page }) => {
  await openUploadKeywordForm(nthUploadKeywords(page, 0));
});

Then('I am offered to add keywords to the upload', async ({ page }) => {
  const field = nthUploadKeywords(page, 0);
  await expect(addUploadKeywordsButton(field)).toBeVisible();
  await expect(uploadKeywordField(field)).toBeHidden();
});

Then("the upload's keyword field has the placeholder {string}", async ({ page }, placeholder: string) => {
  await expect(nthUploadKeywords(page, 0).getByPlaceholder(placeholder, { exact: true })).toBeVisible();
});

When('I add the keyword text {string} to the upload', async ({ page }, text: string) => {
  await addUploadKeywords(nthUploadKeywords(page, 0), text);
});

// The field is required, so the browser will not submit the form while it is empty.
When("I save the upload's keyword editor without entering a keyword", async ({ page }) => {
  const field = nthUploadKeywords(page, 0);
  await expect(uploadKeywordField(field)).toHaveValue('');
  await saveUploadKeywordButton(field).click();
});

Then("the upload's keyword editor is still open", async ({ page }) => {
  await expect(uploadKeywordField(nthUploadKeywords(page, 0))).toBeVisible();
});

// The upload page saves each upload's own metadata, such as its description, as it finishes,
// so check only for saves that change keywords.
Then('no keyword change is saved', async ({ metadataSaves }) => {
  await metadataSaves.expectNoneSentOf('keywords');
});

When("I enter {string} and cancel the upload's keyword editor", async ({ page }, text: string) => {
  const field = nthUploadKeywords(page, 0);
  await uploadKeywordField(field).fill(text);
  await cancelUploadKeywordButton(field).click();
});

// ---------------------------------------------------------------------------
// What an upload shows, and following and removing its keywords
// ---------------------------------------------------------------------------

Then('the upload shows the keyword(s) {quotedList}', async ({ page }, keywords: string[]) => {
  await expectOnlyUploadKeywordsShown(nthUploadKeywords(page, 0), keywords);
});

Then(
  'the {uploadOrdinal} upload shows the keyword(s) {quotedList}',
  async ({ page }, index: number, keywords: string[]) => {
    await expectOnlyUploadKeywordsShown(nthUploadKeywords(page, index), keywords);
  },
);

Then('the upload shows no keywords', async ({ page }) => {
  const field = nthUploadKeywords(page, 0);
  await expect(addUploadKeywordsButton(field)).toBeVisible();
  await expect(uploadKeywordLinks(field)).toHaveCount(0);
});

When('I follow the {string} keyword link on the upload', async ({ page }, keyword: string) => {
  await uploadKeywordLink(nthUploadKeywords(page, 0), keyword).click();
});

async function removeUploadKeyword(page: Page, uploadedIds: string[], index: number, keyword: string): Promise<void> {
  const field = nthUploadKeywords(page, index);
  await removeUploadKeywordButton(field, keyword).click();
  await expect(uploadKeywordLink(field, keyword)).toBeHidden();
  const id = uploadedIds[index];
  await expect.poll(() => servedKeywords(page, id), { message: `the keywords media-api serves for ${id}` }).not.toContain(keyword);
}

When('I remove the keyword {string} from the upload', async ({ page, testContext }, keyword: string) => {
  await removeUploadKeyword(page, uploadedImageIds(testContext), 0, keyword);
});

Given(
  'I have removed the keyword {string} from the {uploadOrdinal} upload',
  async ({ page, testContext }, keyword: string, index: number) => {
    await removeUploadKeyword(page, uploadedImageIds(testContext), index, keyword);
  },
);

// ---------------------------------------------------------------------------
// Applying to all current uploads
// ---------------------------------------------------------------------------

When(
  "I( have) apply/applied the {uploadOrdinal} upload's keywords to all current uploads",
  async ({ page }, index: number) => {
    await applyKeywordsToAllUploadsButton(nthUpload(page, index)).click();
  },
);

Then('I am not offered to apply the keywords to all current uploads', async ({ page }) => {
  const upload = nthUpload(page, 0);
  await expect(addUploadKeywordsButton(uploadKeywords(upload))).toBeVisible();
  await expect(applyKeywordsToAllUploadsButton(upload)).toHaveCount(0);
});

Then('I am offered to apply the keywords to all current uploads again', async ({ page }) => {
  const upload = nthUpload(page, 0);
  await expect(applyKeywordsToAllUploadsButton(upload)).toBeVisible();
  await expect(removeAllPrompt(upload, REMOVE_ALL_KEYWORDS_PROMPT)).toBeHidden();
});

When('I confirm removing all keywords in the job', async ({ page }) => {
  await removeAllPrompt(nthUpload(page, 0), REMOVE_ALL_KEYWORDS_PROMPT).click();
});

Then('neither uploaded image has any keywords', async ({ page, testContext }) => {
  for (const index of BOTH) await expect(uploadKeywordLinks(nthUploadKeywords(page, index))).toHaveCount(0);
  await expectKeywordsSaved(page, uploadedImageIds(testContext), []);
});
