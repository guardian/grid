/**
 * Locators and checks for an image's collections: the "Collections" section of the image
 * metadata panel (gr-image-metadata.html), which the single image view and the search page's
 * info panel host, and its collection picker (gr-collection-overlay, gr-collections-panel).
 */
import type { Locator, Page } from '@playwright/test';
import {
  fetchCollectionsForImageFromCollectionsAPI,
  fetchCollectionsForImageFromSearchAPI,
  pathId,
  seedImageCollections,
} from '../../setup/seed-collections.ts';
import type { CollectionPath } from '../../setup/seed-collections.ts';
import { expect } from '../setup.ts';
import type { SeedImage } from '../setup.ts';
import type { HeldRequests } from '../utils/routes.ts';
import { escapeRegExp } from '../utils/text.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';

/** A collection as the feature files write it, e.g. "Sport/Football", as a path. */
export const toPath = (collection: string): CollectionPath => collection.split('/');

/**
 * Index a disposable copy of the plain image, add it to each of `collections` through the
 * collections service, and return its id once media-api's search finds it in them.
 */
export async function seedCollectionsImage(
  seedImage: SeedImage,
  collections: string[],
  { uploadedBy, description }: ImageOwner & { description?: string } = {},
): Promise<string> {
  const id = await seedImage(PLAIN_IMAGE._source, {
    ...(uploadedBy ? { uploadedBy } : {}),
    ...(description ? { metadata: { description } } : {}),
  });
  if (collections.length > 0) await seedImageCollections(id, collections.map(toPath));
  return id;
}

// ---------------------------------------------------------------------------
// The Collections section
// ---------------------------------------------------------------------------

/** The Collections section of the image metadata panel within `scope`. */
export const collectionsRegion = (scope: Page | Locator) =>
  scope.getByRole('region', { name: 'Collections', exact: true });

/** The collections the section lists, one line each, whether the image's own or a template preview. */
export const collectionItems = (region: Locator) =>
  region.getByRole('definition').locator('.metadata-line__info');

/**
 * The line listing `shown`, e.g. "Sport ▸ Football". The line's text also holds its remove
 * control's icon, so it is found by its link (or, in a template preview, its plain anchor).
 */
export const collectionItem = (region: Locator, shown: string) =>
  collectionItems(region).filter({
    has: region.page().locator('a').filter({ hasText: new RegExp(`^\\s*${escapeRegExp(shown)}\\s*$`) }),
  });

/** The link searching for the images in the collection listed as `shown`. */
export const collectionLink = (region: Locator, shown: string) =>
  collectionItem(region, shown).getByRole('link');

export const removeControls = (scope: Locator) =>
  scope.getByRole('button', { name: 'Remove image from this collection', exact: true });

/** Template previews carry this class (gr-image-metadata.html); the image's own collections don't. */
const PREVIEW_CLASS = /\bresult-editor__field-container__collections-preview\b/;

/** The collection a metadata template would add, highlighted in the section as a preview. */
export const templateCollectionPreview = (region: Locator) =>
  region.locator('.result-editor__field-container__collections-preview');

export async function expectListed(region: Locator, shown: string): Promise<void> {
  await expect(collectionItem(region, shown)).toBeVisible();
}

/** Check the section lists exactly `shown`, in any order. */
export async function expectOnlyListed(region: Locator, shown: string[]): Promise<void> {
  for (const collection of shown) await expectListed(region, collection);
  await expect(collectionItems(region)).toHaveCount(shown.length);
}

export async function expectNoneListed(region: Locator): Promise<void> {
  await expect(region).toBeVisible();
  await expect(collectionItems(region)).toHaveCount(0);
}

/** Check `shown` is listed as one of the image's own collections: a link, with a remove control. */
export async function expectListedAsLinkWithRemoveControl(region: Locator, shown: string): Promise<void> {
  const item = collectionItem(region, shown);
  await expect(item.getByRole('link')).toBeVisible();
  await expect(removeControls(item)).toBeVisible();
}

export async function expectPreviewed(region: Locator, shown: string, previewed: boolean): Promise<void> {
  const anchor = collectionItem(region, shown).locator('a');
  await expect(anchor).toBeVisible();
  await (previewed ? expect(anchor).toHaveClass(PREVIEW_CLASS) : expect(anchor).not.toHaveClass(PREVIEW_CLASS));
}

/** The name `holdCollectionRemovals` holds requests under, for `heldRequests.release`. */
export const COLLECTION_REMOVALS = 'collection removals';

/** Hold requests removing an image from a collection until `heldRequests.release(COLLECTION_REMOVALS)`. */
export const holdCollectionRemovals = (heldRequests: HeldRequests) =>
  heldRequests.hold(COLLECTION_REMOVALS, {
    url: (url) => url.hostname.startsWith('media-collections.') && url.pathname.startsWith('/images/'),
    methods: ['DELETE'],
  });

/** Remove the image from the collection listed as `shown` with its remove control. */
export async function removeFromCollection(region: Locator, shown: string): Promise<void> {
  await removeControls(collectionItem(region, shown)).click();
}

// ---------------------------------------------------------------------------
// The collection picker
// ---------------------------------------------------------------------------

export const addToCollectionButton = (region: Locator) =>
  region.getByRole('button', { name: 'Add image to a collection', exact: true });

/** The picker the section's add button opens; it has no role or label of its own. */
export const collectionPicker = (region: Locator) => region.locator('.collection-overlay');

/** The picker's row for the collection `name`; rows have no role, but carry their name as `data-cy`. */
const pickerRow = (picker: Locator, name: string) =>
  picker.locator(`.node__info[data-cy="${name}-collection"]`);

/**
 * The picker's node for the collection `name`: its row, and its sub-collections below it. The
 * nodes of the collections above it hold the row too; they come first in the page, so the
 * last is its own.
 */
const pickerNode = (picker: Locator, name: string) =>
  picker
    .locator('.hover-parent')
    .filter({ has: picker.page().locator(`.node__info[data-cy="${name}-collection"]`) })
    .last();

/** The picker's control closing it, named by its `close` icon. */
export const pickerCloseControl = (picker: Locator) => picker.getByRole('button', { name: 'close', exact: true });

/** The button choosing the collection `name`, in the picker or under `parent`'s node. */
export const pickerCollection = (scope: Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

export const pickerSubCollection = (picker: Locator, parent: string, name: string) =>
  pickerCollection(pickerNode(picker, parent).locator('.node__children'), name);

/** The picker's Edit/Finished toggle, the only button in its heading. */
export const pickerEditControl = (picker: Locator) =>
  picker.locator('.collection-overlay__collections__heading').getByRole('button');

export async function openPicker(region: Locator): Promise<Locator> {
  await addToCollectionButton(region).click();
  const picker = collectionPicker(region);
  await expect(picker).toBeVisible();
  return picker;
}

/**
 * Show `parent`'s sub-collections, if they are not shown already. The toggle only shows once
 * the collection has sub-collections, and it is named by its icon: `chevron_right` while closed.
 */
export async function expandInPicker(picker: Locator, parent: string): Promise<void> {
  const toggle = pickerRow(picker, parent).locator('.node__toggler');
  await expect(toggle).toBeVisible();
  if (await toggle.getByText('chevron_right', { exact: true }).isVisible()) await toggle.click();
  await expect(toggle.getByText('expand_more', { exact: true })).toBeVisible();
}

/** Choose the collection at `path` in the picker, expanding the collections above it. */
export async function chooseInPicker(picker: Locator, path: CollectionPath): Promise<void> {
  for (const parent of path.slice(0, -1)) await expandInPicker(picker, parent);
  const name = path[path.length - 1];
  await (path.length > 1 ? pickerSubCollection(picker, path[path.length - 2], name) : pickerCollection(picker, name)).click();
}

/**
 * The control adding a sub-collection under `parent`, shown in edit mode. Like the row's other
 * actions, it only shows while the row is hovered, so this hovers it.
 */
export async function addSubCollectionControl(picker: Locator, parent: string): Promise<Locator> {
  const row = pickerRow(picker, parent);
  await row.hover();
  return row.getByTitle('Add a new sub-collection', { exact: true });
}

/**
 * Add the sub-collection `name` under `parent`, with the picker in edit mode. Kahuna adds it
 * without showing it, so this then shows `parent`'s sub-collections.
 */
export async function addSubCollection(picker: Locator, parent: string, name: string): Promise<void> {
  await (await addSubCollectionControl(picker, parent)).click();
  const node = pickerNode(picker, parent);
  await node.getByPlaceholder('e.g. summer2015…', { exact: true }).fill(name);
  await node.getByTitle('Save', { exact: true }).click();
  await expandInPicker(picker, parent);
}

// ---------------------------------------------------------------------------
// What the Grid stored
// ---------------------------------------------------------------------------

/**
 * Wait for the collections service to store `collection` for `imageId` (or not, if `saved` is
 * false), and for media-api's search to find the image in it (or not).
 */
export async function expectSavedInCollection(imageId: string, collection: string, saved: boolean): Promise<void> {
  const id = pathId(toPath(collection));
  const polls = [
    expect.poll(() => fetchCollectionsForImageFromCollectionsAPI(imageId), { message: `the collections stored for ${imageId}` }),
    expect.poll(() => fetchCollectionsForImageFromSearchAPI(imageId), { message: `the collections media-api finds ${imageId} in` }),
  ];
  for (const poll of polls) await (saved ? poll.toContain(id) : poll.not.toContain(id));
}
