import { AsyncLocalStorage } from 'node:async_hooks';
import { styleText } from 'node:util';
import task, { type Task } from 'tasuku';

type Outcome<Result> = { value: Result } | { error: unknown };

export function createStackProgress() {
  const scope = new AsyncLocalStorage<{ task: Task; hasChildren: boolean }>();

  async function step<Result>(name: string, run: () => Promise<Result>): Promise<Result> {
    const parent = scope.getStore();

    if (parent) parent.hasChildren = true;

    const show = parent?.task ?? task;
    const { result } = await show<Outcome<Result>>(name, async (controls) => {
      const current = { task: controls.task, hasChildren: false };

      try {
        const value = await scope.run(current, run);
        if (current.hasChildren) controls.setStatus(styleText(['bold', 'green'], 'DONE'));
        return { value };
      } catch (error) {
        // Diagnostics prints the original error after redacting it.
        controls.setError(new Error());
        return { error };
      }
    }, { showTime: true });

    if ('error' in result) throw result.error;

    return result.value;
  }

  return { step };
}
