import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { startGridUploadFixture } from "../../../e2e/shared/grid-mutation-plugin";

type Resource = {
  links: { rel: string; href: string }[];
  data: { id: string; thumbnail: { secureUrl: string; dimensions: { width: number; height: number } } };
};
type Frame = { t: number; id: string | null; src: string | null; complete: boolean | null; width: number | null };
type Observation = { frames: Frame[]; events: { t: number; type: string; src: string; width: number }[] };
type ProbeWindow = Window & { expiryObservation: Observation; stopExpiryObservation: () => void };

const main = '[data-detail-page="current"] [data-testid="detail-image-container"] img';
const cell = (page: Page, id = "local-0") => page.locator(`[data-grid-cell][data-cell-id="${id}"]`);
const short = (src: string | null) => src ? new URL(src).pathname + new URL(src).search : null;
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function setup(page: Page, output: string, searchSig = "old") {
  const fixture = await startGridUploadFixture(output);
  const { origin } = fixture;
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const full = await readFile(resolve(process.cwd(), "../e2e-tests/fixtures/images/test.jpg"));
  const byId: string[] = [];
  const media: { id: string; sig: string; status: number }[] = [];
  const failedMedia: { id: string; sig: string; failure: string | null }[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.origin === origin && request.method() === "GET" && /^\/api\/images\/local-\d+$/.test(url.pathname)) byId.push(url.pathname);
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === origin && url.pathname.startsWith("/__expiry/full/")) {
      media.push({ id: url.pathname.split("/").at(-1)!.replace(".jpg", ""), sig: url.searchParams.get("sig") ?? "", status: response.status() });
    }
  });
  page.on("requestfailed", request => {
    const url = new URL(request.url());
    if (url.origin === origin && url.pathname.startsWith("/__expiry/full/")) {
      failedMedia.push({ id: url.pathname.split("/").at(-1)!.replace(".jpg", ""), sig: url.searchParams.get("sig") ?? "", failure: request.failure()?.errorText ?? null });
    }
  });
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort("blockedbyclient"));
  await page.route(`${origin}/api/images/**`, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const single = request.method() === "GET" && /^\/api\/images\/local-\d+$/.test(path);
    if (!single && !(request.method() === "POST" && /^\/api\/images\/(window|search-after|mget)$/.test(path))) return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    const edit = (resource: Resource) => {
      const id = resource.data.id;
      resource.links = resource.links.map(link => link.rel === "optimised"
        ? { ...link, href: `/__expiry/full/${id}.jpg?sig=${single ? "new" : searchSig}` } : link);
      resource.data.thumbnail = { ...resource.data.thumbnail, secureUrl: `/__expiry/thumb/${id}.svg`, dimensions: { width: 64, height: 48 } };
    };
    if (Array.isArray(body.data)) body.data.forEach(edit);
    else if (body.data?.data?.id) edit(body.data);
    else if (body.data?.id && body.links) edit(body);
    await route.fulfill({ response, json: body });
  });
  await page.route(`${origin}/__expiry/**`, async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/__expiry/thumb/")) {
      return route.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="orange"/></svg>' });
    }
    const sig = url.searchParams.get("sig") ?? "";
    if (sig === "other") await pause(300);
    const status = sig === "old" ? 403 : 200;
    await route.fulfill({ status, contentType: status === 200 ? "image/jpeg" : "text/plain", headers: { "cache-control": "no-store" }, body: status === 200 ? full : "expired" }).catch(() => {});
  });
  const response = await page.request.post(`${origin}/__readback-control`, { data: { action: "reset", total: 15 } });
  expect(response.ok()).toBe(true);
  await page.goto(`${origin}/__readback?density=grid`);
  await expect(cell(page)).toBeVisible();
  const delivery = await page.evaluate(async () => {
    // @ts-expect-error Vite resolves app imports in the browser.
    const urls = await import("/src/lib/image-urls.ts");
    // @ts-expect-error Vite resolves app imports in the browser.
    const { useSearchStore } = await import("/src/stores/search-store.ts");
    const image = useSearchStore.getState().results.find((item: { id: string }) => item?.id === "local-0");
    return { full: urls.getFullImageUrl(image), thumb: urls.getThumbnailUrl(image) };
  });
  expect(delivery.full).toBe(`/__expiry/full/local-0.jpg?sig=${searchSig}`);
  expect(delivery.thumb).toBe("/__expiry/thumb/local-0.svg");
  const byIdLink = await page.evaluate(async () => {
    const resource = await (await fetch("/api/images/local-0")).json();
    return resource.links.find((link: { rel: string }) => link.rel === "optimised")?.href;
  });
  expect(byIdLink).toBe("/__expiry/full/local-0.jpg?sig=new");
  return { fixture, byId, media, failedMedia, delivery, byIdLink };
}

async function startObservation(page: Page) {
  await page.evaluate(selector => {
    const w = window as ProbeWindow;
    const observation: Observation = { frames: [], events: [] };
    w.expiryObservation = observation;
    let active = true;
    const events = (event: Event) => {
      const img = event.target as HTMLImageElement;
      if (img instanceof HTMLImageElement && img.matches(selector)) {
        observation.events.push({ t: performance.now(), type: event.type, src: img.src, width: img.naturalWidth });
      }
    };
    document.addEventListener("load", events, true);
    document.addEventListener("error", events, true);
    const frame = () => {
      if (!active) return;
      const img = document.querySelector(selector) as HTMLImageElement | null;
      observation.frames.push({ t: performance.now(), id: document.querySelector("[data-detail-image-id]")?.getAttribute("data-detail-image-id") ?? null,
        src: img?.src || null, complete: img?.complete ?? null, width: img?.naturalWidth ?? null });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    w.stopExpiryObservation = () => {
      active = false;
      document.removeEventListener("load", events, true);
      document.removeEventListener("error", events, true);
    };
  }, main);
}

async function finishObservation(page: Page) {
  const result = await page.evaluate(() => {
    const w = window as ProbeWindow;
    w.stopExpiryObservation();
    return w.expiryObservation;
  });
  const frames = result.frames.map(frame => ({ ...frame, src: short(frame.src), t: Math.round(frame.t * 10) / 10 }));
  const transitions = frames.filter((frame, i) => !i || frame.id !== frames[i - 1].id || frame.src !== frames[i - 1].src
    || frame.complete !== frames[i - 1].complete || frame.width !== frames[i - 1].width);
  return { frames, transitions, events: result.events.map(event => ({ ...event, src: short(event.src), t: Math.round(event.t * 10) / 10 })) };
}

async function imageState(page: Page) {
  return page.locator(main).evaluate((img: HTMLImageElement) => ({ src: img.src, complete: img.complete, width: img.naturalWidth }));
}

test("A: expired Detail falls back", async ({ page }, info) => {
  const p = await setup(page, info.outputPath("vite-cache"));
  try {
    const mark = p.byId.length;
    await startObservation(page);
    await cell(page).dblclick();
    await expect.poll(async () => (await imageState(page)).width).toBe(64);
    await pause(500);
    const state = await imageState(page);
    const observation = await finishObservation(page);
    const failure = observation.events.find(event => event.type === "error" && event.src?.includes("sig=old"));
    const loaded = observation.events.find(event => event.type === "load" && event.src?.includes("/thumb/"));
    const evidence = { canonical: p.delivery, byIdControlLink: p.byIdLink, displayed: { ...state, src: short(state.src) }, frames: observation.transitions,
      sampledFrames: observation.frames.length, events: observation.events, failureToThumbnailMs: failure && loaded ? +(loaded.t - failure.t).toFixed(1) : null,
      byId: p.byId.slice(mark) };
    console.log("A_EXPIRED_DETAIL", JSON.stringify(evidence));
    expect(state.width).toBe(64);
    expect(state.src).toContain("/__expiry/thumb/local-0.svg");
    expect(failure).toBeTruthy();
    expect(loaded).toBeTruthy();
    expect(p.byId.slice(mark)).toEqual([]);
  } finally { await p.fixture.close(); }
});

test("B: grid fullscreen with expired picture", async ({ page }, info) => {
  const p = await setup(page, info.outputPath("vite-cache"));
  try {
    await cell(page).click();
    expect(await page.evaluate(async () => {
      // @ts-expect-error Vite resolves app imports in the browser.
      const { useSearchStore } = await import("/src/stores/search-store.ts");
      return useSearchStore.getState().focusedImageId;
    })).toBe("local-0");
    const mark = p.byId.length;
    await page.keyboard.press("f");
    try {
      await page.waitForFunction(() => document.fullscreenElement?.hasAttribute("data-fullscreen-preview"), null, { timeout: 3000 });
    } catch {
      console.log("B_FULLSCREEN", JSON.stringify({ entered: false, fullscreenEnabled: await page.evaluate(() => document.fullscreenEnabled), byId: p.byId.slice(mark) }));
      test.skip(true, "Headless browser did not enter fullscreen");
    }
    const image = page.locator('[data-fullscreen-preview="active"] img');
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 0)).toBe(true);
    await pause(500);
    const state = await image.evaluate((img: HTMLImageElement) => ({ src: img.src, complete: img.complete, width: img.naturalWidth }));
    console.log("B_FULLSCREEN", JSON.stringify({ available: true, displayed: { ...state, src: short(state.src) }, byId: p.byId.slice(mark), media: p.media }));
    expect(state.src).toContain("sig=old");
    expect(state.width).toBe(0);
    expect(p.byId.slice(mark)).toEqual([]);
  } finally { await p.fixture.close(); }
});

test("C: publishing a new link after the full picture is painted", async ({ page }, info) => {
  const p = await setup(page, info.outputPath("vite-cache"), "new");
  try {
    await cell(page).dblclick();
    await expect.poll(async () => (await imageState(page)).width).toBe(700);
    await startObservation(page);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    await page.evaluate(async () => {
      // @ts-expect-error Vite resolves app imports in the browser.
      const { useSearchStore } = await import("/src/stores/search-store.ts");
      // @ts-expect-error Vite resolves app imports in the browser.
      const { publishImages } = await import("/src/lib/image-publication.ts");
      const image = useSearchStore.getState().results.find((item: { id: string }) => item?.id === "local-0");
      publishImages([{ image: { ...image, __mediaLinks: { ...image.__mediaLinks, optimised: "/__expiry/full/local-0.jpg?sig=other" } } }]);
    });
    await expect.poll(async () => (await imageState(page)).src).toContain("sig=other");
    await expect.poll(async () => (await imageState(page)).width).toBe(700);
    await pause(150);
    const observation = await finishObservation(page);
    const incomplete = observation.frames.filter(frame => frame.src && (!frame.complete || frame.width === 0));
    console.log("C_REPUBLICATION", JSON.stringify({ media: p.media.filter(item => item.id === "local-0"), frames: observation.transitions,
      sampledFrames: observation.frames.length, incompleteFrames: incomplete.length, events: observation.events }));
    expect(p.media.some(item => item.id === "local-0" && item.sig === "other" && item.status === 200)).toBe(true);
    expect(incomplete.length).toBeGreaterThan(0);
  } finally { await p.fixture.close(); }
});

test("D: expired pictures during eight rapid steps", async ({ page }, info) => {
  const p = await setup(page, info.outputPath("vite-cache"));
  try {
    const mark = p.byId.length;
    const mediaMark = p.media.length;
    const failureMark = p.failedMedia.length;
    await cell(page).dblclick();
    await expect(page.locator('[data-detail-image-id="local-0"]')).toBeVisible();
    for (let i = 0; i < 8; i++) { await page.keyboard.press("ArrowRight"); await pause(50); }
    await expect(page.locator('[data-detail-image-id="local-8"]')).toBeVisible();
    await expect.poll(async () => (await imageState(page)).width).toBe(64);
    await pause(1200);
    const state = await imageState(page);
    const media = p.media.slice(mediaMark);
    const counts: Record<string, number> = {};
    for (const item of media) counts[`${item.sig}:${item.status}`] = (counts[`${item.sig}:${item.status}`] ?? 0) + 1;
    console.log("D_STEPPING", JSON.stringify({ byId: p.byId.slice(mark), counts, media, failedMedia: p.failedMedia.slice(failureMark), displayed: { ...state, src: short(state.src) } }));
    expect(state.src).toContain("/__expiry/thumb/local-8.svg");
    expect(media.some(item => item.sig === "old" && item.status === 403)).toBe(true);
  } finally { await p.fixture.close(); }
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("E: swipe to an expired picture", async ({ page }, info) => {
    const p = await setup(page, info.outputPath("vite-cache"));
    try {
      await cell(page).tap();
      await expect(page.locator('[data-detail-image-id="local-0"]')).toBeVisible();
      await expect.poll(async () => (await imageState(page)).width).toBe(64);
      const next = page.locator('[data-detail-page="next"] img');
      await expect.poll(() => next.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 64)).toBe(true);
      await startObservation(page);
      const surface = page.getByTestId("detail-image-container");
      const bounds = (await surface.boundingBox())!;
      const x = bounds.x + bounds.width * 0.8;
      const y = Math.min(bounds.y + bounds.height * 0.2, 814);
      const cdp = await page.context().newCDPSession(page);
      try {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        for (let step = 1; step <= 6; step++) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - 200 * step / 6, y }] });
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } finally { await cdp.detach(); }
      await expect(page.locator('[data-detail-image-id="local-1"]')).toBeVisible();
      await pause(600);
      const state = await imageState(page);
      const observation = await finishObservation(page);
      const notReady = observation.frames.filter(frame => !frame.src || !frame.complete || frame.width !== 64);
      console.log("E_MOBILE_SWIPE", JSON.stringify({ frames: observation.transitions, sampledFrames: observation.frames.length,
        nonThumbnailReadyFrames: notReady.length, events: observation.events, displayed: { ...state, src: short(state.src) }, media: p.media }));
      expect(state.src).toContain("/__expiry/thumb/local-1.svg");
      expect(state.width).toBe(64);
    } finally { await p.fixture.close(); }
  });
});
