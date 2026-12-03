/** Steps for viewing and editing an image's special instructions. */
import { defineParameterType } from 'playwright-bdd';
import {
  E2E_IMAGE_METADATA_TEMPLATE,
  E2E_SPECIAL_INSTRUCTIONS_TEMPLATE,
  E2E_USAGE_INSTRUCTIONS,
} from '../../setup/config.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { updateImageCopy } from '../../setup/seed-image.ts';
import type { Page, Response } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { expectSpecialInstructions, imageMetadata } from '../utils/api/media-api.ts';
import { selectImages, showInSearch } from '../utils/search-selection.ts';
import { chooseMetadataTemplate } from '../utils/metadata-templates.ts';
import { openSeededImage } from '../utils/single-image.ts';
import { oneOf } from '../utils/parameter-types.ts';
import {
  cancelButton,
  editButton,
  editorTextbox,
  revealEditButton,
  saveButton,
  seedSpecialInstructionsImage,
  specialInstructionsRegion,
} from './helpers.ts';
import type { SpecialInstructionsImage } from './helpers.ts';

/** Who uploaded the image a seeding step describes. Plain "an image" is not a test account's either. */
const IMAGE_OWNERS: Record<string, string | undefined> = {
  'an image uploaded by someone else': undefined,
  'an image uploaded by me': TEST_ACCOUNTS.restricted,
  'an image': undefined,
};

defineParameterType({
  name: 'imageOwner',
  regexp: oneOf(Object.keys(IMAGE_OWNERS)),
  transformer: (owner) => ({ uploadedBy: IMAGE_OWNERS[owner] }),
});

async function seedImages(
  { seedImage, testContext }: { seedImage: SeedImage; testContext: TestContext },
  images: SpecialInstructionsImage[],
): Promise<void> {
  const ids = await Promise.all(images.map((image) => seedSpecialInstructionsImage(seedImage, image)));
  testContext.specialInstructions.imageIds = ids;
  testContext.imageId = ids[0];
}

Given(
  '{imageOwner} has the special instructions {string}',
  async ({ seedImage, testContext }, owner: SpecialInstructionsImage, specialInstructions: string) => {
    await seedImages({ seedImage, testContext }, [{ ...owner, specialInstructions }]);
  },
);

Given(
  '{imageOwner} has no special instructions( or usage instructions)',
  async ({ seedImage, testContext }, owner: SpecialInstructionsImage) => {
    await seedImages({ seedImage, testContext }, [owner]);
  },
);

Given(
  '{imageOwner} has usage instructions from its usage rights category',
  async ({ seedImage, testContext }, owner: SpecialInstructionsImage) => {
    await seedImages({ seedImage, testContext }, [{ ...owner, withUsageInstructions: true }]);
  },
);

Given(
  'two images( uploaded by someone else) have the special instructions {string} and {string}',
  async ({ seedImage, testContext }, first: string, second: string) => {
    await seedImages({ seedImage, testContext }, [{ specialInstructions: first }, { specialInstructions: second }]);
  },
);

Given('I have selected both images on the search page', async ({ page, testContext }) => {
  const ids = seededImageIds(testContext);
  await showInSearch(page, ids);
  await selectImages(page, ids);
});

// A partial update merges into the copy's metadata, so its other fields are kept.
Given('the image has the special instructions {string}', async ({ testContext }, specialInstructions: string) => {
  expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
  await updateImageCopy(testContext.imageId!, { metadata: { specialInstructions } });
});

// Seeded copies start without special instructions; this confirms it at the source of truth.
Given('the image has no special instructions', async ({ page, testContext }) => {
  expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
  const { specialInstructions } = await imageMetadata(page, testContext.imageId!);
  expect(specialInstructions, 'the stored special instructions').toBeUndefined();
});

// ---------------------------------------------------------------------------
// What the section shows
// ---------------------------------------------------------------------------

Then('the special instructions section shows {string}', async ({ page }, text: string) => {
  await expect(specialInstructionsRegion(page).getByText(text, { exact: true })).toBeVisible();
});

Then('the special instructions section does not show {string}', async ({ page }, text: string) => {
  await expect(specialInstructionsRegion(page).getByText(text, { exact: true })).toBeHidden();
});

Then('the special instructions section shows the usage instructions', async ({ page }) => {
  await expect(
    specialInstructionsRegion(page).getByText(E2E_USAGE_INSTRUCTIONS.text, { exact: true }),
  ).toBeVisible();
});

// Kahuna invites editors to add or edit instructions with "click ✎" prompts and the ✎ button.
Then(
  /^the special instructions section does not invite me to (?:add instructions|edit them)$/,
  async ({ page }) => {
    const region = specialInstructionsRegion(page);
    await expect(region.getByText(/click ✎/i)).toBeHidden();
    await revealEditButton(region);
    await expect(editButton(region)).toBeHidden();
  },
);

Then('the edit special instructions button is {shownOrNot}', async ({ page }, shown: boolean) => {
  const region = specialInstructionsRegion(page);
  await revealEditButton(region);
  if (shown) {
    await expect(editButton(region)).toBeVisible();
  } else {
    await expect(editButton(region)).toBeHidden();
  }
});

Then('the edit special instructions button is hidden', async ({ page }) => {
  const region = specialInstructionsRegion(page);
  await revealEditButton(region);
  await expect(editButton(region)).toBeHidden();
});

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

async function openEditor(page: Page): Promise<void> {
  const region = specialInstructionsRegion(page);
  await revealEditButton(region);
  await editButton(region).click();
  await expect(editorTextbox(region)).toBeVisible();
}

const seededImageIds = (testContext: TestContext): string[] => {
  expect(testContext.specialInstructions.imageIds, 'no images were seeded by an earlier step').toBeDefined();
  return testContext.specialInstructions.imageIds!;
};

/**
 * Run `save` and check the metadata editor accepted the metadata it sends for each of the seeded
 * images. This confirms the requests succeeded, not what was stored.
 */
async function expectSaveAccepted(page: Page, testContext: TestContext, save: () => Promise<void>): Promise<void> {
  const isSave = (id: string) => (response: Response) =>
    response.request().method() === 'PUT' && new URL(response.url()).pathname === `/metadata/${id}/metadata`;
  const ids = seededImageIds(testContext);
  const [responses] = await Promise.all([
    Promise.all(ids.map((id) => page.waitForResponse(isSave(id)))),
    save(),
  ]);
  for (const [index, response] of responses.entries()) {
    expect(response.ok(), `saving the special instructions of ${ids[index]}: ${await response.text()}`).toBeTruthy();
  }
}

Given('I have opened the special instructions editor on that image', async ({ page, testContext }) => {
  await openSeededImage(page, testContext);
  await openEditor(page);
});

When('I choose to edit the special instructions', async ({ page }) => {
  await openEditor(page);
});

When('I enter {string} and save the special instructions', async ({ page, testContext }, text: string) => {
  const region = specialInstructionsRegion(page);
  await editorTextbox(region).fill(text);
  await expectSaveAccepted(page, testContext, () => saveButton(region).click());
});

When('I edit the special instructions to {string} and save', async ({ page, testContext }, text: string) => {
  await openEditor(page);
  const region = specialInstructionsRegion(page);
  await editorTextbox(region).fill(text);
  await expectSaveAccepted(page, testContext, () => saveButton(region).click());
});

When('I enter {string} and cancel the special instructions editor', async ({ page }, text: string) => {
  const region = specialInstructionsRegion(page);
  await editorTextbox(region).fill(text);
  await cancelButton(region).click();
});

/** Keys the editor handles: a modifier with Enter saves, Escape cancels, Enter alone adds a line. */
const SAVE_SHORTCUTS = ['Control+Enter', 'Meta+Enter'];

defineParameterType({
  name: 'editorKey',
  regexp: oneOf([...SAVE_SHORTCUTS, 'Escape', 'Enter']),
});

When('I enter {string} and press {editorKey}', async ({ page, testContext }, text: string, key: string) => {
  const textbox = editorTextbox(specialInstructionsRegion(page));
  await textbox.fill(text);
  if (SAVE_SHORTCUTS.includes(key)) {
    await expectSaveAccepted(page, testContext, () => textbox.press(key));
  } else {
    await textbox.press(key);
  }
});

Then('a special instructions text box containing {string} is shown', async ({ page }, text: string) => {
  await expect(editorTextbox(specialInstructionsRegion(page))).toHaveValue(text);
});

// Kahuna moves the cursor to the end once the text has loaded, after a short delay.
Then('the text cursor is at the end of the text', async ({ page }) => {
  const textbox = editorTextbox(specialInstructionsRegion(page));
  const { length } = await textbox.inputValue();
  await expect(textbox).toHaveJSProperty('selectionStart', length);
  await expect(textbox).toHaveJSProperty('selectionEnd', length);
});

Then('the special instructions editor offers Cancel and Save buttons', async ({ page }) => {
  const region = specialInstructionsRegion(page);
  await expect(cancelButton(region)).toBeVisible();
  await expect(saveButton(region)).toBeVisible();
});

Then('the special instructions editor closes', async ({ page }) => {
  await expect(editorTextbox(specialInstructionsRegion(page))).toBeHidden();
});

Then('the special instructions editor is still open', async ({ page }) => {
  await expect(editorTextbox(specialInstructionsRegion(page))).toBeVisible();
});

Then(
  'the special instructions text box contains a new line after {string}',
  async ({ page }, text: string) => {
    await expect(editorTextbox(specialInstructionsRegion(page))).toHaveValue(`${text}\n`);
  },
);

// Thrall indexes the save asynchronously, so wait for media-api to serve it before reloading.
Then(
  "the image's special instructions are still {string} after a reload",
  async ({ page, testContext }, text: string) => {
    expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
    await expectSpecialInstructions(page, testContext.imageId!, text);
    await page.reload();
    await expect(specialInstructionsRegion(page).getByText(text, { exact: true })).toBeVisible();
  },
);

// Thrall indexes each image's save asynchronously, so poll media-api for each.
Then('both images have the special instructions {string}', async ({ page, testContext }, text: string) => {
  for (const id of seededImageIds(testContext)) {
    await expectSpecialInstructions(page, id, text);
  }
});

// ---------------------------------------------------------------------------
// Metadata templates
// ---------------------------------------------------------------------------

const TEMPLATE_SPECIAL_INSTRUCTIONS = E2E_SPECIAL_INSTRUCTIONS_TEMPLATE.fields.find(
  ({ name }) => name === 'specialInstructions',
)!.value;

When('I choose a metadata template that sets different special instructions', async ({ page }) => {
  await chooseMetadataTemplate(page, E2E_SPECIAL_INSTRUCTIONS_TEMPLATE.templateName);
});

When(
  'I choose a metadata template that changes the byline but not the special instructions',
  async ({ page }) => {
    const fields = E2E_IMAGE_METADATA_TEMPLATE.fields.map(({ name }) => name);
    expect(fields, `the fields the "${E2E_IMAGE_METADATA_TEMPLATE.templateName}" template sets`).toContain('byline');
    expect(fields).not.toContain('specialInstructions');
    await chooseMetadataTemplate(page, E2E_IMAGE_METADATA_TEMPLATE.templateName);
  },
);

Given(
  "a metadata template's special instructions are being previewed on the image",
  async ({ page, testContext }) => {
    await openSeededImage(page, testContext);
    await chooseMetadataTemplate(page, E2E_SPECIAL_INSTRUCTIONS_TEMPLATE.templateName);
    await expect(
      specialInstructionsRegion(page).getByText(TEMPLATE_SPECIAL_INSTRUCTIONS, { exact: true }),
    ).toBeVisible();
  },
);

// A preview replaces the section's text, with no editor, until the template is applied or cancelled.
Then(
  "the special instructions section shows the template's special instructions( as a preview)",
  async ({ page }) => {
    const region = specialInstructionsRegion(page);
    await expect(region.getByText(TEMPLATE_SPECIAL_INSTRUCTIONS, { exact: true })).toBeVisible();
    await expect(editorTextbox(region)).toBeHidden();
  },
);
