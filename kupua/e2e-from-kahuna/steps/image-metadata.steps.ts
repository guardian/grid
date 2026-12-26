import type { Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../e2e-tests/steps/setup.ts';
import {
  cancelButton,
  editorInput,
  enterValue,
  expectSectionShown,
  fieldNamed,
  imageMetadata,
  saveButton,
  startEditing,
} from '../../../e2e-tests/steps/image-metadata/helpers.ts';
import type { MetadataField } from '../../../e2e-tests/steps/image-metadata/helpers.ts';
import { Then, When } from '../lib/bdd.ts';
import { kupuaImageMetadataPanel } from '../lib/panel.ts';

// Private upstream, so the two steps using it are repeated here.
const addPersonButton = (page: Page) =>
  kupuaImageMetadataPanel(page).getByRole('button', { name: 'Add person', exact: true, includeHidden: true });

Then('I can add people to the image', async ({ page }) => {
  await expect(addPersonButton(page)).toBeVisible();
});

Then('I cannot add people to the image', async ({ page }) => {
  await expectSectionShown(page);
  await expect(addPersonButton(page)).toHaveCount(0);
});

// Kupua's in-place text editors say "Commit <label>" and "Cancel <label>".
const editorAction = (page: Page, verb: 'Commit' | 'Cancel') =>
  kupuaImageMetadataPanel(page).getByRole('button', { name: new RegExp(`^${verb} (By|Credit|Copyright)$`) });

async function save(page: Page): Promise<void> {
  const button = editorAction(page, 'Commit').or(saveButton(page));
  await button.click();
  await expect(button).toBeHidden();
}

async function changeField(page: Page, testContext: TestContext, field: MetadataField, value: string): Promise<void> {
  await save(page);
  testContext.imageMetadata.lastChange = { field, value };
}

When('I change the {metadataField} to {string}', async ({ page, testContext }, field: MetadataField, value: string) => {
  await enterValue(page, field, value);
  await changeField(page, testContext, field, value);
});

When(
  'I change the location {metadataField} to {string} and save',
  async ({ page, testContext }, part: MetadataField, value: string) => {
    await startEditing(page, fieldNamed('location'));
    await editorInput(page, part.formLabel!).fill(value);
    await changeField(page, testContext, part, value);
  },
);

When('I add the person {string}', async ({ page }, name: string) => {
  await imageMetadata(page).getByRole('button', { name: 'Add people to image', exact: true }).click();
  await editorInput(page, 'People').fill(name);
  await save(page);
});

When('I cancel the edit', async ({ page }) => {
  await editorAction(page, 'Cancel').or(cancelButton(page)).click();
});
