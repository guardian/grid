export interface RightsAndRestrictionsContext {
  /** The usage rights category code a `Given` chose the opened image by. */
  usageRightsCategory?: string;
  /** The seeded images selected for an edit-permission scenario, with their uploaders. */
  permissionImages?: { id: string; uploadedBy: string }[];
  /** Rights editor property values a step filled in, keyed by property label. */
  rightsProperties?: Record<string, string>;
}
