import { expect, it, vi } from "vitest";
import { CROP_CONCURRENCY, CROP_UNCERTAIN_LOCK_MS } from "@/constants/tuning";
import type { GridCommandResult } from "@/lib/grid-commands";
import type { PreparedImageAction } from "@/lib/image-actions";
import { attachedEnrichment, attachEnrichment } from "./enrichment-store";
import type { Image } from "@/types/image";
import { createImageActionStore, resumeFullFrameWork } from "./image-action-store";
import { isCropBusy, resetCropSavesForTests } from "./crop-save-store";
import { activityIssues } from "@/lib/activity-issues";
import { acceptImageRead, captureImageRead, resetImageFreshnessForTests, stampImageRead } from "@/lib/image-read-freshness";
import { hasNewerImageCopy } from "@/lib/image-publication";
import { useSearchStore } from "./search-store";

const fullFrameIssues = () => [...activityIssues.getState().entries.values()].filter(entry => entry.kind === "full-frame");
const receipt = (id: string) => ({ id: "0_0_1200_800", date: `2026-11-26T12:34:5${id.length}.000Z` });
const intent = (ids: string[], skipped: PreparedImageAction["skipped"] = []): PreparedImageAction => ({
  operation: "full-frame", label: "Crop full frame", targetIds: [...ids, ...skipped.map(item => item.id)], eligibleIds: ids, skipped,
  commands: ids.map(imageId => ({ imageId, method: "POST", resource: "crop", body: { type: "full", source: `https://api.example.test/images/${imageId}` } })),
});
function visible(id: string): Image {
  const image = { id, source: { mimeType: "image/jpeg", dimensions: { width: 1200, height: 800 } }, uploadTime: "", uploadedBy: "", metadata: {}, exports: [{ ...receipt(id), specification: { type: "full" },
    assets: [{ mimeType: "image/jpeg", dimensions: { width: 1200, height: 800 }, file: `https://assets.example.test/${id}.jpg` }] }] } as Image;
  attachEnrichment(image, { resource: { links: [{ rel: "crops", href: `https://cropper.example.test/crops/${id}` }] } });
  return image;
}

it("keeps dispatching while acknowledged full frames await one batched visibility read", async () => {
  const ids = ["a", "bb", "ccc"];
  let reveal!: () => void;
  const revealed = new Promise<void>(resolve => { reveal = resolve; });
  let readStarted!: () => void;
  const reading = new Promise<void>(resolve => { readStarted = resolve; });
  const read = vi.fn(async (requested: string[]) => {
    readStarted();
    await revealed;
    return requested.map(visible);
  });
  const execute = vi.fn(async (command: unknown): Promise<GridCommandResult> => {
    const { imageId } = command as { imageId: string };
    if (imageId === "ccc") await reading;
    return { outcome: "acknowledged", crop: receipt(imageId) };
  });
  const store = createImageActionStore(execute, read);
  activityIssues.setState({ entries: new Map(), imageIds: new Set() });

  expect(store.getState().submitFullFrame(intent(ids, [{ id: "existing", reason: "Already has a full frame" }]))).toBe(true);
  await vi.waitFor(() => expect(store.getState().fullFrameBatches[0].receipts[2].status).toBe("acknowledged"));
  expect(read).toHaveBeenCalledOnce();
  expect(read.mock.calls[0][0]).toEqual(["a", "bb"]);
  reveal();
  await vi.waitFor(() => expect(store.getState().fullFrameBatches[0].active).toBe(false));
  expect(read.mock.calls.flatMap(([requested]) => requested).sort()).toEqual(ids);
  expect(store.getState().fullFrameBatches[0].receipts.map(item => item.status)).toEqual(["saved", "saved", "saved", "skipped"]);
  expect(fullFrameIssues()).toEqual([]);
});

it.each(["by-ID", "grouped"])("a later unrefreshed Search read cannot hide a crop confirmed by a %s read", async path => {
  const stamped = (lastModified: string, exports?: Image["exports"]) => {
    const image = Object.assign(visible("fenced"), { lastModified }, exports && { exports });
    stampImageRead(image, attachedEnrichment(image), captureImageRead(), "lean");
    return image;
  };
  const grouped = vi.fn(async () => [stamped("2026-12-20T10:00:01Z")]);
  const store = createImageActionStore(async command => ({ outcome: "acknowledged", crop: receipt((command as { imageId: string }).imageId) }),
    grouped, path === "by-ID" ? async () => stamped("2026-12-20T10:00:01Z") : undefined);
  expect(store.getState().submitFullFrame(intent(["fenced"]))).toBe(true);
  await vi.waitFor(() => expect(store.getState().fullFrameBatches[0]).toMatchObject({ active: false, receipts: [{ status: "saved" }] }));
  expect(grouped).toHaveBeenCalledTimes(path === "by-ID" ? 0 : 1);
  expect(acceptImageRead(stamped("2026-12-20T10:00:00Z", []))?.exports).toHaveLength(1);
  const newer = stamped("2026-12-20T10:00:02Z", []);
  expect(acceptImageRead(newer)).toBe(newer);
  // A lagging Search copy does not outrank the by-ID body, but one with a newer image version does.
  const byId = stamped("2026-12-20T10:00:01Z");
  stampImageRead(byId, attachedEnrichment(byId), 0, "full");
  useSearchStore.setState({ results: [stamped("2026-12-20T10:00:01Z")], imagePositions: new Map([["fenced", 0]]), bufferOffset: 0 });
  expect(hasNewerImageCopy(byId, true)).toBe(false);
  useSearchStore.setState({ results: [stamped("2026-12-20T10:00:03Z")] });
  expect(hasNewerImageCopy(byId, true)).toBe(true);
  useSearchStore.setState({ results: [], imagePositions: new Map() });
  resetImageFreshnessForTests();
});

it("after a reload sends only unsent full frames, observes acknowledged ones and locks one sent without an answer", async () => {
  let storage = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  });
  vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: object, callback: (lock: object) => unknown) => Promise.resolve(callback({})) } });
  const never = new Promise<never>(() => {});
  vi.useFakeTimers({ toFake: ["setTimeout", "performance", "Date"] });
  try {
    // a: acknowledged; b: POST sent, no answer; c: still checking the image; d: not started.
    const first = createImageActionStore(async (command, _rights, _derived, dispatch) => {
      const { imageId } = command as { imageId: string };
      if (imageId === "c" || imageId === "d") await never;
      dispatch?.onPost?.();
      if (imageId === "b") await never;
      return { outcome: "acknowledged", crop: receipt(imageId) };
    }, async () => []);
    expect(first.getState().submitFullFrame(intent(["a", "b", "c", "d"]))).toBe(true);
    await vi.waitFor(() => expect(first.getState().fullFrameBatches[0].receipts.map(item => item.status)).toEqual(["acknowledged", "working", "preflight", "queued"]));
    // Reload preserves storage but discards the old page's queued polls.
    vi.clearAllTimers();
    storage = new Map(storage);
    resetCropSavesForTests();

    const sent: string[] = [];
    activityIssues.setState({ entries: new Map(), imageIds: new Set() });
    const second = createImageActionStore(async command => {
      const { imageId } = command as { imageId: string };
      sent.push(imageId);
      return { outcome: "acknowledged", crop: receipt(imageId) };
    }, async requested => requested.filter(id => id !== "b").map(visible));
    await resumeFullFrameWork(second);
    await vi.waitFor(() => expect(second.getState().fullFrameBatches[0].receipts.map(item => item.status)).toEqual(["saved", "uncertain", "saved", "saved"]));
    expect(sent.sort()).toEqual(["c", "d"]);
    expect(isCropBusy("b")).toBe(true);
    // The unanswered POST is watched for its visibility window, then the batch ends.
    await vi.advanceTimersByTimeAsync(70_000);
    expect(second.getState().fullFrameBatches[0].active).toBe(false);
    expect(fullFrameIssues()).toMatchObject([{ kind: "full-frame", outcomeClass: "uncertain", imageIds: ["b"], count: 1 }]);
    // The unanswered POST can run for the whole crop timeout, so the image stays locked beyond the shorter uncertainty window.
    await vi.advanceTimersByTimeAsync(CROP_UNCERTAIN_LOCK_MS);
    expect(isCropBusy("b")).toBe(true);
    expect([...storage.keys()].filter(key => key.startsWith("kupua:workJournal:"))).toEqual([]);
  } finally { resetCropSavesForTests(); vi.unstubAllGlobals(); vi.useRealTimers(); }
});

it("remembers a finished batch's rejected and unsent crops, and nothing for the saved ones, including one acknowledged but never seen", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "performance"] });
  try {
    activityIssues.setState({ entries: new Map(), imageIds: new Set() });
    const store = createImageActionStore(async command => {
      const { imageId } = command as { imageId: string };
      return imageId === "a" ? { outcome: "rejected", status: 403, errorKey: "private" } : imageId === "b" ? { outcome: "blocked", reason: "unavailable" }
        : { outcome: "acknowledged", crop: receipt(imageId) };
    }, async requested => requested.filter(id => id === "d").map(visible));
    expect(store.getState().submitFullFrame(intent(["a", "b", "c", "d"]))).toBe(true);
    await vi.advanceTimersByTimeAsync(70_000);
    expect(store.getState().fullFrameBatches[0].receipts.map(item => item.status)).toEqual(["rejected", "unsent", "saved", "saved"]);
    expect(fullFrameIssues()).toMatchObject([{ kind: "full-frame", plane: "full-frame", outcomeClass: "partial", imageIds: ["a", "b"], count: 2,
      payload: { rejected: 1, notSent: 1, uncertain: 0, total: 4 } }]);
    expect(JSON.stringify(fullFrameIssues())).not.toContain("private");
    expect(fullFrameIssues()[0]).not.toHaveProperty("cause");
  } finally { resetCropSavesForTests(); vi.useRealTimers(); }
});

it("names a session lost during the batch as the cause of the crops it left unsent", async () => {
  const { invalidateGridSession, restoreGridSession } = await import("@/lib/grid-api-instance");
  vi.useFakeTimers({ toFake: ["setTimeout", "performance"] });
  try {
    activityIssues.setState({ entries: new Map(), imageIds: new Set() });
    const store = createImageActionStore(async command => {
      if ((command as { imageId: string }).imageId === "a") invalidateGridSession(419);
      return { outcome: "blocked", reason: "reload-required" };
    }, async () => []);
    expect(store.getState().submitFullFrame(intent(["a", "b"]))).toBe(true);
    await vi.advanceTimersByTimeAsync(70_000);
    expect(store.getState().fullFrameBatches[0].receipts.map(item => item.status)).toEqual(["unsent", "unsent"]);
    expect(fullFrameIssues()).toMatchObject([{ outcomeClass: "not-sent", cause: "session-lost", lostAt: expect.any(Number), count: 2 }]);
  } finally { restoreGridSession({ permissions: {}, identity: null }); resetCropSavesForTests(); vi.useRealTimers(); }
});

it("names the session as the cause when the only crop came back refused as unauthenticated", async () => {
  const { invalidateGridSession, restoreGridSession } = await import("@/lib/grid-api-instance");
  vi.useFakeTimers({ toFake: ["setTimeout", "performance"] });
  try {
    activityIssues.setState({ entries: new Map(), imageIds: new Set() });
    const store = createImageActionStore(async () => { invalidateGridSession(419); return { outcome: "rejected", status: 419, errorKey: "expired" }; }, async () => []);
    expect(store.getState().submitFullFrame(intent(["a"]))).toBe(true);
    await vi.advanceTimersByTimeAsync(70_000);
    expect(fullFrameIssues()).toMatchObject([{ outcomeClass: "rejected", cause: "session-lost", lostAt: expect.any(Number) }]);
  } finally { restoreGridSession({ permissions: {}, identity: null }); resetCropSavesForTests(); vi.useRealTimers(); }
});

it("after a reload never sends a full frame the record has no entry for", async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  });
  vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: object, callback: (lock: object) => unknown) => Promise.resolve(callback({})) } });
  try {
    const commands = intent(["a", "b"]).commands.map(({ imageId, body }) => ({ imageId, body }));
    storage.set("kupua:workJournal:torn", JSON.stringify({ id: "torn", kind: "full-frame", createdAt: 1, payload: { commands, skipped: [] }, items: { a: { s: "unsent" } } }));
    const sent: string[] = [];
    const store = createImageActionStore(async command => {
      const { imageId } = command as { imageId: string };
      sent.push(imageId);
      return { outcome: "acknowledged", crop: receipt(imageId) };
    }, async () => []);
    await resumeFullFrameWork(store);
    await vi.waitFor(() => expect(store.getState().fullFrameBatches[0].receipts[0].status).toBe("acknowledged"));
    expect(sent).toEqual(["a"]);
    expect(store.getState().fullFrameBatches[0].receipts[1].status).toBe("uncertain");
  } finally { resetCropSavesForTests(); vi.unstubAllGlobals(); }
});

it("remembers a claimed Full frame record it cannot resume when its items show it may have sent", async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  });
  vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: object, callback: (lock: object) => unknown) => Promise.resolve(callback({})) } });
  try {
    activityIssues.setState({ entries: new Map(), imageIds: new Set() });
    storage.set("kupua:workJournal:odd", JSON.stringify({ id: "odd", kind: "full-frame", createdAt: 1, payload: { commands: [], skipped: [] }, items: { a: { s: "sending" } } }));
    await resumeFullFrameWork(createImageActionStore(async () => ({ outcome: "unknown" }), async () => []));
    expect([...activityIssues.getState().entries.values()]).toMatchObject([{ kind: "recovery", outcomeClass: "uncertain", imageIds: ["a"] }]);
  } finally { activityIssues.setState({ entries: new Map(), imageIds: new Set() }); resetCropSavesForTests(); vi.unstubAllGlobals(); }
});

it("refuses a second batch while one is saving and backs off after throttling", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1_000_000);
  try {
    const starts: number[] = [];
    const store = createImageActionStore(async () => { starts.push(Date.now()); return { outcome: "unknown", status: 429 }; }, vi.fn());
    expect(store.getState().submitFullFrame(intent(["a", "b", "c"]))).toBe(true);
    expect(store.getState().submitFullFrame(intent(["d"]))).toBe(false);
    await vi.waitFor(() => expect(starts).toHaveLength(CROP_CONCURRENCY));
    await new Promise(resolve => setTimeout(resolve, 150));
    expect(starts).toHaveLength(CROP_CONCURRENCY);
    vi.setSystemTime(1_001_000);
    await vi.waitFor(() => expect(store.getState().fullFrameBatches[0].active).toBe(false), { timeout: 3000 });
    expect(starts.at(-1)).toBeGreaterThanOrEqual(1_001_000);
    expect(store.getState().fullFrameBatches[0].receipts.map(item => item.status)).toEqual(["uncertain", "uncertain", "uncertain"]);
  } finally { vi.useRealTimers(); }
});
