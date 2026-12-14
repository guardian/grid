/** Steps for viewing an image's syndication rights, which come from RCS and are read-only. */
import { defineParameterType } from 'playwright-bdd';
import { Given, Then, expect } from '../setup.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import { oneOf } from '../utils/parameter-types.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { seedForSelection } from '../utils/search-selection.ts';
import { SYNDICATION_RIGHTS, syndicationRightsOverrides, syndicationRightsRegion } from './helpers.ts';
import type { SyndicationRightsDescription } from './helpers.ts';

/** The rights an image's syndication rights hold, e.g. `with {syndicationRights}`. */
defineParameterType({
  name: 'syndicationRights',
  regexp: oneOf(Object.keys(SYNDICATION_RIGHTS)),
  transformer: (v) => v as SyndicationRightsDescription,
});

Given('{imageOwner} has no syndication rights information', async ({ seedImage, testContext }, owner: ImageOwner) => {
  testContext.imageId = await seedImage(PLAIN_IMAGE._source, syndicationRightsOverrides(owner));
});

Given(
  '{imageOwner} has syndication rights information with {syndicationRights}',
  async ({ seedImage, testContext }, owner: ImageOwner, rights: SyndicationRightsDescription) => {
    testContext.imageId = await seedImage(PLAIN_IMAGE._source, syndicationRightsOverrides(owner, rights));
  },
);

Given(
  '{imageOwner} with syndication rights information with {syndicationRights} is shown in search results',
  async ({ page, seedImage, testContext }, owner: ImageOwner, rights: SyndicationRightsDescription) => {
    [testContext.imageId] = await seedForSelection({ page, seedImage, testContext }, [
      syndicationRightsOverrides(owner, rights),
    ]);
  },
);

Given(
  '{int} images with syndication rights information are shown in search results',
  async ({ page, seedImage, testContext }, count: number) => {
    const overrides = Array.from({ length: count }, () => syndicationRightsOverrides({}, 'one acquired right'));
    [testContext.imageId] = await seedForSelection({ page, seedImage, testContext }, overrides);
  },
);

Then('the syndication rights section shows {string}', async ({ page }, text: string) => {
  await expect(syndicationRightsRegion(page).getByText(text, { exact: true })).toBeVisible();
});
