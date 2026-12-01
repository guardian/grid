/** Steps for previewing a metadata template's values in the "Image metadata" section. */
import { E2E_IMAGE_METADATA_TEMPLATE } from '../../setup/config.ts';
import { Given, Then, When, expect } from '../setup.ts';
import { chooseMetadataTemplate } from '../utils/metadata-templates.ts';
import { openSeededImage } from '../utils/single-image.ts';
import { editorInput, metadataWith, seedTheImage } from './helpers.ts';
import type { MetadataField } from './helpers.ts';

// Templates are baked into Kahuna's config at boot (see setup/config.ts), so this checks the
// feature's template is the one the stack was configured with.
Given(
  'a metadata template that sets the {metadataField} to {string} is configured',
  async ({ testContext }, field: MetadataField, value: string) => {
    const { templateName, fields } = E2E_IMAGE_METADATA_TEMPLATE;
    expect(fields, `the fields the "${templateName}" template sets`).toContainEqual({ name: field.keys[0], value });
    testContext.imageMetadata.templateName = templateName;
  },
);

Given(
  'I( have) open(ed) the single image view of an image with a different {metadataField}',
  async ({ page, seedImage, testContext }, field: MetadataField) => {
    await seedTheImage({ seedImage, testContext }, { metadata: metadataWith(field, `E2E original ${field.name}`) });
    await openSeededImage(page, testContext);
  },
);

When('I( have) choose/chosen that metadata template', async ({ page, testContext }) => {
  const { templateName } = testContext.imageMetadata;
  expect(templateName, 'no metadata template was configured by an earlier step').toBeDefined();
  await chooseMetadataTemplate(page, templateName!);
});

Then(
  'the {metadataField} is previewed as {string} and can be adjusted',
  async ({ page }, field: MetadataField, value: string) => {
    const input = editorInput(page, field.label!);
    await expect(input).toHaveValue(value);
    await expect(input).toBeEditable();
  },
);
