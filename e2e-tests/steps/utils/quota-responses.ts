import type { Page, Route } from '@playwright/test';
import { KAHUNA_APP_URL, MEDIA_API_APP_URL } from '../setup.ts';

/** The request quotas.js makes for every supplier's usage and quota. */
export const isQuotasRequest = (url: URL): boolean =>
  url.origin === MEDIA_API_APP_URL && url.pathname === '/usage/quotas';

interface SupplierOverride {
  /** Images allowed in the period; `null` removes the quota. */
  quota?: number | null;
  /** Images used in the period. */
  usage?: number;
}

/** One supplier's entry in media-api's `data.store` (SupplierUsageStatus in UsageStore.scala). */
interface SupplierUsageStatus {
  exceeded: boolean;
  fractionOfQuota: number;
  usage: { agency: string; count: number };
  quota?: { agency: string; count: number };
}

/**
 * Changes the quotas media-api reports, so scenarios control each supplier's quota and usage
 * without editing the quota file in S3 or indexing images. Backs the `quotaResponses` fixture,
 * whose route is installed when a step first asks for it, before the quotas page opens.
 */
export class QuotaResponses {
  private readonly overrides = new Map<string, SupplierOverride>();
  private failing = false;

  private constructor() {}

  static async install(page: Page): Promise<QuotaResponses> {
    const responses = new QuotaResponses();
    await page.route(isQuotasRequest, (route) => responses.answer(route));
    return responses;
  }

  setQuota(supplier: string, quota: number | null): void {
    this.overrides.set(supplier, { ...this.overrides.get(supplier), quota });
  }

  setUsage(supplier: string, usage: number): void {
    this.overrides.set(supplier, { ...this.overrides.get(supplier), usage });
  }

  /** Answer with the error media-api gives when it can't read its usage store. */
  failAll(): void {
    this.failing = true;
  }

  private async answer(route: Route): Promise<void> {
    if (this.failing) {
      await route.fulfill({
        status: 500,
        contentType: 'application/vnd.argo+json',
        // quotas.js fetches with credentials, so it can only read the body with these headers.
        headers: { 'Access-Control-Allow-Origin': KAHUNA_APP_URL, 'Access-Control-Allow-Credentials': 'true' },
        json: { errorKey: 'unknown-error', errorMessage: 'quota access failed' },
      });
      return;
    }
    const response = await route.fetch();
    const json = await response.json();
    const store: Record<string, SupplierUsageStatus> = json.data.store;
    for (const [supplier, override] of this.overrides) {
      store[supplier] = patchedStatus(supplier, store[supplier], override);
    }
    // Keep media-api's argo Content-Type, as the real response has it.
    await route.fulfill({ response, json, contentType: response.headers()['content-type'] });
  }
}

/** Apply `override`, recalculating `exceeded` the way UsageStore.getSupplierUsageStatus does. */
function patchedStatus(
  supplier: string,
  current: SupplierUsageStatus | undefined,
  override: SupplierOverride,
): SupplierUsageStatus {
  const usage = override.usage ?? current?.usage.count ?? 0;
  const quota = override.quota === undefined ? current?.quota?.count : (override.quota ?? undefined);
  return {
    exceeded: quota !== undefined && usage >= quota,
    fractionOfQuota: quota !== undefined ? usage / quota : 0,
    usage: { agency: supplier, count: usage },
    ...(quota !== undefined && { quota: { agency: supplier, count: quota } }),
  };
}
