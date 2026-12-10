/**
 * Seeds the collections service with the collections the tests pick from.
 *
 * Collections can only be chosen in the UI, not typed, so any scenario that adds an image
 * to one needs it to exist before Kahuna first loads (and memoises) the collection list.
 */
import { mediaKeyHeaders, SERVICE_CONFIGS } from './constants.ts';
import { SEARCH_CHIP_COLLECTION } from '../fixtures/elasticsearch/search-chips.ts';

export const E2E_COLLECTION = 'e2e-batch';

const COLLECTIONS_URL = `http://localhost:${SERVICE_CONFIGS.collections.port}/collections`;

/** Create the fixture collections at the root. Re-adding an existing one is a no-op. */
export async function seedCollections(signal?: AbortSignal): Promise<void> {
  for (const collection of [E2E_COLLECTION, SEARCH_CHIP_COLLECTION]) {
    const response = await fetch(COLLECTIONS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...mediaKeyHeaders() },
      body: JSON.stringify({ data: collection }),
      signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(signal ? [signal] : [])]),
    });

    if (!response.ok) {
      throw new Error(`Collections seed failed for '${collection}': HTTP ${response.status} ${await response.text()}`);
    }
  }
}
