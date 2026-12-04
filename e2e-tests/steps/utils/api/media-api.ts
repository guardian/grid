import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Page, Response } from '@playwright/test';
import { expect } from '../../setup.ts';

async function getMediaApiUrl(page: Page): Promise<string> {
  const href = await page.locator('link[rel="media-api-uri"]').getAttribute('href');
  if (!href) throw new Error('Kahuna page has no media-api-uri link');
  return href;
}

/** The Grid identifies an image by the SHA-1 of its bytes. */
const mediaIdOf = (imagePath: string) =>
  createHash('sha1').update(readFileSync(imagePath)).digest('hex');

export function waitForMetadataSave(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname.includes('/metadata'),
  );
}

/**
 * Run `save` and check the metadata editor accepted both requests a usage rights save makes
 * for each image: the rights, then the metadata derived from them. This confirms the requests
 * succeeded, not what the server stored as a result.
 */
export async function expectUsageRightsSaveAccepted(
  page: Page,
  imageIds: string[],
  save: () => Promise<void>,
): Promise<void> {
  const isRequest = (method: string, path: string) => (response: Response) =>
    response.request().method() === method && new URL(response.url()).pathname === path;
  const requests = imageIds.flatMap((imageId) => [
    { what: `saving the rights of ${imageId}`, path: `/metadata/${imageId}/usage-rights`, method: 'PUT' },
    {
      what: `deriving metadata from the rights of ${imageId}`,
      path: `/metadata/${imageId}/metadata/set-from-usage-rights`,
      method: 'POST',
    },
  ]);
  const [responses] = await Promise.all([
    Promise.all(requests.map(({ method, path }) => page.waitForResponse(isRequest(method, path)))),
    save(),
  ]);
  for (const [index, response] of responses.entries()) {
    expect(response.ok(), `${requests[index].what}: ${await response.text()}`).toBeTruthy();
  }
}

/** Wait for media-api to report the image's usage rights category code, once thrall has indexed it. */
export async function expectUsageRightsCategory(page: Page, imageId: string, category: string): Promise<void> {
  const imageUrl = `${await getMediaApiUrl(page)}/images/${imageId}`;
  await expect
    .poll(async () => {
      const response = await page.request.get(imageUrl);
      const { data } = (await response.json()) as { data: { usageRights?: { category?: string } } };
      return data.usageRights?.category;
    }, { message: `the usage rights category of ${imageId}` })
    .toBe(category);
}

/** The image's metadata as media-api serves it, with edits applied and the usage instructions it derives. */
export async function imageMetadata(
  page: Page,
  imageId: string,
): Promise<{ specialInstructions?: string; usageInstructions?: string; [field: string]: unknown }> {
  const response = await page.request.get(`${await getMediaApiUrl(page)}/images/${imageId}`);
  expect(response.ok(), `fetching image ${imageId}`).toBeTruthy();
  const { data } = (await response.json()) as {
    data: { metadata: { specialInstructions?: string; usageInstructions?: string; [field: string]: unknown } };
  };
  return data.metadata;
}

interface ImageMetadata {
  title?: string;
  description?: string;
  specialInstructions?: string;
  usageInstructions?: string;
}

/** Wait for media-api to report the image's special instructions, once thrall has indexed them. */
export async function expectSpecialInstructions(page: Page, imageId: string, expected: string): Promise<void> {
  await expect
    .poll(async () => (await imageMetadata(page, imageId)).specialInstructions, {
      message: `the special instructions of ${imageId}`,
    })
    .toBe(expected);
}

async function mediaApiRootLinks(page: Page): Promise<string[]> {
  const response = await page.request.get(await getMediaApiUrl(page));
  const { links } = (await response.json()) as { links: { rel: string }[] };
  return links.map((link) => link.rel);
}

export async function expectUploadPermission(page: Page): Promise<void> {
  expect(await mediaApiRootLinks(page)).toContain('loader');
}

export async function expectNoUploadPermission(page: Page): Promise<void> {
  expect(await mediaApiRootLinks(page)).not.toContain('loader');
}

export async function expectNoEditPermission(
  page: Page,
  imagePath: string,
  expectedUploader: string,
): Promise<void> {
  await expectNoEditPermissionForImage(page, mediaIdOf(imagePath), expectedUploader);
}

export async function expectNoEditPermissionForImage(
  page: Page,
  imageId: string,
  expectedUploader: string,
): Promise<void> {
  expect(await imageLinksForUploader(page, imageId, expectedUploader)).not.toContain('edits');
}

export async function expectEditPermissionForImage(
  page: Page,
  imageId: string,
  expectedUploader: string,
): Promise<void> {
  expect(await imageLinksForUploader(page, imageId, expectedUploader)).toContain('edits');
}

async function imageLinksForUploader(
  page: Page,
  imageId: string,
  expectedUploader: string,
): Promise<string[]> {
  const response = await page.request.get(
    `${await getMediaApiUrl(page)}/images/${imageId}`,
  );
  expect(response.ok()).toBeTruthy();
  const { data, links } = (await response.json()) as {
    data: { uploadedBy: string };
    links: { rel: string }[];
  };

  expect(data.uploadedBy).toBe(expectedUploader);
  return links.map((link) => link.rel);
}

/** The image's `delete` action is only offered to its uploader or holders of delete_image. */
export async function expectNoDeletePermission(
  page: Page,
  imagePath: string,
  expectedUploader: string,
): Promise<void> {
  const response = await page.request.get(
    `${await getMediaApiUrl(page)}/images/${mediaIdOf(imagePath)}`,
  );
  expect(response.ok()).toBeTruthy();
  const { data, actions } = (await response.json()) as {
    data: { uploadedBy: string };
    actions: { name: string }[];
  };

  expect(data.uploadedBy).toBe(expectedUploader);
  expect(actions.map((action) => action.name)).not.toContain('delete');
}

/** Search lags the image's own endpoint, so wait until the upload is findable by uploader. */
export async function expectInUploadHistory(
  page: Page,
  imagePath: string,
  uploadedBy: string,
): Promise<void> {
  const mediaApiUrl = await getMediaApiUrl(page);
  const mediaId = mediaIdOf(imagePath);
  await expect
    .poll(async () => {
      const response = await page.request.get(`${mediaApiUrl}/images`, {
        params: { q: '', uploadedBy, length: 50 },
      });
      const { data } = (await response.json()) as { data: { data: { id: string } }[] };
      return data.map((image) => image.data.id);
    })
    .toContain(mediaId);
}
