import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import * as upstream from '../../../../../e2e-tests/steps/upload/helpers.ts';
import { openUploadPageAs } from '../../../../../e2e-tests/steps/common.steps.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { kupuaUploadRows, uploadKupuaImages } from '../../../lib/upload.ts';

export * from '../../../../../e2e-tests/steps/upload/helpers.ts';

export const metadataFields = (scope: Locator) => ({
  ...upstream.metadataFields(scope),
  credit: scope.getByRole('combobox', { name: 'Credit', exact: true }),
});

export const uploadPage = (page: Page) => {
  const metadataEditor = () => kupuaUploadRows(page);
  // Getters, so a scenario that has not uploaded yet can still use the rest of the page.
  return {
    ...upstream.uploadPage(page),
    get metadataEditor() { return metadataEditor(); },
    get metadataField() { return metadataFields(metadataEditor()); },
    get creditSuggestions() { return metadataEditor().getByRole('option'); },
  };
};

export const nthUpload = (page: Page, index: number) => kupuaUploadRows(page).nth(index);

export async function batchJobs(page: Page): Promise<Locator[]> {
  const jobs = kupuaUploadRows(page);
  await expect(jobs).toHaveCount(upstream.BATCH_SIZE);
  return jobs.all();
}

export async function uploadImages(page: Page, paths: string[]): Promise<string[]> {
  return uploadKupuaImages(page, paths);
}

export async function uploadAsAnotherUser(page: Page, path: string): Promise<void> {
  await openUploadPageAs(page, TEST_ACCOUNTS.fullAccess);
  await uploadImages(page, [path]);
  await openUploadPageAs(page, TEST_ACCOUNTS.restricted);
}
