/**
 * Static check of the Kupua replacements against Kahuna's suite. Boots nothing.
 *
 *   npm run test:e2e:kahuna:check                         report; exit 1 on problems
 *   npm run test:e2e:kahuna:check -- --update             accept new, removed and changed upstream content
 *   npm run test:e2e:kahuna:check -- --record <report>    mark a run's passes `works` and its skips `unsupported`
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./', import.meta.url));
const upstream = fileURLToPath(new URL('../../e2e-tests/', import.meta.url));
const config = join(root, 'playwright.config.ts');
export const statusFile = join(root, 'scenarios.json');
const fromGrid = createRequire(join(upstream, 'package.json'));
const ts = fromGrid('typescript');

export function linkFeatures() {
  const dir = join(root, 'target/.features/@kupua');
  rmSync(join(root, 'target/.features'), { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  symlinkSync(join(upstream, 'features'), join(dir, 'kahuna'));
  if (existsSync(join(root, 'features'))) symlinkSync(join(root, 'features'), join(dir, 'kupua'));
}

function harness(bin, args, env) {
  const result = spawnSync(join(upstream, 'node_modules/.bin', bin), args, {
    cwd: upstream, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`${bin} ${args[0]} failed:\n${result.stderr}${result.stdout}`);
  return result.stdout;
}

const scenarioFile = (path) => path.replace(/^@kupua\/kahuna\//, '').replace(/^@kupua\//, '').replace(/\.spec\.js$/, '');

/** Every test in a Playwright JSON report or listing, with its scenarios.json key. */
function reportTests(report) {
  const tests = [];
  const walk = (suite, file, titles) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        tests.push({ key: `${scenarioFile(file)} › ${[...titles, spec.title].join(' › ')}`, file, line: spec.line, test });
      }
    }
    for (const child of suite.suites ?? []) walk(child, file, [...titles, child.title]);
  };
  for (const suite of report.suites) walk(suite, suite.file, []);
  return tests.filter(({ test }) => test.projectName === 'features');
}

function pickleHashes() {
  const { Parser, AstBuilder, GherkinClassicTokenMatcher, compile } = fromGrid('@cucumber/gherkin');
  const { IdGenerator } = fromGrid('@cucumber/messages');
  const newId = IdGenerator.incrementing();
  const parser = new Parser(new AstBuilder(newId), new GherkinClassicTokenMatcher());
  const hashes = new Map();
  for (const [prefix, dir] of [['', join(upstream, 'features')], ['kupua/', join(root, 'features')]]) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.feature'))) {
      for (const pickle of compile(parser.parse(readFileSync(join(dir, file), 'utf8')), file, newId)) {
        // Tags count: upstream adding @fail or @skip would change what a pass means.
        const content = [pickle.tags.map(tag => tag.name), pickle.steps.map(step => [step.text, step.argument ?? null])];
        hashes.set(`${prefix}${file}:${pickle.location.line}`, sha(JSON.stringify(content)));
      }
    }
  }
  return hashes;
}

/** Generate the specs, and describe every scenario Playwright would run. */
export function listScenarios(env) {
  linkFeatures();
  harness('bddgen', ['--config', config], env);
  const listing = JSON.parse(harness('playwright', ['test', '--config', config, '--list', '--reporter=json'], env));
  const hashes = pickleHashes();
  const pickleLines = new Map();
  return reportTests(listing).map(({ key, file, line }) => {
    if (!pickleLines.has(file)) {
      const source = readFileSync(join(root, 'target/.features-gen', file), 'utf8');
      pickleLines.set(file, new Map([...source.matchAll(/\{"pwTestLine":(\d+),"pickleLine":(\d+)/g)]
        .map(([, test, pickle]) => [Number(test), Number(pickle)])));
    }
    const hash = hashes.get(`${scenarioFile(file)}:${pickleLines.get(file).get(line)}`);
    if (!hash) throw new Error(`No Gherkin scenario found for ${key}`);
    return { key, file, line, hash };
  });
}

export const readStatus = () => existsSync(statusFile)
  ? JSON.parse(readFileSync(statusFile, 'utf8')) : { upstream: {}, scenarios: {} };

function writeStatus({ upstream: files, scenarios }) {
  // One line per entry keeps diffs readable.
  const block = (entries) => Object.keys(entries).sort()
    .map(key => `    ${JSON.stringify(key)}: ${JSON.stringify(entries[key])}`).join(',\n');
  writeFileSync(statusFile, `{\n  "upstream": {\n${block(files)}\n  },\n  "scenarios": {\n${block(scenarios)}\n  }\n}\n`);
}

const sha = (text) => createHash('sha1').update(text).digest('hex').slice(0, 12);
const tsFiles = (dir) => readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.ts')).map(f => join(dir, f));
const parse = (file) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
const isExported = (node) => node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);

function exportedNames(source) {
  const names = [];
  for (const node of source.statements) {
    if (ts.isFunctionDeclaration(node) && isExported(node)) names.push(node.name.text);
    else if (ts.isVariableStatement(node) && isExported(node)) {
      names.push(...node.declarationList.declarations.map(d => d.name.getText()));
    } else if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      names.push(...node.exportClause.elements.map(e => e.name.text));
    }
  }
  return names;
}

function stepPatterns(file) {
  return parse(file).statements
    .filter(n => ts.isExpressionStatement(n) && ts.isCallExpression(n.expression) &&
      ['Given', 'When', 'Then'].includes(n.expression.expression.getText()))
    .map(n => {
      const pattern = n.expression.arguments[0];
      return ts.isStringLiteralLike(pattern) ? pattern.text : pattern.getText();
    });
}

/** Problems with overlays, and a hash of each upstream file that Kupua replaces part of. */
function checkReplacements() {
  const problems = [];
  const mirrored = new Set();
  const overlay = join(root, 'overlay');
  for (const file of tsFiles(overlay)) {
    const path = relative(overlay, file);
    const counterpart = join(upstream, path);
    if (!existsSync(counterpart)) {
      problems.push(`overlay/${path}: no such upstream file`);
      continue;
    }
    mirrored.add(path);
    const source = parse(file);
    const theirs = new Set(exportedNames(parse(counterpart)));
    for (const name of exportedNames(source)) {
      if (!theirs.has(name)) problems.push(`overlay/${path}: upstream no longer exports ${name}`);
    }
    // Imports from the overlay are not redirected, so reach other replaced modules through the overlay.
    for (const node of source.statements) {
      if (!ts.isImportDeclaration(node) || node.importClause?.isTypeOnly) continue;
      const target = resolve(dirname(file), node.moduleSpecifier.text);
      const other = relative(upstream, target);
      if (!other.startsWith('..') && other !== path && existsSync(join(overlay, other))) {
        problems.push(`overlay/${path}: imports upstream ${other} instead of its overlay`);
      }
    }
  }
  const upstreamSteps = new Map(tsFiles(join(upstream, 'steps'))
    .flatMap(file => stepPatterns(file).map(pattern => [pattern, relative(upstream, file)])));
  for (const file of tsFiles(join(root, 'steps'))) {
    for (const pattern of stepPatterns(file)) {
      if (upstreamSteps.has(pattern)) mirrored.add(upstreamSteps.get(pattern));
    }
  }
  const hashes = Object.fromEntries([...mirrored].map(path => [path, sha(readFileSync(join(upstream, path), 'utf8'))]));
  return { problems, hashes };
}

function unusedSteps(env) {
  return harness('bddgen', ['export', '--unused-steps', '--config', config], env)
    .split('\n').filter(line => line.includes(`${relative(upstream, root)}/steps/`) || line.includes(`${root}steps/`));
}

function summary(scenarios, listed) {
  const counts = { works: 0, different: 0, unsupported: 0, untried: 0 };
  for (const { key } of listed) counts[scenarios[key]?.status ?? 'untried']++;
  return `${listed.length} scenarios: ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')}`;
}

export function recordTests(scenarios, listed, tests) {
  const held = [];
  for (const { key, test } of tests) {
    const current = listed.find(s => s.key === key);
    if (!current) continue;
    const entry = scenarios[key] ??= { hash: current.hash };
    if (entry.status === 'different' || entry.status === 'unsupported') continue;
    const outcome = test.results.at(-1)?.status;
    const reason = test.annotations?.find(a => a.type === 'skip')?.description;
    if (Object.hasOwn(entry, 'note')) {
      if (outcome === 'passed' && test.expectedStatus === 'passed' || outcome === 'skipped' && reason && !entry.status) held.push(key);
      continue;
    }
    if (outcome === 'passed' && test.expectedStatus === 'passed') {
      entry.status = 'works';
    }
    if (outcome === 'skipped' && reason && !entry.status) Object.assign(entry, { status: 'unsupported', reason });
  }
  return held;
}

function main(args) {
  const scratch = mkdtempSync(join(tmpdir(), 'kupua-kahuna-check-'));
  const env = {
    ...process.env, TZ: 'UTC',
    GRID_E2E_RUN_DIR: scratch, GRID_E2E_AUTH_DIR: join(scratch, 'auth'), GRID_E2E_LOG_DIR: join(scratch, 'logs'),
  };
  try {
    const listed = listScenarios(env);
    const status = readStatus();
    const replacements = checkReplacements();
    let held = [];

    if (args[0] === '--record') {
      const tests = reportTests(JSON.parse(readFileSync(resolve(args[1]), 'utf8')));
      held = recordTests(status.scenarios, listed, tests);
      writeStatus(status);
    }

    const added = listed.filter(s => !status.scenarios[s.key]);
    const changed = listed.filter(s => status.scenarios[s.key] && status.scenarios[s.key].hash !== s.hash);
    const removed = Object.keys(status.scenarios).filter(key => !listed.some(s => s.key === key));
    const upstreamChanged = Object.entries(replacements.hashes).filter(([path, hash]) => status.upstream[path] !== hash);

    if (args[0] === '--update') {
      for (const { key, hash } of listed) status.scenarios[key] = { ...status.scenarios[key], hash };
      for (const key of removed) delete status.scenarios[key];
      writeStatus({ upstream: replacements.hashes, scenarios: status.scenarios });
    }

    const report = (title, items) => items.length && console.log(`\n${title}:\n  ${items.join('\n  ')}`);
    report('New scenarios (untried)', added.map(s => s.key));
    report('Removed scenarios', removed);
    report('Reworded or retagged scenarios (check their status)', changed.map(s => s.key));
    report('Upstream files changed under a Kupua replacement (re-check it)', upstreamChanged.map(([path]) => path));
    report('Overlay problems', replacements.problems);
    report('Not recorded: existing notes require review', held);
    const unused = unusedSteps(env);
    report('Tagged steps that match nothing', unused);
    console.log(`\n${summary(status.scenarios, listed)}`);

    const stale = args[0] !== '--update' && (removed.length || changed.length || upstreamChanged.length);
    return replacements.problems.length || unused.length || stale ? 1 : 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
