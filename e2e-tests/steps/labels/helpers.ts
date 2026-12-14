/**
 * Locators and checks for labels. The same widgets host them on every surface: gr-add-label
 * adds them, and a ui-list-editor lists them (kahuna/public/js/edits): the info panel variant
 * in the single image view and the search page's info panel, the compact one on search result
 * cards and the upload one on the upload page.
 */
import type { Locator, Page } from '@playwright/test';
import { indexedLabels, seedLabels, storedLabels } from '../../setup/seed-labels.ts';
import { expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { grouping, uploadedImageIds } from '../upload/helpers.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { selectedImageIds, showForSelection } from '../utils/search-selection.ts';
import { escapeRegExp } from '../utils/text.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';

type Scope = Page | Locator;

const pageOf = (scope: Scope): Page => ('page' in scope ? scope.page() : scope);

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

/**
 * Index a disposable copy of the plain image, give it `labels` through the metadata editor,
 * and return its id once media-api's searches find it with them.
 */
export async function seedLabelledImage(
  seedImage: SeedImage,
  labels: string[] = [],
  { uploadedBy, description }: ImageOwner & { description?: string } = {},
): Promise<string> {
  const id = await seedImage(PLAIN_IMAGE._source, {
    ...(uploadedBy ? { uploadedBy } : {}),
    ...(description ? { metadata: { description } } : {}),
  });
  if (labels.length > 0) await seedLabels(id, labels);
  return id;
}

/**
 * Seed a copy for each entry of `labelsPerImage` and show them in search results, in order, as
 * the images later steps select, matching `query` if one is given. The first is also "the image".
 */
export async function showImagesWithLabels(
  { page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext },
  labelsPerImage: string[][],
  query?: string,
): Promise<void> {
  // The copies match a free-text query by their description.
  const description = query ? `E2E ${query}` : undefined;
  const ids = await Promise.all(labelsPerImage.map((labels) => seedLabelledImage(seedImage, labels, { description })));
  testContext.imageId = ids[0];
  await showForSelection(page, testContext, ids, query);
}

// ---------------------------------------------------------------------------
// Listed labels and the add label form, on any surface
// ---------------------------------------------------------------------------

/** The Labels section of the image metadata panel within `scope`. */
export const labelsRegion = (scope: Scope) => scope.getByRole('region', { name: 'Labels', exact: true });

/**
 * The link that searches for `label`. Its name says so, except on the upload page, where it is
 * just the label. The compact list on result cards is given no element name, so its links are
 * named without the trailing " label".
 */
export const labelLink = (scope: Scope, label: string) =>
  scope.getByRole('link', { name: new RegExp(`^(Search images by )?${escapeRegExp(label)}( label)?$`) });

/** Every label link within `scope`, except on the upload page (see uploadLabelLinks). */
export const labelLinks = (scope: Scope) => scope.getByRole('link', { name: /^Search images by / });

/** The list item of `label` within `scope`, holding its link and buttons. */
export const labelItem = (scope: Scope, label: string) =>
  scope.getByRole('listitem').filter({ has: labelLink(pageOf(scope), label) });

/** gr-add-label's button, which keeps this name while it shows it is adding. */
export const addLabelButton = (scope: Scope) => scope.getByRole('button', { name: 'Add label to image', exact: true });

export const labelField = (scope: Scope) => scope.getByRole('textbox', { name: 'New label', exact: true });

// The form's buttons are named by their icons' ligatures (and their text, where it shows), so
// find them by their titles, which say what they do.
export const saveLabelButton = (scope: Scope) => scope.getByTitle('Save new label', { exact: true });
export const cancelLabelButton = (scope: Scope) => scope.getByTitle('Close', { exact: true });

/** The info panel's button that adds a label some selected images have to the rest. */
export const applyLabelToAllButton = (item: Locator) => item.getByTitle('Apply label to all', { exact: true });

/** The info panel's remove button, whose title says whether it removes from several images. */
export const removeLabelButton = (item: Locator) => item.getByRole('button', { name: 'Remove label', exact: true });

/** Open the add label form, and wait for it to focus its field, as it does just after it opens. */
export async function openAddLabelForm(scope: Locator): Promise<void> {
  // Result cards only show the button while hovered.
  await scope.hover();
  await addLabelButton(scope).click();
  // Typing before then can be lost: focusing it moves the cursor, mid-way through `fill`.
  await expect(labelField(scope)).toBeFocused();
}

/** Open the add label form, enter `labels` (comma-separated) and save them. */
export async function addLabels(scope: Locator, labels: string): Promise<void> {
  await openAddLabelForm(scope);
  await labelField(scope).fill(labels);
  await saveLabelButton(scope).click();
  // The form closes as soon as the labels are sent, before they are saved.
  await expect(labelField(scope)).toBeHidden();
}

/** Every one of `labels` is listed within `scope`. */
export async function expectLabelsShown(scope: Scope, labels: string[]): Promise<void> {
  for (const label of labels) await expect(labelLink(scope, label)).toBeVisible();
}

/** Exactly `labels` are listed within `scope`, as `links` (by default, its label links). */
export async function expectOnlyLabelsShown(scope: Scope, labels: string[], links = labelLinks(scope)): Promise<void> {
  await expectLabelsShown(scope, labels);
  await expect(links).toHaveCount(labels.length);
}

/** A suggestion offered while typing a label, which the field searches for as each key is released. */
export const labelSuggestion = (page: Page, label: string) =>
  page.getByRole('listbox').getByRole('option', { name: label, exact: true });

// ---------------------------------------------------------------------------
// The upload page
// ---------------------------------------------------------------------------

/** An upload's labels: the field container its "Labels" heading sits in. */
export const uploadLabels = (job: Locator) =>
  grouping(job)
    .locator('.result-editor__field-container')
    .filter({ has: job.page().getByText('Labels', { exact: true }) });

/** Every label link of an upload's labels, which are named by the label alone. */
export const uploadLabelLinks = (labels: Locator) => labels.getByRole('listitem').getByRole('link');

/** The upload's button that applies its labels to all current uploads, shown for several. */
export const applyLabelsToAllUploadsButton = (job: Locator) =>
  uploadLabels(job).getByTitle('Apply these labels to all your current uploads', { exact: true });

/** The prompt the apply-to-all button turns into for an upload with no labels. */
export const removeAllLabelsPrompt = (job: Locator) =>
  uploadLabels(job).getByRole('button', { name: /Remove ALL labels in job\?/ });

/** The upload's remove button for `label`, which has only its icon and title. */
export const removeUploadLabelButton = (job: Locator, label: string) =>
  labelItem(uploadLabels(job), label).getByTitle('Remove label', { exact: true });

// ---------------------------------------------------------------------------
// What the Grid stored
// ---------------------------------------------------------------------------

/** Which images a step about saved labels means, found from what earlier steps recorded. */
export type ImagesOf = (testContext: TestContext) => string[];

export const LABELLED_IMAGES: Record<string, ImagesOf> = {
  'the image': (testContext) => {
    expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
    return [testContext.imageId!];
  },
  'each image': selectedImageIds,
  'the uploaded image': (testContext) => uploadedImageIds(testContext).slice(0, 1),
  'each uploaded image': uploadedImageIds,
};

/**
 * Wait for the metadata editor to store exactly `labels` for each image, and for media-api to
 * serve them.
 */
export async function expectLabelsSaved(ids: string[], labels: string[]): Promise<void> {
  const expected = [...labels].sort();
  for (const id of ids) {
    await expect.poll(() => storedLabels(id), { message: `the stored labels of ${id}` }).toEqual(expected);
    await expect.poll(() => indexedLabels(id), { message: `the labels media-api serves for ${id}` }).toEqual(expected);
  }
}
