import type { Request } from '@playwright/test';

export interface SearchContext {
  /** The `q` of each search Kahuna ran since recording started (see recordSearches). */
  searchesRun?: string[];
  /** The next search Kahuna runs, captured before an action that should trigger one. */
  nextSearch?: Promise<Request>;
  /** Ids of image copies seeded with a date field set to a relative time, keyed by that time. */
  datedImages?: Record<string, string>;
}
