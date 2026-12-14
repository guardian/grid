/** Steps for previewing a metadata template's values in the "Image metadata" section. */
import type { DataTable } from 'playwright-bdd';
import { E2E_IMAGE_METADATA_TEMPLATE } from '../../setup/config.ts';
import { Given, Then, When, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import { chooseMetadataTemplate } from '../utils/metadata-templates.ts';
import { openSeededImage } from '../utils/single-image.ts';
import { editorInput, fieldNamed, metadataWith, seedTheImage } from './helpers.ts';
import type { MetadataField } from './helpers.ts';

// Templates are baked into Kahuna's config at boot (see setup/config.ts), so these check the
// feature's template is the one the stack was configured with.
function configureTemplate(testContext: TestContext, values: [MetadataField, string][]): void {
  const { templateName, fields } = E2E_IMAGE_METADATA_TEMPLATE;
  for (const [field, value] of values) {
    expect(fields, `the fields the "${templateName}" template sets`).toContainEqual({ name: field.keys[0], value });
  }
  testContext.imageMetadata.templateName = templateName;
}

Given(
  'a metadata template that sets the {metadataField} to {string} is configured',
  async ({ testContext }, field: MetadataField, value: string) => {
    configureTemplate(testContext, [[field, value]]);
  },
);

// One row per field, e.g. `| credit | The Guardian |`.
Given('a metadata template that sets these values is configured:', async ({ testContext }, table: DataTable) => {
  configureTemplate(testContext, table.raw().map(([name, value]) => [fieldNamed(name), value]));
});

Given(
  'I( have) open(ed) the single image view of an image with a different {metadataFields}',
  async ({ page, seedImage, testContext }, fields: MetadataField[]) => {
    const metadata = Object.assign({}, ...fields.map((field) => metadataWith(field, `E2E original ${field.name}`)));
    await seedTheImage({ seedImage, testContext }, { metadata });
    await openSeededImage(page, testContext);
  },
);

When('I( have) choose/chosen that metadata template', async ({ page, testContext }) => {
  const { templateName } = testContext.imageMetadata;
  expect(templateName, 'no metadata template was configured by an earlier step').toBeDefined();
  await chooseMetadataTemplate(page, templateName!);
});

// One row per field, by its heading, e.g. `| Credit | The Guardian |`.
Then('these values are previewed and can be adjusted:', async ({ page }, table: DataTable) => {
  for (const [label, value] of table.raw()) {
    const input = editorInput(page, label);
    await expect.soft(input, `the "${label}" preview`).toHaveValue(value);
    await expect.soft(input, `the "${label}" preview`).toBeEditable();
  }
});
