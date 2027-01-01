import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordTests } from './check.mjs';

const result = (status, annotations = []) => ({ expectedStatus: 'passed', results: [{ status }], annotations });

test('recording preserves noted scenarios for explicit review', () => {
  const scenarios = {
    passing: { hash: 'a', note: 'Investigate fixture' },
    skipped: { hash: 'b', note: 'Review behavior' },
    normal: { hash: 'c' },
    different: { hash: 'd', status: 'different', reason: 'Intentional' },
    unsupported: { hash: 'e', status: 'unsupported', reason: 'Unavailable' },
    ordinarySkip: { hash: 'f' },
    failed: { hash: 'g' },
    existing: { hash: 'h', status: 'works', note: 'Needs review' },
  };
  const listed = Object.keys(scenarios).map(key => ({ key, hash: scenarios[key].hash }));
  const tests = [
    { key: 'passing', test: result('passed') },
    { key: 'skipped', test: result('skipped', [{ type: 'skip', description: 'Not supported' }]) },
    { key: 'normal', test: result('passed') },
    { key: 'different', test: result('passed') },
    { key: 'unsupported', test: result('passed') },
    { key: 'ordinarySkip', test: result('skipped', [{ type: 'skip', description: 'Not supported' }]) },
    { key: 'failed', test: result('failed') },
    { key: 'existing', test: result('passed') },
    { key: 'not-listed', test: result('passed') },
  ];

  assert.deepEqual(recordTests(scenarios, listed, tests), ['passing', 'skipped', 'existing']);
  assert.deepEqual(scenarios.passing, { hash: 'a', note: 'Investigate fixture' });
  assert.deepEqual(scenarios.skipped, { hash: 'b', note: 'Review behavior' });
  assert.deepEqual(scenarios.normal, { hash: 'c', status: 'works' });
  assert.deepEqual(scenarios.different, { hash: 'd', status: 'different', reason: 'Intentional' });
  assert.deepEqual(scenarios.unsupported, { hash: 'e', status: 'unsupported', reason: 'Unavailable' });
  assert.deepEqual(scenarios.ordinarySkip, { hash: 'f', status: 'unsupported', reason: 'Not supported' });
  assert.deepEqual(scenarios.failed, { hash: 'g' });
  assert.deepEqual(scenarios.existing, { hash: 'h', status: 'works', note: 'Needs review' });
  assert.equal(Object.hasOwn(scenarios, 'not-listed'), false);
});