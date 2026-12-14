import type { Response } from '@playwright/test';

export interface CollectionsContext {
  /**
   * The failed response to Kahuna's request for the collections tree. Set by "loading
   * collections will fail"; read by the steps that check the picker after it failed.
   */
  failedLoad?: Promise<Response>;
}
