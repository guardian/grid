import type { Locator } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';

export async function confirmTwice(initial: Locator, confirmation: Locator): Promise<void> {
  await expect(initial).toBeEnabled();
  await initial.scrollIntoViewIfNeeded();
  // Do not spend the confirmation window on the initial actionability check.
  await initial.click({ trial: true });
  await initial.click();
  await expect(confirmation).toBeVisible();
  await confirmation.click();
}
