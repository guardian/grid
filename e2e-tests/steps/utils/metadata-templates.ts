import type { Locator, Page, Response } from '@playwright/test';
import { KAHUNA_APP_URL, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import type { MetadataTemplateConfig } from './test-config.ts';

/** The template last chosen in each page's single image view, for applying it. */
const chosenTemplates = new WeakMap<Page, string>();

export const metadataTemplates = (page: Page) =>
  page.getByRole('region', { name: 'Metadata templates', exact: true });

/**
 * The metadata template select in `scope`: the single image view's "Metadata templates" region
 * for a page, or an upload's own select for an upload job.
 */
export const metadataTemplateSelect = (scope: Page | Locator) =>
  ('page' in scope ? scope : metadataTemplates(scope)).getByRole('combobox', { name: 'Metadata template' });

/** Templates are baked into Kahuna's config at boot, so a stale stack won't list a new one. */
export async function expectMetadataTemplate(scope: Page | Locator, templateName: string): Promise<void> {
  await expect(
    metadataTemplateSelect(scope).getByRole('option', { name: templateName, exact: true }),
    `restart the stack if the "${templateName}" template is missing`,
  ).toHaveCount(1);
}

/**
 * Select `templateName` in `scope` (see metadataTemplateSelect). Kahuna applies a template's
 * selection once it has fetched the collections tree, which it fetches only once per page
 * load. The single image view fetches it on the first selection, so waiting for that response
 * means what the selection changes is checked after the selection has been handled. The
 * upload page fetches it as it loads, so a selection there is handled straight away.
 */
export async function chooseMetadataTemplate(scope: Page | Locator, templateName: string): Promise<void> {
  const select = metadataTemplateSelect(scope);
  if ('page' in scope) {
    await select.selectOption({ label: templateName });
    return;
  }
  chosenTemplates.set(scope, templateName);
  const [collections] = await Promise.all([
    scope.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.hostname.startsWith('media-collections.') && url.pathname === '/collections';
    }),
    select.selectOption({ label: templateName }),
  ]);
  expect(collections.ok(), 'fetching collections for the metadata template').toBeTruthy();
}

/** Select the template an earlier `Given` chose (`testContext.metadataTemplate`) in the single image view. */
export async function chooseThatMetadataTemplate(page: Page, testContext: TestContext): Promise<void> {
  expect(testContext.metadataTemplate, 'no metadata template was chosen by an earlier step').toBeDefined();
  await expectMetadataTemplate(page, testContext.metadataTemplate!);
  await chooseMetadataTemplate(page, testContext.metadataTemplate!);
}

/**
 * The metadata templates Kahuna was configured with when the stack booted. Reads them from the
 * open Kahuna page, or from the page Kahuna serves when none is open yet.
 */
export async function configuredMetadataTemplates(page: Page): Promise<MetadataTemplateConfig[]> {
  if (new URL(page.url()).origin === KAHUNA_APP_URL) {
    return page.evaluate(() => window._clientConfig.metadataTemplates);
  }
  const response = await page.request.get(KAHUNA_APP_URL);
  expect(response.ok(), 'fetching Kahuna for its client config').toBeTruthy();
  // Kahuna's page template writes the templates as JSON on a single line of `_clientConfig`.
  const json = (await response.text()).match(/^\s*metadataTemplates: (.*),$/m)?.[1];
  if (!json) throw new Error('Kahuna served no metadataTemplates in its client config');
  return JSON.parse(json) as MetadataTemplateConfig[];
}

/**
 * Apply the template chosen in the single image view, and check the metadata editor accepted
 * each save the template makes. Kahuna closes the template whether or not applying succeeds,
 * so the saves are the only sign that it did.
 */
export async function applyMetadataTemplate(page: Page): Promise<void> {
  const templateName = chosenTemplates.get(page);
  if (!templateName) throw new Error('No metadata template was chosen by an earlier step');
  const template = (await configuredMetadataTemplates(page)).find((t) => t.templateName === templateName);
  if (!template) throw new Error(`The "${templateName}" metadata template is not configured`);

  const imageId = new URL(page.url()).pathname.match(/^\/images\/([^/]+)/)?.[1];
  if (!imageId) throw new Error(`Templates are applied in the single image view, not ${page.url()}`);

  const saves = [
    ...(template.metadataFields.length > 0 ? [{ what: 'metadata', path: `/metadata/${imageId}/metadata` }] : []),
    ...(template.usageRights ? [{ what: 'rights', path: `/metadata/${imageId}/usage-rights` }] : []),
  ];
  const isSave = (path: string) => (response: Response) =>
    response.request().method() === 'PUT' && new URL(response.url()).pathname === path;
  const [responses] = await Promise.all([
    Promise.all(saves.map(({ path }) => page.waitForResponse(isSave(path)))),
    metadataTemplates(page).getByTitle('Apply template', { exact: true }).click(),
  ]);
  for (const [index, response] of responses.entries()) {
    expect(response.ok(), `applying the template's ${saves[index].what}: ${await response.text()}`).toBeTruthy();
  }
}
