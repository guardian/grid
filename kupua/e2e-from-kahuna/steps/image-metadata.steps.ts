import type { Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../e2e-tests/steps/setup.ts';
import { infoPanel, selectedImageIds } from '../../../e2e-tests/steps/utils/search-selection.ts';
import {
  cancelButton,
  editButton,
  enterValue,
  expectSectionShown,
  expectStoredMetadata,
  fieldNamed,
  fieldWithLabel,
  revealEditButton,
  saveButton,
  startEditing,
} from '../../../e2e-tests/steps/image-metadata/helpers.ts';
import type { MetadataField } from '../../../e2e-tests/steps/image-metadata/helpers.ts';
import { Then, When } from '../lib/bdd.ts';
import { kupuaImageMetadataPanel, waitForMetadataAuthority } from '../lib/panel.ts';
import { addPill, applyPillToAll, editablePill, pillField, removePill, searchPill } from '../lib/pills.ts';

// Private upstream, so the two steps using it are repeated here.
const activeMetadataPanel = (page: Page) =>
  page.getByRole('complementary', { name: 'Image metadata', exact: true })
    .or(page.locator('body:not(:has(aside[aria-label="Image metadata"])) #section-right-metadata'));

const addPersonButton = (page: Page) =>
  activeMetadataPanel(page).getByRole('button', { name: 'Add person', exact: true, includeHidden: true });

async function waitForDeniedAuthority(page: Page, testContext: TestContext): Promise<void> {
  const ids = testContext.selectedImages?.slice(-1) ?? (testContext.imageId ? [testContext.imageId] : []);
  await waitForMetadataAuthority(page, ids);
}

Then('I can edit the {string} field', async ({ page }, label: string) => {
  const field = fieldWithLabel(label);
  const panel = activeMetadataPanel(page);
  await revealEditButton(panel, field);
  await expect(editButton(panel, field)).toBeVisible();
  await expect(editButton(panel, field)).toBeEnabled();
});

Then('I cannot edit any image metadata', async ({ page, testContext }) => {
  await waitForDeniedAuthority(page, testContext);
  const panel = activeMetadataPanel(page);
  await expectSectionShown(panel);
  for (const label of ['Taken on', 'By', 'Credit', 'Location', 'Copyright']) {
    await expect(editButton(panel, fieldWithLabel(label))).toHaveCount(0);
  }
});

Then('I can add people to the image', async ({ page }) => {
  await expect(addPersonButton(page)).toBeVisible();
  await expect(addPersonButton(page)).toBeEnabled();
});

Then('I cannot add people to the image', async ({ page, testContext }) => {
  await waitForDeniedAuthority(page, testContext);
  await expectSectionShown(activeMetadataPanel(page));
  await expect(addPersonButton(page)).toHaveCount(0);
});

// Kupua's in-place text editors say "Commit <label>" and "Cancel <label>".
const editorAction = (page: Page, verb: 'Commit' | 'Cancel') =>
  kupuaImageMetadataPanel(page).getByRole('button', { name: new RegExp(`^${verb} (Taken on|By|Credit|Copyright|Location)$`) });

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

When('I change the {metadataField} in the info panel to {string}', async ({ page }, field: MetadataField, value: string) => {
  await enterValue(infoPanel(page), field, value);
  await save(page);
});

When(
  'I change the location {metadataField} to {string} and save',
  async ({ page, testContext }, part: MetadataField, value: string) => {
    await startEditing(page, fieldNamed('location'));
    await kupuaImageMetadataPanel(page).getByLabel(part.formLabel!, { exact: true }).fill(value);
    await changeField(page, testContext, part, value);
  },
);

When('I add the person {string}', async ({ page }, name: string) => {
  await addPill(pillField(kupuaImageMetadataPanel(page), 'People'), 'person', name);
});

When('I remove the person {string}', async ({ page }, name: string) => {
  await removePill(pillField(kupuaImageMetadataPanel(page), 'People'), name).click();
});

Then('the {string} field lists only {string}', async ({ page }, label: string, value: string) => {
  const field = pillField(kupuaImageMetadataPanel(page), fieldWithLabel(label).label!);
  await expect(searchPill(field, value)).toBeVisible();
  await expect(field.locator('[data-search-pill]')).toHaveCount(1);
});

When('I choose {string} for {string} in the info panel', async ({ page }, title: string, value: string) => {
  const label = ({ 'Apply person to all': 'People', 'Apply keyword to all': 'Keywords' } as Record<string, string>)[title];
  if (!label) throw new Error(`Unsupported pill action: ${title}`);
  await applyPillToAll(pillField(infoPanel(page), label), value).click();
});

Then('{string} is shown as applying to some of the selection', async ({ page }, value: string) => {
  await expect(searchPill(pillField(infoPanel(page), 'People'), value)).toHaveAttribute('data-partial', 'true');
});

Then('there is no {string} button', async ({ page, testContext }, name: string) => {
  if (name !== 'Apply person to all') throw new Error(`Unsupported pill action: ${name}`);
  await waitForMetadataAuthority(page, selectedImageIds(testContext));
  const field = pillField(infoPanel(page), 'People');
  await expect(field.locator('[data-search-pill][data-partial="true"]')).toBeVisible();
  await expect(field.getByRole('button', { name: /^Apply .+ to all selected images$/, includeHidden: true })).toHaveCount(0);
});

Then('both images( still) have the {metadataField} {string}', async ({ page, testContext }, field: MetadataField, value: string) => {
  const [key] = field.keys;
  for (const id of selectedImageIds(testContext)) {
    await expectStoredMetadata(page, id, `the ${field.name} of ${id}`, (metadata) => {
      if (field.list) expect(metadata[key]).toContain(value);
      else expect(metadata[key]).toBe(value);
    });
  }
  if (field.list) {
    const label = ({ person: 'People', keyword: 'Keywords' } as Record<string, string>)[field.name];
    if (!label) throw new Error(`Unsupported list field: ${field.name}`);
    const pill = editablePill(pillField(infoPanel(page), label), value);
    await expect(pill).toHaveAttribute('data-coverage', 'all');
    await expect(pill.getByRole('button', { name: `Remove ${value} from all selected images`, exact: true })).toBeVisible();
    await expect(applyPillToAll(pillField(infoPanel(page), label), value)).toHaveCount(0);
  }
});

When('I cancel the edit', async ({ page }) => {
  await editorAction(page, 'Cancel').or(cancelButton(page)).click();
});
