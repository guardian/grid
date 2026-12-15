/**
 * Disposable copies of the seeded image fixtures, for scenarios that change an image.
 *
 * Each copy gets a unique id and is indexed straight into Elasticsearch, so scenarios that
 * save edits never touch the shared fixtures or each other, including under parallel runs
 * and retries. The copy reuses the source fixture's asset paths (seed-image-files.ts uploads
 * those to S3), so it renders without uploading any image bytes.
 */
import { randomBytes } from 'node:crypto';
import { DeleteItemCommand } from '@aws-sdk/client-dynamodb';
import { ELASTICSEARCH_PORT, LOCALSTACK_PORT } from './constants.ts';
import type { ImageSource } from './image-fixtures.ts';
import { provisioningClients } from './provision.ts';
import { removeLeases } from './seed-leases.ts';

const IMAGES_ALIAS = 'Images_Current';
const EDITS_TABLE = 'EditsTable';

const documentUrl = (id: string) =>
  `http://localhost:${ELASTICSEARCH_PORT}/${IMAGES_ALIAS}/_doc/${id}`;

/**
 * Fields to replace on a copy, or a function of the copy's id that returns them. `metadata` is
 * the exception: its fields are merged into the copy's metadata, and a field set to
 * `undefined` is removed, e.g. `{ metadata: { byline: undefined } }` for an image with no byline.
 */
export type ImageOverrides = Partial<ImageSource> | ((id: string) => Partial<ImageSource>);

/**
 * Index a copy of `source` (e.g. a fixture from `findSeededImage`), with `overrides` applied
 * (see ImageOverrides), and return its id. Searchable once this resolves.
 * The copy starts with no leases, collections, exports, usages or edits.
 */
export async function indexImageCopy(
  source: ImageSource,
  overrides: ImageOverrides = {},
): Promise<string> {
  // Media ids are SHA-1 hex digests, so keep the copy's id the same shape.
  const id = randomBytes(20).toString('hex');
  const { metadata, ...fields } = structuredClone(typeof overrides === 'function' ? overrides(id) : overrides);
  const image: ImageSource = {
    ...structuredClone(source),
    id,
    leases: { leases: [], lastModified: null },
    collections: [],
    exports: [],
    usages: [],
    ...fields,
  };
  // Edits belong to the metadata editor's record for this id, which starts out empty.
  delete image.userMetadata;
  delete image.userMetadataLastModified;
  if (metadata) mergeMetadata(image, metadata);

  const response = await fetch(`${documentUrl(id)}?op_type=create&refresh=wait_for`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(image),
  });
  if (response.status !== 201) {
    throw new Error(`Indexing image copy ${id} failed: HTTP ${response.status} ${await response.text()}`);
  }
  return id;
}

function mergeMetadata(image: ImageSource, patch: NonNullable<ImageSource['metadata']>): void {
  const merged = { ...image.metadata, ...patch };
  for (const [key, value] of Object.entries(merged)) {
    if (value === undefined) delete merged[key];
  }
  image.metadata = merged;
  // Grid indexes the credit again for credit suggestions, so keep the copy consistent.
  if ('credit' in patch) {
    if (merged.credit === undefined) delete image.suggestMetadataCredit;
    else image.suggestMetadataCredit = merged.credit;
  }
}

/** The stored document of an image copy, or undefined once it has been deleted. */
export async function readImageCopy(id: string): Promise<ImageSource | undefined> {
  const response = await fetch(documentUrl(id));
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(`Reading image copy ${id} failed: HTTP ${response.status} ${await response.text()}`);
  }
  return ((await response.json()) as { _source: ImageSource })._source;
}

/** Replace top-level fields on an image copy, as thrall would. Readable once this resolves. */
export async function updateImageCopy(id: string, fields: Partial<ImageSource>): Promise<void> {
  const response = await fetch(
    `http://localhost:${ELASTICSEARCH_PORT}/${IMAGES_ALIAS}/_update/${id}?refresh=wait_for`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc: fields }),
    },
  );
  if (!response.ok) {
    throw new Error(`Updating image copy ${id} failed: HTTP ${response.status} ${await response.text()}`);
  }
}

/**
 * Delete image copies and any edits or leases stored for them. Only for ids from
 * `indexImageCopy`: the copies share their assets with the fixtures, so the Grid's own image
 * deletion must not be used. Leases are removed through the leases service before the copy is
 * deleted, while the service can still look the image up. Thrall updates edits and leases
 * without upserting, so a late update cannot bring a deleted copy back.
 */
export async function deleteImageCopies(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { dynamo } = provisioningClients(`http://localhost:${LOCALSTACK_PORT}`);
  try {
    const results = await Promise.allSettled(
      ids.flatMap((id) => [
        (async () => {
          await removeLeases(id);
          const response = await fetch(`${documentUrl(id)}?refresh=wait_for`, { method: 'DELETE' });
          if (response.status !== 200 && response.status !== 404) {
            throw new Error(`Deleting image copy ${id} failed: HTTP ${response.status} ${await response.text()}`);
          }
        })(),
        dynamo.send(new DeleteItemCommand({ TableName: EDITS_TABLE, Key: { id: { S: id } } })),
      ]),
    );
    const failures = results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
    if (failures.length > 0) {
      throw new AggregateError(failures, `Cleaning up image copies ${ids.join(', ')} failed`);
    }
  } finally {
    dynamo.destroy();
  }
}
