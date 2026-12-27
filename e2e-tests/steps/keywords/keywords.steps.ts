/** Steps for viewing and editing an image's keywords in the single image view, and for checking what was saved. */
import { defineParameterType } from 'playwright-bdd';
import { Given, MEDIA_API_APP_URL, Then, When, expect } from '../setup.ts';
import { userMetadata } from '../utils/api/metadata-editor.ts';
import { oneOf } from '../utils/parameter-types.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import {
  KEYWORDED_IMAGES,
  addKeywordButton,
  addKeywords,
  expectKeywordsSaved,
  expectOnlyKeywordsShown,
  keywordEditorField,
  keywordItem,
  keywordLink,
  keywordLinks,
  keywordsRegion,
  openKeywordEditor,
  removeKeywordButtons,
  seedImageWithKeywords,
} from './helpers.ts';
import type { ImagesOf } from './helpers.ts';

/** The images a step checks the saved keywords of, e.g. `{keywordedImages}'s keywords are saved as …`. */
defineParameterType({
  name: 'keywordedImages',
  regexp: oneOf(Object.keys(KEYWORDED_IMAGES)),
  transformer: (images): ImagesOf => KEYWORDED_IMAGES[images],
});

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given(
  '{imageOwner} has the keyword(s) {quotedList}',
  async ({ seedImage, testContext }, owner: ImageOwner, keywords: string[]) => {
    testContext.imageId = await seedImageWithKeywords(seedImage, keywords, owner);
  },
);

Given('{imageOwner} has no keywords', async ({ seedImage, testContext }, owner: ImageOwner) => {
  testContext.imageId = await seedImageWithKeywords(seedImage, [], owner);
});

Given('an image has the original and indexed keywords {quotedList}', async ({ seedImage, testContext }, keywords: string[]) => {
  const source = PLAIN_IMAGE._source;
  testContext.imageId = await seedImage(source, {
    originalMetadata: { ...(source.originalMetadata as Record<string, unknown>), keywords },
    metadata: { keywords },
  });
});

// ---------------------------------------------------------------------------
// What the section shows, and following its links
// ---------------------------------------------------------------------------

Then('the keywords are listed as( only) {quotedList}', async ({ page }, keywords: string[]) => {
  await expectOnlyKeywordsShown(keywordsRegion(page), keywords);
});

// Kahuna decides edit permission from the links of the image it has already loaded, so it is
// settled by the time the image's keywords are listed.
Then('I cannot add or remove keywords', async ({ page }) => {
  const region = keywordsRegion(page);
  await expect(keywordLinks(region).first()).toBeVisible();
  await expect(addKeywordButton(region)).toHaveCount(0);
  await expect(removeKeywordButtons(region)).toHaveCount(0);
});

Then('I am offered to add a keyword', async ({ page }) => {
  await expect(addKeywordButton(keywordsRegion(page))).toBeVisible();
});

// The button is hidden while the editor is open, and removed while a template is previewed.
Then(/^I am (?:not|no longer) offered to add a keyword$/, async ({ page }) => {
  const region = keywordsRegion(page);
  await expect(region).toBeVisible();
  await expect(addKeywordButton(region)).toBeHidden();
});

When('I follow the {string} keyword link', async ({ page }, keyword: string) => {
  await keywordLink(keywordsRegion(page), keyword).click();
});

// ---------------------------------------------------------------------------
// Adding and removing
// ---------------------------------------------------------------------------

When('I choose to add a keyword', async ({ page }) => {
  await openKeywordEditor(keywordsRegion(page));
});

Then('I can enter a keyword, starting empty', async ({ page }) => {
  const field = keywordEditorField(keywordsRegion(page));
  await expect(field).toBeEditable();
  await expect(field).toHaveValue('');
});

When('I add the keyword( text) {string}', async ({ page }, text: string) => {
  await addKeywords(keywordsRegion(page), text);
});

When('I remove the keyword {string}', async ({ page }, keyword: string) => {
  const region = keywordsRegion(page);
  await removeKeywordButtons(keywordItem(region, keyword)).click();
});

// ---------------------------------------------------------------------------
// What was saved
// ---------------------------------------------------------------------------

Then(
  'media-api reports original keywords {quotedList} and indexed keywords {quotedList} for the image',
  async ({ page, testContext }, original: string[], indexed: string[]) => {
    const [imageId] = KEYWORDED_IMAGES['the image'](testContext);
    const response = await page.request.get(`${MEDIA_API_APP_URL}/images/${imageId}`);
    expect(response.ok(), `fetching image ${imageId}`).toBeTruthy();
    const { data } = (await response.json()) as {
      data: { originalMetadata?: { keywords?: string[] }; metadata?: { keywords?: string[] } };
    };
    expect.soft(data.originalMetadata?.keywords?.toSorted(), 'media-api original keywords').toEqual(original.toSorted());
    expect.soft(data.metadata?.keywords?.toSorted(), 'media-api indexed keywords').toEqual(indexed.toSorted());
  },
);

Then('the metadata editor has no saved keyword override for the image', async ({ page, testContext }) => {
  const [imageId] = KEYWORDED_IMAGES['the image'](testContext);
  expect(await userMetadata(page.request, imageId)).not.toHaveProperty('keywords');
});

Then(
  "the metadata editor has saved the image's keyword override as {quotedList}",
  async ({ page, testContext }, keywords: string[]) => {
    const [imageId] = KEYWORDED_IMAGES['the image'](testContext);
    const saved = await userMetadata(page.request, imageId);
    expect(saved.keywords, 'metadata-editor keyword override').toEqual(expect.arrayContaining(keywords));
    expect(saved.keywords).toHaveLength(keywords.length);
  },
);

Then(
  "{keywordedImages}'s keywords are saved as( only) {quotedList}",
  async ({ page, testContext }, imagesOf: ImagesOf, keywords: string[]) => {
    await expectKeywordsSaved(page, imagesOf(testContext), keywords);
  },
);
