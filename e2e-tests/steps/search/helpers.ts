import type { Keyboard, Locator, Page, Request } from '@playwright/test';
import { DOMAIN } from '../../setup/constants.ts';
import { KAHUNA_APP_URL, expect } from '../setup.ts';
import type { TestContext } from '../setup.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import type { ClientConfig } from '../utils/test-config.ts';

/** The top bar region holding the search box and its filters (kahuna/public/js/search/view.html). */
export const searchRegion = (page: Page): Locator =>
  page.getByRole('region', { name: 'Image search and filters' });

/** The CQL search box web component (gr-cql-input.ts). Playwright's CSS locators pierce its open shadow root. */
export const cqlInput = (page: Page): Locator => searchRegion(page).locator('cql-input');

/** The hint @guardian/cql renders inside an empty CQL search box. */
export const cqlPlaceholder = (page: Page): Locator => cqlInput(page).locator('.Cql__Placeholder');

/** The CQL editor element that takes keyboard focus and holds the typed text. */
export const searchBoxEditable = (page: Page): Locator => cqlInput(page).locator('.Cql__ContentEditable');

/** Wait until the search box has rendered. */
export async function searchBoxReady(page: Page): Promise<Locator> {
  const box = cqlInput(page);
  await box.waitFor();
  return box;
}

export async function expectSearchBoxEmpty(page: Page): Promise<void> {
  await expect(cqlInput(page)).toHaveAttribute('value', '');
}

/**
 * Focus the search box and run `edit` against page.keyboard. locator.press re-runs
 * actionability checks on every keystroke; under V8 coverage those run slowly enough in the
 * instrumented page that the gap between keys can exceed Kahuna's 500 ms debounce, splitting one
 * logical edit into several searches. Focusing once and driving the keyboard directly keeps the
 * keystrokes grouped inside the debounce window.
 */
export async function editSearchBox(page: Page, edit: (keyboard: Keyboard) => Promise<void>): Promise<void> {
  await searchBoxEditable(page).focus();
  await edit(page.keyboard);
}

/**
 * Whether a request is the first media-api search the results page makes when it loads
 * (`length: 1` in kahuna/public/js/search/results.js). Paging, polling for new images
 * and the AI preview use other lengths, so each match is one search run.
 */
export function isSearchRun(request: Request): boolean {
  const url = new URL(request.url());
  return (
    url.hostname === `api.media.${DOMAIN}` &&
    url.pathname === '/images' &&
    url.searchParams.get('length') === '1' &&
    url.searchParams.get('countAll') === 'true' &&
    // AI searches' first request uses the configured result limit as `length`, which could be 1.
    // Also useAISearch is not set to 'false' for non-AI searches.
    url.searchParams.get('useAISearch') !== 'true'
  );
}

/** Start recording the `q` of every search run into `testContext.search.searchesRun`. Safe to call more than once. */
export function recordSearches(page: Page, testContext: TestContext): void {
  if (testContext.search.searchesRun) return;
  const searchesRun: string[] = [];
  testContext.search.searchesRun = searchesRun;
  page.on('request', (request) => {
    if (isSearchRun(request)) {
      searchesRun.push(new URL(request.url()).searchParams.get('q') ?? '');
    }
  });
}

/** A parameter in the page's current address. */
export const addressParam = (page: Page, name: string): string | null => new URL(page.url()).searchParams.get(name);

/** Switch to the permissions filter layout (kahuna/public/js/search/view.html), with any other config it needs. */
export async function enablePermissionsFilterLayout(page: Page, config: Partial<ClientConfig> = {}): Promise<void> {
  // Start from a first visit in this layout: the classic page opened by the Background has
  // already saved a payable images preference for the tab, which this layout would reuse.
  // Clear it before Kahuna starts on the reload, and only once, so later page loads keep it.
  await page.context().addInitScript(() => {
    if (!window.sessionStorage.getItem('e2e-search-preferences-cleared')) {
      window.sessionStorage.clear();
      window.sessionStorage.setItem('e2e-search-preferences-cleared', 'true');
    }
  });
  await setTestClientConfig(page, { ...config, usePermissionsFilter: true });
  await searchBoxReady(page);
}

/** Open the search page with no page address parameters. */
export async function openSearchPage(page: Page): Promise<void> {
  await page.goto(`${KAHUNA_APP_URL}/search`);
  await searchBoxReady(page);
}

/**
 * Open the search page with these page address parameters, and wait for the link's own search
 * so later steps don't mistake it for a new one.
 */
export async function openSearchLink(page: Page, params: Record<string, string>): Promise<void> {
  const searched = page.waitForRequest(isSearchRun);
  const query = Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  await page.goto(`${KAHUNA_APP_URL}/search?${query}`);
  await searched;
  await searchBoxReady(page);
}

/** The search results (kahuna/public/js/search/results.html), in the order they're shown. */
export const searchResults = (page: Page): Locator => page.locator('.result');

/** Matches inside the search result for this image: its select checkbox's id starts with the image id. */
export const resultMarker = (id: string): string => `[id^="id-${id}-result__select__checkbox--"]`;

/** The search result for the image with this id. */
export const resultForImage = (page: Page, id: string): Locator =>
  searchResults(page).filter({ has: page.locator(resultMarker(id)) });

export async function expectOnlyImageShown(page: Page, id: string): Promise<void> {
  await expect(page.locator('.image-results-count').getByText('1 matches', { exact: true })).toBeVisible();
  await expect(searchResults(page)).toHaveCount(1);
  await expect(resultForImage(page, id)).toHaveCount(1);
}

/** The date range filter (kahuna/public/js/components/gu-date-range). Only one layout's copy is rendered at a time. */
export const dateRange = (page: Page): Locator => page.locator('.gu-date-range');

/** The button showing the current date range, which opens and closes the options. */
export const dateRangeSummary = (page: Page): Locator =>
  dateRange(page).getByRole('button', { name: /(Show|Hide) date range filter/ });

export const dateRangeOptions = (page: Page): Locator => dateRange(page).locator('.gu-date-range__overlay');

/** The From or To calendar's wrapper, holding its heading, Pikaday calendar and Clear button. */
export const dateRangeCalendar = (page: Page, which: 'From' | 'To'): Locator =>
  dateRangeOptions(page)
    .locator('.gu-date-range__overlay__pikaday__wrapper')
    .filter({ has: page.getByRole('heading', { name: which, exact: true }) });

export async function openSearchFilters(page: Page, region: Locator = searchRegion(page)): Promise<void> {
  // "Search filters" toggles the dropdown, so only click it when it's closed.
  if (!(await dateRangeSummary(page).isVisible())) {
    await region.getByRole('button', { name: 'Search filters' }).click();
  }
  await expect(dateRangeSummary(page)).toBeVisible();
}

/**
 * A checkbox in the classic search form (kahuna/public/js/search/query.html), after opening the
 * filters dropdown: getByRole skips the checkboxes while the dropdown is hidden.
 */
export async function searchCheckbox(page: Page, name: string): Promise<Locator> {
  await openSearchFilters(page);
  return searchRegion(page).getByRole('checkbox', { name, exact: true });
}

export async function openDateRangeOptions(page: Page): Promise<void> {
  await openSearchFilters(page);
  if (!(await dateRangeOptions(page).isVisible())) {
    await dateRangeSummary(page).click();
  }
  await expect(dateRangeOptions(page)).toBeVisible();
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A time relative to now, as written in the date range features: "today" or "<n> hours/days/months/years ago". */
export const RELATIVE_TIME = /today|\d+ (?:hours?|days?|months?|years?) ago/;

/** "today" is midnight at the start of today, matching Kahuna's "Today" preset; the rest count back from now. */
export function relativeTime(text: string, now = new Date()): Date {
  const date = new Date(now);
  if (text === 'today') {
    date.setHours(0, 0, 0, 0);
    return date;
  }
  const match = /^(\d+) (hour|day|month|year)s? ago$/.exec(text);
  if (!match) throw new Error(`Unrecognised relative time "${text}"`);
  const amount = Number(match[1]);
  switch (match[2]) {
    case 'hour': date.setHours(date.getHours() - amount); break;
    case 'day': date.setDate(date.getDate() - amount); break;
    case 'month': date.setMonth(date.getMonth() - amount); break;
    case 'year': date.setFullYear(date.getFullYear() - amount); break;
  }
  return date;
}

export function startOfDay(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function endOfDay(date: Date): Date {
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return end;
}

/** Kahuna's date range display format, DD-MMM-YYYY (gu-date-range.js). */
export function formatDisplayDate(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}-${SHORT_MONTHS[date.getMonth()]}-${date.getFullYear()}`;
}

/** Replace each `{<relative time>}` in a summary with its display date, e.g. "from {7 days ago}". */
export function expandDisplayDates(text: string): string {
  return text.replace(/\{([^}]+)\}/g, (_, relative: string) => formatDisplayDate(relativeTime(relative)));
}

/** Show the month holding `date` in a Pikaday calendar, using its month and year selects. */
async function showMonth(calendar: Locator, date: Date): Promise<void> {
  await calendar.locator('.pika-select-year').selectOption(String(date.getFullYear()), { force: true });
  await calendar.locator('.pika-select-month').selectOption(String(date.getMonth()), { force: true });
}

/**
 * Assert `date` can't be picked. Pikaday disables whole months (and omits whole years) outside
 * its min/max dates, so a day in one of those can't be shown, let alone picked.
 */
export async function expectDayUnavailable(calendar: Locator, date: Date): Promise<void> {
  const year = calendar.locator(`.pika-select-year option[value="${date.getFullYear()}"]`);
  if ((await year.count()) === 0) return;
  await calendar.locator('.pika-select-year').selectOption(String(date.getFullYear()), { force: true });
  if (await calendar.locator(`.pika-select-month option[value="${date.getMonth()}"]`).isDisabled()) return;
  await expect(await calendarDay(calendar, date)).toHaveClass(/is-disabled/);
}

/** The calendar cell for `date`, after showing its month. */
export async function calendarDay(calendar: Locator, date: Date): Promise<Locator> {
  await showMonth(calendar, date);
  return calendar.locator('td').filter({
    has: calendar.page().locator(
      `button[data-pika-year="${date.getFullYear()}"][data-pika-month="${date.getMonth()}"][data-pika-day="${date.getDate()}"]`,
    ),
  });
}
