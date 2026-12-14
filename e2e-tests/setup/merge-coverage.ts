/**
 * Combines the raw coverage caches from sharded runs and generates the reports once.
 *
 * Usage: `npm run coverage:merge -- <shard coverage-reports dir>...`
 *
 * Each directory is a shard's `target/coverage-reports/` written with GRID_DEFER_COVERAGE_REPORTS=true.
 * MCR names coverage cache files uniquely and source cache files by content hash, so the
 * shards' caches (combined, per-feature and per-scenario) overlay without collisions.
 */
import { cp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { generateCoverageReports } from './coverage-report.ts';
import coverageOptions from './mcr.config.ts';

const shardDirs = process.argv.slice(2).map((dir) => resolve(dir));
if (!shardDirs.length) {
  console.error('Usage: npm run coverage:merge -- <shard coverage-reports dir>...');
  process.exit(1);
}

const outputDir = resolve(coverageOptions.outputDir);
if (shardDirs.includes(outputDir)) {
  console.error(`Shard directories must not include the output directory ${outputDir}`);
  process.exit(1);
}

await rm(outputDir, { recursive: true, force: true });
for (const dir of shardDirs) await cp(dir, outputDir, { recursive: true, force: true });
await generateCoverageReports();
