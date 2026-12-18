/** Steps for labels in the search page's info panel, for one or several selected images, and on result cards. */
import type { Page } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import { infoPanel, resultCard, selectImage, selectedImageIds } from '../utils/search-selection.ts';
import {
  addLabelButton,
  addLabels,
  applyLabelToAllButton,
  expectLabelsShown,
  expectOnlyLabelsShown,
  labelItem,
  labelLink,
  labelLinks,
  labelsRegion,
  removeLabelButton,
  showImagesWithLabels,
} from './helpers.ts';

const infoPanelLabels = (page: Page) => labelsRegion(infoPanel(page));

/** The result card of the nth image an earlier step showed in search results. */
const nthCard = (page: Page, ids: string[], index: number) => resultCard(page, ids[index]);

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

Given(
  'an image with the label(s) {quotedList} is shown in search results',
  async ({ page, seedImage, testContext }, labels: string[]) => {
    await showImagesWithLabels({ page, seedImage, testContext }, [labels]);
  },
);

Given(
  'an image with the label(s) {quotedList} is shown in search results for {string}',
  async ({ page, seedImage, testContext }, labels: string[], query: string) => {
    await showImagesWithLabels({ page, seedImage, testContext }, [labels], query);
  },
);

Given('an image with no labels is shown in search results', async ({ page, seedImage, testContext }) => {
  await showImagesWithLabels({ page, seedImage, testContext }, [[]]);
});

Given('2 images with no labels are shown in search results', async ({ page, seedImage, testContext }) => {
  await showImagesWithLabels({ page, seedImage, testContext }, [[], []]);
});

Given(
  '2 images with the label {string} are shown in search results',
  async ({ page, seedImage, testContext }, label: string) => {
    await showImagesWithLabels({ page, seedImage, testContext }, [[label], [label]]);
  },
);

Given(
  '2 images both with the labels {quotedList} are shown in search results',
  async ({ page, seedImage, testContext }, labels: string[]) => {
    await showImagesWithLabels({ page, seedImage, testContext }, [labels, labels]);
  },
);

Given(
  '2 images are shown in search results, both labelled {string} and only one labelled {string}',
  async ({ page, seedImage, testContext }, shared: string, partial: string) => {
    await showImagesWithLabels({ page, seedImage, testContext }, [[shared, partial], [shared]]);
  },
);

// Selecting by its checkbox alone leaves the other cards in selection mode.
When('I select the first image', async ({ page, testContext }) => {
  await selectImage(page, selectedImageIds(testContext)[0]);
});

// ---------------------------------------------------------------------------
// The info panel
// ---------------------------------------------------------------------------

Then('the label(s) {quotedList} is/are shown in the info panel', async ({ page }, labels: string[]) => {
  await expectLabelsShown(infoPanelLabels(page), labels);
});

Then('only the label(s) {quotedList} is/are shown in the info panel', async ({ page }, labels: string[]) => {
  await expectOnlyLabelsShown(infoPanelLabels(page), labels);
});

// A label only some selected images have offers to be applied to all. Anyone signed in can edit labels,
// which the remove button confirms, so the absence of that offer means the label is on every image.
Then('the label {string} is shown in full in the info panel', async ({ page }, label: string) => {
  const item = labelItem(infoPanelLabels(page), label);
  await expect(removeLabelButton(item)).toBeVisible();
  await expect(applyLabelToAllButton(item)).toHaveCount(0);
});

Then('the label {string} is shown as partial in the info panel', async ({ page }, label: string) => {
  await expect(applyLabelToAllButton(labelItem(infoPanelLabels(page), label))).toBeVisible();
});

Then('I am offered to apply the label {string} to all selected images', async ({ page }, label: string) => {
  await expect(applyLabelToAllButton(labelItem(infoPanelLabels(page), label))).toBeVisible();
});

Then('I am not offered to apply the label {string} to all selected images', async ({ page }, label: string) => {
  const item = labelItem(infoPanelLabels(page), label);
  await expect(item).toBeVisible();
  await expect(applyLabelToAllButton(item)).toHaveCount(0);
});

// The remove button is always named "Remove label"; its title says whether it removes from all.
Then('the label {string} offers {string}', async ({ page }, label: string, description: string) => {
  await expect(removeLabelButton(labelItem(infoPanelLabels(page), label))).toHaveAccessibleDescription(description);
});

When('I apply the label {string} to all selected images', async ({ page }, label: string) => {
  await applyLabelToAllButton(labelItem(infoPanelLabels(page), label)).click();
});

When('I add the label {string} from the info panel', async ({ page }, label: string) => {
  await addLabels(infoPanelLabels(page), label);
});

When('I remove the label {string} from all selected images', async ({ page }, label: string) => {
  await removeLabelButton(labelItem(infoPanelLabels(page), label)).click();
});

When(
  'I {narrowOrExclude} the current search by the {string} label in the info panel',
  async ({ page }, modifier: 'Shift' | 'Alt', label: string) => {
    await labelLink(infoPanelLabels(page), label).click({ modifiers: [modifier] });
  },
);

// ---------------------------------------------------------------------------
// Result cards
// ---------------------------------------------------------------------------

Then("the image's result card shows the label(s) {quotedList}", async ({ page, testContext }, labels: string[]) => {
  await expectLabelsShown(nthCard(page, selectedImageIds(testContext), 0), labels);
});

Then('each label on the result card links to a search for that label', async ({ page, testContext }) => {
  const links = labelLinks(nthCard(page, selectedImageIds(testContext), 0));
  await expect(links).not.toHaveCount(0);
  for (const link of await links.all()) {
    const label = (await link.textContent())!.trim();
    const href = await link.getAttribute('href');
    expect(new URL(href!, page.url()).searchParams.get('query'), `the search "${label}" links to`).toBe(`#${label}`);
  }
});

When("I add the label {string} from the image's result card", async ({ page, testContext }, label: string) => {
  await addLabels(nthCard(page, selectedImageIds(testContext), 0), label);
});

Then(
  "the second image's result card shows {string} as plain text, not a link",
  async ({ page, testContext }, label: string) => {
    const card = nthCard(page, selectedImageIds(testContext), 1);
    await expect(card.getByText(label, { exact: true })).toBeVisible();
    await expect(labelLinks(card)).toHaveCount(0);
  },
);

Then("the second image's result card does not offer to add a label", async ({ page, testContext }) => {
  const card = nthCard(page, selectedImageIds(testContext), 1);
  // The button only shows while the card is hovered.
  await card.hover();
  await expect(addLabelButton(card)).toHaveCount(0);
});
