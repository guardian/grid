/**
 * Locators and checks for the photoshoot widget (kahuna/public/js/components/gr-photoshoot).
 * The image metadata panel hosts it in the single image view and the search page's info panel,
 * where it is edited in place with angular-xeditable; the upload page hosts it inline, as a text
 * box with gr-datalist suggestions.
 */
import type { Locator, Page } from '@playwright/test';
import { indexedPhotoshoot, seedPhotoshoot, storedPhotoshoot } from '../../setup/seed-photoshoots.ts';
import { expect } from '../setup.ts';
import type { SeedImage } from '../setup.ts';
import { grouping } from '../upload/helpers.ts';
import type { PhotoshootSaves } from '../utils/photoshoot-saves.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';

/**
 * Index a disposable copy of the plain image, give it the photoshoot `title` through the
 * metadata editor if one is set, and return its id once media-api serves it.
 */
export async function seedPhotoshootImage(
  seedImage: SeedImage,
  { uploadedBy, title }: ImageOwner & { title?: string } = {},
): Promise<string> {
  const id = await seedImage(PLAIN_IMAGE._source, uploadedBy ? { uploadedBy } : {});
  if (title !== undefined) await seedPhotoshoot(id, title);
  return id;
}

// ---------------------------------------------------------------------------
// The image metadata panel
// ---------------------------------------------------------------------------

/** The photoshoot section of the image metadata panel within `scope`. */
export const photoshootRegion = (scope: Page | Locator) =>
  scope.getByRole('region', { name: 'Photoshoot', exact: true });

// includeHidden so that `toBeHidden` checks the button itself, not that the name is wrong.
const editButton = (region: Locator) => region.getByRole('button', { name: '✎', exact: true, includeHidden: true });

/** The editor's text box has no label of its own; it is the only text box in the section. */
export const editorTextbox = (region: Locator) => region.getByRole('textbox');

// Not exact: each button's name also includes its icon's ligature text (see gr-icon-label).
export const saveButton = (region: Locator) => region.getByRole('button', { name: 'Save' });
export const cancelButton = (region: Locator) => region.getByRole('button', { name: 'Cancel' });

/** The text the section shows for images with no photoshoot. */
export const UNKNOWN_PHOTOSHOOT = 'Unknown (click ✎ to add)';
/** The text the section shows for selected images that don't all share one photoshoot. */
export const MULTIPLE_PHOTOSHOOTS = 'Multiple photoshoots (click ✎ to edit all)';

/** The edit button only shows while the section is hovered. */
export async function expectOfferedToEdit(region: Locator): Promise<void> {
  await region.hover();
  await expect(editButton(region)).toBeVisible();
}

/** Open the editor, and wait for it to focus its text box, as it does just after it opens. */
export async function openEditor(region: Locator): Promise<void> {
  await region.hover();
  await editButton(region).click();
  // Typing before then can be lost: focusing it moves the cursor, mid-way through `fill`.
  await expect(editorTextbox(region)).toBeFocused();
}

/** Open the editor, enter `title` (blank to remove the photoshoot) and save it. */
export async function setPhotoshoot(region: Locator, title: string): Promise<void> {
  await openEditor(region);
  await editorTextbox(region).fill(title);
  await saveButton(region).click();
}

export async function expectShownAs(region: Locator, title: string): Promise<void> {
  // Kahuna shows a single photoshoot as a link to search for the rest of it.
  await expect(region.getByRole('link', { name: title, exact: true })).toBeVisible();
}

export async function expectSectionShows(region: Locator, text: string): Promise<void> {
  await expect(region.getByText(text, { exact: true })).toBeVisible();
}

export async function expectEditorStartsFrom(region: Locator, title: string): Promise<void> {
  await expect(editorTextbox(region)).toHaveValue(title);
  await expect(cancelButton(region)).toBeVisible();
  await expect(saveButton(region)).toBeVisible();
}

/** The suggestions offered while typing a photoshoot, in either kind of editor. */
export const suggestions = (page: Page) => page.getByRole('listbox').getByRole('option');
export const suggestion = (page: Page, title: string) =>
  page.getByRole('listbox').getByRole('option', { name: title, exact: true });

/**
 * Enough of `title` to be offered it, but not all of it, so a step that then chooses the
 * suggestion shows that choosing it filled in the rest.
 */
export const prefixOf = (title: string) => title.slice(0, Math.min(4, title.length - 1));

/**
 * Highlight `title` among the suggestions with the down arrow, then choose it with Enter. Both
 * kinds of suggestion list wrap around at the end, so pressing down until it is highlighted
 * reaches it even if the list changes as suggestions arrive.
 */
export async function chooseSuggestionWithKeyboard(
  page: Page,
  textbox: Locator,
  title: string,
  isHighlighted: (option: Locator) => Promise<boolean>,
): Promise<void> {
  const option = suggestion(page, title);
  await expect(option).toBeVisible();
  await expect(async () => {
    if (!(await isHighlighted(option))) await textbox.press('ArrowDown');
    expect(await isHighlighted(option), `"${title}" is highlighted`).toBe(true);
  }).toPass({ timeout: 10_000 });
  await textbox.press('Enter');
}

// ---------------------------------------------------------------------------
// The upload page
// ---------------------------------------------------------------------------

/** An upload's photoshoot text box. */
export const uploadPhotoshootField = (job: Locator) => grouping(job).getByRole('textbox', { name: 'Photoshoot' });

export const applyToAllButton = (job: Locator) =>
  grouping(job).getByRole('button', { name: 'Apply this photoshoot to all your current uploads', exact: true });

/**
 * Enter `title` in an upload's photoshoot field, blank to clear it. The field saves when it
 * loses focus (ng-model-options updateOn blur in gr-photoshoot.html).
 */
export async function setUploadPhotoshoot(job: Locator, title: string): Promise<void> {
  const field = uploadPhotoshootField(job);
  await field.fill(title);
  await field.blur();
}

/**
 * Type into an upload's photoshoot field key by key: gr-datalist searches for suggestions on
 * keyup, which `fill` doesn't send.
 */
export async function typeIntoUploadPhotoshoot(job: Locator, text: string): Promise<void> {
  const field = uploadPhotoshootField(job);
  await field.click();
  await field.pressSequentially(text);
}

// ---------------------------------------------------------------------------
// What the Grid stored
// ---------------------------------------------------------------------------

/** Wait for the metadata editor to store `title` for each image, and for media-api to serve it. */
export async function expectPhotoshootSaved(ids: string[], title: string): Promise<void> {
  for (const id of ids) {
    await expect.poll(() => storedPhotoshoot(id), { message: `the stored photoshoot of ${id}` }).toBe(title);
    await expect.poll(() => indexedPhotoshoot(id), { message: `the photoshoot media-api serves for ${id}` }).toBe(title);
  }
}

/**
 * Wait for the last photoshoot change the scenario made to each image to leave it without one,
 * then check the image has no photoshoot, stored or served. Waiting first means a change that
 * was refused, or one that removed the photoshoot, is checked once it has happened, not before
 * it was sent.
 */
export async function expectNoPhotoshoot(photoshootSaves: PhotoshootSaves, ids: string[]): Promise<void> {
  for (const id of ids) {
    await photoshootSaves.expectLastLeavesNone(id);
    await expect.poll(() => storedPhotoshoot(id), { message: `the stored photoshoot of ${id}` }).toBeUndefined();
    await expect
      .poll(() => indexedPhotoshoot(id), { message: `the photoshoot media-api serves for ${id}` })
      .toBeUndefined();
  }
}
