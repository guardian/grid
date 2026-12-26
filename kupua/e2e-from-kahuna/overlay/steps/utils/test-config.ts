/** Kupua takes test settings through its hosted configuration, not window._testClientConfig. */
import type { Page } from '@playwright/test';
import type { ClientConfig } from '../../../../../e2e-tests/steps/utils/test-config.ts';
import { setKupuaTestClientConfig } from '../../../lib/test-client-config.ts';

export * from '../../../../../e2e-tests/steps/utils/test-config.ts';

export async function setTestClientConfig(page: Page, config: Partial<ClientConfig>) {
  await setKupuaTestClientConfig(page, config);
}
