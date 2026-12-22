/**
 * Photoshoots on images, set through the metadata editor as Kahuna does. The metadata editor
 * stores them in its edits table and notifies thrall, which copies them into the image's
 * Elasticsearch document (with the completion input photoshoot suggestions come from) for
 * media-api to serve, so seeding waits until media-api's searches find it.
 *
 * Works on disposable image copies (seed-image.ts) and on uploaded images alike, as the
 * request only needs the image's id. Cleanup of a copy's edits is deleteImageCopies' job.
 */
import { MEDIA_API_PORT, SERVICE_CONFIGS, mediaKeyHeaders } from './constants.ts';
import { pollUntil } from './poll.ts';

const METADATA_EDITOR_URL = `http://localhost:${SERVICE_CONFIGS['metadata-editor'].port}`;
const MEDIA_API_URL = `http://localhost:${MEDIA_API_PORT}`;
const HEADERS = mediaKeyHeaders();

/** The photoshoot title the metadata editor has stored for `mediaId`, if any. */
export async function storedPhotoshoot(mediaId: string): Promise<string | undefined> {
  const response = await fetch(`${METADATA_EDITOR_URL}/metadata/${mediaId}/photoshoot`, { headers: HEADERS });
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(`Fetching the photoshoot of ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  return ((await response.json()) as { data: { title: string } }).data.title;
}

/** The photoshoot title media-api serves for `mediaId`, if any. */
export async function indexedPhotoshoot(mediaId: string): Promise<string | undefined> {
  const response = await fetch(`${MEDIA_API_URL}/images/${mediaId}`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Fetching image ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  const { data } = (await response.json()) as {
    data: { userMetadata?: { data?: { photoshoot?: { data?: { title: string } } } } };
  };
  return data.userMetadata?.data?.photoshoot?.data?.title;
}

/**
 * The photoshoot title media-api's search finds `mediaId` with. Searches and photoshoot
 * suggestions only see a change once Elasticsearch refreshes the index, about a second after
 * thrall writes it, whereas fetching the image by id sees it straight away.
 */
async function searchedPhotoshoot(mediaId: string): Promise<string | undefined> {
  const response = await fetch(`${MEDIA_API_URL}/images?ids=${mediaId}&nonFree=true`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Searching for image ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  const { data } = (await response.json()) as {
    data: { data: { userMetadata?: { data?: { photoshoot?: { data?: { title: string } } } } } }[];
  };
  return data[0]?.data.userMetadata?.data?.photoshoot?.data?.title;
}

/** Give `mediaId` the photoshoot `title`, and wait for media-api to find it by it in searches. */
export async function seedPhotoshoot(mediaId: string, title: string): Promise<void> {
  // The metadata editor answers 500 when its Kinesis put to LocalStack fails, as it occasionally
  // does under load. Setting the photoshoot again is harmless, so retry.
  const response = await pollUntil(
    () =>
      fetch(`${METADATA_EDITOR_URL}/metadata/${mediaId}/photoshoot`, {
        method: 'PUT',
        headers: { ...HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { title } }),
      }),
    (response) => response.status < 500,
    {
      timeoutMs: 10_000,
      intervalMs: 500,
      failure: (response) => `Setting the photoshoot of ${mediaId} failed for 10s: HTTP ${response.status}`,
    },
  );
  if (!response.ok) {
    throw new Error(`Setting the photoshoot of ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  await pollUntil(() => searchedPhotoshoot(mediaId), (searched) => searched === title, {
    timeoutMs: 10_000,
    intervalMs: 100,
    failure: (searched) =>
      `Searches find image ${mediaId} with the photoshoot ${JSON.stringify(searched)} after 10s, expected "${title}"`,
  });
}
