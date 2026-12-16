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

test("bulk rollover uses free permits before earlier writes and observation finish", async ({ page }) => {
  const fixture = `${origin}/__bulk-rollover`;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route(fixture, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Bulk rollover fixture</title>" }));
  await page.clock.install();
  await page.goto(fixture);
  type Probe = { release: (phase: "write" | "preflight" | "observation") => void; snapshot: () => {
    writes: number; observed: number; active: number; peak: number; nextBeforeWriteRelease: boolean;
    events: Record<string, number>; finished: boolean; exact: boolean;
  }; dispose: () => void };
  type FixtureWindow = typeof window & { rollover: Probe };
  await page.evaluate(async ([storePath, enrichmentPath, policyPath]) => {
    const { createMetadataEditorStore, createEditingCoordination } = await import(storePath) as typeof import("../../src/stores/metadata-editor-store");
    const { attachEnrichment } = await import(enrichmentPath) as typeof import("../../src/stores/enrichment-store");
    const { BATCH_POLICY } = await import(policyPath) as typeof import("../../src/lib/batch-execution");
    const width = BATCH_POLICY.maxTargets;
    const ids = Array.from({ length: 2 * width + 1 }, (_, index) => `rollover-${index}`);
    const [straggler, next, last] = [ids[width - 1], ids[width], ids[2 * width]];
    const gate = () => { let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; }); return { held, release }; };
    const gates = { write: gate(), preflight: gate(), observation: gate() };
    const persisted = new Map<string, string>();
    const published = new Map<string, string | undefined>();
    const attempts = new Set<string>();
    const events: Record<string, number> = {};
    const mark = (name: string) => { events[name] ??= performance.now(); };
    let active = 0, peak = 0, nextBeforeWriteRelease = false;
    const editor = createMetadataEditorStore(async command => {
      const { imageId } = command;
      if (command.operation !== "edit-metadata" || command.fieldId !== "metadata_description" || attempts.has(imageId)) throw new Error("Unexpected write");
      attempts.add(imageId);
      peak = Math.max(peak, ++active);
      if (imageId === straggler) { mark("writeHeld"); await gates.write.held; mark("writeAcknowledged"); }
      if (imageId === next) { mark("nextWrite"); nextBeforeWriteRelease = !persisted.has(straggler); }
      if (imageId === last) mark("lastWrite");
      persisted.set(imageId, String(command.value));
      active--;
      return { outcome: "acknowledged", expected: { description: String(command.value) } };
    }, {
      readImages: async requested => {
        if (requested.length === width && requested[0] === next) { mark("preflightHeld"); await gates.preflight.held; mark("preflightReturned"); }
        if (requested.length === 1 && requested[0] === last && !attempts.has(last)) mark("lastPreflight");
        if (requested.some(id => persisted.has(id))) { mark("observationHeld"); await gates.observation.held; }
        return requested.map(id => {
          const metadata = { description: persisted.get(id) ?? "Before", credit: "Keep" };
          const image = { id, metadata, uploadTime: "", uploadedBy: "fixture", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
            userMetadata: { metadata, lastModified: persisted.has(id) ? "2026-12-15T00:00:01Z" : "2026-12-15T00:00:00Z" } };
          attachEnrichment(image, { resource: { links: [{ rel: "edits", href: `https://metadata.example.test/metadata/${id}` }] } });
          return image;
        });
      },
      publishImages: images => { for (const image of images) published.set(image.id, image.metadata?.credit === "Keep" ? image.metadata.description : undefined); },
    }, createEditingCoordination({ permits: 4, reserved: 0 }));
    const save = editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "Saved", targetIds: ids }, false, undefined, "user");
    (window as FixtureWindow).rollover = {
      release: phase => { mark(`${phase}Released`); gates[phase].release(); },
      snapshot: () => ({ writes: persisted.size, observed: [...published.values()].filter(value => value === "Saved").length,
        active, peak, nextBeforeWriteRelease, events: { ...events }, finished: editor.getState().saves.get(save!)?.state === "finished",
        exact: ids.every(id => persisted.get(id) === "Saved" && published.get(id) === "Saved") }),
      dispose: () => { for (const gate of Object.values(gates)) gate.release(); editor.getState().dispose(); },
    };
  }, ["/src/stores/metadata-editor-store.ts", "/src/stores/enrichment-store.ts", "/src/lib/batch-execution.ts"]);
  const snapshot = () => page.evaluate(() => (window as FixtureWindow).rollover.snapshot());
  try {
    await page.clock.runFor(1_000);
    const held = await snapshot();
    expect(held).toMatchObject({ writes: 99, active: 1, observed: 0, finished: false });
    expect(held.events).toEqual(expect.objectContaining({ writeHeld: expect.any(Number), observationHeld: expect.any(Number), preflightHeld: expect.any(Number) }));
    expect(held.events.nextWrite).toBeUndefined();
    expect(held.events.lastPreflight).toBeUndefined();
    await page.evaluate(() => (window as FixtureWindow).rollover.release("preflight"));
    await page.clock.runFor(1_000);
    const rolled = await snapshot();
    expect(rolled).toMatchObject({ writes: 200, active: 1, observed: 0, nextBeforeWriteRelease: true, finished: false });
    expect(rolled.events.nextWrite).toBeGreaterThanOrEqual(rolled.events.preflightReturned);
    expect(rolled.events.lastWrite).toBeGreaterThanOrEqual(rolled.events.lastPreflight);
    await page.evaluate(() => { const probe = (window as FixtureWindow).rollover; probe.release("write"); probe.release("observation"); });
    await page.clock.runFor(2_000);
    const done = await snapshot();
    expect(done).toMatchObject({ writes: 201, observed: 201, active: 0, exact: true, finished: true });
    expect(done.peak).toBeLessThanOrEqual(4);
    console.log(JSON.stringify({ events: done.events, peak: done.peak, writesBeforeRelease: rolled.writes }));
  } finally { await page.evaluate(() => (window as FixtureWindow).rollover.dispose()); }
});

test("verified edit peers can save again while standalone Detail waits for its full read", async ({ page }) => {
  const fixture = `${origin}/__standalone-edit-peer`;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route(fixture, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Standalone edit peer fixture</title>" }));
  await page.route(/\/src\/lib\/metadata-edit-execution\.ts(?:\?|$)/, async route => {
    const response = await route.fetch();
    const source = await response.text();
    const marker = /(if \(fullPending\) \{\s*)if \(batched\) publishVerified\(\);/g;
    if ([...source.matchAll(marker)].length !== 1) throw Error("Standalone full-read boundary changed");
    await route.fulfill({ response, body: source.replace(marker,
      "$1if (batched && !globalThis.__holdVerifiedPeers) publishVerified();") });
  });
  await page.goto(fixture);
  const result = await page.evaluate(async ([storePath, freshnessPath, enrichmentPath, commandPath]) => {
    const { createMetadataEditorStore } = await import(storePath) as typeof import("../../src/stores/metadata-editor-store");
    const { captureImageRead, stampImageRead, resetImageFreshnessForTests } = await import(freshnessPath) as typeof import("../../src/lib/image-read-freshness");
    const { attachEnrichment } = await import(enrichmentPath) as typeof import("../../src/stores/enrichment-store");
    type Image = import("../../src/types/image").Image;
    type GridCommandResult = import("../../src/lib/grid-commands").GridCommandResult;
    const { metadataWriteFingerprint } = await import(commandPath) as typeof import("../../src/lib/grid-commands");
    async function arm(early: boolean, staleFull = false, withWitness = false) {
      resetImageFreshnessForTests();
      (window as typeof window & { __holdVerifiedPeers?: boolean }).__holdVerifiedPeers = !early;
      const ids = ["standalone", "peer"];
      const resource = (id: string) => ({ links: [{ rel: "edits", href: `https://metadata.example.test/metadata/${id}` }] });
      const values = new Map(ids.map(id => [id, { credit: "Original", byline: "Preserved", version: 1 }]));
      const image = (id: string, projection: "lean" | "full"): Image => {
        const { credit, byline, version } = values.get(id)!;
        const metadata = { credit, byline };
        const value = { id, metadata, uploadTime: "", uploadedBy: "fixture",
          source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
          userMetadata: { metadata, lastModified: new Date(Date.UTC(2026, 11, 15, 0, 0, version)).toISOString() } };
        const overlay = { resource: resource(id) };
        stampImageRead(value, overlay, captureImageRead(), projection);
        attachEnrichment(value, overlay);
        return value;
      };
      let resolveFull!: (image: Image) => void;
      let started!: () => void;
      const full = new Promise<Image>(resolve => { resolveFull = resolve; });
      const fullStarted = new Promise<void>(resolve => { started = resolve; });
      const published: Image[] = [];
      const reads: string[][] = [];
      const writes: string[] = [];
      let fullReads = 0, unavailable = 0;
      const staleDetailImage = image("standalone", "full");
      const editor = createMetadataEditorStore(async (command): Promise<GridCommandResult> => {
        if (command.operation !== "edit-metadata") throw Error("Unexpected command");
        const value = values.get(command.imageId)!;
        writes.push(`${command.imageId}:${command.fieldId}`);
        value.version++;
        if (command.fieldId === "metadata_credit") {
          value.credit = String(command.value);
          return { outcome: "acknowledged", expected: { credit: value.credit },
            ...(withWitness && { metadataWitness: metadataWriteFingerprint({ credit: value.credit, byline: value.byline }) }) };
        }
        if (command.imageId !== "peer" || command.fieldId !== "metadata_byline" || value.credit !== "Saved") throw Error("Unsafe successor");
        value.byline = String(command.value);
        return { outcome: "acknowledged", expected: { byline: value.byline } };
      }, {
        readImages: async requested => { reads.push(requested); return requested.map(id => image(id, "lean")); },
        publishImages: fresh => published.push(...fresh),
        standalone: () => ({ imageId: "standalone", isCurrent: () => true,
          read: () => { fullReads++; started(); return full; }, unavailable: () => { unavailable++; } }),
      });
      const completed = (id: number) => new Promise<void>(resolve => {
        const stop = editor.subscribe(() => {
          if (editor.getState().saves.get(id)?.state === "finished") { stop(); resolve(); }
        });
      });
      try {
        const first = editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Saved", targetIds: ids })!;
        await fullStarted;
        const second = editor.getState().submit({ fieldId: "metadata_byline", action: "overwrite", value: "Next", targetIds: ["peer"] })!;
        const done = Promise.all([completed(first), completed(second)]);
        const sent = () => writes.includes("peer:metadata_byline");
        const deadline = performance.now() + 350;
        while (!sent() && performance.now() < deadline) await new Promise(resolve => requestAnimationFrame(resolve));
        const during = published.map(item => item.id);
        const states = Object.fromEntries(editor.getState().saves.get(first)!.items.map(item => [item.imageId, item.observation]));
        const sentDuringHold = sent();
        resolveFull(staleFull ? staleDetailImage : image("standalone", "full"));
        await done;
        const standalone = published.find(item => item.id === "standalone");
        return { during, states, writes: writes.sort(), readBatches: reads.map(ids => [...ids].sort().join(",")).sort(), fullReads, unavailable,
          sentDuringHold, exact: published.filter(item => item.id === "peer").at(-1)?.metadata?.byline === "Next"
            && (staleFull ? !standalone : standalone?.metadata?.byline === "Preserved")
            && published.every(item => item.metadata?.credit === "Saved"),
          final: [first, second].flatMap(id => editor.getState().saves.get(id)!.items.map(item => item.observation)) };
      } finally { resolveFull(image("standalone", "full")); editor.getState().dispose(); }
    }
    return { current: await arm(false), early: await arm(true), stale: await arm(true, true), witnessed: await arm(false, false, true) };
  }, ["/src/stores/metadata-editor-store.ts", "/src/lib/image-read-freshness.ts", "/src/stores/enrichment-store.ts", "/src/lib/grid-commands.ts"]);
  expect(result.current).toMatchObject({ during: [], sentDuringHold: false, states: { peer: "pending", standalone: "pending" } });
  expect(result.early).toMatchObject({ sentDuringHold: true, states: { peer: "observed", standalone: "pending" } });
  expect(result.early.during).toContain("peer");
  expect(result.early.during).not.toContain("standalone");
  expect(result.early.readBatches).toEqual(result.current.readBatches);
  expect(result.witnessed).toMatchObject({ sentDuringHold: true, exact: true });
  for (const arm of [result.current, result.early]) expect(arm).toMatchObject({ writes: ["peer:metadata_byline", "peer:metadata_credit", "standalone:metadata_credit"],
    fullReads: 1, unavailable: 0, exact: true, final: ["observed", "observed", "observed"] });
  expect(result.stale).toMatchObject({ sentDuringHold: true, writes: result.early.writes, readBatches: result.early.readBatches,
    fullReads: 1, unavailable: 1, exact: true, final: ["unavailable", "observed", "observed"] });
});

test("counted batch rows make Upload Form editable without a separate count", async ({ page }) => {
  const ids = Array.from({ length: 8 }, (_, index) => (index + 1).toString(16).padStart(40, "0"));
  const members = ids.map((id, index) => ({ id, name: `upload-${index}.jpg` }));
  let legacy = false;
  let batchCounts = 0, countedRows = 0;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route(/\/src\/dal\/upload-page-reader\.ts(?:\?|$)/, async route => {
    const response = await route.fetch();
    const source = await response.text();
    const marker = /const firstBatch = this\.readFirstBatch &&/g;
    if ([...source.matchAll(marker)].length !== 1) throw Error("First batch admission changed");
    await route.fulfill({ response, body: legacy ? source.replace(marker, "const firstBatch = false && this.readFirstBatch &&") : source });
  });
  await page.route(/\/api\/images\/(?:count|search-after)$/, async route => {
    const request = route.request();
    const payload = request.postDataJSON();
    if (Array.isArray(payload?.ids) && payload.ids.length === 2 && ids.slice(0, 2).every(id => payload.ids.includes(id))) {
      if (new URL(request.url()).pathname.endsWith("/count")) {
        batchCounts++;
        const response = await route.fetch();
        await new Promise(resolve => setTimeout(resolve, 300));
        return route.fulfill({ response });
      }
      if (payload.countAll === true) countedRows++;
    }
    await route.continue();
  });
  await page.addInitScript(() => {
    localStorage.setItem("kupua-allow-editing", "true");
    localStorage.setItem("kupua-allow-uploads", "true");
  });
  async function arm(old: boolean) {
    legacy = old;
    batchCounts = countedRows = 0;
    const setup = await page.request.post(`${origin}/__upload-control`, { data: { reset: true, editing: true, multiple: true, visible: true, searchable: true, members } });
    expect(setup.ok()).toBe(true);
    await page.goto(`${origin}/__readback?density=table`);
    await new KupuaHelpers(page).waitForResults();
    await page.evaluate(async ([first, second]) => {
      const contextPath = "/src/lib/browsing-context.tsx", routerPath = "/src/router.ts", layoutPath = "/src/stores/upload-layout-store.ts";
      sessionStorage.removeItem("kupua-upload-density");
      (await import(contextPath)).uploadBatchMembership.getState().set("local-counted", [first, second], undefined, true);
      (await import(layoutPath)).useUploadLayoutStore.getState().followBatch("local-counted");
      performance.mark("counted-upload-start");
      await (await import(routerPath)).router.navigate({ to: "/upload", search: { batch: "local-counted" } });
    }, ids.slice(0, 2));
    const region = page.getByRole("region", { name: "Image results form", exact: true });
    const description = region.locator(`[data-measured-cell][data-image-id="${ids[0]}"]`).getByRole("textbox", { name: "Description", exact: true });
    await expect(description).toBeEditable();
    const ms = await page.evaluate(() => Math.round(performance.now() - performance.getEntriesByName("counted-upload-start")[0].startTime));
    return { ms, batchCounts, countedRows };
  }
  const arms = [await arm(true), await arm(false), await arm(false), await arm(true)];
  expect(arms.map(arm => [arm.batchCounts, arm.countedRows])).toEqual([[1, 0], [0, 1], [0, 1], [1, 0]]);
  expect(arms[0].ms - arms[1].ms).toBeGreaterThan(100);
  expect(arms[3].ms - arms[2].ms).toBeGreaterThan(100);
  console.log(JSON.stringify({ arms }));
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