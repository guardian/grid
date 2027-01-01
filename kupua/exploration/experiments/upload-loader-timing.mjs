import { createInterface } from 'node:readline';

// Read local Logback headers and their following messages. Never emit raw log fields.
const [from, until, count] = process.argv.slice(2).map(Number);
if (![from, until, count].every(Number.isSafeInteger) || from <= 0 || until <= from || count < 1) {
  throw Error('Expected start and end epoch milliseconds and positive expected upload count');
}

const starts = new Map();
const completed = new Set();
const durations = [];
let first = Infinity, last = 0, unmatched = 0;
let header;
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (header) {
    const { time, request } = header;
    header = undefined;
    if (line === 'Attempting to process file') {
      if (starts.size || completed.has(request) || time < last) unmatched++;
      starts.set(request, time);
      first = Math.min(first, time);
    } else if (line.startsWith('Successfully processed image ')) {
      const start = starts.get(request);
      if (start === undefined || time < start) unmatched++;
      else durations.push(time - start);
      starts.delete(request);
      completed.add(request);
      last = Math.max(last, time);
    }
    continue;
  }
  if (!line.includes('handleMessageFromIngestBucket') || !line.includes('campaign-synthetic-')) continue;
  const stamp = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d),(\d{3}) - /.exec(line);
  if (!stamp) continue;
  const time = Date.parse(`${stamp[1]}T${stamp[2]}.${stamp[3]}`);
  if (!Number.isFinite(time) || time < from || time > until) continue;
  const request = /requestId[" :=]+([a-f0-9-]{36})/.exec(line)?.[1];
  if (request) header = { time, request };
}
if (durations.length !== count || starts.size || unmatched) {
  throw Error(`Incomplete or mixed window: ${durations.length}/${count} pairs, ${starts.size} pending, ${unmatched} unmatched`);
}
durations.sort((a, b) => a - b);
const percentile = p => durations[Math.ceil(p * count) - 1];
const processingMs = durations.reduce((sum, value) => sum + value, 0);
console.log(JSON.stringify({ count, firstStartMs: first - from, lastSuccessMs: last - from,
  spanMs: last - first, processingMs, betweenJobsMs: last - first - processingMs,
  p50Ms: percentile(.5), p95Ms: percentile(.95) }));
