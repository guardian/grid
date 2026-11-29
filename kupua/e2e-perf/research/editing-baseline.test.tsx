import { Socket } from "node:net";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, expect, it, vi } from "vitest";
import { useStore } from "zustand";
import type { MetadataIntent } from "../../src/lib/metadata-operation";

const metadataOrigin = "https://metadata.example.test";
const authOrigin = "https://auth.example.test";
// Cases that take minutes, rewrite timers or profile: run with EDITING_EXTENDED=1.
const extended = process.env.EDITING_EXTENDED === "1";
const rightsValue = { category: "publisher-photography" as const, creator: "Benchmark Creator", publication: "Benchmark Publication" };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Logged = { t: number; method: string; id: string; route: string; body?: string };

async function harness() {
  vi.stubEnv("VITE_USE_MEDIA_API", "true");
  vi.stubEnv("VITE_GRID_METADATA_ORIGIN", metadataOrigin);
  vi.stubEnv("VITE_GRID_AUTH_ORIGIN", authOrigin);
  vi.stubGlobal("localStorage", { getItem: () => "true" });
  let socketAttempts = 0;
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
    socketAttempts++;
    throw new Error("Network access is forbidden in the editing benchmark");
  });

  expect(() => new Socket().connect(1, "127.0.0.1")).toThrow("Network access is forbidden");
  expect(socketAttempts).toBe(1);

  const values = new Map<string, Record<string, unknown>>();
  const rights = new Map<string, Record<string, unknown>>();
  const labels = new Map<string, Set<string>>();
  const revision = new Map<string, number>();
  const log: Logged[] = [];
  const reads: Array<{ t: number; id: string; byline?: unknown; imageType?: unknown }> = [];
  // Per-request fake latency; reads are the GETs before a send, writes are PUT/POST/DELETE.
  const latency = { read: 0, write: 0 };
  let unexpectedRequests = 0;
  const bump = (id: string) => revision.set(id, (revision.get(id) ?? 0) + 1);
  const pause = (ms: number) => ms > 0 ? new Promise<void>(resolve => setTimeout(resolve, ms)) : undefined;
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET") await pause(latency.read);
    if (method === "GET" && input === "/api") return Response.json({ links: [
      { rel: "edits", href: metadataOrigin }, { rel: "session", href: `${authOrigin}/session` },
    ] });
    if (method === "GET" && input === "/grid-auth/session") return Response.json({ data: { user: { permissions: {} } } });
    const image = /^\/api\/images\/(fixture-\d+)$/.exec(input);
    if (method === "GET" && image) return Response.json({ data: { id: image[1], originalMetadata: {} },
      links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${image[1]}` }] });
    const source = /^\/grid-metadata\/metadata\/(fixture-\d+)(?:\/(metadata|usage-rights|labels|metadata\/set-from-usage-rights|labels\/[^/]+))?$/.exec(input);
    if (source && values.has(source[1])) {
      const [, id, route] = source;
      const base = `${metadataOrigin}/metadata/${id}`;
      if (method === "GET" && !route) reads.push({ t: performance.now(), id, byline: values.get(id)?.byline, imageType: values.get(id)?.imageType });
      if (method === "GET" && !route) return Response.json({ data: {
        metadata: { uri: `${base}/metadata`, data: values.get(id), actions: [{ name: "set-from-usage-rights", method: "POST", href: `${base}/metadata/set-from-usage-rights` }] },
        usageRights: { uri: `${base}/usage-rights` },
        labels: { uri: `${base}/labels`, data: [...labels.get(id) ?? []].map(label => ({ uri: `${base}/labels/${new URLSearchParams({ label }).toString().slice(6)}`, data: label })) },
      } });
      if (method !== "GET") {
        await pause(latency.write);
        log.push({ t: performance.now(), method, id, route: route ?? "", ...(typeof init?.body === "string" && { body: init.body }) });
        if (method === "PUT" && route === "metadata") {
          const next = JSON.parse(String(init?.body)).data as Record<string, unknown>;
          values.set(id, next); bump(id);
          return Response.json({ data: next });
        }
        if (method === "PUT" && route === "usage-rights") {
          rights.set(id, JSON.parse(String(init?.body)).data); bump(id);
          return Response.json({ data: rights.get(id) });
        }
        if (method === "POST" && route === "metadata/set-from-usage-rights") {
          const current = rights.get(id) as typeof rightsValue | undefined;
          const next = { ...values.get(id), ...(current?.creator && { byline: current.creator, credit: current.publication,
            imageType: current.category === "publisher-photography" ? "Photograph" : "Illustration" }) };
          values.set(id, next); bump(id);
          return Response.json({ data: next });
        }
        if (method === "POST" && route === "labels") {
          const set = labels.get(id) ?? labels.set(id, new Set()).get(id)!;
          for (const label of JSON.parse(String(init?.body)).data as string[]) set.add(label);
          bump(id);
          return Response.json({ data: [...set] });
        }
        if (method === "DELETE" && route?.startsWith("labels/")) {
          labels.get(id)?.delete(decodeURIComponent(route.slice(7).replace(/\+/g, " "))); bump(id);
          return Response.json({ data: [] });
        }
      }
    }
    unexpectedRequests++;
    throw new Error("Unexpected request in the editing benchmark");
  });
  const { executeGridCommand } = await import("../../src/lib/grid-commands");
  const { createMetadataEditorStore } = await import("../../src/stores/metadata-editor-store");
  const { createEditScheduler } = await import("../../src/lib/edit-scheduler");
  const { attachEnrichment } = await import("../../src/stores/enrichment-store");
  const { captureImageRead, stampImageRead, resetImageFreshnessForTests } = await import("../../src/lib/image-read-freshness");
  await expect(fetch("https://unexpected.example.test/")).rejects.toThrow("Unexpected request");

  function createEditor() {
    return createMetadataEditorStore(executeGridCommand, {
      readImages: async requested => requested.map(id => {
        const metadata = structuredClone(values.get(id)!);
        const image = { id, metadata, userMetadata: { metadata, usageRights: structuredClone(rights.get(id) ?? {}), labels: [...labels.get(id) ?? []],
          lastModified: new Date(Date.UTC(2026, 0, 1) + (revision.get(id) ?? 0) * 1000).toISOString() },
          uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
        const overlay = { resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] } };
        stampImageRead(image, overlay, captureImageRead(), "lean");
        attachEnrichment(image, overlay);
        return image;
      }),
      publishImages: () => {},
    });
  }
  function reset(ids: readonly string[]) {
    values.clear(); rights.clear(); labels.clear(); revision.clear(); log.length = 0; reads.length = 0;
    for (const id of ids) values.set(id, {});
  }
  return { values, rights, labels, log, reads, latency, createEditor, reset, createEditScheduler, resetImageFreshnessForTests,
    unexpected: () => unexpectedRequests, socketAttempts: () => socketAttempts, mutations: () => log.length };
}

type Harness = Awaited<ReturnType<typeof harness>>;
type Editor = ReturnType<Harness["createEditor"]>;

const idsOf = (size: number) => Array.from({ length: size }, (_, index) => `fixture-${index}`);
const finishedAll = (editor: Editor, saveIds: readonly number[]) => saveIds.every(id => editor.getState().saves.get(id)?.state === "finished");

/** Resolves when every listed save is finished; rejects after the timeout. */
function untilFinished(editor: Editor, saveIds: readonly number[], limitMs = 300_000) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe = () => {};
  const done = new Promise<void>((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error("Synthetic save timed out")), limitMs);
    if (finishedAll(editor, saveIds)) { resolve(); return; }
    unsubscribe = editor.subscribe(() => { if (finishedAll(editor, saveIds)) resolve(); });
  }).finally(() => { clearTimeout(timeout); unsubscribe(); });
  return done;
}

type Scenario = "description" | "supersede" | "labels" | "rights";

function scenarioIntents(scenario: Scenario, ids: string[]): { intents: MetadataIntent[]; fields: string[] } {
  switch (scenario) {
    case "description": return { fields: ["metadata_description"], intents: [{ fieldId: "metadata_description", action: "overwrite", value: "Benchmark", targetIds: ids }] };
    // A pending batch, then an overwrite of the same field on the same selection.
    case "supersede": return { fields: ["metadata_description"], intents: [
      { fieldId: "metadata_description", action: "overwrite", value: "Benchmark", targetIds: ids },
      { fieldId: "metadata_description", action: "overwrite", value: "Benchmark 2", targetIds: ids }] };
    // Add, remove the same label (supersedes the add), then add another label: per-label gate keys and lanes.
    case "labels": return { fields: ["labels"], intents: [
      { fieldId: "labels", action: "add", value: "benchmark-a", targetIds: ids },
      { fieldId: "labels", action: "remove", value: "benchmark-a", targetIds: ids },
      { fieldId: "labels", action: "add", value: "benchmark-b", targetIds: ids }] };
    case "rights": return { fields: ["usageRights_category", "metadata_byline", "metadata_credit", "metadata_imageType"],
      intents: [{ fieldId: "usageRights_category", action: "overwrite", value: rightsValue, targetIds: ids }] };
  }
}

/** Whole-run V8 profile (EDITING_PROFILE_RUN=1): top self-time functions, for diagnosing settle-time scaling. */
async function startProfile() {
  const { Session } = await import("node:inspector");
  const session = new Session();
  session.connect();
  const post = (method: string, params?: object) => new Promise<{ profile: { nodes: Array<{ id: number; callFrame: { functionName: string; url: string; lineNumber: number } }>; samples: number[]; timeDeltas: number[] } }>(
    (resolve, reject) => session.post(method, params, (error, value) => error ? reject(error) : resolve(value as never)));
  await post("Profiler.enable");
  await post("Profiler.setSamplingInterval", { interval: 1000 });
  await post("Profiler.start");
  return async () => {
    const { profile } = await post("Profiler.stop");
    session.disconnect();
    const names = new Map(profile.nodes.map(node => [node.id, `${node.callFrame.functionName || "(anon)"}@${node.callFrame.url.split("/").slice(-1)[0]}:${node.callFrame.lineNumber + 1}`]));
    const self = new Map<string, number>();
    profile.samples.forEach((id, index) => self.set(names.get(id)!, (self.get(names.get(id)!) ?? 0) + profile.timeDeltas[index]));
    return [...self].sort(([, left], [, right]) => right - left).slice(0, 14).map(([name, micros]) => `${name} ${(micros / 1000).toFixed(0)}ms`);
  };
}

async function benchmark(size: number, scenario: Scenario = "description") {
  const h = await harness();
  const ids = idsOf(size);
  const results: Array<Record<string, number>> = [];
  const { intents, fields } = scenarioIntents(scenario, ids);

  for (let run = 0; run < 6; run++) {
    h.reset(ids);
    const editor = h.createEditor();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let selectorCalls = 0;
    let renders = 0;
    let notificationStart = 0;
    const notificationTimes: number[] = [];
    // Time inside every store.setState (the receipt rebuild runs in its updater) including listeners.
    const stateTimes: number[] = [];
    const originalSetState = editor.setState;
    editor.setState = ((...args: Parameters<typeof originalSetState>) => {
      const started = performance.now();
      try { return originalSetState(...args); } finally { stateTimes.push(performance.now() - started); }
    }) as typeof originalSetState;
    const unsubscribeStart = editor.subscribe(() => { notificationStart = performance.now(); });
    // The work journal rewrites its whole record on every item event: count the writes and the characters they carry.
    const journalWrites = { count: 0, chars: 0, ms: 0 };
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      const at = performance.now();
      journalWrites.count++; journalWrites.chars += value.length;
      if (process.env.EDITING_DROP_JOURNAL !== "1") originalSetItem.call(this, key, value);
      journalWrites.ms += performance.now() - at;
    };
    function Subscriber() {
      const retained = useStore(editor, state => {
        selectorCalls++;
        return !state.hasPendingFields(ids, fields);
      });
      renders++;
      return createElement("span", { "data-retained": retained });
    }
    flushSync(() => root.render(createElement("div", null, ...Array.from({ length: 20 }, (_, index) => createElement(Subscriber, { key: index })))));
    expect(container.querySelectorAll("span")).toHaveLength(20);
    const unsubscribeEnd = editor.subscribe(() => { notificationTimes.push(performance.now() - notificationStart); });
    const stopProfile = process.env.EDITING_PROFILE_RUN === "1" && run === 1 ? await startProfile() : undefined;
    try {
      const started = performance.now();
      const submitMs: number[] = [];
      const saveIds = intents.map(intent => {
        const at = performance.now();
        const saveId = editor.getState().submit(intent);
        submitMs.push(performance.now() - at);
        expect(saveId).toBeDefined();
        return saveId!;
      });
      const finished = untilFinished(editor, saveIds);
      await finished;
      const settleMs = performance.now() - started;
      if (stopProfile) process.stdout.write(`PROFILE-RUN ${scenario} ${size}: ${JSON.stringify(await stopProfile())}\n`);
      const last = editor.getState().saves.get(saveIds.at(-1)!)!;
      expect(last.items.filter(item => item.observation === "observed")).toHaveLength(size);
      const superseded = editor.getState().saves.get(saveIds[0])!.items.filter(item => item.observation === "superseded").length;
      if (scenario === "description") expect([...h.values.values()].every(value => value.description === "Benchmark")).toBe(true);
      if (scenario === "supersede") expect([...h.values.values()].every(value => value.description === "Benchmark 2")).toBe(true);
      if (scenario === "labels") expect(ids.every(id => [...h.labels.get(id) ?? []].join() === "benchmark-b")).toBe(true);
      if (scenario === "rights") expect(ids.every(id => h.rights.get(id)?.creator === rightsValue.creator && h.values.get(id)?.byline === rightsValue.creator)).toBe(true);

      const scheduler = h.createEditScheduler();
      const action = scheduler.submit({ priority: "bulk", items: ids.map(imageId => ({ imageId, run: async () => "done" as const })) });
      const stopStarted = performance.now();
      const stopped = action.stop(ids.slice(-50));
      const stopMs = performance.now() - stopStarted;
      const outcomes = await action.done;
      expect(stopped).toHaveLength(50);
      expect([...outcomes.values()].filter(outcome => outcome === "stopped")).toHaveLength(50);
      expect(outcomes.size).toBe(size);
      expect(h.unexpected()).toBe(1);
      expect(h.socketAttempts()).toBe(1);
      const sample: Record<string, number> = { submitMs: submitMs[0], ...(submitMs.length > 1 && { submit2Ms: submitMs[1] }), ...(submitMs.length > 2 && { submit3Ms: submitMs[2] }),
        settleMs, stop50Ms: stopMs, notificationMaxMs: Math.max(...notificationTimes),
        notificationTotalMs: notificationTimes.reduce((total, value) => total + value, 0), updates: notificationTimes.length, selectorCalls, renders,
        setStateCalls: stateTimes.length, setStateTotalMs: stateTimes.reduce((total, value) => total + value, 0), setStateMaxMs: Math.max(0, ...stateTimes),
        writes: h.mutations(), supersededItems: superseded, journalWrites: journalWrites.count, journalMChars: journalWrites.chars / 1e6, journalSetItemMs: journalWrites.ms };
      process.stdout.write(`${scenario} ${size} targets ${run === 0 ? "warm-up" : `run ${run}`}: ${JSON.stringify(sample)}\n`);
      if (run > 0) results.push(sample);
    } finally {
      Storage.prototype.setItem = originalSetItem;
      unsubscribeEnd();
      unsubscribeStart();
      flushSync(() => root.unmount());
      container.remove();
      editor.getState().dispose();
      h.resetImageFreshnessForTests();
      sessionStorage.clear();
    }
  }
  const summary = Object.fromEntries(Object.keys(results[0]).map(key => {
    const sorted = results.map(result => result[key]).sort((left, right) => left - right);
    return [key, { min: sorted[0], median: sorted[2], max: sorted[4] }];
  }));
  process.stdout.write(`${scenario} ${size} targets summary: ${JSON.stringify(summary)}\n`);
}

it("benchmarks 1000 targets", async () => { await benchmark(1_000); });
it("benchmarks selection-cap targets", async () => {
  const { SELECTION_CAP } = await import("../../src/constants/tuning");
  await benchmark(SELECTION_CAP);
});
it("benchmarks a pending batch then a superseding edit at 1000 targets", async () => { await benchmark(1_000, "supersede"); });
it("benchmarks a pending batch then a superseding edit at selection-cap targets", async () => {
  const { SELECTION_CAP } = await import("../../src/constants/tuning");
  await benchmark(SELECTION_CAP, "supersede");
});
it("benchmarks label add, remove and second add at 1000 targets", async () => { await benchmark(1_000, "labels"); });
it.skipIf(!process.env.EDITING_LABEL_SIZE)("benchmarks label add, remove and second add at EDITING_LABEL_SIZE targets", async () => {
  await benchmark(Number(process.env.EDITING_LABEL_SIZE), "labels");
});
it("benchmarks label add, remove and second add at selection-cap targets", async () => {
  const { SELECTION_CAP } = await import("../../src/constants/tuning");
  await benchmark(SELECTION_CAP, "labels");
});
it("benchmarks a Rights save at 1000 targets", async () => { await benchmark(1_000, "rights"); });
it("benchmarks a Rights save at selection-cap targets", async () => {
  const { SELECTION_CAP } = await import("../../src/constants/tuning");
  await benchmark(SELECTION_CAP, "rights");
});

// --- Extended cases (EDITING_EXTENDED=1) --------------------------------------------------

const waitFor = async (until: () => boolean, limitMs = 120_000) => {
  const started = performance.now();
  while (!until()) {
    if (performance.now() - started > limitMs) throw new Error("waitFor timed out");
    await new Promise(resolve => setTimeout(resolve, 1));
  }
};

/** M1: self and caller-inclusive time inside store.submit, sampled by the V8 profiler (synchronous in-process session). */
async function profileSubmit(label: string, size: number, scenario: Scenario, submitIndex: number, iterations: number) {
  const { Session } = await import("node:inspector");
  const h = await harness();
  const ids = idsOf(size);
  const { intents } = scenarioIntents(scenario, ids);
  h.reset(ids);
  // Editors are built without yielding, so nothing is sent before the profiled submit (a pending batch).
  const editors = Array.from({ length: iterations }, () => {
    const editor = h.createEditor();
    for (const intent of intents.slice(0, submitIndex)) editor.getState().submit(intent);
    return editor;
  });
  const session = new Session();
  session.connect();
  const post = (method: string, params?: object) => {
    let result: unknown, failure: Error | null = null;
    session.post(method, params, (error, value) => { failure = error; result = value; });
    if (failure) throw failure;
    return result as { profile: { nodes: Array<{ id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }>; samples: number[]; timeDeltas: number[] } };
  };
  post("Profiler.enable");
  post("Profiler.setSamplingInterval", { interval: 50 });
  post("Profiler.start");
  const timings: number[] = [];
  for (const editor of editors) {
    const at = performance.now();
    editor.getState().submit(intents[submitIndex]);
    timings.push(performance.now() - at);
  }
  const { profile } = post("Profiler.stop");
  post("Profiler.disable");
  session.disconnect();
  for (const editor of editors) editor.getState().dispose();
  h.resetImageFreshnessForTests();
  sessionStorage.clear();

  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const parent = new Map<number, number>();
  for (const node of profile.nodes) for (const child of node.children ?? []) parent.set(child, node.id);
  const nameOf = (id: number) => { const { callFrame } = nodes.get(id)!; return `${callFrame.functionName || "(anon)"}@${callFrame.url.split("/").slice(-1)[0]}:${callFrame.lineNumber + 1}`; };
  const self = new Map<string, number>();
  const inclusive = new Map<string, number>();
  let total = 0;
  profile.samples.forEach((nodeId, index) => {
    const chain: number[] = [];
    for (let at: number | undefined = nodeId; at !== undefined; at = parent.get(at)) chain.push(at);
    const submitAt = chain.findIndex(id => nodes.get(id)!.callFrame.functionName === "submit" && nodes.get(id)!.callFrame.url.includes("metadata-editor-store"));
    if (submitAt < 0) return;
    const delta = profile.timeDeltas[index];
    total += delta;
    self.set(nameOf(nodeId), (self.get(nameOf(nodeId)) ?? 0) + delta);
    const child = submitAt > 0 ? chain[submitAt - 1] : nodeId;
    inclusive.set(nameOf(child), (inclusive.get(nameOf(child)) ?? 0) + delta);
  });
  const top = (map: Map<string, number>) => [...map].sort(([, left], [, right]) => right - left).slice(0, 8).map(([name, micros]) => `${name} ${(micros / 1000 / iterations).toFixed(2)}ms`);
  const sorted = [...timings].sort((left, right) => left - right);
  process.stdout.write(`PROFILE ${label}: submit median ${sorted[Math.floor(sorted.length / 2)].toFixed(2)}ms over ${iterations}; sampled in-submit ${(total / 1000 / iterations).toFixed(2)}ms/submit\n`
    + `  direct callees (inclusive, per submit): ${JSON.stringify(top(inclusive))}\n  self (per submit): ${JSON.stringify(top(self))}\n`);
}

it.skipIf(!extended)("M1 profiles synchronous submit cost", async () => {
  const { SELECTION_CAP } = await import("../../src/constants/tuning");
  for (const size of [1_000, SELECTION_CAP]) {
    await profileSubmit(`description first submit @${size}`, size, "description", 0, 25);
    await profileSubmit(`supersede second submit @${size}`, size, "supersede", 1, 25);
    await profileSubmit(`label add first submit @${size}`, size, "labels", 0, 25);
    await profileSubmit(`label remove (flip) second submit @${size}`, size, "labels", 1, 25);
    await profileSubmit(`label add other third submit @${size}`, size, "labels", 2, 25);
    await profileSubmit(`rights first submit @${size}`, size, "rights", 0, 25);
  }
}, 600_000);

/** M3: wait from a manual edit to its PUT while a SELECTION_CAP batch is in flight, by the edited image's position in the batch. */
async function queueJump(batch: "rights" | "keywords", position: number | "outside", latencyMs: number) {
  const { SELECTION_CAP } = await import("../../src/constants/tuning");
  const h = await harness();
  const ids = idsOf(SELECTION_CAP + 1);
  h.latency.read = latencyMs; h.latency.write = latencyMs;
  h.reset(ids);
  const targets = ids.slice(0, SELECTION_CAP);
  const editor = h.createEditor();
  try {
    const batchStarted = performance.now();
    const batchId = editor.getState().submit(batch === "rights"
      ? { fieldId: "usageRights_category", action: "overwrite", value: rightsValue, targetIds: targets }
      : { fieldId: "metadata_keywords", action: "add", value: ["batch-keyword"], targetIds: targets })!;
    // The batch has started sending; the manual edit then comes from a user.
    await waitFor(() => h.mutations() >= 20);
    const image = position === "outside" ? ids[SELECTION_CAP] : ids[position];
    const manualField = batch === "rights" ? { fieldId: "metadata_description" as const, action: "overwrite" as const, value: "Manual" }
      : { fieldId: "metadata_keywords" as const, action: "add" as const, value: ["manual-keyword"] };
    const before = h.mutations();
    const at = performance.now();
    const manualId = editor.getState().submit({ ...manualField, targetIds: [image] }, false, undefined, "user")!;
    const mark = (entry: Logged) => entry.id === image && entry.body !== undefined && (entry.body.includes("Manual") || entry.body.includes("manual-keyword"));
    await waitFor(() => h.log.some(mark));
    const sent = h.log.find(mark)!;
    const batchWrites = h.log.filter(entry => entry.t <= sent.t && (entry.route === "metadata" || entry.route === "usage-rights")).length - 1;
    process.stdout.write(`M3 ${batch} batch, manual edit on ${position}: wait ${(sent.t - at).toFixed(0)}ms; batch writes started before it ${batchWrites} of ${SELECTION_CAP}; `
      + `batch elapsed at manual PUT ${(sent.t - batchStarted).toFixed(0)}ms; writes between submit and PUT ${h.log.filter(entry => entry.t <= sent.t).length - before}\n`);
    editor.getState().stop(batchId);
    await untilFinished(editor, [manualId], 60_000);
  } finally {
    editor.getState().dispose();
    h.resetImageFreshnessForTests();
    sessionStorage.clear();
  }
}

it.skipIf(!extended)("M3 queue-jump reach behind a selection-cap batch", async () => {
  const latency = Number(process.env.EDITING_LATENCY_MS ?? 5);
  for (const batch of ["rights", "keywords"] as const) {
    for (const position of ["outside", 0, 1_500, 3_150, 3_300, 4_999] as const) await queueJump(batch, position, latency);
  }
}, 1_800_000);

/** M4: virtual-time run of a batch with slow pre-send reads against the 120 s dispatch deadline. */
async function deadlineRun(size: number, readMs: number, writeMs: number) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  const h = await harness();
  const ids = idsOf(size);
  h.latency.read = readMs; h.latency.write = writeMs;
  h.reset(ids);
  const editor = h.createEditor();
  try {
    const saveId = editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "Deadline", targetIds: ids })!;
    let virtual = 0;
    let firstStop: number | undefined;
    const notSent = () => editor.getState().saves.get(saveId)!.items.filter(item => item.state === "stopped" || item.state === "not-started").length;
    const series: string[] = [];
    while (editor.getState().saves.get(saveId)!.state !== "finished" && virtual < 1_200_000) {
      await vi.advanceTimersByTimeAsync(250);
      virtual += 250;
      if (virtual % 30_000 === 0) series.push(`${virtual / 1000}s:${h.mutations()}`);
      if (firstStop === undefined && notSent() > 0) firstStop = virtual;
    }
    const save = editor.getState().saves.get(saveId)!;
    const count = (state: string) => save.items.filter(item => item.state === state).length;
    process.stdout.write(`M4 N=${size} preSendRead=${readMs}ms (x2 reads) write=${writeMs}ms: finished=${save.state === "finished"} virtual ${(virtual / 1000).toFixed(0)}s; PUTs sent ${h.mutations()}; `
      + `not sent (stopped/not-started) ${notSent()}; first not-sent at ${firstStop === undefined ? "never" : `${(firstStop / 1000).toFixed(0)}s`}; accepted ${count("accepted-awaiting-visibility")}; `
      + `observed ${save.items.filter(item => item.observation === "observed").length}; PUTs by virtual time ${series.join(" ")}\n`);
  } finally {
    editor.getState().dispose();
    h.resetImageFreshnessForTests();
    sessionStorage.clear();
    vi.useRealTimers();
  }
}

it.skipIf(!extended)("M4 dispatch deadline against slow pre-send reads", async () => {
  for (const [size, read] of [[100, 1_000], [100, 11_000], [100, 13_000], [100, 20_000], [200, 10_000], [1_000, 250], [1_000, 500], [1_000, 1_000], [5_000, 50], [5_000, 100], [5_000, 250], [5_000, 500]] as const) await deadlineRun(size, read, 100);
}, 1_800_000);

/** M5: manual Byline edits during a pending publisher Rights save are sent at once and re-set once after the derived POST. */
it.skipIf(!extended)("M5 Rights re-assert writes", async () => {
  const h = await harness();
  const ids = idsOf(100);
  const edited = [ids[60], ids[80], ids[99]];
  h.latency.read = 20; h.latency.write = 20;
  h.reset(ids);
  const editor = h.createEditor();
  try {
    const at = performance.now();
    const rightsId = editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value: rightsValue, targetIds: ids })!;
    await waitFor(() => h.mutations() >= 5);
    const bylineIds = edited.map(id => editor.getState().submit({ fieldId: "metadata_byline", action: "overwrite", value: "Manual Byline", targetIds: [id] }, false, undefined, "user")!);
    // The middle image also gets a Credit edit: one extra write per edited field is expected.
    bylineIds.push(editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Manual Credit", targetIds: [edited[1]] }, false, undefined, "user")!);
    const manualAt = performance.now();
    await untilFinished(editor, [rightsId, ...bylineIds]);
    // A re-assert is a later save created after the derived write; wait until every save is finished and writes stop.
    let quietSince = performance.now();
    let seen = h.mutations();
    while (performance.now() - quietSince < 1_500) {
      await new Promise(resolve => setTimeout(resolve, 50));
      const unfinished = [...editor.getState().saves.values()].some(save => save.state !== "finished");
      if (h.mutations() !== seen || unfinished) { seen = h.mutations(); quietSince = performance.now(); }
    }
    const lastWrite = Math.max(...h.log.map(entry => entry.t));
    const per = (id: string) => ({ rights: h.log.filter(entry => entry.id === id && entry.route === "usage-rights").length,
      derived: h.log.filter(entry => entry.id === id && entry.route === "metadata/set-from-usage-rights").length,
      byline: h.log.filter(entry => entry.id === id && entry.route === "metadata" && entry.body?.includes("Manual Byline")).length,
      metadataPuts: h.log.filter(entry => entry.id === id && entry.route === "metadata").map(entry => { const data = JSON.parse(entry.body ?? "{}").data ?? {}; return `${((entry.t - manualAt)).toFixed(0)}ms:byline=${data.byline ?? "-"},credit=${data.credit ?? "-"}`; }) });
    const manualPut = Math.min(...h.log.filter(entry => entry.route === "metadata" && entry.body?.includes("Manual Byline")).map(entry => entry.t));
    process.stdout.write(`M5 edited ${JSON.stringify(edited.map(per))}; unedited sample ${JSON.stringify(per(ids[10]))}; `
      + `first manual byline PUT ${(manualPut - manualAt).toFixed(0)}ms after submit; last write ${(lastWrite - at).toFixed(0)}ms after Rights submit; `
      + `final bylines ${JSON.stringify(edited.map(id => h.values.get(id)?.byline))}; final credits ${JSON.stringify(edited.map(id => h.values.get(id)?.credit))}; unedited byline ${JSON.stringify(h.values.get(ids[10])?.byline)}; `
      + `Rights acknowledged at manual submit ${h.log.filter(entry => entry.route === "usage-rights" && entry.t <= manualAt).length} of 100; `
      + `reapplied ${editor.getState().saves.get(rightsId)?.reapplied}; total writes ${h.mutations()}\n`);
  } finally {
    editor.getState().dispose();
    h.resetImageFreshnessForTests();
    sessionStorage.clear();
  }
}, 300_000);

/** B6: seeded last-edit-wins fuzz. A model applies each submitted intent in submission order and predicts the stored state. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function fuzz(seed: number, operations: number) {
  const h = await harness();
  const ids = idsOf(100);
  const cohort = ids.slice(0, 20);
  const random = seeded(seed);
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  h.latency.read = 2; h.latency.write = 2;
  h.reset(ids);
  type Model = { description?: string; title?: string; keywords: Set<string>; labels: Set<string>; byline?: string; credit?: string; imageType?: string; rightsCreator?: string };
  const model = new Map(ids.map(id => [id, { keywords: new Set<string>(), labels: new Set<string>() } as Model]));
  const editor = h.createEditor();
  const saveIds: number[] = [];
  const submitted: string[] = [];
  let refused = 0;
  const timeline = new Map<string, string[]>();
  const history = new Map<string, Array<{ kind: string; value: string }>>();
  const t0 = performance.now();
  const submit = (intent: MetadataIntent, manual: boolean) => {
    const saveId = manual ? editor.getState().submit(intent, false, undefined, "user") : editor.getState().submit(intent);
    if (saveId === undefined) { refused++; return false; }
    saveIds.push(saveId);
    return true;
  };
  try {
    for (let step = 0; step < operations; step++) {
      const batch = random() < 0.1;
      const targets = batch ? ids : [...cohort].sort(() => random() - 0.5).slice(0, 1 + Math.floor(random() * 3));
      const manual = !batch;
      const kind = pick(["description", "title", "keywords-add", "keywords-overwrite", "label-add", "label-remove", "rights", "byline", "credit"] as const);
      const tag = `${kind}-${step}`;
      let intent: MetadataIntent;
      let apply: (entry: Model) => void;
      switch (kind) {
        case "description": intent = { fieldId: "metadata_description", action: "overwrite", value: tag, targetIds: targets }; apply = entry => { entry.description = tag; }; break;
        case "title": intent = { fieldId: "metadata_title", action: "overwrite", value: tag, targetIds: targets }; apply = entry => { entry.title = tag; }; break;
        case "keywords-add": intent = { fieldId: "metadata_keywords", action: "add", value: [tag], targetIds: targets }; apply = entry => { entry.keywords.add(tag); }; break;
        case "keywords-overwrite": intent = { fieldId: "metadata_keywords", action: "overwrite", value: [tag], targetIds: targets }; apply = entry => { entry.keywords = new Set([tag]); }; break;
        case "label-add": { const label = `l${Math.floor(random() * 4)}`; intent = { fieldId: "labels", action: "add", value: label, targetIds: targets }; apply = entry => { entry.labels.add(label); }; break; }
        case "label-remove": { const label = `l${Math.floor(random() * 4)}`; intent = { fieldId: "labels", action: "remove", value: label, targetIds: targets }; apply = entry => { entry.labels.delete(label); }; break; }
        case "rights": intent = { fieldId: "usageRights_category", action: "overwrite", value: { ...rightsValue, creator: `C-${tag}`, publication: `P-${tag}` }, targetIds: targets };
          apply = entry => { entry.rightsCreator = `C-${tag}`; entry.byline = `C-${tag}`; entry.credit = `P-${tag}`; entry.imageType = "Photograph"; }; break;
        case "byline": intent = { fieldId: "metadata_byline", action: "overwrite", value: tag, targetIds: targets }; apply = entry => { entry.byline = tag; }; break;
        case "credit": intent = { fieldId: "metadata_credit", action: "overwrite", value: tag, targetIds: targets }; apply = entry => { entry.credit = tag; }; break;
      }
      if (submit(intent, manual)) {
        for (const id of targets) { apply(model.get(id)!); (history.get(id) ?? history.set(id, []).get(id)!).push({ kind, value: tag }); (timeline.get(id) ?? timeline.set(id, []).get(id)!).push(`${(performance.now() - t0).toFixed(0)}ms SUBMIT ${tag}${batch ? " (batch)" : ""}`); }
        submitted.push(`${step}:${kind}:${targets.length}`);
      }
      if (random() < 0.6) await new Promise(resolve => setTimeout(resolve, Math.floor(random() * 8)));
    }
    await untilFinished(editor, saveIds, 300_000);
    let quietSince = performance.now();
    let seen = h.mutations();
    while (performance.now() - quietSince < 800) {
      await new Promise(resolve => setTimeout(resolve, 50));
      const unfinished = [...editor.getState().saves.values()].some(save => save.state !== "finished");
      if (h.mutations() !== seen || unfinished) { seen = h.mutations(); quietSince = performance.now(); }
    }
    const diffs: string[] = [];
    const reasserted: string[] = [];
    // Decision 5 / R3: a manual Byline or Credit made while an earlier Rights save is pending wins over a newer Rights save's derived value.
    const explained = (id: string, key: "byline" | "credit", got: unknown) => {
      const events = history.get(id) ?? [];
      const lastRights = events.map(event => event.kind).lastIndexOf("rights");
      const at = events.findIndex(event => event.kind === key && event.value === got);
      return at > 0 && at < lastRights && events.slice(0, at).some(event => event.kind === "rights");
    };
    const norm = (set: Iterable<string> | undefined) => [...set ?? []].sort().join(",");
    for (const id of ids) {
      const want = model.get(id)!;
      const got = h.values.get(id) ?? {};
      const stored = { description: got.description, title: got.title, byline: got.byline, credit: got.credit, imageType: got.imageType };
      for (const key of ["description", "title", "byline", "credit", "imageType"] as const) {
        if ((stored[key] ?? undefined) === (want[key] ?? undefined)) continue;
        if ((key === "byline" || key === "credit") && explained(id, key, stored[key])) reasserted.push(`${id} ${key}`);
        else diffs.push(`${id} ${key}: want ${want[key]} got ${stored[key]}`);
      }
      if (norm(got.keywords as string[] | undefined) !== norm(want.keywords)) diffs.push(`${id} keywords: want [${norm(want.keywords)}] got [${norm(got.keywords as string[] | undefined)}]`);
      if (norm(h.labels.get(id)) !== norm(want.labels)) diffs.push(`${id} labels: want [${norm(want.labels)}] got [${norm(h.labels.get(id))}]`);
      if ((h.rights.get(id)?.creator ?? undefined) !== want.rightsCreator) diffs.push(`${id} rights: want ${want.rightsCreator} got ${h.rights.get(id)?.creator}`);
    }
    if (diffs.length && process.env.EDITING_FUZZ_TRACE) {
      const id = diffs[0].split(" ")[0];
      const writes = h.log.filter(entry => entry.id === id).map(entry => { const data = entry.body ? JSON.parse(entry.body).data : undefined; return { at: entry.t - t0, text: `${(entry.t - t0).toFixed(0)}ms ${entry.method} ${entry.route} ${JSON.stringify(data && !Array.isArray(data) ? { byline: data.byline, credit: data.credit, imageType: data.imageType, creator: data.creator } : data)}` }; });
      const readEvents = h.reads.filter(entry => entry.id === id).map(entry => ({ at: entry.t - t0, text: `${(entry.t - t0).toFixed(0)}ms   read byline=${entry.byline ?? "-"} imageType=${entry.imageType ?? "-"}` }));
      const events = [...readEvents, ...(timeline.get(id) ?? []).map(text => ({ at: Number.parseFloat(text), text })), ...writes].sort((left, right) => left.at - right.at);
      process.stdout.write(`B6 TRACE ${id}:\n${events.map(event => `  ${event.text}`).join("\n")}\n`);
    }
    const unfinished = [...editor.getState().saves.values()].filter(save => save.state !== "finished").length;
    process.stdout.write(`B6 seed ${seed}: ops ${submitted.length} (refused ${refused}), batches ${submitted.filter(entry => entry.endsWith(":100")).length}, writes ${h.mutations()}, `
      + `unfinished saves ${unfinished}, unexpected requests ${h.unexpected() - 1}, re-assert-explained ${reasserted.length}, mismatches ${diffs.length}${diffs.length ? `; first: ${diffs.slice(0, 6).join(" | ")}` : ""}\n`);
    return diffs.length;
  } finally {
    editor.getState().dispose();
    h.resetImageFreshnessForTests();
    sessionStorage.clear();
  }
}

it.skipIf(!extended)("B6 last-edit-wins fuzz", async () => {
  const seeds = (process.env.EDITING_FUZZ_SEEDS ?? "1,2,3,4,5").split(",").map(Number);
  let total = 0;
  for (const seed of seeds) total += await fuzz(seed, Number(process.env.EDITING_FUZZ_OPS ?? 300));
  expect(total).toBe(0);
}, 1_800_000);

/** KUP-059: one image, a Rights save, then a manual Byline after `delay` ms; counts final states that lost derived Credit or Image type. */
async function windowSweep(latencyMs: number, delays: number[], repeats: number) {
  const h = await harness();
  const ids = idsOf(1);
  h.latency.read = latencyMs; h.latency.write = latencyMs;
  const rows: string[] = [];
  for (const delay of delays) {
    let lost = 0, bylineWrong = 0;
    for (let repeat = 0; repeat < repeats; repeat++) {
      h.reset(ids);
      const editor = h.createEditor();
      try {
        const rightsId = editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value: rightsValue, targetIds: ids })!;
        await new Promise(resolve => setTimeout(resolve, delay));
        const bylineId = editor.getState().submit({ fieldId: "metadata_byline", action: "overwrite", value: "Manual Byline", targetIds: ids }, false, undefined, "user")!;
        await untilFinished(editor, [rightsId, bylineId], 60_000);
        let quietSince = performance.now(), seen = h.mutations();
        while (performance.now() - quietSince < latencyMs * 12 + 200) {
          await new Promise(resolve => setTimeout(resolve, 20));
          if (h.mutations() !== seen || [...editor.getState().saves.values()].some(save => save.state !== "finished")) { seen = h.mutations(); quietSince = performance.now(); }
        }
        const final = h.values.get(ids[0])!;
        if (final.credit !== rightsValue.publication || final.imageType !== "Photograph") {
          lost++;
          if (process.env.EDITING_FUZZ_TRACE && lost === 1) {
            const t0 = Math.min(...h.log.map(entry => entry.t));
            const events = [...h.log.map(entry => ({ at: entry.t, text: `WRITE ${entry.method} ${entry.route} ${entry.body && entry.route === "metadata" ? JSON.stringify({ byline: JSON.parse(entry.body).data.byline, credit: JSON.parse(entry.body).data.credit, imageType: JSON.parse(entry.body).data.imageType }) : ""}` })),
              ...h.reads.map(entry => ({ at: entry.t, text: `READ byline=${entry.byline ?? "-"} imageType=${entry.imageType ?? "-"}` }))].sort((left, right) => left.at - right.at);
            process.stdout.write(`KUP059 TRACE delay ${delay}:\n${events.map(event => `  ${(event.at - t0).toFixed(0)}ms ${event.text}`).join("\n")}\n`);
          }
        }
        if (final.byline !== "Manual Byline") bylineWrong++;
      } finally {
        editor.getState().dispose();
        h.resetImageFreshnessForTests();
        sessionStorage.clear();
      }
    }
    rows.push(`${delay}ms:${lost}${bylineWrong ? `(byline wrong ${bylineWrong})` : ""}`);
  }
  process.stdout.write(`KUP059 latency ${latencyMs}ms, ${repeats} repeats per delay, lost derived Credit/Image type by Byline delay: ${rows.join(" ")}\n`);
}

it.skipIf(!extended)("KUP-059 window sweep", async () => {
  await windowSweep(5, [0, 5, 10, 15, 20, 25, 30, 40, 60], 8);
  await windowSweep(20, [0, 20, 40, 60, 80, 100, 120, 160, 240], 5);
}, 900_000);
