import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../../../e2e-tests/steps/setup.ts';
import type { Dialogs } from '../../../../../e2e-tests/steps/utils/dialogs.ts';
import { holdRequests } from '../../../../../e2e-tests/steps/utils/routes.ts';
import type { RequestMatch } from '../../../../../e2e-tests/steps/utils/routes.ts';

export * from '../../../../../e2e-tests/steps/leases/helpers.ts';

type Scope = Page | Locator;

export const leasesRegion = (page: Page) => page.locator('.lease-editor');
export const addLeaseButton = (scope: Scope) => scope.getByRole('button', { name: 'Add lease', exact: true });
export const accessSelect = (scope: Scope) => scope.getByRole('combobox', { name: 'Access', exact: true });
export const saveLeaseButton = (scope: Scope) => scope.getByRole('button', { name: 'Save lease', exact: true });
export const closeLeaseFormButton = (scope: Scope) => scope.getByRole('button', { name: 'Cancel', exact: true });
export const deleteLeaseControl = (scope: Scope) => scope.getByRole('button', { name: /^Delete .+ lease$/ });

// The functions below copy upstream bodies, which would otherwise call upstream's locators.

const leasesService = (methods?: string[]): RequestMatch => ({
  url: (url) => url.hostname.startsWith('media-leases.'),
  methods,
});

export async function recordShownDuringSaves(page: Page, testContext: TestContext): Promise<void> {
  testContext.leases.shownDuringWrites = [];
  await holdRequests(page, leasesService(['POST', 'PUT', 'DELETE']), async () => {
    const watched = testContext.leases.watchDuringWrites ?? addLeaseButton(leasesRegion(page));
    const label = await watched.getAttribute('aria-label', { timeout: 3_000 }).catch(() => null);
    testContext.leases.shownDuringWrites!.push(label ?? await watched.innerText({ timeout: 1_000 }).catch(() => ''));
  });
}

export async function expectShownDuringSave(
  page: Page,
  testContext: TestContext,
  text: string,
  watched: Locator = addLeaseButton(leasesRegion(page)),
): Promise<void> {
  await expect
    .poll(() => testContext.leases.shownDuringWrites, { message: 'what was shown while saving' })
    .toContainEqual(expect.stringContaining(text));
  await expect(watched).not.toContainText(text, { useInnerText: true });
}

export async function openAddLeaseForm(scope: Locator): Promise<void> {
  await addLeaseButton(scope).click();
  await expect(accessSelect(scope)).toBeVisible();
}

export async function chooseAccess(testContext: TestContext, scope: Locator, access: string): Promise<void> {
  testContext.leases.accessChosenAt = new Date();
  await accessSelect(scope).selectOption({ label: access });
}

export async function addLease(
  dialogs: Dialogs,
  testContext: TestContext,
  scope: Locator,
  access: string,
  { ticked = [], notes, watch }: { ticked?: string[]; notes?: string; watch?: Locator } = {},
): Promise<void> {
  await openAddLeaseForm(scope);
  await chooseAccess(testContext, scope, access);
  testContext.leases.watchDuringWrites = watch ?? addLeaseButton(scope);
  for (const checkbox of ticked) {
    const name = checkbox === 'Call Agency' ? 'Call agency' : checkbox;
    await scope.getByRole('checkbox', { name, exact: true }).check();
  }
  if (notes !== undefined) await scope.getByRole('textbox', { name: 'Notes', exact: true }).fill(notes);
  await dialogs.holdingConfirms(() => saveLeaseButton(scope).click());
}
