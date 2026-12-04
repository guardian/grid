/** Steps for what the "Image metadata" section shows, and which edit controls it offers. */
import type { Page } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Then, expect } from '../setup.ts';
import {
  editButton,
  expectFieldShows,
  expectFieldsShow,
  expectSectionShown,
  fieldHeading,
  fieldValue,
  fieldWithLabel,
  imageMetadata,
  listItem,
  revealEditButton,
  searchLink,
} from './helpers.ts';
import type { MetadataField } from './helpers.ts';
import { domainFieldHeading, domainFieldValue, domainModel, hideSectionButton } from '../domain-metadata/helpers.ts';

/** The fields with ✎ buttons of their own. */
const EDITABLE_FIELDS = ['Taken on', 'By', 'Credit', 'Location', 'Copyright'].map(fieldWithLabel);

const addPeopleButton = (page: Page) =>
  imageMetadata(page).getByRole('button', { name: 'Add people to image', exact: true });

async function expectCanEdit(page: Page, labels: string[]): Promise<void> {
  for (const field of labels.map(fieldWithLabel)) {
    await revealEditButton(page, field);
    await expect(editButton(page, field), `the ${field.name} edit button`).toBeVisible();
  }
}

Then('it lists {string}, {string}, {string} and {string}', async ({ page, testContext }, a: string, b: string, c: string, d: string) => {
  expect(testContext.region, 'no region was found by an earlier step').toBeDefined();
  for (const label of [a, b, c, d]) {
    await expect(fieldHeading(page, label)).toBeVisible();
  }
});

Then(
  'I can edit the {string}, {string}, {string}, {string} and {string} fields',
  async ({ page }, a: string, b: string, c: string, d: string, e: string) => {
    await expectCanEdit(page, [a, b, c, d, e]);
  },
);

Then('I can edit the {string} field', async ({ page }, label: string) => {
  await expectCanEdit(page, [label]);
});

Then('I cannot edit any image metadata', async ({ page }) => {
  await expectSectionShown(page);
  for (const field of EDITABLE_FIELDS) {
    await expect(editButton(page, field), `the ${field.name} edit button`).toHaveCount(0);
  }
});

Then('I can add people to the image', async ({ page }) => {
  await expect(addPeopleButton(page)).toBeVisible();
});

Then('I cannot add people to the image', async ({ page }) => {
  await expectSectionShown(page);
  await expect(addPeopleButton(page)).toHaveCount(0);
});

Then('the {string} field shows {string}', async ({ page, testContext }, label: string, text: string) => {
  if (testContext.domainMetadata.model) {
    await expect(domainFieldValue(page, domainModel(testContext).label, label)).toHaveText(text, { useInnerText: true });
  } else {
    await expectFieldShows(page, label, text);
  }
});

Then('the fields show:', async ({ page }, table: DataTable) => {
  await expectFieldsShow(page, table.raw());
});

Then('I see the {string} field', async ({ page, testContext }, label: string) => {
  const heading = testContext.domainMetadata.model
    ? domainFieldHeading(page, domainModel(testContext).label, label)
    : fieldHeading(page, label);
  await expect(heading).toBeVisible();
});

Then('I do not see the {string} field', async ({ page, testContext }, label: string) => {
  if (testContext.domainMetadata.model) {
    const model = domainModel(testContext).label;
    await expect(hideSectionButton(page, model)).toBeVisible();
    await expect(domainFieldHeading(page, model, label)).toHaveCount(0);
  } else {
    await expectSectionShown(page);
    await expect(fieldHeading(page, label)).toHaveCount(0);
  }
});

Then(
  'I do not see the {string}, {string}, {string} or {string} fields',
  async ({ page }, a: string, b: string, c: string, d: string) => {
    await expectSectionShown(page);
    for (const label of [a, b, c, d]) {
      await expect.soft(fieldHeading(page, label), `the "${label}" field`).toHaveCount(0);
    }
  },
);

Then('the {string} field lists {string}', async ({ page }, label: string, value: string) => {
  await expect(searchLink(page, fieldWithLabel(label), value)).toBeVisible();
});

Then('the {string} field lists {string} and {string}', async ({ page }, label: string, first: string, second: string) => {
  for (const value of [first, second]) {
    await expect(searchLink(page, fieldWithLabel(label), value)).toBeVisible();
  }
});

Then('the {string} field lists only {string}', async ({ page }, label: string, value: string) => {
  const field = fieldWithLabel(label);
  await expect(searchLink(page, field, value)).toBeVisible();
  const anyItem = new RegExp(`^Search images by .+ ${field.searchName}$`);
  await expect(fieldValue(page, label).getByRole('link', { name: anyItem })).toHaveCount(1);
});

Then('I cannot remove the {metadataField} {string}', async ({ page }, field: MetadataField, value: string) => {
  const item = listItem(page, field, value);
  await expect(item).toBeVisible();
  await expect(item.getByRole('button', { name: `Remove ${field.searchName}`, exact: true })).toHaveCount(0);
});
