/** Locators for the fields Kahuna lists as `<dt>` headings and `<dd>` values, e.g. in the image metadata panel. */
import type { Locator } from '@playwright/test';
import { escapeRegExp } from './text.ts';

/** The heading of the field labelled `label` within `section`, when it is shown. */
export const fieldHeadingIn = (section: Locator, label: string): Locator =>
  section.getByRole('term').filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*$`) });

/** The field's value: the `<dd>` after its heading, as Kahuna doesn't associate the two. */
export const fieldValueIn = (section: Locator, label: string): Locator =>
  fieldHeadingIn(section, label).locator('xpath=following-sibling::dd[1]');
