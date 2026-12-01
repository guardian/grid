'use strict';

/**
 * Parses `# Evidence:` comments in feature files, e.g.
 *
 *   # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 11-13, 57-79
 *
 * The path is relative to the repository root. The line ranges and any trailing note
 * in parentheses are optional. Kept free of the `vscode` module so it can be unit tested.
 */

const EVIDENCE = /#\s*Evidence:\s*(\S+)/;
const LINES = /^\s+lines?\s+/;
const RANGE = /^(\d+)(?:\s*-\s*(\d+))?/;
const SEPARATOR = /^\s*,\s*/;
const TRAILING_PUNCTUATION = /[.,;:)]+$/;

/**
 * @typedef {{ start: number, end: number }} Span  character offsets within the line, end exclusive
 * @typedef {Span & { startLine: number, endLine: number }} LineRange  1-based, inclusive
 * @typedef {{ path: string, pathSpan: Span, ranges: LineRange[] }} Evidence
 */

/** @returns {Evidence | undefined} */
function parseEvidenceLine(text) {
  const match = EVIDENCE.exec(text);
  if (!match) return undefined;

  const path = match[1].replace(TRAILING_PUNCTUATION, '');
  const pathStart = match.index + match[0].length - match[1].length;
  const evidence = { path, pathSpan: { start: pathStart, end: pathStart + path.length }, ranges: [] };

  let offset = pathStart + match[1].length;
  const lines = LINES.exec(text.slice(offset));
  if (!lines) return evidence;
  offset += lines[0].length;

  for (;;) {
    const range = RANGE.exec(text.slice(offset));
    if (!range) break;
    const startLine = Number(range[1]);
    const endLine = range[2] === undefined ? startLine : Number(range[2]);
    evidence.ranges.push({
      start: offset,
      end: offset + range[0].length,
      startLine,
      endLine: Math.max(startLine, endLine),
    });
    offset += range[0].length;
    const separator = SEPARATOR.exec(text.slice(offset));
    if (!separator) break;
    offset += separator[0].length;
  }
  return evidence;
}

/** A URI fragment VS Code's link opener turns into a selection, e.g. `L11-L13`. */
function lineFragment({ startLine, endLine }) {
  return startLine === endLine ? `L${startLine}` : `L${startLine}-L${endLine}`;
}

module.exports = { parseEvidenceLine, lineFragment };
