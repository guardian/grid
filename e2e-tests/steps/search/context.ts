import type { Request } from '@playwright/test';

export interface SearchContext {
  /** The `q` of each search Kahuna ran since recording started (see recordSearches). */
  searchesRun?: string[];
  /** The next search Kahuna runs, captured before an action that should trigger one. */
  nextSearch?: Promise<Request>;
}
