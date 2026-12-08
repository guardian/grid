/** Helpers the domain metadata steps share. */
import type { Locator, Page, Response } from '@playwright/test';
import {
  E2E_DOMAIN_METADATA_ALIASES,
  E2E_DOMAIN_METADATA_FIELDS,
  E2E_DOMAIN_METADATA_FIELD_TYPES,
  E2E_SEARCH_FIELD_ALIASES,
  e2eDomainMetadataFieldName,
  e2eDomainMetadataModelName,
} from '../../setup/config.ts';
import type { E2eDomainMetadataFieldType } from '../../setup/config.ts';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import { expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import { imageMetadata as mediaApiMetadata } from '../utils/api/media-api.ts';
import type { MetadataSaves } from '../utils/metadata-saves.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import type { DomainMetadataSpecConfig } from '../utils/test-config.ts';

export type DomainFieldType = E2eDomainMetadataFieldType;
type DomainField = DomainMetadataSpecConfig['fields'][number];
type StoredDomainMetadata = Record<string, Record<string, unknown>>;

/** A field of the model a scenario describes. A field the feature gives no type is a text field. */
export interface DomainFieldDescription {
  label: string;
  type?: DomainFieldType;
  options?: string[];
  allowEditOptions?: boolean;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * Give Kahuna only the model labelled `label`, with `fields`, on every page the scenario opens
 * from now on. Each field must be in E2E_DOMAIN_METADATA_FIELDS, which the metadata editor is
 * configured with at boot, or it would drop what the scenario saves to the field.
 */
export async function configureDomainMetadataModel(
  page: Page,
  testContext: TestContext,
  label: string,
  fields: DomainFieldDescription[],
  description?: string,
): Promise<void> {
  const known = E2E_DOMAIN_METADATA_FIELDS[label] ?? [];
  const model: DomainMetadataSpecConfig = {
    name: e2eDomainMetadataModelName(label),
    label,
    ...(description === undefined ? {} : { description }),
    fields: fields.map(({ label: fieldLabel, type = 'text', options, allowEditOptions = false }) => {
      if (!known.some((field) => field.label === fieldLabel && field.type === type)) {
        throw new Error(
          `Add the ${type} field "${fieldLabel}" of the "${label}" model to E2E_DOMAIN_METADATA_FIELDS ` +
            'in setup/config.ts, then restart the stack',
        );
      }
      return {
        name: e2eDomainMetadataFieldName(fieldLabel, type),
        label: fieldLabel,
        fieldType: E2E_DOMAIN_METADATA_FIELD_TYPES[type],
        ...(type === 'choice' ? { options: options ?? ['Drama', 'Comedy'] } : {}),
        allowEditOptions,
      };
    }),
  };
  testContext.domainMetadata.model = model;
  await setTestClientConfig(page, { domainMetadataSpecs: [model] });
}

/**
 * Give Kahuna the search alias `alias` for the scenario's field labelled `fieldLabel`, or no
 * alias for it when `alias` is undefined. media-api reads its aliases at boot, so `alias` must
 * be one of E2E_DOMAIN_METADATA_ALIASES.
 */
export async function configureSearchAlias(
  page: Page,
  testContext: TestContext,
  fieldLabel: string,
  alias?: string,
): Promise<void> {
  const path = elasticsearchPath(testContext, fieldLabel);
  const configured = E2E_DOMAIN_METADATA_ALIASES.find((fieldAlias) => fieldAlias.alias === alias);
  if (alias !== undefined && configured?.elasticsearchPath !== path) {
    throw new Error(
      `Add the alias "${alias}" for ${path} to E2E_DOMAIN_METADATA_ALIASES in setup/config.ts, then restart the stack`,
    );
  }
  const others = E2E_DOMAIN_METADATA_ALIASES.filter((fieldAlias) => fieldAlias.elasticsearchPath !== path);
  await setTestClientConfig(page, {
    fieldAliases: [...E2E_SEARCH_FIELD_ALIASES, ...others, ...(configured ? [configured] : [])],
  });
}

/** The model an earlier step configured. */
export function domainModel(testContext: TestContext): DomainMetadataSpecConfig {
  const { model } = testContext.domainMetadata;
  if (!model) throw new Error('No domain metadata model was configured by an earlier step');
  return model;
}

/** The field labelled `label` in the model an earlier step configured. */
export function domainField(testContext: TestContext, label: string): DomainField {
  const model = domainModel(testContext);
  const field = model.fields.find((candidate) => candidate.label === label);
  if (!field) throw new Error(`The "${model.label}" model has no "${label}" field`);
  return field;
}

const elasticsearchPath = (testContext: TestContext, fieldLabel: string): string =>
  `metadata.domainMetadata.${domainModel(testContext).name}.${domainField(testContext, fieldLabel).name}`;

// ---------------------------------------------------------------------------
// Stored values
// ---------------------------------------------------------------------------

/**
 * A `seedImage` override giving the scenario's fields the `values` keyed by label, leaving out
 * any that are undefined. Number fields are stored as numbers, as Kahuna saves them.
 */
export function overrideDomainMetadata(
  testContext: TestContext,
  values: Record<string, string | undefined>,
): Partial<ImageSource> {
  const stored = Object.fromEntries(
    Object.entries(values)
      .filter((entry): entry is [string, string] => entry[1] !== undefined)
      .map(([label, value]) => {
        const field = domainField(testContext, label);
        return [field.name, field.fieldType === 'integer' ? Number(value) : value];
      }),
  );
  if (Object.keys(stored).length === 0) return { metadata: { domainMetadata: undefined } };
  return { metadata: { domainMetadata: { [domainModel(testContext).name]: stored } } };
}

/** The field's value in `domainMetadata`, as text, or undefined when it has none (as Kahuna reads it). */
export function readValue(domainMetadata: unknown, testContext: TestContext, label: string): string | undefined {
  const value = (domainMetadata as StoredDomainMetadata | undefined)?.[domainModel(testContext).name]?.[
    domainField(testContext, label).name
  ];
  return value === undefined || value === null || value === '' ? undefined : String(value);
}

/**
 * Wait for media-api to serve the image with `expected` as the field's value, or with no value
 * when `expected` is undefined, once thrall has indexed the save.
 */
export async function expectStoredDomainValue(
  page: Page,
  testContext: TestContext,
  imageId: string,
  label: string,
  expected: string | undefined,
): Promise<void> {
  await expect(async () => {
    const { domainMetadata } = await mediaApiMetadata(page, imageId);
    expect(readValue(domainMetadata, testContext, label)).toBe(expected);
  }, `the stored "${label}" value of image ${imageId}`).toPass();
}

/**
 * Check a metadata save the metadata editor accepted kept the field's value, or cleared it when
 * `cleared`, and return the saved value. The metadata editor silently drops fields missing from
 * its config, as they are when the stack started before the field was added to
 * E2E_DOMAIN_METADATA_FIELDS.
 */
export async function expectSaveKeptDomainValue(
  response: Response,
  testContext: TestContext,
  label: string,
  cleared = false,
): Promise<string | undefined> {
  expect(response.ok(), `saving the "${label}" field`).toBeTruthy();
  const { data } = (await response.json()) as { data?: { domainMetadata?: unknown } };
  const saved = readValue(data?.domainMetadata, testContext, label);
  if (cleared) {
    expect(saved, `the saved "${label}" value`).toBeUndefined();
  } else {
    expect(saved, `the saved "${label}" value; restart the stack if the metadata editor dropped it`).toBeDefined();
  }
  return saved;
}

// ---------------------------------------------------------------------------
// Locators
// ---------------------------------------------------------------------------

const toggleName = (modelLabel: string, action: 'Show' | 'Hide' | 'Show|Hide') =>
  new RegExp(`^(${action}) ${escapeRegExp(modelLabel)} domain metadata section$`);

/**
 * The section for the model labelled `modelLabel`, in the single image view or the info panel.
 * Every section is a "Domain metadata" region, so one is found by its show/hide button.
 */
export const domainMetadataSection = (page: Page, modelLabel: string): Locator =>
  page
    .getByRole('region', { name: 'Domain metadata', exact: true })
    .filter({ has: page.getByRole('button', { name: toggleName(modelLabel, 'Show|Hide') }) });

/** The button that shows the section when it is collapsed. */
export const showSectionButton = (page: Page, modelLabel: string): Locator =>
  domainMetadataSection(page, modelLabel).getByRole('button', { name: toggleName(modelLabel, 'Show') });

/** The button that collapses the section when it is shown. */
export const hideSectionButton = (page: Page, modelLabel: string): Locator =>
  domainMetadataSection(page, modelLabel).getByRole('button', { name: toggleName(modelLabel, 'Hide') });

/** Show the section, and wait for it to be shown. */
export async function showSection(page: Page, modelLabel: string): Promise<void> {
  await showSectionButton(page, modelLabel).click();
  await expect(hideSectionButton(page, modelLabel)).toBeVisible();
}

/** Collapse the section, and wait for it to be collapsed. */
export async function hideSection(page: Page, modelLabel: string): Promise<void> {
  await hideSectionButton(page, modelLabel).click();
  await expect(showSectionButton(page, modelLabel)).toBeVisible();
}

/** The heading of the field labelled `fieldLabel` in the section, when it is shown. */
export const domainFieldHeading = (page: Page, modelLabel: string, fieldLabel: string): Locator =>
  domainMetadataSection(page, modelLabel)
    .getByRole('term')
    .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(fieldLabel)}\\s*$`) });

/** The field's value: the <dd> after its heading, as Kahuna doesn't associate the two. */
export const domainFieldValue = (page: Page, modelLabel: string, fieldLabel: string): Locator =>
  domainFieldHeading(page, modelLabel, fieldLabel).locator('xpath=following-sibling::dd[1]');

/** The ✎ button that starts editing the field. */
export const domainEditButton = (page: Page, modelLabel: string, fieldLabel: string): Locator =>
  domainFieldValue(page, modelLabel, fieldLabel).getByRole('button', { name: '✎', exact: true, includeHidden: true });

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

/** The value of the field labelled `fieldLabel` in the model an earlier step configured. */
export const fieldValue = (page: Page, testContext: TestContext, fieldLabel: string): Locator =>
  domainFieldValue(page, domainModel(testContext).label, fieldLabel);

/** The text box, number box or drop-down list the field is edited with, once its editor is open. */
export const editor = (page: Page, testContext: TestContext, fieldLabel: string): Locator => {
  const value = fieldValue(page, testContext, fieldLabel);
  return value.getByRole('textbox').or(value.getByRole('spinbutton')).or(value.getByRole('combobox'));
};

/** gr-radio-list hides each edit option's radio and shows its label, which holds a minimal and full copy. */
export const editOption = (page: Page, testContext: TestContext, fieldLabel: string, option: string): Locator =>
  fieldValue(page, testContext, fieldLabel).getByRole('radio', { name: option, includeHidden: true });

/** The label shown, and clicked, for an edit option. */
export const editOptionLabel = (page: Page, testContext: TestContext, fieldLabel: string, option: string): Locator =>
  fieldValue(page, testContext, fieldLabel).locator('gr-radio-list label').filter({ hasText: option });

/** Open the field's editor, and wait for it to open. */
export async function openEditor(page: Page, testContext: TestContext, fieldLabel: string): Promise<void> {
  const model = domainModel(testContext).label;
  await domainFieldValue(page, model, fieldLabel).hover();
  await domainEditButton(page, model, fieldLabel).click();
  await expect(editor(page, testContext, fieldLabel)).toBeVisible();
}

/** Type `value` into the field's open editor. */
export async function fillEditor(page: Page, testContext: TestContext, fieldLabel: string, value: string): Promise<void> {
  const input = editor(page, testContext, fieldLabel);
  await expect(async () => {
    await input.fill(value);
    await expect(input).toHaveValue(value, { timeout: 1_000 });
  }).toPass();
}

/** The images an earlier step selected, or else the one it seeded. */
export function imageIds(testContext: TestContext): string[] {
  if (testContext.selectedImages?.length) return testContext.selectedImages;
  if (testContext.imageId) return [testContext.imageId];
  throw new Error('No image was seeded by an earlier step');
}

/**
 * Save the field's open editor, and wait for the metadata editor to answer each image's save as
 * the scenario set it up to. An accepted save must have kept the value, or cleared it when `clearing`.
 */
export async function save(
  page: Page,
  testContext: TestContext,
  metadataSaves: MetadataSaves,
  fieldLabel: string,
  clearing = false,
): Promise<void> {
  await fieldValue(page, testContext, fieldLabel).getByRole('button', { name: 'Save' }).click();
  for (const id of imageIds(testContext)) {
    const response = await metadataSaves.expectAnswered(id);
    if (response) await expectSaveKeptDomainValue(response, testContext, fieldLabel, clearing);
  }
}
