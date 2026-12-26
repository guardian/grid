import type { Page } from '@playwright/test';
import * as upstream from '../../../../../e2e-tests/steps/rights-and-restrictions/helpers.ts';
import { openImage } from '../utils/single-image.ts';
import { selectImages, showInSearch } from '../utils/search-selection.ts';

export * from '../../../../../e2e-tests/steps/rights-and-restrictions/helpers.ts';

const rightsSection = (page: Page) => page.locator('[data-metadata-field="rights"]');

// The single image view surface is private upstream, but every caller reaches it through this
// object (the default surface of a new page), so replacing its members covers them all.
Object.assign(upstream.rightsSurface({} as Page), {
  open: (page: Page, [image]: upstream.OpenedImage[]) => openImage(page, image.id),
  section: rightsSection,
  editButton: (page: Page) => rightsSection(page).getByRole('button', {
    name: 'Edit Rights & restrictions', exact: true, includeHidden: true,
  }),
});

const searchPage = {} as Page;
upstream.useRightsSurface(searchPage, 'search results panel');
Object.assign(upstream.rightsSurface(searchPage), {
  async open(page: Page, images: upstream.OpenedImage[]) {
    const ids = images.map(image => image.id);
    await showInSearch(page, ids);
    await selectImages(page, ids);
  },
  section: rightsSection,
  editButton: (page: Page) => rightsSection(page).getByRole('button', {
    name: 'Edit Rights & restrictions', exact: true, includeHidden: true,
  }),
});
