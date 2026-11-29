import { Socket } from "node:net";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, expect, it, vi } from "vitest";
import { useStore } from "zustand";

const metadataOrigin = "https://metadata.example.test";
const authOrigin = "https://auth.example.test";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function benchmark(size: number) {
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
  let unexpectedRequests = 0;
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET" && input === "/api") return Response.json({ links: [
      { rel: "edits", href: metadataOrigin }, { rel: "session", href: `${authOrigin}/session` },
    ] });
    if (method === "GET" && input === "/grid-auth/session") return Response.json({ data: { user: { permissions: {} } } });
    const image = /^\/api\/images\/(fixture-\d+)$/.exec(input);
    if (method === "GET" && image) return Response.json({ data: { id: image[1], originalMetadata: {} },
      links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${image[1]}` }] });
    const source = /^\/grid-metadata\/metadata\/(fixture-\d+)(\/metadata)?$/.exec(input);
    if (source && values.has(source[1])) {
      if (method === "GET" && !source[2]) return Response.json({ data: { metadata: {
        uri: `${metadataOrigin}/metadata/${source[1]}/metadata`, data: values.get(source[1]),
      } } });
      if (method === "PUT" && source[2]) {
        const next = JSON.parse(String(init?.body)).data as Record<string, unknown>;
        values.set(source[1], next);
        return Response.json({ data: next });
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
  const ids = Array.from({ length: size }, (_, index) => `fixture-${index}`);
  const results: Array<Record<string, number>> = [];
  await expect(fetch("https://unexpected.example.test/")).rejects.toThrow("Unexpected request");

  for (let run = 0; run < 6; run++) {
    values.clear();
    for (const id of ids) values.set(id, {});
    const editor = createMetadataEditorStore(executeGridCommand, {
      readImages: async requested => requested.map(id => {
        const metadata = structuredClone(values.get(id)!);
        const image = { id, metadata, userMetadata: { metadata, lastModified: metadata.description ? "2026-01-01T00:00:01Z" : "2026-01-01T00:00:00Z" },
          uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
        const overlay = { resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] } };
        stampImageRead(image, overlay, captureImageRead(), "lean");
        attachEnrichment(image, overlay);
        return image;
      }),
      publishImages: () => {},
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const fields = ["metadata_description"];
    let selectorCalls = 0;
    let renders = 0;
    let notificationStart = 0;
    const notificationTimes: number[] = [];
    const unsubscribeStart = editor.subscribe(() => { notificationStart = performance.now(); });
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
    let id: number | undefined;
    let unsubscribeFinished = () => {};
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const finished = new Promise<void>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error("Synthetic save timed out")), 300_000);
      unsubscribeFinished = editor.subscribe(state => {
        if (id !== undefined && state.saves.get(id)?.state === "finished") resolve();
      });
    });
    try {
      const started = performance.now();
      id = editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "Benchmark", targetIds: ids });
      const submitMs = performance.now() - started;
      expect(id).toBeDefined();
      await finished;
      const settleMs = performance.now() - started;
      expect(editor.getState().saves.get(id!)?.items.filter(item => item.observation === "observed")).toHaveLength(size);
      expect([...values.values()].every(value => value.description === "Benchmark")).toBe(true);

      const scheduler = createEditScheduler();
      const action = scheduler.submit({ priority: "bulk", items: ids.map(imageId => ({ imageId, run: async () => "done" as const })) });
      const stopStarted = performance.now();
      const stopped = action.stop(ids.slice(-50));
      const stopMs = performance.now() - stopStarted;
      const outcomes = await action.done;
      expect(stopped).toHaveLength(50);
      expect([...outcomes.values()].filter(outcome => outcome === "stopped")).toHaveLength(50);
      expect(outcomes.size).toBe(size);
      expect(unexpectedRequests).toBe(1);
      expect(socketAttempts).toBe(1);
      const sample = { submitMs, settleMs, stop50Ms: stopMs, notificationMaxMs: Math.max(...notificationTimes),
        notificationTotalMs: notificationTimes.reduce((total, value) => total + value, 0), updates: notificationTimes.length, selectorCalls, renders };
      process.stdout.write(`${size} targets ${run === 0 ? "warm-up" : `run ${run}`}: ${JSON.stringify(sample)}\n`);
      if (run > 0) results.push(sample);
    } finally {
      clearTimeout(timeout);
      unsubscribeFinished();
      unsubscribeEnd();
      unsubscribeStart();
      flushSync(() => root.unmount());
      container.remove();
      editor.getState().dispose();
      resetImageFreshnessForTests();
      sessionStorage.clear();
    }
  }
  const summary = Object.fromEntries(Object.keys(results[0]).map(key => {
    const sorted = results.map(result => result[key]).sort((left, right) => left - right);
    return [key, { median: sorted[2], max: sorted[4] }];
  }));
  process.stdout.write(`${size} targets summary: ${JSON.stringify(summary)}\n`);
}

it("benchmarks 1000 targets", async () => { await benchmark(1_000); });
it("benchmarks selection-cap targets", async () => {
  const { SELECTION_CAP } = await import("../../src/constants/tuning");
  await benchmark(SELECTION_CAP);
});