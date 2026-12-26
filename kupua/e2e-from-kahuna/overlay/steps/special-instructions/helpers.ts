import type { Locator, Page } from '@playwright/test';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';

export * from '../../../../../e2e-tests/steps/special-instructions/helpers.ts';

export const specialInstructionsRegion = (page: Page) =>
  kupuaImageMetadataPanel(page).locator('[data-metadata-field]')
    .filter({ has: page.getByRole('term').filter({ hasText: /^\s*Special instructions\s*$/ }) });

export const editButton = (region: Locator) =>
  region.getByRole('button', { name: 'Edit Special instructions', exact: true, includeHidden: true });
