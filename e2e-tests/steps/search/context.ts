import type { Page } from '@playwright/test';

export interface SearchContext {
  /** A second browser tab opened in the same browser session. */
  newTab?: Page;
  /** The `q` of each search Kahuna ran since recording started (see recordSearches). */
  searchesRun?: string[];
  /** Ids of image copies seeded for a scenario, keyed by how the scenario describes them (e.g. "5 days ago"). */
  seededImages?: Record<string, string>;
  /**
   * The unique description term behind each label a scenario's images are "described as".
   * Set and read by searchTermFor in search-results-count.steps.ts.
   */
  searchTerms?: Record<string, string>;
  /** URLs of the new-images checks Kahuna made, recorded by the new-images steps for a `Then` to read. */
  newImagesChecks?: string[];
}
