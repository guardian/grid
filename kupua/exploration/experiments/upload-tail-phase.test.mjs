import assert from 'node:assert/strict';
import { test } from 'node:test';

const normal = [0, 2000, 4000, 6000];
const moved = [0, 1000, 4000, 6000];
const extra = [0, 1000, 2000, 4000, 6000];

function observe(schedule, loaderReady, imageReady) {
  let statusReads = 0;
  let imageReads = 0;
  for (const time of schedule) {
    if (time < loaderReady) { statusReads++; continue; }
    if (!imageReads) statusReads++;
    imageReads++;
    if (time >= imageReady) return { time, statusReads, imageReads };
  }
  throw Error('Fixture horizon too short');
}

test('moving a tail check saves reads or time in some phases, but delays others', () => {
  const outcomes = { earlier: 0, later: 0, equal: 0 };
  let moreReads = 0;
  for (let ready = 100; ready <= 4000; ready += 100) {
    const baseline = observe(normal, ready, ready);
    const candidate = observe(moved, ready, ready);
    outcomes[candidate.time < baseline.time ? 'earlier' : candidate.time > baseline.time ? 'later' : 'equal']++;
    if (candidate.statusReads > baseline.statusReads) moreReads++;
  }
  assert.deepEqual(outcomes, { earlier: 10, later: 10, equal: 20 });
  assert.equal(moreReads, 10);
  assert.equal(observe(normal, 1500, 1500).time, 2000);
  assert.equal(observe(moved, 1500, 1500).time, 4000);
});

test('keeping the original check protects timing but spends a request on a miss', () => {
  const baseline = observe(normal, 1500, 1500);
  const candidate = observe(extra, 1500, 1500);
  assert.equal(candidate.time, baseline.time);
  assert.equal(candidate.statusReads, baseline.statusReads + 1);
  const indexLag = observe(extra, 900, 1500);
  assert.equal(indexLag.time, baseline.time);
  assert.equal(indexLag.imageReads, baseline.imageReads + 1);
});