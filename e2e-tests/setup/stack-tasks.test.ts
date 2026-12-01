import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runAllOnFailureTasks, failFastTasks, parallel, sequence } from './stack-tasks.ts';

const diagnostics = {
  live: false,
  step<T>(_name: string, run: () => Promise<T>) { return run(); },
};

test('a failure cancels running steps, starts nothing new and keeps the first error', async () => {
  const startup = new AbortController();
  const { step, run } = failFastTasks(diagnostics, startup);
  const events: string[] = [];
  const failure = new Error('failed to build image');
  const slowStarted = Promise.withResolvers<void>();

  const result = run([
    parallel('components', [
      sequence('slow', [
        step('start:slow', async () => {
          slowStarted.resolve();
          await new Promise((resolve) => startup.signal.addEventListener('abort', resolve));
          events.push('slow cancelled');
        }),
        step('check:slow', async () => { events.push('unexpected check'); }),
      ]),
      step('build:image', async () => {
        await slowStarted.promise;
        throw failure;
      }),
    ]),
  ], {});

  await assert.rejects(result, (error) => error === failure);
  await setImmediate();
  assert.deepEqual(events, ['slow cancelled']);
});

test('interruption preserves the reason when an in-flight step throws AbortError', async () => {
  const startup = new AbortController();
  const { step, run } = failFastTasks(diagnostics, startup);
  const exited = new Error('Grid services container exited with status 1');
  const poll = Promise.withResolvers<void>();
  const result = run([step('check:grid', () => poll.promise)], {});

  await setImmediate();
  startup.abort(exited);
  poll.reject(new DOMException('The operation was aborted', 'AbortError'));

  await assert.rejects(result, (error) => error === exited);
});

test('best-effort tasks run in order after failures and count each failed step', async () => {
  const { step, run } = runAllOnFailureTasks(diagnostics);
  const stops: string[] = [];
  const finishSlow = Promise.withResolvers<void>();

  const failures = run([
    sequence('Cleanup', [
      parallel('Stop containers', [
        step('stop:broken', async () => { stops.push('broken'); throw new Error('container failed to stop'); }),
        step('stop:slow', async () => { stops.push('slow'); await finishSlow.promise; }),
      ]),
      step('remove:network', async () => { stops.push('network'); throw new Error('network is still attached'); }),
    ]),
  ], {});

  await setImmediate();
  assert.deepEqual(stops, ['broken', 'slow']);

  finishSlow.resolve();

  assert.equal(await failures, 2);
  assert.deepEqual(stops, ['broken', 'slow', 'network']);
});
