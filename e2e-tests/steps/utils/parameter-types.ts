import { defineParameterType } from 'playwright-bdd';
import type { DomainFieldType } from '../domain-metadata/helpers.ts';
import { E2E_DOMAIN_METADATA_FIELD_TYPES } from '../../setup/config.js';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import { escapeRegExp } from './text.ts';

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

/**
 * One or more double-quoted values, as written in a sentence, e.g. `"a"`, `"a" and "b"` or
 * `"a", "b" and "c"`, as the values without their quotes.
 */
defineParameterType({
  name: 'quotedList',
  regexp: /"[^"]*"(?:(?:, | and )"[^"]*")*/,
  transformer: (list): string[] => [...list.matchAll(/"([^"]*)"/g)].map(([, value]) => value),
});

/**
 * "narrow" or "exclude", as the modifier key that refines a search by a value instead of
 * starting a new one with it (searchWithModifiers in query-filter.js), e.g. `I {narrowOrExclude} the search by …`.
 */
defineParameterType({
  name: 'narrowOrExclude',
  regexp: /narrow|exclude/,
  transformer: (v): 'Shift' | 'Alt' => (v === 'narrow' ? 'Shift' : 'Alt'),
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

/** Who uploaded an image a seeding step describes; `undefined` is not a test account. */
export interface ImageOwner {
  uploadedBy?: string;
}

/** Plain "an image" is not a test account's either, so only edit_metadata grants editing it. */
const IMAGE_OWNERS: Record<string, string | undefined> = {
  'an image uploaded by someone else': undefined,
  'an image uploaded by me': TEST_ACCOUNTS.restricted,
  'an image': undefined,
};

/** The image a seeding step describes, by who uploaded it, e.g. `{imageOwner} has …`. */
defineParameterType({
  name: 'imageOwner',
  regexp: oneOf(Object.keys(IMAGE_OWNERS)),
  transformer: (owner): ImageOwner => ({ uploadedBy: IMAGE_OWNERS[owner] }),
});

/** "other" is the second upload, in steps that have just mentioned the first. */
const UPLOAD_ORDINALS: Record<string, number> = { first: 0, second: 1, other: 1 };

/** A current upload, as its index in the order the upload page lists them, e.g. `the {uploadOrdinal} upload`. */
defineParameterType({
  name: 'uploadOrdinal',
  regexp: oneOf(Object.keys(UPLOAD_ORDINALS)),
  transformer: (word): number => UPLOAD_ORDINALS[word],
});
