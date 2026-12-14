import { expect } from "@playwright/test";
import { resolve } from "node:path";
import { createServer } from "vite";
import type { useSearchStore } from "../../src/stores/search-store";
import { gridMutationPlugin } from "../shared/grid-mutation-plugin";
import { test, KupuaHelpers } from "../shared/helpers";

let vite: Awaited<ReturnType<typeof createServer>>;
let origin: string;
const env = { VITEST: "true", VITE_USE_MEDIA_API: "true", VITE_HOSTED: "false", VITE_MEDIA_API_BASE_URL: "/api",
  VITE_MEDIA_DELIVERY: "canonical", VITE_GRID_LOADER_ORIGIN: "https://loader.example.test", VITE_GRID_AUTH_ORIGIN: "https://auth.example.test" };
let previous: Record<string, string | undefined>;

test.beforeAll(async ({}, testInfo) => {
  previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  vite = await createServer({ configFile: resolve("vite.config.ts"), cacheDir: testInfo.outputPath("vite-cache"),
    plugins: [gridMutationPlugin("upload")], server: { host: "127.0.0.1", port: 0 } });
  await vite.listen();
  origin = vite.resolvedUrls!.local[0].replace(/\/$/, "");
});

test.afterAll(async () => {
  await vite?.close();
  for (const [key, value] of Object.entries(previous ?? {})) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("mixed-edit guard blocks a session renewal resend before transport", async ({ page }) => {
  const fixtureUrl = `${origin}/__renewal-guard`;
  const targetUrl = `${origin}/grid-metadata/metadata/target/usage-rights`;
  let transportAttempts = 0;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route(fixtureUrl, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Renewal guard fixture</title>" }));
  await page.route(targetUrl, route => route.fulfill({ status: ++transportAttempts === 1 ? 419 : 200 }));
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(fixtureUrl);
  await page.addScriptTag({ path: resolve("exploration/experiments/mixed-edit-guard.js") });
  const result = await page.evaluate(async ({ targetUrl, renewalModule, sessionModule }) => {
    const { startSessionRenewal } = await import(renewalModule) as typeof import("../../src/lib/session-renewal");
    const { setGridSessionRenewer } = await import(sessionModule) as typeof import("../../src/lib/grid-api-instance");
    const stopRenewal = startSessionRenewal();
    const appFetch = window.fetch;
    let renewals = 0;
    setGridSessionRenewer(async () => { renewals++; return true; });
    const guard = (window as any).__createMixedEditGuard({ origin: location.origin, metadataPrefix: "/grid-metadata",
      rightsIds: ["target"], descriptionId: "description", rightsValue: { creator: "new" }, descriptionBefore: {} });
    let guardControl = false;
    let error: string | undefined;
    let cleanup: { restored: boolean; pending: number } | undefined;
    let appFetchRestored = false;
    try {
      guard.install();
      guardControl = await guard.control();
      guard.arm();
      await fetch(targetUrl, { credentials: "include", method: "PUT", body: JSON.stringify({ data: { creator: "new" } }) });
    } catch (failure) {
      error = String(failure);
    } finally {
      cleanup = guard.cleanup({ receiptsSettled: true });
      appFetchRestored = window.fetch === appFetch;
      stopRenewal();
    }
    return { guardControl, error, renewals, attempts: guard.stats.attempts, trips: guard.stats.trips, cleanup, appFetchRestored };
  }, { targetUrl, renewalModule: "/src/lib/session-renewal.ts", sessionModule: "/src/lib/grid-api-instance.ts" });
  expect(result).toMatchObject({ guardControl: true, error: expect.stringContaining("Mixed-edit guard blocked request"),
    renewals: 1, attempts: 2, trips: 1, cleanup: { restored: true, pending: 0 }, appFetchRestored: true });
  expect(transportAttempts).toBe(1);
});

test("mixed-edit guard fixture observes mounted Rights and Description saves", async ({ page }) => {
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  const members = Array.from({ length: 102 }, (_, index) => ({
    id: (index + 1).toString(16).padStart(40, "0"), name: `fixture-${index}.jpg`,
  }));
  const rightsIds = members.slice(0, 100).map(member => member.id);
  const descriptionId = members[100].id;
  const controlId = members[101].id;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.addInitScript(() => localStorage.setItem("kupua-allow-editing", "true"));
  await page.request.post(`${origin}/__upload-control`, { data: { reset: true, editing: true, multiple: true, visible: true, searchable: true, members } });
  for (const id of [...rightsIds, descriptionId]) {
    const response = await page.request.put(`${origin}/grid-metadata/metadata/${id}/metadata`, {
      data: { data: { domainMetadata: { desk: { reference: "retained" } }, ...(id === descriptionId && { description: "Originals description 00" }) } },
    });
    expect(response.ok()).toBe(true);
  }
  for (const id of rightsIds) {
    const response = await page.request.put(`${origin}/grid-metadata/metadata/${id}/usage-rights`, {
      data: { data: { category: "publisher-photography", creator: "Synthetic creator B", publication: "Daily" } },
    });
    expect(response.ok()).toBe(true);
  }
  const read = async () => {
    const response = await page.request.post(`${origin}/api/images/mget`, { data: { ids: members.map(member => member.id) } });
    expect(response.ok()).toBe(true);
    return (await response.json()).data as any[];
  };
  const before = await read();
  expect(before).toHaveLength(members.length);
  for (const row of before.filter(row => rightsIds.includes(row.data.id))) {
    expect(row.data.userMetadata.data.metadata.data.domainMetadata).toEqual({ desk: { reference: "retained" } });
  }
  await page.goto(`${origin}/__readback?density=grid`);
  await new KupuaHelpers(page).waitForResults();
  await page.evaluate(async ids => {
    const search = (window as typeof window & { __kupua_store__: typeof useSearchStore }).__kupua_store__;
    const images = await search.getState().dataSource.getByIds(ids);
    const byId = new Map(images.map(image => [image.id, image]));
    search.setState({ results: ids.map(id => byId.get(id)!), bufferOffset: 0, total: images.length });
  }, members.map(member => member.id));
  await page.addScriptTag({ path: resolve("exploration/experiments/mixed-edit-guard.js") });
  await page.addScriptTag({ path: resolve("exploration/experiments/mixed-edit-recorder.js") });
  const bracket = await page.evaluate(async () => {
    const recorder = (window as any).__mixedEditRecorder;
    const outcomes = [];
    const arms = [
      { mode: "idle", descriptionValue: "Synthetic description 01" },
      { mode: "overlap", descriptionValue: "Synthetic description 02", creator: "Synthetic creator A" },
      { mode: "overlap", descriptionValue: "Synthetic description 03", creator: "Synthetic creator B" },
      { mode: "idle", descriptionValue: "Synthetic description 04" },
    ];
    for (const arm of arms) {
      const staged = await recorder.stage({ rightsStart: 0, rightsCount: 100, descriptionIndex: 100, controlIndex: 101, creators: ["Synthetic creator A", "Synthetic creator B"] });
      if (!staged.ready) return { outcomes, staged };
      const result = await recorder.run(arm);
      outcomes.push(result);
      if (!result.valid) break;
    }
    return { outcomes };
  });
  expect(bracket.outcomes, JSON.stringify(bracket)).toHaveLength(4);
  expect(bracket.outcomes.map((result: { mode: string }) => result.mode)).toEqual(["idle", "overlap", "overlap", "idle"]);
  expect(bracket.outcomes[3].totalAttempts).toBe(404);
  for (const result of bracket.outcomes) {
    expect(result.valid, JSON.stringify(result)).toBe(true);
    expect(result.guardControls).toBe(true);
    expect(result.app.trips).toBe(0);
    expect(result.app.failed).toBe(false);
    expect(result.verifier.map((sample: { offset: number }) => sample.offset)).toEqual([300, 650, 1100, 2000]);
    expect(result.descriptionPut.status).toBe(200);
    expect(result.cleanup).toEqual({ restored: true, pending: 0 });
    if (result.mode === "overlap") {
      expect(result.trigger).toMatchObject({ acknowledgements: 10, remaining: 90 });
      expect(["queued", "saving"]).toContain(result.trigger?.rightsState);
      expect(result.receipts).toEqual({ description: "finished", rights: "finished" });
      expect(result.verified).toMatchObject({ description: true, rights: 100, expectedRights: 100 });
    }
  }
  expect(await page.evaluate(() => (window as any).__mixedEditRecorder.stage({ rightsStart: 0, rightsCount: 100, descriptionIndex: 100, controlIndex: 101, creators: ["Synthetic creator A", "Synthetic creator B"] })))
    .toMatchObject({ ready: false });
  const after = await read();
  expect(new Set(after.map(row => row.data.id))).toEqual(new Set(members.map(member => member.id)));
  for (const row of after) {
    if (rightsIds.includes(row.data.id)) {
      expect(row.data.userMetadata.data.usageRights.data).toEqual({ category: "publisher-photography", creator: "Synthetic creator B", publication: "Daily" });
      expect(row.data.metadata).toMatchObject({ byline: "Synthetic creator B", credit: "Daily", imageType: "Photograph" });
      expect(row.data.userMetadata.data.metadata.data.domainMetadata).toEqual({ desk: { reference: "retained" } });
    } else if (row.data.id === descriptionId) {
      expect(row.data.metadata.description).toBe("Synthetic description 04");
      expect(row.data.userMetadata.data.metadata.data.description).toBe("Synthetic description 04");
    } else expect(row).toEqual(before.find(item => item.data.id === controlId));
  }
});