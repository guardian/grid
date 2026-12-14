/**
 * Locators and seeding for the syndication rights section of the image metadata panel
 * (kahuna/public/js/components/gr-syndication-rights). The same section is shown in the single
 * image view and in the search page's info panel.
 */
import type { Page } from '@playwright/test';
import type { ImageOverrides } from '../../setup/seed-image.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';

export const syndicationRightsRegion = (page: Page) =>
  page.getByRole('region', { name: 'Syndication rights', exact: true });

/** One RCS right; `acquired` is left out when undefined, as RCS may not send it. */
const right = (acquired: boolean | undefined) => ({
  rightCode: 'SYND',
  ...(acquired !== undefined && { acquired }),
  properties: [],
});

/**
 * The rights a seeded image's syndication rights hold, by how a step describes them. Kahuna
 * counts the rights as acquired when any right has `acquired: true`.
 */
export const SYNDICATION_RIGHTS = {
  'one acquired right': [right(true)],
  'one acquired right and one unacquired right': [right(true), right(false)],
  'one unacquired right': [right(false)],
  'one right with no acquired status': [right(undefined)],
  'no rights': [],
} as const;

export type SyndicationRightsDescription = keyof typeof SYNDICATION_RIGHTS;

/**
 * Overrides for a disposable image copy with the syndication rights `rights` describes, or with
 * none when `rights` is undefined. The fixture images have no syndication rights.
 */
export function syndicationRightsOverrides(
  { uploadedBy }: ImageOwner,
  rights?: SyndicationRightsDescription,
): ImageOverrides {
  return {
    ...(uploadedBy && { uploadedBy }),
    ...(rights && {
      syndicationRights: {
        published: '2024-01-01T00:00:00.000Z',
        suppliers: [],
        rights: structuredClone(SYNDICATION_RIGHTS[rights]),
        isInferred: false,
      },
    }),
  };
}
