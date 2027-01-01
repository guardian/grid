import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import { searchLink as originalSearchLink } from '../../../../../e2e-tests/steps/image-metadata/helpers.ts';
import type { MetadataField } from '../../../../../e2e-tests/steps/image-metadata/helpers.ts';
import { fieldHeadingIn, fieldValueIn } from '../../../../../e2e-tests/steps/utils/fields.ts';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';
import { pillField, searchPill } from '../../../lib/pills.ts';

export * from '../../../../../e2e-tests/steps/image-metadata/helpers.ts';

const panel = (scope: Page | Locator) => 'page' in scope ? scope : kupuaImageMetadataPanel(scope);

export const imageMetadata = (scope: Page | Locator) => panel(scope);

export const fieldHeading = (scope: Page | Locator, label: string) => fieldHeadingIn(panel(scope), label);

export const fieldValue = (scope: Page | Locator, label: string) => fieldValueIn(panel(scope), label);

export const searchLink = (scope: Page | Locator, field: MetadataField, value: string) => {
  const label = field.label ?? ({ person: 'People', keyword: 'Keywords', subject: 'Subjects' } as Record<string, string>)[field.name];
  return field.list && label ? searchPill(pillField(panel(scope), label), value) : originalSearchLink(scope, field, value);
};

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
  panel(scope).getByRole('button', { name: editButtonName(field), exact: true, includeHidden: true });

// The functions below copy upstream bodies, which would otherwise call upstream's locators.

export async function revealEditButton(scope: Page | Locator, field: MetadataField): Promise<void> {
  await fieldHeading(scope, field.label!).locator('..').hover();
}

export async function startEditing(scope: Page | Locator, field: MetadataField): Promise<void> {
  await revealEditButton(scope, field);
  await editButton(scope, field).click();
}

export const editorInput = (scope: Page | Locator, label: string) => fieldValue(scope, label).locator('input');

export async function enterValue(scope: Page | Locator, field: MetadataField, value: string): Promise<void> {
  await startEditing(scope, field);
  if (field.name === 'date taken') {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
    if (!match) throw new Error(`Expected a local date and minute, got "${value}"`);
    const group = panel(scope).getByRole('group', { name: 'Taken on', exact: true });
    for (const [label, part] of [['Day', match[3]], ['Month', match[2]], ['Year', match[1]], ['Hours', match[4]], ['Minutes', match[5]], ['Seconds', '00']]) {
      await group.getByRole('textbox', { name: label, exact: true }).fill(part);
    }
    return;
  }
  const input = editorInput(scope, field.label!);
  await expect(input).toBeFocused();
  await input.fill(value);
  await expect(input).toHaveValue(value);
}
