import { Listr, ListrErrorTypes, PRESET_TIMER, type ListrTask } from 'listr2';
import type { StackDiagnostics } from './stack-diagnostics.ts';
import { StackRenderer } from './stack-renderer.ts';

type Diagnostics = Pick<StackDiagnostics, 'live' | 'recordStep'>;

/**
 * Defines a group that runs tasks one after another. Nested lists inherit their parent's options,
 * so `concurrent` is always set explicitly.
 */
export function sequence<Context>(title: string, tasks: ListrTask<Context>[]): ListrTask<Context> {
  return { title, task: (_, task) => task.newListr(tasks, { concurrent: false }) };
}

/** Defines a group that runs tasks at the same time. */
export function parallel<Context>(title: string, tasks: ListrTask<Context>[]): ListrTask<Context> {
  return { title, task: (_, task) => task.newListr(tasks, { concurrent: true }) };
}

function createList<Context extends object>(
  diagnostics: Diagnostics,
  tasks: ListrTask<Context>[],
  ctx: Context,
  shutdownSignal?: AbortSignal,
) {
  return new Listr<Context, typeof StackRenderer | 'silent', 'silent'>(tasks, {
    ctx,
    // Finish any work already in progress before closing the tree or starting cleanup.
    exitOnError: false,
    collectErrors: 'minimal',
    renderer: diagnostics.live ? StackRenderer : 'silent',
    fallbackRenderer: 'silent',
    // Diagnostics prints the redacted error, so the live view only marks the failed task.
    rendererOptions: { collapseSubtasks: false, showErrorMessage: false, timer: PRESET_TIMER, shutdownSignal },
    // Callers own Ctrl-C so they can clean up. listr2's handler would exit the process.
    registerSignalListeners: false,
  });
}

function createStepFactory<Context>(diagnostics: Diagnostics, startup?: AbortController) {
  return (title: string, run: (ctx: Context) => Promise<unknown>): ListrTask<Context> => {
    return {
      title,
      async task(ctx, task) {
        if (startup?.signal.aborted) {
          task.skip();
          return;
        }

        try {
          await diagnostics.recordStep(title, async () => {
            try {
              return await run(ctx);
            } catch (error) {
              startup?.signal.throwIfAborted();
              throw error;
            }
          }, { plainOnly: true });
        } catch (error) {
          startup?.abort(error);
          // Listr2 reads error.message when recording a failed task.
          throw error ?? new Error(`${title} failed`);
        }
      },
    };
  };
}

/**
 * On a failed step or interruption, skip pending steps and wait for started steps to settle.
 * `run` then rejects with the original reason.
 */
export function createStartupTaskRunner<Context extends object>(diagnostics: Diagnostics, controller: AbortController) {
  const { signal } = controller;
  const step = createStepFactory<Context>(diagnostics, controller);

  async function run(tasks: ListrTask<Context>[], ctx: Context, shutdownSignal?: AbortSignal): Promise<Context> {
    signal.throwIfAborted();
    const list = createList(diagnostics, tasks, ctx, shutdownSignal);
    const result = await list.run();
    signal.throwIfAborted();
    // Listr2 also records failed attempts that were retried successfully.
    const failure = list.errors.find(({ type }) => type !== ListrErrorTypes.WILL_RETRY);
    if (failure) throw failure.error;
    return result;
  }

  return { step, run };
}

/** Attempts every enabled cleanup step. `run` returns the number that failed. */
export function createCleanupTaskRunner<Context extends object>(diagnostics: Diagnostics) {
  const step = createStepFactory<Context>(diagnostics);

  async function run(tasks: ListrTask<Context>[], ctx: Context, shutdownSignal?: AbortSignal): Promise<number> {
    const list = createList(diagnostics, tasks, ctx, shutdownSignal);
    await list.run();
    return list.errors.length;
  }

  return { step, run };
}
