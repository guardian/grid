import { statSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import * as path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { KAHUNA_PORT, TEST_ACCOUNTS } from '../../setup/constants.ts';
import { openUploadPageAs } from '../common.steps.ts';
import type { TestContext, TestImage } from '../setup.ts';
import { failRequests, holdRequests } from '../utils/routes.ts';
import { metadataTemplateSelect } from '../utils/metadata-templates.ts';
import { escapeRegExp } from '../utils/text.ts';
import type { HeldRequests, RequestMatch } from '../utils/routes.ts';


const FIXTURE_IMAGES = path.join(import.meta.dirname, '..', '..', 'fixtures', 'images');

const testImage = (fileName: string): TestImage => {
  const filePath = path.join(FIXTURE_IMAGES, fileName);
  return { fileName, path: filePath, bytes: statSync(filePath).size };
};

/** Sizes are read from disk so the size-limit scenario can pick a threshold between them. */
export const testImages = {
  smaller: testImage('test-card-f.jpg'),
  larger: testImage('test.jpg'),
  /** A copy of the smaller image with embedded IPTC metadata (see fixtures/images). */
  withMetadata: testImage('embedded-metadata.jpg'),
  /** Credited to AAP, so supplier processing gives it the `agency` usageRights category. */
  agency: testImage('agency-usage.jpg'),
};

/** The set that both the file picker and drag-and-drop scenarios upload. */
export const filesToUpload = [testImages.smaller, testImages.larger];

/** How many images the multi-upload scenarios upload at once. */
export const BATCH_SIZE = 2;

/**
 * An image to import by URL. image-loader fetches the URL itself, so it has to be reachable
 * from inside the stack: Kahuna serves this one unauthenticated, and every service shares a
 * container in the e2e image, so localhost reaches it.
 */
export const gridHostedImageUrl = `http://localhost:${KAHUNA_PORT}/assets/images/blocked-cookies.png`;

/**
 * A JPEG unique to this run. The Grid dedupes by content hash, so a scenario that deletes
 * its image would otherwise poison the shared fixtures and its own re-runs; random trailing
 * bytes change the hash without stopping the image decoding (or the embedded metadata, which
 * lives in the leading JPEG segments).
 */
export const uniqueImage = (base: TestImage = testImages.smaller): TestImage => {
  const filePath = path.join(tmpdir(), `upload-e2e-${randomBytes(6).toString('hex')}.jpg`);
  writeFileSync(filePath, Buffer.concat([readFileSync(base.path), randomBytes(16)]));
  return { fileName: path.basename(filePath), path: filePath, bytes: statSync(filePath).size };
};

/** A 1×1 GIF: a real image, but not a type the Grid accepts. */
export const gifImage = (): TestImage => {
  const filePath = path.join(tmpdir(), `upload-e2e-${randomBytes(6).toString('hex')}.gif`);
  writeFileSync(
    filePath,
    Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'),
  );
  return { fileName: path.basename(filePath), path: filePath, bytes: statSync(filePath).size };
};

/** Paths of `BATCH_SIZE` unique copies of `base`. */
export const uniqueBatch = (base?: TestImage): string[] =>
  Array.from({ length: BATCH_SIZE }, () => uniqueImage(base).path);

const ingestTransfer: RequestMatch = {
  url: (url) => url.hostname.startsWith('localstack.'),
  methods: ['PUT'],
};

/** Hold the transfer to the ingest bucket open so a job stays in progress while we assert. */
export const holdIngest = (page: Page, ms = 5_000) =>
  holdRequests(page, ingestTransfer, () => new Promise((resolve) => setTimeout(resolve, ms)), {
    thenAbort: true,
  });

/** Reject the transfer to the ingest bucket so the job fails. */
export const failIngest = (page: Page) =>
  failRequests(page, ingestTransfer, { status: 403, body: 'denied' });

/**
 * Make the image delete fail. Aborting the DELETE surfaces a real rejection
 * that reaches the `image-delete-failure` handler.
 */
export const failDelete = (page: Page) =>
  failRequests(page, { url: () => true, methods: ['DELETE'] }, { abort: true });

export const PAST_UPLOADS = 'past uploads';

/** Hold the past-uploads search until `heldRequests.release(PAST_UPLOADS)`. */
export const holdPastUploads = (heldRequests: HeldRequests) =>
  heldRequests.hold(PAST_UPLOADS, {
    url: (url) => url.pathname === '/images' && url.searchParams.has('uploadedBy'),
  });

/** The collections/labels/keywords/photoshoot section of an image-editor. */
export const grouping = (job: Locator) =>
  job.getByRole('region', { name: 'Organisation and grouping' });

/**
 * The prompt a list's apply-to-all button turns into for an upload with none of its elements,
 * e.g. "Remove ALL keywords in job?" (ui-list-editor-upload), or of any list when not given.
 */
export const removeAllPrompt = (job: Locator, prompt?: string): Locator =>
  grouping(job).getByRole('button', {
    name: prompt ? new RegExp(escapeRegExp(prompt)) : /Remove ALL \w+ in job\?/,
  });

/** The nth current upload's image editor, in the order the page lists them. */
export const nthUpload = (page: Page, index: number) => uploadPage(page).imageEditorJob.nth(index);

/** The ids of the images the scenario's uploads became, in page order, from the upload steps. */
export function uploadedImageIds(testContext: TestContext): string[] {
  expect(testContext.uploadedImageIds, 'no images were uploaded by an earlier step').toBeDefined();
  return testContext.uploadedImageIds!;
}

/** Fields of the required-metadata editor within `scope`. */
export const metadataFields = (scope: Locator) => ({
  description: scope.getByRole('textbox', { name: 'Description', exact: true }),
  byline: scope.getByRole('textbox', { name: 'Byline', exact: true }),
  credit: scope.getByRole('textbox', { name: 'Credit', exact: true }),
  copyright: scope.getByRole('textbox', { name: 'Copyright', exact: true }),
  imageType: scope.getByRole('combobox', { name: 'Image type', exact: true }),
  specialInstructions: scope.getByRole('textbox', { name: 'Special instructions', exact: true }),
});

export const uploadPage = (page: Page) => {
  const prompt = page.getByRole('region', { name: 'File upload' });
  const currentUploads = page.getByRole('region', { name: 'Your current uploads' });
  const pastUploads = page.getByRole('region', { name: 'Your past 50 uploads' });
  const metadataEditor = currentUploads.getByRole('region', { name: 'Image metadata' });
  const deletionStatus = currentUploads.getByRole('group', { name: 'Deletion status' });
  const job = (fileName: string) => page.getByRole('region', { name: `${fileName} upload` });

  return {
    prompt,
    main: page.getByRole('main', { name: 'Image uploads' }),
    currentUploads,
    pastUploads,
    /** A past upload, labelled by the file name it was uploaded with. */
    pastUpload: (fileName: string) => pastUploads.getByRole('region', { name: fileName }),
    addPresetLabelButton: prompt.getByRole('button', { name: 'Add label to all uploads' }),
    newPresetLabelInput: prompt.getByRole('textbox', { name: 'New preset label' }),
    savePresetLabelButton: prompt.getByRole('button', { name: 'Save new preset label' }),
    presetLabel: (label: string) =>
      prompt.getByRole('link', { name: `Search images by ${label} label` }),
    dragAndDropUploader: page.getByRole('region', { name: 'Drag and drop uploader' }),
    /* The dropzone overlay is a `position: fixed` region rendered only mid-drag; target it by
       its accessible name (the <dnd-uploader> wrapper has no box of its own). */
    dropzone: page.getByRole('region', { name: 'Dropzone' }),
    fileInput: prompt.locator('input[name="files"]'),
    /* The upload and back-to-search controls carry aria-labels that override their visible
       text, so filter on the text the feature file names rather than the accessible name. */
    uploadButton: (label: string) => prompt.getByRole('button').filter({ hasText: label }),
    topBarLink: (label: string) => page.getByRole('banner').getByRole('link').filter({ hasText: label }),
    /** Any control that takes you off the upload page, wherever it sits on it. */
    // "View all your uploads" is repeated in the current-uploads section while uploads run.
    leaveLink: (label: string) => page.getByRole('link').filter({ hasText: label }).first(),
    /** A queued or in-flight upload, before it becomes an editable image. */
    job,
    jobStatus: (fileName: string) => job(fileName).getByRole('status'),
    /** The required-metadata editor form on a finished upload, once it has become an editable image. */
    metadataEditor,
    /** A finished upload's whole image-editor (rights, metadata, grouping), one per current upload. */
    imageEditorJob: currentUploads
      .getByRole('listitem')
      .filter({ has: page.getByRole('region', { name: 'Image metadata' }) }),
    /** Fields inside the required-metadata editor. */
    metadataField: metadataFields(metadataEditor),
    /* Credit suggestions rendered by gr-datalist as options in a listbox. */
    creditSuggestions: metadataEditor.getByRole('option'),
    /* Metadata template controls live in the ui-image-editor wrapper, a sibling of the
       "Image metadata" form but still within the current-uploads region. */
    metadataTemplateSelect: metadataTemplateSelect(currentUploads),
    /** The delete control on a current upload (labelled "Delete image" for both states). */
    deleteJobButton: currentUploads.getByRole('button', { name: 'Delete image' }),
    /** The deleted-image notice on a re-uploaded image, holding its undelete control and message. */
    deletionStatus,
    undeleteJobButton: deletionStatus.getByRole('button', { name: 'Undelete' }),
  };
};

/** Each current upload's image-editor, once the whole batch has rendered. */
export async function batchJobs(page: Page): Promise<Locator[]> {
  const jobs = uploadPage(page).imageEditorJob;
  await expect(jobs).toHaveCount(BATCH_SIZE);
  return jobs.all();
}

/** The id of the image a finished upload became, read from its "View image" link. */
export async function uploadedImageId(job: Locator): Promise<string> {
  const href = await job.getByRole('link', { name: 'View image' }).first().getAttribute('href');
  const id = href?.split('/').pop();
  if (!id) throw new Error(`no image link on the upload (href: ${href})`);
  return id;
}

/** Upload `paths`, wait for each to become an editable image, and return their ids in page order. */
export async function uploadImages(page: Page, paths: string[]): Promise<string[]> {
  await uploadPage(page).fileInput.setInputFiles(paths);
  const jobs = uploadPage(page).imageEditorJob;
  await expect(jobs).toHaveCount(paths.length);
  return Promise.all((await jobs.all()).map(uploadedImageId));
}

/**
 * Upload `path` as the full-access account, then return to the upload page as the restricted
 * one. Uploading the same bytes again surfaces the existing image, which keeps its first
 * uploader, so the restricted account sees an image it did not upload.
 */
export async function uploadAsAnotherUser(page: Page, path: string): Promise<void> {
  await openUploadPageAs(page, TEST_ACCOUNTS.fullAccess);
  await uploadImages(page, [path]);
  await openUploadPageAs(page, TEST_ACCOUNTS.restricted);
}
