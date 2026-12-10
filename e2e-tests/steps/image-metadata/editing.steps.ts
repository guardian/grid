/** Steps for editing an image's metadata in the single image view. */
import type { Page } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import {
  cancelButton,
  editorInput,
  enterValue,
  expectStoredMetadata,
  fieldNamed,
  imageMetadata,
  listItem,
  saveButton,
  startEditing,
} from './helpers.ts';
import type { MetadataField } from './helpers.ts';

const theImageId = (testContext: TestContext): string => {
  expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
  return testContext.imageId!;
};

/** Save the open editor, and wait for it to close once Kahuna has saved the change. */
async function save(page: Page): Promise<void> {
  const button = saveButton(page);
  await button.click();
  await expect(button).toBeHidden();
}

When('I change the {metadataField} to {string}', async ({ page, testContext }, field: MetadataField, value: string) => {
  await enterValue(page, field, value);
  await save(page);
  testContext.imageMetadata.lastChange = { field, value };
});

Given(
  'I have started changing the {metadataField} to {string}',
  async ({ page }, field: MetadataField, value: string) => {
    await enterValue(page, field, value);
  },
);

When('I cancel the edit', async ({ page }) => {
  await cancelButton(page).click();
});

Then(
  "the image's {metadataField} is/are saved as {string}",
  async ({ page, testContext }, field: MetadataField, value: string) => {
    const [key] = field.keys;
    await expectStoredMetadata(page, theImageId(testContext), `the image's ${field.name}`, (metadata) => {
      expect(metadata[key]).toEqual(field.list ? [value] : value);
    });
  },
);

Then("the image's date taken is saved", async ({ page, testContext }) => {
  const { lastChange } = testContext.imageMetadata;
  expect(lastChange?.field.name, 'the date taken was not changed by an earlier step').toBe('date taken');
  // The editor takes a local time, and the run's time zone is UTC (see playwright.config.ts).
  const expected = new Date(lastChange!.value).getTime();
  await expectStoredMetadata(page, theImageId(testContext), "the image's date taken", (metadata) => {
    expect(new Date(metadata.dateTaken as string).getTime()).toBe(expected);
  });
});

Then('no metadata change is saved', async ({ metadataSaves }) => {
  metadataSaves.expectNone();
});

When('I start editing the credit and type {string}', async ({ page }, text: string) => {
  await startEditing(page, fieldNamed('credit'));
  const input = editorInput(page, 'Credit');
  // The editor opens with the image's credit, which a user replaces.
  await input.clear();
  // Type (not fill) so the typeahead looks up suggestions as the user types.
  await input.pressSequentially(text);
});

Then('I am offered {string} and {string} as suggestions', async ({ page }, first: string, second: string) => {
  for (const name of [first, second]) {
    await expect(imageMetadata(page).getByRole('option', { name, exact: true })).toBeVisible();
  }
});

Then('I am offered no more than {int} suggestions', async ({ page }, most: number) => {
  const options = imageMetadata(page).getByRole('option');
  await expect(options.first()).toBeVisible();
  expect(await options.count()).toBeLessThanOrEqual(most);
});

// Location

When('I start editing the location', async ({ page }) => {
  await startEditing(page, fieldNamed('location'));
});

Then(
  'I see {string}, {string}, {string} and {string} inputs',
  async ({ page }, a: string, b: string, c: string, d: string) => {
    for (const label of [a, b, c, d]) {
      await expect(editorInput(page, label), `the ${label} input`).toBeVisible();
    }
  },
);

Then('I see {string} and {string} buttons', async ({ page }, first: string, second: string) => {
  for (const name of [first, second]) {
    await expect(imageMetadata(page).getByRole('button', { name })).toBeVisible();
  }
});

Then('the location summary is hidden', async ({ page }) => {
  await expect(imageMetadata(page).locator('dt', { hasText: /^\s*Location\s*$/ })).toBeHidden();
});

async function enterLocationPart(page: Page, part: MetadataField, value: string): Promise<void> {
  await startEditing(page, fieldNamed('location'));
  await editorInput(page, part.formLabel!).fill(value);
}

When(
  'I change the location {metadataField} to {string} and save',
  async ({ page, testContext }, part: MetadataField, value: string) => {
    await enterLocationPart(page, part, value);
    await save(page);
    testContext.imageMetadata.lastChange = { field: part, value };
  },
);

Given(
  'I have started changing the location {metadataField} to {string}',
  async ({ page }, part: MetadataField, value: string) => {
    await enterLocationPart(page, part, value);
  },
);

Then(
  "the image's location is saved with the {metadataField} {string}",
  async ({ page, testContext }, part: MetadataField, value: string) => {
    const [key] = part.keys;
    await expectStoredMetadata(page, theImageId(testContext), `the image's ${part.name}`, (metadata) => {
      expect(metadata[key]).toBe(value);
    });
  },
);

// People

When('I add the person {string}', async ({ page }, name: string) => {
  await imageMetadata(page).getByRole('button', { name: 'Add people to image', exact: true }).click();
  await editorInput(page, 'People').fill(name);
  await save(page);
});

When('I remove the person {string}', async ({ page }, name: string) => {
  const person = fieldNamed('person');
  await listItem(page, person, name).getByRole('button', { name: 'Remove person', exact: true }).click();
});
