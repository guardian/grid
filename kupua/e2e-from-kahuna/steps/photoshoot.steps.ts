import { indexedPhotoshoot, storedPhotoshoot } from '../../../e2e-tests/setup/seed-photoshoots.ts';
import type { Request } from '@playwright/test';
import { expectNoPhotoshoot, uploadPhotoshootField } from '../../../e2e-tests/steps/photoshoot/helpers.ts';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../e2e-tests/steps/setup.ts';
import { nthUpload, uploadedImageIds } from '../../../e2e-tests/steps/upload/helpers.ts';
import type { PhotoshootSaves } from '../../../e2e-tests/steps/utils/photoshoot-saves.ts';
import { selectedImageIds } from '../../../e2e-tests/steps/utils/search-selection.ts';
import { Given, Then, When } from '../lib/bdd.ts';

Given("I have cleared the {uploadOrdinal} upload's photoshoot", async ({ page, testContext }, index: number) => {
  const field = uploadPhotoshootField(nthUpload(page, index));
  await expect(field).toBeEditable();
  await field.fill('Typed then cleared');
  await field.fill('');
  await field.blur();
  await expect(field).toHaveValue('');
  const id = uploadedImageIds(testContext)[index];
  await expect.poll(() => storedPhotoshoot(id)).toBeUndefined();
  await expect.poll(() => indexedPhotoshoot(id)).toBeUndefined();
});

async function expectSuccessfulRemovals(saves: PhotoshootSaves, ids: string[]): Promise<void> {
  await expectNoPhotoshoot(saves, ids);
  for (const id of ids) {
    const last = saves.saves.filter(save => save.imageId === id).at(-1);
    expect(last?.method).toBe('DELETE');
    expect(last?.status).toBeGreaterThanOrEqual(200);
    expect(last?.status).toBeLessThan(300);
  }
}

Then('{photoshootImages} no longer has a photoshoot', async ({ page, photoshootSaves, testContext }, imagesOf: (context: TestContext) => string[]) => {
  const ids = imagesOf(testContext);
  await expectSuccessfulRemovals(photoshootSaves, ids);
  for (const [index, id] of (testContext.uploadedImageIds ?? []).entries()) {
    if (ids.includes(id)) await expect(uploadPhotoshootField(nthUpload(page, index))).toHaveValue('');
  }
});

Then(/^neither (image|uploaded image) has a photoshoot$/, async ({ photoshootSaves, testContext }, images: string) => {
  const ids = images === 'image' ? selectedImageIds(testContext) : uploadedImageIds(testContext);
  if (images === 'image') await expectSuccessfulRemovals(photoshootSaves, ids);
  else {
    await expectSuccessfulRemovals(photoshootSaves, [ids[1]]);
    await expect.poll(() => storedPhotoshoot(ids[0])).toBeUndefined();
    await expect.poll(() => indexedPhotoshoot(ids[0])).toBeUndefined();
  }
});

When("I apply the {uploadOrdinal} upload's photoshoot to all current uploads", async ({ page, testContext }, index: number) => {
  const upload = nthUpload(page, index);
  const field = upload.getByRole('combobox', { name: 'Photoshoot', exact: true });
  const empty = (await field.inputValue()).trim() === '';
  if (!empty) {
    await upload.getByRole('button', { name: 'Apply Photoshoot to 1 other image', exact: true }).click();
    return;
  }
  const ids = uploadedImageIds(testContext);
  expect(ids).toHaveLength(2);
  const sourceId = ids[index];
  const peerId = ids[1 - index];
  const peerTitle = await storedPhotoshoot(peerId);
  expect(peerTitle).toBeTruthy();
  const writes: Request[] = [];
  const isWrite = (request: Request, id: string) => {
    const url = new URL(request.url());
    return url.hostname.startsWith('media-metadata.') && url.pathname === `/metadata/${id}/photoshoot`
      && ['PUT', 'DELETE'].includes(request.method());
  };
  const listener = (request: Request) => { if (ids.some(id => isWrite(request, id))) writes.push(request); };
  page.on('request', listener);
  try {
    await upload.getByRole('button', { name: 'Clear Photoshoot on 1 other image', exact: true }).click();
    const confirm = upload.getByRole('button', { name: 'Clear Photoshoot on 1 other image?', exact: true });
    await expect(confirm).toBeVisible();
    expect(writes).toHaveLength(0);
    expect(await storedPhotoshoot(peerId)).toBe(peerTitle);
    const [response] = await Promise.all([
      page.waitForResponse(result => isWrite(result.request(), peerId) && result.request().method() === 'DELETE'),
      confirm.click(),
    ]);
    expect(response.ok()).toBe(true);
    expect(writes.filter(request => isWrite(request, sourceId))).toHaveLength(0);
  } finally {
    page.off('request', listener);
  }
});