/**
 * Turns the raw monocart caches written by the coverage fixture into the combined,
 * per-feature and per-scenario reports. Used by global teardown and, for sharded CI
 * runs, by `merge-coverage.ts` once every shard's caches are combined.
 */
import { readdir, readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import MCR from 'monocart-coverage-reports';
import coverageOptions, { FEATURE_COVERAGE_DIR, SCENARIOS_DIR_NAME, TITLE_FILE, reportOptions } from './mcr.config.ts';

/** Sharded CI runs set this so each shard keeps its raw caches for the merge job instead of reporting. */
export const deferCoverageReports = () => process.env.GRID_DEFER_COVERAGE_REPORTS === 'true';

async function subdirs(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries.filter((d) => d.isDirectory()).map((d) => d.name).sort();
}

async function generateReport(dir: string): Promise<void> {
  const title = await readFile(`${dir}/${TITLE_FILE}`, 'utf8').catch(() => basename(dir));
  await MCR(reportOptions(dir, title)).generate();
}

/** Writes a report for each feature and scenario from the caches the coverage fixture filled. */
async function generateFeatureReports(): Promise<void> {
  for (const feature of await subdirs(FEATURE_COVERAGE_DIR)) {
    const featureDir = `${FEATURE_COVERAGE_DIR}/${feature}`;
    await generateReport(featureDir);
    const scenariosDir = `${featureDir}/${SCENARIOS_DIR_NAME}`;
    for (const scenario of await subdirs(scenariosDir)) await generateReport(`${scenariosDir}/${scenario}`);
  }
}

/**
 * Generates every coverage report from the caches in `coverageOptions.outputDir`.
 * @throws If there is no coverage data to report.
 */
export async function generateCoverageReports(): Promise<void> {
  const results = await MCR(coverageOptions).generate();
  if (!results || !results.files.length) {
    throw new Error('No browser coverage generated: check fixtures and source scope');
  }
  await generateFeatureReports();
}

/** @throws If the coverage fixture wrote no raw coverage for a deferred (sharded) run. */
export function assertCoverageCached(): void {
  if (!MCR(coverageOptions).hasCache()) {
    throw new Error('No browser coverage generated: check fixtures and source scope');
  }
}
