import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createStackResources } from './stack-lifecycle.ts';
import { createCleanupTaskRunner, createStartupTaskRunner, parallel, sequence } from './stack-tasks.ts';

const diagnostics = {
  live: false,
  recordStep<T>(_name: string, run: () => Promise<T>) { return run(); },
};

for (const scenario of ['a failed step', 'an interruption']) {
  test(`${scenario} waits for outstanding starts before cleanup and keeps the original error`, async () => {
    const resources = createStackResources();
    const controller = new AbortController();
    const { step, run } = createStartupTaskRunner(diagnostics, controller);
    const slowStart = Promise.withResolvers<void>();
    const releaseStart = Promise.withResolvers<void>();
    const polling = Promise.withResolvers<never>();
    const stops: string[] = [];
    let gridStarted = false;
    const failure = new Error(scenario === 'a failed step' ? 'image build failed' : 'Grid interrupted by SIGINT');

    const startup = run([
      parallel('Stack components', [
        sequence('Grid', [
          step('start:slow', () => resources.startContainer('slow', async () => {
            slowStart.resolve();
            await releaseStart.promise;
            return { async stop() { stops.push('slow'); } };
          }, async () => { stops.push('unexpected fallback'); })),
          step('start:grid', async () => { gridStarted = true; }),
        ]),
        step('start:partial', () => resources.startContainer('partial', async () => {
          await slowStart.promise;
          if (scenario === 'a failed step') throw failure;
          return polling.promise;
        }, async () => { stops.push('partial'); })),
      ]),
    ], {}).finally(async () => {
      const { containers } = resources.getOwnedResources();
      await Promise.all(containers.map(({ stop }) => stop()));
    });

    const rejected = assert.rejects(startup, (error) => error === failure);
    await slowStart.promise;
    if (scenario === 'an interruption') {
      await setImmediate();
      controller.abort(failure);
      polling.reject(new DOMException('The operation was aborted', 'AbortError'));
    }
    await setImmediate();
    assert.equal(controller.signal.reason, failure);
    assert.deepEqual(stops, []);

    releaseStart.resolve();
    await rejected;
    assert.equal(gridStarted, false, 'startup should skip the pending Grid start');
    assert.deepEqual(stops.sort(), ['partial', 'slow']);
  });
}

test('the startup runner reports a failure from a raw Listr2 task', async () => {
  const failure = new Error('startup task failed');
  const { run } = createStartupTaskRunner(diagnostics, new AbortController());

  await assert.rejects(run([
    { title: 'Start service', task() { throw failure; } },
  ], {}), (error) => error === failure);
});

test('the startup runner succeeds when a raw Listr2 task passes on retry', async () => {
  const { run } = createStartupTaskRunner(diagnostics, new AbortController());
  let attempts = 0;

  await run([{
    title: 'Start service',
    retry: 1,
    task() {
      attempts++;
      if (attempts === 1) throw new Error('try again');
    },
  }], {});

  assert.equal(attempts, 2);
});

test('cleanup waits for all container stops before removing the network and counts each failure once', async () => {
  const resources = createStackResources();
  const stops: string[] = [];
  const finishSlow = Promise.withResolvers<void>();
  const removeFailedStart = async () => { assert.fail('the container started successfully'); };

  await resources.startNetwork(async () => ({
    async stop() { stops.push('network'); throw new Error('network is still attached'); },
  }));
  await resources.startContainer('broken', async () => ({
    async stop() { stops.push('broken'); throw new Error('container failed to stop'); },
  }), removeFailedStart);
  await resources.startContainer('slow', async () => ({
    async stop() { stops.push('slow'); await finishSlow.promise; },
  }), removeFailedStart);

  const { containers, network } = resources.getOwnedResources();
  assert.ok(network);
  const { step, run } = createCleanupTaskRunner(diagnostics);
  const stopped = run([
    sequence('Cleanup', [
      parallel('Stop containers', containers.map(({ name, stop }) => step(name, stop))),
      step('remove:network', () => network.stop()),
      step('remove:config', async () => { stops.push('config'); }),
    ]),
  ], {});

  await setImmediate();
  const beforeSlowFinished = [...stops];
  finishSlow.resolve();

  assert.equal(await stopped, 2);
  assert.deepEqual(beforeSlowFinished.sort(), ['broken', 'slow']);
  assert.deepEqual(stops.slice(beforeSlowFinished.length), ['network', 'config']);
});
