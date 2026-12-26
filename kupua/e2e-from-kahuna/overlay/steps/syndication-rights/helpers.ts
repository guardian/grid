import type { Page } from '@playwright/test';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';

export * from '../../../../../e2e-tests/steps/syndication-rights/helpers.ts';

export const syndicationRightsRegion = (page: Page) =>
  kupuaImageMetadataPanel(page).getByText('Syndication rights', { exact: true }).locator('..');
