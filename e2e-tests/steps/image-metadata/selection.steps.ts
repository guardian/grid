/** Steps for the "Image metadata" section of the search page's info panel, for several selected images. */
import type { Page } from '@playwright/test';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import { Given, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { infoPanel, seedForSelection, selectedImageIds } from '../utils/search-selection.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import {
  LOCATION_PARTS,
  enterValue,
  expectFieldShows,
  expectSectionShown,
  expectStoredMetadata,
  fieldHeading,
  fieldNamed,
  imageMetadata,
  listItem,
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
  '{int} images with different {metadataField} values are shown in search results',
  async ({ page, seedImage, testContext }, count: number, field: MetadataField) => {
    const values = differentValues(field, count);
    await show({ page, seedImage, testContext }, values.map((value) => ({ metadata: metadataWith(field, value) })));
  },
);

// `shared` lists the parts after `part`, e.g. "England, UK" for a city, which every image has.
Given(
  '{int} images in {string} with different {metadataField} values are shown in search results',
  async ({ page, seedImage, testContext }, count: number, shared: string, part: MetadataField) => {
    const index = LOCATION_PARTS.indexOf(part);
    const sharedParts = LOCATION_PARTS.slice(index + 1);
    const sharedValues = shared ? shared.split(', ') : [];
    if (index < 0 || sharedValues.length !== sharedParts.length) {
      throw new Error(`"${shared}" should give the location parts after the ${part.name}`);
    }
    const location = Object.fromEntries(LOCATION_PARTS.map((p) => [p.keys[0], undefined]));
    sharedParts.forEach((p, i) => Object.assign(location, metadataWith(p, sharedValues[i])));
    await show(
      { page, seedImage, testContext },
      differentValues(part, count).map((value) => ({ metadata: { ...location, ...metadataWith(part, value) } })),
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
  '{int} images are shown in search results and only one has the person {string}',
  async ({ page, seedImage, testContext }, count: number, name: string) => {
    const people = fieldNamed('people');
    await show(
      { page, seedImage, testContext },
      nOf(count, (i) => ({ metadata: metadataWith(people, i === 0 ? [name] : undefined) })),
    );
  },
);

Then('the {string} field in the info panel shows {string}', async ({ page }, label: string, text: string) => {
  await expectFieldShows(infoPanel(page), label, text);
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
  'both images have the {metadataField} {string}',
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

When('I start editing the location in the info panel', async ({ page }) => {
  await startEditing(infoPanel(page), fieldNamed('location'));
});

Then('I am told there are {string} across the selection', async ({ page }, placeholder: string) => {
  await expect(imageMetadata(infoPanel(page)).getByPlaceholder(placeholder, { exact: true })).toBeVisible();
});

When(
  'I choose {string} for {string} in the info panel',
  async ({ page }, title: string, name: string) => {
    await listItem(infoPanel(page), fieldNamed('person'), name).getByTitle(title, { exact: true }).click();
  },
);

// Kahuna marks a person only some of the selected images have with this state class.
Then('{string} is shown as applying to some of the selection', async ({ page }, name: string) => {
  await expect(listItem(infoPanel(page), fieldNamed('person'), name)).toHaveClass(/\belement--partial\b/);
});

// The list editor's buttons are icons, described by their titles.
Then('there is no {string} button', async ({ page }, name: string) => {
  const section = imageMetadata(infoPanel(page));
  await expectSectionShown(infoPanel(page));
  await expect(section.getByRole('button', { name, exact: true }).or(section.getByTitle(name, { exact: true })))
    .toHaveCount(0);
});
