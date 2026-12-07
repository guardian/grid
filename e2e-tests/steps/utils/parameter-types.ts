import { defineParameterType } from 'playwright-bdd';
import type { DomainFieldType } from '../domain-metadata/helpers.ts';
import { E2E_DOMAIN_METADATA_FIELD_TYPES } from '../../setup/config.js';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches exactly one of `values`, for a `defineParameterType` regexp. A value outside the
 * list leaves the step undefined, so bddgen reports the typo.
 */
export const oneOf = (values: readonly string[]): RegExp =>
  new RegExp(values.map(escapeRegExp).join('|'));

/** As `oneOf`, but the value is written in double quotes, e.g. `"published"`. */
export const quotedOneOf = (values: readonly string[]): RegExp =>
  new RegExp(`"(${values.map(escapeRegExp).join('|')})"`);

/** "shown" or "not shown", as a boolean, e.g. `the edit … button is {shownOrNot}`. */
defineParameterType({
  name: 'shownOrNot',
  regexp: /shown|not shown/,
  transformer: (v) => v === 'shown',
});

/** "still" or "no longer", as a boolean, e.g. `the … field is {stillOrNoLonger} being edited`. */
defineParameterType({
  name: 'stillOrNoLonger',
  regexp: /still|no longer/,
  transformer: (v) => v === 'still',
});

/** "shift" or "alt", as the modifier key Playwright holds, e.g. `I {clickModifier}-click …`. */
defineParameterType({
  name: 'clickModifier',
  regexp: /shift|alt/,
  transformer: (v): 'Shift' | 'Alt' => (v === 'shift' ? 'Shift' : 'Alt'),
});

/** The input type of a domain metadata field's editor, or "select" for a drop-down list. */
export type EditorKind = 'text' | 'datetime-local' | 'number' | 'select';

const EDITOR_KINDS: Record<string, EditorKind> = {
  'text box': 'text',
  'date and time picker': 'datetime-local',
  'number box': 'number',
  'drop-down list': 'select',
};

/** How a field is edited, e.g. `edited with a {editorKind}`. */
defineParameterType({
  name: 'editorKind',
  regexp: oneOf(Object.keys(EDITOR_KINDS)),
  transformer: (v): EditorKind => EDITOR_KINDS[v],
});

/** The type of a domain metadata field, e.g. `a {domainFieldType} field`. */
defineParameterType({
  name: 'domainFieldType',
  regexp: oneOf(Object.keys(E2E_DOMAIN_METADATA_FIELD_TYPES)),
  transformer: (v) => v as DomainFieldType,
});
