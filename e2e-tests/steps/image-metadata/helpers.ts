/**
 * Fields, seeding and locators for the "Image metadata" section of the single image view and
 * the search page's info panel.
 */
import type { Locator, Page } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import { oneOf } from '../utils/parameter-types.ts';

type Metadata = NonNullable<ImageSource['metadata']>;

/** A metadata field as image-metadata.feature names it. */
export interface MetadataField {
  /** The name the feature file uses, e.g. "date taken". */
  name: string;
  /** The image's `metadata` keys that hold it; location has one per part. */
  keys: string[];
  /** Whether it holds a list of values, e.g. people. */
  list?: boolean;
  /** Its heading in the section, if it has one of its own. */
  label?: string;
  /** The accessible name of its ✎ button, if it can be edited on its own. */
  editLabel?: string;
}

const FIELDS: MetadataField[] = [
  { name: 'date taken', keys: ['dateTaken'], label: 'Taken on', editLabel: 'Edit date taken' },
  { name: 'byline', keys: ['byline'], label: 'By', editLabel: 'Edit byline' },
  { name: 'credit', keys: ['credit'], label: 'Credit', editLabel: 'Edit credit' },
  { name: 'copyright', keys: ['copyright'], label: 'Copyright', editLabel: 'Edit copyright' },
  {
    name: 'location',
    keys: ['subLocation', 'city', 'state', 'country'],
    label: 'Location',
    editLabel: 'Edit location',
  },
  { name: 'sublocation', keys: ['subLocation'] },
  { name: 'city', keys: ['city'] },
  { name: 'state', keys: ['state'] },
  { name: 'country', keys: ['country'] },
  { name: 'subject', keys: ['subjects'], list: true },
  { name: 'subjects', keys: ['subjects'], list: true, label: 'Subjects' },
  { name: 'person', keys: ['peopleInImage'], list: true },
  { name: 'people', keys: ['peopleInImage'], list: true, label: 'People' },
];

const FIELDS_BY_NAME = new Map(FIELDS.map((field) => [field.name, field]));

/** A metadata field named as in image-metadata.feature, e.g. `the image has no {metadataField} metadata`. */
defineParameterType({
  name: 'metadataField',
  // Longest first, so a name is never matched by a shorter one it starts with.
  regexp: oneOf([...FIELDS_BY_NAME.keys()].sort((a, b) => b.length - a.length)),
  transformer: (name): MetadataField => FIELDS_BY_NAME.get(name)!,
});

/**
 * Metadata overrides that give `field` the single value `value`, or remove it when `value` is
 * undefined, for `seedImage`'s `metadata` override (which merges).
 */
export function metadataWith(field: MetadataField, value: string | undefined): Metadata {
  if (value !== undefined && field.keys.length > 1) {
    throw new Error(`Give the ${field.name} one part at a time, not "${value}"`);
  }
  const stored = value === undefined ? undefined : field.list ? [value] : value;
  return Object.fromEntries(field.keys.map((key) => [key, stored]));
}

/** The "Image metadata" section within `scope`: the single image view, or the info panel. */
export const imageMetadata = (scope: Page | Locator) =>
  scope.getByRole('region', { name: 'Image metadata', exact: true });

/**
 * The ✎ button that edits `field` in the section within `scope`. It only shows while its field
 * is hovered, so call revealEditButton first. includeHidden so that `toBeHidden` checks the
 * button itself, not that the name is wrong.
 */
export function editButton(scope: Page | Locator, field: MetadataField): Locator {
  return imageMetadata(scope).getByRole('button', editButtonRole(field));
}

function editButtonRole(field: MetadataField) {
  if (!field.editLabel) throw new Error(`The ${field.name} has no edit button of its own`);
  return { name: field.editLabel, exact: true, includeHidden: true };
}

/** Hover `field`, which shows its ✎ button to a user who can edit it. */
export async function revealEditButton(scope: Page | Locator, field: MetadataField): Promise<void> {
  const page = 'page' in scope ? scope.page() : scope;
  await imageMetadata(scope)
    .getByRole('definition')
    .filter({ has: page.getByRole('button', editButtonRole(field)) })
    .hover();
}

/** The field with the heading `label`, e.g. "Taken on", as the feature file names it. */
export function fieldWithLabel(label: string): MetadataField {
  const field = FIELDS.find((f) => f.label === label);
  if (!field) throw new Error(`No image metadata field has the heading "${label}"`);
  return field;
}
