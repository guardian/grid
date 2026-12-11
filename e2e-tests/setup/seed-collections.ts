/**
 * Seeds the collections service with the collections the tests pick from.
 *
 * Collections can only be chosen in the UI, not typed, so any scenario that adds an image
 * to one needs it to exist before Kahuna first loads (and memoises) the collection list.
 */
import { ADMIN_API_KEY, MEDIA_API_PORT, mediaKeyHeaders, SERVICE_CONFIGS } from './constants.ts';
import { pollUntil } from './poll.ts';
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

// ---------------------------------------------------------------------------
// Collections a scenario needs, and the collections images are in
// ---------------------------------------------------------------------------

const COLLECTIONS_SERVICE_URL = `http://localhost:${SERVICE_CONFIGS.collections.port}`;
const MEDIA_API_URL = `http://localhost:${MEDIA_API_PORT}`;

/** A collection path as the collections service takes it, e.g. `['Sport', 'Football']`. */
export type CollectionPath = string[];

/** The URL of the collection at `path` in the collections tree, e.g. `/collections/Sport/Football`. */
const collectionUrl = (path: CollectionPath) =>
  `${COLLECTIONS_URL}/${path.map(encodeURIComponent).join('/')}`;

/**
 * Create the collection at `path` and each collection above it. Re-adding an existing one is a
 * no-op, so scenarios running alongside can need the same collections.
 */
export async function ensureCollection(path: CollectionPath): Promise<void> {
  for (const [index, name] of path.entries()) {
    const parent = path.slice(0, index);
    const response = await fetch(parent.length === 0 ? COLLECTIONS_URL : collectionUrl(parent), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...mediaKeyHeaders() },
      body: JSON.stringify({ data: name }),
    });
    if (!response.ok) {
      throw new Error(`Creating collection '${path.slice(0, index + 1).join('/')}' failed: HTTP ${response.status} ${await response.text()}`);
    }
  }
}

/** Whether the collection at `path` is in the collections tree. */
export async function collectionExists(path: CollectionPath): Promise<boolean> {
  const response = await fetch(collectionUrl(path), { headers: mediaKeyHeaders() });
  if (response.status === 404) return false;
  if (!response.ok) {
    throw new Error(`Fetching collection '${path.join('/')}' failed: HTTP ${response.status} ${await response.text()}`);
  }
  return true;
}

/** Remove the collection at `path` from the collections tree, if it is there. Only the admin key may. */
export async function removeCollection(path: CollectionPath): Promise<void> {
  const response = await fetch(collectionUrl(path), { method: 'DELETE', headers: mediaKeyHeaders(ADMIN_API_KEY) });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Removing collection '${path.join('/')}' failed: HTTP ${response.status} ${await response.text()}`);
  }
}

/** The path ids (lower-cased paths, e.g. `sport/football`) the collections service stores for `mediaId`. */
export async function storedImageCollections(mediaId: string): Promise<string[]> {
  const response = await fetch(`${COLLECTIONS_SERVICE_URL}/images/${mediaId}`, { headers: mediaKeyHeaders() });
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(`Fetching the collections of ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  const { data } = (await response.json()) as { data: { pathId: string }[] };
  return data.map(({ pathId }) => pathId);
}

/**
 * The path ids of the collections media-api's search finds `mediaId` in. Searches only see a
 * change once Elasticsearch refreshes the index, after thrall writes it, so this is the last
 * place a change shows.
 */
export async function searchedImageCollections(mediaId: string): Promise<string[]> {
  const response = await fetch(`${MEDIA_API_URL}/images?ids=${mediaId}&nonFree=true`, { headers: mediaKeyHeaders() });
  if (!response.ok) {
    throw new Error(`Searching for image ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  const { data } = (await response.json()) as {
    data: { data: { collections?: { data: { pathId: string } }[] } }[];
  };
  return (data[0]?.data.collections ?? []).map(({ data: { pathId } }) => pathId);
}

export const pathId = (path: CollectionPath) => path.join('/').toLowerCase();

/**
 * Add `mediaId` to each collection in `paths` through the collections service, as Kahuna does,
 * so it is stored where Kahuna removes it from, and wait for media-api's search to find it in them.
 * The collections need not exist in the collections tree.
 */
export async function seedImageCollections(mediaId: string, paths: CollectionPath[]): Promise<void> {
  for (const path of paths) {
    const response = await fetch(`${COLLECTIONS_SERVICE_URL}/images/${mediaId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...mediaKeyHeaders() },
      body: JSON.stringify({ data: path }),
    });
    if (!response.ok) {
      throw new Error(`Adding ${mediaId} to '${path.join('/')}' failed: HTTP ${response.status} ${await response.text()}`);
    }
  }
  const expected = paths.map(pathId).sort();
  await pollUntil(
    async () => (await searchedImageCollections(mediaId)).sort(),
    (searched) => JSON.stringify(searched) === JSON.stringify(expected),
    {
      timeoutMs: 10_000,
      intervalMs: 100,
      failure: (searched) =>
        `Searches find image ${mediaId} in the collections ${JSON.stringify(searched)} after 10s, expected ${JSON.stringify(expected)}`,
    },
  );
}
