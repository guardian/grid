import { Given, Then, expect } from '../setup.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { expectNoUploadPermission } from '../utils/api/media-api.ts';
import { switchAccount } from '../utils/auth.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import { addressParam, expectOnlyImageShown, openSearchLink, searchBoxReady } from './helpers.ts';

/** Another test account, standing in for someone else whose uploads a search link can name. */
const OTHER_UPLOADER = TEST_ACCOUNTS.restricted;

Given('the cost checkbox is labelled {string} in the configuration', async ({ page }, label: string) => {
  await setTestClientConfig(page, { costFilterLabel: label });
  await searchBoxReady(page);
});

Given(
  'the cost checkbox is configured as {string}, which includes payable images when ticked',
  async ({ page }, label: string) => {
    await setTestClientConfig(page, { costFilterLabel: label, costFilterChargeable: true });
    await searchBoxReady(page);
  },
);

Given('the org-owned filter is configured as {string}', async ({ page }, value: string) => {
  await setTestClientConfig(page, { maybeOrgOwnedValue: value });
  await searchBoxReady(page);
});

Given('the org-owned filter is not configured', async ({ page }) => {
  // Kahuna's server config gives the client `undefined` when it's off; null is falsy in the same way.
  await setTestClientConfig(page, { maybeOrgOwnedValue: null });
  await searchBoxReady(page);
});

Given('I am signed in without upload permission', async ({ page }) => {
  await switchAccount(page, TEST_ACCOUNTS.noUpload);
  await expectNoUploadPermission(page);
  // Wait for a search: by then media-api's root has loaded, so Kahuna knows whether I can upload.
  await openSearchLink(page, {});
});

Given('an image uploaded by me and an image uploaded by someone else', async ({ seedImage, testContext }) => {
  testContext.search.seededImages = {
    me: await seedImage(PLAIN_IMAGE._source, { uploadedBy: TEST_ACCOUNTS.fullAccess }),
    // PLAIN_IMAGE's own uploader isn't a test account.
    'someone else': await seedImage(PLAIN_IMAGE._source),
  };
});

Given('I open a search link with me as the uploader', async ({ page }) => {
  await openSearchLink(page, { uploadedBy: TEST_ACCOUNTS.fullAccess });
});

Given('I open a search link with another person as the uploader', async ({ page }) => {
  await openSearchLink(page, { uploadedBy: OTHER_UPLOADER });
});

Then('only the image uploaded by me should be shown', async ({ page, testContext }) => {
  await expectOnlyImageShown(page, testContext.search.seededImages!.me);
});

Then('the page address should have the other person as the uploader', async ({ page }) => {
  await expect.poll(() => addressParam(page, 'uploadedBy')).toBe(OTHER_UPLOADER);
});
