import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';

export * from '../../../../../e2e-tests/steps/additional-metadata/helpers.ts';

export const toggleButton = (scope: Page | Locator, action: 'Show' | 'Hide') =>
  scope.getByRole('region', { name: 'Additional metadata', exact: true })
    .getByRole('button', { name: `${action} additional metadata`, exact: true });

export async function showSection(scope: Page | Locator): Promise<void> {
  await toggleButton(scope, 'Show').click();
  await expect(toggleButton(scope, 'Hide')).toBeVisible();
}
