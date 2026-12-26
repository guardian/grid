import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';

const batches = new WeakMap<Page, { id: string; rows: Locator }>();

function uploadedBatch(page: Page) {
  const batch = batches.get(page);
  if (!batch) throw new Error('An earlier step must upload the Kupua batch first');
  return batch;
}

export const kupuaUploadRows = (page: Page) => uploadedBatch(page).rows;

export async function waitForSingleUploadAuthority(job: Locator, addKeyword: Locator) {
  const page = job.page();
  const selectedBatch = page.getByRole('combobox', { name: 'Upload batch', exact: true });
  await expect(selectedBatch).toHaveValue(uploadedBatch(page).id);
  await expect(selectedBatch.locator('option:checked')).toHaveText(/ \/ 1 image$/);
  // A pending grant can render a disabled Add button before the row becomes editable.
  await expect(addKeyword).toBeEnabled();
}

export async function uploadKupuaImages(page: Page, paths: string[]): Promise<string[]> {
  batches.delete(page);
  const ids = await Promise.all(paths.map(async path => createHash('sha1').update(await readFile(path)).digest('hex')));
  if (!ids.length || new Set(ids).size !== ids.length) {
    throw new Error('A Kupua upload needs distinct fixture images');
  }

  const previousBatch = new URL(page.url()).searchParams.get('batch');
  await Promise.all([
    page.waitForURL(url => {
      const batch = url.searchParams.get('batch');
      return /\/upload$/.test(url.pathname) && !!batch && batch !== previousBatch;
    }),
    page.locator('input[type="file"][aria-label="Upload files"]').setInputFiles(paths),
  ]);
  const id = new URL(page.url()).searchParams.get('batch');
  if (!id || id === previousBatch) throw new Error('The submitted Kupua batch is no longer addressed');

  // Other uploads share the virtual list. Only count the submitted files in the newly addressed batch.
  const rows = page.locator(ids.map(id => `[data-measured-cell][data-image-id="${id}"]`).join(', '))
    .filter({ has: page.getByRole('textbox', { name: 'Description', exact: true }) });
  await expect(rows).toHaveCount(paths.length);
  const orderedIds = await rows.evaluateAll(elements => elements.map(element => element.getAttribute('data-image-id')!));
  batches.set(page, { id, rows });
  return orderedIds;
}
