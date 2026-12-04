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
  domainMetadataSpecs: DomainMetadataSpecConfig[];
  fieldAliases: FieldAliasConfig[];
};

/** A domain metadata model as Kahuna's server config gives it to the client. */
export interface DomainMetadataSpecConfig {
  name: string;
  label: string;
  description?: string;
  fields: {
    name: string;
    label: string;
    fieldType: 'string' | 'datetime' | 'integer' | 'select';
    options?: string[];
    allowEditOptions: boolean;
  }[];
}

/** A search field alias as Kahuna's server config gives it to the client. */
export interface FieldAliasConfig {
  alias: string;
  label: string;
  elasticsearchPath: string;
  displaySearchHint: boolean;
  displayInAdditionalMetadata: boolean;
  searchHintOptions: string[];
  matchViaExistence?: boolean;
}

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
 * Set on the browser context, so a tab a scenario opens later gets the same config. Merges
 * with earlier calls in the scenario, so separate steps can each set their own keys.
 */
export async function setTestClientConfig(page: Page, config: Partial<ClientConfig>) {
  await page.context().addInitScript((config) => {
    window._testClientConfig = { ...window._testClientConfig, ...config };
  }, config);
  if (new URL(page.url()).origin === KAHUNA_APP_URL) await page.reload();
}