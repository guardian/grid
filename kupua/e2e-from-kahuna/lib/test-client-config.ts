import type { BrowserContext, Page } from '@playwright/test';
import { isDeepStrictEqual } from 'node:util';
import type { ClientConfig } from '../../../e2e-tests/steps/utils/test-config.ts';
import { KAHUNA_APP_URL } from '../../../e2e-tests/steps/setup.ts';
import { validateSiteSettings } from '../../src/lib/site-settings.ts';
import type {} from '../../src/lib/hosted-config.ts';

// The Node harness imports the hosted validator, not Vite's client runtime.
declare global {
  interface ImportMetaEnv {
    readonly VITE_HOSTED?: string;
    readonly VITE_USE_MEDIA_API?: string;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

type Overlay = {
  settings: Record<string, unknown>;
  upload: Record<string, unknown>;
};
type Pending = { version: number; config: Partial<ClientConfig>; overlay: Overlay };

const pending = new WeakMap<BrowserContext, Pending>();

function toOverlay(config: Partial<ClientConfig>): Overlay {
  const settings: Record<string, unknown> = {};
  const upload: Record<string, unknown> = {};
  const known = new Set<keyof ClientConfig>([
    'fieldAliases', 'aiSearchEnabled', 'useReaper', 'recordDownloadAsUsage', 'agencyPicksIngredients',
    'maybeUploadLimitInBytes', 'shouldUploadStraightToBucket', 'maybeOrgOwnedValue', 'systemName',
    'usageRightsSummary', 'showSendToPhotoSales', 'metadataTemplates', 'usePermissionsFilter',
    'costFilterLabel', 'domainMetadataSpecs', 'interimFilterOptions', 'permissionsDefault',
  ]);
  for (const key of Object.keys(config)) {
    if (!known.has(key as keyof ClientConfig)) throw new Error(`Unknown Kupua E2E test configuration key: ${key}`);
  }
  const noOpKeys = [
    'maybeOrgOwnedValue', 'systemName', 'usageRightsSummary', 'showSendToPhotoSales', 'metadataTemplates',
    'usePermissionsFilter', 'costFilterLabel', 'domainMetadataSpecs', 'interimFilterOptions', 'permissionsDefault',
  ] as const;
  const noOps = noOpKeys.filter(key => Object.hasOwn(config, key));
  if (noOps.length) console.log(`Kupua E2E: test settings with no hosted equivalent: ${noOps.join(', ')}`);
  for (const key of ['fieldAliases', 'aiSearchEnabled', 'useReaper', 'recordDownloadAsUsage'] as const) {
    if (config[key] !== undefined) settings[key] = config[key];
  }
  if (config.agencyPicksIngredients !== undefined) {
    settings.hasAgencyPicks = config.agencyPicksIngredients !== null;
    settings.agencyPicksIngredients = config.agencyPicksIngredients ?? {};
  }
  if (config.maybeUploadLimitInBytes !== undefined) upload.maxFileBytes = config.maybeUploadLimitInBytes;
  if (config.shouldUploadStraightToBucket !== undefined) upload.transport = config.shouldUploadStraightToBucket ? 'signed' : 'direct';
  return { settings, upload };
}

export async function setKupuaTestClientConfig(page: Page, config: Partial<ClientConfig>): Promise<void> {
  const context = page.context();
  const previous = pending.get(context);
  const merged = { ...previous?.config, ...config };
  const next: Pending = { version: (previous?.version ?? 0) + 1, config: merged, overlay: toOverlay(merged) };
  pending.set(context, next);
  await context.addInitScript(({ origin, version, overlay }) => {
    if (window.location.origin !== origin) return;
    type Marker = { version: number; applied: number; overlay: typeof overlay };
    const testWindow = window as Window & { __kupuaE2eTestConfig?: Marker };
    const marker = testWindow.__kupuaE2eTestConfig;
    if (marker) {
      if (version > marker.version) Object.assign(marker, { version, overlay });
      return;
    }
    const state: Marker = { version, applied: 0, overlay };
    testWindow.__kupuaE2eTestConfig = state;
    let boot: unknown;
    Object.defineProperty(window, '__KUPUA_CONFIG__', {
      configurable: true,
      enumerable: true,
      get: () => boot,
      set: (incoming: unknown) => {
        if (!incoming || typeof incoming !== 'object' || !('gridConfig' in incoming) ||
            !incoming.gridConfig || typeof incoming.gridConfig !== 'object') {
          throw new Error('Kupua E2E test configuration requires hosted gridConfig');
        }
        const gridConfig = { ...incoming.gridConfig, ...state.overlay.settings };
        if (Object.keys(state.overlay.upload).length) {
          if (!('upload' in gridConfig) || !gridConfig.upload || typeof gridConfig.upload !== 'object') {
            throw new Error('Kupua E2E upload override requires hosted upload configuration');
          }
          gridConfig.upload = { ...gridConfig.upload, ...state.overlay.upload };
        }
        boot = { ...incoming, gridConfig };
        state.applied = state.version;
      },
    });
  }, { origin: new URL(KAHUNA_APP_URL).origin, version: next.version, overlay: next.overlay });
  if (new URL(page.url()).origin === new URL(KAHUNA_APP_URL).origin) await page.reload();
}

export async function verifyKupuaTestClientConfig(page: Page): Promise<void> {
  const expected = pending.get(page.context());
  if (!expected) return;
  const actual = await page.evaluate((overlay) => {
    const testWindow = window as Window & {
      __kupuaE2eTestConfig?: { version: number; applied: number };
      __KUPUA_CONFIG__?: { gridConfig?: Record<string, unknown> };
    };
    const marker = testWindow.__kupuaE2eTestConfig;
    const grid = testWindow.__KUPUA_CONFIG__?.gridConfig;
    const upload = grid?.upload;
    const sameEntries = (expectedValues: Record<string, unknown>, actualValues: Record<string, unknown>) =>
      Object.entries(expectedValues).every(([key, value]) => JSON.stringify(actualValues[key]) === JSON.stringify(value));
    const isRecord = (value: unknown): value is Record<string, unknown> =>
      !!value && typeof value === 'object' && !Array.isArray(value);
    const matches = !!grid && sameEntries(overlay.settings, grid) &&
      (!Object.keys(overlay.upload).length || isRecord(upload) && sameEntries(overlay.upload, upload));
    return marker ? { version: marker.version, applied: marker.applied, matches, grid } : null;
  }, expected.overlay);
  pending.delete(page.context());
  if (!actual || actual.version !== expected.version || actual.applied !== expected.version || !actual.matches) {
    throw new Error('Kupua E2E test configuration was not applied to the hosted page');
  }
  const validated = validateSiteSettings(actual.grid);
  const expectedSettings = validateSiteSettings(expected.overlay.settings);
  if (Object.keys(expectedSettings).length !== Object.keys(expected.overlay.settings).length ||
      Object.entries(expectedSettings).some(([key, value]) => !isDeepStrictEqual(Reflect.get(validated, key), value)) ||
      Object.entries(expected.overlay.upload).some(([key, value]) => !validated.upload ||
        !isDeepStrictEqual(Reflect.get(validated.upload, key), value))) {
    throw new Error('Kupua E2E test configuration was rejected by the hosted settings validator');
  }
}
