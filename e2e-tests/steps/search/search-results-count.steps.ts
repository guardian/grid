/** Steps for the results summary in the results toolbar (kahuna/public/js/search/results.html). */
import { randomBytes } from 'node:crypto';
import type { APIResponse, Locator, Page, Route } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import type { DataTable } from 'playwright-bdd';
import { DOMAIN } from '../../setup/constants.ts';
import type { ImageSource } from '../../setup/image-fixtures.ts';
import { Given, KAHUNA_APP_URL, Then, When, expect } from '../setup.ts';
import type { SeedImage, TestContext } from '../setup.ts';
import { quotedOneOf } from '../utils/parameter-types.ts';
import { PLAIN_IMAGE } from '../utils/single-image.ts';
import { isSearchRun, openSearchLink, openSearchPage, searchBoxReady } from './helpers.ts';

// Kahuna checks for new images this long after a search loads (results.js `pollingPeriod`).
const NEW_IMAGES_POLLING_MS = 15_000;
// Real time for a check the clock started to reach the network, where a listener sees it.
const REQUEST_SEND_MS = 250;

/** Usage rights that put an image inside, or outside, the "GNM-owned" ticker. */
const IMAGE_KINDS = {
  'GNM-owned': {
    category: 'staff-photographer',
    photographer: 'Example Internal Photographer',
    publication: 'Example publication',
  },
  agency: { category: 'agency', supplier: 'AAP' },
} as const;
type ImageKind = keyof typeof IMAGE_KINDS;

/** A description phrase from the stack's `agencyPicks.ingredients` for each agency (dev/script/generate-config/service-config.js). */
const AGENCY_PICK_PHRASES: Record<string, string> = {
  'Getty Images': 'topshot',
  Reuters: 'TPX IMAGES OF THE DAY',
};

const TICKERS = ['GNM-owned', 'agency picks'] as const;

defineParameterType({
  name: 'resultsImageKind',
  regexp: new RegExp(Object.keys(IMAGE_KINDS).join('|')),
  transformer: (kind) => kind as ImageKind,
});
defineParameterType({ name: 'ticker', regexp: quotedOneOf(TICKERS), transformer: (name) => name });

/** The unique description term a scenario's `label` images are seeded with and searched for. */
function searchTermFor(testContext: TestContext, label: string): string {
  const terms = (testContext.search.searchTerms ??= {});
  return (terms[label] ??= `e2e${randomBytes(6).toString('hex')}`);
}

interface SeedOptions {
  usageRights?: ImageSource['usageRights'];
  /** Extra words for the description, e.g. an agency pick phrase. */
  phrase?: string;
}

// Seed `count` images, uploaded now, whose description holds the scenario's term for `label` (plus any agency pick phrase).
async function seedDescribed(
  seedImage: SeedImage,
  testContext: TestContext,
  count: number,
  label: string,
  options: SeedOptions = {},
): Promise<void> {
  const description = [`E2E ${searchTermFor(testContext, label)}`, options.phrase].filter(Boolean).join(' ');
  for (let i = 0; i < count; i++) {
    await seedImage(PLAIN_IMAGE._source, {
      uploadTime: new Date().toISOString(),
      ...(options.usageRights && { usageRights: options.usageRights }),
      metadata: { description },
    });
  }
}

const isMediaApiSearch = (url: URL): boolean =>
  url.hostname === `api.media.${DOMAIN}` && url.pathname === '/images';

const isAiSearch = (url: URL): boolean => isMediaApiSearch(url) && url.searchParams.get('useAISearch') === 'true';

/** The search Kahuna polls with for images uploaded since the results loaded (results.js checkForNewImages). */
const isNewImagesCheck = (url: URL): boolean =>
  isMediaApiSearch(url) && url.searchParams.has('since') && url.searchParams.get('length') === '0';

/**
 * Fulfil with `response`'s JSON changed by `patch`. Keeps its argo Content-Type, without which
 * theseus returns the bare body and Kahuna can't read the ticker and filter pool counts.
 */
async function fulfillPatched(
  route: Route,
  response: APIResponse,
  patch: (json: Record<string, unknown>) => void,
): Promise<void> {
  const json = await response.json();
  patch(json);
  await route.fulfill({ response, json, contentType: response.headers()['content-type'] });
}

/**
 * Answer each AI search with media-api's ordinary search for the same query, changed by `patch`,
 * as the stack has no Bedrock to run AI searches.
 */
async function answerAiSearches(page: Page, patch: (json: Record<string, unknown>) => void): Promise<void> {
  await page.route(isAiSearch, async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.delete('useAISearch');
    url.searchParams.delete('vecWeight');
    await fulfillPatched(route, await route.fetch({ url: url.toString() }), patch);
  });
}

async function openAiSearchLink(page: Page, query: string): Promise<void> {
  const searched = page.waitForResponse((response) => isAiSearch(new URL(response.url())));
  await page.goto(`${KAHUNA_APP_URL}/search?${new URLSearchParams({ query, useAISearch: 'true', nonFree: 'true' })}`);
  await searched;
  await searchBoxReady(page);
}

// Kahuna sets the time it checks for new images since once the results load, so wait for them:
// images seeded before then would count as already shown.
async function searchForImages(page: Page, testContext: TestContext, label: string): Promise<void> {
  await openSearchLink(page, { query: searchTermFor(testContext, label), nonFree: 'true' });
  await expect(resultsSummary(page)).toBeVisible();
}

async function checkForNewImages(page: Page): Promise<void> {
  const checked = page.waitForResponse((response) => isNewImagesCheck(new URL(response.url())));
  await page.clock.fastForward(NEW_IMAGES_POLLING_MS);
  await checked;
}

const resultsCount = (page: Page): Locator => page.locator('.image-results-count');

const resultsSummary = (page: Page): Locator => resultsCount(page).locator(':scope > span');

// Not anchored at the end: on hover the accessible name gains the tooltip drawn from data-title.
const newImagesBadge = (page: Page): Locator => resultsCount(page).getByRole('button', { name: /^[\d,]+ new\b/ });

const tickerBadge = (page: Page, name: string): Locator =>
  resultsCount(page).locator('.image-results-ticker').filter({ hasText: name });

/** The template's own tooltip content, rather than the copy gr-tooltip appends. */
const tickerTooltip = (page: Page, name: string): Locator => tickerBadge(page, name).locator('div.titip-content');

/** The badge's label, without the tooltip text nested inside it. */
const ownText = (locator: Locator): Promise<string> =>
  locator.evaluate((el) =>
    Array.from(el.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join('')
      .replace(/\s+/g, ' ')
      .trim(),
  );

Given(
  '{int} image(s) described as {string} has/have been uploaded',
  async ({ seedImage, testContext }, count: number, label: string) => {
    await seedDescribed(seedImage, testContext, count, label);
  },
);

Given(
  '{int} image(s) described as {string} has/have been uploaded since the search',
  async ({ seedImage, testContext }, count: number, label: string) => {
    await seedDescribed(seedImage, testContext, count, label);
  },
);

Given(
  '{int} {resultsImageKind} image(s) described as {string} has/have been uploaded',
  async ({ seedImage, testContext }, count: number, kind: ImageKind, label: string) => {
    await seedDescribed(seedImage, testContext, count, label, { usageRights: IMAGE_KINDS[kind] });
  },
);

Given(
  '{int} {resultsImageKind} image(s) described as {string} has/have been uploaded since the search',
  async ({ seedImage, testContext }, count: number, kind: ImageKind, label: string) => {
    await seedDescribed(seedImage, testContext, count, label, { usageRights: IMAGE_KINDS[kind] });
  },
);

Given(
  '{int} agency pick(s) from {string} described as {string} has/have been uploaded',
  async ({ seedImage, testContext }, count: number, supplier: string, label: string) => {
    const phrase = AGENCY_PICK_PHRASES[supplier];
    if (!phrase) throw new Error(`No agency pick phrase is known for "${supplier}"`);
    await seedDescribed(seedImage, testContext, count, label, {
      usageRights: { category: 'agency', supplier },
      phrase,
    });
  },
);

Given('every search matches {int} images', async ({ page }, total: number) => {
  await page.route(
    (url) => isMediaApiSearch(url),
    async (route, request) => {
      if (!isSearchRun(request)) return route.fallback();
      await fulfillPatched(route, await route.fetch(), (json) => {
        json.total = total;
      });
    },
  );
});

Given('AI search ranks its matches as the best of {int} images', async ({ page }, total: number) => {
  await answerAiSearches(page, (json) => {
    json.total = total;
  });
});

Given('AI search with only filters matches {int} images', async ({ page }, filteredPool: number) => {
  await answerAiSearches(page, (json) => {
    json.data = [];
    json.total = 0;
    json.actions = { ...(json.actions as object), filterPoolCounts: { filteredPool } };
  });
});

Given('I have searched for the {string} images', async ({ page, testContext }, label: string) => {
  await searchForImages(page, testContext, label);
});

When('I open a search link for the {string} images', async ({ page, testContext }, label: string) => {
  await searchForImages(page, testContext, label);
});

Given('I have run an AI search for the {string} images', async ({ page, testContext }, label: string) => {
  await openAiSearchLink(page, searchTermFor(testContext, label));
});

When('I open an AI search link for the {string} images', async ({ page, testContext }, label: string) => {
  await openAiSearchLink(page, searchTermFor(testContext, label));
});

When('I open an AI search link with the query {string}', async ({ page }, query: string) => {
  await openAiSearchLink(page, query);
});

Given('I have reloaded the image search page', async ({ page }) => {
  await openSearchPage(page);
  await expect(resultsSummary(page)).toBeVisible();
});

When('the search checks for new images', async ({ page }) => {
  await checkForNewImages(page);
});

Given('the search has checked for new images', async ({ page }) => {
  await checkForNewImages(page);
});

When('the time for the next new images check has passed', async ({ page, testContext }) => {
  const checks: string[] = [];
  testContext.search.newImagesChecks = checks;
  page.on('request', (request) => {
    if (isNewImagesCheck(new URL(request.url()))) checks.push(request.url());
  });
  await page.clock.fastForward(NEW_IMAGES_POLLING_MS);
  await page.waitForTimeout(REQUEST_SEND_MS);
});

When('I hover over the new images badge', async ({ page }) => {
  await newImagesBadge(page).hover();
});

When('I choose the new images badge', async ({ page }) => {
  await newImagesBadge(page).click();
});

When('I hover over the {ticker} ticker badge', async ({ page }, name: string) => {
  await tickerBadge(page, name).hover();
});

When('I choose the {ticker} ticker badge', async ({ page }, name: string) => {
  await tickerBadge(page, name).click();
});

Then('the results summary should read {string}', async ({ page }, text: string) => {
  await expect(resultsSummary(page)).toHaveText(text);
});

Then('no new images badge should be shown', async ({ page }) => {
  await expect(newImagesBadge(page)).toBeHidden();
});

Then('the new images badge should read {string}', async ({ page }, text: string) => {
  await expect(newImagesBadge(page)).toHaveText(text);
});

// A plain gr-tooltip is drawn by CSS from data-title (gr-tooltip.js).
Then('the new images badge tooltip should read {string}', async ({ page }, text: string) => {
  await expect(newImagesBadge(page)).toHaveAttribute('data-title', text);
});

Then('no check for new images should have been made', async ({ testContext }) => {
  expect(testContext.search.newImagesChecks, 'no earlier step recorded new images checks').toEqual([]);
});

Then('the {ticker} ticker badge should read {string}', async ({ page }, name: string, text: string) => {
  const badge = tickerBadge(page, name);
  await expect(badge).toBeVisible();
  await expect.poll(() => ownText(badge)).toBe(text);
});

Then('no {ticker} ticker badge should be shown', async ({ page }, name: string) => {
  await expect(resultsSummary(page)).toBeVisible();
  await expect(tickerBadge(page, name)).toHaveCount(0);
});

Then('the {ticker} ticker badge tooltip should read {string}', async ({ page }, name: string, text: string) => {
  await expect(tickerTooltip(page, name).locator(':scope > span')).toHaveText(text);
});

Then('the {ticker} ticker badge tooltip should not show a breakdown', async ({ page }, name: string) => {
  await expect(tickerTooltip(page, name).locator('table')).toHaveCount(0);
});

Then(
  'the {ticker} ticker badge tooltip breakdown should read:',
  async ({ page }, name: string, table: DataTable) => {
    const rows = tickerTooltip(page, name).locator('table tr');
    await expect(rows).toHaveCount(table.raw().length);
    for (const [i, cells] of table.raw().entries()) {
      await expect(rows.nth(i).locator('td')).toHaveText(cells);
    }
  },
);

Then(
  'the search should be for the {string} images and {string}',
  async ({ page, testContext }, label: string, clause: string) => {
    const query = `${searchTermFor(testContext, label)} ${clause}`;
    await expect(page).toHaveURL((url) => url.searchParams.get('query') === query);
  },
);

Then('the search should be for {string}', async ({ page }, query: string) => {
  await expect(page).toHaveURL((url) => url.searchParams.get('query') === query);
});
