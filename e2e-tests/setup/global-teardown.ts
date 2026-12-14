/**
 * Playwright global teardown. Stops the stack started in `global-setup.ts`.
 */
import { getEnvironment, setEnvironment, waitForSetup } from './state.ts';
import { assertCoverageCached, deferCoverageReports, generateCoverageReports } from './coverage-report.ts';

async function globalTeardown(): Promise<void> {
  await waitForSetup();

  const environment = getEnvironment();

  if (!environment) return;

  setEnvironment(undefined);
  const { diagnostics } = environment;
  let failedStage: 'coverage' | 'cleanup' | undefined;

  try {
    if (process.env.GRID_ENABLE_COVERAGE === 'true') {
      if (deferCoverageReports()) assertCoverageCached();
      else await generateCoverageReports();
    }
  } catch (error) {
    diagnostics.error('coverage', error);
    failedStage = 'coverage';
  }

  try {
    await environment.stop();
  } catch (error) {
    diagnostics.error('cleanup:stack', error);
    failedStage ??= 'cleanup';
  } finally {
    diagnostics.flush();
  }

  if (failedStage) {
    throw new Error(`Grid e2e ${failedStage} failed. See ${diagnostics.directory}/stack.log`);
  }
}

export default globalTeardown;
