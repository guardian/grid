import type { Locator, Page, Response } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import { DOMAIN } from '../../setup/constants.ts';
import { E2E_IMAGE_METADATA_TEMPLATE } from '../../setup/config.ts';
import { Given, When, Then, KAHUNA_APP_URL, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import { seedTheImage } from '../image-metadata/helpers.ts';
import { chooseThatMetadataTemplate } from '../utils/metadata-templates.ts';
import { seedForSelection, selectImages, selectedImageIds } from '../utils/search-selection.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import {
  configureDomainMetadataModel, configureSearchAlias, domainEditButton, domainField,
  domainFieldHeading, domainFieldValue, domainMetadataWith, domainModel, domainSection,
  expectStoredDomainValue, hideSection, hideSectionButton, readValue, showSection, showSectionButton,
} from './helpers.ts';
import type { DomainFieldType } from './helpers.ts';

defineParameterType({
  name: 'domainFieldType',
  regexp: /text|date|number|choice/,
  transformer: (type): DomainFieldType => {
    if (type === 'text' || type === 'date' || type === 'number' || type === 'choice') return type;
    throw new Error(`Unknown domain metadata field type: ${type}`);
  },
});

Given('a domain metadata model {string} is configured', async ({ page, testContext }, model: string) => {
  await configureDomainMetadataModel(page, testContext, model, [{ label: 'Producer' }]);
});

Given('a domain metadata model {string} with no fields is configured', async ({ page, testContext }, model: string) => {
  await configureDomainMetadataModel(page, testContext, model, []);
});

Given(
  'a domain metadata model {string} with a field {string} is configured',
  async ({ page, testContext }, model: string, field: string) => {
    await configureDomainMetadataModel(page, testContext, model, [{ label: field }]);
  },
);

Given(
  'a domain metadata model {string} with the fields {string} and {string} is configured',
  async ({ page, testContext }, model: string, first: string, second: string) => {
    await configureDomainMetadataModel(page, testContext, model, [{ label: first }, { label: second }]);
  },
);

Given(
  'a domain metadata model {string} with the description {string} and a field {string} is configured',
  async ({ page, testContext }, model: string, description: string, field: string) => {
    await configureDomainMetadataModel(page, testContext, model, [{ label: field }], description);
  },
);

Given(
  'a domain metadata model {string} with a {domainFieldType} field {string} is configured',
  async ({ page, testContext }, model: string, type: DomainFieldType, field: string) => {
    await configureDomainMetadataModel(page, testContext, model, [{ label: field, type }]);
  },
);

Given(
  'a domain metadata model {string} with a choice field {string} and the options {string} and {string} is configured',
  async ({ page, testContext }, model: string, field: string, first: string, second: string) => {
    await configureDomainMetadataModel(page, testContext, model, [{ label: field, type: 'choice', options: [first, second] }]);
  },
);

Given(
  'a domain metadata model {string} with a text field {string} that allows edit options is configured',
  async ({ page, testContext }, model: string, field: string) => {
    await configureDomainMetadataModel(page, testContext, model, [{ label: field, allowEditOptions: true }]);
  },
);

Given('no search alias is configured for the {string} field', async ({ page, testContext }, field: string) => {
  await configureSearchAlias(page, testContext, field);
});

Given('the search alias {string} is configured for the {string} field', async ({ page, testContext }, alias: string, field: string) => {
  await configureSearchAlias(page, testContext, field, alias);
});

Given('the image has no {string} metadata', async ({ seedImage, testContext }, model: string) => {
  expect(domainModel(testContext).label).toBe(model);
  await seedTheImage({ seedImage, testContext }, domainMetadataWith(testContext, {}));
});

Given('the image has no {string} value', async ({ seedImage, testContext }, field: string) => {
  domainField(testContext, field);
  await seedTheImage({ seedImage, testContext }, domainMetadataWith(testContext, {}));
});

Given('the image has the {string} value {string}', async ({ seedImage, testContext }, field: string, value: string) => {
  await seedTheImage({ seedImage, testContext }, domainMetadataWith(testContext, { [field]: value }));
});

Given(
  'the image has the {string} value {string} and no {string} value',
  async ({ seedImage, testContext }, field: string, value: string, emptyField: string) => {
    domainField(testContext, emptyField);
    await seedTheImage({ seedImage, testContext }, domainMetadataWith(testContext, { [field]: value }));
  },
);

Given(
  '{int} images with the {string} values {string} and {string} are shown in search results',
  async ({ page, seedImage, testContext }, count: number, field: string, first: string, second: string) => {
    expect(count).toBe(2);
    await seedForSelection({ page, seedImage, testContext }, [first, second].map(value => domainMetadataWith(testContext, { [field]: value })));
  },
);

Given(
  '{int} images with the {string} values {string}, {string} and none are shown in search results',
  async ({ page, seedImage, testContext }, count: number, field: string, first: string, second: string) => {
    expect(count).toBe(3);
    await seedForSelection({ page, seedImage, testContext }, [first, second, undefined].map(value => domainMetadataWith(testContext, { [field]: value })));
  },
);

Given('I have selected all {int} images', async ({ page, testContext }, count: number) => {
  const ids = selectedImageIds(testContext);
  expect(ids).toHaveLength(count);
  await selectImages(page, ids);
});

Given(
  'an image with the {string} value {string} is shown in search results for {string}',
  async ({ page, seedImage, testContext }, field: string, value: string, query: string) => {
    const overrides = domainMetadataWith(testContext, { [field]: value });
    const id = await seedImage(PLAIN_IMAGE._source, {
      ...overrides,
      metadata: { ...overrides.metadata, title: query },
      uploadTime: new Date().toISOString(),
    });
    testContext.selectedImages = [id];
    await page.goto(`${KAHUNA_APP_URL}/search?query=${encodeURIComponent(query)}&nonFree=true`);
    const card = page.getByRole('main', { name: 'Image search results' })
      .getByRole('listitem')
      .filter({ has: page.getByRole('img') })
      .filter({ has: page.locator(`a[href="/images/${id}"]`) });
    await expect(card).toBeVisible();
  },
);

Given("a metadata template that changes the image's metadata", async ({ testContext }) => {
  testContext.metadataTemplate = E2E_IMAGE_METADATA_TEMPLATE.templateName;
});

Given('I have selected that metadata template, which locks domain metadata editing', async ({ page, testContext }) => {
  await chooseThatMetadataTemplate(page, testContext);
  await expect(domainEditButton(page, domainModel(testContext).label, 'Producer')).toHaveCount(0);
});

Given('saving metadata will fail', async ({ page, testContext }) => {
  testContext.domainMetadata.savingFails = true;
  await page.route(`https://media-metadata.${DOMAIN}/metadata/*/metadata`, async route => {
    if (route.request().method() === 'PUT') {
      await route.fulfill({ status: 500, body: 'Simulated metadata save failure' });
    } else {
      await route.continue();
    }
  });
});

When('I( have) show(n) the {string} section', async ({ page }, model: string) => {
  await showSection(page, model);
});

When('I hide the {string} section', async ({ page }, model: string) => {
  await hideSection(page, model);
});

When('I reload the page', async ({ page }) => {
  await page.reload();
});

Then('the {string} section is collapsed', async ({ page }, model: string) => {
  await expect(showSectionButton(page, model)).toBeVisible();
});

Then('I do not see the {string} section', async ({ page }, model: string) => {
  await expect(page.getByRole('region', { name: 'Image metadata', exact: true }).or(
    page.getByRole('region', { name: 'Matched image search results' }),
  ).first()).toBeVisible();
  await expect(domainSection(page, model)).toHaveCount(0);
});

Then('the {string} domain metadata field shows {string}', async ({ page, testContext }, field: string, text: string) => {
  await expect(domainFieldValue(page, domainModel(testContext).label, field)).toHaveText(text, { useInnerText: true });
});

Then('I see the {string} domain metadata field', async ({ page, testContext }, field: string) => {
  await expect(domainFieldHeading(page, domainModel(testContext).label, field)).toBeVisible();
});

Then('I do not see the {string} domain metadata field', async ({ page, testContext }, field: string) => {
  const model = domainModel(testContext).label;
  await expect(hideSectionButton(page, model)).toBeVisible();
  await expect(domainFieldHeading(page, model, field)).toHaveCount(0);
});

Then('I see {string} in the {string} section', async ({ page }, text: string, model: string) => {
  await expect(domainSection(page, model)).toContainText(text);
});

Then(/^I (see|do not see) an edit button for the "([^"]+)" field$/, async ({ page, testContext }, action: string, field: string) => {
  const model = domainModel(testContext).label;
  await expect(hideSectionButton(page, model)).toBeVisible();
  if (action === 'see') {
    await domainFieldValue(page, model, field).hover();
    await expect(domainEditButton(page, model, field)).toBeVisible();
  } else {
    await expect(domainEditButton(page, model, field)).toHaveCount(0);
  }
});

Then('{string} is not a search link', async ({ page, testContext }, value: string) => {
  const section = domainSection(page, domainModel(testContext).label);
  await expect(section.getByText(value, { exact: true })).toBeVisible();
  await expect(section.getByRole('link').filter({ hasText: value })).toHaveCount(0);
});

When(/^I (?:(shift|alt)-)?click "([^"]+)"$/, async ({ page, testContext }, modifier: string | undefined, value: string) => {
  const modifiers = modifier === 'shift' ? ['Shift' as const] : modifier === 'alt' ? ['Alt' as const] : [];
  await domainSection(page, domainModel(testContext).label).getByRole('link').filter({ hasText: value }).click({ modifiers });
});

const fieldValue = (page: Page, context: TestContext, field: string): Locator =>
  domainFieldValue(page, domainModel(context).label, field);

const editor = (page: Page, context: TestContext, field: string): Locator =>
  fieldValue(page, context, field).locator('input:not([type=radio]), select');

async function openEditor(page: Page, context: TestContext, field: string): Promise<void> {
  const model = domainModel(context).label;
  await domainFieldValue(page, model, field).hover();
  await domainEditButton(page, model, field).click();
  await expect(editor(page, context, field)).toBeVisible();
}

async function fillEditor(page: Page, context: TestContext, field: string, value: string): Promise<void> {
  const input = editor(page, context, field);
  await expect(async () => {
    await input.fill(value);
    await expect(input).toHaveValue(value, { timeout: 1_000 });
  }).toPass();
}

const saveResponse = (id: string) => (response: Response): boolean => {
  const url = new URL(response.url());
  return response.request().method() === 'PUT' &&
    url.hostname === `media-metadata.${DOMAIN}` && url.pathname === `/metadata/${id}/metadata`;
};

function imageIds(context: TestContext): string[] {
  if (context.selectedImages?.length) return context.selectedImages;
  if (context.imageId) return [context.imageId];
  throw new Error('No image was seeded by an earlier step');
}

async function save(page: Page, context: TestContext, field: string, clearing = false): Promise<void> {
  const ids = imageIds(context);
  const [responses] = await Promise.all([
    Promise.all(ids.map(id => page.waitForResponse(saveResponse(id)))),
    fieldValue(page, context, field).getByRole('button', { name: 'Save' }).click(),
  ]);
  if (context.domainMetadata.savingFails) {
    for (const response of responses) expect(response.status()).toBe(500);
    return;
  }
  for (const [index, response] of responses.entries()) {
    expect(response.ok(), `saving ${response.url()}: ${await response.text()}`).toBeTruthy();
    const body: { data?: { domainMetadata?: unknown } } = await response.json();
    const saved = readValue(body.data?.domainMetadata, context, field);
    if (clearing) {
      expect(saved).toBeUndefined();
    } else {
      expect(saved, `the saved "${field}" value; restart the stack if metadata-editor dropped it`).toBeDefined();
    }
    await expectStoredDomainValue(page, context, ids[index], field, saved);
  }
}

When('I start editing the {string} field', async ({ page, testContext }, field: string) => {
  await openEditor(page, testContext, field);
});

Then(/^the "([^"]+)" field is being edited with a (text box|date and time picker|number box|drop-down list)$/, async ({ page, testContext }, field: string, kind: string) => {
  const input = editor(page, testContext, field);
  await expect(input).toBeVisible();
  if (kind === 'drop-down list') {
    await expect(input).toHaveJSProperty('tagName', 'SELECT');
  } else {
    const type = kind === 'text box' ? 'text' : kind === 'number box' ? 'number' : 'datetime-local';
    await expect(input).toHaveAttribute('type', type);
  }
});

When('I set the {string} field to {string} and save', async ({ page, testContext }, field: string, value: string) => {
  await openEditor(page, testContext, field);
  await fillEditor(page, testContext, field, value);
  if (domainField(testContext, field).fieldType === 'integer' && Number(value) < 0) {
    await fieldValue(page, testContext, field).getByRole('button', { name: 'Save' }).click();
  } else {
    await save(page, testContext, field);
  }
});

When('I change the {string} field to {string} and cancel', async ({ page, testContext, metadataSaves }, field: string, value: string) => {
  await openEditor(page, testContext, field);
  await fillEditor(page, testContext, field, value);
  await fieldValue(page, testContext, field).getByRole('button', { name: 'Cancel' }).click();
  await expect(editor(page, testContext, field)).toBeHidden();
  metadataSaves.expectNone();
});

Then(/^the "([^"]+)" field is (still|no longer) being edited$/, async ({ page, testContext }, field: string, state: string) => {
  if (state === 'still') await expect(editor(page, testContext, field)).toBeVisible();
  else await expect(editor(page, testContext, field)).toBeHidden();
});

Then('no {string} value was saved on the image', async ({ page, testContext, metadataSaves }, field: string) => {
  metadataSaves.expectNone();
  const [id] = imageIds(testContext);
  await expectStoredDomainValue(page, testContext, id, field, undefined);
});

Then('the image still has the {string} value {string} after a reload', async ({ page, testContext }, field: string, shown: string) => {
  await page.reload();
  await expect(fieldValue(page, testContext, field)).toHaveText(shown, { useInnerText: true });
});

Then('I see {string}', async ({ page, testContext }, text: string) => {
  await expect(domainSection(page, domainModel(testContext).label).getByText(text, { exact: true })).toBeVisible();
});

Then('the {string} choices are {string} and {string}', async ({ page, testContext }, field: string, first: string, second: string) => {
  await expect(editor(page, testContext, field).locator('option')).toHaveText([first, second]);
});

When('I choose the blank {string} option and save', async ({ page, testContext }, field: string) => {
  await openEditor(page, testContext, field);
  await editor(page, testContext, field).selectOption({ label: '' });
  await save(page, testContext, field, true);
});

Then('{string} and {string} buttons are shown', async ({ page, testContext }, first: string, second: string) => {
  const section = domainSection(page, domainModel(testContext).label);
  await expect(section.getByRole('button', { name: first })).toBeVisible();
  await expect(section.getByRole('button', { name: second })).toBeVisible();
});

Then(
  /^I (see|do not see) the "([^"]+)", "([^"]+)" and "([^"]+)" options for the "([^"]+)" field$/,
  async ({ page, testContext }, see: string, first: string, second: string, third: string, field: string) => {
    for (const option of [first, second, third]) {
      const label = fieldValue(page, testContext, field).locator('gr-radio-list label').filter({ hasText: option });
      if (see === 'see') await expect(label).toBeVisible();
      else await expect(label).toHaveCount(0);
    }
  },
);

When(/^I save "([^"]+)" to the "([^"]+)" field (?:using "([^"]+)"|without choosing an edit option)$/, async ({ page, testContext }, value: string, field: string, option: string | undefined) => {
  await openEditor(page, testContext, field);
  await fillEditor(page, testContext, field, value);
  if (option) {
    await fieldValue(page, testContext, field).locator('gr-radio-list label').filter({ hasText: option }).click();
  }
  await save(page, testContext, field);
});

Then('both images have the {string} value {string}', async ({ page, testContext }, field: string, value: string) => {
  const ids = selectedImageIds(testContext);
  expect(ids).toHaveLength(2);
  for (const id of ids) await expectStoredDomainValue(page, testContext, id, field, value);
});

Then('the images have the {string} values {string}, {string} and {string}', async ({ page, testContext }, field: string, first: string, second: string, third: string) => {
  const ids = selectedImageIds(testContext);
  expect(ids).toHaveLength(3);
  for (const [index, value] of [first, second, third].entries()) {
    await expectStoredDomainValue(page, testContext, ids[index], field, value);
  }
});
