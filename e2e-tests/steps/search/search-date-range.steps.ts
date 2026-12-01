import type { Page } from '@playwright/test';
import { defineParameterType } from 'playwright-bdd';
import type { DataTable } from 'playwright-bdd';
import { Given, Then, When, KAHUNA_APP_URL, expect } from '../setup.ts';
import { setTestClientConfig } from '../utils/test-config.ts';
import {
  RELATIVE_TIME,
  calendarDay,
  dateRangeCalendar,
  dateRangeOptions,
  dateRangeSummary,
  daysAgo,
  endOfDay,
  expandDisplayDates,
  expectDayUnavailable,
  isSearchRun,
  openDateRangeOptions,
  openSearchFilters,
  relativeTime,
  searchBoxReady,
  startOfDay,
} from './helpers.ts';

defineParameterType({ name: 'relativeTime', regexp: RELATIVE_TIME, transformer: (text) => text });
defineParameterType({ name: 'calendar', regexp: /From|To/, transformer: (text) => text as 'From' | 'To' });

const DATE_RANGE_PARAMS = ['since', 'until', 'takenSince', 'takenUntil', 'modifiedSince', 'modifiedUntil', 'dateField'];

// Kahuna and the steps each read the clock, so allow for the time between them.
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

function expectCloseTo(actual: string | null, expected: Date) {
  expect(actual, 'date parameter').not.toBeNull();
  expect(Math.abs(new Date(actual!).getTime() - expected.getTime())).toBeLessThan(CLOCK_TOLERANCE_MS);
}

async function openSearchLink(page: Page, params: Record<string, string>) {
  const searched = page.waitForRequest(isSearchRun);
  await page.goto(`${KAHUNA_APP_URL}/search?${new URLSearchParams(params)}`);
  await searched;
  await searchBoxReady(page);
}

async function pickDate(page: Page, which: 'From' | 'To', time: string) {
  const day = await calendarDay(dateRangeCalendar(page, which), relativeTime(time));
  await day.getByRole('button').click();
  await expect(day).toHaveClass(/is-selected/);
}

async function choosePreset(page: Page, preset: string) {
  await dateRangeOptions(page).getByRole('button', { name: preset, exact: true }).click();
}

Given('I have opened the search filters', async ({ page }) => {
  await openSearchFilters(page);
});

When('I open the search filters', async ({ page }) => {
  await openSearchFilters(page);
});

Given('the date range options are open', async ({ page }) => {
  await openDateRangeOptions(page);
});

When('I open the date range options', async ({ page }) => {
  await openDateRangeOptions(page);
});

When('I click the date range summary', async ({ page }) => {
  await dateRangeSummary(page).click();
});

When('I choose the {string} date range preset', async ({ page, testContext }, preset: string) => {
  testContext.search.nextSearch = page.waitForRequest(isSearchRun);
  await choosePreset(page, preset);
});

Given('I have chosen the {string} date range preset', async ({ page }, preset: string) => {
  await choosePreset(page, preset);
  await expect(page).toHaveURL((url) => url.searchParams.has('since'));
});

When('I choose the {string} date field', async ({ page }, field: string) => {
  // The radio inputs are visually hidden, so choose by clicking the label.
  await dateRangeOptions(page).locator('label').filter({ hasText: field }).click();
});

When('I pick {relativeTime} as the start date', async ({ page }, start: string) => {
  await pickDate(page, 'From', start);
});

When('I pick {relativeTime} as the end date', async ({ page }, end: string) => {
  await pickDate(page, 'To', end);
});

When(
  'I pick {relativeTime} as the start date and {relativeTime} as the end date',
  async ({ page }, start: string, end: string) => {
    await pickDate(page, 'From', start);
    await pickDate(page, 'To', end);
  },
);

When('I clear the {calendar} date', async ({ page }, which: 'From' | 'To') => {
  await dateRangeCalendar(page, which).getByRole('button', { name: 'Clear' }).click();
});

When('I apply the date range filter', async ({ page }) => {
  await dateRangeOptions(page).getByRole('button', { name: 'Filter', exact: true }).click();
});

When('I cancel the date range options', async ({ page }) => {
  await dateRangeOptions(page).getByRole('button', { name: 'Cancel', exact: true }).click();
});

Given('I open a search link with a {string} date of {relativeTime}', async ({ page }, param: string, time: string) => {
  await openSearchLink(page, { [param]: relativeTime(time).toISOString() });
});

When(
  'I open a search link with a {string} date of {relativeTime} and the date field {string}',
  async ({ page }, param: string, time: string, dateField: string) => {
    await openSearchLink(page, { [param]: relativeTime(time).toISOString(), dateField });
  },
);

Given(
  'I open a search link with a {string} date of {relativeTime} and an {string} date of {relativeTime}',
  async ({ page }, sinceParam: string, since: string, untilParam: string, until: string) => {
    await openSearchLink(page, {
      [sinceParam]: relativeTime(since).toISOString(),
      [untilParam]: relativeTime(until).toISOString(),
    });
  },
);

Given('the permissions filter layout is enabled', async ({ page }) => {
  await setTestClientConfig(page, { usePermissionsFilter: true });
  await searchBoxReady(page);
});

When('I open the search filters in the second top bar', async ({ page }) => {
  await openSearchFilters(page, page.getByRole('banner', { name: 'Second top bar' }));
});

Then('the date range summary should read {string}', async ({ page }, summary: string) => {
  await expect(dateRangeSummary(page).locator('.gu-date-range__display--value')).toHaveText(
    expandDisplayDates(summary),
  );
});

Then('the date range options should be shown', async ({ page }) => {
  await expect(dateRangeOptions(page)).toBeVisible();
});

Then('the date range options should not be shown', async ({ page }) => {
  await expect(dateRangeSummary(page)).toBeAttached();
  await expect(dateRangeOptions(page)).toBeHidden();
});

Then(
  'the date field options should be {string}, {string} and {string}',
  async ({ page }, first: string, second: string, third: string) => {
    await expect(dateRangeOptions(page).locator('.radio-list__label-value')).toHaveText([first, second, third]);
  },
);

Then('the {string} date field should be selected', async ({ page }, field: string) => {
  // "Upload time" has an undefined value, so its radio is never checked; Kahuna marks the label instead.
  await expect(dateRangeOptions(page).locator('label').filter({ hasText: field })).toHaveClass(/radio-list--selected/);
});

Then('the date range presets should be:', async ({ page }, table: DataTable) => {
  const presets = table.raw().map(([preset]) => preset);
  await expect(dateRangeOptions(page).locator('.gu-date-range__overlay__preset__button')).toHaveText(presets);
});

Then('the page address should have a {string} date of {relativeTime}', async ({ page }, param: string, time: string) => {
  await expect(page).toHaveURL((url) => url.searchParams.has(param));
  expectCloseTo(new URL(page.url()).searchParams.get(param), relativeTime(time));
});

Then(
  'the page address should have a/an {string} date at the start of {relativeTime}',
  async ({ page }, param: string, time: string) => {
    const expected = startOfDay(relativeTime(time)).toISOString();
    await expect(page).toHaveURL((url) => url.searchParams.get(param) === expected);
  },
);

Then(
  'the page address should have a/an {string} date at the end of {relativeTime}',
  async ({ page }, param: string, time: string) => {
    const expected = endOfDay(relativeTime(time)).toISOString();
    await expect(page).toHaveURL((url) => url.searchParams.get(param) === expected);
  },
);

Then('the page address should not have a/an {string} date', async ({ page }, param: string) => {
  await expect(page).toHaveURL((url) => !url.searchParams.has(param));
});

Then('the page address should not have a date range', async ({ page }) => {
  await expect(page).toHaveURL((url) => DATE_RANGE_PARAMS.every((param) => !url.searchParams.has(param)));
});

Then('the page address should have the date field {string}', async ({ page }, dateField: string) => {
  await expect(page).toHaveURL((url) => url.searchParams.get('dateField') === dateField);
});

Then(
  'a search should be run for images uploaded since {relativeTime}',
  async ({ testContext }, time: string) => {
    const search = await testContext.search.nextSearch!;
    expectCloseTo(new URL(search.url()).searchParams.get('since'), relativeTime(time));
  },
);

Then('{int} days ago should not be available in the To calendar', async ({ page }, days: number) => {
  await expectDayUnavailable(dateRangeCalendar(page, 'To'), daysAgo(days));
});

Then('{int} days ago should be selected in the {calendar} calendar', async ({ page }, days: number, which: 'From' | 'To') => {
  await expect(await calendarDay(dateRangeCalendar(page, which), daysAgo(days))).toHaveClass(/is-selected/);
});
