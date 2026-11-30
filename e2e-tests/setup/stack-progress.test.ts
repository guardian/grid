import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStackProgress } from './stack-progress.ts';

test('a prerequisite failure keeps its original error and skips its dependent step', async (t) => {
  t.mock.method(process.stdout, 'write', () => true);
  const progress = createStackProgress();
  const failure = new Error('LocalStack failed');
  const startGrid = t.mock.fn(async () => {});
  const prerequisiteName = 'Start LocalStack';

  const ready = progress.step(prerequisiteName, async () => {
    throw failure;
  });
  const startup = progress.stepAfter({ name: prerequisiteName, ready }, 'Grid services', startGrid);

  await assert.rejects(startup, (error) => error === failure);
  assert.equal(startGrid.mock.callCount(), 0);
});
