import { expect, test, type Page } from "@playwright/test";
import { startGridUploadFixture } from "../../../e2e/shared/grid-mutation-plugin";
import type { labelEditorFixture } from "../../../e2e/shared/label-editor-fixture";

type ProbeWindow = Window & { editorFixture: typeof labelEditorFixture };
const a = "local-0", b = "local-1";
const original = "Original local-0";
const outside = "Outside description", byline = "Outside byline", label = "outside-label";

async function setup(page: Page, fixture: Awaited<ReturnType<typeof startGridUploadFixture>>) {
  const { origin } = fixture;
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  async function write(path: string, data: object, method = "POST") {
    const response = await page.request.fetch(origin + path, { method, data });
    expect(response.ok(), `${method} ${path}: ${response.status()}`).toBe(true);
  }
  async function image(id: string) {
    const response = await page.request.get(`${origin}/api/images/${id}`);
    expect(response.ok()).toBe(true);
    return (await response.json()).data;
  }
  const requests: string[] = [];
  const writes: { id: string; access: string }[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.origin !== origin) return;
    if (/^\/(api\/images|grid-leases\/leases)(\/|$)/.test(url.pathname)) requests.push(`${request.method()} ${url.pathname}`);
    if (request.method() === "POST" && url.pathname === "/grid-leases/leases") {
      const { mediaId: id, access } = request.postDataJSON();
      writes.push({ id, access });
    }
  });
  await page.addInitScript(() => localStorage.setItem("kupua-allow-editing", "true"));
  await write("/__upload-control", { reset: true, editing: true });
  await write("/__readback-control", { action: "reset", total: 10 });
  const cell = (id: string) => page.locator(`[data-grid-cell][data-cell-id="${id}"]`);
  return { origin, write, image, requests, writes, cell,
    open: async () => { await page.goto(`${origin}/__readback?density=grid`); await expect(cell(a)).toBeVisible(); },
    select: (ids: string[]) => page.evaluate(ids => (window as ProbeWindow).editorFixture.select(ids), ids),
  };
}

test("freshness baseline: stale lease misses warning but the write guard protects it", async ({ page }, info) => {
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  try {
    const probe = await setup(page, fixture);
    const seedDeny = () => probe.write("/grid-leases/leases", { mediaId: a, access: "deny-syndication", createdAt: new Date().toISOString() });
    const leases = async (id: string) => (await probe.image(id)).leases.data.leases.map((item: { access: string }) => item.access);
    const add = page.getByRole("button", { name: "Add lease", exact: true });
    const form = page.getByRole("form", { name: "New lease" });
    async function start() {
      await probe.open();
      await probe.select([a, b]);
      await add.click();
      await form.getByLabel("Access").selectOption("allow-syndication");
    }
    const save = form.getByRole("button", { name: "Save lease" });
    const dialogs: string[] = [];
    page.on("dialog", async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });

    await start();
    expect(await leases(a)).toEqual([]);
    await seedDeny();
    expect(await leases(a)).toEqual(["deny-syndication"]);
    const mark = probe.requests.length;
    const protectedRead = `${probe.origin}/grid-leases/leases/media/${a}`;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    // Force the clean image to write first so this probe witnesses partial success.
    await page.route(protectedRead, async route => { await held; await route.continue(); });
    try {
      await save.click();
      await expect.poll(() => leases(b)).toEqual(["allow-syndication"]);
    } finally { release(); }
    await page.getByRole("button", { name: "Activity: 1 needs you", exact: true }).click();
    const receipt = page.getByRole("region", { name: "Needs you", exact: true }).locator("[data-activity-row]");
    await expect(receipt).toContainText("Not saved on 1");
    const outcomes = await page.evaluate(() => [...(window as ProbeWindow).editorFixture.appEditor().getState().saves.values()]
      .filter(save => save.intent.fieldId === "leases").map(save => ({ state: save.state, items: save.items })));
    expect(dialogs).toEqual([]);
    expect(await leases(a)).toEqual(["deny-syndication"]);
    expect(probe.writes).toEqual([{ id: b, access: "allow-syndication" }]);
    const stale = { dialogs: [...dialogs], receipt: await receipt.innerText(), writes: [...probe.writes],
      requests: probe.requests.slice(mark), final: [await leases(a), await leases(b)], outcomes };
    await page.unroute(protectedRead);

    await probe.write("/__upload-control", { reset: true, editing: true });
    await seedDeny();
    await start();
    await save.click();
    await expect.poll(() => dialogs).toEqual(["Replace existing syndication leases on 1 image?"]);
    await expect(form).toBeVisible();
    expect(probe.writes).toEqual(stale.writes);
    expect(await leases(a)).toEqual(["deny-syndication"]);
    expect(await leases(b)).toEqual([]);
    console.log("LEASE_EVIDENCE", JSON.stringify({ stale, controlDialogs: dialogs, cancelledControlWrote: false }));
  } finally { await fixture.close(); }
});

test("freshness baseline: warm Detail, stale editor input, and same-field overwrite", async ({ page }, info) => {
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  try {
    const probe = await setup(page, fixture);
    await probe.open();
    await probe.select([a]);
    await expect(page.getByText(original, { exact: true }).first()).toBeVisible();
    await probe.write(`/grid-metadata/metadata/${a}/metadata`, { data: { description: outside, byline } }, "PUT");
    expect((await probe.image(a)).metadata).toMatchObject({ description: outside, byline });
    await expect(page.getByText(outside, { exact: true })).toHaveCount(0);

    const mark = probe.requests.length;
    await probe.cell(a).dblclick();
    const detail = page.locator(`[data-detail-image-id="${a}"]`);
    await expect(detail.getByText(original, { exact: true }).first()).toBeVisible();
    // Bounded observation of whether an automatic refresh occurs while the settled view is idle.
    await new Promise(resolve => setTimeout(resolve, 1_200));
    await expect(detail.getByText(original, { exact: true }).first()).toBeVisible();
    await expect(detail.getByText(outside, { exact: true })).toHaveCount(0);
    await expect(detail.getByText(byline, { exact: true })).toHaveCount(0);
    const warmRequests = probe.requests.slice(mark);
    expect(warmRequests).not.toContain(`GET /api/images/${a}`);
    expect(warmRequests).not.toContain("POST /api/images/mget");
    await page.getByRole("button", { name: "Edit Description", exact: true }).click();
    const input = page.getByRole("textbox", { name: "Description", exact: true });
    await expect(input).toHaveValue(original);
    await input.fill("My description");
    await page.getByRole("button", { name: "Commit Description", exact: true }).click();
    await expect.poll(async () => (await probe.image(a)).metadata).toMatchObject({ description: "My description", byline });
    await expect(input).toHaveCount(0);
    console.log("METADATA_EVIDENCE", JSON.stringify({ warmRequests, warmDisplayed: original, editorInitial: original, afterSave: (await probe.image(a)).metadata }));
  } finally { await fixture.close(); }
});

test("freshness baseline: already-open Detail can miss a later label change", async ({ page }, info) => {
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  try {
    const probe = await setup(page, fixture);
    await probe.open();
    await probe.cell(a).dblclick();
    const detail = page.locator(`[data-detail-image-id="${a}"]`);
    await expect(detail.getByText("original label", { exact: true }).first()).toBeVisible();
    await probe.write("/__readback-control", { action: "project", imageId: a, label });
    expect((await probe.image(a)).userMetadata.data.labels.data).toEqual([{ data: label }]);
    const mark = probe.requests.length;
    await new Promise(resolve => setTimeout(resolve, 1_200));
    await expect(detail.getByText("original label", { exact: true }).first()).toBeVisible();
    await expect(detail.getByText(label, { exact: true })).toHaveCount(0);
    const idleRequests = probe.requests.slice(mark);
    const control = await page.context().newPage();
    await control.goto(`${probe.origin}/__readback?density=grid`);
    await control.locator(`[data-grid-cell][data-cell-id="${a}"]`).dblclick();
    await expect(control.locator(`[data-detail-image-id="${a}"]`).getByText(label, { exact: true }).first()).toBeVisible();
    console.log("LABEL_EVIDENCE", JSON.stringify({ idleRequests, oldDetail: "original label", newDetail: label }));
  } finally { await fixture.close(); }
});
