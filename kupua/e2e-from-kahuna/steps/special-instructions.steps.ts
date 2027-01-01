import type { Page, Response } from '@playwright/test';
import { E2E_USAGE_INSTRUCTIONS } from '../../../e2e-tests/setup/config.ts';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import type { TestContext } from '../../../e2e-tests/steps/setup.ts';
import {
  editButton,
  editorTextbox,
  revealEditButton,
  specialInstructionsRegion,
} from '../../../e2e-tests/steps/special-instructions/helpers.ts';
import { Then, When } from '../lib/bdd.ts';
import { kupuaImageMetadataPanel, waitForMetadataAuthority } from '../lib/panel.ts';

// Kupua's editor says "Commit" and "Cancel Special instructions".
const action = (page: Page, verb: 'Commit' | 'Cancel') =>
  specialInstructionsRegion(page).getByRole('button', { name: `${verb} Special instructions`, exact: true });

async function openEditor(page: Page): Promise<void> {
  const region = specialInstructionsRegion(page);
  await revealEditButton(region);
  await editButton(region).click();
  await expect(editorTextbox(region)).toBeVisible();
}

async function expectSaveAccepted(page: Page, testContext: TestContext, save: () => Promise<void>): Promise<void> {
  const ids = testContext.specialInstructions.imageIds;
  expect(ids, 'no images were seeded by an earlier step').toBeDefined();
  const isSave = (id: string) => (response: Response) =>
    response.request().method() === 'PUT' && new URL(response.url()).pathname === `/metadata/${id}/metadata`;
  const [responses] = await Promise.all([
    Promise.all(ids!.map((id) => page.waitForResponse(isSave(id)))),
    save(),
  ]);
  for (const [index, response] of responses.entries()) {
    expect(response.ok(), `saving the special instructions of ${ids![index]}: ${await response.text()}`).toBeTruthy();
  }
}

Then('the special instructions section shows the usage instructions', async ({ page }) => {
  const field = kupuaImageMetadataPanel(page).getByRole('term')
    .filter({ hasText: /^\s*Usage instructions\s*$/ }).locator('..');
  await expect(field.getByText(E2E_USAGE_INSTRUCTIONS.text, { exact: true })).toBeVisible();
});

Then(/^the special instructions section does not invite me to (?:add instructions|edit them)$/, async ({ page, testContext }) => {
  await waitForMetadataAuthority(page, testContext.specialInstructions.imageIds ?? []);
  const region = specialInstructionsRegion(page);
  await expect(region).toBeVisible();
  await revealEditButton(region);
  await expect(editButton(region)).toBeHidden();
  await expect(region.getByRole('button', { name: /^(Add|Edit all) Special instructions$/ })).toHaveCount(0);
});

Then('the edit special instructions button is {shownOrNot}', async ({ page, testContext }, shown: boolean) => {
  if (!shown) await waitForMetadataAuthority(page, testContext.specialInstructions.imageIds ?? []);
  const region = specialInstructionsRegion(page);
  await expect(region).toBeVisible();
  await revealEditButton(region);
  if (shown) await expect(editButton(region)).toBeVisible();
  else await expect(editButton(region)).toBeHidden();
});

When('I enter {string} and save the special instructions', async ({ page, testContext }, text: string) => {
  await editorTextbox(specialInstructionsRegion(page)).fill(text);
  await expectSaveAccepted(page, testContext, () => action(page, 'Commit').click());
});

When('I edit the special instructions to {string} and save', async ({ page, testContext }, text: string) => {
  await openEditor(page);
  await editorTextbox(specialInstructionsRegion(page)).fill(text);
  await expectSaveAccepted(page, testContext, () => action(page, 'Commit').click());
});

When('I enter {string} and cancel the special instructions editor', async ({ page }, text: string) => {
  await editorTextbox(specialInstructionsRegion(page)).fill(text);
  await action(page, 'Cancel').click();
});
