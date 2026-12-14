/** Steps for viewing and editing an image's keywords in the single image view, and for checking what was saved. */
import type { Page } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import { Given, Then, When, expect } from '../setup.ts';
import { oneOf } from '../utils/parameter-types.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import {
  KEYWORDED_IMAGES,
  addKeywordButton,
  addKeywords,
  expectKeywordsSaved,
  expectOnlyKeywordsShown,
  keywordEditorField,
  keywordItem,
  keywordLink,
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

// ---------------------------------------------------------------------------
// What the section shows, and following its links
// ---------------------------------------------------------------------------

Then('the keywords are listed as( only) {quotedList}', async ({ page }, keywords: string[]) => {
  await expectOnlyKeywordsShown(keywordsRegion(page), keywords);
});

Then('I cannot add or remove keywords', async ({ page }) => {
  const region = keywordsRegion(page);
  await expect(region).toBeVisible();
  await expect(addKeywordButton(region)).toHaveCount(0);
  await expect(removeKeywordButtons(region)).toHaveCount(0);
});

Then('I am offered to add a keyword', async ({ page }) => {
  await expect(addKeywordButton(keywordsRegion(page))).toBeVisible();
});

// The button is hidden while the editor is open, and removed while a template is previewed.
async function expectNotOfferedToAdd(page: Page): Promise<void> {
  const region = keywordsRegion(page);
  await expect(region).toBeVisible();
  await expect(addKeywordButton(region)).toBeHidden();
}

Then('I am not offered to add a keyword', async ({ page }) => {
  await expectNotOfferedToAdd(page);
});

Then('I am no longer offered to add a keyword', async ({ page }) => {
  await expectNotOfferedToAdd(page);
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
  "{keywordedImages}'s keywords are saved as( only) {quotedList}",
  async ({ page, testContext }, imagesOf: ImagesOf, keywords: string[]) => {
    await expectKeywordsSaved(page, imagesOf(testContext), keywords);
  },
);
