/** Upload keyword steps. Kupua shows keywords as pills that search, not links. */
import type { Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import { nthUpload, uniqueImage, uploadImages, uploadedImageIds } from '../../../e2e-tests/steps/upload/helpers.ts';
import {
  addUploadKeywords,
  addUploadKeywordsButton,
  applyKeywordsToAllUploadsButton,
  expectKeywordsSaved,
  removeUploadKeywordButton,
  servedKeywords,
  uploadKeywordLink,
  uploadKeywordLinks,
  uploadKeywords,
} from '../../../e2e-tests/steps/keywords/helpers.ts';
import { Given, Then, When } from '../lib/bdd.ts';
import { expectNoSearchPills, expectSearchPillValues, uploadPill } from '../lib/pills.ts';
import { waitForSingleUploadAuthority } from '../lib/upload.ts';

const nthUploadKeywords = (page: Page, index: number) => uploadKeywords(nthUpload(page, index));
const BOTH = [0, 1];

async function giveUploadKeywords(page: Page, uploadedIds: string[], index: number, keywords: string[]): Promise<void> {
  const field = nthUploadKeywords(page, index);
  await addUploadKeywords(field, keywords.join(', '));
  await expectSearchPillValues(field, keywords, true);
  await expectKeywordsSaved(page, [uploadedIds[index]], keywords);
}

Given(
  'I have uploaded 1 image with the keyword(s) {quotedList}',
  async ({ page, testContext }, keywords: string[]) => {
    testContext.uploadedImageIds = await uploadImages(page, [uniqueImage().path]);
    await giveUploadKeywords(page, testContext.uploadedImageIds, 0, keywords);
  },
);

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

Then('the upload shows no keywords', async ({ page }) => {
  const field = nthUploadKeywords(page, 0);
  await expect(uploadKeywordLinks(field)).toHaveCount(0);
  await expectNoSearchPills(field);
});

When('I follow the {string} keyword link on the upload', async ({ page }, keyword: string) => {
  await uploadPill(nthUploadKeywords(page, 0), keyword).click();
});

async function removeUploadKeyword(page: Page, uploadedIds: string[], index: number, keyword: string): Promise<void> {
  const field = nthUploadKeywords(page, index);
  await removeUploadKeywordButton(field, keyword).click();
  await expect(uploadKeywordLink(field, keyword)).toBeHidden();
  await expectNoSearchPills(field, keyword);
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

Then('I am not offered to apply the keywords to all current uploads', async ({ page }) => {
  const upload = nthUpload(page, 0);
  await expect(addUploadKeywordsButton(uploadKeywords(upload))).toBeVisible();
  await waitForSingleUploadAuthority(upload, addUploadKeywordsButton(uploadKeywords(upload)));
  await expect(applyKeywordsToAllUploadsButton(upload)).toHaveCount(0);
});

Then('neither uploaded image has any keywords', async ({ page, testContext }) => {
  for (const index of BOTH) {
    const field = nthUploadKeywords(page, index);
    await expect(uploadKeywordLinks(field)).toHaveCount(0);
    await expectNoSearchPills(field);
  }
  await expectKeywordsSaved(page, uploadedImageIds(testContext), []);
});
