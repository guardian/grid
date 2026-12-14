/** Steps for the "Image metadata" section of the search page's info panel, for several selected images. */
import type { Page } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import { Given, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { infoPanel, seedForSelection, selectedImageIds } from '../utils/search-selection.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import { escapeRegExp } from '../utils/text.ts';
import {
  LOCATION_PARTS,
  enterValue,
  expectFieldShows,
  expectFieldsShow,
  expectSectionShown,
  expectStoredMetadata,
  fieldHeading,
  fieldNamed,
  imageMetadata,
  metadataWith,
  saveButton,
  startEditing,
} from './helpers.ts';
import type { MetadataField } from './helpers.ts';

type Fixtures = { page: Page; seedImage: SeedImage; testContext: TestContext };

const plainUploadInfo = (PLAIN_IMAGE._source.uploadInfo ?? {}) as Record<string, unknown>;

/** A distinct value of `field` for each of `count` images. */
function differentValues(field: MetadataField, count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    field.name === 'date taken'
      ? new Date(Date.UTC(2020 + index, 0, 1)).toISOString()
      : `E2E ${field.name} ${index + 1}`,
  );
}

const nOf = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

async function show(fixtures: Fixtures, overridesPerImage: Partial<ImageSource>[]): Promise<void> {
  await seedForSelection(fixtures, overridesPerImage);
}

Given('{int} images are shown in search results', async ({ page, seedImage, testContext }, count: number) => {
  await show({ page, seedImage, testContext }, nOf(count, () => ({})));
});

Given(
  '{int} images with different {metadataFields} values are shown in search results',
  async ({ page, seedImage, testContext }, count: number, fields: MetadataField[]) => {
    const valuesByField = fields.map((field) => ({ field, values: differentValues(field, count) }));
    await show(
      { page, seedImage, testContext },
      nOf(count, (i) => ({
        metadata: Object.assign({}, ...valuesByField.map(({ field, values }) => metadataWith(field, values[i]))),
      })),
    );
  },
);

// One row per image, headed by the location parts; a blank cell leaves that part out.
Given(
  'images with these locations are shown in search results:',
  async ({ page, seedImage, testContext }, table: DataTable) => {
    await show(
      { page, seedImage, testContext },
      table.hashes().map((row) => {
        const location = Object.fromEntries(LOCATION_PARTS.map((p) => [p.keys[0], undefined]));
        for (const [part, value] of Object.entries(row)) {
          Object.assign(location, metadataWith(fieldNamed(part), value || undefined));
        }
        return { metadata: location };
      }),
    );
  },
);

Given(
  '{int} images uploaded by different people are shown in search results',
  async ({ page, seedImage, testContext }, count: number) => {
    await show({ page, seedImage, testContext }, nOf(count, (i) => ({ uploadedBy: `e2e-uploader-${i + 1}@example.com` })));
  },
);

Given(
  '{int} images uploaded from different files are shown in search results',
  async ({ page, seedImage, testContext }, count: number) => {
    await show(
      { page, seedImage, testContext },
      nOf(count, (i) => ({ uploadInfo: { ...plainUploadInfo, filename: `e2e-file-${i + 1}.jpg` } })),
    );
  },
);

Given(
  '{int} images are shown in search results and only one has the {metadataField} {string}',
  async ({ page, seedImage, testContext }, count: number, field: MetadataField, value: string) => {
    await show(
      { page, seedImage, testContext },
      nOf(count, (i) => ({ metadata: metadataWith(field, i === 0 ? [value] : undefined) })),
    );
  },
);

Then('the {string} field in the info panel shows {string}', async ({ page }, label: string, text: string) => {
  await expectFieldShows(infoPanel(page), label, text);
});

Then('the fields in the info panel show:', async ({ page }, table: DataTable) => {
  await expectFieldsShow(infoPanel(page), table.raw());
});

Then('I do not see the {string} field in the info panel', async ({ page }, label: string) => {
  await expectSectionShown(infoPanel(page));
  await expect(fieldHeading(infoPanel(page), label)).toHaveCount(0);
});

When(
  'I change the {metadataField} in the info panel to {string}',
  async ({ page }, field: MetadataField, value: string) => {
    const panel = infoPanel(page);
    await enterValue(panel, field, value);
    const button = saveButton(panel);
    await button.click();
    await expect(button).toBeHidden();
  },
);

Then(
  'both images( still) have the {metadataField} {string}',
  async ({ page, testContext }, field: MetadataField, value: string) => {
    const [key] = field.keys;
    for (const id of selectedImageIds(testContext)) {
      await expectStoredMetadata(page, id, `the ${field.name} of ${id}`, (metadata) => {
        if (field.list) expect(metadata[key]).toContain(value);
        else expect(metadata[key]).toBe(value);
      });
    }
  },
);

Then(
  'neither image has the {metadataField} {string}',
  async ({ page, testContext }, field: MetadataField, value: string) => {
    const [key] = field.keys;
    for (const id of selectedImageIds(testContext)) {
      await expectStoredMetadata(page, id, `the ${field.name} of ${id}`, (metadata) => {
        if (field.list) expect(metadata[key] ?? []).not.toContain(value);
        else expect(metadata[key]).not.toBe(value);
      });
    }
  },
);

When('I start editing the location in the info panel', async ({ page }) => {
  await startEditing(infoPanel(page), fieldNamed('location'));
});

Then('I am told there are {string} across the selection', async ({ page }, placeholder: string) => {
  await expect(imageMetadata(infoPanel(page)).getByPlaceholder(placeholder, { exact: true })).toBeVisible();
});

/**
 * The info panel's list item of `value` in a list field, e.g. a person or a keyword, which holds
 * its search link and its buttons. Keywords have a section of their own, outside "Image metadata".
 */
const listedValue = (page: Page, value: string) =>
  // Kahuna's list editor renders <li>s straight into the field's <dd>, with no list around them.
  infoPanel(page)
    .locator('li')
    .filter({
      has: page.getByRole('link', { name: new RegExp(`^Search images by ${escapeRegExp(value)} (person|keyword)$`) }),
    });

When(
  'I choose {string} for {string} in the info panel',
  async ({ page }, title: string, value: string) => {
    await listedValue(page, value).getByTitle(title, { exact: true }).click();
  },
);

// Kahuna marks a value only some of the selected images have with this state class.
Then('{string} is shown as applying to some of the selection', async ({ page }, value: string) => {
  await expect(listedValue(page, value)).toHaveClass(/\belement--partial\b/);
});

Then('{string} is shown as applying to all of the selection', async ({ page }, value: string) => {
  const item = listedValue(page, value);
  await expect(item).toBeVisible();
  await expect(item).not.toHaveClass(/\belement--partial\b/);
});

// The list editor's buttons are icons, described by their titles.
Then('there is no {string} button', async ({ page }, name: string) => {
  const section = imageMetadata(infoPanel(page));
  await expectSectionShown(infoPanel(page));
  await expect(section.getByRole('button', { name, exact: true }).or(section.getByTitle(name, { exact: true })))
    .toHaveCount(0);
});
