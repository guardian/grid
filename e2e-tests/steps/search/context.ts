import type { Page } from '@playwright/test';

export interface SearchContext {
  /** A second browser tab opened in the same browser session. */
  newTab?: Page;
  /** The `q` of each search Kahuna ran since recording started (see recordSearches). */
  searchesRun?: string[];
  /** Ids of image copies seeded with a date field set to a relative time, keyed by that time. */
  datedImages?: Record<string, string>;
}
