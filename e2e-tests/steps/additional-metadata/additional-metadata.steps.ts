/** Steps for the "Additional metadata" section of a single image. */
import type { Page } from '@playwright/test';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { expectSectionShown, metadataWith, seedTheImage } from '../image-metadata/helpers.ts';
import type { MetadataField } from '../image-metadata/helpers.ts';
import { infoPanel, resultCard, seedForSelection, selectImages, selectedImageIds } from '../utils/search-selection.ts';
import { PLAIN_IMAGE, imageInformation, openSeededImage } from '../utils/single-image.ts';
import {
  additionalMetadata,
  configureSearchAlias,
  fieldHeading,
  fieldValue,
  showSection,
  toggleButton,
  withNoAdditionalMetadata,
} from './helpers.ts';

type Fixtures = { seedImage: SeedImage; testContext: TestContext };

/** Seed "the image" with `identifiers`, the identifiers Grid keeps for an image. */
async function seedWithIdentifiers(fixtures: Fixtures, identifiers: Record<string, string>): Promise<void> {
  await seedTheImage(fixtures, { identifiers });
}

async function openAndShowSection(page: Page, testContext: TestContext): Promise<void> {
  await openSeededImage(page, testContext);
  await showSection(page);
}

// ---------------------------------------------------------------------------
// The image and its configuration
// ---------------------------------------------------------------------------

Given('the image has no additional metadata', async ({ seedImage, testContext }) => {
  await seedTheImage({ seedImage, testContext }, withNoAdditionalMetadata());
});

Given('the image has the Picdar URN {string}', async ({ seedImage, testContext }, urn: string) => {
  await seedWithIdentifiers({ seedImage, testContext }, { picdarurn: urn });
});

// Real images, so following their links leads somewhere.
Given('the image was derived from two other images', async ({ seedImage, testContext }) => {
  const ids = [await seedImage(PLAIN_IMAGE._source), await seedImage(PLAIN_IMAGE._source)];
  testContext.additionalMetadata.derivedFrom = ids;
  await seedWithIdentifiers({ seedImage, testContext }, { 'derivative-of-media-ids': ids.join(',') });
});

Given('the image replaces another image', async ({ seedImage, testContext }) => {
  const id = await seedImage(PLAIN_IMAGE._source);
  testContext.additionalMetadata.replaces = id;
  await seedWithIdentifiers({ seedImage, testContext }, { 'replaces-media-id': id });
});

Given(
  'a {string} search alias for the {metadataField} is {shownOrNot} in additional metadata',
  async ({ page }, label: string, field: MetadataField, shown: boolean) => {
    await configureSearchAlias(page, label, field, shown);
  },
);

Given(
  'two images with the {metadataField} {string} are shown in search results',
  async ({ page, seedImage, testContext }, field: MetadataField, value: string) => {
    const metadata = metadataWith(field, value);
    await seedForSelection({ page, seedImage, testContext }, [{ metadata }, { metadata }]);
  },
);

// Uploaded now, so it is among the first results, and titled with the query, so it matches.
Given(
  'an image with the {metadataField} {string} is shown in search results for {string}',
  async ({ page, seedImage, testContext }, field: MetadataField, value: string, query: string) => {
    const id = await seedImage(PLAIN_IMAGE._source, {
      uploadTime: new Date().toISOString(),
      metadata: { ...metadataWith(field, value), title: query },
    });
    testContext.selectedImages = [id];
    await page.goto(`${KAHUNA_APP_URL}/search?${new URLSearchParams({ query, nonFree: 'true' })}`);
    await expect(resultCard(page, id)).toBeVisible();
  },
);

// ---------------------------------------------------------------------------
// Showing and hiding the section
// ---------------------------------------------------------------------------

Given(/^I (?:view|am viewing) the image's additional metadata$/, async ({ page, testContext }) => {
  await openAndShowSection(page, testContext);
});

Given('I am viewing the additional metadata of that image in the search results', async ({ page, testContext }) => {
  await selectImages(page, selectedImageIds(testContext));
  await showSection(infoPanel(page));
});

When('I( have) show(n) the additional metadata section', async ({ page }) => {
  await showSection(page);
});

When('I hide the additional metadata section', async ({ page }) => {
  await toggleButton(page, 'Hide').click();
});

Then('I see the additional metadata section', async ({ page }) => {
  await expect(additionalMetadata(page)).toBeVisible();
});

Then('I do not see the additional metadata section', async ({ page }) => {
  // Once the "Image metadata" section beside it has rendered, a missing section is not one still loading.
  await expectSectionShown(page);
  await expect(additionalMetadata(page)).toBeHidden();
});

Then('the additional metadata section is collapsed', async ({ page }) => {
  await expect(toggleButton(page, 'Show')).toBeVisible();
  await expect(additionalMetadata(page).getByRole('term')).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

Then(
  'the {string} additional metadata field shows {string}',
  async ({ page, testContext }, label: string, value: string) => {
    testContext.additionalMetadata.lastField = label;
    await expect(fieldValue(page, label)).toHaveText(value);
  },
);

Then('I do not see the {string} additional metadata field', async ({ page }, label: string) => {
  // Wait for a field, so a missing one is not one still loading.
  await expect(additionalMetadata(page).getByRole('term').first()).toBeVisible();
  await expect(fieldHeading(page, label)).toHaveCount(0);
});

Then('it does not lead to another image', async ({ page, testContext }) => {
  const { lastField } = testContext.additionalMetadata;
  expect(lastField, 'no field was checked by an earlier step').toBeDefined();
  await expect(fieldValue(page, lastField!).getByRole('link')).toHaveCount(0);
});

Then(
  'the {string} additional metadata field lists each of them separately',
  async ({ page, testContext }, label: string) => {
    const ids = testContext.additionalMetadata.derivedFrom;
    expect(ids, 'no images the image was derived from were seeded by an earlier step').toBeDefined();
    await expect(fieldValue(page, label).getByRole('link')).toHaveText(ids!);
  },
);

// ---------------------------------------------------------------------------
// Searching and following links
// ---------------------------------------------------------------------------

When('I search by the {string} additional metadata value', async ({ page }, label: string) => {
  await fieldValue(page, label).getByRole('link').click();
});

When(
  /^I (narrow|exclude) the current search by the "(.*)" additional metadata value$/,
  async ({ page }, action: string, label: string) => {
    const modifier = action === 'narrow' ? 'Shift' : 'Alt';
    await fieldValue(infoPanel(page), label).getByRole('link').click({ modifiers: [modifier] });
  },
);

When('I search for the second image it was derived from', async ({ page, testContext }) => {
  const id = testContext.additionalMetadata.derivedFrom?.[1];
  expect(id, 'no images the image was derived from were seeded by an earlier step').toBeDefined();
  testContext.additionalMetadata.searchedId = id;
  await additionalMetadata(page).getByRole('link', { name: `Search for images with id '${id}'`, exact: true }).click();
});

Then("I see search results for that image's id", async ({ page, testContext }) => {
  const { searchedId } = testContext.additionalMetadata;
  await expect(page).toHaveURL((url) => url.pathname === '/search' && url.searchParams.get('query') === searchedId);
  await expect(resultCard(page, searchedId!)).toBeVisible();
});

When('I go to the image it replaces', async ({ page, testContext }) => {
  const id = testContext.additionalMetadata.replaces;
  expect(id, 'no replaced image was seeded by an earlier step').toBeDefined();
  await additionalMetadata(page)
    .getByRole('link', { name: `This image replaces image with id '${id}'`, exact: true })
    .click();
});

Then('I see the single image view of the replaced image', async ({ page, testContext }) => {
  const id = testContext.additionalMetadata.replaces!;
  await expect(page).toHaveURL(`${KAHUNA_APP_URL}/images/${id}`);
  await expect(imageInformation(page)).toBeVisible();
});
