import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import { UNKNOWN_PHOTOSHOOT, expectSectionShows as upstreamExpectSectionShows } from '../../../../../e2e-tests/steps/photoshoot/helpers.ts';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';
import { pillField } from '../../../lib/pills.ts';

export * from '../../../../../e2e-tests/steps/photoshoot/helpers.ts';

export const photoshootRegion = (scope: Page | Locator) =>
  pillField('page' in scope ? scope : kupuaImageMetadataPanel(scope), 'Photoshoot');

export const editorTextbox = (region: Locator) => region.getByRole('combobox', { name: 'Photoshoot', exact: true });
export const saveButton = (region: Locator) => region.getByRole('button', { name: 'Commit Photoshoot', exact: true });
export const cancelButton = (region: Locator) => region.getByRole('button', { name: 'Cancel Photoshoot', exact: true });

export async function openEditor(region: Locator): Promise<void> {
  await region.getByRole('button', { name: 'Edit Photoshoot', exact: true }).click();
  await expect(editorTextbox(region)).toBeFocused();
}

export async function setPhotoshoot(region: Locator, title: string): Promise<void> {
  await openEditor(region);
  await editorTextbox(region).fill(title);
  await saveButton(region).click();
}

export async function expectShownAs(region: Locator, title: string): Promise<void> {
  const value = region.getByRole('button', { name: title, exact: true });
  await expect(value).toBeVisible();
  await expect(value).toBeEnabled();
  await expect(value).toHaveAttribute('data-cql-key', 'photoshoot');
  await expect(value).toHaveAttribute('data-cql-value', title);
}

export async function expectSectionShows(region: Locator, text: string): Promise<void> {
  if (text !== UNKNOWN_PHOTOSHOOT) return upstreamExpectSectionShows(region, text);
  await expect(region.getByRole('button', { name: 'Add Photoshoot', exact: true })).toContainText('Unknown');
}

export const uploadPhotoshootField = (job: Locator) => job.getByRole('combobox', { name: 'Photoshoot', exact: true });

export async function setUploadPhotoshoot(job: Locator, title: string): Promise<void> {
  const field = uploadPhotoshootField(job);
  await expect(field).toBeEditable();
  await field.fill(title);
  await field.blur();
}