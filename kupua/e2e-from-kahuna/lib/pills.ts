import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';

export const pillField = (scope: Page | Locator, label: string) =>
  scope.getByRole('term').filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }).locator('..');

export const searchPill = (field: Locator, value: string) =>
  field.getByRole('button', { name: value, exact: true }).and(field.locator('[data-search-pill]'));

export const editablePill = (field: Locator, value: string) =>
  field.locator('[data-editable-pill]').filter({
    has: field.page().getByRole('button', { name: value, exact: true }).and(field.page().locator('[data-search-pill]')),
  });

export const applyPillToAll = (field: Locator, value: string) =>
  editablePill(field, value).getByRole('button', { name: `Apply ${value} to all selected images`, exact: true });

export const removePill = (field: Locator, value: string, multiple = false) =>
  editablePill(field, value).getByRole('button', { name: `Remove ${value}${multiple ? ' from all selected images' : ''}`, exact: true });

export async function addPill(field: Locator, noun: string, value: string): Promise<void> {
  await field.getByRole('button', { name: `Add ${noun}`, exact: true }).click();
  const input = field.getByLabel(`New ${noun}`, { exact: true });
  await input.fill(value);
  await field.getByRole('button', { name: `Commit new ${noun}`, exact: true }).click();
  await expect(input).toBeHidden();
}

export const uploadPillField = (job: Locator, field: 'labels' | 'keywords') =>
  job.locator(`[data-measured-field="${field}"]`);

export const uploadPillInput = (field: Page | Locator, noun: 'label' | 'keyword') =>
  field.getByLabel(`New ${noun}`, { exact: true });

export const uploadPillButton = (field: Page | Locator, action: 'Commit' | 'Cancel', noun: 'label' | 'keyword') =>
  field.getByRole('button', { name: `${action} new ${noun}`, exact: true });

export const uploadPill = (field: Locator, value: string) =>
  field.getByRole('button', { name: value, exact: true }).and(field.locator('button[data-search-pill]'));

export const uploadPillBatchButton = (job: Locator, field: 'labels' | 'keywords') =>
  uploadPillField(job, field).getByRole('button', { name: new RegExp(`^((Add|Apply) ${field} to|Clear ${field} on) \\d+ other images?`) });

export async function expectSearchPillValues(scope: Locator, values: readonly string[], exact = false) {
  const pills = scope.locator('[data-search-pill]');
  for (const value of values) await expect(pills.and(scope.getByText(value, { exact: true }))).toBeVisible();
  if (exact) await expect(pills).toHaveCount(values.length);
}

/** Kupua shows values as pills, not links, so an empty link list alone proves nothing. */
export async function expectNoSearchPills(scope: Locator, value?: string) {
  await expect(scope).toBeVisible();
  const pills = scope.locator('[data-search-pill]');
  await expect(value === undefined ? pills : pills.and(scope.getByText(value, { exact: true }))).toHaveCount(0);
}
