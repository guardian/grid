import { Listr, PRESET_TIMER, type ListrTask } from 'listr2';
import type { StackDiagnostics } from './stack-diagnostics.ts';

type Diagnostics = Pick<StackDiagnostics, 'step' | 'live'>;
type RunStep = (title: string, run: () => Promise<unknown>) => Promise<void>;

/**
 * Runs tasks one after another. Nested lists inherit their parent's options,
 * so `concurrent` is always set explicitly.
 */
export function sequence<Context>(title: string, tasks: ListrTask<Context>[]): ListrTask<Context> {
  return { title, task: (_, task) => task.newListr(tasks, { concurrent: false }) };
}

/** Runs tasks at the same time. */
export function parallel<Context>(title: string, tasks: ListrTask<Context>[]): ListrTask<Context> {
  return { title, task: (_, task) => task.newListr(tasks, { concurrent: true }) };
}

function stepFactory<Context>(runStep: RunStep) {
  /** A unit of work, recorded in the diagnostics log. */
  return (title: string, run: (ctx: Context) => Promise<unknown>): ListrTask<Context> => (
    { title, task: (ctx) => runStep(title, () => run(ctx)) }
  );
}

function createList<Context extends object>(
  diagnostics: Diagnostics,
  tasks: ListrTask<Context>[],
  ctx: Context,
  exitOnError: boolean,
) {
  return new Listr<Context, 'default' | 'silent', 'silent'>(tasks, {
    ctx,
    exitOnError,
    collectErrors: exitOnError ? false : 'minimal',
    renderer: diagnostics.live ? 'default' : 'silent',
    fallbackRenderer: 'silent',
    // Diagnostics prints the redacted error, so the live view only marks the failed task.
    rendererOptions: { collapseSubtasks: false, showErrorMessage: false, timer: PRESET_TIMER },
    // Callers own Ctrl-C so they can clean up. listr2's handler would exit the process.
    registerSignalListeners: false,
  });
}

/**
 * The first failure aborts `controller`, so steps still running can stop early,
 * and the run rejects with that first error.
 */
export function failFastTasks<Context extends object>(diagnostics: Diagnostics, controller: AbortController) {
  const { signal } = controller;
  const step = stepFactory<Context>(async (title, run) => {
    try {
      signal.throwIfAborted();
      await diagnostics.step(title, run);
    } catch (error) {
      controller.abort(error);
      throw signal.reason;
    }
  });

  function run(tasks: ListrTask<Context>[], ctx: Context): Promise<Context> {
    return createList(diagnostics, tasks, ctx, true).run();
  }

  return { step, run };
}

/** Every task runs even if an earlier one failed. `run` resolves with the number of failed steps. */
export function runAllOnFailureTasks<Context extends object>(diagnostics: Diagnostics) {
  const step = stepFactory<Context>(async (title, run) => {
    await diagnostics.step(title, run);
  });

  async function run(tasks: ListrTask<Context>[], ctx: Context): Promise<number> {
    const list = createList(diagnostics, tasks, ctx, false);
    await list.run();
    return list.errors.length;
  }

  return { step, run };
}
