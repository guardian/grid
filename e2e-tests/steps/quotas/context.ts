import type { Page } from '@playwright/test';

export interface QuotasContext {
  /** The tab the Quotas menu link opened. Set by "I choose {string} from the menu"; read by the new tab check. */
  newTab?: Page;
}
