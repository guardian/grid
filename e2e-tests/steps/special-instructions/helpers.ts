/**
 * Locators and seeding for the special instructions section of the image metadata panel
 * (kahuna/public/js/components/gr-image-metadata). The same section is shown in the single
 * image view and in the search page's info panel.
 */
import type { Locator, Page } from '@playwright/test';
import { findSeededImage } from '../../setup/image-fixtures.ts';
import type { SeedImage } from '../setup.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';

export const specialInstructionsRegion = (page: Page) =>
  page.getByRole('region', { name: 'Special instructions', exact: true });

// includeHidden so that `toBeHidden` checks the button itself, not that the name is wrong.
export const editButton = (region: Locator) =>
  region.getByRole('button', { name: '✎', exact: true, includeHidden: true });

/** The editor's textarea has no label of its own; it is the only text box in the section. */
export const editorTextbox = (region: Locator) => region.getByRole('textbox');

// Not exact: each button's name also includes its icon's ligature text (see gr-icon-label).
export const saveButton = (region: Locator) => region.getByRole('button', { name: 'Save' });
export const cancelButton = (region: Locator) => region.getByRole('button', { name: 'Cancel' });

/** The edit button only shows while the section is hovered. */
export async function revealEditButton(region: Locator): Promise<void> {
  await region.hover();
}

/** media-api adds usage instructions to images in this category (see E2E_USAGE_INSTRUCTIONS). */
const AGENCY_RIGHTS = findSeededImage(
  'in the "agency" usage rights category',
  (source) => source.usageRights?.category === 'agency',
)._source.usageRights;

export interface SpecialInstructionsImage {
  /** Who uploaded the image; by default not a test account, so only edit_metadata grants editing it. */
  uploadedBy?: string;
  specialInstructions?: string;
  /** Give the image a usage rights category that media-api derives usage instructions from. */
  withUsageInstructions?: boolean;
}

/** Index a disposable copy of the plain image with the given special instructions, and return its id. */
export async function seedSpecialInstructionsImage(
  seedImage: SeedImage,
  { uploadedBy, specialInstructions, withUsageInstructions }: SpecialInstructionsImage,
): Promise<string> {
  const { specialInstructions: _, ...metadata } = (PLAIN_IMAGE._source.metadata ?? {}) as Record<string, unknown>;
  return seedImage(PLAIN_IMAGE._source, {
    metadata: specialInstructions === undefined ? metadata : { ...metadata, specialInstructions },
    ...(uploadedBy && { uploadedBy }),
    ...(withUsageInstructions && { usageRights: structuredClone(AGENCY_RIGHTS) }),
  });
}
