/**
 * Locators and checks for keywords, which are part of an image's metadata. The single image view
 * and the search page's info panel share the Keywords section of gr-image-metadata: an
 * angular-xeditable form adds them, and a ui-list-editor-info-panel lists them. The upload page
 * adds them with gr-add-keyword, and lists them with ui-list-editor-upload.
 */
import type { Locator, Page } from '@playwright/test';
import { expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { grouping, uploadedImageIds } from '../upload/helpers.ts';
import { imageMetadata } from '../utils/api/media-api.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { selectedImageIds, showForSelection } from '../utils/search-selection.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';

type Scope = Page | Locator;

const pageOf = (scope: Scope): Page => ('page' in scope ? scope.page() : scope);

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

/**
 * Index a disposable copy of the plain image with exactly `keywords`, or none at all (as an
 * image whose file had none has no keywords field), and return its id.
 */
export function seedImageWithKeywords(
  seedImage: SeedImage,
  keywords: string[],
  { uploadedBy, description }: ImageOwner & { description?: string } = {},
): Promise<string> {
  return seedImage(PLAIN_IMAGE._source, {
    ...(uploadedBy ? { uploadedBy } : {}),
    metadata: {
      keywords: keywords.length > 0 ? keywords : undefined,
      ...(description ? { description } : {}),
    },
  });
}

/**
 * Seed a copy for each entry of `keywordsPerImage` and show them in search results, in order, as
 * the images later steps select. The first is also "the image".
 */
export async function showImagesWithKeywords(
  { page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext },
  keywordsPerImage: string[][],
): Promise<void> {
  const ids = await Promise.all(keywordsPerImage.map((keywords) => seedImageWithKeywords(seedImage, keywords)));
  testContext.imageId = ids[0];
  await showForSelection(page, testContext, ids);
}

// ---------------------------------------------------------------------------
// The Keywords section of the single image view and the info panel
// ---------------------------------------------------------------------------

export const keywordsRegion = (scope: Scope) => scope.getByRole('region', { name: 'Keywords', exact: true });

/** The link that searches for `keyword`, which the info panel's list names after it. */
export const keywordLink = (scope: Scope, keyword: string) =>
  scope.getByRole('link', { name: `Search images by ${keyword} keyword`, exact: true });

export const keywordLinks = (scope: Scope) => scope.getByRole('link', { name: /^Search images by .* keyword$/ });

/** The list item of `keyword`, holding its link and buttons. */
export const keywordItem = (scope: Scope, keyword: string) =>
  scope.getByRole('listitem').filter({ has: keywordLink(pageOf(scope), keyword) });

export const addKeywordButton = (scope: Scope) =>
  scope.getByRole('button', { name: 'Add keyword to image', exact: true });

/** The remove button of each keyword; its title says whether it removes from several images. */
export const removeKeywordButtons = (scope: Scope) =>
  scope.getByRole('button', { name: 'Remove keyword', exact: true });

/** The xeditable form's only field, which takes comma-separated keywords. */
export const keywordEditorField = (region: Locator) => region.getByRole('textbox');

// Not exact: the button's name also includes its icon's ligature text (see gr-icon-label).
const keywordEditorSaveButton = (region: Locator) => region.getByRole('button', { name: 'Save' });

export async function openKeywordEditor(region: Locator): Promise<void> {
  await addKeywordButton(region).click();
  await expect(keywordEditorField(region)).toBeVisible();
}

/** Open the keyword editor, enter `text` and save it, and wait for the editor to close once saved. */
export async function addKeywords(region: Locator, text: string): Promise<void> {
  await openKeywordEditor(region);
  await keywordEditorField(region).fill(text);
  await keywordEditorSaveButton(region).click();
  await expect(keywordEditorField(region)).toBeHidden();
}

/** Exactly `keywords` are listed within `region`, in any order. */
export async function expectOnlyKeywordsShown(region: Locator, keywords: string[]): Promise<void> {
  for (const keyword of keywords) await expect.soft(keywordLink(region, keyword)).toBeVisible();
  await expect(keywordLinks(region)).toHaveCount(keywords.length);
}

// ---------------------------------------------------------------------------
// The upload page
// ---------------------------------------------------------------------------

/** An upload's Keywords section. */
export const uploadKeywords = (job: Locator) =>
  grouping(job).getByRole('region', { name: 'Keywords', exact: true });

/** An upload's link that searches for `keyword`, which is named by the keyword alone. */
export const uploadKeywordLink = (keywords: Locator, keyword: string) =>
  keywords.getByRole('listitem').getByRole('link', { name: keyword, exact: true });

export const uploadKeywordLinks = (keywords: Locator) => keywords.getByRole('listitem').getByRole('link');

/** gr-add-keyword's button, which opens its form. */
export const addUploadKeywordsButton = (keywords: Locator) =>
  keywords.getByRole('button', { name: 'Add keywords to image', exact: true });

export const uploadKeywordField = (keywords: Locator) =>
  keywords.getByRole('textbox', { name: 'New keyword', exact: true });

// The form's buttons are named by their icons' ligatures, so find them by their titles.
export const saveUploadKeywordButton = (keywords: Locator) => keywords.getByTitle('Save new keyword', { exact: true });
export const cancelUploadKeywordButton = (keywords: Locator) => keywords.getByTitle('Close', { exact: true });

/** The upload's button that applies its keywords to all current uploads, shown for several. */
export const applyKeywordsToAllUploadsButton = (job: Locator) =>
  uploadKeywords(job).getByTitle('Apply these keywords to all your current uploads', { exact: true });

/** The prompt the apply-to-all button turns into for an upload with no keywords. */
export const REMOVE_ALL_KEYWORDS_PROMPT = 'Remove ALL keywords in job?';

/** The upload's remove button for `keyword`, which has only its icon and title. */
export const removeUploadKeywordButton = (keywords: Locator, keyword: string) =>
  keywords
    .getByRole('listitem')
    .filter({ has: keywords.page().getByRole('link', { name: keyword, exact: true }) })
    .getByTitle('Remove keyword', { exact: true });

/** Open gr-add-keyword's form, and wait for it to focus its field, as it does just after it opens. */
export async function openUploadKeywordForm(keywords: Locator): Promise<void> {
  await addUploadKeywordsButton(keywords).click();
  // Typing before then can be lost: focusing it moves the cursor, mid-way through `fill`.
  await expect(uploadKeywordField(keywords)).toBeFocused();
}

/** Open gr-add-keyword's form, enter `text` (comma-separated keywords) and save them. */
export async function addUploadKeywords(keywords: Locator, text: string): Promise<void> {
  await openUploadKeywordForm(keywords);
  await uploadKeywordField(keywords).fill(text);
  await saveUploadKeywordButton(keywords).click();
  await expect(uploadKeywordField(keywords)).toBeHidden();
}

/** Exactly `keywords` are listed on an upload, in any order. */
export async function expectOnlyUploadKeywordsShown(keywords: Locator, expected: string[]): Promise<void> {
  for (const keyword of expected) await expect.soft(uploadKeywordLink(keywords, keyword)).toBeVisible();
  await expect(uploadKeywordLinks(keywords)).toHaveCount(expected.length);
}

// ---------------------------------------------------------------------------
// What the Grid stored
// ---------------------------------------------------------------------------

/** Which images a step about saved keywords means, found from what earlier steps recorded. */
export type ImagesOf = (testContext: TestContext) => string[];

/** The image at `index` of `ids`, failing if earlier steps did not set up that many. */
function nthOf(ids: string[], index: number, what: string): string[] {
  expect(ids.length, `${what} needs at least ${index + 1} image(s) from earlier steps`).toBeGreaterThan(index);
  return [ids[index]];
}

export const KEYWORDED_IMAGES: Record<string, ImagesOf> = {
  'the image': (testContext) => {
    expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
    return [testContext.imageId!];
  },
  'the first image': (testContext) => nthOf(selectedImageIds(testContext), 0, 'the first image'),
  'the second image': (testContext) => nthOf(selectedImageIds(testContext), 1, 'the second image'),
  'the uploaded image': (testContext) => nthOf(uploadedImageIds(testContext), 0, 'the uploaded image'),
  'the second uploaded image': (testContext) =>
    nthOf(uploadedImageIds(testContext), 1, 'the second uploaded image'),
};

/** The image's keywords as media-api serves them, with edits applied, sorted as they are a set. */
export async function servedKeywords(page: Page, imageId: string): Promise<string[]> {
  const { keywords } = await imageMetadata(page, imageId);
  return [...((keywords as string[] | undefined) ?? [])].sort();
}

/** Wait for media-api to serve exactly `keywords` for each image, once thrall has indexed them. */
export async function expectKeywordsSaved(page: Page, ids: string[], keywords: string[]): Promise<void> {
  const expected = [...keywords].sort();
  for (const id of ids) {
    await expect
      .poll(() => servedKeywords(page, id), { message: `the keywords media-api serves for ${id}` })
      .toEqual(expected);
  }
}
