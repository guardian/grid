import { AsyncLocalStorage } from 'node:async_hooks';
import { styleText } from 'node:util';
import task, { type Task } from 'tasuku';

type Outcome<Result> = { value: Result } | { error: unknown };

export function createStackProgress() {
  const scope = new AsyncLocalStorage<{ task: Task; hasChildren: boolean }>();

  async function track<Result>(
    name: string,
    run: (start: () => void) => Promise<Result>,
    waitingFor?: string,
  ): Promise<Result> {
    const parent = scope.getStore();
    if (parent) parent.hasChildren = true;
    const show = parent?.task ?? task;
    const { result } = await show<Outcome<Result>>(name, async (controls) => {
      const current = { task: controls.task, hasChildren: false };
      let waiting = waitingFor !== undefined;
      if (waiting) controls.setStatus(`waiting for ${waitingFor}`);

      try {
        const value = await scope.run(current, () => run(() => {
          waiting = false;
          controls.setStatus();
          controls.startTime();
        }));
        if (current.hasChildren) controls.setStatus(styleText(['bold', 'green'], 'DONE'));
        return { value };
      } catch (error) {
        // Diagnostics prints the original error after redacting it.
        if (waiting) {
          controls.setStatus('skipped');
          controls.setWarning('Prerequisite failed');
        } else {
          controls.setError(new Error());
        }
        return { error };
      }
    }, { showTime: waitingFor === undefined });

    if ('error' in result) throw result.error;
    return result.value;
  }

  return {
    step: <Result>(name: string, run: () => Promise<Result>) => track(name, run),
    stepAfter<Input, Result>(
      prerequisite: { name: string; ready: Promise<Input> },
      name: string,
      run: (input: Input) => Promise<Result>,
    ): Promise<Result> {
      return track(name, async (start) => {
        const input = await prerequisite.ready;
        start();
        return run(input);
      }, prerequisite.name);
    },
  };
}
