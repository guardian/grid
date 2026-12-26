import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import type { MetadataField } from '../../../../../e2e-tests/steps/image-metadata/helpers.ts';
import { fieldHeadingIn, fieldValueIn } from '../../../../../e2e-tests/steps/utils/fields.ts';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';

export * from '../../../../../e2e-tests/steps/image-metadata/helpers.ts';

export const fieldHeading = (scope: Page | Locator, label: string) => fieldHeadingIn(kupuaImageMetadataPanel(scope), label);

export const fieldValue = (scope: Page | Locator, label: string) => fieldValueIn(kupuaImageMetadataPanel(scope), label);

export async function expectSectionShown(scope: Page | Locator): Promise<void> {
  await expect(fieldHeading(scope, 'Taken on')).toBeVisible();
}

export async function expectFieldShows(scope: Page | Locator, label: string, text: string): Promise<void> {
  await expect(fieldValue(scope, label)).toHaveText(text, { useInnerText: true });
}

export async function expectFieldsShow(scope: Page | Locator, rows: string[][]): Promise<void> {
  for (const [label, text] of rows) {
    await expect.soft(fieldValue(scope, label), `the "${label}" field`).toHaveText(text, { useInnerText: true });
  }
}

/** Kupua names its edit buttons after the field's heading, e.g. "Edit By", where Kahuna says "Edit byline". */
function editButtonName(field: MetadataField): string {
  if (!field.editLabel) throw new Error(`The ${field.name} has no edit button of its own`);
  return `Edit ${field.label}`;
}

export const editButton = (scope: Page | Locator, field: MetadataField): Locator =>
  kupuaImageMetadataPanel(scope).getByRole('button', { name: editButtonName(field), exact: true, includeHidden: true });

// The functions below copy upstream bodies, which would otherwise call upstream's locators.

export async function revealEditButton(scope: Page | Locator, field: MetadataField): Promise<void> {
  await kupuaImageMetadataPanel(scope).locator('[data-metadata-field]')
    .filter({ has: scope.getByRole('term').filter({ hasText: new RegExp(`^\\s*${field.label}\\s*$`) }) })
    .hover();
}

export async function startEditing(scope: Page | Locator, field: MetadataField): Promise<void> {
  await revealEditButton(scope, field);
  await editButton(scope, field).click();
}

export const editorInput = (scope: Page | Locator, label: string) => fieldValue(scope, label).locator('input');

export async function enterValue(scope: Page | Locator, field: MetadataField, value: string): Promise<void> {
  await startEditing(scope, field);
  const input = editorInput(scope, field.label!);
  await expect(input).toBeFocused();
  await input.fill(value);
  await expect(input).toHaveValue(value);
}
