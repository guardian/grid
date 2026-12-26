/**
 * Kahuna's title and description steps with Kupua's locators; the locators are private
 * upstream, so each step using them is repeated here. Its title editor is a textarea.
 */
import type { Locator, Page, Response } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../e2e-tests/steps/setup.ts';
import { DOMAIN } from '../../../e2e-tests/setup/constants.ts';
import { imageMetadata } from '../../../e2e-tests/steps/utils/api/media-api.ts';
import { Then, When } from '../lib/bdd.ts';
import { kupuaImageMetadataPanel } from '../lib/panel.ts';

type Field = 'title' | 'description';
const LABELS: Record<Field, string> = { title: 'Title', description: 'Description' };

const asField = (field: string): Field => {
  if (field !== 'title' && field !== 'description') throw new Error(`Expected "title" or "description", got "${field}"`);
  return field;
};

const titleRegion = (page: Page) => page.getByRole('region', { name: 'Title', exact: true });
const metadataLine = (page: Page, field: Field) =>
  kupuaImageMetadataPanel(page).locator('[data-metadata-field]')
    .filter({ has: page.getByRole('term').filter({ hasText: new RegExp(`^\\s*${LABELS[field]}\\s*$`) }) });
const shownValue = (page: Page, field: Field) =>
  metadataLine(page, field).getByRole('definition').filter({ hasText: /\S/ });
const editButton = (page: Page, field: Field) =>
  metadataLine(page, field).getByRole('button', { name: `Edit ${LABELS[field]}`, exact: true, includeHidden: true });
const editor = (page: Page, field: Field) => metadataLine(page, field).getByRole('textbox');
const editorButton = (page: Page, field: Field, name: string) => metadataLine(page, field).getByRole('button', { name });
const preview = (page: Page, field: Field) => metadataLine(page, field).locator(`.image-info__${field}-preview`);
const descriptionOption = (page: Page, option: string) =>
  metadataLine(page, 'description').getByRole('radio', { name: option, includeHidden: true });
// Kupua offers some options as toggle buttons, so absence must cover both.
const anyDescriptionOption = (page: Page, option: string) => descriptionOption(page, option)
  .or(metadataLine(page, 'description').getByRole('button', { name: option, exact: true, includeHidden: true }));
const descriptionOptionLabel = (page: Page, option: string) =>
  metadataLine(page, 'description').locator('gr-radio-list label').filter({ hasText: option });

async function openEditor(page: Page, field: Field): Promise<void> {
  await metadataLine(page, field).hover();
  await editButton(page, field).click();
  await expect(editor(page, field)).toBeVisible();
}

async function fillEditor(page: Page, field: Field, value: string): Promise<void> {
  const input = editor(page, field);
  await expect(async () => {
    await input.fill(value);
    await expect(input).toHaveValue(value, { timeout: 1_000 });
  }).toPass();
}

function seededImageIds(testContext: TestContext, count?: number): string[] {
  const ids = testContext.imageTitleAndDescription.imageIds ?? [];
  if (ids.length === 0 || (count !== undefined && ids.length !== count)) {
    throw new Error(`Expected ${count ?? 'some'} image(s) seeded by an earlier step, got ${ids.length}`);
  }
  return ids;
}

const isMetadataSave = (id: string) => (response: Response) => {
  const url = new URL(response.url());
  return response.request().method() === 'PUT' &&
    url.hostname === `media-metadata.${DOMAIN}` && url.pathname === `/metadata/${id}/metadata`;
};

async function expectSavesAccepted(page: Page, testContext: TestContext, save: () => Promise<void>): Promise<void> {
  const ids = seededImageIds(testContext);
  const [responses] = await Promise.all([
    Promise.all(ids.map((id) => page.waitForResponse(isMetadataSave(id)))),
    save(),
  ]);
  for (const response of responses) {
    expect(response.ok(), `saving ${response.url()}: ${await response.text()}`).toBeTruthy();
  }
}

async function expectNoSaves(page: Page, testContext: TestContext, act: () => Promise<void>): Promise<void> {
  const ids = seededImageIds(testContext);
  const saves: string[] = [];
  const recordSave = (response: Response) => {
    if (ids.some((id) => isMetadataSave(id)(response))) saves.push(response.url());
  };
  page.on('response', recordSave);
  try {
    await act();
  } finally {
    page.off('response', recordSave);
  }
  expect(saves, 'cancelling must not save the metadata').toEqual([]);
}

async function expectStoredValues(page: Page, testContext: TestContext, field: Field, values: string[]): Promise<void> {
  const ids = seededImageIds(testContext, values.length);
  await expect
    .poll(async () => Promise.all(ids.map(async (id) => (await imageMetadata(page, id))[field])))
    .toEqual(values);
}

async function expectHighlightedPreview(page: Page, field: Field, value: string): Promise<void> {
  const shown = preview(page, field);
  await expect(shown).toHaveText(value);
  await expect(shown).toHaveCSS('border-top-color', 'rgb(255, 188, 1)');
}

async function expectEditButton(page: Page, field: Field, shown: boolean): Promise<void> {
  const line = metadataLine(page, field);
  await expect(line).toBeVisible();
  await line.hover();
  if (shown) {
    await expect(editButton(page, field)).toBeVisible();
  } else {
    await expect(editButton(page, field)).toBeHidden();
  }
}

async function clickTitle(page: Page, modifiers: ('Shift' | 'Alt')[] = []): Promise<void> {
  const title = (await shownValue(page, 'title').textContent())?.trim();
  if (!title) throw new Error('The image shows no title to click');
  await titleRegion(page).getByRole('link', { name: `Search images by ${title} title`, exact: true }).click({ modifiers });
}

async function editField(
  page: Page,
  testContext: TestContext,
  field: Field,
  value: string,
  saves: boolean,
  finish: (input: Locator) => Promise<void>,
): Promise<void> {
  await openEditor(page, field);
  const input = editor(page, field);
  await fillEditor(page, field, value);
  if (saves) {
    await expectSavesAccepted(page, testContext, () => finish(input));
    await expectStoredValues(page, testContext, field, seededImageIds(testContext).map(() => value));
  } else {
    await expectNoSaves(page, testContext, async () => {
      await finish(input);
      await expect(input).toBeHidden();
    });
  }
}

Then('I see {string} as the description', async ({ page }, description: string) => {
  await expect(shownValue(page, 'description')).toHaveText(description);
});

Then(/^the (title|description) shows "(.*)"$/, async ({ page }, field: string, value: string) => {
  await expect(shownValue(page, asField(field))).toHaveText(value);
});

Then('I see an edit button for the title and for the description', async ({ page }) => {
  await expectEditButton(page, 'title', true);
  await expectEditButton(page, 'description', true);
});

Then('I do not see an edit button for the title or for the description', async ({ page }) => {
  await expectEditButton(page, 'title', false);
  await expectEditButton(page, 'description', false);
});

Then('I do not see an edit button for the description', async ({ page }) => {
  await expectEditButton(page, 'description', false);
});

Then(/^the (title|description) edit button is (shown|hidden)$/, async ({ page }, field: string, state: string) => {
  await expectEditButton(page, asField(field), state === 'shown');
});

When('I click the title', async ({ page }) => {
  await clickTitle(page);
});

When('I {clickModifier}-click the title', async ({ page }, modifier: 'Shift' | 'Alt') => {
  await clickTitle(page, [modifier]);
});

When(/^I click the (title|description) edit button$/, async ({ page }, field: string) => {
  await openEditor(page, asField(field));
});

Then('the title editor shows a text field containing {string}', async ({ page }, value: string) => {
  const field = editor(page, 'title');
  await expect(field).toBeVisible();
  await expect(field).toHaveJSProperty('tagName', 'TEXTAREA');
  await expect(field).toHaveValue(value);
});

Then('the description editor shows a text area containing {string}', async ({ page }, value: string) => {
  const field = editor(page, 'description');
  await expect(field).toBeVisible();
  await expect(field).toHaveJSProperty('tagName', 'TEXTAREA');
  await expect(field).toHaveValue(value);
});

Then('the cursor is at the end of the description', async ({ page }) => {
  const field = editor(page, 'description');
  await expect
    .poll(() =>
      field.evaluate((textarea: HTMLTextAreaElement) => {
        const end = textarea.value.length;
        return end > 0 && textarea.selectionStart === end && textarea.selectionEnd === end;
      }),
    )
    .toBe(true);
});

Then('the description editor shows {string} and {string} buttons', async ({ page }, first: string, second: string) => {
  for (const name of [first, second]) {
    await expect(editorButton(page, 'description', name)).toBeVisible();
  }
});

When(
  /^I change the (title|description) to "(.*)" and (save|cancel)$/,
  async ({ page, testContext }, field: string, value: string, action: string) => {
    const f = asField(field);
    const button = action === 'save' ? 'Save' : 'Cancel';
    await editField(page, testContext, f, value, action === 'save', () => editorButton(page, f, button).click());
  },
);

When(
  'I change the description to {string} and click {string}',
  async ({ page, testContext }, value: string, button: string) => {
    await editField(page, testContext, 'description', value, button === 'Save', () =>
      editorButton(page, 'description', button).click(),
    );
  },
);

When(
  /^I change the description to "(.*)" and press (\S+)$/,
  async ({ page, testContext }, value: string, keys: string) => {
    await editField(page, testContext, 'description', value, keys.endsWith('Enter'), (input) => input.press(keys));
  },
);

Then(
  /^the image still has the (title|description) "(.*)" after a reload$/,
  async ({ page, testContext }, field: string, value: string) => {
    const f = asField(field);
    await expectStoredValues(page, testContext, f, [value]);
    await page.reload();
    await expect(shownValue(page, f)).toHaveText(value);
  },
);

Then(
  /^I (see|do not see) the "(.*)", "(.*)" and "(.*)" options$/,
  async ({ page }, see: string, first: string, second: string, third: string) => {
    await expect(editor(page, 'description')).toBeVisible();
    for (const option of [first, second, third]) {
      if (see === 'see') {
        await expect(descriptionOptionLabel(page, option)).toBeVisible();
      } else {
        await expect(anyDescriptionOption(page, option)).toHaveCount(0);
      }
    }
  },
);

Then('{string} is selected', async ({ page }, option: string) => {
  await expect(descriptionOption(page, option)).toBeChecked();
});

When(
  'I enter the description {string} with the {string} option and save',
  async ({ page, testContext }, description: string, option: string) => {
    await openEditor(page, 'description');
    await fillEditor(page, 'description', description);
    await descriptionOptionLabel(page, option).click();
    await expect(descriptionOption(page, option)).toBeChecked();
    await expectSavesAccepted(page, testContext, () => editorButton(page, 'description', 'Save').click());
  },
);

Then('{string} is shown highlighted as a title preview', async ({ page }, title: string) => {
  await expectHighlightedPreview(page, 'title', title);
});

Then('{string} is shown highlighted as a description preview', async ({ page }, description: string) => {
  await expectHighlightedPreview(page, 'description', description);
});
