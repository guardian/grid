import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:9200';
const prefix = `kupua-refresh-cost-${process.pid}-${Date.now()}`;
const batchSize = 40;
const rounds = 24;
const period = 250;

async function request(path, method = 'GET', body) {
  const response = await fetch(origin + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(5000),
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'Content-Type': typeof body === 'string' ? 'application/x-ndjson' : 'application/json' } }),
  });
  if (!response.ok) throw new Error(`${method} failed: ${response.status}`);
  return response.json();
}

const confirmed = (response) => {
  if (response.acknowledged !== true) throw new Error('Index change was not acknowledged');
};

async function write(index, from, count, version, refresh = false) {
  const body = Array.from({ length: count }, (_, offset) => {
    const id = from + offset;
    return `${JSON.stringify({ index: { _id: String(id) } })}\n${JSON.stringify({ id, version,
      title: `Archive photograph city ${id % 53} photographer ${id % 79}`, city: id % 12 })}\n`;
  }).join('');
  const started = performance.now();
  const result = await request(`/${index}/_bulk?refresh=${refresh}`, 'POST', body);
  if (result.errors !== false || result.items.length !== count) throw new Error('Bulk item failure');
  return performance.now() - started;
}

async function stats(index) {
  const { _all: { primaries } } = await request(`/${index}/_stats/refresh,merge,indexing,segments`);
  return { refreshCount: primaries.refresh.total, refreshMs: primaries.refresh.total_time_in_millis,
    mergeMs: primaries.merges.total_time_in_millis, mergeBytes: primaries.merges.total_size_in_bytes,
    indexMs: primaries.indexing.index_time_in_millis, segments: primaries.segments.count };
}

const percentile = (samples, fraction) => +samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * fraction) - 1].toFixed(1);

async function arm(refresh, ordinal) {
  const index = `${prefix}-${ordinal}`;
  let owned = false;
  try {
    const created = await request(`/${index}`, 'PUT', {
      settings: { number_of_shards: 1, number_of_replicas: 0, refresh_interval: refresh },
      mappings: { properties: { id: { type: 'integer' }, version: { type: 'integer' }, title: { type: 'text' }, city: { type: 'integer' } } },
    });
    owned = true;
    confirmed(created);
    for (let start = 0; start < 8000; start += 1000) await write(index, start, 1000, 0, start === 7000);
    const search = () => request(`/${index}/_search?request_cache=false`, 'POST', {
      size: 20, track_total_hits: true,
      query: { bool: { must: { match: { title: 'archive photograph' } }, filter: { term: { city: 1 } } } },
      sort: [{ id: 'asc' }], _source: ['id'],
    });
    await search();
    const before = await stats(index);
    const originTime = performance.now();
    const writes = [], searches = [];
    const paced = async (count, interval, action) => {
      for (let step = 0; step < count; step++) {
        const wait = originTime + step * interval - performance.now();
        if (wait > 0) await delay(wait);
        await action(step);
      }
    };
    const outcomes = await Promise.allSettled([
      paced(rounds, period, async step => writes.push(await write(index, step * batchSize, batchSize, 1))),
      paced(rounds * 2, period / 2, async () => {
        const started = performance.now();
        const result = await search();
        searches.push(performance.now() - started);
        if (result.timed_out || result._shards.failed || result.hits.total.value !== 667) throw new Error('Search correctness failed');
      }),
    ]);
    for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
    const after = await stats(index);
    const deadline = performance.now() + 3000;
    while (true) {
      const verified = await request(`/${index}/_count`, 'POST', { query: { term: { version: 1 } } });
      if (!verified._shards.failed && verified.count === batchSize * rounds) break;
      if (verified._shards.failed || performance.now() >= deadline) throw new Error('Final search did not see exact write count');
      await delay(100);
    }
    console.log(JSON.stringify({ ordinal, refresh, writes: writes.length * batchSize, searches: searches.length,
      searchP50Ms: percentile(searches, 0.5), searchP95Ms: percentile(searches, 0.95),
      bulkP95Ms: percentile(writes, 0.95), work: Object.fromEntries(Object.entries(after).map(([key, value]) =>
        [key, key === 'segments' ? value : value - before[key]])) }));
  } finally {
    if (owned) confirmed(await request(`/${index}`, 'DELETE'));
  }
}

if (process.argv[2] !== '--disposable-loopback-confirmed') throw new Error('Verified disposable loopback cluster required');
const info = await request('/');
if (!info.version?.number) throw new Error('Elasticsearch identity unavailable');
for (const [ordinal, refresh] of ['1s', '200ms', '200ms', '1s'].entries()) await arm(refresh, ordinal + 1);