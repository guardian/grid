/** Steps for viewing and editing an image's labels in the single image view, and for checking what was saved. */
import { defineParameterType } from 'playwright-bdd';
import { Given, Then, When, expect } from '../setup.ts';
import { oneOf } from '../utils/parameter-types.ts';
import type { ImageOwner } from '../utils/parameter-types.ts';
import { failRequests } from '../utils/routes.ts';
import type { RequestMatch } from '../utils/routes.ts';
import { isLabelSaveUrl } from '../utils/label-saves.ts';
import { chooseSuggestionWithKeyboard } from '../photoshoot/helpers.ts';
import { openSeededImage } from '../utils/single-image.ts';
import {
  LABELLED_IMAGES,
  addLabelButton,
  addLabels,
  cancelLabelButton,
  expectLabelsSaved,
  expectLabelsShown,
  expectOnlyLabelsShown,
  labelField,
  labelItem,
  labelLink,
  labelLinks,
  labelSuggestion,
  labelsRegion,
  openAddLabelForm,
  removeLabelButton,
  saveLabelButton,
  seedLabelledImage,
} from './helpers.ts';
import type { ImagesOf } from './helpers.ts';

/** The images a step checks the saved labels of, e.g. `{labelledImages}'s labels are saved as …`. */
defineParameterType({
  name: 'labelledImages',
  regexp: oneOf(Object.keys(LABELLED_IMAGES)),
  transformer: (images): ImagesOf => LABELLED_IMAGES[images],
});

const LABEL_SAVES = 'label saves';
const addingLabels: RequestMatch = { url: isLabelSaveUrl, methods: ['POST'] };

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given('{imageOwner} has the label(s) {quotedList}', async ({ seedImage, testContext }, owner: ImageOwner, labels: string[]) => {
  testContext.imageId = await seedLabelledImage(seedImage, labels, owner);
});

Given('{imageOwner} has no labels', async ({ seedImage, testContext }, owner: ImageOwner) => {
  testContext.imageId = await seedLabelledImage(seedImage, [], owner);
});

// Not "the image" later steps open: a scenario seeds that one after this. One image per label,
// so the suggestions come from different images.
Given('other images have the labels {quotedList}', async ({ seedImage }, labels: string[]) => {
  await Promise.all(labels.map((label) => seedLabelledImage(seedImage, [label])));
});

// ---------------------------------------------------------------------------
// What the section shows, and following its links
// ---------------------------------------------------------------------------

Then('the label(s) {quotedList} is/are shown', async ({ page }, labels: string[]) => {
  await expectLabelsShown(labelsRegion(page), labels);
});

Then('only the label(s) {quotedList} is/are shown', async ({ page }, labels: string[]) => {
  await expectOnlyLabelsShown(labelsRegion(page), labels);
});

Then('the label {string} is shown once', async ({ labelSaves, page, testContext }, label: string) => {
  // Wait for the save, as the label is already shown before it.
  await labelSaves.expectAnswered(testContext.imageId!);
  await expect(labelLink(labelsRegion(page), label)).toHaveCount(1);
});

Then('no labels are shown', async ({ page }) => {
  const region = labelsRegion(page);
  await expect(region).toBeVisible();
  await expect(labelLinks(region)).toHaveCount(0);
});

Then('I am offered to add a label', async ({ page }) => {
  await expect(addLabelButton(labelsRegion(page))).toBeVisible();
});

When('I follow the {string} label link', async ({ page }, label: string) => {
  await labelLink(labelsRegion(page), label).click();
});

When(
  'I {narrowOrExclude} the search by the {string} label',
  async ({ page }, modifier: 'Shift' | 'Alt', label: string) => {
    await labelLink(labelsRegion(page), label).click({ modifiers: [modifier] });
  },
);

// ---------------------------------------------------------------------------
// Adding
// ---------------------------------------------------------------------------

Given('I have opened the add label form on that image', async ({ page, testContext }) => {
  await openSeededImage(page, testContext);
  await openAddLabelForm(labelsRegion(page));
});

When('I choose to add a label', async ({ page }) => {
  await openAddLabelForm(labelsRegion(page));
});

When('I add the label(s) {string}', async ({ page }, labels: string) => {
  await addLabels(labelsRegion(page), labels);
});

When('I try to save an empty label', async ({ page }) => {
  const region = labelsRegion(page);
  await expect(labelField(region)).toHaveValue('');
  await saveLabelButton(region).click();
});

When('I( have) enter(ed) {string} and cancel(led) the add label form', async ({ page }, labels: string) => {
  const region = labelsRegion(page);
  await labelField(region).fill(labels);
  await cancelLabelButton(region).click();
  await expect(labelField(region)).toBeHidden();
});

When('I press Escape in the label field( again)', async ({ page }) => {
  await labelField(labelsRegion(page)).press('Escape');
});

Then('the label field is focused', async ({ page }) => {
  await expect(labelField(labelsRegion(page))).toBeFocused();
});

Then('the label field has the placeholder {string}', async ({ page }, placeholder: string) => {
  await expect(labelField(labelsRegion(page))).toHaveAttribute('placeholder', placeholder);
});

Then('the label field is empty', async ({ page }) => {
  await expect(labelField(labelsRegion(page))).toHaveValue('');
});

Then('the label field contains {string}', async ({ page }, labels: string) => {
  await expect(labelField(labelsRegion(page))).toHaveValue(labels);
});

Then('the add label form is still open', async ({ page }) => {
  await expect(labelField(labelsRegion(page))).toBeVisible();
});

Then('the add label form closes', async ({ page }) => {
  const region = labelsRegion(page);
  await expect(labelField(region)).toBeHidden();
  await expect(addLabelButton(region)).toBeVisible();
});

Given('saving labels is held', async ({ heldRequests }) => {
  await heldRequests.hold(LABEL_SAVES, addingLabels);
});

Given('saving labels will fail', async ({ page }) => {
  await failRequests(page, addingLabels, { status: 500, body: 'Simulated label save failure', cors: true });
});

// The button always holds its "Adding..." text, hidden (ng-show) until it is adding.
Then('the add label button shows {string} and is disabled', async ({ page }, text: string) => {
  const button = addLabelButton(labelsRegion(page));
  await expect(button.getByText(text, { exact: true })).toBeVisible();
  await expect(button).toBeDisabled();
});

// gr-add-label would alert once the save settles, so wait for the button to stop showing it is
// adding, which it does after any alert.
Then('I am not alerted', async ({ dialogs, labelSaves, page, testContext }) => {
  await labelSaves.expectAnswered(testContext.imageId!);
  const button = addLabelButton(labelsRegion(page));
  await expect(button).toBeEnabled();
  await expect(button.getByText('Adding...', { exact: true })).toBeHidden();
  expect(dialogs.messages, 'the alerts and confirms the page raised').toEqual([]);
});

Then('no label change is saved', async ({ labelSaves }) => {
  await labelSaves.expectNone();
});

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

// Key by key: the field searches for suggestions as each key is released, which `fill` doesn't do.
When('I type {string} into the label field', async ({ page }, text: string) => {
  await labelField(labelsRegion(page)).pressSequentially(text);
});

Given('I have typed {string} into the label field', async ({ page }, text: string) => {
  await labelField(labelsRegion(page)).pressSequentially(text);
  await expect(page.getByRole('listbox')).toBeVisible();
});

Then('{string} and {string} are offered as label suggestions', async ({ page }, first: string, second: string) => {
  await expect(labelSuggestion(page, first)).toBeVisible();
  await expect(labelSuggestion(page, second)).toBeVisible();
});

Then('no label suggestions are offered', async ({ page }) => {
  await expect(page.getByRole('listbox')).toBeHidden();
});

When('I choose {string} from the label suggestions', async ({ page }, label: string) => {
  await labelSuggestion(page, label).click();
});

// gr-datalist marks the option the arrow keys reach as selected, and Enter chooses it without
// submitting the form.
When('I choose {string} from the label suggestions using the keyboard', async ({ page }, label: string) => {
  await chooseSuggestionWithKeyboard(
    page,
    labelField(labelsRegion(page)),
    label,
    async (option) => (await option.getAttribute('aria-selected')) === 'true',
  );
});

// ---------------------------------------------------------------------------
// Removing
// ---------------------------------------------------------------------------

When('I remove the label {string}', async ({ page }, label: string) => {
  await removeLabelButton(labelItem(labelsRegion(page), label)).click();
});

// ---------------------------------------------------------------------------
// What was saved
// ---------------------------------------------------------------------------

Then(
  "{labelledImages}'s labels are saved as {quotedList}",
  async ({ testContext }, imagesOf: ImagesOf, labels: string[]) => {
    await expectLabelsSaved(imagesOf(testContext), labels);
  },
);
