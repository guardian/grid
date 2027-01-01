import { expect, test, type Page } from "@playwright/test";
import { startGridUploadFixture } from "../../../e2e/shared/grid-mutation-plugin";

const id = "local-0";
const title = "Published changed title";
const draft = "Unsent draft value";

async function open(page: Page, origin: string) {
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await page.addInitScript(() => localStorage.setItem("kupua-allow-editing", "true"));
  for (const [path, data] of [
    ["/__upload-control", { reset: true, editing: true }],
    ["/__readback-control", { action: "reset", total: 10 }],
  ] as const) {
    expect((await page.request.post(origin + path, { data })).ok()).toBe(true);
  }
  await page.goto(`${origin}/__readback?density=grid`);
  const refreshed = page.waitForResponse(response => response.request().method() === "GET"
    && response.url() === `${origin}/api/images/${id}`);
  await page.locator(`[data-grid-cell][data-cell-id="${id}"]`).dblclick();
  await expect(page.locator(`[data-detail-image-id="${id}"]`).getByText("Original local-0", { exact: true }).first()).toBeVisible();
  const response = await refreshed;
  expect(response.ok()).toBe(true);
  expect(await response.finished()).toBeNull();
  // The full-only fixture field witnesses publication, not just receipt of response headers.
  await expect.poll(async () => page.evaluate(async () => {
    const { useSearchStore } = await import("/src/stores/search-store.ts");
    return useSearchStore.getState().results.find(image => image?.id === "local-0")?.originalMetadata?.title;
  })).toBe("Original camera local-0");
}

async function publish(page: Page, options: { title?: string; addLease?: boolean; withdraw?: boolean; restore?: boolean } = {}) {
  return page.evaluate(async ({ id, title, options }) => {
    const { useSearchStore } = await import("/src/stores/search-store.ts");
    const { publishImage } = await import("/src/lib/image-publication.ts");
    const { attachedEnrichment } = await import("/src/stores/enrichment-store.ts");
    const { captureImageRead, ensureImageRead } = await import("/src/lib/image-read-freshness.ts");
    const image = useSearchStore.getState().results.find(image => image?.id === id);
    if (!image) throw new Error("Image is not resident");
    const replacement = { ...image, metadata: { ...image.metadata, title: options.title ?? title, description: "Published description" },
      userMetadata: { ...image.userMetadata, labels: ["published label"] },
      ...(options.addLease && { leases: { lastModified: "2026-12-29T00:00:00Z",
        leases: [...(image.leases?.leases ?? []), { id: "published-deny", access: "deny-use" as const, notes: "Published deny lease" }] } }) };
    const previous = options.restore
      ? (window as unknown as { probeEnrichment?: ReturnType<typeof attachedEnrichment> }).probeEnrichment
      : attachedEnrichment(image);
    const overlay = options.withdraw ? { resource: { links: [] }, actions: [] }
      : previous ? { ...previous, ...(previous.resource && { resource: { ...previous.resource } }) }
      : { resource: { links: [] }, actions: [] };
    ensureImageRead(replacement, captureImageRead(), "full", overlay);
    publishImage(replacement, overlay);
    return { previousTitle: image.metadata.title, newTitle: replacement.metadata.title };
  }, { id, title, options });
}

async function published(page: Page, expectedTitle = title) {
  await expect.poll(() => page.evaluate(async () => {
    const { useSearchStore } = await import("/src/stores/search-store.ts");
    return useSearchStore.getState().results.find(image => image?.id === "local-0")?.metadata.title;
  })).toBe(expectedTitle);
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function textState(input: import("@playwright/test").Locator) {
  if (!await input.count()) return null;
  return input.evaluate((element: HTMLInputElement | HTMLTextAreaElement) => ({
    value: element.value, focus: document.activeElement === element, selection: [element.selectionStart, element.selectionEnd],
  }));
}

async function selectedDraft(input: import("@playwright/test").Locator) {
  await input.fill(draft);
  await input.evaluate((element: HTMLInputElement | HTMLTextAreaElement) => {
    element.focus();
    element.setSelectionRange(3, 7);
  });
}

async function writes(page: Page, origin: string) {
  return (await (await page.request.get(`${origin}/__upload-control`)).json()).metadataWrites;
}

const cases = [
  { name: "description", button: "Edit Description", input: "Description" },
  { name: "keyword", button: "Add keyword", input: "New keyword" },
  { name: "person", button: "Add person", input: "New person" },
  { name: "label", button: "Add label", input: "Add label" },
  { name: "location", button: "Edit Location", input: "City" },
  { name: "rights", button: "Edit Rights & restrictions", input: "Creator" },
] as const;

for (const item of cases) {
  test(`publication while editing ${item.name}`, async ({ page }, info) => {
    const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
    try {
      await open(page, fixture.origin);
      const detail = page.locator(`[data-detail-image-id="${id}"]`);
      await detail.getByRole("button", { name: item.button, exact: true }).click();
      if (item.name === "rights") await detail.getByLabel("Rights category", { exact: true }).selectOption("publisher-illustration");
      const input = item.name === "label" ? detail.getByRole("combobox", { name: item.input, exact: true })
        : detail.getByLabel(item.input, { exact: true });
      await input.fill(item.name === "description" ? `${draft}\n${"A long line of draft text\n".repeat(30)}` : draft);
      await input.evaluate((element: HTMLInputElement | HTMLTextAreaElement) => {
        element.focus();
        element.setSelectionRange(3, 7);
        element.scrollTop = 30;
      });
      const snapshot = () => input.evaluate((element: HTMLInputElement | HTMLTextAreaElement) => {
        const scrolls: number[] = [];
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          if (parent.scrollHeight > parent.clientHeight && /(auto|scroll)/.test(getComputedStyle(parent).overflowY)) scrolls.push(parent.scrollTop);
        }
        return { value: element.value, focus: document.activeElement === element, selection: [element.selectionStart, element.selectionEnd],
          inputScroll: element.scrollTop, ancestorScrolls: scrolls };
      }).catch(() => null);
      const before = await snapshot();
      expect(before).not.toBeNull();
      expect(before?.focus).toBe(true);
      expect(before?.selection).toEqual([3, 7]);
      if (item.name === "description") expect(before?.inputScroll).toBeGreaterThan(0);
      if (item.name === "keyword") expect(before?.ancestorScrolls.some(scroll => scroll > 0)).toBe(true);
      const change = await publish(page);
      await expect(detail.getByText(title, { exact: true }).first()).toBeVisible();
      const after = await snapshot();
      console.log("DRAFT_PUBLICATION", JSON.stringify({ item: item.name, change, before, after }));
      expect(after).not.toBeNull();
      expect(after).toEqual(before);
    } finally { await fixture.close(); }
  });
}

test("publication changes leases with an open lease draft", async ({ page }, info) => {
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  try {
    await open(page, fixture.origin);
    const detail = page.locator(`[data-detail-image-id="${id}"]`);
    await detail.getByRole("button", { name: "Add lease", exact: true }).click();
    const form = detail.getByRole("form", { name: "New lease" });
    await form.getByLabel("Access").selectOption("allow-use");
    const notes = form.getByLabel("Notes");
    await selectedDraft(notes);
    const before = { notes: await textState(notes), access: await form.getByLabel("Access").inputValue(), saveDisabled: await form.getByRole("button", { name: "Save lease" }).isDisabled() };
    await publish(page, { addLease: true });
    await published(page);
    const after = { notes: await textState(notes), access: await form.getByLabel("Access").inputValue(), saveDisabled: await form.getByRole("button", { name: "Save lease" }).isDisabled(),
      publishedLeaseVisible: await detail.getByText("Published deny lease", { exact: true }).isVisible() };
    console.log("DRAFT_PUBLICATION", JSON.stringify({ item: "lease changed", before, after }));
    expect(before.notes?.selection).toEqual([3, 7]);
    expect(after.publishedLeaseVisible).toBe(true);
  } finally { await fixture.close(); }
});

test("same Description changes while edited", async ({ page }, info) => {
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  try {
    await open(page, fixture.origin);
    const detail = page.locator(`[data-detail-image-id="${id}"]`);
    await detail.getByRole("button", { name: "Edit Description", exact: true }).click();
    const input = detail.getByLabel("Description", { exact: true });
    await selectedDraft(input);
    const before = { input: await textState(input), writes: await writes(page, fixture.origin) };
    await publish(page);
    await published(page);
    const after = { input: await textState(input), writes: await writes(page, fixture.origin) };
    console.log("DRAFT_PUBLICATION", JSON.stringify({ item: "same description edited", before, after }));
    expect(before.input?.selection).toEqual([3, 7]);
  } finally { await fixture.close(); }
});

for (const action of ["cancel", "commit"] as const) {
  test(`same Description changes while untouched, then ${action}`, async ({ page }, info) => {
    const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
    try {
      await open(page, fixture.origin);
      const detail = page.locator(`[data-detail-image-id="${id}"]`);
      await detail.getByRole("button", { name: "Edit Description", exact: true }).click();
      const input = detail.getByLabel("Description", { exact: true });
      const commit = detail.getByRole("button", { name: "Commit Description" });
      const before = { input: await textState(input), commitDisabled: await commit.isDisabled(), writes: await writes(page, fixture.origin) };
      await publish(page);
      await published(page);
      const publishedState = { input: await textState(input), commitDisabled: await commit.isDisabled() };
      if (action === "cancel") await input.press("Escape");
      else await input.press("Control+Enter");
      const after = { input: await textState(input), commitDisabled: await commit.count() ? await commit.isDisabled() : null,
        displayedPublished: await detail.getByText("Published description", { exact: true }).isVisible(), writes: await writes(page, fixture.origin) };
      console.log("DRAFT_PUBLICATION", JSON.stringify({ item: `same description untouched ${action}`, before, published: publishedState, after }));
    } finally { await fixture.close(); }
  });
}

for (const kind of ["description", "lease"] as const) {
  test(`permission withdrawn with ${kind} draft`, async ({ page }, info) => {
    const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
    try {
      await open(page, fixture.origin);
      const detail = page.locator(`[data-detail-image-id="${id}"]`);
      if (kind === "lease") await page.evaluate(async () => {
        const { useSearchStore } = await import("/src/stores/search-store.ts");
        const { attachedEnrichment } = await import("/src/stores/enrichment-store.ts");
        const image = useSearchStore.getState().results.find(image => image?.id === "local-0")!;
        (window as unknown as { probeEnrichment?: ReturnType<typeof attachedEnrichment> }).probeEnrichment = attachedEnrichment(image);
      });
      let input;
      let save;
      if (kind === "description") {
        await detail.getByRole("button", { name: "Edit Description", exact: true }).click();
        input = detail.getByLabel("Description", { exact: true });
        save = detail.getByRole("button", { name: "Commit Description" });
      } else {
        await detail.getByRole("button", { name: "Add lease", exact: true }).click();
        const form = detail.getByRole("form", { name: "New lease" });
        await form.getByLabel("Access").selectOption("allow-use");
        input = form.getByLabel("Notes");
        save = form.getByRole("button", { name: "Save lease" });
      }
      await selectedDraft(input);
      const before = { input: await textState(input), saveDisabled: await save.isDisabled() };
      await publish(page, { withdraw: true });
      await published(page);
      const after = { input: await textState(input), saveDisabled: await save.count() ? await save.isDisabled() : null };
      let restored = null;
      let existingLease = null;
      if (kind === "lease") {
        await publish(page, { title: "Restored permissions", restore: true });
        await published(page, "Restored permissions");
        restored = { input: await textState(input), saveDisabled: await save.count() ? await save.isDisabled() : null };
        if (restored.input) {
          await publish(page, { title: "Existing lease", addLease: true });
          await published(page, "Existing lease");
          const beforeWithdrawal = { input: await textState(input), saveDisabled: await save.isDisabled() };
          await publish(page, { title: "Withdraw existing lease", withdraw: true });
          await published(page, "Withdraw existing lease");
          existingLease = { before: beforeWithdrawal, after: { input: await textState(input), saveDisabled: await save.count() ? await save.isDisabled() : null } };
        }
      }
      console.log("DRAFT_PUBLICATION", JSON.stringify({ item: `permission withdrawn ${kind}`, before, after, restored, existingLease }));
      expect(before.input?.selection).toEqual([3, 7]);
    } finally { await fixture.close(); }
  });
}

test("publication while existing lease delete is armed", async ({ page }, info) => {
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  try {
    await open(page, fixture.origin);
    const detail = page.locator(`[data-detail-image-id="${id}"]`);
    await publish(page, { addLease: true, title: "Seed lease title" });
    await published(page, "Seed lease title");
    await detail.getByRole("button", { name: "Delete Deny use lease" }).click();
    const confirm = detail.getByRole("button", { name: "Confirm delete Deny use lease" });
    await expect(confirm).toBeVisible();
    const before = { armed: await confirm.isVisible(), box: await confirm.boundingBox(), focused: await confirm.evaluate(element => element === document.activeElement) };
    await publish(page);
    await published(page);
    const after = { armed: await confirm.isVisible(), box: await confirm.count() ? await confirm.boundingBox() : null,
      focused: await confirm.count() ? await confirm.evaluate(element => element === document.activeElement) : false };
    console.log("DRAFT_PUBLICATION", JSON.stringify({ item: "armed delete", before, after }));
  } finally { await fixture.close(); }
});

test("publication while fullscreen picture is zoomed", async ({ page }, info) => {
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  try {
    await open(page, fixture.origin);
    const detail = page.locator(`[data-detail-image-id="${id}"]`);
    await page.keyboard.press("f");
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    const image = detail.getByTestId("detail-image-container").locator('img[fetchpriority="high"]');
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    await page.keyboard.press("+");
    await expect.poll(() => image.evaluate(element => element.style.transform)).toContain("scale3d(1.5,");
    const snapshot = () => image.evaluate((element: HTMLImageElement) => ({
      transform: element.style.transform, src: element.currentSrc, fullscreen: document.fullscreenElement !== null,
    }));
    const before = await snapshot();
    let pictureRequests = 0;
    page.on("request", request => {
      if (new URL(request.url()).pathname.startsWith("/__publication-media/") && request.resourceType() === "image") pictureRequests++;
    });
    await publish(page);
    await published(page);
    const after = { ...await snapshot(), pictureRequests };
    console.log("DRAFT_PUBLICATION", JSON.stringify({ item: "fullscreen zoom", before, after }));
  } finally {
    await page.evaluate(async () => { if (document.fullscreenElement) await document.exitFullscreen(); }).catch(() => {});
    await fixture.close();
  }
});

test.fixme("Crop frame unmeasured: attempted drag did not change the initial frame", async () => {});
