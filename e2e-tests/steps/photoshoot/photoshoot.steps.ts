/** Steps for viewing and editing an image's photoshoot, and for checking what was saved. */
import { defineParameterType } from 'playwright-bdd';
import { Given, Then, When, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import { uploadedImageIds } from '../upload/helpers.ts';
import type { PhotoshootSaves } from '../utils/photoshoot-saves.ts';
import { oneOf } from '../utils/parameter-types.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { selectedImageIds } from '../utils/search-selection.ts';
import { openSeededImage } from '../utils/single-image.ts';
import {
  UNKNOWN_PHOTOSHOOT,
  cancelButton,
  chooseSuggestionWithKeyboard,
  editorTextbox,
  expectEditorStartsFrom,
  expectNoPhotoshoot,
  expectOfferedToEdit,
  expectPhotoshootSaved,
  expectSectionShows,
  expectShownAs,
  openEditor,
  photoshootRegion,
  prefixOf,
  seedPhotoshootImage,
  setPhotoshoot,
  suggestion,
  suggestions,
} from './helpers.ts';

/** Which images a step about saved photoshoots means, found from what earlier steps recorded. */
type ImagesOf = (testContext: TestContext) => string[];

const theImage: ImagesOf = (testContext) => {
  expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
  return [testContext.imageId!];
};

const PHOTOSHOOT_IMAGES: Record<string, ImagesOf> = {
  'the image': theImage,
  'each image': selectedImageIds,
  'the uploaded image': (testContext) => uploadedImageIds(testContext).slice(0, 1),
  'the second uploaded image': (testContext) => uploadedImageIds(testContext).slice(1, 2),
  'each uploaded image': uploadedImageIds,
};

/** The images a step checks the saved photoshoot of, e.g. `{photoshootImages}'s photoshoot is saved as …`. */
defineParameterType({
  name: 'photoshootImages',
  regexp: oneOf(Object.keys(PHOTOSHOOT_IMAGES)),
  transformer: (images): ImagesOf => PHOTOSHOOT_IMAGES[images],
});

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given('{imageOwner} has the photoshoot {string}', async ({ seedImage, testContext }, owner: ImageOwner, title: string) => {
  testContext.imageId = await seedPhotoshootImage(seedImage, { ...owner, title });
});

Given('{imageOwner} has no photoshoot', async ({ seedImage, testContext }, owner: ImageOwner) => {
  testContext.imageId = await seedPhotoshootImage(seedImage, owner);
});

// Not "the image" later steps open: a scenario seeds that one after this.
Given('another image has the photoshoot {string}', async ({ seedImage }, title: string) => {
  await seedPhotoshootImage(seedImage, { title });
});

Given('other images have the photoshoots {string} and {string}', async ({ seedImage }, first: string, second: string) => {
  await Promise.all([first, second].map((title) => seedPhotoshootImage(seedImage, { title })));
});

// Media-api offers the first few matches in alphabetical order, so these sort after the
// "Harbour Shoot" and "Harbour Sunset" that scenarios running alongside expect to be offered.
Given('ten other images have distinct photoshoots starting with {string}', async ({ seedImage }, prefix: string) => {
  const titles = Array.from({ length: 10 }, (_, index) => `${prefix} View ${String(index + 1).padStart(2, '0')}`);
  await Promise.all(titles.map((title) => seedPhotoshootImage(seedImage, { title })));
});

// ---------------------------------------------------------------------------
// What the section shows
// ---------------------------------------------------------------------------

Then('the photoshoot is shown as {string}', async ({ page }, title: string) => {
  await expectShownAs(photoshootRegion(page), title);
});

Then('the photoshoot is shown as unknown', async ({ page }) => {
  await expectSectionShows(photoshootRegion(page), UNKNOWN_PHOTOSHOOT);
});

Then('the photoshoot section shows {string}', async ({ page }, text: string) => {
  await expectSectionShows(photoshootRegion(page), text);
});

Then('I am offered to edit the photoshoot', async ({ page }) => {
  await expectOfferedToEdit(photoshootRegion(page));
});

When('I follow the photoshoot link', async ({ page }) => {
  await photoshootRegion(page).getByRole('link').click();
});

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

Given('I have opened the photoshoot editor on that image', async ({ page, testContext }) => {
  await openSeededImage(page, testContext);
  await openEditor(photoshootRegion(page));
});

When('I choose to edit the photoshoot', async ({ page }) => {
  await openEditor(photoshootRegion(page));
});

When('I set the photoshoot to {string} and save', async ({ page }, title: string) => {
  await setPhotoshoot(photoshootRegion(page), title);
});

When('I set the photoshoot to be blank and save', async ({ page }) => {
  await setPhotoshoot(photoshootRegion(page), '');
});

When('I enter {string} and cancel the photoshoot editor', async ({ page }, title: string) => {
  const region = photoshootRegion(page);
  await editorTextbox(region).fill(title);
  await cancelButton(region).click();
});

When('I enter {string} in the photoshoot editor and press Escape', async ({ page }, title: string) => {
  const textbox = editorTextbox(photoshootRegion(page));
  await textbox.fill(title);
  await textbox.press('Escape');
});

// The image view: outside the photoshoot section, and not a control, so clicking it only moves focus.
When('I click elsewhere on the page', async ({ page }) => {
  await page.getByRole('main', { name: 'Image view', exact: true }).click();
});

Then('I can edit the photoshoot, starting from {string}', async ({ page }, title: string) => {
  await expectEditorStartsFrom(photoshootRegion(page), title);
});

Then('I can edit the photoshoot, starting empty', async ({ page }) => {
  await expectEditorStartsFrom(photoshootRegion(page), '');
});

Then('the photoshoot editor has the placeholder {string}', async ({ page }, placeholder: string) => {
  await expect(editorTextbox(photoshootRegion(page))).toHaveAttribute('placeholder', placeholder);
});

Then('the photoshoot editor closes', async ({ page }) => {
  await expect(editorTextbox(photoshootRegion(page))).toBeHidden();
});

Then('the photoshoot editor is still open', async ({ page }) => {
  await expect(editorTextbox(photoshootRegion(page))).toBeVisible();
});

Then('the photoshoot editor contains {string}', async ({ page }, title: string) => {
  await expect(editorTextbox(photoshootRegion(page))).toHaveValue(title);
});

// ---------------------------------------------------------------------------
// Suggestions, in the editor here and in an upload's photoshoot field
// ---------------------------------------------------------------------------

When('I type {string} into the photoshoot editor', async ({ page }, text: string) => {
  await editorTextbox(photoshootRegion(page)).fill(text);
});

When('I choose {string} from the photoshoot suggestions', async ({ page }, title: string) => {
  await editorTextbox(photoshootRegion(page)).fill(prefixOf(title));
  await suggestion(page, title).click();
});

// The typeahead marks the highlighted suggestion as the text box's aria-activedescendant, and
// chooses it on Enter without submitting the editor.
When(
  'I choose {string} from the photoshoot suggestions using the keyboard',
  async ({ page }, title: string) => {
    const textbox = editorTextbox(photoshootRegion(page));
    await chooseSuggestionWithKeyboard(page, textbox, title, async (option) => {
      const id = await option.getAttribute('id');
      return id !== null && (await textbox.getAttribute('aria-activedescendant')) === id;
    });
  },
);

Then('{string} is offered as a photoshoot suggestion', async ({ page }, title: string) => {
  await expect(suggestion(page, title)).toBeVisible();
});

// The scenario seeds more matching photoshoots than are offered, so the list is full.
Then('only {int} photoshoot suggestions are offered', async ({ page }, count: number) => {
  await expect(suggestions(page)).toHaveCount(count);
});

// ---------------------------------------------------------------------------
// What was saved
// ---------------------------------------------------------------------------

Then(
  "{photoshootImages}'s photoshoot is saved as {string}",
  async ({ testContext }, imagesOf: ImagesOf, title: string) => {
    await expectPhotoshootSaved(imagesOf(testContext), title);
  },
);

async function expectNoneSaved(
  { photoshootSaves, testContext }: { photoshootSaves: PhotoshootSaves; testContext: TestContext },
  imagesOf: ImagesOf,
): Promise<void> {
  await expectNoPhotoshoot(photoshootSaves, imagesOf(testContext));
}

Then('{photoshootImages} has no photoshoot', expectNoneSaved);
Then('{photoshootImages} no longer has a photoshoot', expectNoneSaved);

// "Neither image has one" is "each image has none".
Then(
  /^neither (image|uploaded image) has a photoshoot$/,
  async ({ photoshootSaves, testContext }, images: string) => {
    await expectNoneSaved({ photoshootSaves, testContext }, PHOTOSHOOT_IMAGES[`each ${images}`]);
  },
);
