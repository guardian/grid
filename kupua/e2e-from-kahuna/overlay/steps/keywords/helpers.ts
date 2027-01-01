import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';
import { addPill, editablePill, pillField, searchPill, uploadPill, uploadPillBatchButton, uploadPillButton, uploadPillField, uploadPillInput } from '../../../lib/pills.ts';

export * from '../../../../../e2e-tests/steps/keywords/helpers.ts';

type Scope = Page | Locator;
export const keywordsRegion = (scope: Scope) => pillField('page' in scope ? scope : kupuaImageMetadataPanel(scope), 'Keywords');
export const keywordLink = (scope: Locator, keyword: string) => searchPill(scope, keyword);
export const keywordLinks = (scope: Locator) => scope.locator('[data-search-pill]');
export const keywordItem = (scope: Locator, keyword: string) => editablePill(scope, keyword);
export const addKeywordButton = (scope: Locator) => scope.getByRole('button', { name: 'Add keyword', exact: true });
export const removeKeywordButtons = (scope: Locator) => scope.getByRole('button', { name: /^Remove .+/, includeHidden: true });
export const keywordEditorField = (scope: Locator) => scope.getByLabel('New keyword', { exact: true });
export async function openKeywordEditor(region: Locator): Promise<void> {
  await addKeywordButton(region).click();
  await expect(keywordEditorField(region)).toBeVisible();
}
export async function addKeywords(region: Locator, text: string): Promise<void> {
  await addPill(region, 'keyword', text);
}
export async function expectOnlyKeywordsShown(region: Locator, keywords: string[]): Promise<void> {
  for (const keyword of keywords) await expect(keywordLink(region, keyword)).toBeVisible();
  await expect(keywordLinks(region)).toHaveCount(keywords.length);
}

export const uploadKeywords = (job: Locator) => uploadPillField(job, 'keywords');
export const uploadKeywordLink = (keywords: Locator, keyword: string) => uploadPill(keywords, keyword);
export const uploadKeywordLinks = (keywords: Locator) => keywords.locator('[data-search-pill]');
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

export async function expectOnlyUploadKeywordsShown(keywords: Locator, expected: string[]): Promise<void> {
  for (const keyword of expected) await expect(uploadKeywordLink(keywords, keyword)).toBeVisible();
  await expect(uploadKeywordLinks(keywords)).toHaveCount(expected.length);
}
