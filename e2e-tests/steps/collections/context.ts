import type { Response } from '@playwright/test';

export interface CollectionsContext {
  /**
   * The failed response to Kahuna's request for the collections tree. Set by "loading
   * collections will fail"; read by the steps that check the picker after it failed.
   */
  failedLoad?: Promise<Response>;
  /**
   * What the collection being removed showed while its removal was in flight. Set by the remove
   * steps; read by the step that checks the progress shown.
   */
  shownWhileRemoving?: { text: string; removeControlVisible: boolean };
}
