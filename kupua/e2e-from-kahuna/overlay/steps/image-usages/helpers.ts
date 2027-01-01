import type { Page } from '@playwright/test';
import { kupuaImageMetadataPanel } from '../../../lib/panel.ts';

export * from '../../../../../e2e-tests/steps/image-usages/helpers.ts';

export const usageRecords = (page: Page) =>
  kupuaImageMetadataPanel(page).locator('[id^="detail-usages-"] ul > li');
