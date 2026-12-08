/**
 * Locators, seeding and config for the "Additional metadata" section
 * (kahuna/public/js/components/gr-image-metadata) of a single image, in the single image view
 * or the search page's info panel.
 */
import type { Locator, Page } from '@playwright/test';
import { E2E_DOMAIN_METADATA_ALIASES, E2E_SEARCH_FIELD_ALIASES } from '../../setup/config.ts';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import { expect } from '../setup.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import type { MetadataField } from '../image-metadata/helpers.ts';

/** The metadata keys Kahuna shows elsewhere in the panel, so leaves out of this section. */
const SHOWN_ELSEWHERE = new Set([
  'title', 'description', 'copyright', 'keywords', 'byline',
  'credit', 'subLocation', 'city', 'state', 'country',
  'dateTaken', 'specialInstructions', 'subjects', 'peopleInImage',
  'domainMetadata', 'usageInstructions', 'imageType',
]);

/**
 * Overrides that leave the plain fixture with nothing for this section to list: no metadata
 * Kahuna doesn't show elsewhere (e.g. its source), and no identifiers.
 */
export function withNoAdditionalMetadata(): Partial<ImageSource> {
  const metadata = Object.fromEntries(
    Object.keys(PLAIN_IMAGE._source.metadata ?? {})
      .filter((key) => !SHOWN_ELSEWHERE.has(key))
      .map((key) => [key, undefined]),
  );
  return { metadata, identifiers: {} };
}

export const additionalMetadata = (scope: Page | Locator) =>
  scope.getByRole('region', { name: 'Additional metadata', exact: true });

/** The button that shows or hides the section; its name says which it will do. */
export const toggleButton = (scope: Page | Locator, action: 'Show' | 'Hide') =>
  additionalMetadata(scope).getByRole('button', { name: `${action} additional metadata section`, exact: true });

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const fieldHeading = (scope: Page | Locator, label: string) =>
  additionalMetadata(scope)
    .getByRole('term')
    .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*$`) });

/** The value of the field headed `label`: the <dd> after its <dt>, which Kahuna doesn't associate. */
export const fieldValue = (scope: Page | Locator, label: string) =>
  fieldHeading(scope, label).locator('xpath=following-sibling::dd[1]');

/** Show the section, which starts collapsed, and wait for its fields. */
export async function showSection(scope: Page | Locator): Promise<void> {
  await toggleButton(scope, 'Show').click();
  await expect(toggleButton(scope, 'Hide')).toBeVisible();
}

/**
 * Give Kahuna the search alias labelled `label` for `field`, listed in this section or not.
 * media-api reads its aliases at boot, so the alias must be one of E2E_SEARCH_FIELD_ALIASES.
 */
export async function configureSearchAlias(
  page: Page,
  label: string,
  field: MetadataField,
  displayInAdditionalMetadata: boolean,
): Promise<void> {
  const path = `metadata.${field.keys[0]}`;
  const configured = E2E_SEARCH_FIELD_ALIASES.find((alias) => alias.label === label);
  if (configured?.elasticsearchPath !== path) {
    throw new Error(
      `Add a "${label}" alias for ${path} to E2E_SEARCH_FIELD_ALIASES in setup/config.ts, then restart the stack`,
    );
  }
  await setTestClientConfig(page, {
    fieldAliases: [
      ...E2E_SEARCH_FIELD_ALIASES.map((alias) =>
        alias === configured ? { ...alias, displayInAdditionalMetadata } : alias,
      ),
      ...E2E_DOMAIN_METADATA_ALIASES,
    ],
  });
}
