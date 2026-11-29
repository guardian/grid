import type { EditItemContext, EditPriority, EditScheduler } from "./edit-scheduler";
import { BATCH_POLICY } from "@/constants/tuning";

export { BATCH_POLICY };

type BatchResult = { stop: boolean; throttled: boolean; uncertain?: boolean; stopped?: boolean };

export interface BatchPacing { nextStart: number }

export function createBatchExecution<T>(
  items: readonly T[],
  execute: (item: T, context?: EditItemContext) => Promise<BatchResult>,
  hooks: { started: (item: T) => void; stopped: (unsent: readonly T[], reason?: "reload-required") => void },
  pacing: BatchPacing,
  concurrency: number = BATCH_POLICY.speed.concurrency,
  dispatchDeadlineMs: number | null = BATCH_POLICY.dispatchDeadlineMs,
  pool?: { scheduler: EditScheduler; priority: EditPriority; family?: string; chain?: object; dependent?: boolean; imageId: (item: T) => string },
) {
  if (pool) return pooledExecution(items, execute, hooks, concurrency, dispatchDeadlineMs, pool);
  const work = [...items];
  let next = 0;
  let active = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let resolve!: () => void;
  const done = new Promise<void>(complete => { resolve = complete; });
  const finish = () => {
    if (next === work.length && active === 0) {
      clearTimeout(timer);
      clearTimeout(deadline);
      resolve();
    }
  };
  const stopRemaining = () => {
    clearTimeout(timer);
    clearTimeout(deadline);
    const unsent = work.slice(next);
    next = work.length;
    if (unsent.length) hooks.stopped(unsent);
    finish();
  };
  const pump = () => {
    clearTimeout(timer);
    if (next === work.length || active >= concurrency) { finish(); return; }
    const delay = pacing.nextStart - Date.now();
    if (delay > 0) { timer = setTimeout(pump, delay); return; }
    const item = work[next++];
    active++;
    pacing.nextStart = Date.now() + BATCH_POLICY.speed.startIntervalMs;
    hooks.started(item);
    void execute(item).then(result => {
      active--;
      if (result.throttled) pacing.nextStart = Math.max(pacing.nextStart, Date.now() + BATCH_POLICY.throttleDelayMs);
      if (result.stop) stopRemaining();
      pump();
    });
    pump();
  };
  return {
    done,
    stopRemaining,
    stopMatching(matches: (item: T) => boolean) {
      const unsent = work.slice(next).filter(matches);
      if (!unsent.length) return;
      const stopped = new Set(unsent);
      work.splice(next, work.length - next, ...work.slice(next).filter(item => !stopped.has(item)));
      hooks.stopped(unsent);
      finish();
    },
    start() { if (dispatchDeadlineMs !== null) deadline = setTimeout(stopRemaining, dispatchDeadlineMs); pump(); },
  };
}

function pooledExecution<T>(
  items: readonly T[],
  execute: (item: T, context?: EditItemContext) => Promise<BatchResult>,
  hooks: { started: (item: T) => void; stopped: (unsent: readonly T[], reason?: "reload-required") => void },
  concurrency: number,
  dispatchDeadlineMs: number | null,
  pool: { scheduler: EditScheduler; priority: EditPriority; family?: string; chain?: object; dependent?: boolean; imageId: (item: T) => string },
) {
  let handle: ReturnType<EditScheduler["submit"]> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let resolve!: () => void;
  const done = new Promise<void>(complete => { resolve = complete; });
  const stop = (ids?: readonly string[]) => { handle?.stop(ids); };
  return {
    done,
    stopRemaining: () => stop(),
    stopMatching(matches: (item: T) => boolean) { stop(items.filter(matches).map(pool.imageId)); },
    start() {
      handle = pool.scheduler.submit({
        priority: pool.priority,
        family: pool.family,
        chain: pool.chain,
        dependent: pool.dependent,
        // Only serial dispatch (photoshoot) keeps a per-action cap; otherwise the shared pool decides.
        concurrency: concurrency === 1 ? 1 : undefined,
        onSettled(imageId, result) {
          if (result === "stopped" || result === "halted" || result === "lane-uncertain")
            hooks.stopped(items.filter(item => pool.imageId(item) === imageId), result === "halted" ? "reload-required" : undefined);
        },
        items: items.map(item => ({ imageId: pool.imageId(item), async run(context) {
          if (context.stopRequested()) return "stopped";
          // The dispatch deadline counts from the first send, not from queueing.
          if (dispatchDeadlineMs !== null && !deadline) deadline = setTimeout(() => stop(), dispatchDeadlineMs);
          hooks.started(item);
          const result = await execute(item, context);
          if (result.stopped) return "stopped";
          if (result.throttled) context.backoff(BATCH_POLICY.throttleDelayMs);
          if (result.stop) queueMicrotask(() => stop());
          return result.uncertain ? "uncertain" : "done";
        } })),
      });
      void handle.done.then(() => { clearTimeout(deadline); resolve(); });
    },
  };
}