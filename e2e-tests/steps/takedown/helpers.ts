/**
 * Seeding, backend checks and page locators for the takedown page (kahuna/public/js/takedown).
 *
 * "The image" is a disposable copy of the plain image, seeded by the first step that needs it.
 * Its crops are made by the cropper, its usages stored on it as the usage service would, and
 * its leases added through the leases service. Media-api and the cropper are queried with the
 * API key, so the checks don't depend on the account a scenario signed in as.
 */
import { randomBytes } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import { ADMIN_API_KEY, MEDIA_API_PORT, SERVICE_CONFIGS, mediaKeyHeaders } from '../../setup/constants.ts';
import { readImageCopy, updateImageCopy } from '../../setup/seed-image.ts';
import { KAHUNA_APP_URL, MEDIA_API_APP_URL, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { storedUsages } from '../image-usages/helpers.ts';
import type { SeedUsage } from '../image-usages/helpers.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import { oneOf } from '../utils/parameter-types.ts';

const MEDIA_API_URL = `http://localhost:${MEDIA_API_PORT}`;
const CROPPER_URL = `http://localhost:${SERVICE_CONFIGS.cropper.port}`;

export type StepStatus = 'complete' | 'current' | 'locked';
defineParameterType({
  name: 'stepStatus',
  regexp: oneOf(['complete', 'current', 'locked']),
  transformer: (v) => v as StepStatus,
});
defineParameterType({
  name: 'publishedOrNot',
  regexp: /published|not published/,
  transformer: (v) => v === 'published',
});

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

/** The image the scenario takes down, seeded on first use. */
export async function theImage(seedImage: SeedImage, testContext: TestContext): Promise<string> {
  testContext.imageId ??= await seedImage(PLAIN_IMAGE._source);
  return testContext.imageId;
}

/** The image's id, which an earlier step seeded or chose. */
export function theImageId(testContext: TestContext): string {
  expect(testContext.imageId, 'an earlier step chose the image').toBeDefined();
  return testContext.imageId!;
}

/** An id media-api has no image for, as for an image already hard deleted. */
export const deletedImageId = (): string => randomBytes(20).toString('hex');

/** Store `usages` on the image alongside any it has, as the usage service and thrall would. */
export async function addUsages(imageId: string, usages: SeedUsage[]): Promise<void> {
  const existing = ((await readImageCopy(imageId))?.usages ?? []) as unknown[];
  await updateImageCopy(imageId, { usages: [...existing, ...storedUsages(usages, imageId)] });
}

/**
 * Crop the image to `aspectRatio` (e.g. `5:3`) through the cropper, 100 pixels per unit, and
 * wait for thrall to record it on the image, after which media-api won't offer to delete it.
 */
export async function addCrop(imageId: string, aspectRatio: string): Promise<void> {
  const [w, h] = aspectRatio.split(':').map(Number);
  const response = await fetch(`${CROPPER_URL}/crops`, {
    method: 'POST',
    headers: { ...mediaKeyHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'crop',
      source: `${MEDIA_API_APP_URL}/images/${imageId}`,
      x: 0,
      y: 0,
      width: w * 100,
      height: h * 100,
      aspectRatio,
    }),
  });
  expect(response.ok, `cropping ${imageId}: ${await response.text()}`).toBeTruthy();
  await expect
    .poll(async () => ((await mediaApiImage(imageId))?.data.exports ?? []).length, {
      message: `thrall recording the crop on ${imageId}`,
    })
    .toBeGreaterThan(0);
}

/** Remove any crops the scenario left on the image from the cropper's bucket. */
export async function removeCrops(imageId: string): Promise<void> {
  if ((await imageCrops(imageId)).length === 0) return;
  const response = await fetch(`${CROPPER_URL}/crops/${imageId}`, {
    method: 'DELETE',
    headers: mediaKeyHeaders(ADMIN_API_KEY),
  });
  if (!response.ok) throw new Error(`Removing crops of ${imageId} failed: HTTP ${response.status}`);
}

// ---------------------------------------------------------------------------
// Backend state
// ---------------------------------------------------------------------------

interface MediaApiUsage {
  status: string;
  platform: string;
  references: { type: string; name?: string }[];
}

interface MediaApiImage {
  data: {
    exports?: unknown[];
    softDeletedMetadata?: unknown;
    usages: { data: { data: MediaApiUsage }[] };
  };
}

/** The image as media-api serves it, or undefined if it has none. */
export async function mediaApiImage(imageId: string): Promise<MediaApiImage | undefined> {
  const response = await fetch(`${MEDIA_API_URL}/images/${imageId}`, { headers: mediaKeyHeaders() });
  if (response.status === 404) return undefined;
  expect(response.ok, `fetching image ${imageId}`).toBeTruthy();
  return (await response.json()) as MediaApiImage;
}

/** The crops the cropper lists for the image. */
export async function imageCrops(imageId: string): Promise<unknown[]> {
  const response = await fetch(`${CROPPER_URL}/crops/${imageId}`, { headers: mediaKeyHeaders() });
  expect(response.ok, `listing the crops of ${imageId}`).toBeTruthy();
  return ((await response.json()) as { data: unknown[] }).data;
}

/** The titles of the image's usages, as the takedown page names them. */
export async function usageTitles(imageId: string): Promise<string[]> {
  const image = await mediaApiImage(imageId);
  return (image?.data.usages.data ?? []).map(
    ({ data }) => data.references.find((reference) => reference.name)?.name ?? '',
  );
}

// ---------------------------------------------------------------------------
// The takedown page
// ---------------------------------------------------------------------------

export const takedownPageUrl = (imageId: string): string => `${KAHUNA_APP_URL}/images/${imageId}/takedown`;

export const takedownPage = (page: Page): Locator => page.locator('.image-takedown');

/**
 * A takedown step, found by its heading. TakedownStep (takedown-step.tsx) lays each out as a
 * marker column, whose circle shows the step's number or a tick once it is complete, beside
 * its content, which is faded while the step is locked.
 */
export const takedownStep = (page: Page, title: string): Locator =>
  takedownPage(page).getByRole('heading', { level: 2, name: title, exact: true }).locator('xpath=../..');

const stepMarker = (step: Locator): Locator => step.locator('xpath=./div[1]/div[1]');
const stepContent = (step: Locator): Locator => step.locator('xpath=./div[2]');

export async function expectStepStatus(step: Locator, status: StepStatus): Promise<void> {
  if (status === 'complete') {
    await expect(stepMarker(step)).toHaveText('\u2713');
    return;
  }
  await expect(stepMarker(step)).toHaveText(/^\d+$/);
  await expect(stepContent(step)).toHaveCSS('opacity', status === 'locked' ? '0.6' : '1');
}

/** The delete method dropdown: a react-aria button labelled by its "Choose delete method" label. */
export const deleteMethodSelect = (page: Page): Locator =>
  takedownPage(page).getByRole('button', { name: /Choose delete method/ });

/** Wait for the steps to finish checking for content, crops and usages. */
export async function waitForTakedownChecks(page: Page): Promise<void> {
  await expect(
    deleteMethodSelect(page).or(takedownPage(page).getByText(/^This image has been hard deleted/)),
  ).toBeVisible();
  await expect(takedownPage(page).getByText(/^Checking for/)).toHaveCount(0);
}

/**
 * What in `scope` matches `text`. The takedown page shows a usage or article's status in
 * brackets after its title, in an element of its own, so "Title [Status]" matches a list
 * entry that has both.
 */
export function entries(scope: Locator, text: string): Locator {
  const withStatus = /^(.*) (\[[^\]]+\])$/.exec(text);
  if (!withStatus) return scope.getByText(text);
  const [, title, status] = withStatus;
  return scope.getByRole('listitem').filter({ hasText: title }).filter({ hasText: status });
}

/** A list of the crops or usages a delete would remove, found by its "Crops" or "Usages" label. */
export const deletionList = (page: Page, name: string): Locator =>
  takedownPage(page).getByText(name, { exact: true }).locator('..');

/** The list of usages a deny lease keeps. */
export const keptUsages = (page: Page): Locator =>
  takedownPage(page).getByText('Below usages will remain in Grid:').locator('xpath=following-sibling::ul[1]');
