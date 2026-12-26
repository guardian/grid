/**
 * Rights editor steps with Kupua's category, Supplier and Save controls. These are private
 * upstream, so each step using them is repeated here; the other surfaces behave as upstream.
 * The single image view surface itself is replaced in overlay/steps/rights-and-restrictions.
 */
import type { APIRequestContext, Locator, Page, Response } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import {
  openedImageIds,
  revealEditButton,
  rightsSurface,
  rightsSurfaceName,
} from '../../../e2e-tests/steps/rights-and-restrictions/helpers.ts';
import { usageRightsCategories } from '../../../e2e-tests/steps/utils/api/metadata-editor.ts';
import { expectEditPermissionForImage, expectNoEditPermissionForImage, expectUsageRightsCategory, expectUsageRightsSaveAccepted } from '../../../e2e-tests/steps/utils/api/media-api.ts';
import { deselectImage, selectImage } from '../../../e2e-tests/steps/utils/search-selection.ts';
import { Given, Then, When } from '../lib/bdd.ts';

const onSingleImage = (page: Page) => rightsSurfaceName(page) === 'single image view';
const rightsAndRestrictions = (page: Page) => rightsSurface(page).section(page);
const rightsEditor = (page: Page) =>
  rightsAndRestrictions(page).getByRole('form', { name: 'Image usage rights' });
const categorySelect = (page: Page) =>
  rightsEditor(page).getByRole('combobox', { name: 'Rights category', exact: true });
const selectedCategory = (page: Page) => categorySelect(page).locator('option:checked');
const saveButton = (page: Page) =>
  rightsEditor(page).getByRole('button', { name: 'Save', exact: true });

/** The category shown before the editor opened, which the editor should replace. */
const displayedCategories = new WeakMap<Page, string>();

async function openRightsEditor(page: Page): Promise<void> {
  await revealEditButton(page);
  if (onSingleImage(page)) {
    const display = rightsAndRestrictions(page).getByRole('definition');
    await expect(display).toBeVisible();
    const text = (await display.innerText()).trim();
    expect(text, 'the current category display').not.toBe('');
    displayedCategories.set(page, text);
  }
  await rightsSurface(page).editButton(page).click();
}

async function categoryCode(request: APIRequestContext, category: string): Promise<string> {
  const categories = await usageRightsCategories(request);
  return categories.find(({ name }) => name === category)?.value ?? category;
}

const REQUIRED_PROPERTY_VALUES: Record<string, Record<string, string>> = {
  'Agency - subscription': { Supplier: 'AP' },
};

const CONFIGURED_PROPERTY_VALUES: Record<string, Record<string, string>> = {
  'Agency - subscription': { Supplier: 'AP', Collection: 'News' },
  'GNM Photography': { Publication: 'Example publication', Creator: 'Example Contracted Photographer' },
  'GNM Illustration': { Publication: 'Example publication', Creator: 'Example Staff Illustrator' },
};

type PropertyControl =
  | { kind: 'radio'; group: Locator }
  | { kind: 'select' | 'text'; field: Locator; suggestions: boolean };

async function propertyControl(page: Page, property: string): Promise<PropertyControl> {
  const field = rightsEditor(page).getByLabel(property, { exact: true });
  const group = rightsEditor(page).locator('.form-property').filter({ hasText: property });
  const radios = group.getByRole('radio');
  await expect(field.or(radios).first()).toBeVisible();
  if ((await field.count()) === 0) return { kind: 'radio', group };
  const tagName = await field.evaluate((element) => element.tagName);
  const suggestions = (await field.locator('xpath=ancestor::gr-datalist[1]').count()) > 0;
  return { kind: tagName === 'SELECT' ? 'select' : 'text', field, suggestions };
}

async function setProperty(page: Page, property: string, value: string): Promise<void> {
  if (property === 'Supplier') {
    const supplier = rightsEditor(page).getByRole('combobox', { name: 'Supplier', exact: true });
    await expect(supplier).toBeVisible();
    await supplier.selectOption({ label: value });
    return;
  }
  const control = await propertyControl(page, property);
  if (control.kind === 'radio') {
    await control.group.getByRole('radio', { name: value, exact: true }).check();
  } else if (control.kind === 'select') {
    await control.field.selectOption({ label: value });
  } else if (control.suggestions) {
    await control.field.clear();
    await control.field.pressSequentially(value);
    await rightsEditor(page).getByRole('option', { name: value, exact: true }).click();
    await expect(control.field).toHaveValue(value);
  } else {
    await control.field.fill(value);
  }
}

async function selectCategory(page: Page, category: string): Promise<void> {
  await categorySelect(page).selectOption({ label: category });
}

async function saveRights(page: Page): Promise<void> {
  await expectUsageRightsSaveAccepted(page, openedImageIds(page), () => saveButton(page).click());
}

Then('the edit rights and restrictions button is {shownOrNot}', async ({ page, testContext }, shown: boolean) => {
  if (!shown && rightsSurfaceName(page) === 'search results panel') {
    const images = testContext.rightsAndRestrictions.permissionImages;
    if (!images?.length) throw new Error('No image was selected by an earlier ownership step');
    if (images.length === 2) {
      await deselectImage(page, images[1].id);
      await expectEditPermissionForImage(page, images[0].id, images[0].uploadedBy);
      await revealEditButton(page);
      await expect(rightsSurface(page).editButton(page)).toBeVisible();
      await expect(rightsSurface(page).editButton(page)).toBeEnabled();
      await selectImage(page, images[1].id);
    }
    await expect(page.getByRole('status', { name: `${images.length} selected`, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled();
    await expect(rightsAndRestrictions(page).locator('xpath=ancestor::div[@aria-busy][1]')).toHaveAttribute('aria-busy', 'false');
    await expectNoEditPermissionForImage(page, images.at(-1)!.id, images.at(-1)!.uploadedBy);
  }
  await expect(rightsAndRestrictions(page).getByRole('definition')).toContainText(/\S/);
  await revealEditButton(page);
  const button = rightsSurface(page).editButton(page);
  if (!shown) {
    await expect(button).toBeHidden();
    await expect(rightsEditor(page)).toBeHidden();
    return;
  }
  const images = testContext.rightsAndRestrictions.permissionImages;
  if (!images?.length) throw new Error('No image was selected by an earlier ownership step');
  for (const image of images) await expectEditPermissionForImage(page, image.id, image.uploadedBy);
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
});

When('I choose to edit the rights and restrictions', async ({ page }) => {
  await openRightsEditor(page);
});

Given('I have opened the rights editor', async ({ page }) => {
  await openRightsEditor(page);
  await expect(rightsEditor(page)).toBeVisible();
});

When('I save the {string} usage rights category', async ({ page }, category: string) => {
  await selectCategory(page, category);
  for (const [property, value] of Object.entries(REQUIRED_PROPERTY_VALUES[category] ?? {})) {
    await setProperty(page, property, value);
  }
  await saveRights(page);
  if (onSingleImage(page)) {
    await expectUsageRightsCategory(page, openedImageIds(page)[0], await categoryCode(page.request, category));
  }
});

When('I select the {string} usage rights category', async ({ page }, category: string) => {
  await selectCategory(page, category);
});

When('I select the {string} usage rights category and set configured fields', async ({ page, testContext }, category: string) => {
  const values = CONFIGURED_PROPERTY_VALUES[category];
  if (!values) throw new Error(`No configured property values are defined for "${category}"`);
  await selectCategory(page, category);
  for (const [property, value] of Object.entries(values)) {
    await setProperty(page, property, value);
  }
  testContext.rightsAndRestrictions.rightsProperties = values;
});

When('I set the {string} property to {string}', async ({ page }, property: string, value: string) => {
  await setProperty(page, property, value);
});

When('I save the rights', async ({ page }) => {
  await saveRights(page);
});

When('I cancel the rights editor', async ({ page }) => {
  const ids = openedImageIds(page);
  const saves: string[] = [];
  const recordSave = (response: Response) => {
    if (response.request().method() === 'PUT' && ids.some(id => new URL(response.url()).pathname === `/metadata/${id}/usage-rights`)) {
      saves.push(response.url());
    }
  };
  page.on('response', recordSave);
  try {
    await rightsEditor(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(rightsEditor(page)).toBeHidden();
  } finally {
    page.off('response', recordSave);
  }
  expect(saves, 'cancelling must not save the rights').toEqual([]);
});

Then('the rights and restrictions section shows {string}', async ({ page }, category: string) => {
  const displayed = category === 'multiple categories' ? 'Multiple categories' : category;
  await expect(rightsAndRestrictions(page).getByText(displayed, { exact: true })).toBeVisible();
});

Then('the current usage rights category display is hidden', async ({ page }) => {
  if (!onSingleImage(page)) {
    await expect(rightsAndRestrictions(page).getByRole('definition')).toHaveCount(0);
    return;
  }
  await expect(rightsEditor(page)).toBeVisible();
  const category = displayedCategories.get(page);
  if (!category) throw new Error('The category display was not recorded before editing');
  // Kupua keeps the editor inside the display, so look for the old value outside any form.
  await expect.poll(() => rightsAndRestrictions(page).evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let text = '';
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (parent && !parent.closest('form, [hidden]') && range.getClientRects().length && getComputedStyle(parent).visibility !== 'hidden') {
        text += node.textContent ?? '';
      }
    }
    return text.replace(/\s+/g, ' ').trim();
  })).not.toContain(category.replace(/\s+/g, ' '));
});

Then('Source field is {string}', async ({ page }, source: string) => {
  await openRightsEditor(page);
  await expect(rightsEditor(page).getByLabel('Source', { exact: true })).toHaveValue(source);
});

Then('the rights editor shows the {string} category', async ({ page }, category: string) => {
  await expect(selectedCategory(page)).toHaveText(category);
});

Then("the rights can't be saved", async ({ page }) => {
  await expect(saveButton(page)).toBeDisabled();
});

Then('the rights can be saved', async ({ page }) => {
  await expect(saveButton(page)).toBeEnabled();
});
