import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';

const cutoff = Number(process.argv[2] ?? 50);
if (![20, 50, 100].includes(cutoff)) throw Error('Unsupported confirmation cutoff');
const root = resolve(import.meta.dirname, '../..');
const outDir = resolve(root, 'node_modules/.cache/rights-cutoff', `complete-rounds-${cutoff}`);
const replacements = new Map([
  [resolve(root, 'src/constants/tuning.ts'), ['  byIdMax: 50,', `  byIdMax: ${cutoff},`]],
  [resolve(root, 'src/lib/confirmation-read.ts'), ['  if (!byId) {', `  const counts = (globalThis as any).__confirmationRoundCounts;
  if (counts) counts[Math.min(ids.length, 201) * 2 + Number(byId)]++;
  if (!byId) {`]],
  [resolve(root, 'src/lib/metadata-edit-execution.ts'), ['      const read = byId && receipt.intent.targetIds.length === 1 ?', `      const counts = (globalThis as any).__directMetadataRoundCounts;
      if (counts && (!byId || receipt.intent.targetIds.length === 1)) counts[Math.min(ids.length, 201) * 2 + Number(!!byId)]++;
      const read = byId && receipt.intent.targetIds.length === 1 ?`]],
]);
const applied = new Set();
await build({ root, configFile: resolve(root, 'vite.config.ts'), mode: 'hosted', build: { outDir }, plugins: [{
  name: 'local-confirmation-rounds', enforce: 'pre',
  transform(source, id) {
    const replacement = replacements.get(id);
    if (!replacement) return;
    const [before, after] = replacement;
    if (source.split(before).length !== 2 || applied.has(id)) throw Error('Confirmation instrumentation anchor changed');
    applied.add(id);
    return source.replace(before, after);
  },
}] });
if (applied.size !== replacements.size) throw Error('Missing confirmation instrumentation');
const html = await readFile(resolve(outDir, 'index.html'), 'utf8');
const entry = html.match(/\/assets\/kupua\/(assets\/index-[\w-]+\.js)/)?.[1];
if (!entry) throw Error('Hosted entry missing');
const bytes = await readFile(resolve(outDir, entry));
console.log(JSON.stringify({ cutoff, outDir, entry, sha256: createHash('sha256').update(bytes).digest('hex') }));