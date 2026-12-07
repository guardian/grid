import type { Locator, Page } from '@playwright/test';
import { Given, Then, When, expect } from '../setup.ts';
import { TEST_ACCOUNTS } from '../../setup/constants.ts';
import type { InterimFilterOption } from '../utils/test-config.ts';
import { dateRange, enablePermissionsFilterLayout, searchRegion } from './helpers.ts';

/** The uploader named by "I open a search link that has another person as the uploader" (search-url-and-preferences.steps.ts). */
const OTHER_UPLOADER = TEST_ACCOUNTS.restricted;

/** Presets that set "Show payable images", alongside the stack's default "All Permissions". */
const PAYABLE_PERMISSION_OPTIONS: InterimFilterOption[] = [
  { id: 'allPermissions', label: 'All Permissions', mapping: '', payable: 'none' },
  { id: 'payable', label: 'Payable', mapping: 'category:chargeable', payable: 'true' },
  { id: 'staff', label: 'Staff photographers', mapping: 'category:staff-photographer', payable: 'false' },
];

const secondTopBar = (page: Page): Locator => page.getByRole('banner', { name: 'Second top bar' });

/** The permissions dropdown (gr-permissions-filter.tsx). */
const permissionsSelector = (page: Page): Locator => secondTopBar(page).getByLabel('Permissions Selector');

/**
 * A toggle in the second top bar, labelled "Show payable images (Not) Selected" or "My uploads".
 * The payable toggle has a long and a short form, and CSS shows one depending on the window width.
 */
const toggle = (page: Page, name: string): Locator =>
  secondTopBar(page).getByLabel(new RegExp(`^${name}`)).filter({ visible: true });

/** The toggle's state is held in a hidden checkbox inside it. */
const toggleCheckbox = (page: Page, name: string): Locator =>
  toggle(page, name).locator('input[type="checkbox"]');

async function expectToggle(page: Page, name: string, state: 'on' | 'off'): Promise<void> {
  const checkbox = toggleCheckbox(page, name);
  await (state === 'on' ? expect(checkbox).toBeChecked() : expect(checkbox).not.toBeChecked());
}

async function turnToggle(page: Page, name: string, state: 'on' | 'off'): Promise<void> {
  await expectToggle(page, name, state === 'on' ? 'off' : 'on');
  const before = page.url();
  await toggle(page, name).click();
  await expectToggle(page, name, state);
  await page.waitForURL((url) => url.href !== before);
}

Given(
  'the permissions filter layout is enabled with permission options that set payable images',
  async ({ page }) => {
    await enablePermissionsFilterLayout(page, {
      interimFilterOptions: PAYABLE_PERMISSION_OPTIONS,
      permissionsDefault: 'allPermissions',
    });
  },
);

When('I open the permissions selector', async ({ page }) => {
  await permissionsSelector(page).click();
});

When('I choose the {string} permission', async ({ page }, option: string) => {
  await permissionsSelector(page).click();
  await permissionsSelector(page).getByRole('row', { name: option, exact: true }).click();
});

When('I turn on the {string} toggle', async ({ page }, name: string) => {
  await turnToggle(page, name, 'on');
});

When('I turn off the {string} toggle', async ({ page }, name: string) => {
  await turnToggle(page, name, 'off');
});

Given('I have turned off the {string} toggle', async ({ page }, name: string) => {
  await turnToggle(page, name, 'off');
});

Then('the selected permission should be {string}', async ({ page }, option: string) => {
  await expect(permissionsSelector(page).locator('.permissions-selection-label')).toHaveText(option);
});

Then(
  'the permission options should be {string} and {string}',
  async ({ page }, first: string, second: string) => {
    await expect(permissionsSelector(page).getByRole('row')).toHaveText([first, second]);
  },
);

Then('the {string} toggle should be on', async ({ page }, name: string) => {
  await expectToggle(page, name, 'on');
});

Then('the {string} toggle should be off', async ({ page }, name: string) => {
  await expectToggle(page, name, 'off');
});

Then('the {string} toggle should be on in the new tab', async ({ testContext }, name: string) => {
  await expectToggle(testContext.search.newTab!, name, 'on');
});

Then('the page address should have the other uploader', async ({ page }) => {
  await expect(page).toHaveURL((url) => url.searchParams.get('uploadedBy') === OTHER_UPLOADER);
});

/** The sort dropdown (base-sort-control.tsx), labelled by its "Sort by:" title. */
const sortControl = (scope: Page | Locator): Locator => scope.getByLabel('Sort by:');

Then('the sort control should be shown above the search results', async ({ page }) => {
  await expect(sortControl(page.getByRole('region', { name: 'Matched image search results' }))).toBeVisible();
});

Then('the sort control should not be shown in the top bar', async ({ page }) => {
  await expect(sortControl(page.getByRole('banner', { name: 'Top bar', exact: true }))).toHaveCount(0);
});

Then('the search filters should not have any checkboxes', async ({ page }) => {
  const filters = secondTopBar(page).getByRole('listitem').filter({ has: dateRange(page) }).locator('..');
  await expect(filters).toBeVisible();
  await expect(filters.getByRole('checkbox')).toHaveCount(0);
  // The classic layout's dropdown, which holds the checkboxes, isn't rendered in the first top bar.
  await expect(searchRegion(page).getByRole('button', { name: 'Search filters' })).toHaveCount(0);
});
