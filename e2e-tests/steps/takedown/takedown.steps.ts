import type { Page } from '@playwright/test';
import { Given, When, Then, After, MEDIA_API_APP_URL, expect } from '../setup.ts';
import { updateImageCopy } from '../../setup/seed-image.ts';
import { imageLeases, seedLeases } from '../../setup/seed-leases.ts';
import { failRequests } from '../utils/routes.ts';
import { ADDED_BY, digitalUsage, downloadUsage, frontUsage, usage } from '../image-usages/helpers.ts';
import {
  addCrop,
  addUsages,
  deleteMethodSelect,
  deletedImageId,
  deletionList,
  entries,
  expectStepStatus,
  imageCrops,
  keptUsages,
  mediaApiImage,
  removeCrops,
  takedownPage,
  takedownPageUrl,
  takedownStep,
  theImage,
  theImageId,
  usageTitles,
  waitForTakedownChecks,
} from './helpers.ts';
import type { StepStatus } from './helpers.ts';

// Crops are stored by the cropper rather than on the image copy, so the seedImage fixture's
// cleanup leaves them behind.
After({ tags: '@takedown' }, async ({ testContext }) => {
  if (testContext.imageId && (await mediaApiImage(testContext.imageId))) {
    await removeCrops(testContext.imageId);
  }
});

// ---------------------------------------------------------------------------
// The image and its content
// ---------------------------------------------------------------------------

Given('the image has not been deleted', async ({ seedImage, testContext }) => {
  await theImage(seedImage, testContext);
});

Given('the image has no crops', async ({ seedImage, testContext }) => {
  // A fresh copy has none.
  await theImage(seedImage, testContext);
});

Given('the image is not used in any web articles', async ({ seedImage, testContext }) => {
  // The contentApi fixture reports no articles until a step adds one.
  await theImage(seedImage, testContext);
});

Given(
  'the image is used in the web article {string}, which is {publishedOrNot}',
  async ({ seedImage, testContext, contentApi }, title: string, published: boolean) => {
    await theImage(seedImage, testContext);
    contentApi.useIn(title, { published });
  },
);

Given('the image is used in a web article with no title', async ({ seedImage, testContext, contentApi }) => {
  await theImage(seedImage, testContext);
  contentApi.useIn('', { published: false });
});

Given('the image has a fronts usage on the front {string}', async ({ seedImage, testContext }, front: string) => {
  await addUsages(await theImage(seedImage, testContext), [frontUsage(front, ADDED_BY)]);
});

Given(
  'the image has a {word} print usage in the InDesign page {string}',
  async ({ seedImage, testContext }, status: string, name: string) => {
    expect(['pending', 'published']).toContain(status);
    await addUsages(await theImage(seedImage, testContext), [
      usage({ platform: 'print', status: status as 'pending' | 'published', references: [{ type: 'indesign', name }] }),
    ]);
  },
);

Given('the image has a published digital usage in {string}', async ({ seedImage, testContext }, title: string) => {
  await addUsages(await theImage(seedImage, testContext), [digitalUsage(title)]);
});

Given('the image has {int} download usages', async ({ seedImage, testContext }, count: number) => {
  await addUsages(
    await theImage(seedImage, testContext),
    Array.from({ length: count }, () => downloadUsage(ADDED_BY)),
  );
});

Given('the image has a {string} crop', async ({ seedImage, testContext }, aspectRatio: string) => {
  await addCrop(await theImage(seedImage, testContext), aspectRatio);
});

Given('the image has a permanent deny-use lease', async ({ seedImage, testContext }) => {
  await seedLeases(await theImage(seedImage, testContext), [{ access: 'deny-use' }]);
});

Given('the image has been soft deleted', async ({ seedImage, testContext }) => {
  // As thrall records a soft delete (thrall MessageProcessor softDeleteImage).
  await updateImageCopy(await theImage(seedImage, testContext), {
    softDeletedMetadata: { deleteTime: new Date().toISOString(), deletedBy: ADDED_BY },
  });
});

Given('the image has been hard deleted from Grid', async ({ testContext }) => {
  testContext.imageId = deletedImageId();
});

// ---------------------------------------------------------------------------
// Stack behaviour
// ---------------------------------------------------------------------------

// The e2e stack enables takedown (setup/config.ts), so hide the link media-api offers it by.
Given('the takedown feature is disabled', async ({ page }) => {
  await page.route(
    (url) => url.href === `${MEDIA_API_APP_URL}/`,
    async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { links: { rel: string }[] };
      json.links = json.links.filter((link) => link.rel !== 'capiUsages');
      await route.fulfill({ response, json, contentType: response.headers()['content-type'] });
    },
  );
});

Given('deleting the image will fail', async ({ page, seedImage, testContext }) => {
  const imageId = await theImage(seedImage, testContext);
  await failRequests(
    page,
    { url: (url) => url.href === `${MEDIA_API_APP_URL}/images/${imageId}`, methods: ['DELETE'] },
    { status: 500, json: { errorKey: 'e2e-failure', errorMessage: 'Simulated delete failure' }, cors: true },
  );
});

// ---------------------------------------------------------------------------
// Reaching the takedown page
// ---------------------------------------------------------------------------

When('I open the secondary navigation menu', async ({ page }) => {
  await page.getByRole('button', { name: 'Secondary navigation menu' }).click();
  await expect(page.getByRole('link', { name: 'Quotas' })).toBeVisible();
});

Then('I see a(n) {string} link', async ({ page }, name: string) => {
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
});

Then('I do not see a(n) {string} link', async ({ page }, name: string) => {
  await expect(page.getByRole('link', { name, exact: true })).toBeHidden();
});

// The fixtures route the takedown page's requests, so they're requested before it opens.
When('I follow the {string} link', async ({ page, contentApi, usageService }, name: string) => {
  await page.getByRole('link', { name, exact: true }).click();
});

Given(
  'I( have) open(ed) the takedown page for the image',
  async ({ page, seedImage, testContext, contentApi, usageService }) => {
    await page.goto(takedownPageUrl(await theImage(seedImage, testContext)));
  },
);

When(
  'I open the takedown page for the image ID {string}',
  async ({ page, contentApi, usageService }, imageId: string) => {
    await page.goto(takedownPageUrl(imageId));
  },
);

Then('I am on the takedown page for the image', async ({ page, testContext }) => {
  await expect(page).toHaveURL(takedownPageUrl(theImageId(testContext)));
});

Then('I see the heading {string}', async ({ page }, name: string) => {
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
});

Then('I see the image ID on the takedown page', async ({ page, testContext }) => {
  await expect(takedownPage(page)).toContainText(`ID: ${theImageId(testContext)}`);
});

Then('I see the takedown steps {quotedList}', async ({ page }, titles: string[]) => {
  await expect(takedownPage(page).getByRole('heading', { level: 2 })).toHaveText(titles);
});

Then('I see the image error {string}', async ({ page }, message: string) => {
  // The error state has no URL of its own, so the address stays on the takedown page's.
  await expect(page.getByText(`Error: ${message}`, { exact: true })).toBeVisible();
  await expect(takedownPage(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------

Then('the {string} step is/becomes {stepStatus}', async ({ page }, title: string, status: StepStatus) => {
  await expectStepStatus(takedownStep(page, title), status);
});

Then('I see {string}', async ({ page }, text: string) => {
  await expect(entries(takedownPage(page), text).first()).toBeVisible();
});

Then('I do not see {string}', async ({ page }, text: string) => {
  await waitForTakedownChecks(page);
  await expect(entries(takedownPage(page), text)).toHaveCount(0);
});

Then('I see {string} in the {string} step', async ({ page }, text: string, title: string) => {
  await expect(entries(takedownStep(page, title), text).first()).toBeVisible();
});

Then('I see a(n) {string} link in the {string} step', async ({ page }, name: string, title: string) => {
  await expect(takedownStep(page, title).getByRole('link', { name, exact: true })).toBeVisible();
});

const article = (page: Page, title: string) =>
  takedownStep(page, 'Delete from content').getByRole('listitem').filter({ hasText: title });

Then('the {string} article has a(n) {string} link', async ({ page }, title: string, name: string) => {
  await expect(article(page, title).getByRole('link', { name, exact: true })).toBeVisible();
});

Then(
  'the {string} article has a(n) {string} link and a(n) {string} link',
  async ({ page }, title: string, first: string, second: string) => {
    await expect(article(page, title).getByRole('link', { name: first, exact: true })).toBeVisible();
    await expect(article(page, title).getByRole('link', { name: second, exact: true })).toBeVisible();
  },
);

Then('the {string} article has no {string} link', async ({ page }, title: string, name: string) => {
  await expect(article(page, title)).toBeVisible();
  await expect(article(page, title).getByRole('link', { name, exact: true })).toHaveCount(0);
});

When('the image is removed from the {string} article', async ({ contentApi }, title: string) => {
  contentApi.removeFrom(title);
});

// ---------------------------------------------------------------------------
// Deleting from Grid
// ---------------------------------------------------------------------------

Then('the {string} list shows {string}', async ({ page }, list: string, text: string) => {
  await expect(entries(deletionList(page, list), text).first()).toBeVisible();
});

Then('I see {string} in the usages that will remain', async ({ page }, text: string) => {
  await expect(entries(keptUsages(page), text).first()).toBeVisible();
});

Then('I do not see a(n) {string} control', async ({ page }, name: string) => {
  expect(name, 'the only control checked by name is the delete method dropdown').toBe('Choose delete method');
  await waitForTakedownChecks(page);
  await expect(deleteMethodSelect(page)).toHaveCount(0);
});

Then('the {string} control is disabled', async ({ page }, name: string) => {
  expect(name, 'the only control checked by name is the delete method dropdown').toBe('Choose delete method');
  await expect(deleteMethodSelect(page)).toBeDisabled();
});

Then('the {string} options are {quotedList}', async ({ page }, name: string, options: string[]) => {
  expect(name, 'the only control checked by name is the delete method dropdown').toBe('Choose delete method');
  await deleteMethodSelect(page).click();
  await expect(page.getByRole('option')).toHaveText(options);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
});

When('I choose the {string} delete method', async ({ page }, method: string) => {
  await deleteMethodSelect(page).click();
  await page.getByRole('option', { name: method, exact: true }).click();
  await expect(deleteMethodSelect(page)).toContainText(method);
});

When('I press the {string} button', async ({ page }, name: string) => {
  await takedownPage(page).getByRole('button', { name, exact: true }).click();
});

Then('the {string} button is {word}', async ({ page }, name: string, state: string) => {
  expect(['enabled', 'disabled']).toContain(state);
  const button = takedownPage(page).getByRole('button', { name, exact: true });
  await (state === 'enabled' ? expect(button).toBeEnabled() : expect(button).toBeDisabled());
});

When('I confirm the {string} delete method', async ({ page }, method: string) => {
  await deleteMethodSelect(page).click();
  await page.getByRole('option', { name: method, exact: true }).click();
  await takedownPage(page).getByRole('button', { name: 'Continue', exact: true }).click();
  await takedownPage(page).getByRole('button', { name: `Confirm ${method}`, exact: true }).click();
  // Kahuna leaves confirming once the delete succeeds or fails, after polling media-api for
  // the image to be deletable and then deleted, for up to ten seconds each.
  await expect(takedownPage(page).getByRole('button', { name: /^(Confirm |Loading)/ })).toHaveCount(0, {
    timeout: 45_000,
  });
});

Then('I see an error starting {string}', async ({ page }, text: string) => {
  await expect(takedownPage(page).getByText(text)).toBeVisible();
});

// ---------------------------------------------------------------------------
// The image afterwards
// ---------------------------------------------------------------------------

Then("the image's crops have been deleted", async ({ testContext }) => {
  const imageId = theImageId(testContext);
  await expect.poll(async () => (await imageCrops(imageId)).length).toBe(0);
  await expect.poll(async () => ((await mediaApiImage(imageId))?.data.exports ?? []).length).toBe(0);
});

Then("the image's usages have been deleted", async ({ testContext }) => {
  const imageId = theImageId(testContext);
  await expect.poll(() => usageTitles(imageId)).toEqual([]);
});

Then('the image still has its crops', async ({ testContext }) => {
  expect((await imageCrops(theImageId(testContext))).length).toBeGreaterThan(0);
});

Then('the image is soft deleted in Grid', async ({ testContext }) => {
  const imageId = theImageId(testContext);
  await expect.poll(async () => Boolean((await mediaApiImage(imageId))?.data.softDeletedMetadata)).toBe(true);
});

Then('the image no longer exists in Grid', async ({ testContext }) => {
  const imageId = theImageId(testContext);
  await expect.poll(() => mediaApiImage(imageId)).toBeUndefined();
});

Then('the image still exists in Grid', async ({ testContext }) => {
  const image = await mediaApiImage(theImageId(testContext));
  expect(image, 'media-api still serves the image').toBeDefined();
  expect(image!.data.softDeletedMetadata, 'the image is not soft deleted').toBeUndefined();
});

Then(
  'the image has a {string} lease with no end date and the notes {string}',
  async ({ testContext }, access: string, notes: string) => {
    const imageId = theImageId(testContext);
    await expect
      .poll(async () =>
        (await imageLeases(imageId)).map((lease) => ({ access: lease.access, endDate: lease.endDate, notes: lease.notes })),
      )
      .toContainEqual({ access, endDate: undefined, notes });
  },
);

Then('the image still has the published print usage {string}', async ({ testContext }, title: string) => {
  expect(await usageTitles(theImageId(testContext))).toContain(title);
});

Then('the image no longer has the usage {string}', async ({ testContext }, title: string) => {
  const imageId = theImageId(testContext);
  await expect.poll(() => usageTitles(imageId)).not.toContain(title);
});
