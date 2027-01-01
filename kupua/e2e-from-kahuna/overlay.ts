// overlay/<path> replaces e2e-tests/<path>, except when the overlay itself imports it.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const upstream = fileURLToPath(new URL('../../e2e-tests/', import.meta.url));
const overlay = fileURLToPath(new URL('./overlay/', import.meta.url));

registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    if (!found.url?.startsWith('file:') || context.parentURL?.startsWith(pathToFileURL(overlay).href)) return found;
    const file = fileURLToPath(found.url.split('?')[0]);
    if (!file.startsWith(upstream)) return found;
    const replacement = join(overlay, relative(upstream, file));
    return existsSync(replacement) ? { ...found, url: pathToFileURL(replacement).href, shortCircuit: true } : found;
  },
});
