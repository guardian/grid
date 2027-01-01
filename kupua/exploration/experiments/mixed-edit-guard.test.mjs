import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = await readFile(new URL('./mixed-edit-guard.js', import.meta.url), 'utf8');
const traceSource = await readFile(new URL('./rights-tail-trace.js', import.meta.url), 'utf8');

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

test('opt-in XHR Rights writes require exact recipients and prior acknowledgement', async () => {
  const requests = [];
  class XHR {
    open(method, url) { this.method = method; this.url = url; }
    addEventListener(type, listener) { if (type === 'loadend') this.listener = listener; }
    send(body) { requests.push({ method:this.method, url:this.url, body }); this.status = 200; this.listener?.(); }
  }
  const context = { window: { fetch: async () => ({ status: 200 }) }, XMLHttpRequest: XHR, Request, URL,
    location: { href: 'https://fixture.test/search' }, performance };
  runInNewContext(source, context);
  const guard = context.window.__createMixedEditGuard({ origin:'https://fixture.test', metadataPrefix:'/grid-metadata',
    rightsIds:['a'], descriptionId:'b', rightsValue:{ creator:'new' }, descriptionBefore:{}, xhrWrites:true });
  guard.install();
  assert.equal(await guard.control(), true);
  guard.arm();
  const send = (method, path, body) => { const xhr = new context.XMLHttpRequest(); xhr.open(method, `https://fixture.test/grid-metadata/metadata/${path}`); xhr.send(body); };
  send('PUT', 'a/usage-rights', JSON.stringify({ data:{ creator:'new' } }));
  send('POST', 'a/metadata/set-from-usage-rights');
  assert.equal(requests.length, 2);
  assert.equal(guard.stats.rightsAcknowledged, 1);
  assert.equal(guard.stats.writes.filter(write => write.status === 200).length, 2);
  assert.throws(() => send('PUT', 'other/usage-rights', JSON.stringify({ data:{ creator:'new' } })));
  assert.equal(requests.length, 2);
  assert.equal(guard.cleanup({ receiptsSettled:true }).restored, true);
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

test('guard emits target-scoped owning-read boundaries', async () => {
  const events = [];
  class XHR { open() {} send() {} }
  const context = { window:{ fetch:async () => ({status:200}) }, XMLHttpRequest:XHR, Request, URL,
    location:{href:'https://fixture.test/search'}, performance };
  runInNewContext(source,context);
  const guard = context.window.__createMixedEditGuard({origin:'https://fixture.test',metadataPrefix:'/grid-metadata',rightsIds:['a'],
    descriptionId:'b',rightsValue:{creator:'new'},descriptionBefore:{},onRead:event => events.push(event)});
  guard.install(); guard.arm();
  await context.window.fetch('https://fixture.test/grid-metadata/metadata/a');
  assert.deepEqual(events.map(({phase,id,route,status}) => ({phase,id,route,status})),[
    {phase:'start',id:'a',route:'metadata',status:undefined}, {phase:'end',id:'a',route:'metadata',status:200},
  ]);
  assert.equal(guard.cleanup({receiptsSettled:true}).restored,true);
});

test('guard admits only exact per-recipient keyword replacements', async () => {
  const requests = [];
  const events = [];
  class XHR { open() {} send() {} }
  const context = { window: { fetch: async (...args) => { requests.push(args); return { status: 200 }; } }, XMLHttpRequest: XHR, Request, URL,
    location: { href: 'https://fixture.test/search' }, performance };
  runInNewContext(source, context);
  const expected = new Map([['peer', { keywords: ['peer-only', 'source'], credit: 'keep' }]]);
  const guard = context.window.__createMixedEditGuard({ origin: 'https://fixture.test', metadataPrefix: '/grid-metadata', rightsIds: [],
    descriptionId: 'source', metadataExpected: expected, onWrite: event => events.push(event) });
  guard.install();
  assert.equal(await guard.control(), true);
  guard.arm();
  const send = (id, data) => context.window.fetch(`https://fixture.test/grid-metadata/metadata/${id}/metadata`,
    { method: 'PUT', body: JSON.stringify({ data }) });
  await send('peer', { keywords: ['peer-only', 'source'], credit: 'keep' });
  assert.deepEqual(events.map(({ phase, id, route, status }) => ({ phase, id, route, status })), [
    { phase: 'start', id: 'peer', route: 'metadata', status: undefined },
    { phase: 'end', id: 'peer', route: 'metadata', status: 200 },
  ]);
  assert.equal(requests[0][1].redirect, 'error');
  await assert.rejects(send('peer', { keywords: ['peer-only', 'source'], credit: 'keep' }));
  assert.equal(requests.length, 1);
  assert.equal(guard.stats.trips, 1);
  assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
});

test('keyword guard blocks wrong recipients and changed or incomplete maps', async () => {
  for (const [id, data] of [
    ['source', { keywords: ['peer-only', 'source'], credit: 'keep' }],
    ['peer', { keywords: ['peer-only', 'source'], credit: 'changed' }],
    ['peer', { keywords: ['source'], credit: 'keep' }],
  ]) {
    const requests = [];
    class XHR { open() {} send() {} }
    const context = { window: { fetch: async (...args) => { requests.push(args); return { status: 200 }; } }, XMLHttpRequest: XHR, Request, URL,
      location: { href: 'https://fixture.test/search' }, performance };
    runInNewContext(source, context);
    const expected = new Map([['peer', { keywords: ['peer-only', 'source'], credit: 'keep' }]]);
    const guard = context.window.__createMixedEditGuard({ origin: 'https://fixture.test', metadataPrefix: '/grid-metadata', rightsIds: [],
      descriptionId: 'source', metadataExpected: expected });
    guard.install(); guard.arm();
    await assert.rejects(context.window.fetch(`https://fixture.test/grid-metadata/metadata/${id}/metadata`,
      { method: 'PUT', body: JSON.stringify({ data }) }));
    assert.equal(requests.length, 0);
    assert.equal(guard.stats.trips, 1);
    assert.equal(guard.cleanup({ receiptsSettled: true }).restored, true);
  }
});

test('Rights tail trace joins scheduler, budget, evidence and write events without exporting identities', () => {
  const context = {window: {}, performance, Date};
  runInNewContext(traceSource, context);
  const trace = context.window.__createRightsTailTrace(['private-target', 'other-target']);
  assert.equal(trace.matches(['private-target', 'other-target']), true);
  assert.equal(trace.matches(['other-target', 'private-target']), false);
  trace.group('submit', ['private-target', 'other-target']);
  const action = {sequence: 1, running: 2, spec: {priority: 'bulk', concurrency: 2}, entries: []};
  const entry = {item: {imageId: 'private-target'}, action, state: 'waiting'};
  action.entries.push(entry);
  const lanes = new Map([['lane', {entries: [entry]}]]);
  trace.scheduler([action], lanes, {interactive: 0, automatic: 0, bulk: 2}, 2, 0, 0, () => 'lane');
  trace.poll([['private-target', {attempts: 1, due: Date.now(), deadline: Date.now() + 1000}]], 1);
  const signal = {};
  trace.bind(signal, ['private-target']);
  trace.budget('before', signal, 2, 1, 2);
  trace.budget('after', signal, 2, 0, 2);
  trace.evidence('private-target', true, false, true, true);
  trace.read({phase:'end',id:'private-target',route:'metadata',at:performance.now(),status:200});
  trace.write({phase: 'end', id: 'private-target', route: 'usage-rights', at: performance.now(), status: 200});
  const result = trace.snapshot();
  assert.equal(result.overflow, false);
  assert.deepEqual(Array.from(result.events, event => event.type), ['submit', 'scheduler', 'poll', 'budget', 'budget', 'evidence', 'read', 'write']);
  assert.equal(result.events[1].running, 2);
  assert.equal(result.events[1].permitBlocked, true);
  assert.equal(result.events[5].grant, false);
  assert.equal(result.events[5].rights, true);
  assert.equal(JSON.stringify(result).includes('private-target'), false);
});

test('Rights trace refuses to bind a later unrelated read to a pending poll', () => {
  const context = {window: {}, performance, Date};
  runInNewContext(traceSource, context);
  const trace = context.window.__createRightsTailTrace(['private-target']);
  trace.poll([['private-target', {attempts: 0, due: Date.now(), deadline: Date.now() + 1000}]], 1);
  trace.bind({}, ['different-target']);
  const signal = {};
  trace.bind(signal, ['private-target']);
  trace.budget('before', signal, 0, 0, 6);
  assert.equal(trace.snapshot().events.filter(event => event.type === 'budget').length, 0);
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