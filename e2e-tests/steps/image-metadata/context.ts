import type { MetadataField } from './helpers.ts';

export interface ImageMetadataContext {
  /** The metadata template a `Given` checked is configured, for a later step to choose. */
  templateName?: string;
  /** The last value a step changed a field to, for a later step to check was saved. */
  lastChange?: { field: MetadataField; value: string };
}
