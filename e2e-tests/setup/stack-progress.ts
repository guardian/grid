import { AsyncLocalStorage } from 'node:async_hooks';
import { styleText } from 'node:util';
import { createLogUpdate } from 'log-update';

type Task = {
  name: string;
  children: Task[];
  waitingFor?: string;
  started?: number;
  finished?: number;
  failed?: boolean;
};

export function createStackProgress(formatDuration: (seconds: number) => string) {
  const scope = new AsyncLocalStorage<Task>();
  const update = createLogUpdate(process.stdout, { showCursor: true });
  const roots: Task[] = [];
  const messagesAfterTree: string[] = [];
  let active = 0;
  let timer: NodeJS.Timeout | undefined;

  function frame(): string {
    const now = performance.now();
    const lines: string[] = [];

    function row(task: Task, depth: number): void {
      const indent = '  '.repeat(depth);
      if (task.started === undefined) {
        const state = task.failed ? 'skipped' : `waiting for ${task.waitingFor}`;
        lines.push(`${indent}${styleText('gray', '○')} ${task.name} · ${styleText('dim', state)}`);
        return;
      }

      const icon = task.failed
        ? styleText('red', '✗')
        : task.finished === undefined ? styleText('yellow', '▸') : styleText('green', '✓');
      const duration = formatDuration(((task.finished ?? now) - task.started) / 1000);
      lines.push(`${indent}${icon} ${task.name} ${styleText('dim', `[${duration}]`)}`);
      for (const child of task.children) row(child, depth + 1);
    }

    for (const root of roots) row(root, 0);
    return lines.join('\n');
  }

  function refresh(): void {
    if (active) update(frame());
  }

  async function track<Result>(
    name: string,
    run: (start: () => void) => Promise<Result>,
    waitingFor?: string,
  ): Promise<Result> {
    const task: Task = { name, children: [], waitingFor };
    (scope.getStore()?.children ?? roots).push(task);
    if (active++ === 0) timer = setInterval(refresh, 250).unref();

    function start(): void {
      task.started = performance.now();
      refresh();
    }

    if (waitingFor === undefined) start();
    else refresh();

    try {
      return await scope.run(task, () => run(start));
    } catch (error) {
      task.failed = true;
      throw error;
    } finally {
      task.finished = performance.now();
      if (--active === 0) {
        clearInterval(timer);
        timer = undefined;
        update.persist([frame(), ...messagesAfterTree].join('\n'));
        roots.length = 0;
        messagesAfterTree.length = 0;
      } else {
        refresh();
      }
    }
  }

  return {
    step: <Result>(name: string, run: () => Promise<Result>) => track(name, run),
    after<Input, Result>(
      name: string,
      waitingFor: string,
      prerequisite: Promise<Input>,
      run: (input: Input) => Promise<Result>,
    ): Promise<Result> {
      return track(name, async (start) => {
        const input = await prerequisite;
        start();
        return run(input);
      }, waitingFor);
    },
    print(message: string, afterTree = false): void {
      if (!active) {
        console.log(message);
        return;
      }
      if (afterTree) {
        messagesAfterTree.push(message);
        return;
      }
      update.persist(message);
      refresh();
    },
  };
}
