import type { Locator, Page } from '@playwright/test';

export const kupuaImageMetadataPanel = (scope: Page | Locator) =>
  scope.getByRole('complementary', { name: 'Image metadata', exact: true });
