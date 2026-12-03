import type { Page } from '@playwright/test';
import { KAHUNA_APP_URL } from '../setup.ts';

type ClientConfig = {
  systemName: string;
  maybeUploadLimitInBytes: number;
  shouldUploadStraightToBucket: boolean;
  usageRightsSummary: boolean
  aiSearchEnabled: boolean;
  useReaper: boolean;
  agencyPicksIngredients: Record<string, string[]> | null;
  recordDownloadAsUsage: boolean;
  showSendToPhotoSales: boolean;
  metadataTemplates: MetadataTemplateConfig[];
  maybeOrgOwnedValue: string | null | undefined;
  usePermissionsFilter: boolean;
  costFilterLabel: string;
  costFilterChargeable: boolean;
};

/** A metadata template as Kahuna's server config gives it to the client. */
export interface MetadataTemplateConfig {
  templateName: string;
  metadataFields: { name: string; value: string }[];
  usageRights?: Record<string, unknown> | null;
}

declare global {
  interface Window {
    _clientConfig: ClientConfig;
    _testClientConfig: Partial<ClientConfig>;
  }
}

/**
 * Set on the browser context, so a tab a scenario opens later gets the same config. Kahuna
 * reads it as its page loads, so an open Kahuna page is reloaded; otherwise it applies to
 * whichever page a later step opens.
 */
export async function setTestClientConfig(page: Page, config: Partial<ClientConfig>) {
  await page.context().addInitScript((config) => {
    window._testClientConfig = config;
  }, config);
  if (new URL(page.url()).origin === KAHUNA_APP_URL) await page.reload();
}