/** Steps for viewing and editing an image's special instructions. */
import { defineParameterType } from 'playwright-bdd';
import { E2E_USAGE_INSTRUCTIONS } from '../../setup/config.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { updateImageCopy } from '../../setup/seed-image.ts';
import { Given, Then, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { imageMetadata } from '../utils/api/media-api.ts';
import { oneOf } from '../utils/parameter-types.ts';
import {
  editButton,
  revealEditButton,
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
