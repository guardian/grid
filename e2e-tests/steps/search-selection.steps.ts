/** Steps for selecting images in search results that more than one feature uses. */
import { Given } from './setup.ts';
import { selectImages, selectedImageIds } from './utils/search-selection.ts';

Given('I( have) select(ed) the/both image(s)', async ({ page, testContext }) => {
  await selectImages(page, selectedImageIds(testContext));
});
