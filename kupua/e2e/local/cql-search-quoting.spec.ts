/**
 * CQL quoting round-trip: a query pasted directly into the URL (not typed)
 * must survive the CQL editor's initial parse -> re-serialize -> onChange
 * cycle unchanged, including across a reload.
 *
 * Covers plain phrases containing reserved characters and the earlier bug
 * where a field KEY containing a reserved char
 * (e.g. `fileMetadata.xmp.dc:creator`, quoted by @guardian/cql because of
 * the colon) had its quotes incorrectly stripped by CqlSearchInput's
 * "effective query" derivation, corrupting the chip and the URL.
 *
 * Run:
 *   npm --prefix kupua run test:e2e -- --project=chromium cql-search-quoting.spec.ts --retries=0
 */

import { test, expect } from "../shared/helpers";
import type { Page } from "@playwright/test";
import { startGridUploadFixture } from "../shared/grid-mutation-plugin";

test("identifier table links search by Picdar and open referenced images", async ({ page, kupua }, testInfo) => {
  const fixture = await startGridUploadFixture(testInfo.outputPath("vite-cache"));
  const query = "identifiers.picdarurn:GD*123^45";
  const identifiers = { picdarurn: "GD*123^45", "replaces-media-id": "local-1", "derivative-of-media-ids": "local-2, local-3" };
  try {
    await page.route("**/api/images/local-0", async route => {
      const response = await route.fetch();
      const image = await response.json();
      image.data.identifiers = identifiers;
      await route.fulfill({ response, json: image });
    });
    await page.route("**/api/images/search-after", async route => {
      const response = await route.fetch();
      const payload = await response.json();
      const source = payload.data.find((hit: { data: { id: string } }) => hit.data.id === "local-0");
      if (source) source.data.identifiers = identifiers;
      await route.fulfill({ response, json: payload });
    });
    await kupua.ensureExplicitMode();
    await page.goto(`${fixture.origin}/search`);
    await kupua.switchToTable();
    const table = page.getByRole("region", { name: "Image results table" });
    const picdar = table.getByRole("columnheader", { name: "Picdar URN" });
    await expect(picdar).toHaveCount(0);
    await table.getByRole("columnheader", { name: "Selection" }).click({ button: "right" });
    for (const name of ["Picdar URN", "Replaces", "Derivative of"]) {
      const option = page.getByRole("menuitemcheckbox", { name });
      await expect(option).toHaveAttribute("aria-checked", "false");
      await option.click();
    }
    await page.keyboard.press("Escape");
    await expect(picdar).toBeVisible();
    const row = table.locator('[data-image-id="local-0"]');
    const request = page.waitForRequest(outgoing => outgoing.url().endsWith("/api/images/search-after")
      && outgoing.method() === "POST" && outgoing.postDataJSON()?.q === query);
    await row.getByRole("button", { name: "GD*123^45" }).click();
    await request;
    await expect.poll(() => new URL(page.url()).searchParams.get("query")).toBe(query);
    await expect(row.getByRole("link", { name: "local-3" })).toHaveAttribute("href", /[?&]image=local-3(?:&|$)/);
    const sourceUrl = page.url();
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);
    expect(await kupua.getFocusedImageId()).toBeNull();
    await row.getByRole("link", { name: "local-1" }).click();
    await expect(page).toHaveURL(/[?&]image=local-1(?:&|$)/);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
    await page.goBack();
    await expect(page).toHaveURL(sourceUrl);
    await expect(row.getByRole("link", { name: "local-1" })).toBeVisible();
    await expect.poll(() => kupua.getFocusedImageId()).toBeNull();

    await row.getByRole("gridcell", { name: "Original local-0" }).click();
    await expect.poll(() => kupua.getFocusedImageId()).toBe("local-0");
    await page.getByRole("button", { name: /Details panel/ }).click();
    const additional = page.getByRole("region", { name: "Additional metadata" });
    await additional.getByRole("button", { name: "Show additional metadata" }).click();
    for (const relatedId of ["local-2", "local-1"]) {
      await additional.getByRole("link", { name: relatedId }).click();
      await expect.poll(() => new URL(page.url()).searchParams.get("image")).toBe(relatedId);
      await page.goBack();
      await expect(page).toHaveURL(sourceUrl);
      await expect.poll(() => kupua.getFocusedImageId()).toBe("local-0");
    }
  } finally {
    await fixture.close();
  }
});

test("Reaper configuration gates persisted suggestions in search and Refine", async ({ page }, testInfo) => {
  const fixture = await startGridUploadFixture(testInfo.outputPath("vite-cache"));
  let useReaper = true;
  try {
    await page.route(`${fixture.origin}/search**`, async route => {
      const response = await route.fetch();
      const html = await response.text();
      const marker = '"gridConfig":{"upload":';
      expect(html).toContain(marker);
      await route.fulfill({ response, body: html.replace(marker, `"gridConfig":{"useReaper":${useReaper},"upload":`) });
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${fixture.origin}/search`);
    const editor = page.locator("cql-input .ProseMirror");
    const popup = page.getByTestId("cql-input-typeahead");
    await editor.pressSequentially("+per");
    await popup.getByText("persisted", { exact: true }).click();
    await expect(popup.getByText("persistence-identifier", { exact: true })).toBeVisible();
    await expect(popup.getByText("edited", { exact: true })).toBeVisible();
    const search = page.waitForRequest(request => request.method() === "POST"
      && request.url().endsWith("/api/images/search-after") && request.postDataJSON()?.q === "persisted:usages");
    await popup.getByText("usages", { exact: true }).click();
    await search;
    await expect.poll(() => new URL(page.url()).searchParams.get("query")).toBe("persisted:usages");

    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await page.setViewportSize({ width: 852, height: 393 });
    await page.goto(`${fixture.origin}/search`);
    await expect(page.locator("html")).toHaveAttribute("data-shell", "compact");
    await page.getByRole("toolbar", { name: "Search and filter controls" }).getByRole("button", { name: "Filters and sort" }).click();
    const refine = page.getByRole("dialog", { name: "Refine search" });
    await refine.getByRole("button", { name: "Add filter", exact: true }).click();
    await refine.getByRole("button", { name: "persisted", exact: true }).click();
    await refine.getByRole("combobox", { name: "Filter value" }).fill("arc");
    const suggestions = refine.getByRole("listbox", { name: "Suggestions for persisted" });
    await expect(suggestions.getByRole("option")).toHaveCount(1);
    await suggestions.getByRole("option", { name: "archived", exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("query")).toBe("persisted:archived");

    useReaper = false;
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${fixture.origin}/search`);
    await editor.pressSequentially("+per");
    await expect(popup.getByText("person", { exact: true })).toBeVisible();
    await expect(popup.getByText("persisted", { exact: true })).toHaveCount(0);
    await editor.fill("");
    await editor.pressSequentially("+is:");
    await expect(popup.getByText("deleted", { exact: true })).toBeVisible();
    await expect(popup.getByText("reapable", { exact: true })).toHaveCount(0);
  } finally {
    await fixture.close();
  }
});

test("personal search shows me without changing the shared email filter", async ({ page }, testInfo) => {
  const fixture = await startGridUploadFixture(testInfo.outputPath("vite-cache"));
  try {
    const uploader = "uploader@example.invalid";
    const query = () => new URL(page.url()).searchParams.get("query");
    let releaseSession = () => {};
    const holdSession = () => new Promise<void>(resolveSession => { releaseSession = resolveSession; });
    let sessionGate = holdSession();
    await page.addInitScript(() => localStorage.setItem("kupua-allow-uploads", "true"));
    await page.route("**/grid-auth/session", async route => {
      await sessionGate;
      await route.continue();
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    const personal = page.locator(".results-toolbar .results-personal");
    const expectPersonalPending = async () => {
      await expect(personal.getByText("My uploads", { exact: true })).toBeVisible();
      await expect(personal.getByRole("checkbox", { name: "My uploads" })).toBeDisabled();
      await expect(personal.getByRole("button", { name: "More personal filters" })).toBeDisabled();
    };
    const toolbarGeometry = () => page.locator(".results-toolbar").evaluate(toolbar => {
      const bounds = (selector: string) => {
        const { x, width } = toolbar.querySelector(selector)!.getBoundingClientRect();
        return [Math.round(x), Math.round(width)];
      };
      return {
        search: bounds(".results-query"),
        personal: bounds(".results-personal"),
        date: bounds('button[aria-label="Show date range filter"]'),
        recent: bounds(".results-recent-uploads"),
        upload: bounds(".results-upload button"),
        fit: toolbar.getAttribute("data-upload-fit"),
      };
    });
    let pendingGeometry: Awaited<ReturnType<typeof toolbarGeometry>>;
    try {
      await page.goto(`${fixture.origin}/search`);
      await expectPersonalPending();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.clock.install();
      await page.locator("cql-input .ProseMirror").fill("portrait uploader:me");
      await page.clock.runFor(350);
      expect(query()).toBeNull();
      pendingGeometry = await toolbarGeometry();
    } finally {
      releaseSession();
    }
    const uploads = page.getByRole("checkbox", { name: "My uploads", exact: true });
    await expect(uploads).toBeVisible();
    await expect(page.getByRole("button", { name: "My recent uploads", exact: true })).toBeVisible();
    await expect.poll(toolbarGeometry).toEqual(pendingGeometry);
    await expect.poll(query).toBe(`portrait uploader:${uploader}`);
    await uploads.uncheck();
    await expect.poll(query).toBe("portrait");
    await uploads.check();
    await expect.poll(query).toBe(`uploader:${uploader} portrait`);
    expect(new URL(page.url()).searchParams.get("uploadedBy")).toBeNull();
    const ownChip = page.locator("cql-input chip-value").filter({ hasText: uploader });
    await expect(ownChip).toHaveText(uploader);
    await expect.poll(() => ownChip.evaluate(chip => getComputedStyle(chip, "::before").content)).toBe('"me"');
    await expect.poll(() => ownChip.evaluate(chip => getComputedStyle(chip, "::before").fontWeight)).toBe("600");

    const more = page.getByRole("button", { name: "More personal filters", exact: true });
    await expect(more).toHaveCSS("cursor", "pointer");
    await expect(page.getByRole("button", { name: "Settings", exact: true })).toHaveCSS("cursor", "pointer");
    await more.click();
    const cropRow = page.locator("label").filter({ hasText: "Cropped by me" });
    const restingColor = await cropRow.evaluate(row => getComputedStyle(row).backgroundColor);
    await cropRow.hover();
    const hoverColor = await cropRow.evaluate(row => getComputedStyle(row).backgroundColor);
    expect(hoverColor).not.toBe(restingColor);
    await page.getByRole("checkbox", { name: "Cropped by me", exact: true }).check();
    await expect.poll(query).toBe(`uploader:${uploader} croppedBy:${uploader} portrait`);
    await uploads.uncheck();
    await expect.poll(query).toBe(`croppedBy:${uploader} portrait`);
    await expect(more).toHaveAttribute("title", "More personal filters (active)");
    await page.goBack();
    await expect(uploads).toBeChecked();

    const uploaderChip = ownChip.first();
    const cropChip = ownChip.last();
    const alias = (chip: typeof ownChip) => chip.evaluate(value => getComputedStyle(value, "::before").content);
    await page.locator("cql-input query-str").filter({ hasText: "portrait" }).click();
    await expect.poll(() => alias(uploaderChip)).toBe('"me"');
    await uploaderChip.click();
    await expect.poll(() => alias(uploaderChip)).toBe("none");
    await expect.poll(() => alias(cropChip)).toBe('"me"');
    const selection = () => page.locator("cql-input").evaluate(input => {
      const { editorView } = input as HTMLElement & { editorView: {
        state: { selection: { anchor: number; head: number } };
        domAtPos(position: number): { node: Node };
      } };
      const { anchor, head } = editorView.state.selection;
      const field = (position: number) => {
        const { node } = editorView.domAtPos(position);
        return (node instanceof Element ? node : node.parentElement)?.closest("chip-value")
          ?.parentElement?.querySelector("chip-key > span")?.textContent ?? null;
      };
      return { anchor, head, anchorField: field(anchor), headField: field(head) };
    });
    const moveUntil = async (key: string, field: string | null) => {
      await expect.poll(async () => {
        await page.keyboard.press(key);
        return (await selection()).headField;
      }, { intervals: [0] }).toBe(field);
    };
    await moveUntil("ArrowRight", null);
    await expect.poll(() => alias(uploaderChip)).toBe('"me"');
    await moveUntil("Shift+ArrowLeft", "uploader");
    expect((await selection()).anchorField).toBeNull();
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    expect(await alias(uploaderChip)).toBe('"me"');
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => selection().then(value => value.headField)).toBe("uploader");
    await expect.poll(() => alias(uploaderChip)).toBe("none");

    const closeCrop = page.locator("cql-input chip-wrapper").filter({ hasText: "croppedBy" }).locator(".Cql__ChipWrapperDeleteHandle");
    const closeBox = (await closeCrop.boundingBox())!;
    const beforePress = await selection();
    await page.mouse.move(closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2);
    await page.mouse.down();
    try {
      expect(await selection()).toEqual(beforePress);
      expect(await closeCrop.boundingBox()).toEqual(closeBox);
    } finally {
      await page.mouse.up();
    }
    await expect.poll(query).toBe(`uploader:${uploader} portrait`);
    await more.focus();
    await expect.poll(() => alias(uploaderChip)).toBe('"me"');

    const toolbar = page.getByRole("toolbar", { name: "Search and filter controls" });
    const fit = () => toolbar.getAttribute("data-upload-fit");
    const searchWidth = () => page.locator(".results-query").evaluate(element => element.getBoundingClientRect().width);
    const stages = new Map<string, number>();
    for (let width = 1600; width >= 1024; width -= 16) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const stage = (await fit())!;
      if (!stages.has(stage)) {
        stages.set(stage, width);
        const rightsLabel = stage === "full" || stage === "my" ? "Free to use only" : "Free only";
        await expect(toolbar.getByText(rightsLabel, { exact: true })).toBeVisible();
      }
      expect(stage).toBe([...stages.keys()].at(-1));
      if (stage === "recent-icon") {
        await expect(toolbar.locator('.results-upload [data-toolbar-label="upload"]')).toBeVisible();
      }
    }
    expect([...stages.keys()]).toEqual(["full", "my", "short", "recent-icon", "icons"]);
    expect(stages.get("my")! - stages.get("recent-icon")!).toBeGreaterThan(80);
    await page.setViewportSize({ width: 1200, height: 900 });
    await expect.poll(fit).not.toBe("full");
    await expect.poll(searchWidth).toBeGreaterThanOrEqual(320);

    await page.setViewportSize({ width: 1120, height: 900 });
    await page.getByRole("button", { name: "Show date range filter", exact: true }).click();
    await page.locator('input[type="date"]').first().fill("2026-12-13");
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page.getByRole("button", { name: /^Sort by:/ }).click();
    const modified = page.getByRole("option", { name: "Modified", exact: true });
    await modified.hover();
    await expect.poll(() => modified.evaluate(row => getComputedStyle(row).backgroundColor)).toBe(hoverColor);
    await modified.click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const blurRow = page.getByRole("menuitemcheckbox", { name: /Blur potentially graphic/ });
    await blurRow.hover();
    await expect.poll(() => blurRow.evaluate(row => getComputedStyle(row).backgroundColor)).toBe(hoverColor);
    await page.keyboard.press("Escape");
    await expect.poll(searchWidth).toBeGreaterThanOrEqual(230);

    await page.setViewportSize({ width: 1024, height: 900 });
    await expect.poll(fit).toBe("icons");
    await expect(personal.getByText("My uploads", { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 1023, height: 900 });
    await expect.poll(fit).toBe("icons");
    await expect(personal.getByText("My", { exact: true })).toBeVisible();
    await expect(toolbar.getByText("Free", { exact: true })).toBeVisible();
    await expect(uploads).toBeVisible();

    await page.setViewportSize({ width: 750, height: 900 });
    const filters = page.getByRole("button", { name: "Filters and sort", exact: true });
    await expect(filters).toBeVisible();
    const closedX = (await filters.boundingBox())!.x;
    await filters.click();
    await expect(page.getByRole("dialog", { name: "Filters and sort" })).toBeVisible();
    await expect.poll(async () => (await filters.boundingBox())!.x).toBeCloseTo(closedX, 0);
    await expect.poll(fit).toBe("icons");
    const drawer = page.getByRole("dialog", { name: "Filters and sort" });
    await drawer.getByRole("button", { name: "Reset", exact: true }).click();
    await expect.poll(query).toBe("portrait");
    await drawer.getByRole("checkbox", { name: "My uploads", exact: true }).check();
    await drawer.getByRole("button", { name: "More personal filters", exact: true }).click();
    await drawer.getByRole("checkbox", { name: "Cropped by me", exact: true }).check();
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(filters).toBeHidden();
    await expect(page.getByRole("dialog", { name: "Filters and sort" })).toBeHidden();
    await page.setViewportSize({ width: 750, height: 900 });
    await expect(filters).toHaveAttribute("aria-expanded", "false");

    const touch = await page.context().newCDPSession(page);
    try {
      await page.setViewportSize({ width: 412, height: 850 });
      await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
      await expect(page.locator("html")).toHaveAttribute("data-shell", "compact");
      await page.getByRole("button", { name: "Filters and sort", exact: true }).click();
      const refine = page.getByRole("dialog", { name: "Refine search" });
      await expect(refine.getByRole("button", { name: "me", exact: true })).toHaveCount(2);
      const deleted = refine.getByRole("checkbox", { name: "Deleted by me", exact: true });
      await expect(deleted).toBeHidden();
      await refine.getByRole("button", { name: "More personal filters", exact: true }).click();
      await deleted.check();
      await expect.poll(query).toContain(`is:deleted softDeletedMetadata.deletedBy:${uploader}`);
      await deleted.uncheck();
      await expect.poll(query).toBe(`uploader:${uploader} croppedBy:${uploader} portrait`);
    } finally {
      await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
      await touch.detach();
    }

    await page.setViewportSize({ width: 1200, height: 900 });
    sessionGate = holdSession();
    try {
      await page.reload();
      await expect(toolbar.locator(".results-upload button")).toBeAttached();
      await expectPersonalPending();
      await expect(toolbar.getByRole("button", { name: "Upload files" })).toHaveCount(0);
      await expect(toolbar.getByRole("button", { name: "My recent uploads" })).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expect.poll(fit).not.toBe("full");
      pendingGeometry = await toolbarGeometry();
    } finally {
      releaseSession();
    }
    await expect(toolbar.getByRole("button", { name: "Upload files" })).toBeVisible();
    await expect.poll(toolbarGeometry).toEqual(pendingGeometry);
  } finally {
    await fixture.close();
  }
});

const quotedPhrase = '"hello:world"';
const rawQuery = `${quotedPhrase} "fileMetadata.xmp.dc:creator":"Alicia Canter"`;

test("preserves a quoted plain phrase and a quoted chip across load and reload", async ({ kupua }) => {
  await kupua.page.goto(`/search?nonFree=true&query=${encodeURIComponent(rawQuery)}`);
  await kupua.page.waitForFunction(() => {
    const store = (window as any).__kupua_store__;
    return !!store && !store.getState().loading;
  });

  const assertCorrect = async () => {
    const urlQuery = await kupua.page.evaluate(
      () => new URL(window.location.href).searchParams.get("query")
    );
    expect(urlQuery).toBe(rawQuery);

    const storeQuery = await kupua.page.evaluate(
      () => (window as any).__kupua_store__.getState().params.query
    );
    expect(storeQuery).toBe(rawQuery);

    const cqlInput = kupua.page.locator("cql-input");
    await expect(cqlInput).toBeVisible();
    await expect(cqlInput.locator(".ProseMirror.Cql__ContentEditable")).toContainText(quotedPhrase);
    const chip = cqlInput.locator(".Cql__ChipWrapperContent");
    await expect(chip).toHaveCount(1);
    await expect(chip).toHaveCSS("padding-top", "2px");
    await expect(cqlInput.locator("chip-wrapper")).toHaveCSS("background-color", "rgb(42, 42, 42)");
    const chipText = await cqlInput.evaluate(
      (el) => el.shadowRoot?.querySelector(".Cql__ChipWrapperContent")?.textContent ?? ""
    );
    expect(chipText.replace(/\s+/g, "")).toContain("fileMetadata.xmp.dc:creator");
    expect(chipText).toContain("Alicia Canter");
  };

  await assertCorrect();

  await kupua.page.reload();
  await kupua.page.waitForFunction(() => {
    const store = (window as any).__kupua_store__;
    return !!store && !store.getState().loading;
  });
  await assertCorrect();
});

test.describe("CQL focus ownership", () => {
  for (const selection of ["caret", "range"] as const) {
    test(`preserves the ${selection} across editor blur and refocus`, async ({ kupua, page }) => {
      await kupua.startSearch();
      const editor = page.locator(".ProseMirror.Cql__ContentEditable");
      await editor.fill("alpha omega");
      await expect(page).toHaveURL(/query=alpha(?:\+|%20)omega/);
      for (let index = 0; index < 5; index++) {
        await editor.press(selection === "range" ? "Shift+ArrowLeft" : "ArrowLeft");
      }

      await expect.poll(() => page.locator("cql-input").evaluate((el: any) => {
        const { doc, selection: range } = el.editorView.state;
        return {
          before: doc.textBetween(0, range.from),
          selected: doc.textBetween(range.from, range.to),
        };
      })).toEqual({ before: "alpha ", selected: selection === "range" ? "omega" : "" });
      await page.getByRole("toolbar", { name: "Search and filter controls" }).getByRole("link").focus();
      // Hidden tabs can lose DOM selection; the editor must retain its own selection.
      await page.evaluate(() => window.getSelection()?.removeAllRanges());
      await editor.focus();
      await page.keyboard.type("X");

      const expected = selection === "range" ? "alpha X" : "alpha Xomega";
      await expect(editor).toHaveText(expected);
      await expect.poll(() => page.evaluate(() => new URL(location.href).searchParams.get("query"))).toBe(expected);
    });
  }

  test("window focus does not reclaim focus after the user leaves the editor", async ({ kupua, page }) => {
    await kupua.startSearch();
    await page.locator(".ProseMirror.Cql__ContentEditable").fill("alpha omega");
    await expect(page).toHaveURL(/query=alpha(?:\+|%20)omega/);
    const logo = page.getByRole("toolbar", { name: "Search and filter controls" }).getByRole("link");
    await logo.focus();
    await page.evaluate(async () => {
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    await expect(logo).toBeFocused();
  });
});

test.describe("CQL resolver ownership", () => {
  test.beforeEach(async ({ kupua, page }) => {
    await kupua.startSearch();
    await page.waitForFunction(() => !(window as any).__kupua_store__.getState().loading);
    await page.evaluate(async () => {
      const { LazyTypeahead } = await import("/src/lib/lazy-typeahead.ts");
      const { queryStrFromAst } = await import("/src/lib/cql-ast-serialize.ts");
      const source = (window as any).__kupua_store__.getState().dataSource;
      const originalAggregation = source.getAggregations;
      const ownedAggregation = Object.hasOwn(source, "getAggregations");
      const originalSuggestions = LazyTypeahead.prototype.getSuggestions;
      const probe = {
        registered: customElements.get("cql-input"), element: document.querySelector("cql-input"),
        suggestions: [] as any[], requests: [] as any[], pending: [] as any[], owners: [] as any[], hold: false,
        lastProgram: null as any, retiredProgram: null as any,
        restore: () => {
          LazyTypeahead.prototype.getSuggestions = originalSuggestions;
          if (ownedAggregation) source.getAggregations = originalAggregation;
          else delete source.getAggregations;
        },
      };
      source.getAggregations = async (params: any, fields: any[], signal: AbortSignal) => {
        probe.requests.push({ query: params.query, fields, signal });
        if (probe.hold) return new Promise((resolve) => probe.pending.push({ signal, resolve }));
        return {
          fields: Object.fromEntries(fields.map(({ field }: any) => [field, { buckets: [{ key: "Fresh synthetic", count: 8 }], total: 8 }])),
          filters: { deleted: 1, "under-quota": 2 },
        };
      };
      LazyTypeahead.prototype.getSuggestions = function (program: any, signal?: AbortSignal) {
        if (!probe.owners.includes(this)) probe.owners.push(this);
        probe.lastProgram = program;
        const query = queryStrFromAst(program);
        return originalSuggestions.call(this, program, signal).then((result: any[]) => {
          probe.suggestions.push({ query, values: result.filter(entry => entry.position === "chipValue").flatMap(entry => entry.suggestions) });
          return result;
        });
      };
      (window as any).__cqlLifetimeProbe = probe;
    });
  });

  test.afterEach(async ({ page }) => {
    await page.evaluate(() => {
      const probe = (window as any).__cqlLifetimeProbe;
      probe?.restore();
      for (const pending of probe?.pending ?? []) pending.resolve({ fields: {} });
      delete (window as any).__cqlLifetimeProbe;
    });
  });

  async function typeQuery(page: Page, query: string) {
    await page.evaluate(() => { (window as any).__cqlLifetimeProbe.suggestions = []; });
    await page.locator(".ProseMirror.Cql__ContentEditable").fill(query);
    await page.waitForFunction((expected) => (window as any).__cqlLifetimeProbe.suggestions
      .some((entry: any) => entry.query === expected), query);
  }

  async function remount(page: Page, mode: "clear" | "home") {
    await page.evaluate(() => { (window as any).__cqlLifetimeProbe.element = document.querySelector("cql-input"); });
    if (mode === "clear") await page.getByRole("button", { name: "Clear search", exact: true }).click();
    else await page.getByRole("toolbar", { name: "Search and filter controls" }).getByRole("link").click();
    await page.waitForFunction(() => {
      const probe = (window as any).__cqlLifetimeProbe;
      return document.querySelector("cql-input") !== probe.element && !(window as any).__kupua_store__.getState().loading;
    });
    expect(await page.evaluate(() => customElements.get("cql-input") === (window as any).__cqlLifetimeProbe.registered)).toBe(true);
  }

  test("current ticker and aggregation callbacks survive repeated Clear and Home remounts", async ({ page }) => {
    for (const [generation, mode] of (["clear", "home", "clear"] as const).entries()) {
      await page.evaluate((count) => (window as any).__kupua_store__.setState({
        tickerCounts: { "agency picks": { value: count } },
        aggregations: { fields: { "usageRights.category": { buckets: [{ key: "staff-photographer", count: count + 10 }], total: count + 10 } } },
        isFilterCounts: { deleted: count + 20, "under-quota": count + 30, "GNM-owned-photo": count + 10 },
      }), 101 + generation);
      await typeQuery(page, "is:");
      const values = await page.evaluate(() => (window as any).__cqlLifetimeProbe.suggestions.at(-1).values);
      expect(values).toContainEqual(expect.objectContaining({ value: "agency-pick", count: 101 + generation }));
      expect(values).toContainEqual(expect.objectContaining({ value: "GNM-owned-photo", count: 111 + generation }));
      expect(values).toContainEqual(expect.objectContaining({ value: "under-quota", count: 131 + generation }));
      await expect(page.locator(".Cql__OptionCount").filter({ hasText: String(101 + generation) })).toBeVisible();
      await remount(page, mode);
    }
  });

  test("own-chip and dynamic controls keep live AST scope after remount", async ({ page }) => {
    await typeQuery(page, "credit:");
    await remount(page, "clear");
    for (const query of ['"literal credit:inside" credit:', 'city:London "fileMetadata.xmp.dc:creator":']) {
      await typeQuery(page, query);
      const observed = await page.evaluate(() => {
        const probe = (window as any).__cqlLifetimeProbe;
        return { values: probe.suggestions.at(-1).values, query: probe.requests.at(-1).query };
      });
      expect(observed.values).toContainEqual(expect.objectContaining({ value: "Fresh synthetic", count: 8 }));
      expect(observed.query).toBe(query.startsWith("city:") ? "city:London" : '"literal credit:inside"');
      await remount(page, "clear");
    }
  });

  test("Clear cancels obsolete pending suggestions before another suggestion pass", async ({ page }) => {
    await page.evaluate(() => { (window as any).__cqlLifetimeProbe.hold = true; });
    await page.locator(".ProseMirror.Cql__ContentEditable").fill("credit:");
    await page.waitForFunction(() => (window as any).__cqlLifetimeProbe.pending.length > 0);
    await remount(page, "clear");
    const aborted = await page.evaluate(() => {
      const probe = (window as any).__cqlLifetimeProbe;
      const cancelled = probe.pending.every((request: any) => request.signal.aborted);
      probe.hold = false;
      for (const pending of probe.pending) pending.resolve({ fields: { "metadata.credit": { buckets: [{ key: "Obsolete", count: 1 }], total: 1 } } });
      return cancelled;
    });
    expect(aborted).toBe(true);
    await typeQuery(page, "credit:");
    const values = await page.evaluate(() => (window as any).__cqlLifetimeProbe.suggestions.at(-1).values);
    expect(values).toContainEqual(expect.objectContaining({ value: "Fresh synthetic", count: 8 }));
    expect(values).not.toContainEqual(expect.objectContaining({ value: "Obsolete" }));
  });

  for (const mode of ["clear", "home"] as const) {
    test(`${mode} admits no obsolete credit option reads during reset`, async ({ page }) => {
      await page.evaluate(() => { (window as any).__cqlLifetimeProbe.hold = true; });
      await page.locator(".ProseMirror.Cql__ContentEditable").fill("city:London credit:");
      await page.waitForFunction(() => (window as any).__cqlLifetimeProbe.pending.length > 0);
      await page.evaluate(() => { (window as any).__cqlLifetimeProbe.requests = []; });
      await remount(page, mode);
      const observed = await page.evaluate(() => {
        const probe = (window as any).__cqlLifetimeProbe;
        probe.hold = false;
        const aborted = probe.pending.every((request: any) => request.signal.aborted);
        for (const pending of probe.pending) pending.resolve({ fields: {} });
        return {
          aborted,
          reads: probe.requests.filter((request: any) => request.fields.length === 1 && request.fields[0].field === "metadata.credit").length,
        };
      });
      expect(observed).toEqual({ aborted: true, reads: 0 });
      await typeQuery(page, "credit:");
      const values = await page.evaluate(() => (window as any).__cqlLifetimeProbe.suggestions.at(-1).values);
      expect(values).toContainEqual(expect.objectContaining({ value: "Fresh synthetic", count: 8 }));
    });
  }

  test("a retired editor owner cannot dispatch or publish suggestions after Home", async ({ page }) => {
    await typeQuery(page, "credit:");
    await page.evaluate(() => {
      const probe = (window as any).__cqlLifetimeProbe;
      probe.retiredProgram = probe.lastProgram;
    });
    await remount(page, "home");
    const observed = await page.evaluate(async () => {
      const probe = (window as any).__cqlLifetimeProbe;
      probe.requests = [];
      const store = (window as any).__kupua_store__;
      store.setState({ params: { ...store.getState().params, since: "2001-01-01" } });
      const suggestions = await probe.owners[0].getSuggestions(probe.retiredProgram);
      return { requests: probe.requests.length, suggestions };
    });
    expect(observed).toEqual({ requests: 0, suggestions: [] });
    await typeQuery(page, "credit:");
    expect(await page.evaluate(() => (window as any).__cqlLifetimeProbe.owners.length)).toBe(2);
  });
});
