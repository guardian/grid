import type { Keyboard, Locator, Page } from '@playwright/test';
import { KAHUNA_APP_URL, expect } from '../../../../../e2e-tests/steps/setup.ts';
import * as upstream from '../../../../../e2e-tests/steps/search/helpers.ts';
import type { ClientConfig } from '../../../../../e2e-tests/steps/utils/test-config.ts';
import { setTestClientConfig } from '../utils/test-config.ts';

export * from '../../../../../e2e-tests/steps/search/helpers.ts';

export const cqlInput = (page: Page): Locator =>
  page.getByRole('toolbar', { name: 'Search and filter controls', exact: true }).locator('cql-input');

// The functions below copy upstream bodies, which would otherwise call upstream's cqlInput.

export const cqlPlaceholder = (page: Page): Locator => cqlInput(page).locator('.Cql__Placeholder');

export const searchBoxEditable = (page: Page): Locator => cqlInput(page).locator('.Cql__ContentEditable');

export async function searchBoxReady(page: Page): Promise<Locator> {
  const box = cqlInput(page);
  await box.waitFor();
  return box;
}

export async function expectSearchBoxEmpty(page: Page): Promise<void> {
  await expect(cqlInput(page)).toHaveAttribute('value', '');
}

export async function editSearchBox(page: Page, edit: (keyboard: Keyboard) => Promise<void>): Promise<void> {
  await searchBoxEditable(page).focus();
  await edit(page.keyboard);
}

export async function enablePermissionsFilterLayout(page: Page, config: Partial<ClientConfig> = {}): Promise<void> {
  await page.context().addInitScript(() => {
    if (!window.sessionStorage.getItem('e2e-search-preferences-cleared')) {
      window.sessionStorage.clear();
      window.sessionStorage.setItem('e2e-search-preferences-cleared', 'true');
    }
  });
  await setTestClientConfig(page, { ...config, usePermissionsFilter: true });
  await searchBoxReady(page);
}

export async function openSearchPage(page: Page): Promise<void> {
  await page.goto(`${KAHUNA_APP_URL}/search`);
  await searchBoxReady(page);
}

export async function openSearchLink(page: Page, params: Record<string, string>): Promise<void> {
  const searched = page.waitForRequest(upstream.isSearchRun);
  const query = Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  await page.goto(`${KAHUNA_APP_URL}/search?${query}`);
  await searched;
  await searchBoxReady(page);
}
