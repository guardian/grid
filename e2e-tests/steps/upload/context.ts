import type { FileChooser, Locator, Response } from '@playwright/test';

export interface UploadContext {
  mediaApiResponse?: Promise<Response>;
  fileChooser?: Promise<FileChooser>;
  /** The query run on the search page before navigating to the upload page. */
  previousSearchQuery?: string;
  /** Path of the image uploaded earlier in a scenario, to re-upload the same bytes. */
  uploadedImagePath?: string;
  /** The delete control a `Given` set up, for a later `When` to act on. */
  deleteButton?: Locator;
  /** A field value edited before applying a metadata template, to assert its restoration. */
  editedByline?: string;
  /** Embedded metadata values expected to appear in the editor, keyed by field name. */
  expectedMetadata?: Record<string, string>;
  /** Field values batch-applied across current uploads, keyed by the feature-table label. */
  batchApplied?: Record<string, string>;
  /** Labels added in the upload prompt to apply to every upload. */
  presetLabels?: string[];
}
