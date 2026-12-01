'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseEvidenceLine, lineFragment } = require('./evidence.js');

const textAt = (line, { start, end }) => line.slice(start, end);

test('links the path and each line range', () => {
  const line = '    # Evidence: kahuna/public/js/components/gu-date-range/gu-date-range.html lines 11-13, 57-79';
  const evidence = parseEvidenceLine(line);
  assert.equal(evidence.path, 'kahuna/public/js/components/gu-date-range/gu-date-range.html');
  assert.equal(textAt(line, evidence.pathSpan), evidence.path);
  assert.deepEqual(evidence.ranges.map((r) => textAt(line, r)), ['11-13', '57-79']);
  assert.deepEqual(evidence.ranges.map(lineFragment), ['L11-L13', 'L57-L79']);
});

test('accepts single lines mixed with ranges', () => {
  const line = '# Evidence: kahuna/public/js/components/gr-cql-input/gr-cql-input.ts lines 70, 84-87';
  const evidence = parseEvidenceLine(line);
  assert.deepEqual(evidence.ranges.map((r) => [r.startLine, r.endLine]), [[70, 70], [84, 87]]);
  assert.equal(lineFragment(evidence.ranges[0]), 'L70');
});

test('stops at a trailing note', () => {
  const line = '# Evidence: dev/script/generate-config/service-config.js lines 54-83 (usageRightsConfigProvider options)';
  const evidence = parseEvidenceLine(line);
  assert.deepEqual(evidence.ranges.map((r) => textAt(line, r)), ['54-83']);
});

test('links the path alone when there are no line ranges', () => {
  for (const line of [
    '# Evidence: e2e-tests/setup/config.ts (usageRights.applicable)',
    '# Evidence: kahuna/public/js/upload/dnd-uploader.js isGridFriendly, performDropAction',
  ]) {
    const evidence = parseEvidenceLine(line);
    assert.equal(textAt(line, evidence.pathSpan), evidence.path);
    assert.deepEqual(evidence.ranges, []);
  }
});

test('ignores other comments', () => {
  assert.equal(parseEvidenceLine('  # (kahuna/public/js/services/api/leases-helper.js) stops at the first'), undefined);
  assert.equal(parseEvidenceLine('  Scenario: Evidence: is not a comment'), undefined);
});
