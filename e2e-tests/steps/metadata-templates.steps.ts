/** Steps for metadata templates in the single image view that more than one feature uses. */
import {
  E2E_IMAGE_METADATA_TEMPLATE,
  E2E_LEASE_TEMPLATES,
  E2E_RIGHTS_TEMPLATE,
  E2E_SPECIAL_INSTRUCTIONS_TEMPLATE,
} from '../setup/config.ts';
import { Given, When, expect } from './setup.ts';
import { collectionsRegion, templateCollectionPreview } from './collections/helpers.ts';
import { titlePreview } from './image-title-and-description/image-title-and-description.steps.ts';
import { imageInformation } from './utils/single-image.ts';
import {
  applyMetadataTemplate,
  chooseThatMetadataTemplate,
  configuredMetadataTemplates,
  metadataTemplates,
} from './utils/metadata-templates.ts';

// Templates are baked into Kahuna's config at boot, so a stale stack won't have new ones.
Given('metadata templates are configured', async ({ page }) => {
  const names = (await configuredMetadataTemplates(page)).map(({ templateName }) => templateName);
  const expected = [
    E2E_IMAGE_METADATA_TEMPLATE,
    E2E_SPECIAL_INSTRUCTIONS_TEMPLATE,
    E2E_RIGHTS_TEMPLATE,
    ...E2E_LEASE_TEMPLATES,
  ]
    .map(({ templateName }) => templateName);
  expect(names, 'the configured metadata templates; restart the stack if any are missing').toEqual(
    expect.arrayContaining(expected),
  );
});

When('I select that metadata template', async ({ page, testContext }) => {
  await chooseThatMetadataTemplate(page, testContext);
});

// Waits for the preview the template shows, so later steps act on a selection Kahuna has handled.
Given('I have selected that metadata template', async ({ page, testContext }) => {
  await chooseThatMetadataTemplate(page, testContext);
  const template = (await configuredMetadataTemplates(page)).find(
    ({ templateName }) => templateName === testContext.metadataTemplate,
  );
  const shown = template?.collectionFullPath?.length
    ? templateCollectionPreview(collectionsRegion(imageInformation(page)))
    : titlePreview(page);
  await expect(shown).toBeVisible();
});

Given("a metadata template that changes the image's metadata", async ({ testContext }) => {
  testContext.metadataTemplate = E2E_IMAGE_METADATA_TEMPLATE.templateName;
});

When('I apply the metadata template', async ({ page }) => {
  await applyMetadataTemplate(page);
});

When('I cancel the metadata template', async ({ page }) => {
  await metadataTemplates(page).getByTitle('Close', { exact: true }).click();
});
