import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = await readFile(new URL('./upload-comparison-local.js', import.meta.url), 'utf8');
const imageId = 'a'.repeat(40);
const otherId = 'b'.repeat(40);
const loader = 'https://loader.media.local.dev-gutools.co.uk';
const metadata = 'https://media-metadata.local.dev-gutools.co.uk';
const storage = 'https://localstack.media.local.dev-gutools.co.uk';
const signed = `${storage}/synthetic?X-Amz-Signature=fixture`;

function fixture({ fetchImpl, mode = 'hosted', finalUrl, clock = performance, cohort, maxMs = 60000, firstManualSave } = {}) {
  const forwarded = [];
  const file = { name: 'sample.jpg', size: 3, type: 'image/jpeg' };
  const native = fetchImpl ?? (async (url, options) => {
    forwarded.push({ url, options });
    if (String(url) === `${loader}/prepare`) return new Response(JSON.stringify({ [imageId]: signed }), { status: 200 });
    return new Response('{}', { status: 200 });
  });
  class XHR {
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader() {}
    send(body) {
      forwarded.push({ url: this.url, options: { method: this.method, body } });
      this.readyState = 4;
      this.status = 200;
      this.responseURL = finalUrl ?? new URL(this.url, context.location.href).href;
      this.responseText = String(this.url).endsWith('/prepare') ? JSON.stringify({ [imageId]: signed }) : '{}';
      for (const listener of this.listeners ?? []) listener.call(this);
    }
    addEventListener(type, listener) { if (type === 'readystatechange') (this.listeners ??= []).push(listener); }
    removeEventListener(type, listener) { if (type === 'readystatechange') this.listeners = (this.listeners ?? []).filter(item => item !== listener); }
  }
  const bridge = { original: native, dispatch: undefined };
  bridge.relay = function (...args) { return (bridge.dispatch ?? bridge.original).apply(this, args); };
  const appFetch = (...args) => bridge.relay(...args);
  const pageOrigin = mode === 'vite' ? 'https://kupua.media.local.dev-gutools.co.uk' : 'https://media.local.dev-gutools.co.uk';
  const context = { window: { fetch: appFetch, __mixedFetchBridge: bridge }, XMLHttpRequest: XHR, URL, Headers, Request, Response, performance: clock,
    location: { href: `${pageOrigin}/upload`, origin: pageOrigin } };
  runInNewContext(source, context);
  const guard = context.window.__createUploadComparisonGuard({ mode, files: cohort ?? new Map([[imageId, file]]), maxMs, firstManualSave });
  guard.install();
  return { context, guard, bridge, file, forwarded, native, appFetch };
}

test('first manual save refuses a staged peer or a replay of the admitted source', async () => {
  const file = { name: 'sample.jpg' }, peer = { name: 'peer.jpg' };
  const cohort = new Map([[imageId, file], [otherId, peer]]);
  for (const refusedId of [otherId, imageId]) {
    const { guard, bridge } = fixture({ cohort, firstManualSave: true, fetchImpl: async (url, options) => {
      if (url === `${loader}/prepare`) {
        const [id] = Object.keys(JSON.parse(options.body));
        return Response.json({ [id]: `${signed}&ordinal=${id === imageId ? 1 : 2}` });
      }
      return Response.json({});
    } });
    assert.equal(await guard.control(), true);
    guard.arm();
    for (const [index, [id, staged]] of [...cohort].entries()) {
      await bridge.relay(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [id]: staged.name }) });
      await bridge.relay(`${signed}&ordinal=${index + 1}`, { method: 'PUT', body: staged, headers: { 'x-amz-meta-media-id': id } });
    }
    const put = (id, description) => bridge.relay(`${metadata}/metadata/${id}/metadata`, {
      method: 'PUT', body: JSON.stringify({ data: { description } }),
    });
    const value = 'Synthetic manual first upload save';
    assert.equal(guard.planFirstSave(imageId), false);
    await put(imageId, 'sample');
    assert.equal(guard.planFirstSave(imageId), true);
    await put(imageId, value);
    await assert.rejects(put(refusedId, value), /refused request/);
    assert.equal(guard.snapshot().byKind.source.ok, 1);
    assert.equal(guard.snapshot().trips, 1);
    assert.equal(guard.cleanup({ settled: true }).restored, true);
  }
});

test('verifies 3000 targets and a control in bounded pages with sanitized failure evidence', async () => {
  const { context } = fixture();
  const read = context.window.__readUploadVerificationPages;
  const ids = Array.from({ length: 3001 }, (_, index) => index.toString(16).padStart(40, '0'));
  const sizes = [];
  const respond = requested => Response.json({ data: requested.map(id => ({ data: { id } })) });
  const rows = await read(ids, (requested, timeoutMs) => {
    assert.equal(timeoutMs, 20000);
    sizes.push(requested.length);
    return respond(requested);
  });
  assert.deepEqual(sizes, [...Array(300).fill(10), 1]);
  assert.deepEqual(Array.from(rows, row => row.data.id), ids);
  await assert.rejects(read(ids, requested => requested.includes(ids[50]) ? new Response('not retained', { status: 503 }) : respond(requested)),
    error => {
      assert.deepEqual({ ...error.readback }, { kind: 'http', status: 503, page: 6, requested: 10, priorRows: 50 });
      return true;
    });
});

test('admits the full pressure cohort but refuses to exceed its bound', () => {
  const { context, file } = fixture();
  const files = new Map(Array.from({ length: 3000 }, (_, index) => [index.toString(16).padStart(40, '0'), file]));
  const createGuard = maxMs => context.window.__createUploadComparisonGuard({ mode: 'kahuna', files, maxMs });
  assert.doesNotThrow(() => createGuard(5400000));
  assert.throws(() => createGuard(7200001), /Invalid upload comparison budget/);
  assert.equal(context.window.__uploadVerificationBudget(10, false), 60000);
  assert.equal(context.window.__uploadVerificationBudget(500, true), 1335000);
  assert.equal(context.window.__uploadVerificationBudget(3000, false), 1800000);
  assert.equal(context.window.__uploadVerificationBudget(3000, true), 1800000);
  files.set(otherId, file);
  assert.throws(() => createGuard(5400000), /Invalid upload comparison budget/);
});

test('long upload admits legitimate late writes but fences after the agreed deadline', async () => {
  let now = 0;
  const { guard, bridge, file, forwarded } = fixture({ clock: { now: () => now }, maxMs: 5400000 });
  assert.equal(await guard.control(), true);
  guard.arm();
  await bridge.relay(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [imageId]: file.name }) });
  await bridge.relay(signed, { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': imageId } });
  now = 600001;
  await bridge.relay(`${loader}/uploadStatus/${imageId}`, { method: 'POST', body: JSON.stringify({ status: 'QUEUED' }) });
  now = 5400001;
  await assert.rejects(bridge.relay(`${metadata}/metadata/${imageId}/metadata`, {
    method: 'PUT', body: JSON.stringify({ data: { description: 'sample' } }),
  }));
  assert.equal(forwarded.length, 3);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('admits only the staged file and its exact signed capability', async () => {
  const { guard, bridge, file, forwarded } = fixture();
  assert.equal(await guard.control(), true);
  guard.arm();
  await bridge.relay(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [imageId]: file.name }) });
  await assert.rejects(bridge.relay(`${storage}/other?X-Amz-Signature=fixture`, { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': imageId } }));
  assert.equal(forwarded.length, 1);
  assert.equal(guard.snapshot().trips, 1);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('does not arm without its positive-controlled transport guard', () => {
  const { guard } = fixture();
  assert.throws(() => guard.arm(), /not ready/);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('records prepare response headers before waiting for its capability body', async () => {
  let controller;
  const body = new ReadableStream({ start(stream) { controller = stream; } });
  const { guard, bridge } = fixture({ fetchImpl: async () => new Response(body, { status: 200 }) });
  assert.equal(await guard.control(), true);
  guard.arm();
  const pending = bridge.relay(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [imageId]: 'sample.jpg' }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof guard.snapshot().byKind.prepare.lastHeadersMs, 'number');
  assert.equal(guard.snapshot().byKind.prepare.pending, 1);
  controller.enqueue(new TextEncoder().encode(JSON.stringify({ [imageId]: signed })));
  controller.close();
  await pending;
  assert.equal(guard.snapshot().byKind.prepare.ok, 1);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('reports the first completed status per image, not a later duplicate', async () => {
  let now = 0;
  const { guard, bridge } = fixture({ clock: { now: () => now }, fetchImpl: async () =>
    new Response(JSON.stringify({ data: { status: 'COMPLETED' } }), { status: 200 }) });
  assert.equal(await guard.control(), true);
  guard.arm();
  now = 10;
  await bridge.relay(`${loader}/uploadStatus/${imageId}`);
  await new Promise(resolve => setImmediate(resolve));
  now = 20;
  await bridge.relay(`${loader}/uploadStatus/${imageId}`);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(guard.snapshot().byKind.status.lastCompletedMs, 10);
  assert.equal(guard.progress().byKind.status.completed, 1);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('Kahuna XHR prepare exposes only the returned local storage capability', async () => {
  const { context, guard, bridge, file, forwarded } = fixture({ mode: 'kahuna' });
  assert.equal(await guard.control(), true);
  guard.arm();
  const request = new context.XMLHttpRequest();
  request.open('POST', `${loader}/prepare`);
  request.send(JSON.stringify({ [imageId]: file.name }));
  await bridge.relay(signed, { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': imageId } });
  const queue = new context.XMLHttpRequest();
  queue.open('POST', `${loader}/uploadStatus/${imageId}`);
  queue.send(JSON.stringify({ status: 'QUEUED' }));
  const description = new context.XMLHttpRequest();
  description.open('PUT', `${metadata}/metadata/${imageId}/metadata`);
  description.send(JSON.stringify({ data: { description: 'sample' } }));
  assert.equal(forwarded.length, 4);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('refuses non-local mutations before either transport sends them', async () => {
  for (const transport of ['fetch', 'xhr']) {
    const { context, guard, bridge, forwarded } = fixture();
    assert.equal(await guard.control(), true);
    guard.arm();
    if (transport === 'fetch') await assert.rejects(bridge.relay('https://example.test/unexpected', { method: 'POST' }));
    else {
      const request = new context.XMLHttpRequest();
      request.open('PUT', 'https://example.test/unexpected');
      assert.throws(() => request.send());
    }
    assert.equal(forwarded.length, 0);
    assert.equal(guard.cleanup({ settled: true }).restored, true);
  }
});

test('detects an XHR response from a different origin and fences later writes', async () => {
  const { context, guard, bridge, file, forwarded } = fixture({ mode: 'kahuna', finalUrl: 'https://example.test/redirected' });
  assert.equal(await guard.control(), true);
  guard.arm();
  const request = new context.XMLHttpRequest();
  request.open('POST', `${loader}/prepare`);
  request.send(JSON.stringify({ [imageId]: file.name }));
  assert.equal(guard.snapshot().failed, true);
  await assert.rejects(bridge.relay(signed, { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': imageId } }));
  assert.equal(forwarded.length, 1);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('detects an XHR response at a different path on the same origin', async () => {
  const { context, guard, file } = fixture({ mode: 'kahuna', finalUrl: `${loader}/unexpected` });
  assert.equal(await guard.control(), true);
  guard.arm();
  const request = new context.XMLHttpRequest();
  request.open('POST', `${loader}/prepare`);
  request.send(JSON.stringify({ [imageId]: file.name }));
  assert.equal(guard.snapshot().failed, true);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('Vite accepts an exact relative local proxy route', async () => {
  const { guard, bridge, file } = fixture({ mode: 'vite', fetchImpl: async () => {
    const response = new Response(JSON.stringify({ [imageId]: signed }), { status: 200 });
    Object.defineProperty(response, 'url', { value: 'https://kupua.media.local.dev-gutools.co.uk/grid-local-loader/prepare' });
    return response;
  } });
  assert.equal(await guard.control(), true);
  guard.arm();
  const response = await bridge.relay('/grid-local-loader/prepare', { method: 'POST', body: JSON.stringify({ [imageId]: file.name }) });
  assert.equal(response.status, 200);
  assert.equal(guard.snapshot().failed, false);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('keeps an in-flight arrow separate from late automatic writes', async () => {
  const lateId = 'c'.repeat(40);
  const cohort = new Map([imageId, otherId, lateId].map((id, index) => [id, { name: `sample-${index}.jpg` }]));
  const sent = [];
  const { guard, bridge } = fixture({ cohort, fetchImpl: async (url, options) => {
    sent.push({ url, options });
    if (url === `${loader}/prepare`) {
      const [id] = Object.keys(JSON.parse(options.body));
      return Response.json({ [id]: signed });
    }
    return Response.json({ data: { status: 'COMPLETED' } });
  } });
  const put = (id, description) => bridge.relay(`${metadata}/metadata/${id}/metadata`, {
    method: 'PUT', body: JSON.stringify({ data: { description } }),
  });
  const upload = async id => {
    const file = cohort.get(id);
    await bridge.relay(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [id]: file.name }) });
    await bridge.relay(signed, { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': id } });
    await bridge.relay(`${loader}/uploadStatus/${id}`, { method: 'POST', body: JSON.stringify({ status: 'QUEUED' }) });
    await bridge.relay(`${loader}/uploadStatus/${id}`);
    await put(id, file.name.replace(/\.jpg$/, ''));
  };
  const value = 'Synthetic arrow overlap';
  assert.equal(await guard.control(), true);
  guard.arm();
  await upload(imageId);
  await upload(otherId);
  assert.equal(guard.planDescription({ kind: 'source', ids: [imageId], value, duringUpload: false }), false);
  assert.equal(guard.planDescription({ kind: 'source', ids: [imageId], value, duringUpload: true }), true);
  await put(imageId, value);
  assert.equal(guard.planDescription({ kind: 'arrow', ids: [otherId, lateId], value, duringUpload: true }), false);
  assert.equal(guard.planDescription({ kind: 'arrow', ids: [otherId], value, duringUpload: true }), true);
  await put(otherId, value);
  await upload(lateId);
  const { byKind } = guard.snapshot();
  assert.deepEqual([byKind.description.ok, byKind.source.ok, byKind.arrow.ok, byKind.arrowSource.ok], [3, 1, 1, 0]);
  const before = sent.length;
  await assert.rejects(put(lateId, value));
  assert.equal(sent.length, before);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('accepts the exact upload sequence and refuses duplicate writes', async () => {
  const { guard, bridge, file, forwarded, context, appFetch } = fixture();
  assert.equal(await guard.control(), true);
  guard.arm();
  await bridge.relay(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [imageId]: file.name }) });
  await bridge.relay(signed, { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': imageId } });
  await bridge.relay(`${loader}/uploadStatus/${imageId}`, { method: 'POST', body: JSON.stringify({ status: 'QUEUED' }) });
  const description = { method: 'PUT', body: JSON.stringify({ data: { description: 'sample' } }) };
  await bridge.relay(`${metadata}/metadata/${imageId}/metadata`, description);
  await assert.rejects(bridge.relay(`${metadata}/metadata/${imageId}/metadata`, description));
  assert.equal(forwarded.length, 4);
  assert.equal(forwarded.every(entry => entry.options.redirect === 'error'), true);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
  assert.equal(context.window.fetch, appFetch);
});

test('renewal resend is stopped before a second mutation reaches transport', async () => {
  let sent = 0;
  const { guard, bridge } = fixture({ fetchImpl: async () => { sent++; return new Response('{}', { status: 419 }); } });
  assert.equal(await guard.control(), true);
  guard.arm();
  const renewingFetch = async (...args) => {
    const response = await bridge.relay(...args);
    return response.status === 419 ? bridge.relay(...args) : response;
  };
  await assert.rejects(renewingFetch(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [imageId]: 'sample.jpg' }) }));
  assert.equal(sent, 1);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('keeps the guard installed while a dispatched write is unresolved', async () => {
  let release;
  const { guard, bridge } = fixture({ fetchImpl: () => new Promise(resolve => { release = resolve; }) });
  assert.equal(await guard.control(), true);
  guard.arm();
  const pending = bridge.relay(`${loader}/prepare`, { method: 'POST', body: JSON.stringify({ [imageId]: 'sample.jpg' }) });
  assert.deepEqual({ ...guard.cleanup({ settled: true }) }, { restored: false, pending: 1 });
  release(new Response('{}', { status: 503 }));
  await pending;
  assert.equal(guard.snapshot().failed, true);
  assert.equal(guard.cleanup({ settled: false }).restored, false);
  assert.equal(guard.cleanup({ settled: true }).restored, true);
});

test('verifies exact membership, raw and effective description, and source integrity', () => {
  const { context, file } = fixture();
  const inspect = context.window.__inspectUploadComparisonRows;
  const files = new Map([[imageId, file]]);
  const row = { data: { id: imageId, metadata: { description: 'sample' },
    userMetadata: { data: { metadata: { data: { description: 'sample' } } } }, source: { size: 3, mimeType: 'image/jpeg' } } };
  assert.deepEqual({ ...inspect([row], files) }, { returned: 1, exact: 1, raw: 1, source: 1, expected: 1 });
  assert.deepEqual({ ...inspect([row], new Map([[imageId, file], [otherId, file]])) },
    { returned: 1, exact: 1, raw: 1, source: 1, expected: 2 });
  assert.equal(inspect([{ data: { ...row.data, id: otherId } }], files).exact, 0);
  assert.equal(inspect([{ data: { ...row.data, userMetadata: { data: { metadata: { data: { description: 'sample', credit: 'unexpected' } } } } } }], files).raw, 0);
  assert.equal(inspect([{ data: { ...row.data, source: { size: 4, mimeType: 'image/jpeg' } } }], files).source, 0);
  assert.equal(inspect([row, row], files).returned, 0);
});