/**
 * Fields, seeding and locators for the "Image metadata" section
 * (kahuna/public/js/components/gr-image-metadata) of the single image view and the search
 * page's info panel.
 */
import type { Locator, Page } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import { expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { imageMetadata as mediaApiMetadata } from '../utils/api/media-api.ts';
import { fieldHeadingIn, fieldValueIn } from '../utils/fields.ts';
import { oneOf } from '../utils/parameter-types.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';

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
  /** How its search links name it, e.g. "Search images by Reuters credit". */
  searchName?: string;
  /** Its heading in the location editor, for a part of the location. */
  formLabel?: string;
}

const FIELDS: MetadataField[] = [
  { name: 'date taken', keys: ['dateTaken'], label: 'Taken on', editLabel: 'Edit date taken' },
  { name: 'byline', keys: ['byline'], label: 'By', editLabel: 'Edit byline', searchName: 'byline' },
  { name: 'credit', keys: ['credit'], label: 'Credit', editLabel: 'Edit credit', searchName: 'credit' },
  {
    name: 'copyright',
    keys: ['copyright'],
    label: 'Copyright',
    editLabel: 'Edit copyright',
    searchName: 'copyright',
  },
  {
    name: 'location',
    keys: ['subLocation', 'city', 'state', 'country'],
    label: 'Location',
    editLabel: 'Edit location',
  },
  { name: 'sublocation', keys: ['subLocation'], searchName: 'subLocation', formLabel: 'Sublocation' },
  { name: 'city', keys: ['city'], searchName: 'city', formLabel: 'City' },
  { name: 'state', keys: ['state'], searchName: 'state', formLabel: 'State' },
  { name: 'country', keys: ['country'], searchName: 'country', formLabel: 'Country' },
  { name: 'subject', keys: ['subjects'], list: true, searchName: 'subject' },
  { name: 'subjects', keys: ['subjects'], list: true, label: 'Subjects', searchName: 'subject' },
  { name: 'person', keys: ['peopleInImage'], list: true, searchName: 'person' },
  { name: 'people', keys: ['peopleInImage'], list: true, label: 'People', searchName: 'person' },
  // Shown in a section of its own, beside "Image metadata" (see steps/keywords).
  { name: 'keyword', keys: ['keywords'], list: true, searchName: 'keyword' },
  // Shown only in the single image view's "Additional metadata" section.
  { name: "supplier's reference", keys: ['suppliersReference'] },
  { name: 'source', keys: ['source'] },
  { name: 'byline title', keys: ['bylineTitle'] },
];

const FIELDS_BY_NAME = new Map(FIELDS.map((field) => [field.name, field]));

/** The parts of a location, in the order Kahuna shows them. */
export const LOCATION_PARTS = ['sublocation', 'city', 'state', 'country'].map((name) => FIELDS_BY_NAME.get(name)!);

// Longest first, so a name is never matched by a shorter one it starts with.
const fieldName = oneOf([...FIELDS_BY_NAME.keys()].sort((a, b) => b.length - a.length));
const LIST_SEPARATOR = /, | and | or /;

/** A metadata field named as in image-metadata.feature, e.g. `the image has no {metadataField} metadata`. */
defineParameterType({
  name: 'metadataField',
  regexp: fieldName,
  transformer: (name): MetadataField => FIELDS_BY_NAME.get(name)!,
});

/** One or more metadata fields, e.g. `byline, credit and copyright` or `byline or credit`. */
defineParameterType({
  name: 'metadataFields',
  regexp: new RegExp(`(?:${fieldName.source})(?:(?:${LIST_SEPARATOR.source})(?:${fieldName.source}))*`),
  transformer: (names): MetadataField[] => names.split(LIST_SEPARATOR).map(fieldNamed),
});

/** The field named `name` in the feature file, e.g. a row of a location table. */
export function fieldNamed(name: string): MetadataField {
  const field = FIELDS_BY_NAME.get(name);
  if (!field) throw new Error(`No image metadata field is called "${name}"`);
  return field;
}

/** The field with the heading `label`, e.g. "Taken on", as the feature file names it. */
export function fieldWithLabel(label: string): MetadataField {
  const field = FIELDS.find((f) => f.label === label);
  if (!field) throw new Error(`No image metadata field has the heading "${label}"`);
  return field;
}

/**
 * Metadata overrides that give `field` the value `value` (several, for a list), or remove it
 * when `value` is undefined, for `seedImage`'s `metadata` override (which merges).
 */
export function metadataWith(field: MetadataField, value: string | string[] | undefined): Metadata {
  if (value !== undefined && field.keys.length > 1) {
    throw new Error(`Give the ${field.name} one part at a time, not "${value}"`);
  }
  const values = typeof value === 'string' ? [value] : value;
  const stored = values === undefined ? undefined : field.list ? values : values.join(', ');
  return Object.fromEntries(field.keys.map((key) => [key, stored]));
}

/**
 * Seed the disposable copy "the image" steps refer to. Scenarios describe the image in one
 * `Given`, so a second one is a mistake in the feature rather than something to merge.
 */
export async function seedTheImage(
  { seedImage, testContext }: { seedImage: SeedImage; testContext: TestContext },
  overrides: Partial<ImageSource>,
): Promise<void> {
  if (testContext.imageId) throw new Error('The image was already seeded by an earlier step');
  testContext.imageId = await seedImage(PLAIN_IMAGE._source, overrides);
}

/** The "Image metadata" section within `scope`: the single image view, or the info panel. */
export const imageMetadata = (scope: Page | Locator) =>
  scope.getByRole('region', { name: 'Image metadata', exact: true });

/** The heading of the field labelled `label`, e.g. "Taken on", when it is shown. */
export const fieldHeading = (scope: Page | Locator, label: string) => fieldHeadingIn(imageMetadata(scope), label);

/** The value of the field labelled `label`. */
export const fieldValue = (scope: Page | Locator, label: string) => fieldValueIn(imageMetadata(scope), label);

/** Wait for the section to render, so a field missing from it is not one still loading. */
export async function expectSectionShown(scope: Page | Locator): Promise<void> {
  // Every image shows when it was taken, even if that is unknown.
  await expect(fieldHeading(scope, 'Taken on')).toBeVisible();
}

/** Check the field shows `text`, ignoring the hidden ✎ button and editors. */
export async function expectFieldShows(scope: Page | Locator, label: string, text: string): Promise<void> {
  await expect(fieldValue(scope, label)).toHaveText(text, { useInnerText: true });
}

/**
 * Check each row's field (by heading) shows its text, softly, so one failure doesn't hide the
 * rest. A blank text cell is read as an empty string.
 */
export async function expectFieldsShow(scope: Page | Locator, rows: string[][]): Promise<void> {
  for (const [label, text] of rows) {
    await expect.soft(fieldValue(scope, label), `the "${label}" field`).toHaveText(text, { useInnerText: true });
  }
}

function editButtonRole(field: MetadataField) {
  if (!field.editLabel) throw new Error(`The ${field.name} has no edit button of its own`);
  // includeHidden so that `toBeHidden`/`toHaveCount(0)` check the button itself, not its name.
  return { name: field.editLabel, exact: true, includeHidden: true };
}

/** The ✎ button that edits `field`. It only shows while its field is hovered (see revealEditButton). */
export const editButton = (scope: Page | Locator, field: MetadataField): Locator =>
  imageMetadata(scope).getByRole('button', editButtonRole(field));

/** Hover `field`, which shows its ✎ button to a user who can edit it. */
export async function revealEditButton(scope: Page | Locator, field: MetadataField): Promise<void> {
  const page = 'page' in scope ? scope.page() : scope;
  await imageMetadata(scope)
    .getByRole('definition')
    .filter({ has: page.getByRole('button', editButtonRole(field)) })
    .hover();
}

/** Open the editor of `field`, as a user would: hover it, then click its ✎ button. */
export async function startEditing(scope: Page | Locator, field: MetadataField): Promise<void> {
  await revealEditButton(scope, field);
  await editButton(scope, field).click();
}

/** The input of the open editor of the field labelled `label`; its only input. */
export const editorInput = (scope: Page | Locator, label: string) => fieldValue(scope, label).locator('input');

// Not exact: each button's name also includes its icon's ligature text (see gr-icon-label).
export const saveButton = (scope: Page | Locator) => imageMetadata(scope).getByRole('button', { name: 'Save' });
export const cancelButton = (scope: Page | Locator) => imageMetadata(scope).getByRole('button', { name: 'Cancel' });

/** Open `field`'s editor and enter `value`, without saving it. */
export async function enterValue(scope: Page | Locator, field: MetadataField, value: string): Promise<void> {
  await startEditing(scope, field);
  const input = editorInput(scope, field.label!);
  // xeditable focuses the input just after it opens; filling before then can append to the old value.
  await expect(input).toBeFocused();
  await input.fill(value);
  await expect(input).toHaveValue(value);
}

/** The link that searches for other images with `value` in `field`. */
const searchLinkRole = (field: MetadataField, value: string) =>
  ({ name: `Search images by ${value} ${field.searchName}`, exact: true }) as const;

export const searchLink = (scope: Page | Locator, field: MetadataField, value: string) =>
  imageMetadata(scope).getByRole('link', searchLinkRole(field, value));

/** An item of a list field, e.g. a person, which holds its search link and its buttons. */
export function listItem(scope: Page | Locator, field: MetadataField, value: string): Locator {
  const page = 'page' in scope ? scope.page() : scope;
  // Kahuna's list editor renders <li>s straight into the field's <dd>, with no list around them.
  return imageMetadata(scope).locator('li').filter({ has: page.getByRole('link', searchLinkRole(field, value)) });
}

/** Wait for media-api to serve the image with `check` passing on its metadata, once thrall has indexed it. */
export async function expectStoredMetadata(
  page: Page,
  imageId: string,
  description: string,
  check: (metadata: Record<string, unknown>) => void,
): Promise<void> {
  await expect(async () => check(await mediaApiMetadata(page, imageId)), description).toPass();
}
