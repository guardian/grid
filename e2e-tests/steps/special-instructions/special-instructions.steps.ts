/** Steps for viewing and editing an image's special instructions. */
import { defineParameterType } from 'playwright-bdd';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { updateImageCopy } from '../../setup/seed-image.ts';
import { Given, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { imageMetadata } from '../utils/api/media-api.ts';
import { oneOf } from '../utils/parameter-types.ts';
import { seedSpecialInstructionsImage } from './helpers.ts';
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
