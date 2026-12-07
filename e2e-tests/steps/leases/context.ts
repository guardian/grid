import type { Locator } from '@playwright/test';

export interface LeasesContext {
  /** When a lease access type was chosen in the add lease form. */
  accessChosenAt?: Date;
  /** What `watchDuringWrites` showed while each lease write was in flight (see recordShownDuringSaves). */
  shownDuringWrites?: string[];
  /** The element recordShownDuringSaves reads during each lease write; the add lease control by default. */
  watchDuringWrites?: Locator;
  /** Ids of the images a scenario uploaded, in order. Set and read by the lease upload steps. */
  uploadedImageIds?: string[];
  /** The metadata template a `Given` chose for a later step to select or apply. */
  metadataTemplate?: string;
}
