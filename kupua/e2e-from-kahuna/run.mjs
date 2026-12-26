/**
 * Runs Kahuna's scenarios against Kupua on a fresh disposable Grid stack.
 *
 *   npm run test:e2e:kahuna                     every scenario marked `works` (the gate)
 *   npm run test:e2e:kahuna -- --grep "<title>" any scenario, whatever its status
 *   npm run test:e2e:kahuna -- --all            every scenario not marked `unsupported`
 *   Options: --quick (short timeouts), --trace, --video, --list (no stack), --report (no stack)
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listScenarios, readStatus } from './check.mjs';

const usage = 'Usage: npm run test:e2e:kahuna -- [--grep <title> | --all] [--quick] [--trace] [--video] [--list] | --report';
const args = process.argv.slice(2);
const grepIndex = args.indexOf('--grep');
const grep = grepIndex < 0 ? undefined : args.splice(grepIndex, 2)[1];
const flags = ['--all', '--quick', '--trace', '--video', '--list', '--report'];
if (args.some(arg => !flags.includes(arg)) || (grepIndex >= 0 && (!grep || args.includes('--all')))) throw new Error(usage);
const [all, quick, trace, video, list, report] = flags.map(flag => args.includes(flag));
if (report && (grepIndex >= 0 || args.length !== 1)) throw new Error(usage);

const output = join(homedir(), 'code', 'grid-kupua-e2e');
mkdirSync(output, { recursive: true, mode: 0o700 });
const info = lstatSync(output);
if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) {
  throw new Error(`Expected a private, user-owned directory at ${output} (mode 0700)`);
}
const harness = fileURLToPath(new URL('../../e2e-tests/', import.meta.url));
const config = fileURLToPath(new URL('./playwright.config.ts', import.meta.url));
const playwright = join(harness, 'node_modules/.bin/playwright');
const reportIndex = run => join(output, run, 'playwright-report', 'index.html');

function pointer(name) {
  const path = join(output, name);
  try {
    if (!lstatSync(path).isSymbolicLink()) throw new Error(`${path} must be a symlink`);
    const target = readlinkSync(path);
    if (!/^run-[a-zA-Z0-9]+$/.test(target)) throw new Error(`${path} has an invalid target`);
    return target;
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

function setPointer(name, runDir) {
  pointer(name);
  const temporary = join(runDir, `.${name}-${process.pid}`);
  symlinkSync(basename(runDir), temporary);
  try {
    renameSync(temporary, join(output, name));
  } finally {
    rmSync(temporary, { force: true });
  }
}

if (report) {
  const latest = pointer('latest');
  const attempt = pointer('latest-attempt');
  if (attempt && attempt !== latest && !existsSync(reportIndex(attempt))) {
    const finished = existsSync(join(output, attempt, 'no-report.json'));
    console.warn(finished
      ? `The newer run ${attempt} failed or was interrupted without producing an HTML report.`
      : `The newer run ${attempt} has not produced an HTML report; it may still be running or was interrupted.`);
  }
  if (!latest || !existsSync(reportIndex(latest))) {
    console.error('No completed HTML report is available yet. Run the Kahuna suite first.');
    process.exitCode = 1;
  } else {
    console.log(`Opening report from ${latest}`);
    const child = spawn(playwright, ['show-report', join(output, latest, 'playwright-report'), '--host', '127.0.0.1', '--port', '0'], {
      cwd: harness, stdio: 'inherit',
    });
    const [status] = await once(child, 'close');
    process.exitCode = status ?? 1;
  }
} else {
  const runDir = mkdtempSync(join(output, 'run-'));
  const env = {
    ...process.env,
    CI: '',
    TZ: 'UTC',
    GRID_PROXY: 'true',
    GRID_APP_MODE: 'prod',
    GRID_ENABLE_COVERAGE: 'false',
    GRID_E2E_RUN_DIR: runDir,
    GRID_E2E_AUTH_DIR: join(runDir, 'auth'),
    GRID_E2E_LOG_DIR: join(runDir, 'stack'),
    KUPUA_E2E_QUICK: String(quick),
    KUPUA_E2E_VIDEO: String(video),
  };
  let exitCode = 1;
  try {
    if (!list) setPointer('latest-attempt', runDir);
    const listed = listScenarios(env);
    let selection = [];
    if (!grep) {
      const { scenarios } = readStatus();
      const missing = Object.keys(scenarios)
        .filter(key => scenarios[key].status === 'works' && !listed.some(s => s.key === key));
      if (missing.length) {
        throw new Error(`Scenarios marked works no longer exist; run test:e2e:kahuna:check:\n  ${missing.join('\n  ')}`);
      }
      const selected = listed.filter(({ key }) => all
        ? scenarios[key]?.status !== 'unsupported' : scenarios[key]?.status === 'works');
      if (!selected.length) throw new Error('No scenario is selected; see scenarios.json');
      const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      selection = selected.map(({ file, line }) => `${escape(file)}:${line}`);
    }

    console.log(`Private run output: ${runDir}`);
    const child = spawn(playwright, [
      'test', '--config', config, ...selection,
      ...(grep ? ['--grep', grep] : []),
      ...(trace ? ['--trace', 'on'] : []),
      ...(list ? ['--list', '--reporter=list'] : []),
    ], { cwd: harness, env, stdio: 'inherit' });

    let interrupted;
    const interrupt = signal => {
      if (interrupted) return;
      interrupted = signal;
      child.kill('SIGINT');
    };
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', interrupt);
    const [status] = await once(child, 'close');
    exitCode = interrupted ? (interrupted === 'SIGTERM' ? 143 : 130) : status ?? 1;
  } finally {
    if (!list) {
      if (existsSync(reportIndex(basename(runDir)))) {
        const latest = pointer('latest');
        if (!latest || !existsSync(join(output, latest)) || lstatSync(runDir).birthtimeMs >= lstatSync(join(output, latest)).birthtimeMs) {
          setPointer('latest', runDir);
        }
      } else {
        if (exitCode === 0) exitCode = 1;
        writeFileSync(join(runDir, 'no-report.json'), JSON.stringify({ exitCode }), { mode: 0o600 });
        console.error(`Run ${basename(runDir)} finished without an HTML report; any earlier report is unchanged.`);
      }
    }
    process.exitCode = exitCode;
  }
}
