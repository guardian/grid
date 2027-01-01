import type { Locator, Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../../e2e-tests/setup/constants.ts';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import { expectNoEditPermissionForImage } from '../../../e2e-tests/steps/utils/api/media-api.ts';
import { signedInAccount } from '../../../e2e-tests/steps/utils/auth.ts';
import { PLAIN_IMAGE } from '../../../e2e-tests/steps/utils/single-image.ts';

export const kupuaImageMetadataPanel = (scope: Page | Locator) =>
  scope.getByRole('complementary', { name: 'Image metadata', exact: true })
    .or(scope.locator('#section-right-metadata'));

export async function waitForMetadataAuthority(page: Page, ids: string[]): Promise<void> {
  expect(ids.length, 'no images were seeded').toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled();
  const searchPanel = page.locator('#section-right-metadata');
  if (await searchPanel.isVisible()) {
    await expect(searchPanel.locator('div[aria-busy]').first()).toHaveAttribute('aria-busy', 'false');
  }
  if (await signedInAccount(page) === TEST_ACCOUNTS.restricted) {
    const uploader = PLAIN_IMAGE._source.uploadedBy;
    if (typeof uploader !== 'string') throw new Error('Missing fixture uploader');
    for (const id of ids) await expectNoEditPermissionForImage(page, id, uploader);
  }
}
