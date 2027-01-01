import type { Page } from '@playwright/test';
import { KAHUNA_APP_URL, expect } from '../../../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../../../e2e-tests/steps/setup.ts';

export * from '../../../../../e2e-tests/steps/utils/single-image.ts';

export async function openImage(page: Page, imageId: string): Promise<void> {
  await page.goto(`${KAHUNA_APP_URL}/images/${imageId}`);
  await expect(page.locator(`[id=${JSON.stringify(`detail-metadata-${imageId}`)}]`)).toBeVisible();
}

export async function openSeededImage(page: Page, testContext: TestContext): Promise<void> {
  expect(testContext.imageId, 'no image was seeded by an earlier step').toBeDefined();
  await openImage(page, testContext.imageId!);
}
