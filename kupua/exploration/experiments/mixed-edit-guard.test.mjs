import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = await readFile(new URL('./mixed-edit-guard.js', import.meta.url), 'utf8');

function fixture() {
  const requests = [];
  const native = async (url, options) => { requests.push([url, options]); return { status: 200 }; };
  class XHR { open() {} send() {} }
  const context = { window: { fetch: native }, XMLHttpRequest: XHR, Request, URL, location: { href: 'https://fixture.test/search' }, performance };
  runInNewContext(source, context);
  let ack = 0;
  const guard = context.window.__createMixedEditGuard({ origin: 'https://fixture.test', metadataPrefix: '/grid-metadata', rightsIds: ['a'], descriptionId: 'b',
    rightsValue: { creator: 'new' }, descriptionValue: 'new description', descriptionBefore: { description: 'old', credit: 'keep' }, onRightsAck: count => { ack = count; } });
  return { context, guard, requests, native, get ack() { return ack; } };
}

test('guard admits exact writes and restores owned transports', async () => {
  const { context, guard, requests, native } = fixture();
  guard.install();
  assert.equal(await guard.control(), true);
  guard.arm();
  assert.equal(guard.isInstalled(), true);
  const send = (path, method, data) => context.window.fetch(`https://fixture.test/grid-metadata/metadata/${path}`, { method, ...(data && { body: JSON.stringify({ data }) }) });
  await send('a/usage-rights', 'PUT', { creator: 'new' });
  await send('a/metadata/set-from-usage-rights', 'POST');
  await send('b/metadata', 'PUT', { description: 'new description', credit: 'keep' });
  assert.equal(requests.length, 3);
  assert.equal(guard.stats.rightsAcknowledged, 1);
  assert.deepEqual({ ...guard.cleanup({ receiptsSettled: true }) }, { restored: true, pending: 0 });
  assert.equal(context.window.fetch, native);
  assert.equal(guard.isInstalled(), false);
});

test('guard rejects unexpected and duplicate writes without dispatch', async () => {
  for (const [path, method, body] of [
    ['a/metadata/set-from-usage-rights', 'POST', undefined],
    ['b/metadata', 'PUT', { description: 'new description', credit: 'changed' }],
    ['other/usage-rights', 'PUT', { creator: 'new' }],
  ]) {
    const { context, guard, requests } = fixture();
    guard.install(); guard.arm();
    await assert.rejects(context.window.fetch(`https://fixture.test/grid-metadata/metadata/${path}`, { method, ...(body && { body: JSON.stringify({ data: body }) }) }));
    assert.equal(requests.length, 0);
    assert.equal(guard.stats.trips, 1);
    assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
  }
  const { context, guard, requests } = fixture();
  guard.install(); guard.arm();
  const options = { method: 'PUT', body: JSON.stringify({ data: { creator: 'new' } }) };
  await context.window.fetch('https://fixture.test/grid-metadata/metadata/a/usage-rights', options);
  await assert.rejects(context.window.fetch('https://fixture.test/grid-metadata/metadata/a/usage-rights', options));
  assert.equal(requests.length, 1);
  assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
});

test('pending writes prevent cleanup and failed writes fence later writes', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  class XHR { open() {} send() {} }
  const context = { window: { fetch: () => pending }, XMLHttpRequest: XHR, Request, URL, location: { href: 'https://fixture.test/search' }, performance };
  runInNewContext(source, context);
  const guard = context.window.__createMixedEditGuard({ origin: 'https://fixture.test', metadataPrefix: '/grid-metadata', rightsIds: ['a'], descriptionId: 'b',
    rightsValue: { creator: 'new' }, descriptionValue: 'new description', descriptionBefore: { credit: 'keep' } });
  guard.install(); guard.arm();
  const write = context.window.fetch('https://fixture.test/grid-metadata/metadata/a/usage-rights', { method: 'PUT', body: JSON.stringify({ data: { creator: 'new' } }) });
  assert.deepEqual({ ...guard.cleanup({ receiptsSettled: true }) }, { restored: false, pending: 1 });
  resolve({ status: 503 });
  await write;
  assert.equal(guard.stats.failed, true);
  assert.equal(guard.cleanup().restored, false);
  assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
});

test('tenth successful Rights acknowledgement is counted and XHR writes are blocked', async () => {
  const requests = [];
  class XHR { open() {} send() { requests.push('xhr'); } }
  const context = { window: { fetch: async url => { requests.push(url); return { status: 200 }; } },
    XMLHttpRequest: XHR, Request, URL, location: { href: 'https://fixture.test/search' }, performance };
  runInNewContext(source, context);
  const acknowledgements = [];
  const rightsIds = Array.from({ length: 11 }, (_, index) => `target-${index}`);
  const guard = context.window.__createMixedEditGuard({ origin: 'https://fixture.test', metadataPrefix: '/grid-metadata', rightsIds, descriptionId: 'description',
    rightsValue: { creator: 'new' }, descriptionValue: 'new description', descriptionBefore: {}, onRightsAck: count => acknowledgements.push(count) });
  guard.install(); guard.arm();
  for (const id of rightsIds) await context.window.fetch(`https://fixture.test/grid-metadata/metadata/${id}/usage-rights`,
    { method: 'PUT', body: JSON.stringify({ data: { creator: 'new' } }) });
  assert.equal(acknowledgements[9], 10);
  assert.equal(acknowledgements.length, 11);
  const xhr = new context.XMLHttpRequest();
  xhr.open('POST', 'https://fixture.test/unapproved');
  assert.throws(() => xhr.send());
  assert.equal(requests.length, 11);
  assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
});

test('guard records app reads separately from writes', async () => {
  const { context, guard } = fixture();
  guard.install(); guard.arm();
  await context.window.fetch('https://fixture.test/api/images/mget', { method: 'POST', body: JSON.stringify({ ids: ['a', 'b'] }) });
  await context.window.fetch('https://fixture.test/grid-metadata/metadata/b');
  assert.equal(guard.stats.reads.length, 2);
  assert.equal(guard.stats.reads[0].requestedIds, 2);
  assert.equal(guard.stats.reads[0].descriptionTarget, true);
  assert.equal(guard.stats.reads[1].descriptionTarget, true);
  assert.equal(guard.stats.writes.length, 0);
  assert.equal(guard.stats.peakRequests, 1);
  assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
});

test('an inner session wrapper can resend beneath the page guard', async () => {
  let attempts = 0;
  const native = async () => ({ status: ++attempts === 1 ? 401 : 200 });
  const wrapped = async () => {
    const response = await native();
    return response.status === 401 ? native() : response;
  };
  class XHR { open() {} send() {} }
  const context = { window: { fetch: wrapped }, XMLHttpRequest: XHR, Request, URL, location: { href: 'https://fixture.test/search' }, performance };
  runInNewContext(source, context);
  const guard = context.window.__createMixedEditGuard({ origin: 'https://fixture.test', metadataPrefix: '/grid-metadata', rightsIds: ['a'], descriptionId: 'b',
    rightsValue: { creator: 'new' }, descriptionValue: 'new description', descriptionBefore: {} });
  guard.install(); guard.arm();
  await context.window.fetch('https://fixture.test/grid-metadata/metadata/a/usage-rights', { method: 'PUT', body: JSON.stringify({ data: { creator: 'new' } }) });
  assert.equal(attempts, 2);
  assert.equal(guard.stats.attempts, 1);
  assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
});