/** Steps for viewing and changing an image's collections in the single image view, and for checking what was saved. */
import type { Page } from '@playwright/test';
import { collectionExists, ensureCollection } from '../../setup/seed-collections.ts';
import { Given, Then, When, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import { failRequests } from '../utils/routes.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { imageInformation, openSeededImage } from '../utils/single-image.ts';
import { metadataTemplateSelect } from '../utils/metadata-templates.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import {
  addSubCollection,
  addSubCollectionControl,
  chooseInPicker,
  collectionItems,
  collectionLink,
  collectionPicker,
  collectionsRegion,
  expandInPicker,
  expectListed,
  expectListedAsLinkWithRemoveControl,
  expectNoneListed,
  expectOnlyListed,
  expectPreviewed,
  expectSavedInCollection,
  openPicker,
  pickerCollection,
  pickerEditControl,
  pickerSubCollection,
  removeControls,
  removeFromCollection,
  seedCollectionsImage,
  templateCollectionPreview,
  toPath,
} from './helpers.ts';

/** The single image view's Collections section. */
const region = (page: Page) => collectionsRegion(imageInformation(page));

const theImage = (testContext: TestContext): string => {
  expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
  return testContext.imageId!;
};

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given('{imageOwner} is in no collections', async ({ seedImage, testContext }, owner: ImageOwner) => {
  testContext.imageId = await seedCollectionsImage(seedImage, [], owner);
});

Given(
  '{imageOwner} is in the collection {string}',
  async ({ seedImage, testContext }, owner: ImageOwner, collection: string) => {
    testContext.imageId = await seedCollectionsImage(seedImage, [collection], owner);
  },
);

Given(
  '{imageOwner} is in the collections {string} and {string}',
  async ({ seedImage, testContext }, owner: ImageOwner, first: string, second: string) => {
    testContext.imageId = await seedCollectionsImage(seedImage, [first, second], owner);
  },
);

// Collections are shared by every scenario, so these only make sure they are there. Kahuna
// loads the collections tree once per page, so they must exist before the page opens.
Given('the collection {string} exists', async ({}, collection: string) => {
  await ensureCollection(toPath(collection));
});

Given('the collections {string} and {string} exist', async ({}, first: string, second: string) => {
  await Promise.all([first, second].map((collection) => ensureCollection(toPath(collection))));
});

Given('loading collections will fail', async ({ page, testContext }) => {
  const isTreeLoad = (url: URL) => url.hostname.startsWith('media-collections.') && url.pathname === '/collections';
  testContext.collections.failedLoad = page.waitForResponse(
    (response) => isTreeLoad(new URL(response.url())) && response.request().method() === 'GET',
  );
  await failRequests(page, { url: isTreeLoad, methods: ['GET'] }, {
    status: 500,
    json: { errorKey: 'e2e-failure', errorMessage: 'Failed by the e2e test' },
    cors: true,
  });
});

// ---------------------------------------------------------------------------
// What the Collections section lists
// ---------------------------------------------------------------------------

Then('no collections are listed', async ({ page }) => {
  await expectNoneListed(region(page));
});

Then('the collection is listed as {string}', async ({ page }, shown: string) => {
  await expectListed(region(page), shown);
});

Then('the collections {string} and {string} are listed', async ({ page }, first: string, second: string) => {
  await expectOnlyListed(region(page), [first, second]);
});

Then('only the {string} collection is listed', async ({ page }, shown: string) => {
  await expectOnlyListed(region(page), [shown]);
});

Then('the collection is listed as {string} with a remove control', async ({ page }, shown: string) => {
  await expectListedAsLinkWithRemoveControl(region(page), shown);
});

Then('only the {string} collection is listed, as a link with a remove control', async ({ page }, shown: string) => {
  await expectOnlyListed(region(page), [shown]);
  await expectListedAsLinkWithRemoveControl(region(page), shown);
});

// ---------------------------------------------------------------------------
// Following a collection link
// ---------------------------------------------------------------------------

When('I follow the {string} collection link', async ({ page }, shown: string) => {
  await collectionLink(region(page), shown).click();
});

When(
  'I {clickModifier}-click the {string} collection link',
  async ({ page }, modifier: 'Shift' | 'Alt', shown: string) => {
    await collectionLink(region(page), shown).click({ modifiers: [modifier] });
  },
);

// ---------------------------------------------------------------------------
// The collection picker
// ---------------------------------------------------------------------------

When('I choose to add the image to a collection', async ({ page }) => {
  await openPicker(region(page));
});

Given('I have opened the collection picker on an image', async ({ page, seedImage, testContext }) => {
  testContext.imageId = await seedCollectionsImage(seedImage, []);
  await openSeededImage(page, testContext);
  await openPicker(region(page));
});

Given('I have opened the collection picker on that image', async ({ page, testContext }) => {
  await openSeededImage(page, testContext);
  await openPicker(region(page));
});

Then('the collection picker is shown with the heading {string}', async ({ page }, heading: string) => {
  await expect(collectionPicker(region(page)).getByText(heading, { exact: true })).toBeVisible();
});

Then('the collection picker lists {string} and {string}', async ({ page }, first: string, second: string) => {
  const picker = collectionPicker(region(page));
  await expect(pickerCollection(picker, first)).toBeVisible();
  await expect(pickerCollection(picker, second)).toBeVisible();
});

Then('the collection picker is shown with no collections', async ({ page, testContext }) => {
  expect(testContext.collections.failedLoad, 'loading collections was not made to fail by an earlier step').toBeDefined();
  await testContext.collections.failedLoad;
  const picker = collectionPicker(region(page));
  await expect(picker).toBeVisible();
  await expect(picker.locator('gr-node')).toHaveCount(0);
});

Then('the collection picker does not show {string}', async ({ page }, text: string) => {
  await expect(collectionPicker(region(page))).not.toContainText(text);
});

When('I expand {string} in the collection picker', async ({ page }, parent: string) => {
  await expandInPicker(collectionPicker(region(page)), parent);
});

// Kahuna adds a new sub-collection to its parent without showing it, so show the parent's
// sub-collections first.
Then('the collection picker lists {string} under {string}', async ({ page }, name: string, parent: string) => {
  const picker = collectionPicker(region(page));
  await expandInPicker(picker, parent);
  await expect(pickerSubCollection(picker, parent, name)).toBeVisible();
});

When(
  'I choose {string} under {string} in the collection picker',
  async ({ page }, name: string, parent: string) => {
    await chooseInPicker(collectionPicker(region(page)), [parent, name]);
  },
);

When('I choose {string} in the collection picker', async ({ page }, name: string) => {
  await chooseInPicker(collectionPicker(region(page)), [name]);
});

When('I close the collection picker', async ({ page }) => {
  await collectionPicker(region(page)).locator('.collection-overlay__cancel').click();
});

Then('the collection picker closes', async ({ page }) => {
  await expect(collectionPicker(region(page))).toBeHidden();
});

When('I( have) choose/chosen to edit the collection picker', async ({ page }) => {
  const control = pickerEditControl(collectionPicker(region(page)));
  await control.click();
  await expect(control).toContainText('Finished');
});

Then("the picker's edit control shows {string}", async ({ page }, text: string) => {
  await expect(pickerEditControl(collectionPicker(region(page)))).toContainText(text);
});

Then('{string} offers to add a new sub-collection', async ({ page }, name: string) => {
  await expect(await addSubCollectionControl(collectionPicker(region(page)), name)).toBeVisible();
});

When(
  'I add the sub-collection {string} under {string}',
  async ({ page, createdCollections }, name: string, parent: string) => {
    createdCollections([parent, name]);
    await addSubCollection(collectionPicker(region(page)), parent, name);
  },
);

Then('the collection {string} is saved', async ({}, collection: string) => {
  await expect.poll(() => collectionExists(toPath(collection)), { message: `whether '${collection}' exists` }).toBe(true);
});

// ---------------------------------------------------------------------------
// Removing a collection
// ---------------------------------------------------------------------------

When('I remove the image from the {string} collection', async ({ page, testContext }, shown: string) => {
  await removeFromCollection(region(page), testContext, shown);
});

Then('the collection shows {string} instead of its remove control', async ({ page, testContext }, text: string) => {
  await expect
    .poll(() => testContext.collections.shownWhileRemoving, { message: 'what the collection showed while it was removed' })
    .toEqual({ text: expect.stringContaining(text), removeControlVisible: false });
  // Kahuna stops showing it once media-api serves the change, so the scenario doesn't end mid-save.
  await expect(region(page)).not.toContainText(text);
});

// ---------------------------------------------------------------------------
// What was saved
// ---------------------------------------------------------------------------

Then('the image is saved in the collection {string}', async ({ testContext }, collection: string) => {
  await expectSavedInCollection(theImage(testContext), collection, true);
});

Then('the image is no longer saved in the collection {string}', async ({ testContext }, collection: string) => {
  await expectSavedInCollection(theImage(testContext), collection, false);
});

// ---------------------------------------------------------------------------
// Metadata template previews
// ---------------------------------------------------------------------------

/**
 * Configure the page with a metadata template that only adds images to `collection`, as the
 * template later steps select. Kahuna reads templates from its client config, so this needs
 * no change to the stack.
 */
async function useCollectionTemplate(page: Page, testContext: TestContext, collection: string): Promise<void> {
  const templateName = `E2E Add to ${collection}`;
  await setTestClientConfig(page, {
    metadataTemplates: [{ templateName, metadataFields: [], collectionFullPath: toPath(collection) }],
  });
  testContext.metadataTemplate = templateName;
}

Given(
  'a metadata template adds images to the collection {string}',
  async ({ page, testContext }, collection: string) => {
    await useCollectionTemplate(page, testContext, collection);
  },
);

Given(
  'a metadata template adds images to the collection {string}, which does not exist',
  async ({ page, testContext }, collection: string) => {
    expect(await collectionExists(toPath(collection)), `whether '${collection}' exists`).toBe(false);
    await useCollectionTemplate(page, testContext, collection);
  },
);

When('I clear the metadata template selection', async ({ page }) => {
  await metadataTemplateSelect(page).selectOption({ label: 'Please select template' });
});

Then('{string} is listed first, highlighted as a preview', async ({ page }, shown: string) => {
  await expectPreviewed(region(page), shown, true);
  await expect(collectionItems(region(page)).first()).toContainText(shown);
});

Then('the existing {string} collection is still listed', async ({ page }, shown: string) => {
  await expectPreviewed(region(page), shown, false);
});

Then('the existing collection is listed as {string}', async ({ page }, shown: string) => {
  await expect(templateCollectionPreview(region(page))).toBeVisible();
  await expectPreviewed(region(page), shown, false);
});

Then('the collections have no remove controls', async ({ page }) => {
  await expect(templateCollectionPreview(region(page))).toBeVisible();
  await expect(removeControls(region(page))).toHaveCount(0);
});

Then('the collections are not links', async ({ page }) => {
  await expect(templateCollectionPreview(region(page))).toBeVisible();
  await expect(region(page).getByRole('link')).toHaveCount(0);
});
