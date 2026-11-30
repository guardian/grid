import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStackProgress } from './stack-progress.ts';

test('the progress adapter preserves the original error', async (t) => {
  t.mock.method(process.stdout, 'write', () => true);
  const progress = createStackProgress();
  const failure = new Error('LocalStack failed');
  await assert.rejects(
    progress.step('Start LocalStack', async () => { throw failure; }),
    (error) => error === failure,
  );
});
