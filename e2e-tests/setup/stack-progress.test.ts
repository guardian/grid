import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { createStackProgress } from './stack-progress.ts';

test('the tree shows a waiting stage and skips it if its prerequisite fails', async (t) => {
  const output = t.mock.method(process.stdout, 'write', () => true);
  const progress = createStackProgress((seconds) => `${seconds.toFixed(1)}s`);
  const ready = Promise.withResolvers<void>();
  const failure = new Error('LocalStack failed');
  const startGrid = t.mock.fn(async () => {});
  const terminal = () => stripVTControlCharacters(output.mock.calls.map((call) => call.arguments[0]).join(''));

  const startup = progress.step('Startup', () => {
    const prerequisite = progress.step('Prerequisites', async () => {
      await Promise.resolve();
      await progress.step('Start LocalStack', () => ready.promise);
    });
    return progress.after('Grid services', 'Prerequisites', prerequisite, startGrid);
  });

  const rejected = assert.rejects(startup, (error) => error === failure);
  await Promise.resolve();
  assert.match(terminal(), /○ Grid services · waiting for Prerequisites/);

  ready.reject(failure);
  await rejected;

  assert.equal(startGrid.mock.callCount(), 0);
  assert.match(terminal(), /    ✗ Start LocalStack/);
  assert.match(terminal(), /  ○ Grid services · skipped/);
});
