import type { Page } from '@playwright/test';
import { accessOfLabel, addLease, addLeaseButton, labelOfAccess, leaseItem, leaseItems, leasesRegion, pollLeasesOf, storedImageLeases } from '../../../e2e-tests/steps/leases/helpers.ts';
import { nthUpload, uploadedImageIds } from '../../../e2e-tests/steps/upload/helpers.ts';
import { infoPanel, selectImages, selectedImageIds } from '../../../e2e-tests/steps/utils/search-selection.ts';
import { expectNoEditPermissionForImage } from '../../../e2e-tests/steps/utils/api/media-api.ts';
import { PLAIN_IMAGE } from '../../../e2e-tests/steps/utils/single-image.ts';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import { Given, Then, When } from '../lib/bdd.ts';
import { confirmTwice } from '../lib/confirm-twice.ts';

const uploadLeases = (page: Page, index: number) => nthUpload(page, index).locator('.lease-editor');

Given('the {uploadOrdinal} upload has a(n) {string} lease', async ({ page, dialogs, testContext }, index: number, access: string) => {
  const scope = uploadLeases(page, index);
  const label = labelOfAccess(access);
  await expect(addLeaseButton(scope)).toBeEnabled();
  await addLease(dialogs, testContext, scope, label);
  await expect(leaseItem(scope, label)).toBeVisible();
  await pollLeasesOf(uploadedImageIds(testContext)[index]).toContainEqual(expect.objectContaining({ access: accessOfLabel(label) }));
});

When("I apply the first upload's leases to all current uploads", async ({ page, testContext }) => {
  const source = uploadLeases(page, 0);
  testContext.leases.watchDuringWrites = source.getByRole('button', { name: 'Applying leases to 1 other image', exact: true });
  await source.getByRole('button', { name: 'Replace leases on the 1 other image', exact: true }).click();
});

Then('the other upload shows {string} while its leases are replaced', async ({ page, testContext }, text: string) => {
  expect(text).toBe('Updating...');
  await expect.poll(() => testContext.leases.shownDuringWrites).toContain('Applying leases to 1 other image');
  await expect(uploadLeases(page, 0).getByRole('button', { name: 'Replace leases on the 1 other image', exact: true })).toBeVisible();
});

Then('both uploads show a(n) {string} lease', async ({ page, testContext }, label: string) => {
  for (const [index, id] of uploadedImageIds(testContext).entries()) {
    await expect(leaseItem(uploadLeases(page, index), label)).toBeVisible();
    await pollLeasesOf(id).toContainEqual(expect.objectContaining({ access: accessOfLabel(label) }));
  }
});

Given('the {string} prompt is shown on the first upload', async ({ page }, text: string) => {
  expect(text).toBe('Remove ALL leases in job?');
  const scope = uploadLeases(page, 0);
  await expect(addLeaseButton(scope)).toBeEnabled();
  await expect(leaseItems(scope)).toHaveCount(0);
  await scope.getByRole('button', { name: 'Clear leases on 1 other image', exact: true }).click();
  await expect(scope.getByRole('button', { name: 'Remove ALL leases from the 1 other image?', exact: true })).toBeVisible();
});

When('I confirm removing all leases', async ({ page }) => {
  await uploadLeases(page, 0).getByRole('button', { name: 'Remove ALL leases from the 1 other image?', exact: true }).click();
});

Then('neither upload has any leases', async ({ page, testContext }) => {
  for (const [index, id] of uploadedImageIds(testContext).entries()) {
    await expect(leaseItems(uploadLeases(page, index))).toHaveCount(0);
    await pollLeasesOf(id).toEqual([]);
  }
});

Then('I am asked {string}', async ({ dialogs }, message: string) => {
  const kahuna = 'One or more of the selected images have syndication leases. These will be overwritten. Do you wish to proceed?';
  if (message !== kahuna) return dialogs.expect(message);
  await expect.poll(() => dialogs.messages).toContain('Replace existing syndication leases on 1 image?');
});

Then('I am alerted {string}', async ({ page, dialogs, testContext }, message: string) => {
  if (message !== 'Something when wrong when deleting, please try again!') return dialogs.expect(message);
  await page.getByRole('button', { name: /^Activity: .*needs you$/ }).click();
  const row = page.getByRole('region', { name: 'Activity', exact: true }).locator('li').filter({ hasText: 'Leases' });
  await expect(row.getByText('Leases', { exact: true })).toBeVisible();
  await expect(row.getByText('Not confirmed on 1', { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  expect(await storedImageLeases(testContext)).toHaveLength(1);
});

When('I add a(n) {string} lease with the notes {string}', async ({ page, dialogs, testContext }, access: string, notes: string) => {
  await addLease(dialogs, testContext, leasesRegion(page), access, {
    notes,
    watch: page.getByRole('button', { name: 'Activity: saving', exact: true }),
  });
});

Then('the add lease control shows {string} while the lease is saved', async ({ page, testContext }, text: string) => {
  expect(text).toBe('Updating...');
  await expect.poll(() => testContext.leases.shownDuringWrites).toContain('Activity: saving');
  await expect(page.getByRole('button', { name: 'Activity: saving', exact: true })).toBeHidden();
});

When('I delete the lease and confirm', async ({ page }) => {
  const row = leasesRegion(page).getByRole('listitem');
  await confirmTwice(
    row.getByRole('button', { name: /^Delete .+ lease$/ }),
    row.getByRole('button', { name: /^Confirm delete .+ lease$/ }),
  );
});

Then('I see the {string} lease in the {string} region', async ({ page }, label: string, region: string) => {
  const scope = region === 'Leases' ? leasesRegion(page) : page.getByRole('region', { name: region, exact: true });
  await expect(leaseItem(scope, label)).toBeVisible();
});

Then('I see a(n) {string} button', async ({ page }, name: string) => {
  const button = name === 'Add lease to image' ? addLeaseButton(leasesRegion(page)) : page.getByRole('button', { name, exact: true });
  await expect(button).toBeVisible();
});

Then('I do not see a(n) {string} button', async ({ page, testContext }, name: string) => {
  if (name === 'Add lease to image') {
    const uploader = PLAIN_IMAGE._source.uploadedBy;
    if (!testContext.imageId || typeof uploader !== 'string') throw new Error('Missing seeded image or uploader');
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled();
    await expectNoEditPermissionForImage(page, testContext.imageId, uploader);
    await expect(leaseItems(leasesRegion(page))).toBeVisible();
    await expect(addLeaseButton(leasesRegion(page))).toBeHidden();
    return;
  }
  await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
});

When('I add a(n) {string} lease from the info panel', async ({ page, dialogs, testContext }, access: string) => {
  await addLease(dialogs, testContext, infoPanel(page).locator('.lease-editor'), access);
});

When('I select both images and add a(n) {string} lease', async ({ page, dialogs, testContext }, access: string) => {
  const ids = selectedImageIds(testContext);
  await pollLeasesOf(ids[0]).toContainEqual(expect.objectContaining({ access: 'deny-syndication' }));
  await page.reload();
  await selectImages(page, ids);
  await expect(infoPanel(page).getByText('Deny syndication', { exact: true })).toBeVisible();
  await addLease(dialogs, testContext, infoPanel(page).locator('.lease-editor'), access);
});

Then("the info panel's {string} region shows a(n) {string} lease", async ({ page, testContext }, region: string, label: string) => {
  const scope = region === 'Leases' ? infoPanel(page).locator('.lease-editor') : infoPanel(page).getByRole('region', { name: region, exact: true });
  await expect(leaseItem(scope, label)).toBeVisible();
  for (const id of selectedImageIds(testContext)) {
    await pollLeasesOf(id).toContainEqual(expect.objectContaining({ access: accessOfLabel(label) }));
  }
});
