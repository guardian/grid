import { expect, type Page } from "@playwright/test";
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

test("mixed-edit guard qualifies real XHR Rights writes and refusal", async ({ page }) => {
  const fixtureUrl = `${origin}/__xhr-rights-guard`;
  const writes: string[] = [];
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route(fixtureUrl, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>XHR guard fixture</title>" }));
  await page.route("**/grid-metadata/metadata/target/**", route => {
    writes.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(fixtureUrl);
  await page.addScriptTag({ path: resolve("exploration/experiments/mixed-edit-guard.js") });
  const result = await page.evaluate(async () => {
    const guard = (window as any).__createMixedEditGuard({ origin:location.origin, metadataPrefix:"/grid-metadata", rightsIds:["target"],
      descriptionId:"control", rightsValue:{ creator:"new" }, descriptionBefore:{}, xhrWrites:true });
    guard.install();
    const control = await guard.control();
    guard.arm();
    const send = (path: string, method: string, body?: string | null) => new Promise<number>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, `/grid-metadata/metadata/${path}`);
      xhr.onloadend = () => resolve(xhr.status);
      try { xhr.send(body); } catch (error) { reject(error); }
    });
    const rights = await send("target/usage-rights", "PUT", JSON.stringify({ data:{ creator:"new" } }));
    const derived = await send("target/metadata/set-from-usage-rights", "POST", null);
    let blocked = false;
    try { await send("other/usage-rights", "PUT", JSON.stringify({ data:{ creator:"new" } })); } catch { blocked = true; }
    return { control, rights, derived, blocked, writes:guard.stats.writes.map((entry: any) => ({status:entry.status, redirected:entry.redirected})),
      trips:guard.stats.trips, cleanup:guard.cleanup({ receiptsSettled:true }) };
  });
  expect(result).toEqual({ control:true, rights:200, derived:200, blocked:true,
    writes:[{status:200,redirected:false},{status:200,redirected:false}], trips:1, cleanup:{restored:true,pending:0} });
  expect(writes).toHaveLength(2);
});

test("mixed-edit XHR connection fence blocks an external redirect", async ({ page }) => {
  const fixtureUrl = `${origin}/__xhr-fence`;
  let external = 0;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route("https://example.invalid/**", route => { external++; return route.abort(); });
  await page.route(fixtureUrl, route => route.fulfill({ contentType:"text/html", body:"<!doctype html><title>XHR fence fixture</title>" }));
  await page.route("**/grid-metadata/metadata/target/usage-rights", route => route.fulfill({ status:307,
    headers:{ location:"https://example.invalid/redirected" }, body:"" }));
  await page.addInitScript({ path:resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(fixtureUrl);
  await page.addScriptTag({ path:resolve("exploration/experiments/mixed-edit-guard.js") });
  const result = await page.evaluate(async () => {
    const policy = document.createElement("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = "connect-src 'self'";
    document.head.append(policy);
    const blocked = new Promise<boolean>(resolve => {
      const timer = setTimeout(() => resolve(false), 2000);
      addEventListener("securitypolicyviolation", event => {
        if (event.effectiveDirective === "connect-src" && event.originalPolicy === policy.content &&
          (URL.parse(event.blockedURI)?.origin === "https://example.invalid" || event.blockedURI === `${location.origin}/grid-metadata/metadata/target/usage-rights`)) {
          clearTimeout(timer); resolve(true);
        }
      });
    });
    const guard = (window as any).__createMixedEditGuard({ origin:location.origin, metadataPrefix:"/grid-metadata", rightsIds:["target"],
      descriptionId:"control", rightsValue:{creator:"new"}, descriptionBefore:{}, xhrWrites:true });
    guard.install();
    const control = await guard.control();
    guard.arm();
    const status = await new Promise<number>(resolve => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", "/grid-metadata/metadata/target/usage-rights");
      xhr.onloadend = () => resolve(xhr.status);
      xhr.send(JSON.stringify({data:{creator:"new"}}));
    });
    return {control, status, blocked:await blocked, failed:guard.stats.failed, cleanup:guard.cleanup({receiptsSettled:true})};
  });
  expect(result).toEqual({control:true,status:0,blocked:true,failed:true,cleanup:{restored:true,pending:0}});
  expect(external).toBe(0);
});

for (const mode of ["held", "complete", "lean", "remove", "queued removal after add"] as const) test(`label pilot ${mode} write guard lifetime`, async ({ page }) => {
  const app = "https://kupua.media.local.dev-gutools.co.uk";
  const ids = ["a".repeat(40), "b".repeat(40)];
  const queuedRemoval = mode === "queued removal after add";
  const removal = mode === "remove" || queuedRemoval;
  let saved = false;
  let grantAllowed = true;
  let releaseWrite: (() => void) | undefined;
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (request.url() === `${app}/search`) return route.fulfill({ contentType: "text/html", body: `<!doctype html>
      <button aria-label="Add label">Add</button><button aria-label="Remove synthetic-label">Remove</button><script>
        const ids = ${JSON.stringify(ids)};
        const selection = { selectedIds: new Set(), clear() { this.selectedIds.clear(); }, add(values) { for (const value of values) this.selectedIds.add(value); } };
        window.__kupua_selection_store__ = { getState: () => selection };
        window.__kupua_store__ = { getState: () => ({ loading: false, dataSource: new (class ApiDataSource {})(), results: ids.map(id => ({id})) }) };
        const appTransport = window.fetch;
        const listeners = new Set();
        const saves = new Map();
        const intent = action => ({ fieldId: 'labels', action, value: 'synthetic-label', targetIds: [ids[0]] });
        if (${queuedRemoval}) saves.set(1, { id: 1, intent: intent('add'), state: 'finished', excluded: 0,
          items: [{imageId: ids[0], state: 'done', observation: 'observed'}] });
        const editor = { getState: () => ({ saves }), subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); } };
        const add = document.querySelector('button');
        add.__reactFiberFixture = { dependencies: { firstContext: { memoizedValue: editor } } };
        document.querySelector('[aria-label="Remove synthetic-label"]').__reactFiberFixture = add.__reactFiberFixture;
        add.onclick = () => { document.body.insertAdjacentHTML('beforeend', '<input aria-label="Add label"><button aria-label="Add label to images">Save</button>');
          document.querySelector('[aria-label="Add label to images"]').onclick = () => { void appTransport.call(window, '/grid-local-metadata/metadata/' + ids[0] + '/labels', { method: 'POST', body: JSON.stringify({data: ['synthetic-label']}) }).then(() => {
            const receipt = { id: 1, intent: intent('add'), state: 'finished', excluded: 0, items: [{imageId: ids[0], state: 'done', observation: 'observed'}] };
            for (const listener of listeners) listener({ saves: new Map([[1, receipt]]) });
          }).catch(() => {}); };
        };
        document.querySelector('[aria-label="Remove synthetic-label"]').onclick = () => {
          if (${queuedRemoval}) {
            saves.set(2, { id: 2, intent: intent('remove'), state: 'queued', excluded: 0, items: [] });
            for (const listener of listeners) listener({ saves });
            return;
          }
          void appTransport.call(window, '/grid-local-metadata/metadata/' + ids[0] + '/labels/synthetic-label', { method: 'DELETE' }).then(() => {
          const receipt = { id: 1, intent: { fieldId: 'labels', action: 'remove', value: 'synthetic-label', targetIds: [ids[0]] }, state: 'finished', excluded: 0, items: [{imageId: ids[0], state: 'done', observation: 'observed'}] };
          for (const listener of listeners) listener({ saves: new Map([[1, receipt]]) });
        }).catch(() => {}); };
      </script>` });
    if (url.pathname === "/api/images/mget") {
      const rows = ids.map(id => ({ links: grantAllowed ? [{ rel: "edits", href: `https://media-metadata.local.dev-gutools.co.uk/metadata/${id}` }] : [], data: { id, metadata: {}, usageRights: {}, userMetadata: { data: {
        metadata: { data: {} }, usageRights: { data: {} }, labels: { uri: `https://media-metadata.local.dev-gutools.co.uk/metadata/${id}/labels`, data: saved !== removal && id === ids[0] ? [{ data: "synthetic-label" }] : [] },
      } } } }));
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: rows }) });
    }
    if (url.pathname.includes("/labels") && (request.method() === "POST" || request.method() === "DELETE")) {
      if (mode === "held") await new Promise<void>(resolve => { releaseWrite = resolve; });
      saved = true;
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }
    return route.abort();
  });
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(`${app}/search`);
  await page.addScriptTag({ path: resolve("exploration/experiments/label-pilot-local.js") });
  if (mode === "complete") {
    grantAllowed = false;
    expect(await page.evaluate(() => (window as any).__labelPilot.stage({ start: 0, size: 1, control: 1 }))).toMatchObject({ ready: false, editLinks: false });
    grantAllowed = true;
  }
  expect(await page.evaluate(removal => (window as any).__labelPilot.stage({ start: 0, size: 1, control: 1, ...(removal && { remove: "synthetic-label" }) }), removal)).toMatchObject({ ready: true });
  if (mode === "complete") {
    grantAllowed = false;
    expect(await page.evaluate(() => (window as any).__labelPilot.prepare())).toMatchObject({ ready: false, editLinks: false });
    grantAllowed = true;
    expect(await page.evaluate(() => (window as any).__labelPilot.prepare())).toMatchObject({ ready: true, editLinks: true });
    await page.locator('input[aria-label="Add label"]').evaluate(input => { (input as HTMLInputElement).readOnly = true; });
    expect(await page.evaluate(() => (window as any).__labelPilot.prepare())).toMatchObject({ ready: false });
    await page.locator('input[aria-label="Add label"]').evaluate(input => { (input as HTMLInputElement).readOnly = false; });
    expect(await page.evaluate(() => (window as any).__labelPilot.prepare())).toMatchObject({ ready: true });
  }
  const result = await page.evaluate(mode => (window as any).__labelPilot.run("synthetic-label", { lean: mode === "lean" }), mode);
  if (mode === "held" || queuedRemoval) {
    if (queuedRemoval) {
      expect(result).toMatchObject({ admission: expect.any(Number), writes: [], settlement: null, receipt: null });
      expect(result.receiptObserved).toBeUndefined();
    }
    expect(result).toMatchObject({ unknownWrites: queuedRemoval ? 0 : 1, cleanup: false, cleanupBlocked: true });
    expect(await page.evaluate(async () => {
      try { await (window as any).__mixedFetchBridge.relay.call(window, "/__unexpected_write__", { method: "POST" }); } catch {}
      return (window as any).__labelPilot.result.trips;
    })).toBe(1);
    releaseWrite?.();
  } else {
    expect(result).toMatchObject({ unknownWrites: 0, cleanup: true, receipt: { excluded: 0 } });
    if (mode === "lean") {
      expect(result).toMatchObject({ verifier: [], verifierComplete: true,
        finalVerification: { exactMembership: true, matched: 1, untouched: 1, preserved: 2 } });
    } else {
      expect(result.verifier.some((sample: { matched: number; untouched: number }) => sample.matched === 1 && sample.untouched === 1)).toBe(true);
    }
    expect(await page.evaluate(() => (window as any).__labelPilot.check("synthetic-label"))).toMatchObject({ exactMembership: true, matched: 1, untouched: 1, preserved: 2 });
  }
});

for (const [client, action, scenario] of [["kupua", "append", "success"], ["kupua", "overwrite", "success"], ["kahuna", "append", "success"], ["kahuna", "overwrite", "success"], ["kupua", "append", "wrong payload"], ["kupua", "append", "queued successor"], ["kahuna", "append", "partial event"], ["hosted", "overwrite", "large"], ["kahuna", "overwrite", "large"]] as const) {
  test(`description pilot ${client} mixed batch ${action} ${scenario}`, async ({ page }) => {
    const app = client === "kupua" ? "https://kupua.media.local.dev-gutools.co.uk" : "https://media.local.dev-gutools.co.uk";
    const api = client === "kupua" ? `${app}/api` : "https://api.media.local.dev-gutools.co.uk";
    const metadata = client === "kupua" ? `${app}/grid-local-metadata` : "https://media-metadata.local.dev-gutools.co.uk";
    const size = scenario === "large" ? 500 : 10;
    const rangeOffset = scenario === "large" ? 5025 : 0;
    const hoverEdit = client === "kahuna" && scenario === "large";
    const ids = Array.from({ length: size + 1 }, (_, index) => (index + 1).toString(16).padStart(40, "0"));
    const descriptions = new Map(ids.map((id, index) => [id, `Caption ${index}`]));
    const writes: string[] = [];
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      const headers = { "access-control-allow-origin": app, "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "content-type" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.url() === `${app}/search`) return route.fulfill({ contentType: "text/html", body: `<!doctype html>
        <ul>${ids.map(id => `<li><input type="checkbox" ng-click="ctrl.select(image)"><ui-preview-image data-id="${id}"></ui-preview-image></li>`).join("")}</ul>
        <ui-view></ui-view><div data-cy="metadata-description">Description<button aria-label="Edit Description" data-cy="it-edit-description-button">Edit</button><form name="descriptionEditForm"></form></div>
        ${hoverEdit ? `<style>[data-cy="metadata-description"]:not(:hover)>button { display: none }</style>` : ""}
        <script>
          const ids = ${JSON.stringify(ids)}, client = '${client}', scenario = '${scenario}';
          const selected = new Set(), listeners = new Set(), rootListeners = new Map();
          const selection = { selectedIds: selected, clear() { selected.clear(); }, add(values) { for (const id of values) selected.add(id); } };
          window.__kupua_selection_store__ = { getState: () => selection };
          window.__kupua_store__ = { getState: () => ({ loading: false, dataSource: new (class ApiDataSource {})(), results: ids.map(id => ({id})) }) };
          const root = { $on(name, fn) { rootListeners.set(name, fn); return () => rootListeners.delete(name); }, emit(name, data) { rootListeners.get(name)?.(null, data); } };
          const imagesAll = []; ids.forEach((id,index) => { imagesAll[${rangeOffset}+index] = {data:{id}}; });
          const results = { imagesAll, loadRange() {}, get selectedImages() { return imagesAll.filter(image => selected.has(image.data.id)); },
            select(image) { selected.add(image.data.id); }, deselect(image) { selected.delete(image.data.id); } };
          if (client !== 'hosted') window.angular = { element(node) { return { data: () => ({$ngControllerController:results}), controller: () => ({ image: { data: { id: node.dataset.id } } }), injector: () => ({ get: () => root }) }; } };
          else { window.__KUPUA_CONFIG__ = {mediaApiUri:'${api}'}; window.fetch = (...args) => window.__mixedFetchBridge.relay.apply(window, args); }
          for (const box of document.querySelectorAll('input')) box.onclick = () => { const id = box.nextElementSibling.dataset.id; box.checked ? selected.add(id) : selected.delete(id); box.setAttribute('ng-click', box.checked ? 'ctrl.deselect(image)' : 'ctrl.select(image)'); };
          const saves = new Map();
          if (scenario === 'queued successor') saves.set(6, { id: 6, intent: { fieldId: 'metadata_description', action: 'append', value: 'synthetic-suffix', targetIds: ids.slice(0,10) }, state: 'finished', excluded: 0, items: ids.slice(0,10).map(imageId => ({imageId, state: 'done', observation: 'observed'})) });
          const editor = { getState: () => ({ saves }), subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); } };
          const edit = document.querySelector('[aria-label="Edit Description"]');
          edit.__reactFiberFixture = { dependencies: { firstContext: { memoizedValue: editor } } };
          edit.onclick = () => { const form = document.querySelector('form'); form.innerHTML = '<textarea aria-label="Description"></textarea><fieldset aria-label="Description change"><label><input id="description-overwrite" type="radio" name="description-change" value="overwrite" checked>Overwrite</label><label><input id="description-append" type="radio" name="description-change" value="append">Add after</label></fieldset><button type="submit" aria-label="Commit Description">Save</button>';
            form.onsubmit = event => { event.preventDefault(); const value = form.querySelector('textarea').value; const action = form.querySelector('input:checked').value; const targets = [...selected];
              if (scenario === 'queued successor') { saves.set(7, { id: 7, intent: {fieldId: 'metadata_description', action, value, targetIds: targets}, state: 'queued', excluded: 0, items: [] }); for (const fn of listeners) fn({saves}); return; }
              const done = ids => { const receipt = { id: 7, intent: { fieldId: 'metadata_description', action, value, targetIds: targets }, state: 'finished', excluded: 0, items: targets.map(imageId => ({imageId, state: 'done', observation: 'observed'})) };
                for (const fn of listeners) fn({ saves: new Map([[7, receipt]]) }); root.emit('images-updated', scenario === 'partial event' ? ids.slice(0,-1) : ids); };
              if (client !== 'kahuna') Promise.all(targets.map(id => fetch('${metadata}/metadata/' + id + '/metadata', { method: 'PUT', body: JSON.stringify({ data: { description: action === 'append' ? 'Caption ' + ids.indexOf(id) + ' ' + value + (scenario === 'wrong payload' && id === targets[0] ? '-wrong' : '') : value, credit: 'Keep' } }) }))).then(() => done(targets.map(id => ({data: {id, metadata: {description: action === 'append' ? 'Caption ' + ids.indexOf(id) + ' ' + value : value}}})))).catch(() => {});
              else Promise.all(targets.map(id => new Promise(resolve => { const xhr = new XMLHttpRequest(); xhr.open('PUT', '${metadata}/metadata/' + id + '/metadata'); xhr.onloadend = resolve; xhr.send(JSON.stringify({ data: { description: action === 'append' ? 'Caption ' + ids.indexOf(id) + ' ' + value : value, credit: 'Keep' } })); }))).then(() => done(targets.map(id => ({data: {id, metadata: {description: action === 'append' ? 'Caption ' + ids.indexOf(id) + ' ' + value : value}}}))));
            };
          };
        </script>` });
      if (request.method() === "GET" && request.url().startsWith(`${api}/images?`)) {
        const offset = Number(url.searchParams.get("offset")) - rangeOffset, length = Number(url.searchParams.get("length"));
        return route.fulfill({ headers, json: { data: ids.slice(offset, offset + length).map(id => ({ data: { id } })) } });
      }
      if (request.url() === `${api}/images/mget`) {
        const requested = request.postDataJSON().ids as string[];
        const rows = requested.map(id => ({ links: [{ rel: "edits", href: `https://media-metadata.local.dev-gutools.co.uk/metadata/${id}` }], data: { id, metadata: { description: descriptions.get(id), credit: "Keep" }, originalMetadata: {}, usageRights: {}, userMetadata: { data: {
          metadata: { uri: `https://media-metadata.local.dev-gutools.co.uk/metadata/${id}/metadata`, data: { description: descriptions.get(id), credit: "Keep" } }, labels: { data: [] }, usageRights: { data: {} },
        } } } }));
        return route.fulfill({ headers, contentType: "application/json", body: JSON.stringify({ data: rows }) });
      }
      const match = /\/metadata\/([a-f0-9]{40})(?:\/metadata)?$/.exec(url.pathname);
      if (match && request.method() === "GET") return route.fulfill({ headers, contentType: "application/json", body: JSON.stringify({ data: { metadata: { uri: `https://media-metadata.local.dev-gutools.co.uk/metadata/${match[1]}/metadata`, data: { description: descriptions.get(match[1]), credit: "Keep" } } } }) });
      if (match && request.method() === "PUT") { writes.push(match[1]); descriptions.set(match[1], request.postDataJSON().data.description); return route.fulfill({ headers, status: 200, contentType: "application/json", body: "{}" }); }
      return route.abort();
    });
    await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
    await page.goto(`${app}/search`);
    await page.addScriptTag({ path: resolve("exploration/experiments/label-pilot-local.js") });
    const staged = await page.evaluate(({ action, size, rangeOffset }) => size === 500
      ? (window as any).__labelPilot.stageEditRange({ offset: rangeOffset, size, field: "description", action })
      : (window as any).__labelPilot.stage({ start: 0, size, control: size, field: "description", action }), { action, size, rangeOffset });
    if (hoverEdit) {
      expect(staged).toMatchObject({ ready: false, next: "hover-description" });
      expect(writes).toHaveLength(0);
      await page.locator(staged.hoverSelector).hover();
      expect(await page.evaluate(() => (window as any).__labelPilot.prepare())).toMatchObject({ ready: true });
    } else expect(staged).toMatchObject({ ready: true });
    const result = await page.evaluate(() => (window as any).__labelPilot.run("synthetic-suffix"));
    if (scenario === "success" || scenario === "large") {
      expect(result).toMatchObject({ unknownWrites: 0, cleanup: true, trips: 0 });
      expect(new Set(writes).size).toBe(size);
      expect(writes).toHaveLength(size);
      expect(await page.evaluate(() => (window as any).__labelPilot.check("synthetic-suffix"))).toMatchObject({ exactMembership: true, matched: size, untouched: 1, preserved: size + 1 });
    } else {
      expect(result).toMatchObject({ cleanup: false, cleanupBlocked: true, settlement: null });
      expect(writes).toHaveLength(scenario === "partial event" ? 10 : 0);
      if (scenario === "wrong payload") expect(result.trips).toBeGreaterThan(0);
      else if (scenario === "queued successor") expect(result).toMatchObject({ admission: expect.any(Number), trips: 0, writes: [] });
      else expect(result).toMatchObject({ trips: 0, unknownWrites: 0 });
    }
  });
}

for (const [client, component, scenario] of [
  ["kupua", "city", "success"], ["kahuna", "city", "success"], ["kupua", "country", "success"], ["hosted", "city", "success"],
  ["hosted", "city", "shadow opportunity"], ["hosted", "city", "shadow too few"],
  ["hosted", "city", "wrong target"],
  ["kupua", "city", "guard"], ["kahuna", "city", "guard"], ["kupua", "city", "queued successor"],
  ["kahuna", "city", "malformed nested"], ["kahuna", "city", "changed nested"], ["kahuna", "city", "extra nested"],
  ["kahuna", "city", "inherited country"], ["kahuna", "city", "wrong target"], ["kahuna", "city", "revoked grant"],
  ["kahuna", "city", "pending"], ["kupua", "city", "uncertain"], ["kahuna", "city", "ten targets"],
  ["kahuna", "city", "101 targets"], ["kahuna", "city", "101 virtualized"], ["kupua", "city", "101 virtualized"],
  ["kahuna", "city", "101 wrong target"],
  ["kupua", "city", "distant singleton"],
  ["kahuna", "city", "501 virtualized"],
  ["kupua", "city", "500 virtualized"],
  ["kahuna", "city", "501 missing chunk"], ["kahuna", "city", "501 late wrong target"],
  ["kahuna", "city", "501 held"],
  ["kupua", "city", "500 shifted virtualized"], ["kahuna", "city", "500 shifted virtualized"],
  ["kupua", "city", "changed offset"], ["kupua", "city", "changed order"],
  ["kupua", "city", "mixed inherited"], ["kahuna", "city", "mixed inherited"],
  ["kupua", "city", "verifier failed"],
] as const) {
  test(`location pilot ${client} ${component} preserves other fields${scenario === "success" ? "" : ` ${scenario}`}`, async ({ page }) => {
    const wrong = scenario === "guard", queued = scenario === "queued successor";
    const hoverEdit = client === "kahuna" && scenario === "success";
    const app = client === "kupua" ? "https://kupua.media.local.dev-gutools.co.uk" : "https://media.local.dev-gutools.co.uk";
    const api = client === "kupua" ? `${app}/api` : "https://api.media.local.dev-gutools.co.uk";
    const metadata = client === "kupua" ? `${app}/grid-local-metadata` : "https://media-metadata.local.dev-gutools.co.uk";
    const size = scenario.startsWith("501 ") ? 501 : scenario.startsWith("500 ") ? 500 : scenario.startsWith("101 ") ? 101 : scenario === "ten targets" ? 10 : scenario === "mixed inherited" ? 2 : 1;
    const ids = Array.from({length: scenario === "distant singleton" ? 35 : size + 1}, (_, index) => (index + 1).toString(16).padStart(40, "0"));
    const values = new Map(ids.map((id, index) => [id, {city: scenario === "mixed inherited" && index === 1 ? "Other city" : "Old city", country: "Existing country"}]));
    const credit = (id: string) => size > 1 ? `Keep ${ids.indexOf(id)}` : "Keep";
    let grant = true;
    let releaseWrite: () => void = () => {};
    let writes = 0, normalPostWriteReads = 0, timedById = 0, appFinished = false;
    const writtenIds: string[] = [];
    let maxMget = 0;
    let mgetInFlight = 0, maxMgetInFlight = 0;
    const raw = (id: string) => {
      const effective = values.get(id)!;
      return scenario === "inherited country" || scenario === "mixed inherited" ? {city: effective.city, credit: credit(id)} : {...effective, credit: credit(id)};
    };
    const row = (id: string, full: boolean) => ({
      links: grant ? [{rel: "edits", href: `https://media-metadata.local.dev-gutools.co.uk/metadata/${id}`}] : [],
      data: {id, metadata: {country: "Existing country", ...raw(id)},
        ...(full && {originalMetadata: {city: "Original city", country: "Existing country"}}),
        usageRights: {category: "Fixture"}, userMetadata: {data: {
          metadata: {uri: `https://media-metadata.local.dev-gutools.co.uk/metadata/${id}/metadata`, data: raw(id)},
          labels: {data: []}, usageRights: {data: {}},
        }}},
    });
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      const headers = { "access-control-allow-origin": app, "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "content-type" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.url() === `${app}/search`) return route.fulfill({ contentType: "text/html", body: `<!doctype html>
        <ui-view></ui-view><ul role="region">${(scenario.endsWith("virtualized") ? ids.slice(0, 32) : ids).map(id => `<li data-image-id="${id}"><input type="checkbox" ng-click="ctrl.select(image)"><ui-preview-image data-id="${id}"></ui-preview-image></li>`).join("")}</ul>
        ${hoverEdit ? `<style>.fixture-location:not(:hover) button {display:none}</style><dl><dd class="fixture-location">Location` : ""}
        <button aria-label="Edit Location" data-cy="it-edit-loc-button">Edit</button>${hoverEdit ? "</dd></dl>" : ""}<form name="locationEditForm"></form>
        <script>
          const ids = ${JSON.stringify(ids)}, selected = new Set(), listeners = new Set(), rootListeners = new Map();
          const selection = { selectedIds: selected, clear() { selected.clear(); }, add(values) { for (const id of values) selected.add(id); } };
          window.__kupua_selection_store__ = { getState: () => selection };
          let bufferOffset = ${scenario.includes("shifted") ? 200 : 0};
          const results = ids.map(id => ({id}));
          window.__changeFixtureOffset = () => { bufferOffset++; };
          window.__changeFixtureOrder = () => { results.reverse(); };
          if ('${client}' !== 'hosted') window.__kupua_store__ = { getState: () => ({ loading: false, bufferOffset, dataSource: new (class ApiDataSource {})(), results }) };
          const root = { $on(name, fn) { rootListeners.set(name, fn); return () => rootListeners.delete(name); }, emit(name, data) { rootListeners.get(name)?.(null, data); } };
          const images = ids.map(id => ({uri: '/images/' + id, data: {id}}));
          const prefix = Array.from({length: ${scenario.includes("shifted") ? 200 : 0}}, (_, index) => ({uri: '/prefix/' + index, data: {id: (index + 10000).toString(16).padStart(40, '0')}}));
          const resultsCtrl = {imagesAll: [...prefix, ...images], loadRange() {}, select(image) { selected.add(image.data.id); }, deselect(image) { selected.delete(image.data.id); },
            get selectedImages() { return images.filter(image => selected.has(image.data.id)); }};
          if ('${client}' === 'hosted') window.__KUPUA_CONFIG__ = {mediaApiUri: '${api}'};
          else window.angular = { element(node) { return { controller: () => ({ image: { data: { id: node.dataset.id } } }), injector: () => ({get: () => root}),
            data: () => ${scenario.endsWith("virtualized")} && node.tagName === 'UI-VIEW' ? {$ngControllerController: resultsCtrl} : {} }; } };
          for (const box of document.querySelectorAll('input')) box.onclick = () => { box.checked ? selected.add(box.nextElementSibling.dataset.id) : selected.delete(box.nextElementSibling.dataset.id); box.setAttribute('ng-click', box.checked ? 'ctrl.deselect(image)' : 'ctrl.select(image)'); };
          const saves = new Map();
          if (${queued}) saves.set(1, {id: 1, intent: {fieldId: 'location', action: 'overwrite', value: {city: 'New city'}, targetIds: [ids[0]]}, state: 'finished', excluded: 0, items: [{imageId: ids[0], state: 'done', observation: 'observed'}]});
          const editor = { getState: () => ({ saves }), subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); } };
          const edit = document.querySelector('[aria-label="Edit Location"]');
          edit.__reactFiberFixture = { dependencies: { firstContext: { memoizedValue: editor } } };
          edit.onclick = () => { const form = document.querySelector('form'); form.innerHTML = '<input id="fixture-city" name="city" value="${scenario === "mixed inherited" ? "" : "Old city"}"><input id="fixture-country" name="country" value="Existing country"><button type="submit" aria-label="Commit Location">Save</button>';
            form.onsubmit = event => { event.preventDefault(); const component = '${component}', value = form.querySelector('[name=' + component + ']').value, target = ${scenario === "wrong target"} ? ids[1] : [...selected][0];
              if (${queued}) { saves.set(2, {id: 2, intent: {fieldId: 'location', action: 'overwrite', value: {[component]: value}, targetIds: [target]}, state: 'queued', excluded: 0, items: []}); for (const fn of listeners) fn({saves}); return; }
              if (${size} > 1) {
                const targets = [...selected];
                if (${scenario === "101 wrong target"}) targets[0] = ids[101];
                if (${scenario === "501 late wrong target"}) targets[targets.length - 1] = ids[501];
                Promise.all(targets.map(id => {
                  const data = {city: value, ...(${scenario === "mixed inherited" && client === "kupua"} ? {} : {country: 'Existing country'}), credit: 'Keep ' + ids.indexOf(id)};
                  if ('${client}' === 'kupua') return fetch('/grid-local-metadata/metadata/' + id + '/metadata', {method: 'PUT', body: JSON.stringify({data})});
                  return new Promise(resolve => {
                    const xhr = new XMLHttpRequest(); xhr.open('PUT', '${metadata}/metadata/' + id + '/metadata'); xhr.onloadend = resolve;
                    xhr.send(JSON.stringify({data: {...data, location: {city: value, country: 'Existing country'}}}));
                  });
                })).then(() => {
                  const receipt = {id: 2, intent: {fieldId: 'location', action: 'overwrite', value: {city: value}, targetIds: targets}, state: 'finished', excluded: 0, items: targets.map(imageId => ({imageId, state: 'done', observation: 'observed'}))};
                  saves.set(2, receipt); for (const fn of listeners) fn({saves});
                  root.emit('images-updated', targets.map(id => ({data: {id, metadata: {city: value}}})));
                });
                return;
              }
              const body = {data: {[component]: value, ...(${wrong} ? {state: '', credit: 'Changed', location: {city: value}, usageInstructions: 'fixture', domainMetadata: {fixture: {field: 'value'}}} : component === 'city' ? {country: 'Existing country', credit: 'Keep', ...('${client}' === 'kahuna' ? {location: {city: value, country: 'Existing country'}} : {})} : {city: 'Old city', credit: 'Keep'})}};
              if (${scenario === "malformed nested"}) body.data.location = [body.data.location];
              if (${scenario === "changed nested"}) body.data.location.city = 'Different city';
              if (${scenario === "extra nested"}) body.data.location.credit = 'Keep';
              const done = () => { const receipt = { id: 1, intent: {fieldId: 'location', action: 'overwrite', value: {[component]: value}, targetIds: [target]}, state: 'finished', excluded: 0, items: [{imageId: target, state: 'done', observation: 'observed'}] };
                for (const fn of listeners) fn({saves: new Map([[1, receipt]])}); root.emit('images-updated', [{data: {id: target, metadata: {[component]: value}}}]); };
              if ('${client}' !== 'kahuna') void fetch('${metadata}/metadata/' + target + '/metadata', {method: 'PUT', body: JSON.stringify(body)}).then(async () => {
                if ('${client}' === 'hosted' && ['success','shadow opportunity','shadow too few'].includes('${scenario}')) {
                  const count = '${scenario}' === 'shadow opportunity' ? 4 : 1;
                  for (let index = 0; index < count; index++) await (await fetch('${api}/images/mget', {method: 'POST', body: JSON.stringify({ids: [target]})})).json();
                }
                done();
              }).catch(() => {});
              else { const xhr = new XMLHttpRequest(); xhr.open('PUT', '${metadata}/metadata/' + target + '/metadata'); xhr.onloadend = done; xhr.send(JSON.stringify(body)); }
            };
          };
        </script>` });
      if (request.url() === `${api}/images/mget`) {
        const requested = request.postDataJSON().ids as string[];
        if (writes && !appFinished && scenario.startsWith("shadow")) normalPostWriteReads++;
        maxMget = Math.max(maxMget, requested.length);
        if (requested.length > 200) return route.fulfill({headers, status: 413, json: {}});
        if (scenario === "verifier failed" && writes > 0) return route.fulfill({headers, status: 503, json: {}});
        mgetInFlight++;
        maxMgetInFlight = Math.max(maxMgetInFlight, mgetInFlight);
        if (scenario === "501 virtualized" && writes > 0) await new Promise(resolve => setTimeout(resolve, 2000));
        const returned = scenario === "501 missing chunk" && requested.includes(ids[200]) ? requested.slice(1) : requested;
        try { return await route.fulfill({headers, json: {data: returned.map(id => {
          const value = row(id, false);
          if (scenario === "shadow opportunity" && writes && !appFinished && normalPostWriteReads <= 3 && id === ids[0]) {
            value.data.metadata.city = "Old city";
            value.data.userMetadata.data.metadata.data.city = "Old city";
          }
          return value;
        })}}); }
        finally { mgetInFlight--; }
      }
      const image = ids.find(id => request.url() === `${api}/images/${id}`);
      if (image) {
        if (writes && !appFinished && scenario.startsWith("shadow")) timedById++;
        return scenario === "verifier failed" && writes > 0 ? route.fulfill({headers, status: 503, json: {}}) :
        route.fulfill({headers, json: row(image, true)});
      }
      const match = /\/metadata\/([a-f0-9]{40})(?:\/metadata)?$/.exec(url.pathname);
      if (match && request.method() === "GET") return route.fulfill({headers, json: {data: {metadata: row(match[1], true).data.userMetadata.data.metadata}}});
      if (match && request.method() === "PUT") {
        writes++;
        writtenIds.push(match[1]);
        if (scenario === "pending" || scenario === "501 held" && match[1] === ids[500]) await new Promise<void>(resolve => { releaseWrite = resolve; });
        if (scenario === "uncertain") return route.fulfill({headers, status: 503, json: {}});
        values.get(match[1])![component] = request.postDataJSON().data[component];
        return route.fulfill({headers, status: 200, json: {}});
      }
      return route.abort();
    });
    await page.addInitScript({path: resolve("exploration/experiments/mixed-fetch-bootstrap.js")});
    await page.goto(`${app}/search`);
    await page.addScriptTag({path: resolve("exploration/experiments/label-pilot-local.js")});
    const start = scenario === "distant singleton" ? 33 : 0;
    const control = scenario === "distant singleton" ? 34 : size;
    const offset = scenario.includes("shifted") ? 200 : 0;
    const staged = await page.evaluate(({component, size, start, control, offset}) => (window as any).__labelPilot.stage({start, size, control, offset, field: "location", component}).catch((error: Error) => ({error: error.message})), {component, size, start, control, offset});
    if (scenario === "501 missing chunk") {
      expect(staged).toEqual({error: "Verifier membership mismatch"});
      expect(writes).toBe(0);
      return;
    }
    if (hoverEdit) {
      expect(staged).toMatchObject({ready: false, next: "hover-location"});
      await page.locator(staged.hoverSelector).hover();
      await expect(page.getByRole("button", {name: "Edit Location", exact: true})).toBeVisible();
      expect(await page.evaluate(() => (window as any).__labelPilot.prepare())).toMatchObject({ready: true});
    } else expect(staged).toMatchObject({ready: true});
    if (scenario === "revoked grant") grant = false;
    if (scenario === "changed offset") await page.evaluate(() => (window as any).__changeFixtureOffset());
    if (scenario === "changed order") await page.evaluate(() => (window as any).__changeFixtureOrder());
    const value = component === "city" ? "New city" : "New country";
    const maxMs = ["pending", "queued successor", "501 held"].includes(scenario) ? 1500 : undefined;
    const lean = ["success", "pending", "verifier failed", "shadow opportunity", "shadow too few"].includes(scenario);
    const traceLocation = client === "hosted" && (scenario === "success" || scenario.startsWith("shadow"));
    const result = await page.evaluate(({value, maxMs, lean, traceLocation, shadowCity}) => (window as any).__labelPilot.run(value, {maxMs, lean, traceLocation, shadowCity}),
      {value, maxMs, lean, traceLocation, shadowCity:scenario.startsWith("shadow")});
    appFinished = true;
    if (scenario === "success" || scenario.startsWith("shadow") || scenario === "ten targets" || scenario === "101 targets" || scenario.endsWith("virtualized") || scenario === "distant singleton" || scenario === "mixed inherited" && client === "kupua") {
      expect(result).toMatchObject({cleanup: true, unknownWrites: 0, trips: 0});
      expect(result.writes).toHaveLength(size);
      expect(result.overflow).not.toBe(true);
      expect(maxMget).toBeLessThanOrEqual(200);
      if (scenario === "501 virtualized") {
        expect(maxMgetInFlight).toBe(1);
        expect(result.verifier.some((sample: {skipped?: boolean}) => sample.skipped)).toBe(true);
      }
      const expected = {exactMembership: true, matched: size, untouched: 1, preserved: size + 1, originals: size + 1, owning: size + 1};
      if (lean) {
        expect(result).toMatchObject({verifier: [], verifierComplete: true, finalVerification: expected,
          phasesMs: { preparation: expect.any(Number), app: expect.any(Number), verification: expect.any(Number), total: expect.any(Number) }});
        if (traceLocation && scenario === "success") expect(result.reads).toEqual([expect.objectContaining({kind: "mget", bodyMatch: true, replacementMatch: true, jsonReady: expect.any(Number)})]);
        if (scenario === "shadow opportunity") {
          expect(normalPostWriteReads).toBe(4);
          expect(result.shadowCity).toMatchObject({ ordinal:3, pairedBodyMatch:false, pairedReplacementMatch:false, identity:true,
            fieldMatch:true, replacementMatch:true, preserved:true, originals:true, authority:true });
          expect(timedById - 2).toBe(1);
        }
        if (scenario === "shadow too few") {
          expect(normalPostWriteReads).toBe(1);
          expect(result.shadowCity).toMatchObject({ launched:false });
          expect(timedById - 2).toBe(0);
        }
      } else expect(await page.evaluate(value => (window as any).__labelPilot.check(value), value)).toMatchObject(expected);
    } else if (scenario === "changed offset" || scenario === "changed order") {
      expect(result).toEqual({refused: true});
    } else if (scenario === "revoked grant") {
      expect(result).toMatchObject({refused: true, reason: "Location baseline or edit grant changed"});
    } else {
      expect(result).toMatchObject({cleanup: false, cleanupBlocked: true});
      if (scenario === "pending") expect(result).toMatchObject({settlement: null, unknownWrites: 1, trips: 0,
        verifier: [], verifierComplete: false, phasesMs: {verification: null}});
      else if (scenario === "501 held") expect(result).toMatchObject({settlement: null, unknownWrites: 1, trips: 0});
      else if (scenario === "verifier failed") expect(result).toMatchObject({unknownWrites: 0, verifier: [], verifierComplete: false, verifierFailed: true});
      else if (scenario === "uncertain") expect(result).toMatchObject({writes: [{status: 503}], trips: 0});
      else if (scenario === "101 wrong target" || scenario === "501 late wrong target" || scenario === "mixed inherited") { expect(result.settlement).toBeNull(); expect(result.trips).toBeGreaterThan(0); }
      else expect(result).toMatchObject({settlement: null, trips: queued ? 0 : 1});
      if (wrong) expect(result.locationDifference).toEqual({missing: ["country"], extra: ["nested-location", "response-only", "state", "structured"], changed: ["recognized-scalar"]});
    }
    releaseWrite();
    if (scenario === "501 late wrong target") {
      await expect.poll(() => writes, {timeout: 15_000}).toBe(500);
      expect(new Set(writtenIds)).toEqual(new Set(ids.slice(0, 500)));
      expect(writtenIds).not.toContain(ids[501]);
    } else expect(writes).toBe(["success", "shadow opportunity", "shadow too few", "pending", "uncertain", "ten targets", "101 targets", "101 virtualized", "500 virtualized", "500 shifted virtualized", "501 virtualized", "501 held", "distant singleton", "verifier failed"].includes(scenario) || scenario === "mixed inherited" && client === "kupua" ? size : 0);
  });
}

for (const peerCount of [1, 100]) test(`Keywords Form recorder verifies setup, source and ${peerCount} peers separately`, async ({ page }) => {
  const ids = Array.from({length: peerCount + 2}, (_, index) => (index + 1).toString(16).padStart(40, "0"));
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.addInitScript({path: resolve("exploration/experiments/mixed-fetch-bootstrap.js")});
  await page.addInitScript(() => {
    localStorage.setItem("kupua-allow-editing", "true");
    localStorage.setItem("kupua-allow-uploads", "true");
  });
  const setup = await page.request.post(`${origin}/__upload-control`, {data: {reset: true, editing: true, multiple: true,
    visible: true, searchable: true, members: ids.map((id, index) => ({id, name: `fixture-${index}.jpg`}))}});
  expect(setup.ok()).toBe(true);
  for (const id of ids) expect((await page.request.put(`${origin}/grid-metadata/metadata/${id}/metadata`, {data: {data: {credit: "Fixture"}}})).ok()).toBe(true);
  await page.goto(`${origin}/__readback?density=table`);
  await new KupuaHelpers(page).waitForResults();
  await page.evaluate(async ids => {
    const contextPath = "/src/lib/browsing-context.tsx", routerPath = "/src/router.ts", layoutPath = "/src/stores/upload-layout-store.ts";
    const membership = (await import(contextPath)).uploadBatchMembership;
    membership.getState().set("local-keyword-fixture", ids.slice(0, -1), undefined, true);
    (window as any).__keywordFixture = {membership, ids};
    (await import(layoutPath)).useUploadLayoutStore.getState().followBatch("local-keyword-fixture");
    await (await import(routerPath)).router.navigate({to: "/upload", search: {batch: "local-keyword-fixture"}});
  }, ids);
  const source = page.locator(`[data-measured-cell][data-image-id="${ids[0]}"]`);
  await expect(source.getByRole("button", {name: "Add keyword", exact: true})).toBeEnabled();
  await page.addScriptTag({path: resolve("exploration/experiments/mixed-edit-guard.js")});
  await page.addScriptTag({path: resolve("exploration/experiments/keywords-form-local.js")});
  await page.evaluate(() => {
    const {membership, ids} = (window as any).__keywordFixture;
    (window as any).__createKeywordFormRecorder({key: "local-keyword-fixture", sourceId: ids[0], peerIds: ids.slice(1, -1), controlId: ids.at(-1), membership});
  });
  const check = (result: any, writes: number) => {
    expect(result).toMatchObject({valid: true, writes, status200: writes, verified: ids.length, expected: ids.length, trips: 0, unknown: 0,
      cleanup: {restored: true, pending: 0}});
    expect(result.peakWrites).toBeGreaterThan(0);
    expect(result.peakRequests).toBeGreaterThan(0);
  };
  check(await page.evaluate(() => (window as any).__keywordFormLocal.run({phase: "setup", token: "PeerOnly"})), peerCount);
  let acknowledged = false, releaseRead!: () => void, markHeld!: () => void;
  const held = new Promise<void>(resolve => { markHeld = resolve; });
  const release = new Promise<void>(resolve => { releaseRead = resolve; });
  const writesPath = "**/grid-metadata/metadata/*/metadata", readsPath = "**/api/images/mget";
  await page.route(writesPath, async route => {
    if (route.request().method() === "PUT" && new URL(route.request().url()).pathname.includes(ids[0])) {
      const response = await route.fetch();
      acknowledged = response.ok();
      return route.fulfill({response});
    }
    return route.continue();
  });
  let heldOnce = false;
  await page.route(readsPath, async route => {
    if (acknowledged && !heldOnce && route.request().postDataJSON()?.ids?.includes(ids[0])) {
      heldOnce = true;
      markHeld();
      await release;
    }
    return route.continue();
  });
  try {
    const sourceRun = page.evaluate(() => (window as any).__keywordFormLocal.run({phase: "source", token: "SourceOne"}));
    await held;
    const arrow = source.locator('[data-measured-field="keywords"] .metadata-batch-tool > button');
    await expect(source).toBeVisible();
    await expect(source.getByRole("button", {name: "Remove SourceOne", exact: true})).toBeDisabled();
    expect(await arrow.evaluateAll(nodes => nodes.every(node => (node as HTMLButtonElement).disabled || !node.getAttribute("aria-label")?.startsWith("Add keywords to ")))).toBe(true);
    const state = await (await page.request.get(`${origin}/__upload-control`)).json();
    expect(state.metadataWrites.filter((write: {id: string; data: {keywords?: string[]}}) => ids.slice(1, -1).includes(write.id) && write.data.keywords?.includes("SourceOne"))).toHaveLength(0);
    releaseRead();
    const result = await sourceRun;
    check(result, 1);
    expect(result.arrowReady).toEqual(expect.any(Number));
  } finally {
    releaseRead();
    await page.unroute(writesPath);
    await page.unroute(readsPath);
  }
  check(await page.evaluate(() => (window as any).__keywordFormLocal.run({phase: "peers", token: "SourceOne", peerOnly: "PeerOnly"})), peerCount);
  if (peerCount !== 1) return;
  check(await page.evaluate(() => (window as any).__keywordFormLocal.run({phase: "source", token: "SourceTwo"})), 1);
  let releaseWrite!: () => void, markWriteHeld!: (body: string) => void;
  const writeHeld = new Promise<string>(resolve => { markWriteHeld = resolve; });
  const releasePendingWrite = new Promise<void>(resolve => { releaseWrite = resolve; });
  await page.route(writesPath, async route => {
    if (route.request().method() === "PUT" && new URL(route.request().url()).pathname.includes(ids[1])) {
      markWriteHeld(route.request().postData()!);
      await releasePendingWrite;
    }
    await route.continue();
  });
  try {
    const peerRun = page.evaluate(() => (window as any).__keywordFormLocal.run({phase: "peers", token: "SourceTwo", peerOnly: "PeerOnly"}));
    const body = await writeHeld;
    expect(await page.evaluate(async ({id, body}) => {
      try { await (window as any).__mixedFetchBridge.relay(`/grid-metadata/metadata/${id}/metadata`, {method: "PUT", body}); return false; }
      catch { return true; }
    }, {id: ids[1], body})).toBe(true);
    expect(await peerRun).toMatchObject({valid: false, trips: 1, unknown: 1});
    expect(await page.evaluate(() => !!(window as any).__mixedFetchBridge.dispatch)).toBe(true);
  } finally {
    releaseWrite();
    await page.unroute(writesPath);
  }
});

test("Rights Form source and peer arrow preserve exact recipients", async ({ page }) => {
  const ids = Array.from({length:12}, (_, index) => (index + 1).toString(16).padStart(40, "0"));
  const value = {category:"publisher-photography",creator:"Synthetic creator",publication:"Daily"};
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.addInitScript({path:resolve("exploration/experiments/mixed-fetch-bootstrap.js")});
  await page.addInitScript(() => { localStorage.setItem("kupua-allow-editing", "true"); localStorage.setItem("kupua-allow-uploads", "true"); });
  expect((await page.request.post(`${origin}/__upload-control`, {data:{reset:true,editing:true,multiple:true,visible:true,searchable:true,
    members:ids.map((id,index) => ({id,name:`fixture-${index}.jpg`}))}})).ok()).toBe(true);
  for (const id of ids) expect((await page.request.put(`${origin}/grid-metadata/metadata/${id}/metadata`,
    {data:{data:{description:"Original description",domainMetadata:{desk:{reference:"retained"}}}}})).ok()).toBe(true);
  await page.goto(`${origin}/__readback?density=table`);
  await new KupuaHelpers(page).waitForResults();
  await page.evaluate(async ids => {
    const membership = (await import("/src/lib/browsing-context.tsx")).uploadBatchMembership;
    membership.getState().set("local-rights-fixture",ids.slice(0,-1),undefined,true);
    (window as any).__rightsFormFixture = {membership,ids};
    (await import("/src/stores/upload-layout-store.ts")).useUploadLayoutStore.getState().followBatch("local-rights-fixture");
    await (await import("/src/router.ts")).router.navigate({to:"/upload",search:{batch:"local-rights-fixture"}});
  },ids);
  await page.addScriptTag({path:resolve("exploration/experiments/mixed-edit-guard.js")});
  const source = page.locator(`[data-measured-cell][data-image-id="${ids[0]}"]`);
  const form = source.getByRole("form", {name:"Image usage rights"});
  await expect(form.getByLabel("Rights category")).toBeEnabled();
  expect(await form.getByLabel("Rights category").evaluate(node => {
    const props = (node as any)[Object.keys(node).find(key => key.startsWith("__reactProps"))!];
    let fiber = (node as any)[Object.keys(node).find(key => key.startsWith("__reactFiber"))!];
    if (fiber?.memoizedProps !== props && fiber?.alternate?.memoizedProps === props) fiber = fiber.alternate;
    if (!fiber || fiber.memoizedProps !== props) return false;
    let editor: any, scope = false;
    for (; fiber; fiber = fiber.return) for (let dependency = fiber.dependencies?.firstContext; dependency; dependency = dependency.next) {
      const candidate = dependency.memoizedValue;
      if (candidate?.subscribe && candidate.getState?.().saves instanceof Map) editor = candidate;
      if (candidate?.key === "upload:local-rights-fixture" && candidate.ids?.length === 11) scope = true;
    }
    (window as any).__rightsFormFixture.editor = editor;
    return !!editor && scope;
  })).toBe(true);
  await form.getByLabel("Rights category").selectOption("publisher-photography");
  await form.getByRole("radio", {name:"Daily"}).check();
  await form.getByLabel("Creator").fill(value.creator);
  const arm = async (targets: string[]) => page.evaluate(async ({targets,control,value}) => {
    const guard = (window as any).__createMixedEditGuard({origin:location.origin,metadataPrefix:"/grid-metadata",rightsIds:targets,
      descriptionId:control,rightsValue:value,descriptionBefore:{}});
    guard.install();
    const controlled = await guard.control();
    if (controlled) guard.arm();
    (window as any).__rightsFormGuard = guard;
    (window as any).__rightsFormFixture.earlier = new Set((window as any).__rightsFormFixture.editor.getState().saves.keys());
    (window as any).__rightsFormFixture.targets = targets;
    (window as any).__rightsFormFixture.value = value;
    return controlled;
  },{targets,control:ids.at(-1)!,value});
  const finish = async (count: number) => {
    await expect.poll(() => page.evaluate(() => {
      const fixture = (window as any).__rightsFormFixture;
      const save = [...fixture.editor.getState().saves.values()].find((entry: any) => !fixture.earlier.has(entry.id) &&
        entry.intent.fieldId === "usageRights_category" && JSON.stringify(entry.intent.value) === JSON.stringify(fixture.value) &&
        entry.intent.targetIds.length === fixture.targets.length && entry.intent.targetIds.every((id: string) => fixture.targets.includes(id)));
      return !!save && save.state === "finished" && save.excluded === 0 && save.items.length === fixture.targets.length &&
        save.items.every((item: any) => item.observation === "observed" && item.result?.metadataFromRights === "acknowledged");
    })).toBe(true);
    await expect.poll(() => page.evaluate(() => {
      const guard = (window as any).__rightsFormGuard;
      return {rights:guard.stats.writes.filter((entry: any) => entry.route === "usage-rights" && entry.status === 200).length,
        derived:guard.stats.writes.filter((entry: any) => entry.route === "metadata/set-from-usage-rights" && entry.status === 200).length};
    })).toEqual({rights:count,derived:count});
    expect(await page.evaluate(() => {
      const guard = (window as any).__rightsFormGuard;
      return {trips:guard.stats.trips,failed:guard.stats.failed,cleanup:guard.cleanup({receiptsSettled:true})};
    })).toEqual({trips:0,failed:false,cleanup:{restored:true,pending:0}});
  };
  expect(await arm([ids[0]])).toBe(true);
  await form.getByRole("button", {name:"Save",exact:true}).click();
  const arrow = source.getByRole("button", {name:"Apply Rights & restrictions to 10 other images",exact:true});
  await expect(arrow).toBeEnabled();
  await finish(1);
  expect(await arm(ids.slice(1,-1))).toBe(true);
  await arrow.click();
  await finish(10);
  await expect.poll(async () => {
    const rows = await Promise.all(ids.map(async id => (await (await page.request.get(`${origin}/grid-metadata/metadata/${id}`)).json()).data));
    return rows.map(row => ({rights:row.usageRights.data,description:row.metadata.data.description,
      byline:row.metadata.data.byline,credit:row.metadata.data.credit,imageType:row.metadata.data.imageType,
      domain:row.metadata.data.domainMetadata}));
  }).toEqual(ids.map((_,index) => ({rights:index === 11 ? undefined : value,description:"Original description",
    byline:index === 11 ? undefined : value.creator,credit:index === 11 ? undefined : value.publication,
    imageType:index === 11 ? undefined : "Photograph",domain:{desk:{reference:"retained"}}})));
});

test("label pilot verifies Kahuna XHR removal when the preview also shows the label", async ({ page }) => {
  const app = "https://media.local.dev-gutools.co.uk";
  const api = "https://api.media.local.dev-gutools.co.uk";
  const metadata = "https://media-metadata.local.dev-gutools.co.uk";
  const ids = ["a".repeat(40), "b".repeat(40)];
  let removed = false;
  await page.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    const headers = { "access-control-allow-origin": app, "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, DELETE, OPTIONS", "access-control-allow-headers": "content-type" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.url() === `${app}/search`) return route.fulfill({ contentType: "text/html", body: `<!doctype html>
      <ul>${ids.map(id => `<li><input type="checkbox" ng-click="ctrl.select(image)"><ui-preview-image data-id="${id}">
        <ul><li class="element"><a class="element__value">synthetic-label</a></li></ul></ui-preview-image></li>`).join("")}</ul>
      <ul><li class="element"><a class="element__value">synthetic-label</a><button aria-label="Remove label">Remove</button></li></ul>
      <script>
        const listeners = new Map();
        const root = { $on(name, listener) { listeners.set(name, listener); return () => listeners.delete(name); },
          emit(name, value) { listeners.get(name)?.(null, value); } };
        window.angular = { element(node) { return { controller: () => ({ image: { data: { id: node.dataset.id } } }), injector: () => ({get: () => root}) }; } };
        for (const box of document.querySelectorAll('input')) box.onclick = () => box.setAttribute('ng-click', box.checked ? 'ctrl.deselect(image)' : 'ctrl.select(image)');
        document.querySelector('[aria-label="Remove label"]').onclick = () => {
          root.emit('events:batch-operations:start', { key: 'label', total: 1 });
          const xhr = new XMLHttpRequest(); xhr.open('DELETE', '${metadata}/metadata/${ids[0]}/labels/synthetic-label');
          xhr.onloadend = () => root.emit('events:batch-operations:complete', { key: 'label' }); xhr.send();
        };
      </script>` });
    if (url.origin === api && url.pathname === "/images/mget") {
      const rows = ids.map(id => ({ links: [{ rel: "edits", href: `${metadata}/metadata/${id}` }], data: { id, metadata: {}, usageRights: {}, userMetadata: { data: {
        metadata: { data: {} }, usageRights: { data: {} }, labels: { uri: `${metadata}/metadata/${id}/labels`, data: removed && id === ids[0] ? [] : [{data: "synthetic-label"}] },
      } } } }));
      return route.fulfill({ headers, contentType: "application/json", body: JSON.stringify({ data: rows }) });
    }
    if (url.origin === metadata && request.method() === "DELETE") { removed = true; return route.fulfill({ status: 200, headers, body: "{}" }); }
    return route.abort();
  });
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(`${app}/search`);
  await page.addScriptTag({ path: resolve("exploration/experiments/label-pilot-local.js") });
  expect(await page.evaluate(() => (window as any).__labelPilot.stage({ start: 0, size: 1, control: 1, remove: "synthetic-label" }))).toMatchObject({ ready: true });
  const target = page.locator('input[type=checkbox]').first();
  await target.click();
  await page.evaluate(() => { (window as any).selectionEvidence = (window as any).__labelPilot.observeShiftReady(); });
  await target.click({ modifiers: ["Shift"] });
  expect(await page.evaluate(() => (window as any).selectionEvidence)).toMatchObject({ observed: true, selected: 1,
    exactSelectionMs: expect.any(Number), editorReadyMs: expect.any(Number) });
  const result = await page.evaluate(() => (window as any).__labelPilot.runLabelAndReport("synthetic-label"));
  expect(result).toMatchObject({ pending: 0, cleanup: true, verified: true, writes: 1, acknowledged: 1,
    timing: { expected: 1, milestones: [10,50,90].map(percent => ({ percent, startedMs: expect.any(Number), acknowledgedMs: expect.any(Number) })),
      longestDispatchPause: { startMs: 0, targetsYetToStart: 1 }, indexed: { firstExactReadMs: expect.any(Number) }, owning: null } });
  expect(await page.evaluate(() => (window as any).__labelPilot.check("synthetic-label"))).toMatchObject({ exactMembership: true, matched: 1, untouched: 1, preserved: 2 });
});

for (const mode of ["hosted", "vite"] as const) test(`upload comparison attributes ${mode} reads to the last Description target`, async ({ page }) => {
  const app = mode === "vite" ? "https://kupua.media.local.dev-gutools.co.uk" : "https://media.local.dev-gutools.co.uk";
  const api = mode === "vite" ? `${app}/api` : "https://api.media.local.dev-gutools.co.uk";
  const loader = mode === "vite" ? `${app}/grid-local-loader` : "https://loader.media.local.dev-gutools.co.uk";
  const metadata = mode === "vite" ? `${app}/grid-local-metadata` : "https://media-metadata.local.dev-gutools.co.uk";
  const storage = "https://localstack.media.local.dev-gutools.co.uk";
  await page.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    const headers = { "access-control-allow-origin": app, "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "content-type, x-amz-meta-media-id" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.url() === `${app}/upload`) return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Upload tail fixture</title>" });
    let body: unknown = {};
    if (request.url() === `${loader}/prepare`) {
      const id = Object.keys(request.postDataJSON())[0];
      body = { [id]: `${storage}/${id}?X-Amz-Signature=synthetic` };
    } else {
      const base = new URL(loader);
      const prefix = `${base.pathname.replace(/\/$/, "")}/uploadStatus/`;
      const member = url.pathname.slice(prefix.length);
      if (url.origin === base.origin && url.pathname.startsWith(prefix) && /^[a-f0-9]{40}$/.test(member) && !url.search) {
        body = { data: { status: "COMPLETED" } };
      }
    }
    return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(`${app}/upload`);
  await page.addScriptTag({ path: resolve("exploration/experiments/upload-comparison-local.js") });
  const result = await page.evaluate(async ({ api, loader, metadata, storage, mode }) => {
    const ids = ["a".repeat(40), "b".repeat(40)];
    const files = new Map(ids.map((id, index) => [id, new File([String(index)], `fixture-${index}.jpg`, { type: "image/jpeg" })]));
    const bridge = (window as any).__mixedFetchBridge;
    const guard = (window as any).__createUploadComparisonGuard({ files, mode, maxMs: 30000 });
    guard.install();
    const controlled = await guard.control();
    guard.arm();
    for (const id of ids) {
      const file = files.get(id)!;
      await bridge.relay.call(window, `${loader}/prepare`, { method: "POST", body: JSON.stringify({ [id]: file.name }) });
      await bridge.relay.call(window, `${storage}/${id}?X-Amz-Signature=synthetic`, { method: "PUT", body: file, headers: { "x-amz-meta-media-id": id } });
      await bridge.relay.call(window, `${loader}/uploadStatus/${id}`);
      await bridge.relay.call(window, `${api}/images/mget`, { method: "POST", body: JSON.stringify({ ids: [id] }) });
      await bridge.relay.call(window, `${api}/images/${id}`);
      await bridge.relay.call(window, `${metadata}/metadata/${id}`);
      await bridge.relay.call(window, `${metadata}/metadata/${id}/metadata`, { method: "PUT", body: JSON.stringify({ data: { description: file.name.replace(/\.[^.]+$/, "") } }) });
    }
    const snapshot = guard.snapshot();
    return { controlled, snapshot, cleanup: guard.cleanup({ settled: true }) };
  }, { api, loader, metadata, storage, mode });
  expect(result.controlled).toBe(true);
  expect(result.snapshot.byKind.mget).toMatchObject({ count: 2, requestedIds: 2, ok: 2 });
  expect(result.snapshot.tail.map((entry: { kind: string }) => entry.kind)).toEqual(["status", "mget", "image", "owning", "description"]);
  expect(result.snapshot.tail.every((entry: { status: number }) => entry.status === 200)).toBe(true);
  expect(JSON.stringify(result.snapshot.tail)).not.toContain("a".repeat(40));
  expect(JSON.stringify(result.snapshot.tail)).not.toContain("b".repeat(40));
  expect(result.cleanup).toEqual({ restored: true, pending: 0 });
});

test("upload comparison guards a supervised hosted file-input journey", async ({ page }) => {
  const app = "https://media.local.dev-gutools.co.uk";
  const redirectSource = `${app}/redirect-control`;
  const redirectTarget = new URL("https://example.test/redirected");
  const api = "https://api.media.local.dev-gutools.co.uk";
  const loader = "https://loader.media.local.dev-gutools.co.uk";
  const metadata = "https://media-metadata.local.dev-gutools.co.uk";
  const storage = "https://localstack.media.local.dev-gutools.co.uk";
  const controlId = "b".repeat(40);
  const signed = `${storage}/fixture?X-Amz-Signature=synthetic`;
  let targetId = "", targetDescription = "", targetSize = 0, queued = false, saved = false, controlChanged = false, localLinks = true;
  let holdReadback = false, releaseReadback: (() => void) | undefined;
  let redirectRequests = 0, escapedRedirects = 0;
  const writes: string[] = [];
  const row = (id: string, description: string, size: number) => ({ data: { id, metadata: { description },
    userMetadata: { data: { metadata: { data: id === controlId ? { description, credit: "existing credit" } : { description } }, labels: { data: [] }, usageRights: { data: {} } } },
    source: { size, mimeType: "image/jpeg" }, usageRights: {} } });
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const headers = { "access-control-allow-origin": app, "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "content-type, x-amz-meta-media-id" };
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.origin === redirectTarget.origin) { escapedRedirects++; return route.fulfill({ status: 200, headers }); }
    if (url.href === redirectSource) { redirectRequests++; return route.fulfill({ status: 307, headers: { ...headers, location: redirectTarget.href } }); }
    if (request.url() === `${app}/upload`) return route.fulfill({ contentType: "text/html", body: `<!doctype html><input type="file" multiple><button aria-label="Activity: idle"></button>
      <script>
        window.__KUPUA_CONFIG__ = { mediaApiUri: '${api}' };
        window.fetch = function (...args) { return window.__mixedFetchBridge.relay.apply(this, args); };
        document.querySelector('input').addEventListener('change', async event => {
          const file = event.target.files[0];
          const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', await file.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('');
          const button = document.querySelector('button');
          button.setAttribute('aria-label', 'Activity: 0 of 1 uploads confirmed');
          await new Promise(requestAnimationFrame);
          const prepared = await (await fetch('${loader}/prepare', { method: 'POST', body: JSON.stringify({ [id]: file.name }) })).json();
          await fetch(prepared[id], { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': id } });
          await fetch('${loader}/uploadStatus/' + id, { method: 'POST', body: JSON.stringify({ status: 'QUEUED' }) });
          await fetch('${loader}/uploadStatus/' + id);
          await fetch('${metadata}/metadata/' + id + '/metadata', { method: 'PUT', body: JSON.stringify({ data: { description: file.name.replace(/\\.[^.]+$/, '') } }) });
          button.setAttribute('aria-label', 'Activity: 1 just uploaded');
        });
      </script>` });
    if (url.origin === api && url.pathname === "/") return json({ links: [{ rel: "loader", href: localLinks ? `${loader}/` : "https://example.test/" }, { rel: "edits", href: `${metadata}/` }] });
    if (url.origin === api && url.pathname === "/images/mget") {
      const ids = request.postDataJSON().ids as string[];
      if (holdReadback) await new Promise<void>(resolve => { releaseReadback = resolve; });
      return json({ data: ids.flatMap(id => id === controlId ? [row(controlId, controlChanged ? "changed" : "control", 3)] : id === targetId && saved ? [row(targetId, targetDescription, targetSize)] : []) });
    }
    if (url.origin === loader && url.pathname === "/prepare") {
      const data = request.postDataJSON();
      targetId = Object.keys(data)[0];
      targetDescription = data[targetId].replace(/\.[^.]+$/, "");
      writes.push("prepare");
      return json({ [targetId]: signed });
    }
    if (url.origin === storage && request.method() === "PUT") { targetSize = request.postDataBuffer()?.length ?? 0; writes.push("storage"); return json({}); }
    if (url.origin === loader && url.pathname.startsWith("/uploadStatus/")) {
      if (request.method() === "POST") { queued = true; writes.push("queued"); return json({}); }
      return json(queued ? { data: { status: "COMPLETED" } } : {}, queued ? 200 : 404);
    }
    if (url.origin === metadata && request.method() === "PUT") { saved = true; writes.push("description"); return json({}); }
    return route.abort();
  });
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(`${app}/upload`);
  await page.addScriptTag({ path: resolve("exploration/experiments/upload-comparison-local.js") });
  await page.evaluate(controlId => {
    (window as any).uploadComparison = (window as any).__createUploadComparison({ mode: "hosted", count: 2, controlId,
      confirmedDisposableLocal: true, confirmedCaptionless: true, confirmedNoPresets: true, confirmedIdle: true });
  }, controlId);
  await page.locator("#upload-comparison-files").setInputFiles([
    { name: "one.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abc") },
    { name: "two.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abc") },
  ]);
  expect(await page.evaluate(() => (window as any).uploadComparison.prepare())).toEqual({ ready: false, reason: "duplicate identity" });
  await page.locator("#upload-comparison-files").setInputFiles([
    { name: "one.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abc") },
    { name: "two.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abcd") },
  ]);
  expect(await page.evaluate(() => (window as any).uploadComparison.prepare())).toMatchObject({ ready: true, count: 2 });
  expect(await page.evaluate(() => (window as any).uploadComparison.cleanup())).toEqual({ restored: true, pending: 0 });
  expect(writes).toEqual([]);
  await page.evaluate(controlId => {
    (window as any).uploadComparison = (window as any).__createUploadComparison({ mode: "hosted", count: 1, controlId,
      confirmedDisposableLocal: true, confirmedCaptionless: true, confirmedNoPresets: true, confirmedIdle: true });
  }, controlId);
  await page.locator("#upload-comparison-files").setInputFiles({ name: "fixture.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abc") });
  expect(await page.evaluate(() => (window as any).uploadComparison.prepare())).toMatchObject({ ready: true, count: 1, controlVerified: true, guardControlled: true });
  const redirectControl = await page.evaluate(redirectSource => new Promise<{ blockedURI: string; status: number }>(resolve => {
    const request = new XMLHttpRequest();
    const finish = (blockedURI: string) => { clearTimeout(timer); removeEventListener("securitypolicyviolation", violation); resolve({ blockedURI, status: request.status }); };
    const timer = setTimeout(() => finish(""), 1000);
    const violation = (event: SecurityPolicyViolationEvent) => {
      // Chromium reports the original request URL in the event, not the cross-origin redirect target.
      if (event.effectiveDirective === "connect-src" && event.blockedURI === redirectSource) finish(event.blockedURI);
    };
    addEventListener("securitypolicyviolation", violation);
    request.open("GET", redirectSource); request.send();
  }), redirectSource);
  expect({ ...redirectControl, redirectRequests, escapedRedirects }).toEqual({ blockedURI: redirectSource, status: 0, redirectRequests: 1, escapedRedirects: 0 });
  expect(await page.evaluate(() => (window as any).uploadComparison.run())).toMatchObject({ started: true });
  await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot())).toMatchObject({ receiptMs: expect.any(Number), guard: { pending: 0, byKind: { status: { completed: 1 }, description: { ok: 1 } } } });
  const result = await page.evaluate(() => (window as any).uploadComparison.finish());
  expect(result).toMatchObject({ complete: true, result: { count: 1, verification: [{ returned: 1, exact: 1, raw: 1, source: 1, controlUnchanged: true }], cleanup: { restored: true, pending: 0 } } });
  expect(writes).toEqual(["prepare", "storage", "queued", "description"]);

  queued = false; saved = false;
  await page.evaluate(controlId => {
    (window as any).uploadComparison = (window as any).__createUploadComparison({ mode: "hosted", count: 1, controlId,
      confirmedDisposableLocal: true, confirmedCaptionless: true, confirmedNoPresets: true, confirmedIdle: true });
  }, controlId);
  await page.locator("#upload-comparison-files").setInputFiles({ name: "second.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abcd") });
  expect(await page.evaluate(() => (window as any).uploadComparison.prepare())).toMatchObject({ ready: true });
  expect(await page.evaluate(() => (window as any).uploadComparison.run())).toMatchObject({ started: true });
  await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot())).toMatchObject({ receiptMs: expect.any(Number), guard: { pending: 0, byKind: { status: { completed: 1 }, description: { ok: 1 } } } });
  expect(await page.evaluate(async () => {
    const original = Object.getOwnPropertyDescriptor(performance, "now");
    const now = performance.now.bind(performance);
    Object.defineProperty(performance, "now", { configurable: true, value: () => now() + 301_000 });
    try { return await (window as any).uploadComparison.finish(); }
    finally { if (original) Object.defineProperty(performance, "now", original); else delete (performance as any).now; }
  })).toMatchObject({ complete: false, reason: "unsettled or failed" });
  controlChanged = true;
  expect(await page.evaluate(() => (window as any).uploadComparison.finish())).toMatchObject({ complete: false, reason: "control changed" });
  controlChanged = false; holdReadback = true;
  await page.evaluate(() => { (window as any).finishResult = (window as any).uploadComparison.finish(); });
  await expect.poll(() => Boolean(releaseReadback)).toBe(true);
  expect(await page.evaluate(async () => {
    try { await (window as any).__mixedFetchBridge.relay.call(window, "https://example.test/", { method: "PUT" }); return false; }
    catch { return true; }
  })).toBe(true);
  releaseReadback?.();
  expect(await page.evaluate(() => (window as any).finishResult)).toMatchObject({ complete: false, reason: "unsettled or failed" });
  holdReadback = false;
  expect(await page.evaluate(() => (window as any).uploadComparison.observeAfterStop())).toMatchObject({
    observed: true, verification: { returned: 1, exact: 1, raw: 1, source: 1, controlUnchanged: true },
  });
  expect(await page.evaluate(() => typeof (window as any).__mixedFetchBridge.dispatch)).toBe("function");
  expect(await page.evaluate(() => (window as any).uploadComparison.cleanup({ settled: true }))).toEqual({ restored: true, pending: 0 });

  localLinks = false;
  await page.evaluate(controlId => {
    (window as any).uploadComparison = (window as any).__createUploadComparison({ mode: "hosted", count: 1, controlId,
      confirmedDisposableLocal: true, confirmedCaptionless: true, confirmedNoPresets: true, confirmedIdle: true });
  }, controlId);
  await page.locator("#upload-comparison-files").setInputFiles({ name: "third.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abcde") });
  expect(await page.evaluate(() => (window as any).uploadComparison.prepare())).toEqual({ ready: false, reason: "non-local service discovery" });
  expect(await page.evaluate(() => (window as any).uploadComparison.cleanup())).toEqual({ restored: true, pending: 0 });
  expect(writes).toEqual(["prepare", "storage", "queued", "description", "prepare", "storage", "queued", "description"]);
});

test("upload comparison waits beyond Kahuna's uploaded counter for metadata", async ({ page }) => {
  const app = "https://media.local.dev-gutools.co.uk";
  const api = "https://api.media.local.dev-gutools.co.uk";
  const loader = "https://loader.media.local.dev-gutools.co.uk";
  const metadata = "https://media-metadata.local.dev-gutools.co.uk";
  const storage = "https://localstack.media.local.dev-gutools.co.uk";
  const controlId = "b".repeat(40);
  const signed = `${storage}/fixture?X-Amz-Signature=synthetic`;
  let targetId = "", queued = false, saved = false, releaseDescription: (() => void) | undefined;
  const writes: string[] = [];
  const row = (id: string, description: string) => ({ data: { id, metadata: { description },
    userMetadata: { data: { metadata: { data: { description } }, labels: { data: [] }, usageRights: { data: {} } } },
    source: { size: 3, mimeType: "image/jpeg" }, usageRights: {} } });
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const headers = { "access-control-allow-origin": app, "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "content-type, x-amz-meta-media-id" };
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.url() === `${app}/upload`) return route.fulfill({ contentType: "text/html", body: `<!doctype html><input type="file" multiple><ui-upload-jobs></ui-upload-jobs>
      <script>
        window._clientConfig = { shouldUploadStraightToBucket: true };
        const controller = { jobs: [], remaining: 0 };
        window.angular = { element: () => ({ data: () => controller }) };
        const xhr = (method, url, body) => new Promise((resolve, reject) => {
          const request = new XMLHttpRequest(); request.open(method, url); request.withCredentials = true;
          request.onload = () => resolve(JSON.parse(request.responseText)); request.onerror = reject; request.send(body);
        });
        document.querySelector('input').addEventListener('change', async event => {
          const file = event.target.files[0];
          const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', await file.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('');
          controller.jobs = [{ name: file.name, status: 'uploading' }]; controller.remaining = 1;
          const prepared = await xhr('POST', '${loader}/prepare', JSON.stringify({ [id]: file.name }));
          await fetch(prepared[id], { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': id } });
          await xhr('POST', '${loader}/uploadStatus/' + id, JSON.stringify({ status: 'QUEUED' }));
          await xhr('GET', '${loader}/uploadStatus/' + id);
          controller.jobs[0].status = 'uploaded'; controller.remaining = 0;
          await new Promise(resolve => { window.releaseLateDescription = resolve; });
          await xhr('PUT', '${metadata}/metadata/' + id + '/metadata', JSON.stringify({ data: { description: 'fixture' } }));
        });
      </script>` });
    if (url.origin === api && url.pathname === "/") return json({ links: [{ rel: "loader", href: `${loader}/` }, { rel: "edits", href: `${metadata}/` }] });
    if (url.origin === api && url.pathname === "/images/mget") {
      const ids = request.postDataJSON().ids as string[];
      if (saved) await page.evaluate(() => {
        const now = performance.now.bind(performance);
        Object.defineProperty(performance, "now", { configurable: true, value: () => now() + 121_000 });
      });
      return json({ data: ids.flatMap(id => id === controlId ? [row(controlId, "control")] : id === targetId && saved ? [row(targetId, "fixture")] : []) });
    }
    if (url.origin === loader && url.pathname === "/prepare") {
      targetId = Object.keys(request.postDataJSON())[0]; writes.push("prepare"); return json({ [targetId]: signed });
    }
    if (url.origin === storage && request.method() === "PUT") { writes.push("storage"); return json({}); }
    if (url.origin === loader && url.pathname.startsWith("/uploadStatus/")) {
      if (request.method() === "POST") { queued = true; writes.push("queued"); return json({}); }
      return json(queued ? { data: { status: "COMPLETED" } } : {}, queued ? 200 : 404);
    }
    if (url.origin === metadata && request.method() === "PUT") {
      writes.push("description");
      await new Promise<void>(resolve => { releaseDescription = resolve; });
      saved = true;
      return json({});
    }
    return route.abort();
  });
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(`${app}/upload`);
  await page.addScriptTag({ path: resolve("exploration/experiments/upload-comparison-local.js") });
  await page.evaluate(controlId => {
    (window as any).uploadComparison = (window as any).__createUploadComparison({ mode: "kahuna", count: 1, controlId,
      reportAfterMs: 1000, maxMs: 120000,
      confirmedDisposableLocal: true, confirmedCaptionless: true, confirmedNoPresets: true, confirmedIdle: true });
  }, controlId);
  await page.locator("#upload-comparison-files").setInputFiles({ name: "fixture.jpg", mimeType: "image/jpeg", buffer: Buffer.from("abc") });
  expect(await page.evaluate(() => (window as any).uploadComparison.prepare())).toMatchObject({ ready: true });
  await page.evaluate(() => { (window as any).comparisonReport = (window as any).uploadComparison.runAndReport(); });
  try {
    await expect.poll(() => page.evaluate(() => typeof (window as any).releaseLateDescription)).toBe("function");
    await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot().reportingCheckpoint)).toMatchObject({
      descriptionAcknowledged: 0, loaderCompleted: 1,
    });
    await page.evaluate(() => (window as any).releaseLateDescription());
    await expect.poll(() => Boolean(releaseDescription)).toBe(true);
    await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot())).toMatchObject({ receiptMs: expect.any(Number), uploaded: 1, errors: 0, guard: { pending: 1 } });
    expect(await page.evaluate(() => (window as any).uploadComparison.finish())).toMatchObject({ complete: false, reason: "unsettled or failed" });
  } finally { releaseDescription?.(); }
  await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot())).toMatchObject({ guard: { pending: 0, byKind: { description: { ok: 1 }, status: { completed: 1 } } } });
  expect(await page.evaluate(() => (window as any).comparisonReport)).toMatchObject({ complete: true,
    reportingCheckpoint: { descriptionAcknowledged: 0, loaderCompleted: 1 },
    verification: [{ exact: 1, raw: 1, source: 1, controlUnchanged: true }], cleanup: { restored: true, pending: 0 },
  });
  expect(writes).toEqual(["prepare", "storage", "queued", "description"]);
});

for (const [mode, duringUpload, competingByline] of [["hosted", true, false], ["kahuna", true, false],
  ["hosted", false, false], ["hosted", false, true], ["kahuna", false, true], ["hosted", false, 2], ["hosted", false, 20]] as const) test(
  `upload comparison drives the mounted ${mode} ${typeof competingByline === "number" ? `first manual save (${competingByline} files)` :
    `Description arrow ${competingByline ? "with competing Byline" : duringUpload ? "during ingest" : "after ingest"}`}`, async ({ page }) => {
  const app = "https://media.local.dev-gutools.co.uk";
  const api = "https://api.media.local.dev-gutools.co.uk";
  const loader = "https://loader.media.local.dev-gutools.co.uk";
  const metadata = "https://media-metadata.local.dev-gutools.co.uk";
  const storage = "https://localstack.media.local.dev-gutools.co.uk";
  const controlId = "b".repeat(40);
  const firstManualSave = typeof competingByline === "number";
  const count = firstManualSave ? competingByline : 3;
  const value = firstManualSave ? "Synthetic manual first upload save" : "Synthetic arrow mounted overlap";
  const byline = "Synthetic byline mounted overlap";
  const descriptions = new Map([[controlId, "control"]]);
  const bylines = new Map<string, string>();
  let releaseDescription: (() => void) | undefined;
  let releaseLower: (() => void) | undefined;
  const queued = new Set<string>();
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const headers = { "access-control-allow-origin": app, "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "content-type, x-amz-meta-media-id" };
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.href === `${app}/upload`) return route.fulfill({ contentType: "text/html", body: `<!doctype html><input type="file" multiple><ui-upload-jobs></ui-upload-jobs><button aria-label="Activity: idle"></button><script>
      const kahuna = ${mode === "kahuna"};
      const firstManualSave = ${firstManualSave};
      window._clientConfig = { shouldUploadStraightToBucket: true };
      window.__KUPUA_CONFIG__ = { mediaApiUri: '${api}' };
      window.fetch = function (...args) { return window.__mixedFetchBridge.relay.apply(this, args); };
      const controller = { jobs: [], remaining: 0 };
      if (kahuna) window.angular = { element: node => ({ data: key => key === '$uiUploadJobsController' ? controller : node.editor }) };
      if (kahuna) {
        const older = document.createElement('ui-required-metadata-editor');
        older.editor = { withBatch: false, userCanEdit: true, image: { data: { id: '${controlId}' } } };
        older.innerHTML = '<textarea name="description">control</textarea>';
        document.body.append(older);
      }
      const activity = document.querySelector('[aria-label^="Activity:"]');
      const request = (method, url, data) => new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest(); xhr.open(method, url); xhr.withCredentials = true;
        xhr.onload = () => resolve(JSON.parse(xhr.responseText)); xhr.onerror = reject; xhr.send(JSON.stringify(data));
      });
      const save = (id, description, byline) => request('PUT', '${metadata}/metadata/' + id + '/metadata', { data: { description, ...(byline ? { byline } : {}) } });
      const editors = [];
      document.querySelector('input').addEventListener('change', async event => {
        const files = Array.from(event.target.files);
        const ids = await Promise.all(files.map(async file => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', await file.arrayBuffer())),
          byte => byte.toString(16).padStart(2, '0')).join('')));
        controller.jobs = files.map(file => ({ name: file.name, status: 'uploading' })); controller.remaining = files.length;
        activity.setAttribute('aria-label', 'Activity: 0 of ' + files.length + ' uploads confirmed');
        const prepared = kahuna && await request('POST', '${loader}/prepare', Object.fromEntries(ids.map((id, index) => [id, files[index].name])));
        for (const [index, id] of ids.entries()) {
          const file = files[index];
          if ((${duringUpload} && index === 2) || (firstManualSave && index === 1)) await new Promise(resolve => { window.releaseLate = resolve; });
          const capability = prepared || await request('POST', '${loader}/prepare', { [id]: file.name });
          await fetch(capability[id], { method: 'PUT', body: file, headers: { 'x-amz-meta-media-id': id } });
          await request('POST', '${loader}/uploadStatus/' + id, { status: 'QUEUED' });
          await request('GET', '${loader}/uploadStatus/' + id);
          const description = file.name.slice(0, -4);
          await save(id, description);
          if (firstManualSave && index === 0) {
            const impostor = document.createElement('div');
            impostor.dataset.measuredCell = ''; impostor.dataset.imageId = id;
            impostor.innerHTML = '<div data-measured-field="metadata_description"><textarea>' + description + '</textarea></div>';
            document.body.append(impostor);
            const read = (route, data) => fetch('${api}/images/' + route, { method: 'POST',
              headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
            const other = { uploadedBy: 'fixture', q: ids.map(key => '-id:"' + key + '"').join(' ') };
            await Promise.all([read('search-after', { ids }), read('count', other)]);
            await read('search-after', other);
            impostor.remove();
          }
          const card = document.createElement(kahuna ? 'ui-required-metadata-editor' : 'div');
          card.editor = { withBatch: true, userCanEdit: true, image: { data: { id } } };
          card.dataset.measuredCell = ''; card.dataset.imageId = id;
          if (firstManualSave && files.length > 2 && index > 0) card.style.cssText = 'position:absolute;top:2000px';
          const input = document.createElement('textarea'); input.name = 'description'; input.value = description;
          const arrow = document.createElement('button'); arrow.setAttribute('ng-click', "ctrl.batchApplyMetadata('description')");
          arrow.textContent = 'Apply';
          arrow.setAttribute('aria-label', 'Apply Description to peers');
          const author = document.createElement('input'); author.name = 'byline';
          let receipt;
          input.onblur = async () => {
            arrow.disabled = true;
            if (firstManualSave) receipt = { id: 1, state: 'saving', intent: {
              fieldId: 'metadata_description', action: 'overwrite', value: input.value, targetIds: [id] } };
            await save(id, input.value, author.value);
            if (firstManualSave) receipt = { ...receipt, state: 'finished', items: [{ imageId: id,
              state: 'accepted-awaiting-visibility', observation: 'observed', result: { outcome: 'acknowledged' } }] };
            arrow.disabled = false;
          };
          arrow.onclick = () => Promise.all(editors.filter(editor => kahuna || editor.id !== id)
            .map(editor => { editor.input.value = input.value; return save(editor.id, input.value, editor.author.value); }));
          const field = document.createElement('div'); field.dataset.measuredField = 'metadata_description';
          const tool = document.createElement('div'); tool.className = 'metadata-batch-tool'; tool.append(arrow);
          const props = arrow.__reactPropsFixture = {};
          arrow.__reactFiberFixture = { memoizedProps: props, dependencies: { firstContext: { memoizedValue: { key: 'upload:fixture',
            get ids() { return editors.map(editor => editor.id); } } } } };
          if (firstManualSave) {
            input.__reactPropsFixture = {};
            input.__reactFiberFixture = { memoizedProps: input.__reactPropsFixture, dependencies: { firstContext: {
              memoizedValue: { getState: () => ({ latestSingle: () => receipt }) }
            }}, return: { memoizedProps: { value: arrow.__reactFiberFixture.dependencies.firstContext.memoizedValue } } };
          }
          const bylineField = document.createElement('div'); bylineField.dataset.measuredField = 'metadata_byline';
          const bylineTool = document.createElement('div'); bylineTool.className = 'metadata-batch-tool';
          const bylineArrow = document.createElement('button'); bylineArrow.setAttribute('ng-click', "ctrl.batchApplyMetadata('byline')");
          bylineArrow.setAttribute('aria-label', 'Apply Byline to peers'); bylineArrow.textContent = 'Apply byline';
          bylineArrow.__reactPropsFixture = props; bylineArrow.__reactFiberFixture = arrow.__reactFiberFixture;
          author.onblur = async () => { bylineArrow.disabled = true; await save(id, input.value, author.value); bylineArrow.disabled = false; };
          bylineArrow.onclick = () => Promise.all(editors.filter(editor => kahuna || editor.id !== id)
            .map(editor => { editor.author.value = author.value; return save(editor.id, editor.input.value, author.value); }));
          editors.push({ id, input, author }); field.append(input, tool); card.append(field);
          bylineTool.append(bylineArrow); bylineField.append(author, bylineTool); card.append(bylineField);
          document.querySelector('ui-upload-jobs').append(card);
          controller.jobs[index].status = 'uploaded'; controller.remaining--;
          if (!controller.remaining) activity.setAttribute('aria-label', 'Activity: ' + files.length + ' just uploaded');
        }
      });</script>` });
    if (url.origin === api && url.pathname === "/") return json({ links: [{ rel: "loader", href: `${loader}/` }, { rel: "edits", href: `${metadata}/` }] });
    const fields = (id: string) => ({ description: descriptions.get(id), ...(bylines.has(id) ? { byline: bylines.get(id) } : {}) });
    const row = (id: string) => ({ data: { id, metadata: fields(id),
      userMetadata: { data: { metadata: { data: fields(id) }, labels: { data: [] } } },
      source: { size: 3, mimeType: "image/jpeg" } } });
    if (url.origin === api && url.pathname === "/images/mget") {
      return json({ data: (request.postDataJSON().ids as string[]).filter(id => descriptions.has(id)).map(row) });
    }
    if (firstManualSave && url.origin === api && ["/images/count", "/images/search-after"].includes(url.pathname)) {
      if (url.pathname.endsWith("search-after") && request.postDataJSON().uploadedBy) {
        await new Promise<void>(resolve => { releaseLower = resolve; });
      }
      return json({ data: [] });
    }
    const id = url.pathname.split("/")[2];
    if (url.origin === loader && url.pathname === "/prepare") {
      return json(Object.fromEntries(Object.keys(request.postDataJSON()).map(key => [key, `${storage}/${key}?X-Amz-Signature=fixture`])));
    }
    if (url.origin === storage && request.method() === "PUT") return json({});
    if (url.origin === loader && id) {
      if (request.method() === "POST") { queued.add(id); return json({}); }
      return json({ data: { status: "COMPLETED" } }, queued.has(id) ? 200 : 404);
    }
    if (url.origin === metadata && id) {
      if (request.method() === "PUT") {
        const data = request.postDataJSON().data;
        const hold = (competingByline === true && descriptions.get(id) === "late" || firstManualSave) &&
          data.description === value && !data.byline;
        descriptions.set(id, data.description);
        if (data.byline) bylines.set(id, data.byline); else bylines.delete(id);
        if (hold) await new Promise<void>(resolve => { releaseDescription = resolve; });
        return json({});
      }
      return json({ data: { metadata: { uri: `${metadata}/metadata/${id}/metadata`, data: fields(id) } } });
    }
    return route.abort();
  });
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.goto(`${app}/upload`);
  await page.addScriptTag({ path: resolve("exploration/experiments/upload-comparison-local.js") });
  await page.evaluate(({ controlId, mode, competingByline, firstManualSave, count }) => {
    (window as any).uploadComparison = (window as any).__createUploadComparison({ mode, count, controlId,
      descriptionArrows: !firstManualSave, competingByline: competingByline === true, firstManualSave,
      confirmedDisposableLocal: true, confirmedCaptionless: true, confirmedNoPresets: true, confirmedIdle: true });
  }, { controlId, mode, competingByline, firstManualSave, count });
  const names = Array.from({ length: count }, (_, index) => ["one", "two", "late"][index] ?? `f${String(index + 1).padStart(2, "0")}`);
  await page.locator("#upload-comparison-files").setInputFiles(names.map(name =>
    ({ name: `${name}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(name.slice(0, 3)) })));
  expect(await page.evaluate(() => (window as any).uploadComparison.prepare())).toMatchObject({ ready: true });
  expect(await page.evaluate(() => (window as any).uploadComparison.run())).toMatchObject({ started: true });
  if (firstManualSave) {
    const snapshot = () => page.evaluate(() => (window as any).uploadComparison.snapshot());
    try {
      await expect.poll(() => snapshot()).toMatchObject({ firstManualSave: { editableMs: null, commitMs: null },
        guard: { byKind: { otherPage: { pending: 1 }, otherCount: { ok: 1 }, submittedPage: { requestedIds: count } } } });
    } finally { releaseLower?.(); }
    try {
      await expect.poll(() => snapshot()).toMatchObject({ firstManualSave: { fieldOrdinal: 1, sourceOrdinal: 1, editableMs: expect.any(Number),
        commitMs: expect.any(Number), peersAcknowledgedAtCommit: 0, putAckMs: null, confirmedSaveMs: null }, guard: { byKind: {
        description: { ok: 1 }, source: { pending: 1 }, arrow: { count: 0 },
      } } });
      expect(await page.evaluate(() => (window as any).uploadComparison.finish())).toMatchObject({ complete: false });
    } finally { releaseDescription?.(); }
    await expect.poll(() => snapshot()).toMatchObject({
      firstManualSave: { putAckMs: expect.any(Number), confirmedSaveMs: expect.any(Number), receiptObservation: "observed",
        lastFilenameAckOrdinal: 1, settlementMs: null },
    });
    await page.evaluate(() => (window as any).releaseLate());
    await expect.poll(() => snapshot()).toMatchObject({ receiptMs: expect.any(Number), firstManualSave: { settlementMs: expect.any(Number) } });
    const finished = await page.evaluate(() => (window as any).uploadComparison.finish());
    expect(finished).toMatchObject({ complete: true, result: {
      firstManualSave: {
        lastFilenameAckOrdinal: count, bothEditableMs: count === 2 ? expect.any(Number) : null,
        requestVolume: {
          beforeCommit: { routes: { submittedPage: { requests: 1, idRefs: count, distinctIds: count }, description: { requests: 1 } } },
          throughSettlement: { routes: { source: { requests: 1, stagedOrdinals: [1] }, description: { requests: count } } },
        },
      },
      verification: [{ exact: count, raw: count, source: count, owningExact: count, controlUnchanged: true,
        controlOwningUnchanged: true, controlSourceUnchanged: true }],
      cleanup: { restored: true },
    } });
    const first = finished.result.firstManualSave;
    expect(first.requestVolume.beforeCommit.routes.source).toBeUndefined();
    expect(first.requestVolume.throughSettlement.routes.owning).toBeUndefined();
    expect(first.requestVolume.throughSettlement.routes.mget).toBeUndefined();
    expect(first.epochs.editable - first.epochs.selection).toBeCloseTo(first.editableMs, -1);
    expect(first.commitMs).toBeLessThanOrEqual(first.putAckMs);
    expect(first.putAckMs).toBeLessThanOrEqual(first.confirmedSaveMs);
    expect(first.confirmedSaveMs).toBeLessThan(first.lastFilenameAckMs);
    expect(first.peerFields).toHaveLength(count - 1);
    expect(first.peerFields[0]).toMatchObject({ ordinal: 2, visibleAtCommit: false,
      visibleEditableMs: count === 2 ? expect.any(Number) : null });
    expect(first.peerFields.every((field: { visibleEditableMs: number | null }) => count === 2 || field.visibleEditableMs === null)).toBe(true);
    expect([...descriptions.values()].sort()).toEqual([value, ...names.slice(1), "control"].sort());
    return;
  }
  const readyCount = duringUpload ? 2 : 3;
  await expect(page.locator("[data-measured-cell]")).toHaveCount(readyCount);
  if (!duringUpload) {
    await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot().receiptMs)).toEqual(expect.any(Number));
    expect(await page.evaluate(() => (window as any).uploadComparison.finish())).toMatchObject({ complete: false });
  }
  const act = (kind: string) => page.evaluate(args => (window as any).uploadComparison.descriptionAction(args),
    { kind, ordinal: 1, value, duringUpload, readyCount });
  expect(await act("source")).toMatchObject({ dispatched: true, automaticDescriptionAcknowledged: readyCount });
  await expect(page.getByRole("button", { name: "Apply Description to peers" }).first()).toBeEnabled();
  const actByline = (kind: string, pendingRange?: number[]) => page.evaluate(args => (window as any).uploadComparison.bylineAction(args),
    { kind, value: byline, pendingRange });
  if (competingByline) {
    expect(await actByline("bylineSource")).toMatchObject({ dispatched: true });
    await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot().guard.byKind.bylineSource.ok)).toBe(1);
    expect(await page.evaluate(value => (window as any).uploadComparison.scheduleByline({ value, pendingRange: [2, 2] }), byline))
      .toEqual({ scheduled: false });
    expect(await page.evaluate(value => (window as any).uploadComparison.scheduleByline({ value, pendingRange: [1, 1] }), byline))
      .toEqual({ scheduled: true });
  }
  expect(await act("arrow")).toMatchObject({ dispatched: true, loaderCompleted: readyCount });
  if (competingByline) {
    try {
      await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot().bylineTrigger.outcome)).toMatchObject({ dispatched: true, remainingUploads: 0,
        descriptionAcknowledged: 1, descriptionOutstanding: 1, descriptionInFlight: 1 });
      await expect.poll(() => bylines.size).toBe(3);
    } finally { releaseDescription?.(); }
  }
  await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot().guard.byKind))
    .toMatchObject({ source: { ok: 1 }, arrow: { ok: readyCount - 1 }, arrowSource: { ok: mode === "kahuna" ? 1 : 0 } });
  if (duringUpload) await page.evaluate(() => (window as any).releaseLate());
  await expect.poll(() => page.evaluate(() => (window as any).uploadComparison.snapshot())).toMatchObject({ receiptMs: expect.any(Number), guard: { pending: 0 } });
  expect(await page.evaluate(() => (window as any).uploadComparison.finish())).toMatchObject({ complete: true, result: {
    verification: [{ exact: 3, owningExact: 3, unrelatedPreserved: readyCount, controlUnchanged: true }], cleanup: { restored: true },
  } });
  expect([...descriptions.values()].sort()).toEqual([value, value, "control", duringUpload ? "late" : value].sort());
  if (competingByline) expect([...bylines.values()]).toEqual([byline, byline, byline]);
});

for (const mode of ["singleton", "set publisher", "refused set", "change category", "clear rights", "small cohort", "complete", "held derived", "lost derived", "verification trip", "competing rights", "101 rollover", "large cohort", "large set publisher"] as const) test(`Rights tail recorder verifies guarded Rights-only ${mode}`, async ({ page }) => {
  const count = ["singleton", "set publisher", "refused set", "change category", "clear rights", "lost derived", "verification trip"].includes(mode) ? 1 :
    mode === "small cohort" ? 10 : mode === "competing rights" ? 250 : mode === "101 rollover" ? 101 : mode.startsWith("large") ? 500 : 11;
  const members = Array.from({length: count + 2}, (_, index) => ({id: (index + 1).toString(16).padStart(40, "0"), name: `fixture-${index}.jpg`}));
  const ids = members.map(member => member.id);
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.addInitScript({path: resolve("exploration/experiments/mixed-fetch-bootstrap.js")});
  await page.addInitScript(() => localStorage.setItem("kupua-allow-editing", "true"));
  await page.request.post(`${origin}/__upload-control`, {data: {reset: true, editing: true, multiple: true, visible: true, searchable: true, members}});
  for (const id of ids) expect((await page.request.put(`${origin}/grid-metadata/metadata/${id}/metadata`, {
    data: {data: {domainMetadata: {desk: {reference: "retained"}}, description: "Original description"}},
  })).ok()).toBe(true);
  for (const id of mode === "set publisher" || mode === "large set publisher" ? [] : ids.slice(0, count)) expect((await page.request.put(`${origin}/grid-metadata/metadata/${id}/usage-rights`, {
    data: {data: mode === "clear rights" ? {category:"pay-to-use"} : {category: "publisher-photography", creator: "Synthetic creator B", publication: "Daily"}},
  })).ok()).toBe(true);
  await page.goto(`${origin}/__readback?density=grid`);
  await new KupuaHelpers(page).waitForResults();
  await page.evaluate(async ids => {
    const search = (window as typeof window & {__kupua_store__: typeof useSearchStore}).__kupua_store__;
    const images = await search.getState().dataSource.getByIds(ids);
    const byId = new Map(images.map(image => [image.id, image]));
    search.setState({results: ids.map(id => byId.get(id)!), bufferOffset: 0, total: images.length});
  }, ids);
  await page.addScriptTag({path: resolve("exploration/experiments/mixed-edit-guard.js")});
  await page.addScriptTag({path: resolve("exploration/experiments/rights-tail-trace.js")});
  await page.addScriptTag({path: resolve("exploration/experiments/mixed-edit-recorder.js")});
  const staged = await page.evaluate(({count, setPublisher, category}) => (window as any).__mixedEditRecorder.stage({rightsStart: 0, rightsCount: count,
    descriptionIndex: count, controlIndex: count + 1, creators: ["Synthetic creator A", "Synthetic creator B"],
    ...(setPublisher && {setRights: {category:"publisher-photography", creator:"Synthetic creator A", publication:"Daily"}}),
    ...(category !== null && {targetRights:{category}})}),
    {count, setPublisher:mode === "set publisher" || mode === "large set publisher" || mode === "refused set",
      category:mode === "change category" ? "pay-to-use" : mode === "clear rights" ? "" : null});
  if (mode === "refused set") {
    expect(staged).toMatchObject({ready:false,reason:"grants or rights baseline"});
    expect(await page.evaluate(() => !!(window as any).__mixedFetchBridge.dispatch)).toBe(false);
    return;
  }
  expect(staged, JSON.stringify(staged)).toMatchObject({ready: true});
  expect(await page.evaluate(() => (window as any).__mixedEditRecorder.createTailTrace())).toEqual({ready: true, targets: count});
  if (mode === "lost derived") {
    let attempts = 0;
    const path = "**/grid-metadata/metadata/*/metadata/set-from-usage-rights";
    await page.route(path, async route => {
      attempts++;
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort("failed");
    });
    try {
      const result = await page.evaluate(() => (window as any).__mixedEditRecorder.runRightsTail({creator: "Synthetic creator A"}));
      expect(result).toMatchObject({valid:false, writes:{rights:1,derived:0}, unknown:1, trips:0});
      expect(await page.evaluate(() => !!(window as any).__mixedFetchBridge.dispatch)).toBe(true);
      const owner = await page.request.get(`${origin}/grid-metadata/metadata/${ids[0]}`);
      expect(owner.ok()).toBe(true);
      expect((await owner.json()).data.metadata.data.byline).toBe("Synthetic creator A");
      expect(attempts).toBe(1);
    } finally { await page.unroute(path); }
  } else if (mode === "verification trip") {
    const path = `**/api/images/${ids[count + 1]}`;
    let blocked = false;
    await page.route(path, async route => {
      if (!blocked && await page.evaluate(() => Number.isFinite((window as any).__mixedEditRecorder.tailResult?.settlement))) {
        blocked = await page.evaluate(async id => {
          try {
            await (window as any).__mixedFetchBridge.relay(`/grid-metadata/metadata/${id}/metadata`, {
              method: "PUT", body: JSON.stringify({data: {description: "Unexpected"}}),
            });
            return false;
          } catch { return true; }
        }, ids[count]);
      }
      await route.continue();
    });
    try {
      const result = await page.evaluate(() => (window as any).__mixedEditRecorder.runRightsTail({creator: "Synthetic creator A"}));
      expect(blocked).toBe(true);
      expect(result).toMatchObject({valid:false, verified:count+2, trips:1});
      expect(await page.evaluate(() => !!(window as any).__mixedFetchBridge.dispatch)).toBe(true);
    } finally { await page.unroute(path); }
  } else if (mode !== "held derived") {
    const result = await page.evaluate(actions => (window as any).__mixedEditRecorder.runRightsTail({creator: "Synthetic creator A",actions}),
      mode === "competing rights" ? 5 : 1);
    expect(result).toMatchObject({valid: true, writes: {rights: count, derived: count}, unknown: 0, trips: 0, verified: count + 2, expected: count + 2,
      actions:mode === "competing rights" ? 5 : 1,
      receipts:{finished:mode === "competing rights" ? 5 : 1,observed:count},
      appReadWork: {mget: {requests: expect.any(Number), requestedIds: expect.any(Number)}},
      cleanup: {restored: true, pending: 0}, traceComplete: false,
      traceCoverage: {rightsAcks: count, derivedAcks: count,owningReads:count,publications:count}});
    expect(result.lastRightsAck).toBeGreaterThan(0);
    expect(result.lastDerivedAck).toBeGreaterThan(result.lastRightsAck);
    expect(result.settlement).toBeGreaterThanOrEqual(Math.floor(result.lastDerivedAck));
    if (mode === "change category" || mode === "clear rights") {
      const owner = await page.request.get(`${origin}/grid-metadata/metadata/${ids[0]}`);
      expect(owner.ok()).toBe(true);
      expect((await owner.json()).data.usageRights.data).toEqual(mode === "clear rights" ? {} : {category:"pay-to-use"});
    }
  } else {
    let releaseWrite!: () => void, markHeld!: (id: string) => void;
    const release = new Promise<void>(resolve => { releaseWrite = resolve; });
    const held = new Promise<string>(resolve => { markHeld = resolve; });
    let heldOnce = false;
    const path = "**/grid-metadata/metadata/*/metadata/set-from-usage-rights";
    await page.route(path, async route => {
      if (!heldOnce && route.request().method() === "POST") {
        heldOnce = true;
        markHeld(new URL(route.request().url()).pathname.split("/")[3]);
        await release;
      }
      await route.continue();
    });
    try {
      const run = page.evaluate(() => (window as any).__mixedEditRecorder.runRightsTail({creator: "Synthetic creator A"}));
      const id = await held;
      expect(await page.evaluate(async id => {
        try { await (window as any).__mixedFetchBridge.relay(`/grid-metadata/metadata/${id}/metadata/set-from-usage-rights`, {method: "POST"}); return false; }
        catch { return true; }
      }, id)).toBe(true);
      const result = await run;
      expect(result.valid).toBe(false);
      expect(result.trips).toBeGreaterThan(0);
      expect(result.unknown).toBeGreaterThan(0);
      expect(await page.evaluate(() => !!(window as any).__mixedFetchBridge.dispatch)).toBe(true);
    } finally { releaseWrite(); await page.unroute(path); }
  }
});

test("mixed-edit guard fixture observes mounted Rights and Description saves", async ({ page }) => {
  await page.addInitScript({ path: resolve("exploration/experiments/mixed-fetch-bootstrap.js") });
  await page.addInitScript(() => Object.assign(window, { __measuredEditCaps: [] }));
  const members = Array.from({ length: 102 }, (_, index) => ({
    id: (index + 1).toString(16).padStart(40, "0"), name: `fixture-${index}.jpg`,
  }));
  const rightsIds = members.slice(0, 100).map(member => member.id);
  const descriptionId = members[100].id;
  const controlId = members[101].id;
  let descriptionAcknowledged = false, staleServed = false;
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route(/\/src\/stores\/metadata-editor-store(?:\.ts)?(?:\?|$)/, async route => {
    const response = await route.fetch();
    let source = await response.text();
    const changes = [
      ["const scheduler = createEditScheduler(options);", "const scheduler = createEditScheduler(options); const submit = scheduler.submit.bind(scheduler); scheduler.submit = spec => { globalThis.__measuredEditCaps.push({ size: spec.items.length, limit: spec.concurrency ?? null }); return submit(spec); };"],
      ["await acquire(signal);", "globalThis.__descriptionTrace?.budget('before',signal,active,waiting.length,limit); await acquire(signal); globalThis.__descriptionTrace?.budget('after',signal,active,waiting.length,limit);"],
      ["readImages: (ids, signal) => budget(signal, () => observation.readImages(ids, signal))", "readImages: (ids, signal) => (globalThis.__descriptionTrace?.bind(ids,signal), budget(signal, () => observation.readImages(ids, signal)))"],
    ];
    for (const [before, after] of changes) {
      if (source.split(before).length !== 2) throw Error(`Read-budget fixture boundary changed: ${before}`);
      source = source.replace(before, after);
    }
    await route.fulfill({ response, body: source });
  });
  await page.route(/\/src\/lib\/metadata-edit-execution(?:\.ts)?(?:\?|$)/, async route => {
    const response = await route.fetch();
    let source = await response.text();
    const changes = [
      ["const delay = lastAttempt + BATCH_POLICY.observationIntervalMs - Date.now();", "const delay = lastAttempt + BATCH_POLICY.observationIntervalMs - Date.now(); globalThis.__descriptionTrace?.schedule(ids,delay,attempts);"],
      ["const read = byId &&", "globalThis.__descriptionTrace?.due(ids); if (byId) globalThis.__descriptionTrace?.bind(ids,controller.signal); const read = byId &&"],
      ["if (matchesExpectedMetadata(image)) {", "const descriptionTraceMatch = matchesExpectedMetadata(image); globalThis.__descriptionTrace?.sample(image,descriptionTraceMatch); if (descriptionTraceMatch) {"],
      ["if (accepted.length) {", "globalThis.__descriptionTrace?.accept(ready,accepted); if (accepted.length) {"],
    ];
    for (const [before, after] of changes) {
      if (source.split(before).length !== 2) throw Error(`Observation fixture boundary changed: ${before}`);
      source = source.replace(before, after);
    }
    await route.fulfill({ response, body: source });
  });
  await page.route("**/grid-metadata/metadata/*/metadata", async route => {
    if (route.request().method() !== "PUT" || !route.request().url().includes(`/${descriptionId}/`) ||
      route.request().postDataJSON()?.data?.description !== "Synthetic description 03") return route.continue();
    const response = await route.fetch();
    descriptionAcknowledged = response.ok();
    await route.fulfill({ response });
  });
  await page.route(`**/api/images/${descriptionId}`, async route => {
    if (!descriptionAcknowledged || staleServed) return route.continue();
    const response = await route.fetch(), row = await response.json();
    if (row.data?.id !== descriptionId) throw Error("Description missing from fixture response");
    row.data.metadata.description = "Synthetic description 02";
    row.data.userMetadata.data.metadata.data.description = "Synthetic description 02";
    staleServed = true;
    await route.fulfill({ response, json: row });
  });
  await page.addInitScript(() => localStorage.setItem("kupua-allow-editing", "true"));
  await page.request.post(`${origin}/__upload-control`, { data: { reset: true, editing: true, multiple: true, visible: true, searchable: true, members } });
  for (const id of members.map(member => member.id)) {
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
  await page.addScriptTag({ path: resolve("exploration/experiments/rights-tail-trace.js") });
  await page.evaluate(id => { (window as any).__descriptionTrace = (window as any).__createDescriptionTrace(id, "Synthetic description 03"); }, descriptionId);
  const heldSlotQualified = await page.evaluate(async id => {
    const trace = (window as any).__descriptionTrace;
    trace.reset();
    const { createEditingCoordination } = await import("../../src/stores/metadata-editor-store");
    const coordination = createEditingCoordination();
    let release!: () => void, started = 0;
    const held = new Promise<void>(resolve => { release = resolve; });
    const observation = coordination.limitReads({ readImages: async ids => { if (ids[0] !== id) { started++; await held; } return []; }, publishImages: () => {} });
    const signal = () => new AbortController().signal;
    const blockers = Array.from({ length: 6 }, (_, index) => observation.readImages([`held-${index}`], signal()));
    while (started < 6) await new Promise(requestAnimationFrame);
    const targetSignal = signal();
    const waiting = observation.readImages([id], targetSignal);
    await Promise.resolve();
    const before = trace.snapshot().events;
    const blocked = before.some((event: any) => event.type === "budget" && event.phase === "before" && event.active === 6) &&
      !before.some((event: any) => event.type === "budget" && event.phase === "after");
    release();
    await Promise.all([...blockers, waiting]);
    const after = trace.snapshot().events;
    const acquired = after.some((event: any) => event.type === "budget" && event.phase === "after");
    trace.stop();
    return { blocked, acquired, before, after };
  }, descriptionId);
  expect(heldSlotQualified, JSON.stringify(heldSlotQualified)).toMatchObject({ blocked: true, acquired: true });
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
      { mode: "overlap", descriptionValue: "Synthetic description 03", creator: "Synthetic creator B", lean: true, armId: "lean-overlap" },
      { mode: "idle", descriptionValue: "Synthetic description 04" },
    ];
    for (const arm of arms) {
      const staged = await recorder.stage({ rightsStart: 0, rightsCount: 100, descriptionIndex: 100, controlIndex: 101, creators: ["Synthetic creator A", "Synthetic creator B"] });
      if (!staged.ready) return { outcomes, staged };
      if (arm.lean) (window as any).__descriptionTrace.reset();
      const result = await recorder.run(arm);
      if (arm.lean) {
        const trace = (window as any).__descriptionTrace, snapshot = trace.snapshot(), events = snapshot.events;
        trace.stop();
        result.confirmationTrace = { events, overflow: snapshot.overflow,
          nonmatching: events.some((event: any) => event.type === "sample" && !event.field && !event.raw && !event.matched),
          accepted: events.some((event: any) => event.type === "accept" && event.accepted), settled: result.receipts?.description === "finished" };
      }
      outcomes.push(result);
      if (!result.valid) break;
    }
    return { outcomes };
  });
  expect(bracket.outcomes, JSON.stringify(bracket)).toHaveLength(4);
  expect(bracket.outcomes.map((result: { mode: string }) => result.mode)).toEqual(["idle", "overlap", "overlap", "idle"]);
  expect(bracket.outcomes[3].totalAttempts).toBe(404);
  expect(await page.evaluate(() => (window as unknown as { __measuredEditCaps: { size: number; limit: number | null }[] }).__measuredEditCaps))
    .toEqual([{ size: 1, limit: null }, { size: 100, limit: 100 }, { size: 1, limit: null },
      { size: 100, limit: 100 }, { size: 1, limit: null }, { size: 1, limit: null }]);
  for (const result of bracket.outcomes) {
    expect(result.valid, JSON.stringify(result)).toBe(true);
    expect(result.guardControls).toBe(true);
    expect(result.app.trips).toBe(0);
    expect(result.app.failed).toBe(false);
    if (result === bracket.outcomes[2]) {
      expect(result.verifier).toEqual([]);
      expect(result.armId).toBe("lean-overlap");
      expect(result.clock).toMatchObject({ timeOrigin: expect.any(Number), submit: expect.any(Number), commit: expect.any(Number) });
      expect(result.clock.commit).toBeGreaterThan(result.clock.submit);
      expect(result.descriptionNetwork).toMatchObject({ status: "observed", requestStart: expect.any(Number), responseEnd: expect.any(Number) });
      expect(result.descriptionNetwork.responseEnd).toBeGreaterThanOrEqual(result.descriptionNetwork.requestStart);
      expect(result.fullVerification).toMatchObject({ expected: 102, matched: 102 });
      expect(result.fullVerification.start).toBeGreaterThanOrEqual(result.descriptionSettled);
      expect(staleServed).toBe(true);
      expect(result.confirmationTrace).toMatchObject({ overflow: false, nonmatching: true, accepted: true, settled: true });
      expect(result.confirmationTrace.events).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "due" }), expect.objectContaining({ type: "budget", phase: "before" }),
        expect.objectContaining({ type: "budget", phase: "after" }), expect.objectContaining({ type: "sample", field: true, raw: true, matched: true }),
      ]));
      const events = result.confirmationTrace.events as { type: string; at: number; matched?: boolean; accepted?: boolean }[];
      const stale = events.findIndex(event => event.type === "sample" && event.matched === false);
      const matched = events.findIndex(event => event.type === "sample" && event.matched === true);
      const accepted = events.findIndex(event => event.type === "accept" && event.accepted === true);
      expect(stale).toBeGreaterThanOrEqual(0);
      expect(matched).toBeGreaterThan(stale);
      expect(accepted).toBeGreaterThan(matched);
      expect(events[stale].at).toBeGreaterThanOrEqual(result.clock.commit + result.descriptionPut.ack - 1);
      expect(events[accepted].at).toBeLessThanOrEqual(result.clock.commit + result.descriptionSettled);
      expect(result.app.reads.some((read: { route: string; descriptionTarget?: boolean; status?: number }) =>
        read.route === "image" && read.descriptionTarget && read.status === 200)).toBe(true);
    } else expect(result.verifier.map((sample: { offset: number }) => sample.offset)).toEqual([300, 650, 1100, 2000]);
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
    } else {
      const expected = before.find(item => item.data.id === controlId);
      const withoutFixtureClock = (item: typeof row) => ({ ...item, data: { ...item.data, userMetadata: {
        ...item.data.userMetadata, data: { ...item.data.userMetadata.data, lastModified: undefined },
      } } });
      expect(withoutFixtureClock(row)).toEqual(withoutFixtureClock(expected));
    }
  }
  await page.evaluate(async ids => {
    delete (window as any).__mixedEditRecorder;
    const search = (window as typeof window & { __kupua_store__: typeof useSearchStore }).__kupua_store__;
    const images = await search.getState().dataSource.getByIds(ids);
    const byId = new Map(images.map(image => [image.id, image]));
    search.setState({ results: ids.map(id => byId.get(id)!), bufferOffset: 0, total: images.length });
  }, members.map(member => member.id));
  await page.addScriptTag({ path: resolve("exploration/experiments/mixed-edit-recorder.js") });
  let staleIndexedServed = false;
  await page.route("**/api/images/mget", async route => {
    if (staleIndexedServed || route.request().postDataJSON()?.ids?.length !== members.length) return route.fallback();
    const response = await route.fetch();
    const body = await response.json();
    const row = body.data?.find((item: any) => item.data.id === descriptionId);
    if (row?.data.metadata.description === "Synthetic description 08") {
      row.data.metadata.description = "Synthetic description 07";
      staleIndexedServed = true;
    }
    await route.fulfill({ response, json: body });
  });
  const leanCampaign = await page.evaluate(async () => {
    const recorder = (window as any).__mixedEditRecorder, outcomes = [];
    for (let index = 0; index < 4; index++) {
      const staged = await recorder.stage({ rightsStart: 0, rightsCount: 100, descriptionIndex: 100, controlIndex: 101,
        creators: ["Synthetic creator A", "Synthetic creator B"], leanCampaign: true });
      if (!staged.ready || staged.nextMode !== "overlap") return { outcomes, staged };
      const result = await recorder.run({ mode: "overlap", lean: true, armId: `lean-${index}`,
        creator: index % 2 === 0 ? "Synthetic creator A" : "Synthetic creator B",
        descriptionValue: `Synthetic description 0${index + 5}` });
      outcomes.push(result);
      if (!result.valid) break;
    }
    return { outcomes };
  });
  expect(leanCampaign.outcomes, JSON.stringify(leanCampaign)).toHaveLength(4);
  for (const result of leanCampaign.outcomes.slice(0, -1)) {
    expect(result).toMatchObject({ valid: true, verifier: [], fullVerification: { expected: 102, matched: 102 },
      trigger: { acknowledgements: 10, remaining: 90 }, cleanup: { restored: true, pending: 0 } });
  }
  expect(staleIndexedServed).toBe(true);
  expect(leanCampaign.outcomes[3]).toMatchObject({ valid: false, fullVerification: { expected: 102, matched: 102 },
    indexedVerification: { expected: 102, matched: 101 }, cleanup: { restored: true, pending: 0 } });
  expect(leanCampaign.outcomes[3].totalAttempts).toBe(804);
  await page.evaluate(async ids => {
    delete (window as any).__mixedEditRecorder;
    const search = (window as typeof window & { __kupua_store__: typeof useSearchStore }).__kupua_store__;
    const images = await search.getState().dataSource.getByIds(ids);
    const byId = new Map(images.map(image => [image.id, image]));
    search.setState({ results: ids.map(id => byId.get(id)!), bufferOffset: 0, total: images.length });
  }, members.map(member => member.id));
  await page.addScriptTag({ path: resolve("exploration/experiments/mixed-edit-recorder.js") });
  const setup = { rightsStart: 0, rightsCount: 100, descriptionIndex: 100, controlIndex: 101,
    creators: ["Synthetic creator A", "Synthetic creator B"], leanCampaign: true };
  expect(await page.evaluate(options => (window as any).__mixedEditRecorder.stage(options), setup)).toMatchObject({ ready: true });
  const repeatedDescription = await page.evaluate(() => (window as any).__mixedEditRecorder.run({ mode: "overlap", lean: true, armId: "baseline-test",
    creator: "Synthetic creator A", descriptionValue: "Synthetic description 02" }));
  expect(repeatedDescription).toMatchObject({ valid: true });
  expect(repeatedDescription.observed).toBeGreaterThanOrEqual(repeatedDescription.descriptionPut.ack);
  expect((await page.request.put(`${origin}/grid-metadata/metadata/${controlId}/metadata`, {
    data: { data: { description: "Unexpected external change" } },
  })).ok()).toBe(true);
  expect(await page.evaluate(options => (window as any).__mixedEditRecorder.stage(options), setup))
    .toMatchObject({ ready: false, reason: "previous verified state changed" });
  expect(await page.evaluate(() => !!(window as any).__mixedFetchBridge.dispatch)).toBe(false);
});