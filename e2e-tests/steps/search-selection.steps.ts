/** Steps for selecting images in search results that more than one feature uses. */
import { Given, expect } from './setup.ts';
import { selectImages } from './utils/search-selection.ts';

Given('I( have) select(ed) the/both image(s)', async ({ page, testContext }) => {
  expect(testContext.searchImageIds, 'no images were shown in search results by an earlier step').toBeDefined();
  await selectImages(page, testContext.searchImageIds!);
});
