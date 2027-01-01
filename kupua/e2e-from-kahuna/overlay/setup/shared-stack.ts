import * as upstream from '../../../../e2e-tests/setup/shared-stack.ts';

export * from '../../../../e2e-tests/setup/shared-stack.ts';

/** Never reuse a running stack: it may hold someone's work, or not serve this Kupua build. */
export async function ensureStack(...[diagnostics, options, signal]: Parameters<typeof upstream.ensureStack>) {
  if ((await upstream.probeStack(signal)).state === 'healthy') {
    throw new Error('A Grid stack is already running. The Kupua run needs a fresh disposable one; stop it first.');
  }
  return upstream.ensureStack(diagnostics, options, signal);
}
