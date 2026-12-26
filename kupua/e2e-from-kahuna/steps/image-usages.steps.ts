import type { Page } from '@playwright/test';
import { expect } from '../../../e2e-tests/steps/setup.ts';
import type { SeedImage, TestContext } from '../../../e2e-tests/steps/setup.ts';
import { TEST_ACCOUNTS } from '../../../e2e-tests/setup/constants.ts';
import {
  groupHeading,
  openImageWithUsages,
  statusHeading,
  usageRecords,
} from '../../../e2e-tests/steps/image-usages/helpers.ts';
import type { SeedUsage, UsageStatus } from '../../../e2e-tests/steps/image-usages/helpers.ts';
import { Then, When } from '../lib/bdd.ts';
import { kupuaImageMetadataPanel } from '../lib/panel.ts';

// Kupua shows usages in a collapsible section of the metadata panel, not a tab.
const groupHeadings = (page: Page) =>
  kupuaImageMetadataPanel(page).locator('[id^="detail-usages-"] :is(p, button):has(+ ul)');
const group = (page: Page, status: UsageStatus) =>
  groupHeadings(page).filter({ hasText: groupHeading(statusHeading(status)) }).locator('..');
const referenceLinks = (page: Page) => usageRecords(page).getByRole('link');

async function openUsages(page: Page): Promise<void> {
  const button = kupuaImageMetadataPanel(page).getByRole('button', { name: /^Usages(?: \(\d+\))?$/ });
  await expect(button).toBeEnabled();
  if (await button.getAttribute('aria-expanded') === 'false') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

async function openImage({ page, seedImage, testContext }: { page: Page; seedImage: SeedImage; testContext: TestContext }) {
  expect(testContext.imageUsages.usages, "an earlier step chose the image's usages").toBeDefined();
  testContext.imageUsages.usagesImageId = await openImageWithUsages(page, seedImage, testContext.imageUsages.usages!);
}

function theSeededUsage(usages: SeedUsage[] | undefined): SeedUsage {
  expect(usages, 'an earlier step seeded exactly one usage').toHaveLength(1);
  return usages![0];
}

When("I view the image's usages", async ({ page, seedImage, testContext }) => {
  await openImage({ page, seedImage, testContext });
  await openUsages(page);
});

Then('I see one usage group per status', async ({ page, testContext }) => {
  const statuses = new Set(testContext.imageUsages.usages?.map((u) => u.status));
  await expect(groupHeadings(page)).toHaveCount(statuses.size);
  for (const status of statuses) {
    await expect.soft(group(page, status)).toHaveCount(1);
  }
});

Then(
  'each group is headed with the status name and the number of usages in it',
  async ({ page, testContext }) => {
    const counts = new Map<UsageStatus, number>();
    for (const { status } of testContext.imageUsages.usages ?? []) counts.set(status, (counts.get(status) ?? 0) + 1);
    for (const [status, count] of counts) {
      await expect.soft(groupHeadings(page).filter({ hasText: groupHeading(statusHeading(status), count) })).toHaveCount(1);
    }
  },
);

Then('the usage group is headed {string}', async ({ page }, heading: string) => {
  await expect(groupHeadings(page)).toHaveText([groupHeading(heading)]);
});

Then('the usage groups appear in the order {usageStatuses}', async ({ page }, statuses: UsageStatus[]) => {
  await expect(groupHeadings(page)).toHaveText(statuses.map((status) => groupHeading(statusHeading(status))));
});

Then('I only see the {usageStatuses} usage group(s)', async ({ page }, statuses: UsageStatus[]) => {
  await expect(groupHeadings(page)).toHaveCount(statuses.length);
  for (const status of statuses) {
    await expect.soft(group(page, status)).toHaveCount(1);
  }
});

Then(
  'the usage shows a {word} icon linking to the {word} reference',
  async ({ page, testContext }, icon: string, type: string) => {
    const { uri } = theSeededUsage(testContext.imageUsages.usages).references.find((r) => r.type === type)!;
    const title = type === 'frontend' ? 'View on Guardian website' : type === 'composer' ? 'Open in Composer' : undefined;
    if (!title) throw new Error(`No Kupua usage reference locator for ${type}`);
    const link = referenceLinks(page).and(usageRecords(page).getByTitle(title, { exact: true }));
    await expect(link).toHaveAttribute('href', uri!);
    await expect(link.locator(`gr-${icon}-icon`)).toBeVisible();
  },
);

Then('each reference link opens in a new tab', async ({ page, testContext }) => {
  const links = referenceLinks(page);
  await expect(links).toHaveCount(theSeededUsage(testContext.imageUsages.usages).references.filter((r) => r.uri).length);
  for (const link of await links.all()) {
    await expect.soft(link).toHaveAttribute('target', '_blank');
    await expect.soft(link).toHaveAttribute('rel', 'noopener');
  }
});

// Kupua's reference links are not named by type, so only a usage whose sole reference has no
// URI can show that this one is absent.
Then('that usage shows no {word} reference link', async ({ page, testContext }, type: string) => {
  await expect(usageRecords(page)).toBeVisible();
  const { references } = theSeededUsage(testContext.imageUsages.usages);
  if (references.length !== 1 || references[0].type !== type || references[0].uri) {
    throw new Error('Kupua no-reference check requires exactly one reference without a URI');
  }
  await expect(referenceLinks(page)).toHaveCount(0);
});

Then('the usages list includes my download', async ({ page, testContext }) => {
  await expect(usageRecords(page)).toHaveCount(testContext.imageUsages.usages!.length);
  await expect(group(page, 'downloaded')).toContainText(TEST_ACCOUNTS.fullAccess);
});
