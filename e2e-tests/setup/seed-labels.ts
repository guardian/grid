/**
 * Labels on images, added through the metadata editor as Kahuna does. The metadata editor
 * stores them in its edits table and notifies thrall, which copies them into the image's
 * Elasticsearch document for media-api to serve and for label suggestions to aggregate, so
 * seeding waits until media-api's searches find them.
 *
 * Seeding through the metadata editor, not the Elasticsearch document, matters: each later
 * label change publishes the edits table's whole list, which would drop labels it never had.
 *
 * Works on disposable image copies (seed-image.ts) and on uploaded images alike, as the
 * request only needs the image's id. Cleanup of a copy's edits is deleteImageCopies' job.
 */
import { MEDIA_API_PORT, SERVICE_CONFIGS, mediaKeyHeaders } from './constants.ts';
import { pollUntil } from './poll.ts';

const METADATA_EDITOR_URL = `http://localhost:${SERVICE_CONFIGS['metadata-editor'].port}`;
const MEDIA_API_URL = `http://localhost:${MEDIA_API_PORT}`;
const HEADERS = mediaKeyHeaders();

interface LabelCollection {
  data?: { data: string }[];
}

interface UserMetadataLabels {
  userMetadata?: { data?: { labels?: LabelCollection } };
}

const labelsOf = (collection?: LabelCollection): string[] =>
  (collection?.data ?? []).map((label) => label.data).sort();

/** The labels the metadata editor has stored for `mediaId`, sorted. */
export async function storedLabels(mediaId: string): Promise<string[]> {
  const response = await fetch(`${METADATA_EDITOR_URL}/metadata/${mediaId}/labels`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Fetching the labels of ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  return labelsOf((await response.json()) as LabelCollection);
}

/** The labels media-api serves for `mediaId`, sorted. */
export async function indexedLabels(mediaId: string): Promise<string[]> {
  const response = await fetch(`${MEDIA_API_URL}/images/${mediaId}`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Fetching image ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  const { data } = (await response.json()) as { data: UserMetadataLabels };
  return labelsOf(data.userMetadata?.data?.labels);
}

/**
 * The labels media-api's search finds `mediaId` with, sorted. Searches and label suggestions
 * only see a change once Elasticsearch refreshes the index, about a second after thrall writes
 * it, whereas fetching the image by id sees it straight away.
 */
async function searchedLabels(mediaId: string): Promise<string[] | undefined> {
  const response = await fetch(`${MEDIA_API_URL}/images?ids=${mediaId}&nonFree=true`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Searching for image ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  const { data } = (await response.json()) as { data: { data: UserMetadataLabels }[] };
  return data[0] && labelsOf(data[0].data.userMetadata?.data?.labels);
}

/** Add `labels` to `mediaId`, and wait for media-api to find it with them in searches. */
export async function seedLabels(mediaId: string, labels: string[]): Promise<void> {
  const response = await fetch(`${METADATA_EDITOR_URL}/metadata/${mediaId}/labels`, {
    method: 'POST',
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: labels }),
  });
  if (!response.ok) {
    throw new Error(`Adding labels to ${mediaId} failed: HTTP ${response.status} ${await response.text()}`);
  }
  const expected = JSON.stringify([...labels].sort());
  await pollUntil(() => searchedLabels(mediaId), (searched) => JSON.stringify(searched) === expected, {
    timeoutMs: 10_000,
    intervalMs: 100,
    failure: (searched) =>
      `Searches find image ${mediaId} with the labels ${JSON.stringify(searched)} after 10s, expected ${expected}`,
  });
}
