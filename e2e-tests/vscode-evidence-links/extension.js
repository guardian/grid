'use strict';

const vscode = require('vscode');
const { parseEvidenceLine, lineFragment } = require('./evidence.js');

/**
 * Evidence paths are relative to the repository root, so try the feature file's
 * directory and each of its ancestors, nearest first.
 */
async function resolveEvidencePath(documentUri, relativePath, cache) {
  if (cache.has(relativePath)) return cache.get(relativePath);
  let dir = vscode.Uri.joinPath(documentUri, '..');
  let resolved;
  for (;;) {
    const candidate = vscode.Uri.joinPath(dir, relativePath);
    try {
      const stat = await vscode.workspace.fs.stat(candidate);
      if (stat.type & vscode.FileType.File) {
        resolved = candidate;
        break;
      }
    } catch {
      // Not here; try the parent directory.
    }
    const parent = vscode.Uri.joinPath(dir, '..');
    if (parent.path === dir.path) break;
    dir = parent;
  }
  cache.set(relativePath, resolved);
  return resolved;
}

const linkProvider = {
  async provideDocumentLinks(document) {
    const links = [];
    const cache = new Map();
    for (let line = 0; line < document.lineCount; line++) {
      const evidence = parseEvidenceLine(document.lineAt(line).text);
      if (!evidence) continue;
      const target = await resolveEvidencePath(document.uri, evidence.path, cache);
      if (!target) continue;

      const span = (s) => new vscode.Range(line, s.start, line, s.end);
      const fileName = evidence.path.split('/').pop();
      const [first] = evidence.ranges;

      const pathLink = new vscode.DocumentLink(
        span(evidence.pathSpan),
        first ? target.with({ fragment: lineFragment(first) }) : target,
      );
      pathLink.tooltip = first ? `Open ${fileName} at line ${first.startLine}` : `Open ${fileName}`;
      links.push(pathLink);

      for (const range of evidence.ranges) {
        const rangeLink = new vscode.DocumentLink(span(range), target.with({ fragment: lineFragment(range) }));
        rangeLink.tooltip = range.startLine === range.endLine
          ? `Open ${fileName} at line ${range.startLine}`
          : `Open ${fileName} lines ${range.startLine}-${range.endLine}`;
        links.push(rangeLink);
      }
    }
    return links;
  },
};

function activate(context) {
  context.subscriptions.push(
    vscode.languages.registerDocumentLinkProvider({ pattern: '**/*.feature' }, linkProvider),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
