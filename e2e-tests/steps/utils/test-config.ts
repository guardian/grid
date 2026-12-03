import type { Page } from '@playwright/test';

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

/** Set on the browser context, so a tab a scenario opens later gets the same config. */
export async function setTestClientConfig(page: Page, config: Partial<ClientConfig>) {
  await page.context().addInitScript((config) => {
    window._testClientConfig = config;
  }, config);
  await page.reload();
}