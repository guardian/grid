import type { Locator, Page } from '@playwright/test';
import { KAHUNA_APP_URL, expect } from '../setup.ts';
import { isQuotasRequest } from '../utils/quota-responses.ts';

export async function openQuotasPage(page: Page): Promise<void> {
  const loaded = page.waitForResponse((response) => isQuotasRequest(new URL(response.url())));
  await page.goto(`${KAHUNA_APP_URL}/quotas`);
  // A missing or expired saved session would have redirected us to the OIDC provider.
  await expect(page).toHaveURL(`${KAHUNA_APP_URL}/quotas`);
  await loaded;
}

/** A supplier's heading, e.g. "Getty Images – quota exceeded", relative to wherever it's used. */
const headingFor = (page: Page, supplier: string): Locator =>
  page.getByRole('heading', { level: 3 }).filter({ hasText: new RegExp(`^${supplier}\\s`) });

export const supplierHeading = (page: Page, supplier: string): Locator =>
  page.locator('#root').locator(headingFor(page, supplier));

/** The row under a supplier's heading, holding its usage count and meter. */
export const supplierUsageRow = (page: Page, supplier: string): Locator =>
  page
    .locator('#root tr')
    .filter({ has: headingFor(page, supplier) })
    .locator('xpath=following-sibling::tr[1]');

export const supplierMeter = (page: Page, supplier: string): Locator =>
  supplierUsageRow(page, supplier).locator('meter');

function colourName(cssColour: string): string {
  const [r, g, b] = (cssColour.match(/\d+/g) ?? []).map(Number);
  if (g > r && g > b) return 'green';
  if (r > 150 && g > 100 && b < 100) return 'amber';
  if (r > g && r > b) return 'red';
  return `unrecognised ${cssColour}`;
}

interface DomNode {
  nodeId: number;
  nodeName: string;
  attributes?: string[];
  children?: DomNode[];
  shadowRoots?: DomNode[];
}

/** Every node under `node` in document order, skipping shadow roots unless `pierce` is set. */
function* descendants(node: DomNode, pierce: boolean): Generator<DomNode> {
  yield node;
  for (const child of [...(pierce ? (node.shadowRoots ?? []) : []), ...(node.children ?? [])]) {
    yield* descendants(child, pierce);
  }
}

/**
 * The computed background colour of a meter's value bar. Chromium picks the bar's
 * `::-webkit-meter-*-value` pseudo-element from the meter's value, low, high and optimum, but
 * getComputedStyle can't see into its user-agent shadow root, so ask DevTools for it.
 */
export async function meterColour(page: Page, meter: Locator): Promise<string> {
  const index = await meter.evaluate((el) => [...document.querySelectorAll('meter')].indexOf(el as HTMLMeterElement));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: DomNode };
    const meterNode = [...descendants(root, false)].filter((n) => n.nodeName === 'METER')[index];
    const bar = [...descendants(meterNode, true)].find((n) => {
      const attrs = n.attributes ?? [];
      return /^-webkit-meter-.*-value$/.test(attrs[attrs.indexOf('pseudo') + 1] ?? '');
    });
    if (!bar) throw new Error('meter has no value bar in its shadow root');
    const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId: bar.nodeId });
    return colourName(computedStyle.find((p) => p.name === 'background-color')!.value);
  } finally {
    await cdp.detach();
  }
}
