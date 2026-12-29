import type { Page } from "@playwright/test";
import { test, expect, type KupuaHelpers } from "../shared/helpers";
import { getDensityChangeButton, waitForDensityRow, type Density } from "../shared/density-selection";
import { disposeFormFixture, enableFormDensity, measuredDensityJourney, unfocusedDensityRoundTrips } from "../shared/browse-density";

test.afterEach(async ({ page }) => { await disposeFormFixture(page); });

test("U2 measured windowed density preserves natural geometry and drafts", async ({ kupua }) => {
  await measuredDensityJourney(kupua);
});

const region = (page: Page) => page.getByRole("region", { name: "Image results justified", exact: true });

async function settled(page: Page) {
  await page.waitForFunction(() => {
    const state = (window as any).__kupua_store__.getState();
    return !state.loading && !state._browseNavigation && !state._extendForwardInFlight && !state._extendBackwardInFlight;
  });
}

async function start(kupua: KupuaHelpers, page: Page, project: string) {
  await kupua.startSearch();
  await settled(page);
  expect(await page.evaluate(() => (window as any).__kupua_store__.getState().dataSource.constructor.name)).toBe("ElasticsearchDataSource");
  await density(page, "justified");
  await expect(region(page)).toBeVisible();
  await expect(kupua.scrubber).toHaveAttribute("data-scrubber-mode", project.endsWith("indexed") ? "indexed" : "seek");
  await page.waitForFunction(() => (window as any).__kupua_store__.getState().results.length > 96);
}

async function seek(page: Page, ratio: number) {
  const generation = await page.evaluate(() => (window as any).__kupua_store__.getState()._seekGeneration);
  const track = page.getByTestId("scrubber-track");
  const rect = (await track.boundingBox())!;
  await track.click({ position: { x: rect.width / 2, y: rect.height * ratio } });
  await page.waitForFunction(generation => (window as any).__kupua_store__.getState()._seekGeneration > generation, generation);
  await settled(page);
  await page.waitForFunction(() => {
    const container = document.querySelector('[aria-label="Image results justified"]')!;
    const bounds = container.getBoundingClientRect();
    return Array.from(container.querySelectorAll('[data-image-id]')).some(cell => {
      const rect = cell.getBoundingClientRect();
      return rect.top > bounds.top && rect.bottom < bounds.bottom;
    });
  });
}

async function placement(page: Page, id: string) {
  return page.evaluate(id => {
    const container = document.querySelector('[aria-label^="Image results "]')!;
    const cell = container.querySelector(`[data-image-id="${CSS.escape(id)}"]`);
    const rect = cell?.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    return rect ? { y: rect.top - bounds.top, x: rect.left - bounds.left, height: rect.height, viewport: container.clientHeight }
      : { y: Infinity, x: Infinity, height: 0, viewport: container.clientHeight };
  }, id);
}

async function focus(kupua: KupuaHelpers, page: Page) {
  const point = await kupua.waitForHitTestedImagePoint({ view: "justified", topInset: 100 });
  await page.mouse.click(point.x, point.y);
  const id = await kupua.getFocusedImageId();
  expect(id).toBeTruthy();
  return id!;
}

async function density(page: Page, target: Density, imageId?: string) {
  const button = await getDensityChangeButton(page, target);
  if (button) {
    const generation = await page.evaluate(() => (window as any).__kupua_getDensityRestoreGeneration__());
    await button.click();
    await page.waitForFunction(generation => (window as any).__kupua_getDensityRestoreGeneration__() > generation, generation);
  }
  await expect(page.getByRole("region", { name: `Image results ${target}`, exact: true })).toBeVisible();
  if (imageId) await waitForDensityRow(page, target, imageId);
}

async function pinch(page: Page, type: "touchstart" | "touchmove" | "touchend" | "touchcancel", factor = 1) {
  await region(page).evaluate((element, { type, factor }) => {
    const bounds = element.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: type === "touchend" || type === "touchcancel" ? [] : [
      { identifier: 1, target: element, clientX: x - 100 * factor, clientY: y - 100 * factor },
      { identifier: 2, target: element, clientX: x + 100 * factor, clientY: y + 100 * factor },
    ] });
    element.dispatchEvent(event);
  }, { type, factor });
}

async function fixtureThumbnails(page: Page) {
  await page.addInitScript(() => {
    const prefs = JSON.parse(localStorage.getItem("kupua-ui-prefs") ?? '{"state":{}}');
    localStorage.setItem("kupua-ui-prefs", JSON.stringify({ ...prefs, state: { ...prefs.state, blurGraphicImages: false } }));
  });
  const thumbnail = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="120"><rect width="180" height="120" fill="#678"/></svg>')}`;
  await page.route("**/src/lib/image-urls.ts", route => route.fulfill({
    contentType: "application/javascript",
    body: `export const thumbnailsEnabled = true;
      export const isSamePictureLink = (held, next) => held === next;
      export const getThumbnailUrl = () => ${JSON.stringify(thumbnail)};
      export const getFullImageUrl = getThumbnailUrl;
      export const getZoomImageUrl = getThumbnailUrl;`,
  }));
}

async function readyThumbnails(page: Page) {
  await region(page).evaluate(element => {
    for (const image of element.querySelectorAll("img")) image.loading = "eager";
  });
  await page.waitForFunction(() => {
    const images = Array.from(document.querySelectorAll<HTMLImageElement>('[aria-label="Image results justified"] img'));
    return images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0 && !image.classList.contains("blur-lg"));
  });
}

test("Justified pinch previews continuously, cancels cleanly and preserves the focus anchor", async ({ kupua, page }, testInfo) => {
  await fixtureThumbnails(page);
  await start(kupua, page, testInfo.project.name);
  await seek(page, 0.45);
  const id = await focus(kupua, page);
  const before = await placement(page, id);
  const offset = await page.evaluate(() => Number(sessionStorage.getItem("kupua-justified-zoom") ?? 0));
  const preview = page.locator("[data-justified-zoom-preview]");
  await readyThumbnails(page);
  try {
    await pinch(page, "touchstart");
    await pinch(page, "touchmove", 0.95);
    const renderer = preview.locator("[data-zoom-morph-renderer=dom]");
    await expect(renderer).toBeVisible();
    const pose = () => renderer.evaluate(element => Array.from(element.children, tile => tile.getAttribute("style")).join("|"));
    const initialPose = await pose();
    await pinch(page, "touchmove", 0.8);
    await expect.poll(pose).not.toBe(initialPose);
    expect(await page.evaluate(() => Number(sessionStorage.getItem("kupua-justified-zoom") ?? 0))).toBe(offset);
    await pinch(page, "touchcancel");
    await expect(preview).toHaveCount(0);
    expect(await kupua.getFocusedImageId()).toBe(id);
    expect(Math.abs((await placement(page, id)).y - before.y)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => Number(sessionStorage.getItem("kupua-justified-zoom") ?? 0))).toBe(offset);
    await readyThumbnails(page);
    await pinch(page, "touchstart");
    await pinch(page, "touchmove", 1.3);
    await expect(preview.locator("[data-zoom-morph-renderer=dom]")).toBeVisible();
    await pinch(page, "touchend");
    await expect(preview).toHaveCount(0);
    expect(await page.evaluate(() => Number(sessionStorage.getItem("kupua-justified-zoom") ?? 0))).toBe(offset + 1);
    expect(await kupua.getFocusedImageId()).toBe(id);
    expect(Math.abs((await placement(page, id)).y - before.y)).toBeLessThanOrEqual(1);
  } finally {
    await pinch(page, "touchcancel");
  }
});

test("dense Retina Justified uses bounded DOM tiles without per-move node creation", async ({ kupua, page }, testInfo) => {
  await fixtureThumbnails(page);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 2560, height: 1440, deviceScaleFactor: 2, mobile: false });
    await start(kupua, page, testInfo.project.name);
    await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); });
    for (let n = 0; n < 2; n++) {
      await page.keyboard.press("-");
      await expect(page.locator("[data-justified-zoom-preview]")).toHaveCount(0);
    }
    expect(await page.evaluate(() => Number(sessionStorage.getItem("kupua-justified-zoom") ?? 0))).toBe(-2);
    await readyThumbnails(page);
    await pinch(page, "touchstart");
    await pinch(page, "touchmove", 1.25);
    await expect(page.locator("[data-zoom-morph-renderer=dom]")).toBeVisible();
    const evidence = await page.evaluate(async () => {
      const root = document.querySelector("[data-justified-zoom-preview]")!;
      const clones = root.querySelectorAll("img").length;
      let added = 0;
      const observer = new MutationObserver(records => { for (const record of records) added += record.addedNodes.length; });
      observer.observe(root, { childList: true, subtree: true });
      try {
        const container = document.querySelector('[aria-label="Image results justified"]')!;
        const bounds = container.getBoundingClientRect();
        for (let frame = 0; frame < 5; frame++) {
          for (let n = 0; n < 12; n++) {
            const event = new Event("touchmove", { bubbles: true, cancelable: true });
            const d = 120 + frame;
            Object.defineProperty(event, "touches", { value: [
              { identifier: 1, target: container, clientX: bounds.left + 200 - d, clientY: bounds.top + 300 - d },
              { identifier: 2, target: container, clientX: bounds.left + 200 + d, clientY: bounds.top + 300 + d },
            ] });
            container.dispatchEvent(event);
          }
          await new Promise(requestAnimationFrame);
        }
        return { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, clones, added,
          tracks: root.querySelector("[data-zoom-morph-renderer=dom]")!.children.length,
          sourceClones: root.querySelectorAll("[data-zoom-source] img").length };
      } finally { observer.disconnect(); }
    });
    expect(evidence).toMatchObject({ width: 2560, height: 1440, dpr: 2, added: 0 });
    expect(evidence.clones).toBeGreaterThan(0);
    expect(evidence.clones).toBeLessThanOrEqual(320 * 3);
    expect(evidence.tracks).toBeGreaterThan(0);
    expect(evidence.tracks).toBeLessThanOrEqual(320);
    expect(evidence.sourceClones).toBeGreaterThan(0);
    expect(evidence.sourceClones).toBeLessThanOrEqual(320);
    await pinch(page, "touchend");
    await expect(page.locator("[data-justified-zoom-preview]")).toHaveCount(0);
    const prevented = await region(page).evaluate(element => {
      const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -40, clientX: 500, clientY: 500 });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(true);
    await expect.poll(() => page.evaluate(() => Number(sessionStorage.getItem("kupua-justified-zoom") ?? 0))).toBe(0);
    await expect(page.locator("[data-justified-zoom-preview]")).toHaveCount(0);
  } finally {
    await pinch(page, "touchcancel");
    await cdp.send("Emulation.clearDeviceMetricsOverride");
    await cdp.detach();
  }
});

for (const layout of ["grid", "justified"] as const) {
  test(`stopped prepend does not predict forward travel (${layout})`, async ({ kupua, page }) => {
    await kupua.startSearch();
    await page.setViewportSize({ width: 1720, height: 960 });
    await density(page, layout);
    const origin = new URL(page.url()).origin;
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin && !/^\/(es|api|grid-|s3|imgproxy|bedrock)/.test(url.pathname)
        ? route.fallback() : route.fulfill({ status: 404, body: "isolated fixture" });
    });
    await page.evaluate(async () => {
      const path = "/src/dal/mock-data-source.ts";
      const { MockDataSource } = await import(path);
      const store = (window as any).__kupua_store__;
      store.setState({ dataSource: new MockDataSource(70000) });
      await store.getState().search();
      await store.getState().seek(28000);
    });
    await settled(page);
    await page.evaluate(async () => {
      const path = "/src/lib/image-offset-cache.ts";
      const { getRetainedSortValues, buildSearchKey } = await import(path);
      const state = (window as any).__kupua_store__.getState();
      const image = state.results[Math.floor(state.results.length / 2)];
      const cursor = getRetainedSortValues(image.id, buildSearchKey(state.params));
      if (!cursor) throw new Error("Synthetic source cursor missing");
      await state.restoreAroundCursor(image.id, cursor, state.imagePositions.get(image.id), true);
    });
    await settled(page);
    const results = page.getByRole("region", { name: `Image results ${layout}`, exact: true });
    await expect(results.locator("[data-image-id]").first()).toBeAttached();
    const centeringCalls = await page.evaluate(async () => {
      const bridge = (window as any).__kupua_scrollFocusedIntoView__;
      if (typeof bridge !== "function") throw new Error("Mounted scroll-to-focus callback unavailable");
      let calls = 0;
      const observed = () => { calls++; bridge(); };
      (window as any).__kupua_scrollFocusedIntoView__ = observed;
      try {
        const scroll = (window as any).__kupua_scrollFocusedIntoView__;
        scroll();
        return calls;
      } finally {
        if ((window as any).__kupua_scrollFocusedIntoView__ === observed) {
          (window as any).__kupua_scrollFocusedIntoView__ = bridge;
        }
      }
    });
    expect(centeringCalls).toBe(1);
    await page.waitForTimeout(300);
    await settled(page);
    await page.evaluate(layout => {
      const store = (window as any).__kupua_store__;
      const state = store.getState();
      state.setFocusedImageId(null);
      const source = state.dataSource;
      const original = source.searchAfter;
      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      let releaseSecond!: () => void;
      const secondGate = new Promise<void>(resolve => { releaseSecond = resolve; });
      const probe = { reads: [] as boolean[], release, releaseSecond, held: false, lastRead: performance.now(),
        generation: state._prependGeneration, initialLength: state.results.length,
        anchor: "", top: 0, rowTop: 0, translateY: 0, layout, restore: () => { source.searchAfter = original; } };
      (window as any).__velocityRegression = probe;
      source.searchAfter = async (...args: unknown[]) => {
        const backward = Boolean(args[4]);
        probe.reads.push(backward);
        const readNumber = probe.reads.length;
        probe.lastRead = performance.now();
        if (probe.reads.length > 4) throw new Error("Synthetic refill budget exceeded");
        if (backward && !probe.held) { probe.held = true; await gate; }
        else if (backward) {
          await new Promise(resolve => setTimeout(resolve, 900));
          if (readNumber === 2) await secondGate;
        }
        return original.apply(source, args);
      };
    }, layout);
    try {
      const initialLength = await page.evaluate(() => (window as any).__velocityRegression.initialLength);
      expect(initialLength).toBeGreaterThanOrEqual(190);
      expect(initialLength).toBeLessThanOrEqual(201);
      await results.hover();
      const scrollTop = await results.evaluate(element => element.scrollTop);
      expect(scrollTop).toBeGreaterThan(0);
      await page.mouse.wheel(0, -scrollTop);
      await page.waitForFunction(() => (window as any).__velocityRegression.held);
      await page.evaluate(() => {
        const probe = (window as any).__velocityRegression;
        const container = document.querySelector(`[aria-label="Image results ${probe.layout}"]`)!;
        probe.anchor = (window as any).__kupua_getViewportAnchorId__();
        const cell = container.querySelector(`[data-image-id="${CSS.escape(probe.anchor)}"]`)!;
        probe.top = cell.getBoundingClientRect().top - container.getBoundingClientRect().top;
        probe.release();
      });
      await page.waitForFunction(() => {
        const probe = (window as any).__velocityRegression;
        const state = (window as any).__kupua_store__.getState();
        return state._prependGeneration > probe.generation && !state._extendForwardInFlight &&
          !state._extendBackwardInFlight && performance.now() - probe.lastRead > 1200;
      });
      await expect.poll(() => page.evaluate(() => {
        const probe = (window as any).__velocityRegression;
        const container = document.querySelector(`[aria-label="Image results ${probe.layout}"]`)!;
        const cell = container.querySelector(`[data-image-id="${CSS.escape(probe.anchor)}"]`);
        return cell ? Math.abs(cell.getBoundingClientRect().top - container.getBoundingClientRect().top - probe.top) : Infinity;
      })).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => (window as any).__velocityRegression.reads)).toEqual([true]);
      expect(await page.evaluate(() => Boolean((window as any).__kupua_store__.getState().error))).toBe(false);
      const headroom = await page.evaluate(async () => {
        const path = "/src/lib/scroll-geometry-ref.ts";
        const { getLayoutGeometry, getLayoutRow } = await import(path);
        const geometry = getLayoutGeometry();
        const probe = (window as any).__velocityRegression;
        const container = document.querySelector<HTMLElement>(`[aria-label="Image results ${probe.layout}"]`)!;
        const bottom = container.scrollTop + container.clientHeight - 0.01;
        const lastRow = "layout" in geometry ? geometry.window?.rowAtOffset(bottom)
          : getLayoutRow(geometry, Math.floor(bottom / geometry.rowHeight));
        if (!lastRow) throw new Error("Synthetic viewport geometry missing");
        return (window as any).__kupua_store__.getState().results.length - lastRow.lastItemIndex;
      });
      expect(headroom).toBeGreaterThan(50);
      expect(headroom).toBeLessThanOrEqual(200);
      const generation = await page.evaluate(() => (window as any).__kupua_store__.getState()._prependGeneration);
      await results.evaluate(element => { element.scrollTop = 0; });
      await page.waitForFunction(() => (window as any).__velocityRegression.reads.length === 2);
      await page.evaluate(async generation => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const probe = (window as any).__velocityRegression;
        const state = (window as any).__kupua_store__.getState();
        if (state._prependGeneration !== generation || !state._extendBackwardInFlight) {
          throw new Error("Second prepend published before anchor capture");
        }
        const container = document.querySelector(`[aria-label="Image results ${probe.layout}"]`)!;
        probe.anchor = (window as any).__kupua_getViewportAnchorId__();
        const cell = container.querySelector(`[data-image-id="${CSS.escape(probe.anchor)}"]`)!;
        probe.top = cell.getBoundingClientRect().top - container.getBoundingClientRect().top;
        probe.rowTop = cell.parentElement!.getBoundingClientRect().top - container.getBoundingClientRect().top;
        const style = getComputedStyle(cell);
        probe.translateY = style.animationName.includes("kupua-arrive") ? Number.parseFloat(style.translate.split(" ")[1] ?? "0") : 0;
        probe.releaseSecond();
      }, generation);
      await page.waitForFunction(generation => {
        const probe = (window as any).__velocityRegression;
        const state = (window as any).__kupua_store__.getState();
        return state._prependGeneration > generation && !state._extendForwardInFlight &&
          !state._extendBackwardInFlight && performance.now() - probe.lastRead > 1200;
      }, generation);
      expect(await page.evaluate(() => (window as any).__velocityRegression.reads)).toEqual([true, true]);
      const finalPlacement = await page.evaluate(() => {
        const probe = (window as any).__velocityRegression;
        const container = document.querySelector(`[aria-label="Image results ${probe.layout}"]`)!;
        const cell = container.querySelector(`[data-image-id="${CSS.escape(probe.anchor)}"]`);
        if (!cell) return { rowDrift: Infinity, unexplainedCellDrift: Infinity, initialTranslation: probe.translateY };
        const style = getComputedStyle(cell);
        const translateY = style.animationName.includes("kupua-arrive") ? Number.parseFloat(style.translate.split(" ")[1] ?? "0") : 0;
        const bounds = container.getBoundingClientRect();
        return { rowDrift: Math.abs(cell.parentElement!.getBoundingClientRect().top - bounds.top - probe.rowTop),
          unexplainedCellDrift: Math.abs(cell.getBoundingClientRect().top - bounds.top - probe.top - (translateY - probe.translateY)),
          initialTranslation: probe.translateY };
      });
      expect(finalPlacement.rowDrift).toBeLessThanOrEqual(1);
      expect(finalPlacement.unexplainedCellDrift).toBeLessThanOrEqual(1);
      expect(Math.abs(finalPlacement.initialTranslation)).toBeLessThanOrEqual(8);
      expect(await page.evaluate(() => Boolean((window as any).__kupua_store__.getState().error))).toBe(false);
    } finally {
      await page.evaluate(() => {
        const probe = (window as any).__velocityRegression;
        probe?.release();
        probe?.releaseSecond();
        probe?.restore();
        delete (window as any).__velocityRegression;
      });
    }
  });
}

test("windowed unfocused density cycles retain placement until new browsing", async ({ kupua, page }, info) => {
  await start(kupua, page, info.project.name);
  await seek(page, 0.4);
  await unfocusedDensityRoundTrips(kupua);
});

test("technical block seams fill the row and preserve their anchor through reflow and density changes", async ({ kupua, page }, info) => {
  await page.setViewportSize({ width: 914, height: 900 });
  await start(kupua, page, info.project.name);
  const id = await page.evaluate(async () => {
    const path = "/src/dal/es-config.ts";
    if (!(await import(path)).IS_LOCAL_ES) throw new Error("Local-only fixture");
    const store = (window as any).__kupua_store__;
    const results = store.getState().results.map((image: any, index: number) => {
      const dimensions = { width: index % 48 === 42 ? 1000 : index % 48 >= 46 ? 67 : 150, height: 100 };
      return { ...image, source: { ...image.source, dimensions, orientedDimensions: dimensions } };
    });
    store.setState({ results });
    return results[47].id as string;
  });
  await region(page).evaluate(element => { element.scrollTop = 2000; });
  const cell = region(page).locator(`[data-image-id="${id}"]`);
  await expect(cell).toBeAttached();
  await cell.scrollIntoViewIfNeeded();
  const point = await kupua.waitForHitTestedImagePoint({ view: "justified", imageId: id });
  await page.mouse.click(point.x, point.y);
  expect(await kupua.getFocusedImageId()).toBe(id);
  const before = await placement(page, id);
  for (const width of [914, 404, 914]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(id => {
      const container = document.querySelector('[aria-label="Image results justified"]');
      const element = container?.querySelector(`[data-image-id="${CSS.escape(id)}"]`);
      return container && element
        ? Math.abs(element.getBoundingClientRect().right - container.getBoundingClientRect().left - container.clientWidth)
        : Infinity;
    }, id)).toBeLessThan(1);
    await expect.poll(async () => Math.abs((await placement(page, id)).y - before.y)).toBeLessThan(1);
    const ratio = await cell.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return rect.width / rect.height;
    });
    expect(ratio).toBeCloseTo(0.67, 2);
  }
  await density(page, "table");
  await density(page, "justified");
  await expect.poll(async () => Math.abs((await placement(page, id)).y - before.y)).toBeLessThan(1);
  expect(await kupua.getFocusedImageId()).toBe(id);
});

test("off-buffer vertical navigation recovers focus and uses the destination's next row", async ({ kupua, page }, info) => {
  await start(kupua, page, info.project.name);
  await seek(page, 0.3);
  const original = await focus(kupua, page);
  await seek(page, 0.8);
  expect(await page.evaluate(id => (window as any).__kupua_store__.getState().imagePositions.has(id), original)).toBe(false);
  const intent = await page.evaluate(() => (window as any).__kupua_store__.getState()._focusIntent);
  await page.keyboard.press("ArrowDown");
  await page.waitForFunction(({ original, intent }) => {
    const state = (window as any).__kupua_store__.getState();
    return state._focusIntent > intent && !state.loading && state._pendingFocusDelta === null &&
      state.focusedImageId !== original && state.imagePositions.has(original);
  }, { original, intent });
  await settled(page);
  await expect.poll(async () => page.evaluate(original => {
    const container = document.querySelector('[aria-label="Image results justified"]')!;
    const cells = Array.from(container.querySelectorAll<HTMLElement>("[data-grid-cell]"));
    const anchor = cells.find(cell => cell.dataset.imageId === original);
    if (!anchor) return false;
    const box = anchor.getBoundingClientRect();
    const below = cells.map(cell => ({ id: cell.dataset.imageId, box: cell.getBoundingClientRect() }))
      .filter(cell => cell.box.top > box.top + 1);
    if (!below.length) return false;
    const nextTop = Math.min(...below.map(cell => cell.box.top));
    const row = below.filter(cell => Math.abs(cell.box.top - nextTop) < 1);
    row.sort((a, b) => Math.abs(a.box.left + a.box.width / 2 - box.left - box.width / 2) -
      Math.abs(b.box.left + b.box.width / 2 - box.left - box.width / 2));
    return row[0].id === (window as any).__kupua_store__.getState().focusedImageId;
  }, original)).toBe(true);
});

test("windowed density, panel, history and traversed detail preserve identity and placement", async ({ kupua, page }, info) => {
  await start(kupua, page, info.project.name);
  const generation = await page.evaluate(() => (window as any).__kupua_getDensityRestoreGeneration__());
  await density(page, "justified");
  expect(await page.evaluate(() => (window as any).__kupua_getDensityRestoreGeneration__())).toBe(generation);
  await seek(page, 0.4);
  const id = await focus(kupua, page);
  const before = (await placement(page, id))!;
  for (let cycle = 0; cycle < 2; cycle++) {
    await density(page, "table");
    await density(page, "grid");
    await density(page, "justified");
    await expect.poll(async () => Math.abs((await placement(page, id))!.y - before.y)).toBeLessThan(1);
  }
  await page.getByRole("button", { name: "Show Details panel", exact: true }).click();
  await expect.poll(async () => Math.abs((await placement(page, id))!.y - before.y)).toBeLessThan(1);
  await page.getByRole("button", { name: "Hide Details panel", exact: true }).click();
  await expect.poll(async () => Math.abs((await placement(page, id))!.y - before.y)).toBeLessThan(1);
  const key = await page.evaluate(() => (window as any).__kupua_getKupuaKey__());
  await page.getByRole("button", { name: "Sort descending, click to sort ascending", exact: true }).click();
  await page.waitForFunction(() => {
    const state = (window as any).__kupua_store__.getState();
    return state.params.orderBy === "uploadTime" && state._searchContinuity?.phase === "placed" && !state.loading;
  });
  await page.goBack();
  await page.waitForFunction(key => (window as any).__kupua_getKupuaKey__() === key &&
    (window as any).__kupua_store__.getState()._searchContinuity?.phase === "placed", key);
  await expect.poll(async () => Math.abs((await placement(page, id))!.y - before.y)).toBeLessThan(1);
  for (const source of ["grid", "justified", "table"] as const) {
    await density(page, source, id);
    const departure = await placement(page, id);
    expect(departure.y).toBeGreaterThan(0);
    expect(departure.y + departure.height).toBeLessThan(departure.viewport);
    await page.getByRole("button", { name: "Sort descending, click to sort ascending", exact: true }).click();
    await page.waitForFunction(() => {
      const state = (window as any).__kupua_store__.getState();
      return state.params.orderBy === "uploadTime" && !state.loading && state._searchContinuity?.phase === "placed";
    });
    expect(await page.evaluate(key => (window as any).__kupua_inspectSnapshot__(key)?.anchorImageId, key)).toBe(id);
    await density(page, source === "table" ? "justified" : "table");
    await page.goBack();
    await page.waitForFunction(key => {
      const state = (window as any).__kupua_store__.getState();
      return (window as any).__kupua_getKupuaKey__() === key && !state.loading
        && state._searchContinuity?.provenance === "history" && state._searchContinuity.phase === "placed";
    }, key);
    await density(page, source);
    await expect.poll(async () => Math.abs((await placement(page, id)).y - departure.y)).toBeLessThan(1);
    expect(await kupua.getFocusedImageId()).toBe(id);
    expect(await page.evaluate(() => (window as any).__kupua_selection_store__.getState().selectedIds.size)).toBe(0);
  }
  await density(page, "justified");
  const point = await kupua.waitForHitTestedImagePoint({ view: "justified", imageId: id });
  await page.mouse.dblclick(point.x, point.y);
  await expect(page.locator("[data-detail-image-id]")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(id => new URL(location.href).searchParams.get("image") !== id, id);
  const traversed = await page.evaluate(() => new URL(location.href).searchParams.get("image")!);
  await kupua.closeDetailViaBackspace();
  await expect.poll(async () => {
    const rect = await placement(page, traversed);
    return rect ? Math.abs(rect.y + rect.height / 2 - rect.viewport / 2) : Infinity;
  }).toBeLessThan(5);
  await page.keyboard.press("f");
  await page.waitForFunction(() => document.fullscreenElement !== null && document.querySelector('[data-fullscreen-preview="active"]'));
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(id => (window as any).__kupua_store__.getState().focusedImageId !== id, traversed);
  const fullTarget = await kupua.getFocusedImageId();
  await page.keyboard.press("Backspace");
  await page.waitForFunction(() => document.fullscreenElement === null && !document.querySelector('[data-fullscreen-preview="active"]'));
  await expect.poll(async () => {
    const rect = await placement(page, fullTarget!);
    return Math.abs(rect.y + rect.height / 2 - rect.viewport / 2);
  }).toBeLessThan(5);
});

test("append repacks a visible temporary tail while preserving the elected viewport image", async ({ kupua, page }, info) => {
  await page.setViewportSize({ width: 914, height: 200 });
  await kupua.startSearch();
  await settled(page);
  await page.evaluate(async () => {
    const path = "/src/dal/es-config.ts";
    if (!(await import(path)).IS_LOCAL_ES) throw new Error("Local-only fixture");
    const source = (window as any).__kupua_store__.getState().dataSource;
    const original = source.searchAfter;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const probe = { calls: 0, appendedIds: [] as string[], release,
      cleanup: () => { release(); source.searchAfter = original; delete (window as any).__justifiedTail; } };
    source.searchAfter = async function (...args: any[]) {
      const result = await original.apply(this, args);
      const hits = (args[1] === null ? result.hits.slice(0, 92) : result.hits).map((image: any) => {
        const dimensions = { width: 150, height: 100 };
        return { ...image, source: { ...image.source, dimensions, orientedDimensions: dimensions } };
      });
      if (args[1] !== null && args[4] !== true) {
        probe.calls++;
        probe.appendedIds = hits.map((image: any) => image.id);
        await gate;
      }
      return { ...result, hits, sortValues: result.sortValues.slice(0, hits.length) };
    };
    (window as any).__justifiedTail = probe;
  });
  try {
    // Publish the partial fixture before justified can retain any of its missing dimensions.
    await page.evaluate(() => (window as any).__kupua_store__.getState().search());
    await settled(page);
    expect(await page.evaluate(() => (window as any).__kupua_store__.getState().results.length)).toBe(92);
    await density(page, "justified");
    await expect(kupua.scrubber).toHaveAttribute("data-scrubber-mode", info.project.name.endsWith("indexed") ? "indexed" : "seek");
    // Density disposal blocks maintenance longer than the ordinary search cooldown.
    const cooldown = await page.evaluate(async () => {
      const path = "/src/constants/tuning.ts";
      return (await import(path)).SEARCH_FETCH_COOLDOWN_MS as number;
    });
    await page.waitForTimeout(cooldown + 50);
    await page.evaluate(() => {
      (window as any).__justifiedTail.work = (window as any).__kupua_store__.getState().extendForward();
    });
    await page.waitForFunction(() => (window as any).__justifiedTail.calls === 1);
    const id = await page.evaluate(async () => {
      const state = (window as any).__kupua_store__.getState();
      const path = "/src/lib/scroll-geometry-ref.ts";
      const row = (await import(path)).getLayoutGeometry().layout.getItemRow(91);
      const container = document.querySelector('[aria-label="Image results justified"]')!;
      container.scrollTop = row.top + row.height / 2 - container.clientHeight / 2;
      return state.results[91].id as string;
    });
    await page.waitForFunction(id => (window as any).__kupua_getViewportAnchorId__() === id, id);
    expect(await kupua.getFocusedImageId()).toBeNull();
    expect(await page.evaluate(() => (window as any).__kupua_store__.getState().results.length)).toBe(92);
    const before = await placement(page, id);
    const beforeScroll = await region(page).evaluate(element => element.scrollTop);
    expect(before.y).toBeLessThan(before.viewport);
    expect(before.y + before.height).toBeGreaterThan(0);
    await page.evaluate(() => (window as any).__justifiedTail.release());
    await page.evaluate(() => (window as any).__justifiedTail.work);
    await settled(page);
    expect(await page.evaluate(() => {
      const state = (window as any).__kupua_store__.getState();
      const probe = (window as any).__justifiedTail;
      return { calls: probe.calls, offset: state.bufferOffset, appended: probe.appendedIds.length,
        exactAppend: state.results.length === 92 + probe.appendedIds.length &&
          probe.appendedIds.every((id: string, index: number) => state.results[92 + index]?.id === id),
        unique: new Set(state.results.map((image: any) => image.id)).size === state.results.length };
    })).toMatchObject({ calls: 1, offset: 0, appended: 200, exactAppend: true, unique: true });
    await expect.poll(async () => {
      const after = await placement(page, id);
      const scroll = await region(page).evaluate(element => element.scrollTop);
      return Math.abs(after.y + scroll - before.y - beforeScroll);
    }).toBeGreaterThan(1);
    await expect.poll(async () => Math.abs((await placement(page, id)).y - before.y)).toBeLessThan(1);
    const after = await placement(page, id);
    const afterScroll = await region(page).evaluate(element => element.scrollTop);
    const contentDelta = after.y + afterScroll - before.y - beforeScroll;
    expect(Math.abs(afterScroll - beforeScroll - contentDelta)).toBeLessThan(1);
    const drift = await page.evaluate(async ({ id, y }) => {
      const container = document.querySelector('[aria-label="Image results justified"]')!;
      let maximum = 0;
      for (let frame = 0; frame < 12; frame++) {
        await new Promise(requestAnimationFrame);
        const cell = container.querySelector(`[data-image-id="${CSS.escape(id)}"]`)!;
        maximum = Math.max(maximum, Math.abs(cell.getBoundingClientRect().top - container.getBoundingClientRect().top - y));
      }
      return maximum;
    }, { id, y: before.y });
    expect(drift).toBeLessThan(1);
    expect(await kupua.getFocusedImageId()).toBeNull();
  } finally { await page.evaluate(() => (window as any).__justifiedTail?.cleanup()); }
});

for (const view of ["justified", "measured"] as const) {
test(`${view === "measured" ? "U2 measured" : "Justified"} delayed window maintenance retains the visible image without double compensation`, async ({ kupua, page }, info) => {
  await start(kupua, page, info.project.name);
  await seek(page, 0.4);
  if (view === "measured") {
    await enableFormDensity(page);
    await expect(page.getByRole("region", { name: "Image results form", exact: true })).toBeVisible();
  }
  await kupua.waitForExtendReady();
  await expect.poll(() => page.evaluate(async () => {
    const path = "/src/stores/search-store.ts";
    return (await import(path)).getWindowMaintenanceDelay();
  })).toBe(0);
  await page.evaluate(async () => {
    const store = (window as any).__kupua_store__;
    for (let page = 0; page < 4; page++) await store.getState().extendForward();
    const s = store.getState();
    if (s.results.length !== 1000) throw new Error("Fixture did not reach buffer capacity");
    const path = "/src/lib/scroll-geometry-ref.ts";
    const g = (await import(path)).getLayoutGeometry();
    const index = g.window.findItemIndex(s.results[500].id);
    document.querySelector('[aria-label^="Image results "]')!.scrollTop = g.layout.getItemRow(index).top - 200;
  });
  // Arrangement can trigger automatic maintenance; hold the next request, not an already-started one.
  await settled(page);
  await kupua.waitForExtendReady();
  const id = view === "justified" ? await focus(kupua, page) : await page.evaluate(() => {
    const id = (window as any).__kupua_getViewportAnchorId__();
    if (!id) throw new Error("Missing measured maintenance anchor");
    (window as any).__kupua_store__.getState().setFocusedImageId(id);
    return id as string;
  });
  const input = page.locator(`[data-image-id="${id}"]`).getByRole("textbox", { name: "Description", exact: true });
  if (view === "measured") await input.fill("Editing during window maintenance");
  await page.evaluate(async () => {
    const path = "/src/dal/es-config.ts";
    if (!(await import(path)).IS_LOCAL_ES) throw new Error("Local-only fixture");
    const source = (window as any).__kupua_store__.getState().dataSource;
    const original = source.searchAfter;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const probe = { calls: 0, release, cleanup: () => { release(); source.searchAfter = original; delete (window as any).__justifiedHold; } };
    source.searchAfter = async function (...args: any[]) {
      const result = await original.apply(this, args);
      if (args[4] === true) {
        probe.calls++;
        await gate;
      }
      return result;
    };
    (window as any).__justifiedHold = probe;
    (window as any).__justifiedWork = (window as any).__kupua_store__.getState().extendBackward();
  });
  try {
    await page.waitForFunction(() => (window as any).__justifiedHold.calls > 0);
    const before = (await placement(page, id))!;
    await page.evaluate(() => (window as any).__justifiedHold.release());
    await page.evaluate(() => (window as any).__justifiedWork);
    await settled(page);
    await expect.poll(async () => Math.abs((await placement(page, id))!.y - before.y)).toBeLessThan(1);
    await expect.poll(async () => Math.abs((await placement(page, id))!.x - before.x)).toBeLessThan(1);
    expect(await page.evaluate(() => (window as any).__justifiedHold.calls)).toBe(1);
    await expect.poll(() => page.evaluate(async () => {
      const path = "/src/stores/search-store.ts";
      return (await import(path)).getWindowMaintenanceDelay();
    })).toBe(0);
    const eviction = await page.evaluate(() => (window as any).__kupua_store__.getState()._forwardEvictGeneration);
    await page.evaluate(() => (window as any).__kupua_store__.getState().extendForward());
    await settled(page);
    expect(await page.evaluate(() => (window as any).__kupua_store__.getState()._forwardEvictGeneration)).toBe(eviction + 1);
    await expect.poll(async () => Math.abs((await placement(page, id)).y - before.y)).toBeLessThan(1);
    await expect.poll(async () => Math.abs((await placement(page, id)).x - before.x)).toBeLessThan(1);
    const state = await page.evaluate(() => {
      const state = (window as any).__kupua_store__.getState();
      return { length: state.results.length, unique: new Set(state.results.map((image: any) => image.id)).size,
        positions: state.results.every((image: any, index: number) => state.imagePositions.get(image.id) === state.bufferOffset + index) };
    });
    expect(state.length).toBeLessThanOrEqual(1000);
    expect(state.unique).toBe(state.length);
    expect(state.positions).toBe(true);
    if (view === "measured") {
      await expect(input).toHaveValue("Editing during window maintenance");
      await expect(input).toBeFocused();
      const bounds = await page.evaluate(async () => {
        const path = "/src/lib/scroll-geometry-ref.ts";
        const layout = (await import(path)).getLayoutGeometry().layout;
        const length = (window as any).__kupua_store__.getState().results.length;
        return { rows: layout.rowCount, measured: layout.measurements.size, length };
      });
      expect(bounds.rows).toBeLessThanOrEqual(bounds.length + 2);
      expect(bounds.measured).toBeLessThanOrEqual(bounds.length);
    }
  } finally {
    await page.evaluate(() => { (window as any).__justifiedHold?.cleanup(); delete (window as any).__justifiedWork; });
  }
});
}

test("pending native seek survives density switches and uses destination identity", async ({ kupua, page }, info) => {
  await start(kupua, page, info.project.name);
  await seek(page, 0.2);
  await page.evaluate(async () => {
    const path = "/src/dal/es-config.ts";
    if (!(await import(path)).IS_LOCAL_ES) throw new Error("Local-only fixture");
    const source = (window as any).__kupua_store__.getState().dataSource;
    const original = source.searchAfter;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const probe = { calls: 0, release, cleanup: () => { release(); source.searchAfter = original; delete (window as any).__justifiedHold; } };
    source.searchAfter = async function (...args: any[]) { const result = await original.apply(this, args); probe.calls++; await gate; return result; };
    (window as any).__justifiedHold = probe;
  });
  try {
    const track = page.getByTestId("scrubber-track");
    const rect = (await track.boundingBox())!;
    await track.click({ position: { x: rect.width / 2, y: rect.height * 0.75 } });
    await page.waitForFunction(() => (window as any).__justifiedHold.calls > 0);
    await page.getByRole("button", { name: "Table view", exact: true }).click();
    await page.getByRole("button", { name: "Justified view", exact: true }).click();
    await page.evaluate(() => (window as any).__justifiedHold.release());
    await settled(page);
    const state = await page.evaluate(() => {
      const state = (window as any).__kupua_store__.getState();
      return { offset: state.bufferOffset, total: state.total, focus: state.focusedImageId };
    });
    expect(state.offset / state.total).toBeGreaterThan(0.65);
    expect(state.focus).toBeNull();
    await expect(region(page).locator("[data-image-id]").first()).toBeAttached();
  } finally { await page.evaluate(() => (window as any).__justifiedHold?.cleanup()); }
});

test("selection, narrow reflow, phantom paging and empty queries remain usable", async ({ kupua, page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await start(kupua, page, info.project.name);
  await seek(page, 0.4);
  const id = await focus(kupua, page);
  const cell = region(page).locator(`[data-image-id="${id}"]`);
  await cell.hover();
  await cell.getByRole("button", { name: "Select image", exact: true }).click();
  await page.keyboard.press("PageDown");
  expect(await kupua.getFocusedImageId()).toBe(id);
  expect(await page.evaluate(() => (window as any).__kupua_selection_store__.getState().selectedIds.size)).toBe(1);
  await page.keyboard.press("PageUp");
  await expect.poll(async () => { const p = await placement(page, id); return p.y >= 0 && p.y < p.viewport; }).toBe(true);
  await page.setViewportSize({ width: 390, height: 852 });
  await expect.poll(() => region(page).evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
  await expect.poll(async () => {
    const p = await placement(page, id);
    return p.y >= 0 && p.y < p.viewport;
  }).toBe(true);
  await page.getByRole("button", { name: "Deselect", exact: true }).click();
  await page.evaluate(async () => {
    const path = "/src/stores/ui-prefs-store.ts";
    (await import(path)).useUiPrefsStore.getState().setFocusMode("phantom");
    (window as any).__kupua_store__.getState().setFocusedImageId(null);
  });
  const before = await region(page).evaluate(element => element.scrollTop);
  await page.keyboard.press("PageDown");
  await expect.poll(() => region(page).evaluate(element => element.scrollTop)).toBeGreaterThan(before);
  expect(await kupua.getFocusedImageId()).toBeNull();
  await page.goto("/search?nonFree=true&query=kupua-no-match-window-proof-7fa914d");
  await page.waitForFunction(() => {
    const s = (window as any).__kupua_store__?.getState();
    return s && !s.loading && s.total === 0 && s.results.length === 0;
  });
  await expect(region(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test("Home and End distinguish real result edges from window boundaries", async ({ kupua, page }, info) => {
  await start(kupua, page, info.project.name);
  await seek(page, 0.4);
  await focus(kupua, page);
  await page.keyboard.press("End");
  await page.waitForFunction(() => {
    const s = (window as any).__kupua_store__.getState();
    return s.bufferOffset + s.results.length === s.total && s._pendingFocusAfterSeek === null && !s.loading;
  });
  expect(await page.evaluate(() => {
    const s = (window as any).__kupua_store__.getState();
    return s.focusedImageId === s.results.at(-1).id;
  })).toBe(true);
  await page.keyboard.press("Home");
  await page.waitForFunction(() => {
    const s = (window as any).__kupua_store__.getState();
    return s.bufferOffset === 0 && s._pendingFocusAfterSeek === null && !s.loading;
  });
  expect(await page.evaluate(() => {
    const s = (window as any).__kupua_store__.getState();
    return s.focusedImageId === s.results[0].id;
  })).toBe(true);
});
