import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ImageSource } from './image-fixtures.ts';
import { indexImageCopy } from './seed-image.ts';

test('an image copy without owning edits starts from its final effective metadata', async (context) => {
  const indexed: ImageSource[] = [];
  context.mock.method(globalThis, 'fetch', async (_url: string, request: RequestInit) => {
    assert.ok(typeof request.body === 'string');
    indexed.push(JSON.parse(request.body) as ImageSource);
    return new Response(null, { status: 201 });
  });

  const location = { city: 'London', country: 'UK' };
  const originalMetadata = { description: 'Original caption', credit: 'Original credit', location };
  const metadata = { ...originalMetadata, description: 'Edited caption', credit: 'Edited credit' };
  const source = {
    originalMetadata,
    metadata,
    userMetadata: { description: metadata.description, credit: metadata.credit },
    userMetadataLastModified: '2026-01-01T00:00:00Z',
    suggestMetadataCredit: metadata.credit,
  };

  const id = await indexImageCopy(source, (copyId) => ({
    metadata: { keywords: [copyId], credit: undefined },
  }));
  const expected = { description: 'Edited caption', location, keywords: [id] };
  assert.equal(indexed[0].id, id);
  assert.deepEqual(indexed[0].metadata, expected);
  assert.deepEqual(indexed[0].originalMetadata, expected);
  for (const field of ['userMetadata', 'userMetadataLastModified', 'suggestMetadataCredit']) {
    assert.equal(Object.hasOwn(indexed[0], field), false, field);
  }

  await indexImageCopy(source, { originalMetadata, metadata: { credit: 'Copy credit' } });
  assert.deepEqual(indexed[1].originalMetadata, originalMetadata);
  assert.deepEqual(indexed[1].metadata, { ...metadata, credit: 'Copy credit' });
  assert.equal(indexed[1].suggestMetadataCredit, 'Copy credit');

  await indexImageCopy(source, { originalMetadata: undefined });
  assert.equal(Object.hasOwn(indexed[2], 'originalMetadata'), false);
  assert.deepEqual(indexed[2].metadata, metadata);

  await indexImageCopy(source);
  assert.deepEqual(indexed[3].metadata, metadata);
  assert.deepEqual(indexed[3].originalMetadata, metadata);

  assert.deepEqual(source, {
    originalMetadata: { description: 'Original caption', credit: 'Original credit', location },
    metadata: { description: 'Edited caption', credit: 'Edited credit', location },
    userMetadata: { description: 'Edited caption', credit: 'Edited credit' },
    userMetadataLastModified: '2026-01-01T00:00:00Z',
    suggestMetadataCredit: 'Edited credit',
  });
});