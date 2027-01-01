import { expect } from '../../../e2e-tests/steps/setup.ts';
import { expectStoredMetadata } from '../../../e2e-tests/steps/image-metadata/helpers.ts';
import type { MetadataField } from '../../../e2e-tests/steps/image-metadata/helpers.ts';
import { keywordsRegion } from '../../../e2e-tests/steps/keywords/helpers.ts';
import { infoPanel, selectedImageIds } from '../../../e2e-tests/steps/utils/search-selection.ts';
import { Then, When } from '../lib/bdd.ts';
import { waitForMetadataAuthority } from '../lib/panel.ts';
import { applyPillToAll, editablePill, pillField, removePill } from '../lib/pills.ts';

Then('I cannot add or remove keywords', async ({ page, testContext }) => {
  await waitForMetadataAuthority(page, testContext.imageId ? [testContext.imageId] : []);
  const field = keywordsRegion(page);
  await expect(field.locator('[data-search-pill]').first()).toBeVisible();
  await expect(field.getByRole('button', { name: 'Add keyword', exact: true, includeHidden: true })).toHaveCount(0);
  await expect(field.getByRole('button', { name: /^Remove /, includeHidden: true })).toHaveCount(0);
});

When('I remove the keyword {string} from all selected images in the info panel', async ({ page }, keyword: string) => {
  await removePill(pillField(infoPanel(page), 'Keywords'), keyword, true).click();
});

Then('{string} is shown as applying to all of the selection', async ({ page }, value: string) => {
  const panel = infoPanel(page);
  const pill = editablePill(panel, value);
  await expect(pill).toHaveAttribute('data-coverage', 'all');
  await expect(removePill(panel, value, true)).toBeVisible();
  await expect(applyPillToAll(panel, value)).toHaveCount(0);
});

Then('neither image has the {metadataField} {string}', async ({ page, testContext }, field: MetadataField, value: string) => {
  const [key] = field.keys;
  for (const id of selectedImageIds(testContext)) {
    await expectStoredMetadata(page, id, `the ${field.name} of ${id}`, metadata => {
      if (field.list) expect(metadata[key] ?? []).not.toContain(value);
      else expect(metadata[key]).not.toBe(value);
    });
  }
  if (field.list) {
    const label = ({ person: 'People', keyword: 'Keywords' } as Record<string, string>)[field.name];
    if (!label) throw new Error(`Unsupported list field: ${field.name}`);
    const region = pillField(infoPanel(page), label);
    await expect(region).toBeVisible();
    await expect(region.locator('[data-search-pill]').and(region.getByText(value, { exact: true }))).toHaveCount(0);
  }
});