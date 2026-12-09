/** Steps for the photoshoot field on the upload page, including applying it to all current uploads. */
import type { Page } from '@playwright/test';
import { seedPhotoshoot } from '../../setup/seed-photoshoots.ts';
import { openUploadPage } from '../common.steps.ts';
import { Given, Then, When, expect } from '../setup.ts';
import { uniqueImage, uploadImages } from '../upload/helpers.ts';
import {
  applyToAllButton,
  expectPhotoshootSaved,
  nthUpload,
  prefixOf,
  setUploadPhotoshoot,
  suggestion,
  suggestions,
  typeIntoUploadPhotoshoot,
  uploadPhotoshootField,
  uploadedImageIds,
} from './helpers.ts';

const firstUpload = (page: Page) => nthUpload(page, 0);

// ---------------------------------------------------------------------------
// Uploads with photoshoots
// ---------------------------------------------------------------------------

// The Grid identifies an image by its bytes, so this is the image a later upload of the same
// file brings back. The photoshoot is set through the metadata editor, as for seeded copies.
Given('an image I uploaded earlier has the photoshoot {string}', async ({ page, testContext }, title: string) => {
  const { path } = uniqueImage();
  const [id] = await uploadImages(page, [path]);
  await seedPhotoshoot(id, title);
  testContext.upload.uploadedImagePath = path;
});

When('I upload the same image again', async ({ page, testContext }) => {
  expect(testContext.upload.uploadedImagePath, 'no image was uploaded by an earlier step').toBeDefined();
  // A fresh upload page, so the earlier upload isn't among the current uploads.
  await openUploadPage(page);
  testContext.leases.uploadedImageIds = await uploadImages(page, [testContext.upload.uploadedImagePath!]);
});

// Set on the page, as the page keeps showing the image it loaded when the upload finished.
Given('I have uploaded 1 image with the photoshoot {string}', async ({ page, testContext }, title: string) => {
  testContext.leases.uploadedImageIds = await uploadImages(page, [uniqueImage().path]);
  await setUploadPhotoshoot(firstUpload(page), title);
  await expectPhotoshootSaved(uploadedImageIds(testContext), title);
});

Given(
  'the {uploadOrdinal} upload has the photoshoot {string}',
  async ({ page, testContext }, index: number, title: string) => {
    await setUploadPhotoshoot(nthUpload(page, index), title);
    await expectPhotoshootSaved([uploadedImageIds(testContext)[index]], title);
  },
);

// A field cleared after typing holds a blank title, unlike one never typed in, whose title is
// undefined. Clearing it saves the removal when the field loses focus.
Given(
  "I have cleared the {uploadOrdinal} upload's photoshoot",
  async ({ page, photoshootSaves, testContext }, index: number) => {
    const field = uploadPhotoshootField(nthUpload(page, index));
    await field.fill('Typed then cleared');
    await field.fill('');
    await field.blur();
    await photoshootSaves.expectAnswered(uploadedImageIds(testContext)[index]);
  },
);

Given('the {uploadOrdinal} upload has never had a photoshoot', async ({ page }, index: number) => {
  await expect(uploadPhotoshootField(nthUpload(page, index))).toHaveValue('');
});

// ---------------------------------------------------------------------------
// Setting and clearing
// ---------------------------------------------------------------------------

When("I set the upload's photoshoot to {string}", async ({ page }, title: string) => {
  await setUploadPhotoshoot(firstUpload(page), title);
});

When("I clear the upload's photoshoot", async ({ page }) => {
  await setUploadPhotoshoot(firstUpload(page), '');
});

Then('the upload shows the photoshoot {string}', async ({ page }, title: string) => {
  await expect(uploadPhotoshootField(firstUpload(page))).toHaveValue(title);
});

Then('both uploads show the photoshoot {string}', async ({ page }, title: string) => {
  for (const index of [0, 1]) {
    await expect(uploadPhotoshootField(nthUpload(page, index))).toHaveValue(title);
  }
});

Then('the {uploadOrdinal} upload shows no photoshoot', async ({ page }, index: number) => {
  await expect(uploadPhotoshootField(nthUpload(page, index))).toHaveValue('');
});

Then("the upload's photoshoot field has the placeholder {string}", async ({ page }, placeholder: string) => {
  await expect(uploadPhotoshootField(firstUpload(page))).toHaveAttribute('placeholder', placeholder);
});

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

When("I type {string} into the upload's photoshoot field", async ({ page }, text: string) => {
  await typeIntoUploadPhotoshoot(firstUpload(page), text);
});

When("I choose {string} from the upload's photoshoot suggestions", async ({ page }, title: string) => {
  await typeIntoUploadPhotoshoot(firstUpload(page), prefixOf(title));
  await suggestion(page, title).click();
});

// gr-datalist highlights the option the arrow keys reach with a class, and Enter chooses it.
When('I choose {string} from the suggestions using the keyboard', async ({ page }, title: string) => {
  const field = uploadPhotoshootField(firstUpload(page));
  await expect(suggestion(page, title)).toBeVisible();
  const offered = (await suggestions(page).allInnerTexts()).map((text) => text.trim());
  for (let moves = offered.indexOf(title); moves > 0; moves--) {
    await field.press('ArrowDown');
  }
  await expect(suggestion(page, title)).toHaveClass(/datalist__option--selected/);
  await field.press('Enter');
});

// ---------------------------------------------------------------------------
// Applying to all current uploads
// ---------------------------------------------------------------------------

When(
  "I apply the {uploadOrdinal} upload's photoshoot to all current uploads",
  async ({ page }, index: number) => {
    await applyToAllButton(nthUpload(page, index)).click();
  },
);

Then('I am not offered to apply the photoshoot to all current uploads', async ({ page }) => {
  const upload = firstUpload(page);
  await expect(uploadPhotoshootField(upload)).toBeVisible();
  await expect(applyToAllButton(upload)).toBeHidden();
});
