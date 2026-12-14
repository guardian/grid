/**
 * Steps for the apply-to-all controls that the upload page's list editors (ui-list-editor-upload)
 * share, for labels and keywords alike. Its prompt names what it removes, e.g.
 * "Remove ALL labels in job?", so these steps work out which list a prompt belongs to from it.
 */
import type { Locator, Page } from '@playwright/test';
import { Then, When, expect } from './setup.ts';
import { grouping, nthUpload } from './upload/helpers.ts';
import { pauseClock } from './utils/clock.ts';
import { escapeRegExp } from './utils/text.ts';

const PROMPT = /^Remove ALL (\w+) in job\?$/;

/** The first upload's "Remove ALL … in job?" prompt, of any list when `prompt` is not given. */
const removeAllPrompt = (page: Page, prompt?: string): Locator =>
  grouping(nthUpload(page, 0)).getByRole('button', {
    name: prompt ? new RegExp(escapeRegExp(prompt)) : /Remove ALL \w+ in job\?/,
  });

/** The plural the prompt names, e.g. "labels", which titles the list's apply-to-all button. */
function pluralIn(prompt: string): string {
  const plural = prompt.match(PROMPT)?.[1];
  expect(plural, `"${prompt}" is not a "Remove ALL … in job?" prompt`).toBeDefined();
  return plural!;
}

Then('I am asked to confirm {string}', async ({ page }, prompt: string) => {
  const plural = pluralIn(prompt);
  await expect(removeAllPrompt(page, prompt)).toBeVisible();
  await expect(
    grouping(nthUpload(page, 0)).getByTitle(`Apply these ${plural} to all your current uploads`, { exact: true }),
  ).toBeHidden();
});

Then('I am no longer asked to confirm {string}', async ({ page }, prompt: string) => {
  await expect(removeAllPrompt(page, prompt)).toBeHidden();
});

// The prompt reverts on Kahuna's timer (ListEditorCtrl.batchApply), so run the paused clock on.
When('{int} seconds pass without confirming', async ({ page }, seconds: number) => {
  await pauseClock(page);
  await expect(removeAllPrompt(page)).toBeVisible();
  await page.clock.runFor(seconds * 1_000);
});
