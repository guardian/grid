/** Steps for opening the "Image metadata" section on each surface that shows it. */
import type { Page } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { Given, When, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import {
  deselectImage,
  infoPanel,
  seedForSelection,
  selectImage,
  selectImages,
  selectedImageIds,
  showForSelection,
} from '../utils/search-selection.ts';
import { openSeededImage } from '../utils/single-image.ts';
import { imageMetadata, seedTheImage } from './helpers.ts';
import { oneOf } from '../utils/parameter-types.ts';

const METADATA_SURFACES = ['single image view', 'search results panel'] as const;
type MetadataSurface = (typeof METADATA_SURFACES)[number];

defineParameterType({
  name: 'metadataSurface',
  regexp: oneOf(METADATA_SURFACES),
  transformer: (name) => name as MetadataSurface,
});

const theImageId = (testContext: TestContext): string => {
  expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
  return testContext.imageId!;
};

const OPEN: Record<MetadataSurface, (page: Page, testContext: TestContext) => Promise<void>> = {
  'single image view': openSeededImage,
  'search results panel': async (page, testContext) => {
    const ids = [theImageId(testContext)];
    await showForSelection(page, testContext, ids);
    await selectImages(page, ids);
    await expect(imageMetadata(infoPanel(page))).toBeVisible();
  },
};

Given(
  'I( have) open(ed) the image in the {metadataSurface}',
  async ({ page, testContext }, surface: MetadataSurface) => {
    await OPEN[surface](page, testContext);
  },
);

Given('I uploaded the image', async ({ seedImage, testContext }) => {
  await seedTheImage({ seedImage, testContext }, { uploadedBy: TEST_ACCOUNTS.restricted });
});

// In this order, so that my upload is the first selected (see the scenario's comment).
Given(
  'an image I uploaded and an image someone else uploaded are shown in search results',
  async ({ page, seedImage, testContext }) => {
    await seedForSelection({ page, seedImage, testContext }, [{ uploadedBy: TEST_ACCOUNTS.restricted }, {}]);
  },
);

When('I deselect the image and select it again', async ({ page, testContext }) => {
  const [id] = selectedImageIds(testContext);
  await deselectImage(page, id);
  // Nothing is selected, so the panel drops the section, to rebuild it from the search results.
  await expect(imageMetadata(page)).toHaveCount(0);
  await selectImage(page, id);
  await expect(imageMetadata(infoPanel(page))).toBeVisible();
});
