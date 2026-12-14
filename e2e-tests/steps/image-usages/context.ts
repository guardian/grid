import type { SeedUsage, UsageStatus } from './helpers.ts';

export interface ImageUsagesContext {
  /** The usages seeded on the image a scenario opened. */
  usages?: SeedUsage[];
  /** The id of the image copy the usages were seeded on. */
  usagesImageId?: string;
  /** The status of the group that "that usage group" steps refer to. */
  usageGroup?: UsageStatus;
  /** URLs of the DELETE requests Kahuna sent to remove an image's usages. */
  deleteUsagesRequests?: string[];
}
