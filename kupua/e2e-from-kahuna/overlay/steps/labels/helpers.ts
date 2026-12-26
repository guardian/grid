import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';
import { uploadPillBatchButton, uploadPillButton, uploadPillField, uploadPillInput } from '../../../lib/pills.ts';

export * from '../../../../../e2e-tests/steps/labels/helpers.ts';

type Scope = Page | Locator;
const pageOf = (scope: Scope): Page => 'page' in scope ? scope.page() : scope;

export const labelsRegion = (scope: Scope) =>
  ('page' in scope ? scope : kupuaImageMetadataPanel(scope)).locator('[data-metadata-field]')
    .filter({ has: pageOf(scope).locator('dt').filter({ hasText: /^\s*Labels\s*$/ }) });
export const labelItem = (scope: Scope, label: string) =>
  scope.locator('[data-editable-pill]').filter({ has: pageOf(scope).getByText(label, { exact: true }) });
export const addLabelButton = (scope: Scope) => scope.getByRole('button', { name: 'Add label', exact: true });
export const labelField = (scope: Scope) =>
  scope.getByRole('combobox', { name: 'Add label', exact: true }).or(uploadPillInput(scope, 'label'));
export const saveLabelButton = (scope: Scope) =>
  scope.getByTitle('Save new label', { exact: true }).or(uploadPillButton(scope, 'Commit', 'label'));
export const cancelLabelButton = (scope: Scope) =>
  scope.getByTitle('Close', { exact: true }).or(uploadPillButton(scope, 'Cancel', 'label'));
export const applyLabelToAllButton = (item: Locator) => item.getByRole('button', { name: /^Apply .+ to all selected images$/ });
export const removeLabelButton = (item: Locator) => item.getByRole('button', { name: /^Remove / });
export const uploadLabels = (job: Locator) => uploadPillField(job, 'labels');
export const applyLabelsToAllUploadsButton = (job: Locator) => uploadPillBatchButton(job, 'labels');
export const removeUploadLabelButton = (job: Locator, label: string) =>
  uploadLabels(job).getByRole('button', { name: `Remove ${label}`, exact: true });
export const removeAllLabelsPrompt = (job: Locator) =>
  uploadLabels(job).getByRole('button', { name: /Remove ALL labels in job\?/ });

export async function openAddLabelForm(scope: Locator): Promise<void> {
  await scope.hover();
  await addLabelButton(scope).click();
  await expect(labelField(scope)).toBeFocused();
}

export async function addLabels(scope: Locator, labels: string): Promise<void> {
  await openAddLabelForm(scope);
  await labelField(scope).fill(labels);
  await saveLabelButton(scope).click();
  await expect(labelField(scope)).toBeHidden();
}
