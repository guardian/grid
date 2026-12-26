import type { Locator } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import { uploadPillBatchButton, uploadPillButton, uploadPillField, uploadPillInput } from '../../../lib/pills.ts';

export * from '../../../../../e2e-tests/steps/keywords/helpers.ts';

export const uploadKeywords = (job: Locator) => uploadPillField(job, 'keywords');
export const addUploadKeywordsButton = (keywords: Locator) => keywords.getByRole('button', { name: 'Add keyword', exact: true });
export const uploadKeywordField = (keywords: Locator) => uploadPillInput(keywords, 'keyword');
export const saveUploadKeywordButton = (keywords: Locator) => uploadPillButton(keywords, 'Commit', 'keyword');
export const cancelUploadKeywordButton = (keywords: Locator) => uploadPillButton(keywords, 'Cancel', 'keyword');
export const applyKeywordsToAllUploadsButton = (job: Locator) => uploadPillBatchButton(job, 'keywords');
export const removeUploadKeywordButton = (keywords: Locator, keyword: string) =>
  keywords.getByRole('button', { name: `Remove ${keyword}`, exact: true });

export async function openUploadKeywordForm(keywords: Locator): Promise<void> {
  await addUploadKeywordsButton(keywords).click();
  await expect(uploadKeywordField(keywords)).toBeFocused();
}

export async function addUploadKeywords(keywords: Locator, text: string): Promise<void> {
  await openUploadKeywordForm(keywords);
  await uploadKeywordField(keywords).fill(text);
  await saveUploadKeywordButton(keywords).click();
  await expect(uploadKeywordField(keywords)).toBeHidden();
}
