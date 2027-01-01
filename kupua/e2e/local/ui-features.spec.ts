/**
 * Feature specification tests — "this UI feature does X."
 *
 * Unlike the bug-regression tests in scrubber.spec.ts and
 * buffer-corruption.spec.ts, these tests specify what features SHOULD DO,
 * not what bugs they fixed. They protect against regressions in core user
 * interactions that aren't covered by the scroll/seek/buffer test suite.
 *
 * Run:
 *   npx playwright test e2e/local/ui-features.spec.ts
 *   npx playwright test e2e/local/ui-features.spec.ts --headed
 */

import { test, expect, allowDisconnectedCropGeometry, waitForFixtureSetup, type KupuaHelpers } from "../shared/helpers";
import type { Page } from "@playwright/test";
import { Buffer as ThumbnailBuffer } from "node:buffer";
import { getDensityChangeButton } from "../shared/density-selection";
import { GRID_MIN_CELL_WIDTH } from "@/constants/layout";

test.describe.configure({ mode: "parallel" });

// Pin to explicit focus mode — tests validate focus ring, Enter-to-open,
// return-from-detail with focus, and fullscreen entry which are explicit-only.
test.beforeEach(async ({ kupua, page }, testInfo) => {
  if (testInfo.titlePath.includes("Crop editor dry run")) await allowDisconnectedCropGeometry(page);
  if (!testInfo.titlePath.some(part => part === "Detail close during list restoration" || part === "Reloaded detail gesture return"
    || part === "Hit-tested result input")) {
    await kupua.ensureExplicitMode();
  }
});

test.describe("Hit-tested result input", () => {
  async function renderInputFixture(page: import("@playwright/test").Page, view: "grid" | "table" = "grid") {
    await page.setContent(`
      <div aria-label="Image results ${view}" style="position:absolute;left:20px;top:20px;width:360px;height:220px;overflow:auto">
        <div data-table-header style="position:absolute;top:0;height:40px;width:360px;z-index:2;background:white"></div>
        <div data-image-id="target" ${view === "table" ? 'role="row"' : ''}
          style="position:absolute;left:0;top:60px;width:300px;height:140px;background:silver"><span>Target</span></div>
        <div style="height:800px"></div>
      </div>`);
  }

  for (const obstruction of ["missing identity", "wrong identity", "hidden cell", "covered point", "overscan cell", "sticky header", "wrong view"] as const) {
    test(`rejects ${obstruction} instead of choosing another input target`, async ({ kupua, page }) => {
      await renderInputFixture(page);
      await page.evaluate(obstruction => {
        const cell = document.querySelector<HTMLElement>('[data-image-id]')!;
        if (obstruction === "missing identity") cell.removeAttribute("data-image-id");
        if (obstruction === "wrong identity") cell.dataset.imageId = "other";
        if (obstruction === "hidden cell") cell.style.visibility = "hidden";
        if (obstruction === "overscan cell") cell.style.top = "300px";
        if (obstruction === "sticky header") document.querySelector<HTMLElement>('[data-table-header]')!.style.height = "180px";
        if (obstruction === "covered point") {
          const cover = document.createElement("div");
          cover.style.cssText = "position:absolute;left:20px;top:80px;width:300px;height:140px;z-index:3;background:white";
          document.body.append(cover);
        }
      }, obstruction);
      await expect(kupua.waitForHitTestedImagePoint({ imageId: "target", view: obstruction === "wrong view" ? "table" : "grid", timeout: 200 }))
        .rejects.toThrow(/Timeout/);
      expect(await page.locator('[aria-label="Image results grid"]').evaluate(element => element.scrollTop)).toBe(0);
    });
  }

  for (const view of ["grid", "table"] as const) {
    test(`${view} waits for a hit target without scrolling, clicking or requiring media`, async ({ kupua, page }) => {
      await renderInputFixture(page, view);
      await page.evaluate(() => {
        (window as any).__inputClicks = 0;
        document.addEventListener("click", () => { (window as any).__inputClicks += 1; });
      });
      await page.locator('[data-image-id]').evaluate(element => { (element as HTMLElement).style.visibility = "hidden"; });
      let resolved = false;
      const pending = kupua.waitForHitTestedImagePoint({ view, imageId: "target", topInset: 20 });
      void pending.then(() => { resolved = true; }, () => {});
      await page.waitForTimeout(80);
      expect(resolved).toBe(false);
      await page.locator('[data-image-id]').evaluate(element => { (element as HTMLElement).style.visibility = "visible"; });
      expect(await pending).toEqual({ imageId: "target", x: 68, y: view === "grid" ? 160 : 96 });
      expect(await page.locator(`[aria-label="Image results ${view}"]`).evaluate(element => element.scrollTop)).toBe(0);
      expect(await page.evaluate(() => (window as any).__inputClicks)).toBe(0);
      await expect(page.locator("img")).toHaveCount(0);
    });
  }

  test("caller top inset excludes an otherwise hit-tested table row", async ({ kupua, page }) => {
    await renderInputFixture(page, "table");
    await page.locator('[data-image-id]').evaluate(element => { (element as HTMLElement).style.top = "40px"; });
    expect(await kupua.waitForHitTestedImagePoint({ view: "table" })).toEqual({ imageId: "target", x: 68, y: 76 });
    await expect(kupua.waitForHitTestedImagePoint({ view: "table", topInset: 20, timeout: 200 })).rejects.toThrow(/Timeout/);
  });

  for (const outcome of ["success", "serialization rejection"] as const) {
    test(`disposes its observation handle after ${outcome}`, async ({ kupua, page }) => {
      await renderInputFixture(page);
      const original = Object.getOwnPropertyDescriptor(page, "waitForFunction");
      const wait = page.waitForFunction.bind(page);
      let disposed = 0;
      Object.defineProperty(page, "waitForFunction", { configurable: true,
        value: async (...args: Parameters<typeof page.waitForFunction>) => {
          const handle = await wait(...args);
          const dispose = handle.dispose.bind(handle);
          Object.defineProperty(handle, "dispose", { configurable: true, value: async () => { disposed += 1; await dispose(); } });
          if (outcome === "serialization rejection") Object.defineProperty(handle, "jsonValue", {
            configurable: true, value: async () => { throw new Error("Observation serialization rejected"); },
          });
          return handle;
        },
      });
      try {
        const observation = kupua.waitForHitTestedImagePoint({ imageId: "target" });
        if (outcome === "success") expect((await observation).imageId).toBe("target");
        else await expect(observation).rejects.toThrow("Observation serialization rejected");
        expect(disposed).toBe(1);
      } finally {
        if (original) Object.defineProperty(page, "waitForFunction", original);
        else Reflect.deleteProperty(page, "waitForFunction");
      }
    });
  }
});

test("top-level date bounds exclude equality from results, counts and ranks", async ({ kupua }) => {
  const initialSearch = kupua.page.waitForRequest((request) =>
    request.method() === "POST" &&
    new URL(request.url()).pathname === "/es/images/_search" &&
    request.postDataJSON()?.size > 0,
  );
  await kupua.startSearch();
  const query = (await initialSearch).postDataJSON().query;

  for (const [field, lower, upper] of [
    ["uploadTime", "since", "until"],
    ["metadata.dateTaken", "takenSince", "takenUntil"],
    ["lastModified", "modifiedSince", "modifiedUntil"],
  ] as const) {
    const samples = await kupua.page.evaluate(async ({ field, query }) => {
      const response = await fetch("/es/images/_search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          size: 0,
          query,
          aggs: {
            dates: {
              terms: { field, size: 3, order: { _key: "asc" } },
              aggs: { image: { top_hits: { size: 1, _source: ["id"] } } },
            },
          },
        }),
      });
      if (!response.ok) throw new Error(`Date fixture lookup failed: ${response.status}`);
      const data = await response.json() as {
        aggregations: {
          dates: {
            buckets: Array<{
              key: number;
              image: { hits: { hits: Array<{ _source: { id: string } }> } };
            }>;
          };
        };
      };
      return data.aggregations.dates.buckets.map((bucket) => ({
        id: bucket.image.hits.hits[0]._source.id,
        date: new Date(bucket.key).toISOString(),
      }));
    }, { field, query });

    expect(samples, `${field} needs before/equal/after samples`).toHaveLength(3);
    for (const [parameter, expectedId] of [
      [lower, samples[2].id],
      [upper, samples[0].id],
    ]) {
      await kupua.startSearch(new URLSearchParams({
        ids: samples.map((sample) => sample.id).join(","),
        orderBy: "uploadTime",
        [parameter]: samples[1].date,
      }).toString());

      const result = await kupua.page.evaluate(async () => {
        const state = (window as any).__kupua_store__.getState();
        return {
          ids: state.results.filter(Boolean).map((image: { id: string }) => image.id),
          total: state.total,
          count: await state.dataSource.count(state.params),
          rank: await state.dataSource.countBefore(state.params, state.startCursor),
          error: state.error,
        };
      });
      expect(result, parameter).toEqual({
        ids: [expectedId], total: 1, count: 1, rank: 0, error: null,
      });
    }
  }
});

test.describe("API-shaped cursors", () => {
  for (const view of ["grid", "table"] as const) {
    test(`${view}: retains range anchors and detail history across cache eviction`, async ({ kupua }) => {
      await kupua.startSearch();
      const alias = await kupua.page.evaluate(async () => {
        const mockPath = "/src/dal/mock-data-source.ts";
        const configPath = "/src/lib/grid-config.ts";
        const [{ MockDataSource }, { gridConfig }] = await Promise.all([
          import(mockPath), import(configPath),
        ]);
        const alias = gridConfig.fieldAliases.find((field: { elasticsearchPath: string }) =>
          field.elasticsearchPath.startsWith("fileMetadata."),
        );
        if (!alias) throw new Error("Fixture requires a fileMetadata alias");
        const source = new MockDataSource(10_000);
        const searchAfter = source.searchAfter.bind(source);
        source.searchAfter = async (...args: any[]) => {
          const result = await searchAfter(...args);
          return {
            ...result,
            hits: result.hits.map((image: any) => ({
              ...image,
              fileMetadata: undefined,
              aliases: { [alias.alias]: "fixture-alias-value" },
            })),
            sortValues: result.hits.map((image: any) => [
              "fixture-alias-value", Date.parse(image.uploadTime), image.id,
            ]),
          };
        };
        source.getByIds = async () => { throw new Error("fixture metadata unavailable"); };
        const rangeCursors: any[] = [];
        const getIdRange = source.getIdRange.bind(source);
        source.getIdRange = async (...args: any[]) => {
          rangeCursors.push({ from: args[1], to: args[2] });
          return getIdRange(...args);
        };
        (window as any).__c1_range_cursors__ = rangeCursors;
        const store = (window as any).__kupua_store__;
        const selection = (window as any).__kupua_selection_store__;
        selection.getState().clear();
        selection.setState({ dataSource: source });
        store.getState().setFocusedImageId(null);
        store.setState({ dataSource: source });
        (window as any).__kupua_markUserNav__();
        (window as any).__kupua_router__.navigate({
          to: "/search",
          search: { nonFree: "true", orderBy: alias.alias },
          replace: true,
        });
        return alias.alias;
      });
      await kupua.page.waitForFunction((orderBy) => {
        const state = (window as any).__kupua_store__.getState();
        return state.params.orderBy === orderBy && !state.loading && state.results[0]?.id === "img-0";
      }, alias);
      if (view === "table") await kupua.switchToTable();
      await kupua.waitForResults();

      const anchorCell = kupua.page.locator('[data-image-id="img-0"]').first();
      await anchorCell.hover();
      await anchorCell.locator('button[aria-label="Select image"]').click();
      await expect.poll(() => kupua.page.evaluate(() =>
        (window as any).__kupua_selection_store__.getState().anchorId,
      )).toBe("img-0");

      await kupua.page.evaluate(async () => {
        const store = (window as any).__kupua_store__;
        for (let offset = 200; offset <= 2400; offset += 200) {
          await store.getState().seek(offset);
        }
      });
      await kupua.seekTo(0.27);
      const target = await kupua.page.evaluate(() => {
        const state = (window as any).__kupua_store__.getState();
        const id = (window as any).__kupua_getViewportAnchorId__();
        if (!id) throw new Error("Fixture viewport anchor is unavailable");
        return { id, position: state.imagePositions.get(id) };
      });
      expect(target.position).toBeGreaterThan(2000);
      const targetCell = kupua.page.locator(`[data-image-id="${target.id}"]`).first();
      await targetCell.locator('button[aria-label="Select image"]').click({ modifiers: ["Shift"] });
      await expect.poll(() => kupua.page.evaluate(() =>
        (window as any).__kupua_selection_store__.getState().selectedIds.size,
      )).toBe(target.position + 1);
      const ranges = await kupua.page.evaluate(() => (window as any).__c1_range_cursors__);
      expect(ranges).toHaveLength(1);
      expect(ranges[0].from).toEqual(["fixture-alias-value", expect.any(Number), "img-0"]);
      expect(ranges[0].to).toEqual(["fixture-alias-value", expect.any(Number), target.id]);

      await kupua.page.evaluate(() => (window as any).__kupua_selection_store__.getState().clear());
      await targetCell.dblclick();
      expect(await kupua.getDetailImageId()).toBe(target.id);
      const readCursor = () => kupua.page.evaluate(() => {
        const id = new URL(location.href).searchParams.get("image");
        const cached = JSON.parse(sessionStorage.getItem(`kupua:imgOffset:${id}`) ?? "null");
        return { id, cursor: cached?.cursor };
      });
      expect((await readCursor()).cursor)
        .toEqual(["fixture-alias-value", expect.any(Number), target.id]);
      await kupua.detailNextAndWait();
      const traversed = await readCursor();
      expect(traversed.id).not.toBe(target.id);
      expect(traversed.cursor).toEqual(["fixture-alias-value", expect.any(Number), traversed.id]);
      await kupua.assertPositionsConsistent();
    });
  }
});

// ===========================================================================
// Image detail — opening
// ===========================================================================

test.describe("Image detail — opening", () => {
  const openDetailTraceIds = (page: Page) => page.evaluate(() =>
    ((window as unknown as { __perceivedTrace__?: { action: string; phase: string; payload?: { imageId?: string } }[] })
      .__perceivedTrace__ ?? [])
      .filter((entry) => entry.action === "open-detail" && entry.phase === "t_0")
      .map((entry) => entry.payload?.imageId));

  test("double-click on grid cell opens image detail with correct image", async ({ kupua }) => {
    await kupua.startSearch();

    // Note the ID of the image at position 2 (third cell)
    const targetImage = await kupua.page.evaluate(() => {
      const store = (window as any).__kupua_store__;
      return store?.getState().results[2]?.id ?? null;
    });
    expect(targetImage).not.toBeNull();

    // Double-click to open detail
    const imageId = await kupua.openDetailForNthItem(2);

    // The URL should contain ?image=<id>
    const urlImageParam = await kupua.getDetailImageId();
    expect(urlImageParam).toBe(targetImage);
    expect(imageId).toBe(targetImage);
    // The rendered image must also match (not just the URL param)
    expect(await kupua.getRenderedDetailImageId()).toBe(targetImage);
    expect(await openDetailTraceIds(kupua.page)).toContain(targetImage);

    // The "Back to search" button should be visible
    const backButton = kupua.page.locator("button", { hasText: "Back to search" });
    await expect(backButton).toBeVisible();
  });

  test("double-click on table row opens image detail with correct image", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.switchToTable();

    // Note the ID of the image at position 2
    const targetImage = await kupua.page.evaluate(() => {
      const store = (window as any).__kupua_store__;
      return store?.getState().results[2]?.id ?? null;
    });
    expect(targetImage).not.toBeNull();

    // Double-click to open detail
    const imageId = await kupua.openDetailForNthItem(2);

    // The URL should contain ?image=<id>
    const urlImageParam = await kupua.getDetailImageId();
    expect(urlImageParam).toBe(targetImage);
    expect(imageId).toBe(targetImage);
    // The rendered image must also match (not just the URL param)
    expect(await kupua.getRenderedDetailImageId()).toBe(targetImage);
    expect(await openDetailTraceIds(kupua.page)).toContain(targetImage);

    // The "Back to search" button should be visible
    const backButton = kupua.page.locator("button", { hasText: "Back to search" });
    await expect(backButton).toBeVisible();
  });
});

// ===========================================================================
// Image detail — closing and focus preservation
// ===========================================================================

test.describe("Crop editor dry run", () => {
  test("keeps detail history, rejects cleared selections and applies SPA legacy options without writes", async ({ kupua, page }, testInfo) => {
    const pixel = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><path fill="#6aa7b5" d="M0 0h1200v800H0z"/><path fill="#d4bb70" d="M0 400h1200v400H0z"/><path fill="#65966b" d="m0 650 300-450 320 450 230-310 350 310v150H0z"/><circle fill="#f5e8bd" cx="960" cy="150" r="75"/></svg>')}`;
    await page.route("**/src/lib/image-urls.ts*", route => route.fulfill({
      contentType: "application/javascript",
      body: `export const thumbnailsEnabled = true;
        export const isSamePictureLink = (held, next) => held === next;
        export const getThumbnailUrl = () => ${JSON.stringify(pixel)};
        export const getFullImageUrl = getThumbnailUrl;
        export const getZoomImageUrl = getThumbnailUrl;`,
    }));
    await kupua.startSearch();
    const id = await kupua.openDetailForNthItem(2);
    const detailPreview = await page.locator(`[data-detail-image-id="${id}"] img[fetchpriority="high"]`).getAttribute("src");
    const detailKey = await page.evaluate(() => history.state.kupuaKey);
    await page.locator(`[data-detail-image-id="${id}"]`).getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    let releaseCropEditor!: () => void;
    const cropEditorGate = new Promise<void>(resolve => { releaseCropEditor = resolve; });
    const cropEditorModule = "**/src/components/crop/CropEditor.tsx*";
    await page.route(cropEditorModule, async route => { await cropEditorGate; await route.continue(); });
    try {
      await page.getByRole("button", { name: "Crop image", exact: true }).click();
      const backdrop = page.getByTestId("crop-backdrop");
      await expect(backdrop).toBeVisible();
      await expect(backdrop.getByRole("button", { name: "Back to image" })).toBeVisible();
      await expect(backdrop).toHaveCSS("background-color", "rgb(51, 51, 51)");
      expect(await backdrop.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        return bounds.top === 0 && bounds.left === 0 && bounds.width === innerWidth && bounds.height === innerHeight;
      })).toBe(true);
      await expect(page.getByRole("dialog", { name: "Crop image" })).toHaveCount(0);
    } finally {
      releaseCropEditor();
      await page.unroute(cropEditorModule);
    }
    const editor = page.getByRole("dialog", { name: "Crop image" });
    const crop = editor.getByRole("button", { name: "Crop", exact: true });
    await expect(crop).toBeEnabled();
    await expect(crop).toHaveCSS("user-select", "none");
    await expect(editor.getByRole("button", { name: "Back to image" })).toHaveCSS("user-select", "none");
    await crop.hover();
    await expect(crop.locator(":scope > span")).toHaveCSS("background-color", "rgb(0, 143, 197)");
    await page.mouse.move(0, 0);
    await expect(crop.locator(":scope > span")).toHaveCSS("background-color", "rgb(0, 173, 238)");
    await expect(editor).toHaveCSS("outline-style", "none");
    await expect(editor.getByRole("button", { name: "Back to image" })).toBeVisible();
    await expect(editor.locator("cropper-canvas")).toHaveCSS("overflow", "visible");
    await expect(editor.locator("cropper-shade")).toHaveCSS("clip-path", /^polygon\(/);
    await testInfo.attach("crop-initial-frame", { body: await page.screenshot(), contentType: "image/png" });
    expect(await editor.locator("cropper-image").getAttribute("src")).toBe(detailPreview);
    expect(await page.evaluate(() => history.state.kupuaKey)).not.toBe(detailKey);
    const loadingObserver = await editor.evaluateHandle(element => {
      let seen = false;
      const observer = new MutationObserver(records => {
        if (records.some(record => [...record.addedNodes].some(node => node instanceof HTMLElement
          && node.getAttribute("role") === "status" && node.textContent === "Loading image..."))) seen = true;
      });
      observer.observe(element, { childList: true, subtree: true });
      return () => { observer.disconnect(); return seen; };
    });
    let loadingFlashed = false;
    try {
      for (const ratio of ["landscape (5:4)", "portrait (4:5)", "square (1:1)"]) {
        await editor.getByRole("radio", { name: ratio, exact: true }).click();
      }
      await expect(crop).toBeEnabled();
    } finally {
      loadingFlashed = await loadingObserver.evaluate(stop => stop());
      await loadingObserver.dispose();
    }
    expect(loadingFlashed).toBe(false);
    const widthInput = editor.getByRole("spinbutton", { name: "Crop width" });
    const heightInput = editor.getByRole("spinbutton", { name: "Crop height" });
    const xInput = editor.getByRole("spinbutton", { name: "Crop x" });
    await widthInput.fill("400");
    await heightInput.fill("300");
    await expect(widthInput).toHaveValue("300");
    const initialX = Number(await xInput.inputValue());
    const initialFrame = await editor.locator("cropper-selection").boundingBox();
    await xInput.press("Shift+ArrowUp");
    await expect(xInput).toHaveValue(String(initialX + 10));
    await expect.poll(async () => (await editor.locator("cropper-selection").boundingBox())!.x).toBeGreaterThan(initialFrame!.x);
    const layout = () => editor.evaluate(element => {
      const canvas = element.querySelector("cropper-canvas")!;
      const canvasBox = canvas.getBoundingClientRect();
      const area = canvas.parentElement!.parentElement!.getBoundingClientRect();
      const controls = [...element.querySelectorAll<HTMLElement>("header button,header input,header a")];
      return {
        margins: [canvasBox.left - area.left, canvasBox.top - area.top, area.right - canvasBox.right, area.bottom - canvasBox.bottom],
        controlsInside: controls.every(control => {
          const box = control.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
        }),
      };
    });
    for (const viewport of [{ width: 1400, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await expect.poll(async () => (await layout()).controlsInside).toBe(true);
      expect((await layout()).margins.every(margin => Math.abs(margin - 26) < 1)).toBe(true);
      await editor.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(editor.getByRole("menu")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(editor).toBeVisible();
      await testInfo.attach(`crop-layout-${viewport.width}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.keyboard.press("Alt+f");
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    await expect(editor.getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
    const hand = editor.getByRole("button", { name: "Pan view", exact: true });
    await expect(hand).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.down("Alt");
    try { await expect(hand).toHaveAttribute("aria-pressed", "false"); }
    finally { await page.keyboard.up("Alt"); }
    await expect(hand).toHaveAttribute("aria-pressed", "true");
    await hand.click();
    await page.keyboard.down("Alt");
    try { await expect(hand).toHaveAttribute("aria-pressed", "true"); }
    finally { await page.keyboard.up("Alt"); }
    await expect(hand).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Alt+f");
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
    await expect(editor.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
    const writes: Array<{ method: string; path: string }> = [];
    const onRequest = (request: import("@playwright/test").Request) => {
      const method = request.method();
      const path = new URL(request.url()).pathname;
      const readOnlyEs = (method === "POST" && /^\/es\/(?:[^/]+\/)?_(?:search|count|pit)$/.test(path))
        || (method === "DELETE" && path === "/es/_pit");
      if (!["GET", "HEAD", "OPTIONS"].includes(method) && !readOnlyEs) writes.push({ method, path });
    };
    page.on("request", onRequest);
    await crop.click();
    await expect(page.getByRole("alert").filter({ hasText: "Crop not saved" })).toBeVisible();
    page.off("request", onRequest);
    expect(writes).toEqual([]);
    await editor.focus();
    await page.keyboard.press("Delete");
    await expect(crop).toBeDisabled();
    await editor.getByRole("radio", { name: "video (16:9)" }).click();
    await expect(crop).toBeEnabled();
    const editedWidth = String(Math.floor(Number(await widthInput.inputValue()) / 2));
    await widthInput.fill(editedWidth);
    const coordinates = () => Promise.all(["x", "y", "width", "height"].map(field =>
      editor.getByRole("spinbutton", { name: `Crop ${field}` }).inputValue()));
    const draftCoordinates = await coordinates();
    let warnings = 0;
    const dismissDeparture = (dialog: import("@playwright/test").Dialog) => {
      expect(dialog.type()).toBe("confirm");
      warnings++;
      void dialog.dismiss();
    };
    page.on("dialog", dismissDeparture);
    try {
      for (const leave of [
        () => editor.getByRole("button", { name: "Back to image", exact: true }).click(),
        () => editor.getByRole("link", { name: "Grid" }).click(),
        () => page.evaluate(() => history.back()),
      ]) {
        const expected = warnings + 1;
        await leave();
        await expect.poll(() => warnings).toBe(expected);
        await expect(editor).toBeVisible();
        await expect.poll(() => page.evaluate(() => new URLSearchParams(location.search).get("cropping"))).toBe("true");
        expect(await coordinates()).toEqual(draftCoordinates);
      }
      await page.reload({ waitUntil: "commit" });
      await expect(crop).toBeEnabled();
      await expect(editor.getByRole("radio", { name: "video (16:9)" })).toHaveAttribute("aria-checked", "true");
      expect(await coordinates()).toEqual(draftCoordinates);
      expect(warnings).toBe(3);
    } finally {
      page.off("dialog", dismissDeparture);
    }
    await editor.focus();
    await page.keyboard.press("Delete");
    await expect(crop).toBeDisabled();
    await page.reload({ waitUntil: "commit" });
    await expect(editor).toBeVisible();
    await expect(crop).toBeDisabled();
    await expect(editor.locator('[data-ready="true"]')).toBeVisible();
    await expect(editor.locator("cropper-selection")).toBeHidden();
    await editor.getByRole("radio", { name: "video (16:9)" }).click();
    await expect(crop).toBeEnabled();
    await widthInput.fill(String(Math.floor(Number(await widthInput.inputValue()) / 2)));
    await Promise.all([
      page.waitForEvent("dialog").then(async dialog => { expect(dialog.type()).toBe("confirm"); await dialog.accept(); }),
      editor.getByRole("button", { name: "Back to image", exact: true }).click(),
    ]);
    await expect(editor).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem("kupua.crop.draft") === null)).toBe(true);
    expect(await page.evaluate(() => history.state.kupuaKey)).toBe(detailKey);
    await page.goForward();
    await expect(crop).toBeEnabled();
    await expect(editor.getByRole("radio", { name: "freeform" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await page.evaluate(async imageId => {
      await (window as any).__kupua_router__.navigate({ to: "/images/$imageId/crop", params: { imageId },
        search: { cropType: "banner", customRatio: "banner,3,1" } });
    }, id);
    await expect(editor.getByRole("radio", { name: "banner (3:1)" })).toHaveAttribute("aria-checked", "true");
    await expect(editor.getByRole("radio")).toHaveCount(1);
    await page.evaluate(async () => {
      await (window as any).__kupua_router__.navigate({ to: "/search", replace: true,
        search: (previous: Record<string, unknown>) => ({ ...previous, customRatio: "banner,2,1" }) });
    });
    await expect(editor.getByRole("radio", { name: "banner (2:1)" })).toHaveAttribute("aria-checked", "true");
    await expect(crop).toBeEnabled();
  });
});

test.describe("Image detail — closing", () => {
  test("Back to search button returns to grid with opened image focused and in view", async ({ kupua }) => {
    await kupua.startSearch();

    // Scroll down a bit so the focused image isn't at scrollTop=0
    const scrollBefore = await kupua.getScrollTop();
    await kupua.scrollBy(600);
    await expect.poll(() => kupua.getScrollTop()).toBeGreaterThan(scrollBefore);

    // Open image detail for the 5th item
    await kupua.focusNthItem(4);
    const focusedId = await kupua.getFocusedImageId();
    expect(focusedId).not.toBeNull();
    await kupua.openDetailForNthItem(4);

    // Click "Back to search"
    await kupua.closeDetailViaButton();

    // URL should no longer have ?image=
    const imageParam = await kupua.getDetailImageId();
    expect(imageParam).toBeNull();

    // The same image should still be focused
    expect(await kupua.getFocusedImageId()).toBe(focusedId);

    // The focused image should be visible in the viewport (not scrolled out of view)
    const isVisible = await kupua.page.evaluate((fid) => {
      const store = (window as any).__kupua_store__;
      if (!store) return false;
      const s = store.getState();
      const globalPos = s.imagePositions.get(fid);
      if (globalPos == null) return false;
      const localIdx = globalPos - s.bufferOffset;

      const grid = document.querySelector('[aria-label="Image results grid"]') as HTMLElement;
      if (!grid) return false;

      const cols = Math.max(1, Math.floor(grid.clientWidth / 280));
      const rowTop = Math.floor(localIdx / cols) * 303;
      const viewportTop = grid.scrollTop - 303;
      const viewportBottom = grid.scrollTop + grid.clientHeight + 303;
      return rowTop >= viewportTop && rowTop <= viewportBottom;
    }, focusedId);

    expect(isVisible, "focused image should be visible in viewport after returning from detail").toBe(true);
  });

  test("Backspace key returns to search with image focused", async ({ kupua }) => {
    await kupua.startSearch();

    await kupua.openDetailForNthItem(3);
    const focusedId = await kupua.getFocusedImageId();
    expect(focusedId).not.toBeNull();

    // Press Backspace to close detail
    await kupua.closeDetailViaBackspace();

    // Back on the search page, same image focused
    const imageParam = await kupua.getDetailImageId();
    expect(imageParam).toBeNull();
    expect(await kupua.getFocusedImageId()).toBe(focusedId);
  });
});

// ===========================================================================
// Image detail — arrow key navigation
// ===========================================================================

test.describe("Image detail — navigation", () => {
  test("arrow keys navigate between images in detail view", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.openDetailForNthItem(2);

    // Note the starting image
    const firstImageId = await kupua.getDetailImageId();
    expect(firstImageId).not.toBeNull();
    expect(await kupua.getRenderedDetailImageId()).toBe(firstImageId);

    // ArrowRight → next image
    await kupua.detailNextAndWait();
    const secondImageId = await kupua.getDetailImageId();
    expect(secondImageId).not.toBe(firstImageId);
    expect(await kupua.getRenderedDetailImageId()).toBe(secondImageId);

    // ArrowRight again → third image
    await kupua.detailNextAndWait();
    const thirdImageId = await kupua.getDetailImageId();
    expect(thirdImageId).not.toBe(secondImageId);
    expect(await kupua.getRenderedDetailImageId()).toBe(thirdImageId);

    // ArrowLeft → back to second image
    await kupua.detailPrevAndWait();
    const backToSecond = await kupua.getDetailImageId();
    expect(backToSecond).toBe(secondImageId);
    expect(await kupua.getRenderedDetailImageId()).toBe(backToSecond);
  });
});

// ===========================================================================
// Keyboard — Enter opens detail from search
// ===========================================================================

test.describe("Keyboard — Enter", () => {
  test("Enter key on focused image opens detail view", async ({ kupua }) => {
    await kupua.startSearch();

    // Click an image to focus it (moves focus out of the search input)
    await kupua.focusNthItem(3);
    const focusedId = await kupua.getFocusedImageId();
    expect(focusedId).not.toBeNull();

    // Press Enter to open detail
    await kupua.page.keyboard.press("Enter");
    await kupua.page.waitForFunction(
      () => new URL(window.location.href).searchParams.has("image"),
      { timeout: 5000 },
    );

    // The detail view should show the focused image
    const detailImageId = await kupua.getDetailImageId();
    expect(detailImageId).toBe(focusedId);
    expect(await kupua.getRenderedDetailImageId()).toBe(focusedId);

    // "Back to search" should be visible
    const backButton = kupua.page.locator("button", { hasText: "Back to search" });
    await expect(backButton).toBeVisible();
  });
});


// ===========================================================================
// Image detail — position counter
// ===========================================================================

test.describe("Image detail — position counter", () => {
  test("detail header shows correct position (N of total)", async ({ kupua }) => {
    await kupua.startSearch();

    const store = await kupua.getStoreState();
    const total = store.total;

    // Open the 3rd image (index 2, so position = 3)
    await kupua.openDetailForNthItem(2);

    // The header should show "3 of 10,000" (or whatever the total is)
    const positionText = kupua.page.locator("header").locator("span", {
      hasText: new RegExp(`3 of ${total.toLocaleString()}`),
    });
    await expect(positionText).toBeVisible();

    // Navigate to the next image
    await kupua.detailNextAndWait();

    // Position should update to "4 of ..."
    const updatedText = kupua.page.locator("header").locator("span", {
      hasText: new RegExp(`4 of ${total.toLocaleString()}`),
    });
    await expect(updatedText).toBeVisible();
  });
});

// ===========================================================================
// Panels — toggle visibility
// ===========================================================================

test.describe("Panel toggles", () => {
  const panelTransitions = {
    "Show Details panel": { selector: '[aria-label*="Resize right panel"]', visible: true },
    "Show Browse panel": { selector: '[aria-label*="Resize left panel"]', visible: true },
    "Hide Details panel": { selector: '[aria-label*="Resize right panel"]', visible: false },
    "Hide Browse panel": { selector: '[aria-label*="Resize left panel"]', visible: false },
  } as const;

  async function waitForGridLayoutAfterResize(kupua: KupuaHelpers, beforeWidth: number) {
    await kupua.page.waitForFunction(
      ({ previousWidth, minCellWidth }) => {
        const grid = document.querySelector<HTMLElement>('[aria-label="Image results grid"]');
        if (!grid || grid.clientWidth === previousWidth) return false;
        const renderedRow = grid.querySelector<HTMLElement>("[data-grid-cell]")?.parentElement;
        const expectedColumns = Math.max(1, Math.floor(grid.clientWidth / minCellWidth));
        return renderedRow?.children.length === expectedColumns;
      },
      { previousWidth: beforeWidth, minCellWidth: GRID_MIN_CELL_WIDTH },
    );
  }

  async function togglePanelAndWait(kupua: KupuaHelpers, action: keyof typeof panelTransitions) {
    const beforeWidth = await kupua.page.locator('[aria-label="Image results grid"]').evaluate((grid) => grid.clientWidth);
    await kupua.page.getByRole("button", { name: action, exact: true }).click();
    const transition = panelTransitions[action];
    const separator = kupua.page.locator(transition.selector);
    if (transition.visible) await expect(separator).toBeVisible();
    else await expect(separator).toBeHidden();
    await waitForGridLayoutAfterResize(kupua, beforeWidth);
  }

  async function resizeAndWait(kupua: KupuaHelpers, width: number) {
    const beforeWidth = await kupua.page.locator('[aria-label="Image results grid"]').evaluate((grid) => grid.clientWidth);
    await kupua.page.setViewportSize({ width, height: 960 });
    await waitForGridLayoutAfterResize(kupua, beforeWidth);
  }

  for (const focusSetup of ["no focus", "older focus"] as const) {
    test(`keeps the selected anchor through panel and window resizing (${focusSetup})`, async ({ kupua }) => {
      await kupua.page.setViewportSize({ width: 1720, height: 960 });
      await kupua.startSearch();
      await kupua.waitForPositionMap();

      const targetPosition = 257;
      await kupua.page.evaluate((position) => {
        const grid = document.querySelector('[aria-label="Image results grid"]') as HTMLElement;
        const cells = Array.from(grid.querySelectorAll<HTMLElement>("[data-grid-cell]"));
        const tops = [...new Set(cells.map((cell) => Math.round(cell.getBoundingClientRect().top)))].sort((left, right) => left - right);
        const columns = cells.filter((cell) => Math.round(cell.getBoundingClientRect().top) === tops[0]).length;
        const targetTop = grid.clientHeight - cells[0].getBoundingClientRect().height - 30;
        grid.scrollTop = Math.floor(position / columns) * (tops[1] - tops[0]) - targetTop;
      }, targetPosition);
      await kupua.page.waitForFunction((position) => {
        const state = (window as any).__kupua_store__.getState();
        return Array.from(document.querySelectorAll<HTMLElement>("[data-grid-cell]")).some(
          (cell) => state.imagePositions.get(cell.dataset.imageId) === position,
        );
      }, targetPosition);

      const { targetId, olderFocusId } = await kupua.page.evaluate((position) => {
        const state = (window as any).__kupua_store__.getState();
        const target = Array.from(document.querySelectorAll<HTMLElement>("[data-grid-cell]")).find(
          (cell) => state.imagePositions.get(cell.dataset.imageId) === position,
        );
        if (!target?.dataset.imageId) throw new Error("Selection resize target unavailable");
        return { targetId: target.dataset.imageId, olderFocusId: (window as any).__kupua_getViewportAnchorId__() as string };
      }, targetPosition);
      expect(olderFocusId).not.toBe(targetId);

      if (focusSetup === "older focus") {
        await kupua.page.locator(`[data-grid-cell][data-image-id="${olderFocusId}"]`).click({ force: true });
      }
      const expectedFocus = focusSetup === "older focus" ? olderFocusId : null;
      expect(await kupua.getFocusedImageId()).toBe(expectedFocus);

      const target = kupua.page.locator(`[data-grid-cell][data-image-id="${targetId}"]`);
      await target.hover();
      await target.getByRole("button", { name: "Select image", exact: true }).click();
      await kupua.page.waitForFunction((imageId) => {
        const selection = (window as any).__kupua_selection_store__.getState();
        return selection.selectedIds.has(imageId) && selection.anchorId === imageId
          && selection.pendingFetchIds.size === 0 && !selection.isReconciling;
      }, targetId);

      const readTarget = (imageId = targetId) => kupua.page.evaluate((imageId) => {
        const grid = document.querySelector('[aria-label="Image results grid"]') as HTMLElement;
        const cell = grid.querySelector(`[data-image-id="${CSS.escape(imageId)}"]`);
        if (!cell) return null;
        const viewport = grid.getBoundingClientRect();
        const rect = cell.getBoundingClientRect();
        return {
          top: rect.top - viewport.top,
          fullyVisible: rect.top >= viewport.top && rect.bottom <= viewport.bottom,
        };
      }, imageId);
      const before = await readTarget();
      if (!before) throw new Error("Selected anchor is not rendered before resize");
      expect(before.fullyVisible).toBe(true);

      const assertPreserved = async (label: string, imageId = targetId, expectedTop = before.top) => {
        await expect.poll(async () => {
          const after = await readTarget(imageId);
          return after ? Math.abs(after.top - expectedTop) : Number.POSITIVE_INFINITY;
        }, { message: `${label}: selected anchor must keep its vertical position` }).toBeLessThanOrEqual(1);
        expect((await readTarget(imageId))?.fullyVisible, `${label}: selected anchor must remain fully visible`).toBe(true);
        expect(await kupua.getFocusedImageId()).toBe(expectedFocus);
      };

      for (const button of ["Show Details panel", "Show Browse panel", "Hide Details panel", "Hide Browse panel"] as const) {
        await togglePanelAndWait(kupua, button);
        await assertPreserved(button);
      }
      for (const width of [1123, 1720]) {
        await resizeAndWait(kupua, width);
        await assertPreserved(`window width ${width}`);
      }

      const nextAnchorId = await kupua.page.evaluate((imageId) => {
        const grid = document.querySelector('[aria-label="Image results grid"]')!;
        const target = grid.querySelector(`[data-image-id="${CSS.escape(imageId)}"]`)!;
        const targetTop = target.getBoundingClientRect().top;
        const row = Array.from(grid.querySelectorAll<HTMLElement>("[data-grid-cell]")).filter(
          (cell) => Math.abs(cell.getBoundingClientRect().top - targetTop) <= 1,
        ).sort((left, right) => left.getBoundingClientRect().left - right.getBoundingClientRect().left);
        return row[0].dataset.imageId!;
      }, targetId);
      expect(nextAnchorId).not.toBe(targetId);
      const nextAnchor = kupua.page.locator(`[data-grid-cell][data-image-id="${nextAnchorId}"]`);
      await nextAnchor.hover();
      await nextAnchor.getByRole("button", { name: "Select image", exact: true }).click();
      await kupua.page.waitForFunction((imageId) => {
        const selection = (window as any).__kupua_selection_store__.getState();
        return selection.selectedIds.size === 2 && selection.anchorId === imageId
          && selection.pendingFetchIds.size === 0 && !selection.isReconciling;
      }, nextAnchorId);
      const nextBefore = await readTarget(nextAnchorId);
      if (!nextBefore) throw new Error("New selection anchor is not rendered");
      expect(nextBefore.fullyVisible).toBe(true);
      for (const button of ["Show Details panel", "Show Browse panel", "Hide Details panel", "Hide Browse panel"] as const) {
        await togglePanelAndWait(kupua, button);
        await assertPreserved(`new selection: ${button}`, nextAnchorId, nextBefore.top);
      }

      const scrollBeforeClear = await kupua.getScrollTop();
      await kupua.page.getByRole("button", { name: "Deselect", exact: true }).click();
      expect(await kupua.getFocusedImageId()).toBe(expectedFocus);
      expect(await kupua.getScrollTop()).toBe(scrollBeforeClear);
    });
  }

  test("Browse and Details buttons independently toggle their panels", async ({ kupua }) => {
    await kupua.startSearch();

    const leftSeparator = kupua.page.locator('[aria-label*="Resize left panel"]');
    const rightSeparator = kupua.page.locator('[aria-label*="Resize right panel"]');
    const browseButton = kupua.page.locator('button[aria-label*="Browse panel"]');
    const detailsButton = kupua.page.locator('button[aria-label*="Details panel"]');

    await expect(leftSeparator).not.toBeVisible();
    await expect(rightSeparator).not.toBeVisible();

    await browseButton.click();
    await expect(leftSeparator).toBeVisible();
    await expect(rightSeparator).not.toBeVisible();

    await browseButton.click();
    await expect(leftSeparator).not.toBeVisible();
    await expect(rightSeparator).not.toBeVisible();

    await detailsButton.click();
    await expect(leftSeparator).not.toBeVisible();
    await expect(rightSeparator).toBeVisible();

    await detailsButton.click();
    await expect(leftSeparator).not.toBeVisible();
    await expect(rightSeparator).not.toBeVisible();
  });

  test("[ and ] keyboard shortcuts toggle panels", async ({ kupua }) => {
    await kupua.startSearch();

    const leftSeparator = kupua.page.locator('[aria-label*="Resize left panel"]');
    const rightSeparator = kupua.page.locator('[aria-label*="Resize right panel"]');

    // Click the grid to move focus out of the search input
    await kupua.focusNthItem(0);

    // Press [ to open left panel
    await kupua.page.keyboard.press("[");
    await expect(leftSeparator).toBeVisible();

    // Press [ again to close
    await kupua.page.keyboard.press("[");
    await expect(leftSeparator).not.toBeVisible();

    // Press ] to open right panel
    await kupua.page.keyboard.press("]");
    await expect(rightSeparator).toBeVisible();

    // Press ] again to close
    await kupua.page.keyboard.press("]");
    await expect(rightSeparator).not.toBeVisible();
  });

  test("Filters fetches immediately and field disclosure preserves bounded rows, keyboard focus and collapse anchoring", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.waitForPositionMap();

    await kupua.page.evaluate(() => {
      const globalObject = window as any;
      const store = globalObject.__kupua_store__;
      const original = store.getState().fetchAggregations;
      globalObject.__aggregationFetchModes__ = [];
      store.setState({
        fetchAggregations: async (mode?: "debounced" | "immediate" | "force") => {
          globalObject.__aggregationFetchModes__.push(mode ?? "debounced");
          return original(mode);
        },
      });
    });

    await kupua.page.locator('button[aria-label*="Browse panel"]').click();
    await kupua.page.getByRole("button", { name: "Filters", exact: true }).click();

    await expect.poll(() => kupua.page.evaluate(
      () => (window as any).__aggregationFetchModes__,
    )).toEqual(["immediate"]);
    await kupua.page.waitForFunction(() => {
      const state = (window as any).__kupua_store__.getState();
      return state.aggregations !== null && !state.aggLoading;
    });
    await kupua.page.evaluate(() => {
      const store = (window as any).__kupua_store__;
      const source = store.getState().dataSource;
      const original = source.getAggregations;
      const fixture = { source, original, requests: [] as number[] };
      (window as any).__kup035FilterFixture = fixture;
      const buckets = (prefix: string, size: number) => Array.from({ length: size }, (_, i) => ({ key: `${prefix}-${i}`, count: 100 - i }));
      source.getAggregations = async (params: any, requests: any[], signal?: AbortSignal) => {
        if (requests.length === 1 && requests[0].field === "metadata.credit") {
          fixture.requests.push(requests[0].size);
          return { fields: { "metadata.credit": { buckets: buckets("credit", 100), total: 100 } } };
        }
        return original.call(source, params, requests, signal);
      };
      store.setState({ aggregations: { fields: {
        "metadata.credit": { buckets: buckets("credit", 10), total: 100 },
        "metadata.source": { buckets: buckets("source", 10), total: 100 },
      } } });
    });
    try {
      const section = kupua.page.getByText("Credit", { exact: true }).locator("..");
      const adjacent = kupua.page.getByText("Source", { exact: true }).locator("..");
      const rows = section.locator("[data-facet-key]");
      await expect(rows).toHaveCount(10);
      const more = section.getByRole("button", { name: "Show more…" });
      await more.focus();
      await more.press("Enter");
      const fewer = section.getByRole("button", { name: "Show fewer" });
      await expect(fewer).toBeFocused();
      await expect(fewer).toHaveAttribute("aria-expanded", "true");
      await expect(rows.locator("span:first-child")).toHaveText(Array.from({ length: 100 }, (_, i) => `credit-${i}`));
      await expect(adjacent.locator("[data-facet-key]")).toHaveCount(10);
      await fewer.press("Space");
      await expect(rows).toHaveCount(10);
      await expect(more).toBeFocused();
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await expect.poll(() => section.evaluate((field) => {
        const header = field.firstElementChild!;
        let scroller = field.parentElement;
        while (scroller && !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
        if (!scroller) throw new Error("Filters scroll parent missing");
        const headerRect = header.getBoundingClientRect();
        const scrollRect = scroller.getBoundingClientRect();
        const headerOffset = scroller.scrollTop + headerRect.top - scrollRect.top;
        const anchoredScroll = Math.min(headerOffset, scroller.scrollHeight - scroller.clientHeight);
        return {
          anchored: Math.abs(scroller.scrollTop - anchoredScroll) < 2,
          headerVisible: headerRect.top >= scrollRect.top - 1 && headerRect.top < scrollRect.bottom,
        };
      })).toEqual({ anchored: true, headerVisible: true });
      expect(await kupua.page.evaluate(() => (window as any).__kup035FilterFixture.requests)).toEqual([100]);
      await rows.first().click({ modifiers: ["Alt"] });
      await expect.poll(() => kupua.page.evaluate(() => (window as any).__kupua_store__.getState().params.query)).toBe('-credit:credit-0');
    } finally {
      await kupua.page.evaluate(() => {
        const fixture = (window as any).__kup035FilterFixture;
        fixture.source.getAggregations = fixture.original;
        delete (window as any).__kup035FilterFixture;
      });
    }
  });

  // ---------------------------------------------------------------------
  // Regression (2026-08-01): repeated panel toggles without explicit focus
  // used to progressively shift the grid viewport — see
  // wandering-findings/W-2026-08-01-panel-toggle-progressive-shift.md.
  // Root cause: the phantom (no-focus) scroll anchor was a synthetic
  // row-index recomputed from scrollTop at every resize instead of a real,
  // stable image identity — a full open+close round trip didn't cancel out.
  // ---------------------------------------------------------------------
  test("repeated panel toggles without explicit focus do not progressively shift the viewport", async ({ kupua }) => {
    await kupua.startSearch();

    const readAnchor = () =>
      kupua.page.evaluate(() => {
        const store = (window as any).__kupua_store__;
        const getAnchor = (window as any).__kupua_getViewportAnchorId__;
        const s = store.getState();
        const anchorId = typeof getAnchor === "function" ? getAnchor() : null;
        const el = document.querySelector('[aria-label="Image results grid"]');
        return {
          anchorId,
          globalIdx: anchorId ? (s.imagePositions.get(anchorId) ?? null) : null,
          scrollTop: el ? (el as HTMLElement).scrollTop : 0,
        };
      });

    // No click — no explicit focus. Scroll down so there's room to drift.
    await kupua.scrollBy(1500);
    await expect.poll(readAnchor).toMatchObject({ anchorId: expect.any(String) });
    expect(await kupua.getFocusedImageId()).toBeNull();

    const initial = await readAnchor();
    expect(initial.anchorId).not.toBeNull();

    const detailsButton = kupua.page.locator('button[aria-label*="Details panel"]');
    const browseButton = kupua.page.locator('button[aria-label*="Browse panel"]');

    for (let i = 0; i < 3; i++) {
      await togglePanelAndWait(kupua, "Show Details panel");
      await togglePanelAndWait(kupua, "Hide Details panel");
      await togglePanelAndWait(kupua, "Show Browse panel");
      await togglePanelAndWait(kupua, "Hide Browse panel");

      const after = await readAnchor();
      expect(after.anchorId, `cycle ${i}: anchor identity must not drift`).toBe(initial.anchorId);
      expect(after.scrollTop, `cycle ${i}: scrollTop must not progressively shift`).toBe(initial.scrollTop);
    }
  });
});

// ===========================================================================
// Sort — toolbar dropdown
// ===========================================================================

test.describe("Sort dropdown", () => {
  test("sort dropdown opens, shows options, and selecting one changes results", async ({ kupua }) => {
    await kupua.startSearch();

    // Note the first image under the default sort (Upload time)
    const store1 = await kupua.getStoreState();
    const firstImageBefore = store1.firstImageId;

    // Click the sort button to open dropdown
    const sortButton = kupua.page.locator('button[aria-haspopup="listbox"]');
    await sortButton.click();

    // Dropdown should appear with sort options
    const dropdown = kupua.page.locator('[role="listbox"][aria-label="Sort field"]');
    await expect(dropdown).toBeVisible();

    // It should contain multiple options
    const options = dropdown.locator('[role="option"]');
    const count = await options.count();
    expect(count).toBeGreaterThan(3);

    // Select "Credit" with the keyboard (a different sort field).
    await expect(dropdown.locator('[aria-selected="true"]')).toBeFocused();
    const indices = await options.evaluateAll(elements => ({
      selected: elements.findIndex(element => element.getAttribute("aria-selected") === "true"),
      credit: elements.findIndex(element => element.getAttribute("data-sort-key") === "credit"),
    }));
    for (let step = 0; step < (indices.credit - indices.selected + count) % count; step++) {
      await kupua.page.keyboard.press("ArrowDown");
    }
    await expect(dropdown.locator('[data-sort-key="credit"]')).toBeFocused();
    await kupua.page.keyboard.press("Enter");

    // Dropdown should close
    await expect(dropdown).not.toBeVisible();

    await expect.poll(async () => {
      const state = await kupua.getStoreState();
      return state.orderBy?.replace(/^-/, "") === "credit"
        && !state.loading
        && state.sortAroundFocusStatus === null;
    }).toBe(true);

    // The first image should be different (different sort order)
    const store2 = await kupua.getStoreState();
    expect(store2.firstImageId).not.toBe(firstImageBefore);
    expect(store2.error).toBeNull();
  });
});

// ===========================================================================
// Table column headers — resizing and sorting
// ===========================================================================

test("resizing a table column persists its width without a render warning", async ({ kupua, page }) => {
  const renderWarnings: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("while rendering a different component")) {
      renderWarnings.push(message.text());
    }
  });

  await kupua.startSearch();
  await kupua.switchToTable();
  const header = page.getByRole("columnheader", { name: /Credit/ });
  const handle = header.getByRole("separator", { name: "Resize Credit column" });
  await handle.scrollIntoViewIfNeeded();
  const position = (await handle.boundingBox())!;
  const width = () => header.evaluate((element) => element.getBoundingClientRect().width);
  const original = await width();
  const startX = position.x + position.width / 2;
  const startY = position.y + position.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 40, startY, { steps: 4 });
  await page.mouse.up();

  await expect.poll(width).toBeGreaterThan(original + 20);
  const resized = await width();
  await header.dblclick();
  await expect.poll(width).not.toBe(resized);
  await header.dblclick();
  await expect.poll(width).toBe(resized);
  await page.reload();
  await expect.poll(width).toBe(resized);
  expect(renderWarnings).toEqual([]);
});

test.describe("Table column header sort", () => {
  test("clicking a sortable column header changes the primary sort", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.switchToTable();

    // The default sort is "Upload time" descending.
    // Find the "Credit" column header and click it.
    const creditHeader = kupua.page.locator('[role="columnheader"]', { hasText: "Credit" });
    await expect(creditHeader).toBeVisible();

    const store1 = await kupua.getStoreState();
    const firstImageBefore = store1.firstImageId;

    // Click to sort by Credit — has a 250ms delay (distinguishes from double-click)
    await creditHeader.click();
    await expect.poll(async () => {
      const state = await kupua.getStoreState();
      return state.orderBy?.replace(/^-/, "") === "credit"
        && !state.loading
        && state.sortAroundFocusStatus === null;
    }).toBe(true);

    // The Credit header should now show a sort indicator (SVG arrow icon)
    const sortIndicator = creditHeader.locator('span[aria-hidden="true"] svg');
    await expect(sortIndicator).toBeVisible();

    // aria-sort should be ascending or descending (not "none")
    const ariaSort = await creditHeader.getAttribute("aria-sort");
    expect(ariaSort === "ascending" || ariaSort === "descending").toBe(true);

    // Results should have changed
    const store2 = await kupua.getStoreState();
    expect(store2.firstImageId).not.toBe(firstImageBefore);
    expect(store2.error).toBeNull();
  });

  test("shift-clicking sort controls selects one primary and comma URLs are canonicalized", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.switchToTable();

    // First, sort by Credit (primary)
    const creditHeader = kupua.page.locator('[role="columnheader"]', { hasText: "Credit" });
    await creditHeader.click();
    await expect.poll(async () => {
      const state = await kupua.getStoreState();
      return state.orderBy?.replace(/^-/, "") === "credit"
        && !state.loading
        && state.sortAroundFocusStatus === null;
    }).toBe(true);

    // Shift+click behaves exactly like a normal primary selection.
    const sourceHeader = kupua.page.locator('[role="columnheader"]', { hasText: "Source" });
    await sourceHeader.click({ modifiers: ["Shift"] });
    await expect.poll(async () => {
      const state = await kupua.getStoreState();
      return state.orderBy === "source"
        && !state.loading
        && state.sortAroundFocusStatus === null;
    }).toBe(true);

    const sourceIndicator = sourceHeader.locator('span[aria-hidden="true"] svg');
    expect(await sourceIndicator.count()).toBe(1);
    expect(await creditHeader.locator('span[aria-hidden="true"] svg').count()).toBe(0);

    // The toolbar has the same primary-only Shift+click semantics.
    await kupua.page.locator('button[aria-haspopup="listbox"]').click();
    const creditOption = kupua.page.locator('[role="option"][data-sort-key="credit"]');
    await creditOption.click({ modifiers: ["Shift"] });
    await expect.poll(async () => {
      const state = await kupua.getStoreState();
      return state.orderBy === "credit"
        && !state.loading
        && state.sortAroundFocusStatus === null;
    }).toBe(true);

    const searchSorts: unknown[][] = [];
    kupua.page.on("request", (request) => {
      if (request.method() !== "POST" || !request.url().includes("/_search")) return;
      const body = request.postDataJSON() as { sort?: unknown[] } | null;
      if (body?.sort) searchSorts.push(body.sort);
    });

    // Pasted comma URLs keep only a valid first token and replace in place.
    await kupua.startSearch("orderBy=credit,dateAddedToCollection");
    await expect.poll(async () => {
      const state = await kupua.getStoreState();
      return state.orderBy === "credit" && !state.loading;
    }).toBe(true);
    await expect(kupua.page).toHaveURL(/orderBy=credit(?:&|$)/);
    expect(kupua.page.url()).not.toContain(",");

    expect(searchSorts.length).toBeGreaterThan(0);
    expect(searchSorts).toContainEqual([
      { "metadata.credit": "asc" },
      { uploadTime: "desc" },
      { id: "asc" },
    ]);

    const store = await kupua.getStoreState();
    expect(store.error).toBeNull();
  });
});

// ===========================================================================
// URL state — pasting a URL with filters loads correct results
// ===========================================================================

test.describe("URL state", () => {
  test("navigating to a URL with query and sort loads the correct results", async ({ kupua }) => {
    // Navigate directly to a URL with query + custom sort
    await kupua.startSearch("query=london&orderBy=credit");

    const store = await kupua.getStoreState();

    // Should have loaded results (query "london" should match something in sample data)
    expect(store.resultsLength).toBeGreaterThan(0);
    expect(store.error).toBeNull();

    // The result count should be less than the full 10k (filtered by query)
    expect(store.total).toBeLessThan(10000);
    expect(store.total).toBeGreaterThan(0);

    // The sort should be "credit" (ascending — no minus prefix)
    expect(store.orderBy).toBe("credit");

    // The status bar should reflect the filtered count
    const statusBar = kupua.page.locator('[role="status"]');
    const text = await statusBar.textContent();
    expect(text).toContain("matches");
    const displayedCount = parseInt(text!.replace(/[^0-9]/g, ""), 10);
    expect(displayedCount).toBe(store.total);
  });
});

// ===========================================================================
// Fullscreen preview — arrow navigation (Bug: skip-one-image)
// ===========================================================================

test.describe("Viewport thumbnail admission", () => {
  for (const density of ["grid", "justified"] as const) {
    for (const separateOrigin of [false, true]) {
      test(`${density}: visible re-entry and two-row lookahead admit thumbnails with ${separateOrigin ? "separate" : "same"}-origin media`, async ({ kupua, page }) => {
        const mediaOrigin = separateOrigin ? "https://thumbnail-fixture.invalid" : "";
        const held: import("@playwright/test").Route[] = [];
        const requested = new Set<string>();
        let requestCount = 0;
        let released = false;
        let payload = ThumbnailBuffer.alloc(0);
        await page.route("**/src/lib/image-urls.ts*", route => route.fulfill({
          contentType: "application/javascript",
          body: `export const thumbnailsEnabled = true;
            export const getThumbnailUrl = image => window.__thumbnailAdmission?.enabled
              ? (image.thumbnail?.file || "${mediaOrigin}/__thumbnail_admission/" + image.id + ".png") : undefined;
            export const isSamePictureLink = (held, next) => held === next;
            export const getFullImageUrl = getThumbnailUrl;
            export const getZoomImageUrl = getThumbnailUrl;`,
        }));
        await page.route("**/src/components/ImageGrid.tsx*", async route => {
          const response = await route.fetch();
          const body = await response.text();
          const anchor = "const enriched = useEnrichedImage(";
          const rangeAnchor = "const visibleRange = virtualizer.range;";
          expect(body.split(anchor)).toHaveLength(2);
          expect(body.split(rangeAnchor)).toHaveLength(2);
          await route.fulfill({ response, contentType: "application/javascript",
            body: body.replace(anchor, "window.__thumbnailAdmission?.countCell(image); " + anchor)
              .replace(rangeAnchor, rangeAnchor + " if (window.__thumbnailAdmission) window.__thumbnailAdmission.virtualizer = virtualizer;") });
        });
        await page.setViewportSize({ width: 1720, height: 960 });
        await kupua.startSearch();
        const appOrigin = new URL(page.url()).origin;
        payload = ThumbnailBuffer.from(await page.evaluate(() => {
          const canvas = document.createElement("canvas");
          canvas.width = 320;
          canvas.height = 240;
          const context = canvas.getContext("2d")!;
          context.fillStyle = "#187568";
          context.fillRect(0, 0, 320, 240);
          context.fillStyle = "#e7b634";
          context.fillRect(40, 40, 240, 160);
          return canvas.toDataURL("image/png").split(",")[1];
        }), "base64");
        await page.route("**/*", async route => {
          const url = new URL(route.request().url());
          if (url.pathname.startsWith("/__thumbnail_admission/")) {
            requestCount++;
            requested.add(url.pathname);
            if (!released) { held.push(route); return; }
            return route.fulfill({ contentType: "image/png", body: payload });
          }
          return url.origin === appOrigin && !/^\/(es|api|grid-|s3|imgproxy|bedrock)/.test(url.pathname)
            ? route.fallback() : route.fulfill({ status: 404, body: "isolated thumbnail fixture" });
        });
        await page.evaluate(async () => {
          const path = "/src/dal/mock-data-source.ts";
          const { MockDataSource } = await import(path);
          const store = (window as any).__kupua_store__;
          store.setState({ dataSource: new MockDataSource(800) });
          await store.getState().search();
        });
        await page.waitForFunction(() => {
          const state = (window as any).__kupua_store__.getState();
          return state.results.length === 800 && !state.loading && !state._extendForwardInFlight && !state._extendBackwardInFlight;
        });
        await page.evaluate(() => {
          const store = (window as any).__kupua_store__;
          store.setState({ results: store.getState().results.map((image: any, index: number) => {
            const dimensions = { width: index % 7 === 0 ? 1000 : 150, height: 100 };
            return { ...image, source: { ...image.source, dimensions, orientedDimensions: dimensions } };
          }) });
        });
        const button = await getDensityChangeButton(page, density);
        if (button) await button.click();
        const region = page.getByRole("region", { name: `Image results ${density}`, exact: true });
        await expect(region).toBeVisible();
        const assertAdmissionBand = async () => {
          await expect.poll(() => page.evaluate(density => {
            const owner = (window as any).__thumbnailAdmission.virtualizer;
            const range = owner?.range;
            if (!range) return { ready: false };
            const items = owner.getVirtualItems() as { index: number; start: number }[];
            const region = document.querySelector(`[aria-label="Image results ${density}"]`)!;
            const rows = [...region.firstElementChild!.children];
            const first = Math.max(0, range.startIndex - 5);
            const last = Math.min(owner.options.count - 1, range.endIndex + 5);
            return {
              ready: true,
              overscan: owner.options.overscan,
              mounted: rows.length === items.length && items.length === last - first + 1 &&
                items.every((item, index) => item.index === first + index &&
                  Math.abs(Number.parseFloat((rows[index] as HTMLElement).style.top) - item.start) < 0.75),
              loading: rows.length === items.length && rows.every((row, index) => {
                const rowIndex = items[index].index;
                const expected = rowIndex >= range.startIndex && rowIndex <= range.endIndex + 2 ? "eager" : "lazy";
                const images = [...row.querySelectorAll<HTMLImageElement>("img")];
                return images.length > 0 && images.every(image => image.loading === expected);
              }),
            };
          }, density)).toEqual({ ready: true, overscan: 5, mounted: true, loading: true });
        };
        const initialFirst = await region.locator("[data-grid-cell]").first().getAttribute("data-image-id");
        await region.evaluate(element => { element.scrollTop = 3000; });
        await expect.poll(() => region.locator("[data-grid-cell]").first().getAttribute("data-image-id")).not.toBe(initialFirst);
        const stop = await page.evaluate(density => {
          const region = document.querySelector<HTMLElement>(`[aria-label="Image results ${density}"]`)!;
          const bounds = region.getBoundingClientRect();
          const cell = [...region.querySelectorAll<HTMLElement>("[data-grid-cell]")].find(cell => cell.getBoundingClientRect().top > bounds.bottom);
          if (!cell) throw new Error("Partial-row fixture requires overscan");
          region.scrollTop += cell.getBoundingClientRect().top - bounds.bottom + 60;
          const renderCounts = new Map<string, number>();
          const probe = { enabled: true, refills: 0, initial: new Set<Element>(), unsubscribe: () => {}, renderCounts,
            countCell(image: { id: string } | undefined) {
              if (image) renderCounts.set(image.id, (renderCounts.get(image.id) ?? 0) + 1);
            } };
          const store = (window as any).__kupua_store__;
          probe.unsubscribe = store.subscribe((state: any, previous: any) => {
            if (state._extendForwardInFlight && !previous._extendForwardInFlight) probe.refills++;
            if (state._extendBackwardInFlight && !previous._extendBackwardInFlight) probe.refills++;
          });
          (window as any).__thumbnailAdmission = probe;
          store.setState({ results: store.getState().results.map((image: any) => ({ ...image })) });
          return region.scrollTop;
        }, density);
        try {
          await expect(region.locator("img").first()).toBeAttached();
          await assertAdmissionBand();
          if (density === "justified") {
            const pendingThumbnail = region.locator("img").first();
            const description = await pendingThumbnail.getAttribute("alt");
            expect(description).toBeTruthy();
            await expect(region.getByRole("img", { name: description!, exact: true })).toBeAttached();
            expect(await pendingThumbnail.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(0);
            await expect(pendingThumbnail).toHaveCSS("color", "rgba(0, 0, 0, 0)");
          }
          await page.evaluate(density => {
            (window as any).__thumbnailAdmission.initial = new Set(document.querySelectorAll(`[aria-label="Image results ${density}"] img`));
          }, density);
          for (const displacement of [4000, 8000, 0]) {
            await region.evaluate((element, top) => { element.scrollTop = top; }, stop + displacement);
            await page.waitForTimeout(150);
            await assertAdmissionBand();
          }
          released = true;
          await Promise.all(held.splice(0).map(route => route.fulfill({ contentType: "image/png", body: payload })));
          await expect.poll(() => page.evaluate(density => {
            const region = document.querySelector(`[aria-label="Image results ${density}"]`)!;
            const bounds = region.getBoundingClientRect();
            const visible = [...region.querySelectorAll<HTMLImageElement>("img")].filter(image => {
              const cell = image.closest("[data-grid-cell]")!.getBoundingClientRect();
              return cell.bottom > bounds.top && cell.top < bounds.bottom;
            });
            return visible.length ? visible.filter(image => !image.complete || image.naturalWidth === 0).length : -1;
          }, density), { timeout: 4000 }).toBe(0);
          const result = await page.evaluate(async density => {
            const region = document.querySelector(`[aria-label="Image results ${density}"]`)!;
            const bounds = region.getBoundingClientRect();
            const images = [...region.querySelectorAll<HTMLImageElement>("img")];
            const visible = images.filter(image => {
              const cell = image.closest("[data-grid-cell]")!.getBoundingClientRect();
              return cell.bottom > bounds.top && cell.top < bounds.bottom;
            });
            const sources = visible.map(image => image.currentSrc);
            await Promise.all(visible.map(image => image.decode()));
            if (!region.isConnected || document.querySelector(`[aria-label="Image results ${density}"]`) !== region ||
                visible.some((image, index) => !image.isConnected || !region.contains(image) || image.currentSrc !== sources[index])) {
              throw new Error("Visible media changed during decode observation");
            }
            const probe = (window as any).__thumbnailAdmission;
            return { count: visible.length, eagerVisible: visible.filter(image => image.loading === "eager").length,
              overscan: images.length - visible.length,
              remounted: visible.filter(image => !probe.initial.has(image)).length,
              partial: visible.filter(image => {
                const slot = image.parentElement!.getBoundingClientRect();
                return slot.top < bounds.bottom && slot.bottom > bounds.bottom;
              }).length,
              rowHeights: new Set(visible.map(image => image.closest("[data-grid-cell]")!.parentElement!.getBoundingClientRect().height)).size,
              refills: probe.refills, sources: visible.map(image => new URL(image.src).pathname) };
          }, density);
          expect(result.count).toBeGreaterThan(0);
          expect(result.eagerVisible).toBe(result.count);
          expect(result.overscan).toBeGreaterThan(0);
          expect(result.remounted).toBe(result.count);
          expect(result.partial).toBeGreaterThan(0);
          if (density === "justified") expect(result.rowHeights).toBeGreaterThan(1);
          expect(result.refills).toBe(0);
          expect(result.sources.every(source => requested.has(source))).toBe(true);
          await page.evaluate(density => {
            const region = document.querySelector<HTMLElement>(`[aria-label="Image results ${density}"]`)!;
            const bounds = region.getBoundingClientRect();
            const probe = (window as any).__thumbnailAdmission;
            const owner = probe.virtualizer;
            const items = owner.getVirtualItems() as { index: number }[];
            const rows = [...region.firstElementChild!.children];
            const retainedRow = items.findIndex(item => item.index === owner.range.endIndex + 3);
            const enteringRow = items.findIndex(item => item.index === owner.range.endIndex + 1);
            const image = rows[retainedRow]?.querySelector<HTMLImageElement>("img");
            if (!image || image.loading !== "lazy" || image.getBoundingClientRect().top <= bounds.bottom) {
              throw new Error("Retained-node control requires a lazy row beyond the two-row band");
            }
            probe.retained = image;
            probe.retainedId = image.closest<HTMLElement>("[data-grid-cell]")!.dataset.imageId;
            probe.retainedRow = items[retainedRow].index;
            probe.retainedSource = image.src;
            probe.retainedRenderCount = probe.renderCounts.get(probe.retainedId);
            const enteringBounds = rows[enteringRow].getBoundingClientRect();
            region.scrollTop += enteringBounds.top - bounds.bottom + enteringBounds.height / 2;
          }, density);
          await page.waitForFunction(density => {
            const probe = (window as any).__thumbnailAdmission;
            const image = probe.retained as HTMLImageElement;
            const region = document.querySelector(`[aria-label="Image results ${density}"]`)!;
            const range = probe.virtualizer.range;
            return region.contains(image) && image.isConnected && image.src === probe.retainedSource &&
              image.closest<HTMLElement>("[data-grid-cell]")!.dataset.imageId === probe.retainedId &&
              probe.retainedRow > range.endIndex && probe.retainedRow <= range.endIndex + 2 &&
              image.closest("[data-grid-cell]")!.getBoundingClientRect().top >= region.getBoundingClientRect().bottom &&
              image.loading === "eager" && image.complete && image.naturalWidth > 0;
          }, density);
          await assertAdmissionBand();
          expect(await page.evaluate(() => {
            const probe = (window as any).__thumbnailAdmission;
            return probe.renderCounts.get(probe.retainedId) - probe.retainedRenderCount;
          })).toBe(0);
          await page.evaluate(density => {
            const region = document.querySelector<HTMLElement>(`[aria-label="Image results ${density}"]`)!;
            const image = (window as any).__thumbnailAdmission.retained as HTMLImageElement;
            region.scrollTop += image.closest("[data-grid-cell]")!.getBoundingClientRect().top - region.getBoundingClientRect().top - 40;
          }, density);
          await page.waitForFunction(density => {
            const probe = (window as any).__thumbnailAdmission;
            const image = probe.retained as HTMLImageElement;
            const region = document.querySelector(`[aria-label="Image results ${density}"]`)!;
            const viewport = region.getBoundingClientRect();
            const cell = image.closest<HTMLElement>("[data-grid-cell]")!;
            const bounds = cell.getBoundingClientRect();
            return region.contains(image) && image.isConnected && cell.dataset.imageId === probe.retainedId &&
              image.loading === "eager" && bounds.bottom > viewport.top && bounds.top < viewport.bottom;
          }, density);
          expect(await page.evaluate(() => {
            const probe = (window as any).__thumbnailAdmission;
            return probe.renderCounts.get(probe.retainedId) - probe.retainedRenderCount;
          })).toBe(0);
          const replacement = await page.evaluate(() => {
            const probe = (window as any).__thumbnailAdmission;
            const url = new URL(probe.retained.src);
            url.pathname = url.pathname.replace(/\.png$/, "-replacement.png");
            probe.replacement = url.href;
            const store = (window as any).__kupua_store__;
            store.setState({ results: store.getState().results.map((image: any) => image.id === probe.retainedId
              ? { ...image, thumbnail: { file: url.href } } : image) });
            return url.pathname;
          });
          await page.waitForFunction(() => {
            const probe = (window as any).__thumbnailAdmission;
            const image = probe.retained as HTMLImageElement;
            return image.isConnected && image.src === probe.replacement && image.complete && image.naturalWidth > 0;
          });
          await page.evaluate(async density => {
            const probe = (window as any).__thumbnailAdmission;
            await probe.retained.decode();
            const region = document.querySelector(`[aria-label="Image results ${density}"]`)!;
            const viewport = region.getBoundingClientRect();
            const bounds = probe.retained.closest("[data-grid-cell]").getBoundingClientRect();
            if (!region.contains(probe.retained) || !probe.retained.isConnected ||
                bounds.bottom <= viewport.top || bounds.top >= viewport.bottom ||
                probe.retained.currentSrc !== probe.replacement || probe.refills !== 0) {
              throw new Error("Retained thumbnail lost its current source or triggered a refill");
            }
          }, density);
          expect(requested.has(replacement)).toBe(true);
          expect(await page.evaluate(() => {
            const probe = (window as any).__thumbnailAdmission;
            return probe.renderCounts.get(probe.retainedId) - probe.retainedRenderCount;
          })).toBeGreaterThan(0);
          await region.evaluate(element => { element.scrollTop = element.scrollHeight; });
          await expect.poll(() => page.evaluate(() => {
            const owner = (window as any).__thumbnailAdmission.virtualizer;
            return owner.range.endIndex === owner.options.count - 1;
          })).toBe(true);
          await assertAdmissionBand();
          await region.evaluate(element => {
            const owner = (window as any).__thumbnailAdmission.virtualizer;
            const lastItem = owner.getVirtualItems().at(-1);
            element.scrollTop = lastItem.start - element.clientHeight - 1;
          });
          await expect.poll(() => page.evaluate(() => {
            const owner = (window as any).__thumbnailAdmission.virtualizer;
            return owner.range.endIndex === owner.options.count - 2;
          })).toBe(true);
          await assertAdmissionBand();
          expect(await page.evaluate(() => (window as any).__thumbnailAdmission.refills)).toBe(0);
          expect(requestCount).toBeLessThan(300);
        } finally {
          released = true;
          await Promise.all(held.splice(0).map(route => route.fulfill({ contentType: "image/png", body: payload })));
          await page.evaluate(() => {
            (window as any).__thumbnailAdmission?.unsubscribe();
            delete (window as any).__thumbnailAdmission;
          });
        }
      });
    }
  }
});

test.describe("KUP-021 media fallback", () => {
  const pixel = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

  async function setupMedia(kupua: import("../shared/helpers").KupuaHelpers, outcome: "full" | "thumbnail" | "failed" | "held") {
    const page = kupua.page;
    const requests: string[] = [];
    let originalImageId: string | undefined;
    let held: import("@playwright/test").Route | undefined;
    await page.route("**/src/lib/image-urls.ts", (route) => route.fulfill({
      contentType: "application/javascript",
      body: `export const thumbnailsEnabled = true;
        const pixel = "data:image/gif;base64,${pixel}";
        export const getThumbnailUrl = image => window.__mediaFallback?.targets.has(image.id) ? "/__fallback_media/thumbnail/" + image.id + ".gif" : pixel;
        export const getFullImageUrl = image => window.__mediaFallback?.targets.has(image.id) ? "/__fallback_media/full/" + image.id + ".gif" : pixel;
        export const isSamePictureLink = (held, next) => held === next;
        export const getZoomImageUrl = getFullImageUrl;`,
    }));
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() !== "image") return route.fallback();
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.startsWith("/__fallback_media/")) {
        requests.push(pathname);
        const isOriginal = originalImageId !== undefined && pathname.includes(originalImageId);
        if (isOriginal && outcome === "held" && pathname.includes("/full/")) { held = route; return; }
        if (isOriginal && outcome !== "full" && (outcome !== "thumbnail" || pathname.includes("/full/"))) {
          await route.fulfill({ status: 404, body: "local unavailable fixture" });
          return;
        }
      }
      await route.fulfill({ contentType: "image/gif", body: Buffer.from(pixel, "base64") });
    });
    await kupua.startSearch();
    await page.waitForFunction(() => !(window as any).__kupua_store__.getState().loading);
    const identities = await page.evaluate(() => {
      const results = (window as any).__kupua_store__.getState().results;
      return { first: results[5].id as string, second: results[6].id as string };
    });
    originalImageId = identities.first;
    await page.evaluate(({ first, second }) => {
      const probe = {
        first, second, targets: new Set([first]), errors: 0, railErrors: 0, rawRelative: false, resolvedAbsolute: false,
        wrapper: null as Element | null,
        onError: (event: Event) => {
          const image = event.target;
          if (!(image instanceof HTMLImageElement)) return;
          if (image.closest('[aria-label="Image original and crops select"]')) { probe.railErrors++; return; }
          if (image.getAttribute("fetchpriority") !== "high") return;
          if (!image.closest("[data-detail-image-id]")) return;
          probe.wrapper ??= image.closest("[data-detail-image-id]");
          probe.errors++;
          probe.rawRelative = (image.getAttribute("src") ?? "").startsWith("/");
          probe.resolvedAbsolute = image.src.startsWith(location.origin + "/");
          if (probe.errors >= 3) event.stopImmediatePropagation();
        },
      };
      (window as any).__mediaFallback = probe;
      document.addEventListener("error", probe.onError, true);
      const store = (window as any).__kupua_store__;
      const state = store.getState();
      store.setState({ results: state.results.map((image: { id: string }) => image.id === first ? { ...image } : image) });
    }, identities);
    await expect.poll(() => requests.filter(path => path.includes("/thumbnail/"))).toHaveLength(1);
    await page.evaluate(async () => {
      const { pushNavigate } = await import("/src/lib/orchestration/search.ts");
      pushNavigate((window as any).__kupua_router__.navigate, {
        to: "/search", search: { nonFree: "true", image: (window as any).__mediaFallback.first },
      });
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    return { requests, release: async () => { if (held) await held.fulfill({ status: 404, body: "obsolete local failure" }); }, isHeld: () => Boolean(held) };
  }

  test.afterEach(async ({ page }) => {
    await page.evaluate(async () => {
      const probe = (window as any).__mediaFallback;
      if (!probe) return;
      await (window as any).__kupua_router__.navigate({ to: "/search", search: { nonFree: "true" }, replace: true });
      document.removeEventListener("error", probe.onError, true);
      delete (window as any).__mediaFallback;
    });
  });

  for (const outcome of ["full", "thumbnail"] as const) {
    test(`${outcome} success remains decoded and usable`, async ({ kupua, page }) => {
      const fixture = await setupMedia(kupua, outcome);
      await page.waitForFunction(() => {
        const image = document.querySelector('[data-detail-image-id] img[fetchpriority="high"]') as HTMLImageElement;
        return image?.complete && image.naturalWidth > 0;
      });
      const image = page.locator('[data-detail-image-id] img[fetchpriority="high"]');
      await expect(image).toHaveAttribute("src", new RegExp(`/__fallback_media/${outcome === "full" ? "full" : "thumbnail"}/`));
      expect(await page.evaluate(() => (window as any).__mediaFallback.errors)).toBe(outcome === "full" ? 0 : 1);
      expect(fixture.requests.filter(path => path.includes("/full/"))).toHaveLength(1);
      expect(fixture.requests.filter(path => path.includes("/thumbnail/"))).toHaveLength(1);
      await expect(page.getByText("Image preview not available", { exact: true })).toHaveCount(0);
    });
  }

  test("relative thumbnail failure terminates once and a new image starts clean", async ({ kupua, page }) => {
    const fixture = await setupMedia(kupua, "failed");
    await page.waitForFunction(() => (window as any).__mediaFallback.errors >= 3 || document.body.textContent?.includes("Image preview not available"));
    expect(await page.evaluate(() => ({
      errors: (window as any).__mediaFallback.errors,
      relative: (window as any).__mediaFallback.rawRelative,
      absolute: (window as any).__mediaFallback.resolvedAbsolute,
    }))).toEqual({ errors: 2, relative: true, absolute: true });
    expect(await page.evaluate(() => (window as any).__mediaFallback.railErrors)).toBe(1);
    expect(fixture.requests.filter(path => path.includes("/full/"))).toHaveLength(1);
    const thumbnailRequests = fixture.requests.filter(path => path.includes("/thumbnail/")).length;
    expect(thumbnailRequests).toBeGreaterThanOrEqual(2);
    expect(thumbnailRequests).toBeLessThanOrEqual(3);
    await expect(page.getByText("Image preview not available", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to search" })).toBeVisible();
    await page.evaluate(() => (window as any).__mediaFallback.targets.add((window as any).__mediaFallback.second));
    await page.getByRole("button", { name: "Next image", exact: true }).click();
    await page.waitForFunction(() => {
      const probe = (window as any).__mediaFallback;
      const wrapper = document.querySelector(`[data-detail-image-id="${probe.second}"]`);
      const image = wrapper?.querySelector('img[fetchpriority="high"]') as HTMLImageElement;
      return wrapper === probe.wrapper && image?.complete && image.naturalWidth > 0;
    });
    await expect(page.getByText("Image preview not available", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Back to search" }).click();
    await expect(page.locator("[data-detail-image-id]")).toHaveCount(0);
  });

  test("an obsolete full-image response cannot fail the newer displayed image", async ({ kupua, page }) => {
    const fixture = await setupMedia(kupua, "held");
    await expect.poll(fixture.isHeld).toBe(true);
    await page.evaluate(() => (window as any).__mediaFallback.targets.add((window as any).__mediaFallback.second));
    await page.getByRole("button", { name: "Next image", exact: true }).click();
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-detail-image-id] img[fetchpriority="high"]') as HTMLImageElement;
      return image?.src.includes((window as any).__mediaFallback.second) && image.complete && image.naturalWidth > 0;
    });
    await fixture.release();
    await expect(page.getByText("Image preview not available", { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__mediaFallback.errors)).toBe(0);
  });
});

test.describe("KUP-019 mounted traversal consumers", () => {
  test.beforeEach(async ({ kupua, page }) => {
    await page.route("**/src/lib/image-urls.ts", (route) => route.fulfill({
      contentType: "application/javascript",
      body: `export const thumbnailsEnabled = true;
        export const isSamePictureLink = (held, next) => held === next;
        export const getThumbnailUrl = image => "/__traversal_media/" + image.id + ".gif";
        export const getFullImageUrl = getThumbnailUrl;
        export const getZoomImageUrl = getThumbnailUrl;`,
    }));
    await page.route("**/*", (route) => route.request().resourceType() === "image"
      ? route.fulfill({ contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64") })
      : route.fallback());
    await kupua.startSearch();
    await page.waitForFunction(() => !(window as any).__kupua_store__.getState().loading);
    await page.evaluate(() => {
      const store = (window as any).__kupua_store__;
      const state = store.getState();
      const source = state.dataSource;
      const original = source.searchAfter;
      const fixture = {
        source, original, hold: true, release: null as null | (() => void),
        origin: state.results.at(-1).id, previous: state.results.at(-2).id,
        destination: state.results[10].id, size: state.results.length, next: null as string | null,
      };
      (window as any).__traversalWindow = fixture;
      source.searchAfter = async function(...args: any[]) {
        const result = await original.apply(this, args);
        if (!fixture.hold) return result;
        fixture.hold = false;
        fixture.next = result.hits[0]?.id ?? null;
        await new Promise<void>((resolve) => { fixture.release = resolve; });
        const signal = args.find((value) => value instanceof AbortSignal);
        if (signal?.aborted) throw new DOMException("superseded", "AbortError");
        return result;
      };
    });
  });

  test.afterEach(async ({ page }) => {
    await page.evaluate(async () => {
      const fixture = (window as any).__traversalWindow;
      if (fixture) {
        fixture.release?.();
        fixture.source.searchAfter = fixture.original;
        delete (window as any).__traversalWindow;
      }
      if (document.fullscreenElement) await document.exitFullscreen();
    });
  });

  async function openConsumer(page: import("@playwright/test").Page, consumer: "detail" | "fullscreen") {
    const setup = await page.evaluateHandle((kind) => {
      const job = { complete: false, error: null as string | null, pending: undefined as Promise<void> | undefined };
      job.pending = (async () => {
        const fixture = (window as any).__traversalWindow;
        const store = (window as any).__kupua_store__;
        store.getState().setFocusedImageId(fixture.origin);
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        if (kind === "detail") {
          const modulePath = "/src/lib/orchestration/search.ts";
          const { pushNavigate } = await import(modulePath);
          const router = (window as any).__kupua_router__;
          pushNavigate(router.navigate, { to: "/search", search: { nonFree: "true", image: fixture.origin } });
        }
      })();
      job.pending.then(() => { job.complete = true; }, (error) => { job.error = String(error); });
      return job;
    }, consumer);
    await waitForFixtureSetup(page, setup);
    if (consumer === "detail") {
      await expect(page.locator("[data-detail-image-id]")).toHaveAttribute("data-detail-image-id", await page.evaluate(() => (window as any).__traversalWindow.origin));
    } else {
      await page.keyboard.press("f");
      await page.waitForFunction(() => document.fullscreenElement !== null);
      await expect(page.locator('[data-fullscreen-preview="active"] [aria-label="Previous image"]')).toBeVisible();
    }
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => (window as any).__traversalWindow.release !== null);
  }

  async function releaseWindow(page: import("@playwright/test").Page) {
    await page.evaluate(() => (window as any).__traversalWindow.release());
    await page.waitForFunction(() => (window as any).__kupua_store__.getState().results.length > (window as any).__traversalWindow.size);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  }

  for (const consumer of ["detail", "fullscreen"] as const) {
    test(`${consumer}: newer resident intent survives a held extension`, async ({ page }) => {
      await openConsumer(page, consumer);
      if (consumer === "detail") {
        await page.evaluate(() => {
          const router = (window as any).__kupua_router__;
          router.navigate({ to: "/search", search: { nonFree: "true", image: (window as any).__traversalWindow.destination }, replace: true });
        });
        await expect(page.locator("[data-detail-image-id]")).toHaveAttribute("data-detail-image-id", await page.evaluate(() => (window as any).__traversalWindow.destination));
      } else {
        await page.keyboard.press("ArrowLeft");
        await page.waitForFunction(() => (window as any).__kupua_store__.getState().focusedImageId === (window as any).__traversalWindow.previous);
      }
      const rendered = consumer === "fullscreen" ? await page.locator('[data-fullscreen-preview="active"] img').getAttribute("src") : null;
      await releaseWindow(page);
      if (consumer === "detail") {
        const expected = await page.evaluate(() => (window as any).__traversalWindow.destination);
        expect(new URL(page.url()).searchParams.get("image")).toBe(expected);
        await expect(page.locator("[data-detail-image-id]")).toHaveAttribute("data-detail-image-id", expected);
      } else {
        expect(await page.evaluate(() => (window as any).__kupua_store__.getState().focusedImageId === (window as any).__traversalWindow.previous)).toBe(true);
        expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
        await expect(page.locator('[data-fullscreen-preview="active"] img')).toHaveAttribute("src", rendered!);
      }
    });

    test(`${consumer}: ordinary held extension advances exactly once`, async ({ page }) => {
      await openConsumer(page, consumer);
      await releaseWindow(page);
      const next = await page.evaluate(() => (window as any).__traversalWindow.next);
      expect(next).not.toBeNull();
      if (consumer === "detail") {
        expect(new URL(page.url()).searchParams.get("image")).toBe(next);
        await expect(page.locator("[data-detail-image-id]")).toHaveAttribute("data-detail-image-id", next);
      } else {
        expect(await page.evaluate(() => (window as any).__kupua_store__.getState().focusedImageId)).toBe(next);
        expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
        await expect(page.locator('[data-fullscreen-preview="active"] img')).toBeVisible();
      }
    });
  }
});

test.describe("KUP-027 native preview exit settlement", () => {
  test.beforeEach(async ({ kupua, page }) => {
    await page.route("**/src/lib/image-urls.ts", (route) => route.fulfill({
      contentType: "application/javascript",
      body: `export const thumbnailsEnabled = true;
        export const isSamePictureLink = (held, next) => held === next;
        export const getThumbnailUrl = image => "/__preview_exit_media/" + image.id + ".gif";
        export const getFullImageUrl = getThumbnailUrl;
        export const getZoomImageUrl = getThumbnailUrl;`,
    }));
    await page.route("**/*", (route) => route.request().resourceType() === "image"
      ? route.fulfill({ contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64") })
      : route.fallback());
    await kupua.startSearch();
    await kupua.switchToTable();
  });

  test.afterEach(async ({ page }) => {
    await page.evaluate(async () => {
      const gate = (window as any).__previewExitGate;
      if (gate) {
        gate.cleanup();
        delete (window as any).__previewExitGate;
      }
      if (document.fullscreenElement) await document.exitFullscreen();
    });
  });

  for (const scenario of ["ordinary", "new-focus", "new-preview", "same-image-preview", "resize", "native-exit"] as const) {
    test(`${scenario}: native completion and queued centering have separate lifetimes`, async ({ kupua, page }) => {
      await kupua.focusNthItem(5);
      await page.keyboard.press("f");
      await page.waitForFunction(() => document.fullscreenElement !== null);
      await expect(page.locator('[data-fullscreen-preview="active"] [aria-label="Next image"]')).toBeVisible();
      await page.waitForFunction(() => {
        const image = document.querySelector('[data-fullscreen-preview="active"] img') as HTMLImageElement;
        return image?.complete && image.naturalWidth > 0;
      });
      for (let step = 0; step < 24; step++) {
        const previous = await kupua.getFocusedImageId();
        await page.keyboard.press("ArrowRight");
        await expect.poll(() => kupua.getFocusedImageId()).not.toBe(previous);
      }
      await page.evaluate(() => {
        const originalRequest = window.requestAnimationFrame;
        const originalCancel = window.cancelAnimationFrame;
        const originalExit = document.exitFullscreen;
        const ownExit = Object.getOwnPropertyDescriptor(document, "exitFullscreen");
        const pending = new Map<number, { callback: FrameRequestCallback; timestamp?: number }>();
        const gate = (window as any).__previewExitGate = {
          pending, originalRequest, originalCancel, captured: 0, executed: 0,
          releaseExit: null as null | (() => void), exitDelivered: false,
          nativeExit: () => originalExit.call(document),
          container: document.querySelector('[aria-label="Image results table"]'),
          releaseFrames() {
            for (const [handle, entry] of pending) {
              if (entry.timestamp === undefined) continue;
              pending.delete(handle);
              gate.executed += 1;
              entry.callback(entry.timestamp);
            }
          },
          cleanup() {
            gate.releaseExit?.();
            for (const handle of pending.keys()) originalCancel.call(window, handle);
            pending.clear();
            window.requestAnimationFrame = originalRequest;
            window.cancelAnimationFrame = originalCancel;
            if (ownExit) Object.defineProperty(document, "exitFullscreen", ownExit);
            else Reflect.deleteProperty(document, "exitFullscreen");
          },
        };
        document.exitFullscreen = async () => {
          await originalExit.call(document);
          await new Promise<void>((resolve) => { gate.releaseExit = resolve; });
          gate.exitDelivered = true;
        };
        window.requestAnimationFrame = (callback) => {
          const body = String(callback);
          if (!body.includes("scrollFocusedIntoView(") || body.includes("requestAnimationFrame(")) return originalRequest.call(window, callback);
          gate.captured += 1;
          const handle = originalRequest.call(window, (timestamp) => {
            const entry = pending.get(handle);
            if (entry) entry.timestamp = timestamp;
          });
          pending.set(handle, { callback });
          return handle;
        };
        window.cancelAnimationFrame = (handle) => {
          pending.delete(handle);
          originalCancel.call(window, handle);
        };
      });
      if (scenario === "native-exit") await page.evaluate(() => (window as any).__previewExitGate.nativeExit());
      else await page.keyboard.press("Backspace");
      await page.waitForFunction((nativeExit) => document.fullscreenElement === null &&
        document.querySelector('[data-fullscreen-preview="active"]') === null &&
        (nativeExit || (window as any).__previewExitGate.releaseExit !== null) &&
        [...(window as any).__previewExitGate.pending.values()].some((entry: any) => entry.timestamp !== undefined), scenario === "native-exit");
      if (scenario === "new-focus" || scenario === "new-preview") await kupua.focusNthItem(12);
      if (scenario === "resize") await page.setViewportSize({ width: 1000, height: 650 });
      const expectedFocus = await kupua.getFocusedImageId();
      if (scenario === "new-preview" || scenario === "same-image-preview") {
        await page.keyboard.press("f");
        await page.waitForFunction(() => document.fullscreenElement !== null);
        await expect(page.locator('[data-fullscreen-preview="active"] [aria-label="Next image"]')).toBeVisible();
      }
      const outcome = await page.evaluate(async () => {
        const gate = (window as any).__previewExitGate;
        const container = document.querySelector('[aria-label="Image results table"]')!;
        const before = container.scrollTop;
        const historyBefore = history.state;
        gate.releaseExit?.();
        await new Promise<void>((resolve) => gate.originalRequest.call(window, resolve));
        const promiseKeptHistory = history.state.kupuaKey === historyBefore.kupuaKey &&
          history.state._kupuaFullscreenPreview === historyBefore._kupuaFullscreenPreview;
        gate.releaseFrames();
        await new Promise<void>((resolve) => gate.originalRequest.call(window, () => gate.originalRequest.call(window, resolve)));
        return { before, after: container.scrollTop, captured: gate.captured, executed: gate.executed,
          exitDelivered: gate.exitDelivered, promiseKeptHistory, sameContainer: container === gate.container,
          nativeActive: document.fullscreenElement !== null,
          previewActive: document.querySelector('[data-fullscreen-preview="active"]') !== null };
      });
      expect(outcome.captured).toBe(1);
      expect(outcome.exitDelivered).toBe(scenario !== "native-exit");
      expect(outcome.promiseKeptHistory).toBe(true);
      expect(outcome.sameContainer).toBe(true);
      expect(await kupua.getFocusedImageId()).toBe(expectedFocus);
      if (scenario === "new-preview" || scenario === "same-image-preview") {
        expect(outcome.nativeActive).toBe(true);
        expect(outcome.previewActive).toBe(true);
        expect(outcome.after).toBe(outcome.before);
      } else {
        expect(outcome.executed).toBe(1);
        const placement = await kupua.waitForUsableViewportPlacement(expectedFocus!);
        expect(Math.abs(placement.signedCenterDistance)).toBeLessThan(50);
      }
    });
  }

  for (const rejectFirst of [false, true]) {
    test(`${rejectFirst ? "rejected then retried" : "ordinary"} non-traversed exit preserves native placement`, async ({ kupua, page }) => {
      await kupua.focusNthItem(12);
      const focus = await kupua.getFocusedImageId();
      const before = await kupua.getScrollTop();
      await page.keyboard.press("f");
      await page.waitForFunction(() => document.fullscreenElement !== null);
      await expect(page.locator('[data-fullscreen-preview="active"] [aria-label="Next image"]')).toBeVisible();
      if (rejectFirst) {
        await page.evaluate(() => {
          const original = document.exitFullscreen;
          const descriptor = Object.getOwnPropertyDescriptor(document, "exitFullscreen");
          const probe = (window as any).__rejectedPreviewExit = { attempts: 0, restore() {
            if (descriptor) Object.defineProperty(document, "exitFullscreen", descriptor);
            else Reflect.deleteProperty(document, "exitFullscreen");
            return original;
          } };
          document.exitFullscreen = async () => { probe.attempts += 1; throw new Error("local rejected exit"); };
        });
        try {
          await page.keyboard.press("Backspace");
          await page.waitForFunction(() => (window as any).__rejectedPreviewExit.attempts === 1);
          expect(await page.evaluate(() => document.fullscreenElement !== null && history.state?._kupuaFullscreenPreview === true)).toBe(true);
          await expect(page.locator('[data-fullscreen-preview="active"] img')).toBeVisible();
        } finally {
          await page.evaluate(() => { (window as any).__rejectedPreviewExit.restore(); delete (window as any).__rejectedPreviewExit; });
        }
      }
      await page.keyboard.press("Backspace");
      await page.waitForFunction(() => document.fullscreenElement === null && document.querySelector('[data-fullscreen-preview="active"]') === null);
      expect(await kupua.getFocusedImageId()).toBe(focus);
      expect(await kupua.getScrollTop()).toBe(before);
    });
  }
});

test.describe("Fullscreen preview — navigation", () => {
  test("ArrowLeft in fullscreen preview moves focus by exactly one image (no skip)", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.seekTo(0.5);

    // Focus an image in the middle of the grid (not the edge — avoids boundary issues)
    await kupua.focusNthItem(5);
    const beforeId = await kupua.getFocusedImageId();
    expect(beforeId).not.toBeNull();

    // Get the global position and the expected prev image
    const beforeState = await kupua.page.evaluate(() => {
      const store = (window as any).__kupua_store__;
      const s = store.getState();
      const gIdx = s.imagePositions.get(s.focusedImageId);
      const prevLocalIdx = (gIdx - 1) - s.bufferOffset;
      return {
        globalIdx: gIdx,
        expectedPrevId: s.results[prevLocalIdx]?.id ?? null,
      };
    });
    expect(beforeState.expectedPrevId).not.toBeNull();

    const fullscreenCapability = await kupua.page.evaluate(() => ({
      enabled: document.fullscreenEnabled,
      requestAvailable: typeof Element.prototype.requestFullscreen === "function",
    }));
    expect(fullscreenCapability).toEqual({ enabled: true, requestAvailable: true });

    // Press 'f' to enter fullscreen preview
    await kupua.page.keyboard.press("f");
    // Configured headless Chromium supports the API, so failure to enter is
    // an application regression rather than an environment skip.
    await kupua.page.waitForFunction(
      () => document.fullscreenElement !== null,
      { timeout: 3000 },
    );

    // Press ArrowLeft — should move focus to exactly the previous image
    await kupua.page.keyboard.press("ArrowLeft");
    await expect.poll(() => kupua.getFocusedImageId()).toBe(beforeState.expectedPrevId);

    // The focused image should be exactly one position back — not two
    const afterId = await kupua.getFocusedImageId();
    expect(afterId).toBe(beforeState.expectedPrevId);
    expect(afterId).not.toBe(beforeId); // sanity: it did move

    // Press ArrowRight — should return to the original image
    await kupua.page.keyboard.press("ArrowRight");
    await expect.poll(() => kupua.getFocusedImageId()).toBe(beforeId);

    // Exit on a traversed identity so FullscreenPreview's return-centering
    // branch runs; returning to the entry identity intentionally preserves
    // the unchanged underlying scroll position.
    await kupua.page.keyboard.press("ArrowLeft");
    await expect.poll(() => kupua.getFocusedImageId()).toBe(beforeState.expectedPrevId);

    // Use the app-owned exit command; browser-native Escape can be swallowed
    // by Chromium's fullscreen permission overlay.
    await kupua.page.keyboard.press("Backspace");
    await kupua.page.waitForFunction(() =>
      document.fullscreenElement === null
      && document.querySelector('[data-fullscreen-preview="active"]') === null,
    );
    const placement = await kupua.waitForUsableViewportPlacement(beforeState.expectedPrevId!);
    expect(placement).toMatchObject({ imageId: beforeState.expectedPrevId, visible: true });
    expect(Math.abs(placement.signedCenterDistance)).toBeLessThan(50);
  });

  test("table fullscreen preview returns the last-viewed image to usable centre", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.switchToTable();
    await kupua.focusNthItem(8);
    const startId = await kupua.getFocusedImageId();
    expect(startId).not.toBeNull();

    await kupua.page.keyboard.press("f");
    await kupua.page.waitForFunction(() => document.fullscreenElement !== null);
    await kupua.page.keyboard.press("ArrowRight");
    await expect.poll(() => kupua.getFocusedImageId()).not.toBe(startId);
    const lastViewedId = await kupua.getFocusedImageId();
    expect(lastViewedId).not.toBeNull();

    await kupua.page.keyboard.press("Backspace");
    await kupua.page.waitForFunction(() =>
      document.fullscreenElement === null
      && document.querySelector('[data-fullscreen-preview="active"]') === null,
    );
    const placement = await kupua.waitForUsableViewportPlacement(lastViewedId!);
    expect(placement).toMatchObject({ imageId: lastViewedId, visible: true });
    expect(Math.abs(placement.signedCenterDistance)).toBeLessThan(50);
  });

});

test.describe("Table image detail — return placement", () => {
  test("table detail returns the last-viewed image to usable centre", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.switchToTable();
    const entryId = await kupua.openDetailForNthItem(8);
    await kupua.detailNextAndWait();
    const lastViewedId = await kupua.getDetailImageId();
    expect(lastViewedId).not.toBeNull();
    expect(lastViewedId).not.toBe(entryId);

    await kupua.closeDetailViaBackspace();
    const placement = await kupua.waitForUsableViewportPlacement(lastViewedId!);
    expect(placement).toMatchObject({ imageId: lastViewedId, visible: true });
    expect(Math.abs(placement.signedCenterDistance)).toBeLessThan(50);
  });
});

async function openVisibleDetail(kupua: import("../shared/helpers").KupuaHelpers, mode: "explicit" | "phantom") {
  const page = kupua.page;
  const point = await kupua.waitForHitTestedImagePoint({ topInset: 20 });
  await page.mouse.click(point.x, point.y, { clickCount: mode === "explicit" ? 2 : 1 });
  await expect(page.locator('[data-detail-image-id]')).toHaveAttribute('data-detail-image-id', point.imageId);
  return point.imageId;
}

test("results Settings stays scoped and image fullscreen aligns with Next", async ({ kupua, page }) => {
  await page.route("**/src/lib/image-urls.ts*", route => route.fulfill({ contentType: "application/javascript", body: `
    export const thumbnailsEnabled = false;
    export const isSamePictureLink = (held, next) => held === next;
    export const getFullImageUrl = () => 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    export const getThumbnailUrl = () => undefined;
    export const getZoomImageUrl = () => undefined;
  ` }));
  await kupua.startSearch("", "grid");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("button", { name: "Smaller thumbnails", exact: true })).toBeVisible();
  await expect(menu.getByRole("menuitemcheckbox", { name: /Lock this view|View locked as Home/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /full screen/i })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openVisibleDetail(kupua, "explicit");
  const detail = page.locator("[data-detail-image-id]");
  await detail.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(menu.getByRole("button", { name: "Smaller thumbnails", exact: true })).toHaveCount(0);
  await expect(menu.getByRole("menuitemcheckbox", { name: /Lock this view|View locked as Home/ })).toHaveCount(0);
  await expect(menu.getByRole("button", { name: /full screen/i })).toHaveCount(0);
  await page.keyboard.press("Escape");
  try {
    for (const fullscreen of [false, true]) {
      if (fullscreen) {
        await page.keyboard.press("f");
        await page.waitForFunction(() => document.fullscreenElement?.closest("[data-detail-image-id]") !== null
          && document.fullscreenElement !== null);
      }
      await page.mouse.move(200, 200);
      const corner = detail.getByRole("button", { name: fullscreen ? "Exit full screen" : "Full screen", exact: true }).locator("svg");
      const next = detail.getByRole("button", { name: "Next image", exact: true }).locator("svg");
      await expect(corner).toBeVisible();
      await expect(next).toBeVisible();
      const cornerBox = (await corner.boundingBox())!;
      const nextBox = (await next.boundingBox())!;
      expect(Math.abs(cornerBox.x + cornerBox.width / 2 - nextBox.x - nextBox.width / 2)).toBeLessThan(0.5);
      if (fullscreen) {
        const image = detail.getByTestId("detail-image-container").locator('img[fetchpriority="high"]');
        const transform = () => image.evaluate(element => element.style.transform);
        for (const [key, scale] of [["+", "1.5"], ["=", "2.25"], ["-", "1.5"]]) {
          await page.keyboard.press(key);
          await expect.poll(transform).toContain(`scale3d(${scale},`);
        }
        await page.keyboard.press("0");
        await expect.poll(transform).toBe("");
        const original = await detail.getAttribute("data-detail-image-id");
        const nextButton = detail.getByRole("button", { name: "Next image", exact: true });
        await nextButton.click();
        await expect(detail).not.toHaveAttribute("data-detail-image-id", original!);
        const advanced = await detail.getAttribute("data-detail-image-id");
        await expect(nextButton).not.toBeFocused();
        await page.keyboard.press("Space");
        await expect.poll(transform).toContain("scale3d(3,");
        await expect(detail).toHaveAttribute("data-detail-image-id", advanced!);
        const zoomed = await transform();
        await page.keyboard.press("ArrowLeft");
        await expect.poll(transform).not.toBe(zoomed);
        const panned = await transform();
        await page.keyboard.press("Home");
        await expect.poll(transform).not.toBe(panned);
        const topCorner = await transform();
        await page.keyboard.press("End");
        await expect.poll(transform).not.toBe(topCorner);
        await expect(detail).toHaveAttribute("data-detail-image-id", advanced!);
        await page.keyboard.press("0");
        await expect.poll(transform).toBe("");
        await detail.getByRole("button", { name: "Previous image", exact: true }).click();
        await expect(detail).toHaveAttribute("data-detail-image-id", original!);
        await page.keyboard.press("Space");
        await expect.poll(transform).toContain("scale3d(3,");
        await page.keyboard.press("Space");
        await expect.poll(transform).toBe("");
        await detail.getByRole("button", { name: "Exit full screen", exact: true }).click();
        await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
        const enter = detail.getByRole("button", { name: "Full screen", exact: true });
        await expect(enter).not.toBeFocused();
        await enter.click();
        await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
        await expect(detail.getByRole("button", { name: "Exit full screen", exact: true })).toBeVisible();
        await expect(detail.getByRole("button", { name: "Exit full screen", exact: true })).not.toBeFocused();
        await page.keyboard.press("=");
        await expect.poll(transform).toContain("scale3d(1.5,");
        await page.keyboard.press("0");
        await expect.poll(transform).toBe("");
      }
    }
  } finally {
    await page.evaluate(async () => { if (document.fullscreenElement) await document.exitFullscreen(); });
  }
});

test.describe("Detail close during list restoration", () => {
  for (const view of ["grid", "table"] as const) {
    for (const mode of ["explicit", "phantom"] as const) {
      for (const variant of ["early-traversed", "settled-traversed", "early-original", "settled-original", "early-keyboard", "early-clear"] as const) {
        if (mode === "phantom" && variant.startsWith("settled")) continue;
        if (variant === "early-keyboard" && mode !== "explicit") continue;
        if (variant === "early-clear" && (mode !== "explicit" || view !== "grid")) continue;
        test(`${view} ${mode} ${variant}: reload close reuses pending restoration`, async ({ kupua, page }) => {
          if (mode === "phantom") await kupua.ensurePhantomMode();
          else await kupua.ensureExplicitMode();
          await kupua.startSearch("", view);
          await kupua.seekTo(0.5);
          const entry = await openVisibleDetail(kupua, mode);
          const original = variant.endsWith("original");
          const settled = variant.startsWith("settled");
          const nativePlacement = await kupua.waitForUsableViewportPlacement(entry);
          if (!original) await kupua.detailNextAndWait();
          const target = (await kupua.getDetailImageId())!;
          expect(target === entry).toBe(original);
          const detailImage = await page.evaluate(id => {
            const state = (window as any).__kupua_store__.getState();
            return state.results[state.imagePositions.get(id) - state.bufferOffset];
          }, target);
          expect(detailImage?.id).toBe(target);
          await page.addInitScript((detailImage) => {
            const target = detailImage.id;
            let store: any;
            const probe = (window as any).__detailReload = { ready: 0, targetReads: 0, released: false,
              pending: [] as Array<{ operation: string; stage: string; signal?: AbortSignal }>,
              release: () => {}, cleanup: () => {} };
            Object.defineProperty(window, "__kupua_store__", { configurable: true,
              get: () => store,
              set: (value) => {
                store = value;
                const source = store.getState().dataSource;
                const originalById = source.getById;
                source.getById = function (id: string, signal?: AbortSignal) {
                  if (id !== target) return originalById.call(this, id, signal);
                  signal?.throwIfAborted();
                  return Promise.resolve({ image: detailImage });
                };
                const original = source.searchAfter;
                const originalCount = source.countBefore;
                let release!: () => void;
                const pending = new Promise<void>(resolve => { release = resolve; });
                probe.release = () => { probe.released = true; release(); };
                source.searchAfter = async function (...args: any[]) {
                  const read = { operation: args[0].ids ? "lookup" : "range", stage: "request", signal: args[3] };
                  probe.pending.push(read);
                  try {
                    if (args[0].ids && args[0].length === 1) {
                      if (args[0].ids === target) probe.targetReads += 1;
                      probe.ready += 1;
                      read.stage = "held";
                      await pending;
                    }
                    return await original.apply(this, args);
                  } finally {
                    probe.pending.splice(probe.pending.indexOf(read), 1);
                  }
                };
                source.countBefore = async function (...args: any[]) {
                  const read = { operation: "rank", stage: "request", signal: args[2] };
                  probe.pending.push(read);
                  try { return await originalCount.apply(this, args); }
                  finally { probe.pending.splice(probe.pending.indexOf(read), 1); }
                };
                probe.cleanup = () => { probe.release(); source.getById = originalById; source.searchAfter = original; source.countBefore = originalCount; };
              },
            });
          }, detailImage);
          await page.reload({ waitUntil: "commit" });
          try {
            await page.waitForFunction(target => {
              const state = (window as any).__kupua_store__?.getState();
              return (window as any).__detailReload?.ready > 0 && state?.loading
                && !state.imagePositions.has(target)
                && document.querySelector(`[data-detail-image-id="${CSS.escape(target)}"]`);
            }, target);
            const restorationReads = await page.evaluate(() => ({
              lookups: (window as any).__detailReload.ready,
              targetLookups: (window as any).__detailReload.targetReads,
            }));
            expect(restorationReads.lookups).toBe(1);
            await kupua.assertDensity(view);
            expect(await page.evaluate(() => history.state._detailEntryImageId)).toBe(entry);
            if (settled) {
              await page.evaluate(() => (window as any).__detailReload.release());
              await page.waitForFunction(target => {
                const state = (window as any).__kupua_store__.getState();
                return !state.loading && state.imagePositions.has(target);
              }, target);
              await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
            }
            await page.getByRole("button", { name: /Back to search/ }).click();
            await expect(page.locator("[data-detail-image-id]")).toHaveCount(0);
            if (!settled) {
              expect(await page.evaluate(() => (window as any).__kupua_store__.getState().loading)).toBe(true);
              if (variant === "early-keyboard") {
                await page.waitForFunction(target => (window as any).__kupua_store__.getState().focusedImageId === target, target);
                await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
                await page.keyboard.press("ArrowDown");
                expect(await page.evaluate(() => (window as any).__kupua_store__.getState()._pendingFocusDelta))
                  .toMatchObject({ kind: "row", direction: 1 });
              }
              if (variant === "early-clear") {
                await page.waitForFunction(target => (window as any).__kupua_store__.getState().focusedImageId === target, target);
                await page.locator('[aria-label="Image results grid"]').click({ position: { x: 10, y: 10 } });
                expect(await kupua.getFocusedImageId()).toBeNull();
              }
              await page.evaluate(() => (window as any).__detailReload.release());
            }
            if (variant === "early-clear") {
              await page.waitForFunction(() => !(window as any).__kupua_store__.getState().loading);
              await page.evaluate(async () => {
                for (let frame = 0; frame < 12; frame++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
              });
              expect(await kupua.getFocusedImageId()).toBeNull();
              expect(await kupua.getScrollTop()).toBe(0);
              await expect(page.locator('[aria-label="Image results grid"] [data-image-id].ring-2')).toHaveCount(0);
              expect(await page.evaluate(() => (window as any).__detailReload.ready)).toBe(1);
              return;
            }
            if (variant === "early-keyboard") {
              await page.waitForFunction(target => {
                const state = (window as any).__kupua_store__.getState();
                return !state.loading && state._pendingFocusDelta === null
                  && state.focusedImageId && state.focusedImageId !== target;
              }, target);
              const focused = (await kupua.getFocusedImageId())!;
              const placement = await kupua.waitForUsableViewportPlacement(focused);
              expect(Math.abs(placement.signedCenterDistance)).toBeLessThan(1);
              const delta = await page.evaluate(async target => {
                const state = (window as any).__kupua_store__.getState();
                const path = "/src/lib/scroll-geometry-ref.ts";
                return { actual: state.imagePositions.get(state.focusedImageId) - state.imagePositions.get(target),
                  expected: (await import(path)).getScrollGeometry().columns };
              }, target);
              expect(delta.actual).toBe(delta.expected);
              expect(await page.evaluate(() => (window as any).__detailReload.ready)).toBe(2);
              await expect(page.locator(`[aria-label="Image results ${view}"] [data-image-id].${view === "table" ? "outline-2" : "ring-2"}`))
                .toHaveAttribute("data-image-id", focused);
              return;
            }
            await expect.poll(() => page.evaluate(target => {
              const state = (window as any).__kupua_store__.getState();
              return { loading: state.loading, targetResident: state.imagePositions.has(target),
                targetFocused: state.focusedImageId === target };
            }, target)).toEqual({ loading: false, targetResident: true, targetFocused: true });
            const placement = await kupua.waitForUsableViewportPlacement(target);
            if (original) expect(Math.abs(placement.signedCenterDistance - nativePlacement.signedCenterDistance)).toBeLessThan(1);
            else expect(Math.abs(placement.signedCenterDistance)).toBeLessThan(1);
            await kupua.assertDensity(view);
            expect(await page.evaluate(() => ({ lookups: (window as any).__detailReload.ready,
              targetLookups: (window as any).__detailReload.targetReads }))).toEqual(restorationReads);
            const rings = page.locator(`[aria-label="Image results ${view}"] [data-image-id].${view === "table" ? "outline-2" : "ring-2"}`);
            await expect(rings).toHaveCount(mode === "explicit" ? 1 : 0);
            if (mode === "explicit") await expect(rings).toHaveAttribute("data-image-id", target);
            await kupua.assertPositionsConsistent();
          } catch (error) {
            const diagnostic = await page.evaluate(() => {
              const probe = (window as any).__detailReload;
              const state = (window as any).__kupua_store__?.getState();
              return { released: probe?.released, ready: probe?.ready,
                pending: probe?.pending.map(({ operation, stage, signal }: any) => ({ operation, stage, aborted: signal?.aborted })),
                loading: state?.loading, results: state?.results.length,
                cursorRestore: state?._cursorRestore ? { aborted: state._cursorRestore.signal.aborted } : null,
                navigation: state?._browseNavigation?.phase, hasError: Boolean(state?.error) };
            }).catch(() => undefined);
            if (diagnostic) await test.info().attach("restoration-state", { body: JSON.stringify(diagnostic), contentType: "application/json" });
            throw error;
          } finally {
            if (!page.isClosed()) await page.evaluate(() => (window as any).__detailReload?.cleanup()).catch(error => { if (!page.isClosed()) throw error; });
          }
        });
      }
    }
  }
});

test.describe("Reloaded detail gesture return", () => {
  test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });

  for (const view of ["grid", "table"] as const) {
    for (const outcome of ["cancel", "complete", "backspace", "traversed"] as const) {
      test(`${view} ${outcome}: preparation and final return share original entry`, async ({ kupua, page }) => {
        await kupua.ensurePhantomMode();
        await kupua.startSearch("", view);
        await kupua.seekTo(0.5);
        const entry = await openVisibleDetail(kupua, "phantom");
        await kupua.detailNextAndWait();
        const traversed = (await kupua.getDetailImageId())!;
        await page.reload({ waitUntil: "domcontentloaded" });
        const detail = page.locator(`[data-detail-image-id="${traversed}"]`);
        await expect(detail).toBeVisible();
        if (outcome !== "traversed") {
          await expect(detail.locator(`[data-detail-page="previous"][data-detail-page-id="${entry}"]`)).toBeAttached();
          await kupua.detailPrevAndWait();
        }
        expect(await kupua.getDetailImageId()).toBe(outcome === "traversed" ? traversed : entry);
        const before = await kupua.getScrollTop();
        if (outcome === "backspace") await kupua.closeDetailViaBackspace();
        else {
          await page.evaluate(outcome => {
            const container = document.querySelector('[data-testid="detail-image-container"]');
            if (!container) throw new Error("Dismiss image surface absent");
            const dispatch = (type: string, vertical: number, timestamp: number) => {
              const event = new Event(type, { bubbles: true, cancelable: true });
              Object.defineProperties(event, { touches: { value: type === "touchend" ? [] : [{ clientX: 100, clientY: vertical }] },
                timeStamp: { value: timestamp } });
              container.dispatchEvent(event);
            };
            dispatch("touchstart", 100, 0);
            dispatch("touchmove", outcome === "cancel" ? 125 : 300, 500);
            dispatch("touchend", 125, 600);
          }, outcome);
          if (outcome === "cancel") {
            await expect.poll(() => page.locator("[data-detail-image-id]").evaluate(element => (element as HTMLElement).style.transform)).toBe("");
          } else await expect(page.locator("[data-detail-image-id]")).toHaveCount(0);
        }
        if (outcome === "traversed") {
          const placement = await kupua.waitForUsableViewportPlacement(traversed, undefined, 1);
          expect(Math.abs(placement.signedCenterDistance)).toBeLessThan(1);
        } else expect(await kupua.getScrollTop()).toBe(before);
        if (outcome !== "cancel") expect(await kupua.getFocusedImageId()).toBe(outcome === "traversed" ? traversed : entry);
        await expect(page.locator(`[aria-label="Image results ${view}"] [data-image-id].${view === "table" ? "outline-2" : "ring-2"}`)).toHaveCount(0);
        await kupua.assertDensity(view);
      });
    }
  }
});

test.describe("KUP-018 queued detail return", () => {
  for (const scenario of ["ordinary", "reopen", "query", "resize"] as const) {
    test(`${scenario}: queued return respects ownership and current geometry`, async ({ kupua, page }) => {
      await kupua.startSearch();
      await kupua.switchToTable();
      const alternateIds = await page.evaluate(() => (window as any).__kupua_store__.getState().results.slice(100, 200).map((image: { id: string }) => image.id));
      await kupua.openDetailForNthItem(5);
      for (let step = 0; step < 24; step++) await kupua.detailNextAndWait();
      const lastViewed = await kupua.getDetailImageId();
      expect(lastViewed).not.toBeNull();
      await page.evaluate(() => {
        const originalRequest = window.requestAnimationFrame;
        const originalCancel = window.cancelAnimationFrame;
        const pending = new Map<number, { callback: FrameRequestCallback; timestamp?: number }>();
        const cancelled = new Map<number, { callback: FrameRequestCallback; timestamp?: number }>();
        const gate = (window as any).__detailReturnGate = {
          pending, cancelled, originalRequest, originalCancel, captured: 0, executed: 0,
          container: document.querySelector('[aria-label="Image results table"]'),
          release(deliverCancelled = false) {
            for (const [handle, entry] of [...pending, ...(deliverCancelled ? cancelled : [])]) {
              if (entry.timestamp === undefined) continue;
              pending.delete(handle);
              cancelled.delete(handle);
              gate.executed += 1;
              entry.callback(entry.timestamp);
            }
          },
          cleanup() {
            for (const handle of pending.keys()) originalCancel.call(window, handle);
            pending.clear();
            cancelled.clear();
            window.requestAnimationFrame = originalRequest;
            window.cancelAnimationFrame = originalCancel;
          },
        };
        window.requestAnimationFrame = (callback) => {
          const body = String(callback);
          if (!body.includes("scrollRowToCenter(") || body.includes("requestAnimationFrame(")) return originalRequest.call(window, callback);
          gate.captured += 1;
          const handle = originalRequest.call(window, (timestamp) => {
            const entry = pending.get(handle);
            if (entry) entry.timestamp = timestamp;
          });
          pending.set(handle, { callback });
          return handle;
        };
        window.cancelAnimationFrame = (handle) => {
          const entry = pending.get(handle);
          if (entry) cancelled.set(handle, entry);
          pending.delete(handle);
          originalCancel.call(window, handle);
        };
      });
      try {
        await kupua.closeDetailViaBackspace();
        await page.waitForFunction(() => [...(window as any).__detailReturnGate.pending.values()].some((entry: any) => entry.timestamp !== undefined));
        let newEntry: string | null = null;
        if (scenario === "reopen") newEntry = await kupua.openDetailForNthItem(2);
        if (scenario === "resize") await page.setViewportSize({ width: 1000, height: 650 });
        if (scenario === "query") {
          expect(alternateIds).toHaveLength(100);
          await page.evaluate((ids) => (window as any).__kupua_router__.navigate({ to: "/search",
            search: (previous: Record<string, unknown>) => ({ ...previous, ids: ids.join(",") }) }), alternateIds);
          await page.waitForFunction(() => {
            const state = (window as any).__kupua_store__.getState();
            return !state.loading && state.total === 100 &&
              document.querySelector('[aria-label="Image results table"]')!.scrollTop === 0;
          });
          expect(await page.evaluate(() => {
            const gate = (window as any).__detailReturnGate;
            return { pending: gate.pending.size, cancelled: gate.cancelled.size, executed: gate.executed };
          })).toEqual({ pending: 0, cancelled: 1, executed: 0 });
        }
        const placement = await page.evaluate(async (deliverCancelled) => {
          const gate = (window as any).__detailReturnGate;
          const container = document.querySelector('[aria-label="Image results table"]')!;
          const before = container.scrollTop;
          gate.release(deliverCancelled);
          await new Promise<void>((resolve) => gate.originalRequest.call(window, () => gate.originalRequest.call(window, resolve)));
          return { before, after: container.scrollTop, captured: gate.captured, executed: gate.executed,
            sameContainer: container === gate.container };
        }, scenario === "query");
        expect(placement.captured).toBe(1);
        expect(placement.sameContainer).toBe(true);
        if (scenario === "reopen") {
          expect(await kupua.getDetailImageId()).toBe(newEntry);
          expect(placement.after).toBe(placement.before);
          await kupua.closeDetailViaBackspace();
          expect(await kupua.getScrollTop()).toBe(placement.before);
          expect(await kupua.getFocusedImageId()).toBe(newEntry);
          expect(await kupua.isFocusedCellVisible()).toBe(true);
        } else if (scenario === "query") {
          expect(placement.executed).toBe(1);
          expect(placement.before).toBe(0);
          expect(placement.after).toBe(0);
          expect((await kupua.getStoreState()).total).toBe(100);
        } else {
          expect(placement.executed).toBe(1);
          const target = await kupua.waitForUsableViewportPlacement(lastViewed!);
          expect(Math.abs(target.signedCenterDistance)).toBeLessThan(50);
        }
      } finally {
        await page.evaluate(() => { (window as any).__detailReturnGate?.cleanup(); delete (window as any).__detailReturnGate; });
      }
    });
  }
});

// ===========================================================================
// Image detail — traversal past buffer boundary
// ===========================================================================

test.describe("Image detail — buffer boundary traversal", () => {
  /**
   * Proves that arrow-key traversal in image detail works across buffer
   * boundaries — the bug that `hasNavigatedRef` was added to fix.
   *
   * Mechanism: after a seek, the buffer starts at a non-zero offset.
   * Navigating backward via ArrowLeft should trigger `extendBackward`
   * when we approach the buffer start, and pending navigation should
   * resolve when the extend completes.
   *
   * The forward direction uses the same code path (extendForward) and
   * is covered by 21 useImageTraversal unit tests. E2E only tests the
   * backward direction because it's easy to position near the backward
   * edge after a seek (seekTargetLocalIndex ≈ 100, so local index 5
   * is only 5 items from the backward edge). The forward edge is at
   * local index ~200 which requires 200 keyboard steps to reach — not
   * practical in an E2E test.
   */
  test("arrow-left past backward buffer edge triggers extend and continues navigation", async ({ kupua }) => {
    await kupua.startSearch();

    // Seek to ~50% so bufferOffset > 0
    await kupua.seekTo(0.5);

    const state0 = await kupua.getStoreState();
    expect(state0.bufferOffset).toBeGreaterThan(100);
    const startOffset = state0.bufferOffset;

    // Programmatically focus an image near the backward edge of the buffer
    // (local index ~5, i.e. 5 items from bufferOffset).
    const nearBackEdge = await kupua.page.evaluate(() => {
      const store = (window as any).__kupua_store__;
      const s = store.getState();
      const localIdx = 5;
      const img = s.results[localIdx];
      if (!img) return null;
      store.getState().setFocusedImageId(img.id);
      return {
        id: img.id,
        globalPos: s.imagePositions.get(img.id) ?? -1,
      };
    });
    expect(nearBackEdge).not.toBeNull();

    // Open image detail via URL navigation
    await kupua.page.goto(
      `/search?nonFree=true&image=${nearBackEdge!.id}`,
    );
    await kupua.page.waitForFunction(
      () => new URL(window.location.href).searchParams.has("image"),
      { timeout: 5000 },
    );
    await kupua.page.waitForFunction(
      () => {
        const store = (window as any).__kupua_store__;
        return store && store.getState().results.length > 0;
      },
      { timeout: 10_000 },
    );
    await kupua.page.waitForTimeout(500);

    // Navigate backward with waited steps to cross bufferOffset
    for (let i = 0; i < 15; i++) {
      try {
        await kupua.detailPrevAndWait(5000);
      } catch {
        break; // Hit dataset start or navigation stalled
      }
    }

    await kupua.page.waitForTimeout(1000);

    // Read final state
    const state1 = await kupua.page.evaluate(() => {
      const store = (window as any).__kupua_store__;
      const s = store.getState();
      return {
        bufferOffset: s.bufferOffset,
        resultsLength: s.results.length,
        focusedGlobalPos: s.focusedImageId
          ? s.imagePositions.get(s.focusedImageId) ?? -1
          : -1,
        error: s.error,
      };
    });

    // The focused image should have moved backward past the original offset
    expect(state1.focusedGlobalPos).toBeLessThan(startOffset);
    // The buffer should have extended backward
    expect(state1.bufferOffset).toBeLessThan(startOffset);
    expect(state1.error).toBeNull();
    await kupua.assertPositionsConsistent();
  });
});

// ===========================================================================
// Stability — no infinite restoreAroundCursor loop on reload
// ===========================================================================

test.describe("Stability — image detail reload", () => {
  test("restores distinct cached detail images without repeating a handled image", async ({ kupua }) => {
    await kupua.startSearch();
    await kupua.page.waitForFunction(() => (window as any).__kupua_store__.getState().positionMap !== null);
    await kupua.page.evaluate(async () => {
      const mockPath = "/src/dal/mock-data-source.ts";
      const cachePath = "/src/lib/image-offset-cache.ts";
      const [{ MockDataSource }, { buildSearchKey, storeImageOffset }] = await Promise.all([
        import(mockPath), import(cachePath),
      ]);
      const source = new MockDataSource(3);
      const images = await source.getByIds(["img-0", "img-1", "img-2"]);
      const searchKey = buildSearchKey(Object.fromEntries(new URL(location.href).searchParams));
      storeImageOffset("img-1", 1_001, searchKey, [123, "img-1"]);
      storeImageOffset("img-2", 2_002, searchKey, [456, "img-2"]);
      const restores: unknown[] = [];
      (window as any).__f4_restores__ = restores;
      (window as any).__f4_images__ = images;
      const store = (window as any).__kupua_store__;
      store.getState().abortExtends();
      store.setState({
        dataSource: source,
        results: [images[0]],
        bufferOffset: 0,
        total: 100_000,
        positionMap: null,
        imagePositions: new Map([["img-0", 0]]),
        focusedImageId: null,
        loading: false,
        extendForward: async () => {},
        extendBackward: async () => {},
        seek: async () => {},
        restoreAroundCursor: async (...args: unknown[]) => { restores.push(args); },
      });
    });
    await expect(kupua.page.locator('[data-image-id="img-0"]').first()).toBeVisible();
    await kupua.openDetailForNthItem(0);
    expect(await kupua.getRenderedDetailImageId()).toBe("img-0");

    const navigateDetail = (image: string) => kupua.page.evaluate((image) => {
      const router = (window as any).__kupua_router__;
      return router.navigate({
        to: "/search",
        search: { ...router.state.location.search, image },
        replace: true,
        state: { ...history.state },
      });
    }, image);
    const readRestores = () => kupua.page.evaluate(() => (window as any).__f4_restores__);

    await navigateDetail("img-1");
    await expect.poll(readRestores).toEqual([["img-1", [123, "img-1"], 1_001, true]]);
    await expect.poll(() => kupua.getRenderedDetailImageId()).toBe("img-1");

    for (const imageIndex of [1, 0]) {
      await kupua.page.evaluate((imageIndex) => {
        const image = (window as any).__f4_images__[imageIndex];
        const offset = imageIndex === 1 ? 1_001 : 0;
        (window as any).__kupua_store__.setState({
          results: [image],
          bufferOffset: offset,
          imagePositions: new Map([[image.id, offset]]),
        });
      }, imageIndex);
      await expect(kupua.page.locator(`[data-image-id="img-${imageIndex}"]`).first()).toBeAttached();
    }

    await navigateDetail("img-2");
    await expect.poll(readRestores).toEqual([
      ["img-1", [123, "img-1"], 1_001, true],
      ["img-2", [456, "img-2"], 2_002, true],
    ]);
    await expect.poll(() => kupua.getRenderedDetailImageId()).toBe("img-2");
  });

  test("reload in image detail does not cause restoreAroundCursor flood", async ({ kupua }) => {
    await kupua.startSearch();

    // Seek to ~50% to get a deep bufferOffset
    await kupua.seekTo(0.5);
    const preSeek = await kupua.getStoreState();
    expect(preSeek.bufferOffset).toBeGreaterThan(100);

    // Open image detail for an item at this deep position
    await kupua.openDetailForNthItem(3);
    const detailImageId = await kupua.getDetailImageId();
    expect(detailImageId).toBeTruthy();

    await expect(kupua.page.locator(`[data-detail-image-id="${detailImageId}"]`)).toBeVisible();

    // Start console capture BEFORE reload so we catch all post-reload logs
    kupua.startConsoleCapture();

    // Reload the page — this is the scenario that triggered the infinite loop
    await kupua.page.reload({ waitUntil: "commit" });
    await expect(kupua.page.locator(`[data-detail-image-id="${detailImageId}"]`)).toBeVisible();

    // Wait for data to load and stabilise
    await kupua.page.waitForFunction(
      () => {
        const store = (window as any).__kupua_store__;
        if (!store) return false;
        const s = store.getState();
        return s.results.length > 0 && !s.loading && !s.positionMapLoading;
      },
      undefined, { timeout: 15_000 },
    );

    // Give the system time to either stabilise or start looping
    await kupua.page.waitForTimeout(3000);

    // Count restoreAroundCursor log entries — should be small, not flooding.
    // A healthy reload has 1-3 restoreAroundCursor calls (initial restore +
    // possible position map reload). The infinite loop bug produced 50+ in 3s.
    const restoreLogs = kupua.getConsoleLogs(/\[restoreAroundCursor]/);
    const seekAdjustLogs = kupua.getConsoleLogs(/\[effect6-seek] ADJUSTING/);

    // Threshold: ≤10 is healthy. >15 indicates a loop.
    expect(restoreLogs.length).toBeLessThanOrEqual(10);
    expect(seekAdjustLogs.length).toBeLessThanOrEqual(10);

    // The page should still be functional — image detail should show the image
    const postReloadImageId = await kupua.getDetailImageId();
    expect(postReloadImageId).toBe(detailImageId);
    expect(await kupua.getRenderedDetailImageId()).toBe(detailImageId);

    // Verify no error in the store
    const finalState = await kupua.getStoreState();
    expect(finalState.error).toBeNull();
    expect(finalState.resultsLength).toBeGreaterThan(0);
  });
});

// ===========================================================================
// Click-to-search — metadata values and subsequent CQL input editing
// ===========================================================================

test.describe("Click-to-search", () => {
  test("metadata and table click-to-search leave the CQL input editable", async ({ kupua }) => {
    // This tests for a bug where cancelSearchDebounce() set _externalQuery
    // which was never cleared, permanently blocking debounced CQL input
    // updates. Affected: metadata clicks, table cell clicks (plain, Shift, Alt).
    await kupua.startSearch();

    // Open image detail to see metadata
    await kupua.openDetailForNthItem(0);

    // Find the first clickable metadata value (ValueLink or SearchPill).
    // Both have title containing "Shift+click to add".
    const metadataButton = kupua.page
      .locator('button[title*="Shift+click to add"]')
      .first();
    await expect(metadataButton).toBeVisible({ timeout: 5000 });

    // Read the button's text — this becomes part of the search query
    const clickedValue = (await metadataButton.textContent())!.trim();
    expect(clickedValue.length).toBeGreaterThan(0);

    // Click the metadata value — this triggers cancelSearchDebounce + updateSearch
    await metadataButton.click();

    // Should navigate back to search results (image param stripped)
    await kupua.waitForDetailClosed();
    await kupua.waitForResults();

    // Verify the URL now has a query from the metadata click
    const queryAfterClick = await kupua.page.evaluate(
      () => new URL(window.location.href).searchParams.get("query"),
    );
    expect(queryAfterClick).toBeTruthy();
    expect(queryAfterClick).toContain(clickedValue.split(" ")[0]);

    await kupua.switchToTable();

    // Shift+click a "By" (byline) cell to append by:value to the query.
    // The "By" column cells have style containing --col-metadata_byline.
    // Find the first row's byline cell that has a non-empty title (= has data).
    const bylineCells = kupua.page.locator(
      '[aria-label="Image results table"] [role="gridcell"][style*="--col-metadata_byline"]',
    );
    let targetCell: ReturnType<typeof bylineCells.nth> | null = null;
    const count = await bylineCells.count();
    for (let i = 0; i < Math.min(count, 20); i++) {
      const title = await bylineCells.nth(i).getAttribute("title");
      if (title && title !== "—" && title.trim().length > 0) {
        targetCell = bylineCells.nth(i);
        break;
      }
    }
    expect(targetCell, "Need at least one image with a byline in local data").not.toBeNull();

    // Shift+click triggers handleCellClick → cancelSearchDebounce → updateSearch
    await targetCell!.click({ modifiers: ["Shift"] });
    await kupua.waitForResults();

    const queryAfterTableClick = await kupua.page.evaluate(
      () => new URL(window.location.href).searchParams.get("query"),
    );
    expect(queryAfterTableClick).toContain(queryAfterClick);
    expect(queryAfterTableClick).toContain("by:");

    // Both click paths share the external-query latch. One real edit after
    // both interactions proves the latch was cleared for subsequent typing.
    const searchArea = kupua.page.locator('[role="search"]');
    await searchArea.click();
    await expect.poll(() => searchArea.evaluate(
      (element) => element.contains(document.activeElement),
    )).toBe(true);
    await kupua.page.keyboard.press("Meta+a");
    await kupua.page.keyboard.type("nonFree:true", { delay: 30 });

    // Wait for the 300ms debounce + buffer for URL to update
    await kupua.page.waitForFunction(
      (prevQuery) => {
        const q = new URL(window.location.href).searchParams.get("query");
        return q !== prevQuery && q !== null;
      },
      queryAfterTableClick,
      { timeout: 3000 },
    );

    const queryAfterEdit = await kupua.page.evaluate(
      () => new URL(window.location.href).searchParams.get("query"),
    );
    expect(queryAfterEdit).toContain("nonFree");
  });
});

