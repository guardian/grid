import { setTimeout as delay } from 'node:timers/promises';

/**
 * Call `check` every `intervalMs` until `done` accepts what it returns, and return that.
 * Throws `failure(last)` with the last value once `timeoutMs` has passed.
 */
export async function pollUntil<T>(
  check: () => Promise<T>,
  done: (value: T) => boolean,
  { timeoutMs, intervalMs, failure, signal }: {
    timeoutMs: number;
    intervalMs: number;
    failure: (last: T) => string;
    signal?: AbortSignal;
  },
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    signal?.throwIfAborted();
    const value = await check();
    signal?.throwIfAborted();
    if (done(value)) return value;
    if (Date.now() > deadline) throw new Error(failure(value));
    await delay(intervalMs, undefined, { signal });
  }
}
