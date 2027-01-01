/** Upload keyword steps. Kupua shows keywords as pills that search, not links. */
import type { Page, Request } from '@playwright/test';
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
const clearWatches = new WeakMap<Page, { peerId: string; keywords: string[]; writes: Request[]; listener: (request: Request) => void }>();

function isPeerMetadataWrite(request: Request, peerId: string): boolean {
  const url = new URL(request.url());
  return request.method() === 'PUT' && url.hostname.startsWith('media-metadata.') && url.pathname === `/metadata/${peerId}/metadata`;
}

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

When("I( have) apply/applied the {uploadOrdinal} upload's keywords to all current uploads", async ({ page, testContext }, index: number) => {
  const source = nthUpload(page, index);
  if (await uploadKeywordLinks(uploadKeywords(source)).count() === 0) {
    const ids = uploadedImageIds(testContext);
    expect(ids).toHaveLength(2);
    const peerId = ids[1 - index];
    const keywords = await servedKeywords(page, peerId);
    const writes: Request[] = [];
    const listener = (request: Request) => { if (isPeerMetadataWrite(request, peerId)) writes.push(request); };
    page.on('request', listener);
    clearWatches.set(page, { peerId, keywords, writes, listener });
  }
  await applyKeywordsToAllUploadsButton(source).click();
});

When('I confirm removing all keywords in the job', async ({ page }) => {
  const watch = clearWatches.get(page);
  if (!watch) throw new Error('No keyword-clear confirmation is pending');
  try {
    expect(watch.keywords.length).toBeGreaterThan(0);
    const prompt = nthUpload(page, 0).getByRole('button', { name: 'Remove ALL keywords from the 1 other image?', exact: true });
    await expect(prompt).toBeVisible();
    await expectSearchPillValues(nthUploadKeywords(page, 1), watch.keywords, true);
    expect(await servedKeywords(page, watch.peerId)).toEqual(watch.keywords);
    expect(watch.writes).toHaveLength(0);
    const response = page.waitForResponse(result => isPeerMetadataWrite(result.request(), watch.peerId));
    await prompt.click();
    const status = (await response).status();
    expect(status).toBeGreaterThanOrEqual(200);
    expect(status).toBeLessThan(300);
  } finally {
    page.off('request', watch.listener);
    clearWatches.delete(page);
  }
});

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
