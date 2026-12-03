import type { Page } from '@playwright/test';

export interface SearchContext {
  /** A second browser tab opened in the same browser session. */
  newTab?: Page;
  /** The `q` of each search Kahuna ran since recording started (see recordSearches). */
  searchesRun?: string[];
  /** Ids of image copies seeded for a scenario, keyed by how the scenario describes them (e.g. "5 days ago", "me"). */
  seededImages?: Record<string, string>;
}
