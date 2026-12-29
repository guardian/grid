import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLabelOperation } from "./label-test-operation";
import { restoreJournalItems, type MetadataEditTarget } from "./metadata-edit-execution";
import type { LabelCommand } from "./grid-commands";
import { metadataWriteFingerprint, type GridCommandResult } from "./grid-commands";
import type { Image } from "@/types/image";
import { acceptImageOverlay, acceptImageRead, admitLabelObservation, captureImageRead, clearMetadataWitness, getMetadataWriteWitness, isLabelAuthorityCurrent, isMetadataWitness, recordImageAvailability, recordLabelOutcome, releaseLabelObservation, resetImageFreshnessForTests, resolveImageOverlay, retainsEditGrant, stampImageRead, watchQueuedLabelTargets } from "./image-read-freshness";
import { attachEnrichment } from "@/stores/enrichment-store";
import { createMetadataOperation } from "./metadata-operation";
import { classifyReceipt, createEditingCoordination, createMetadataEditorStore, reportUploadFollowups, resumeMetadataWork } from "@/stores/metadata-editor-store";
import { leaseSetKey } from "./lease-change";
import { BATCH_POLICY } from "./batch-execution";
import { METADATA_JOURNAL_VERSION, openJournal, readJournals } from "./work-journal";
import { createActivityStore } from "./activity-issues";
import { getLastGridSessionLoss, invalidateGridSession, isGridSessionInvalidated, resetGridSessionForTests, setGridSessionRenewer } from "./grid-api-instance";

const resource = { links: [{ rel: "edits", href: "https://metadata.example.test/metadata/first" }] };
const intent = { action: "add" as const, label: "news", targetIds: ["first"] };
const targets = new Map<string, MetadataEditTarget>([["first", { resource }]]);
const observedImage = (imageId = "first", label = "news"): Image => ({
  id: imageId, uploadTime: "2026-11-01T00:00:00Z", uploadedBy: "fixture",
  source: { mimeType: "image/jpeg", dimensions: { width: 400, height: 300 } },
  metadata: {}, userMetadata: { labels: [label], lastModified: "2026-11-06T00:00:00Z" },
});

beforeEach(() => { resetImageFreshnessForTests(); vi.stubEnv("VITE_USE_MEDIA_API", "true"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("metadata edit execution", () => {
  it("does not let a fresh presence check make a stale label image current", () => {
    const cached = observedImage("startup-target", "prior");
    stampImageRead(cached, undefined, captureImageRead(), "lean");
    expect(acceptImageRead(cached)).toBe(cached);

    expect(admitLabelObservation([cached.id])).toEqual(expect.any(Number));
    const confirmed = {
      ...observedImage(cached.id, "news"),
      userMetadata: { labels: ["news"], lastModified: "2026-11-07T00:00:00Z" },
    };
    stampImageRead(confirmed, undefined, captureImageRead(), "full");
    expect(acceptImageRead(confirmed)).toBe(confirmed);

    const cachedAtPresenceCheck = { ...cached };
    stampImageRead(cachedAtPresenceCheck, undefined, captureImageRead(), "lean");
    expect(acceptImageRead(cachedAtPresenceCheck)).toBeUndefined();

    const sameVersionWrongProjection = {
      ...cached,
      userMetadata: { ...confirmed.userMetadata, labels: ["prior"] },
    };
    stampImageRead(sameVersionWrongProjection, undefined, captureImageRead(), "lean");
    expect(acceptImageRead(sameVersionWrongProjection)).toBeUndefined();

    const grouped = { ...confirmed, source: { ...confirmed.source, dimensions: { width: 800, height: 600 } } };
    stampImageRead(grouped, undefined, captureImageRead(), "lean");
    expect(acceptImageRead(grouped)).toBe(grouped);
  });
  it("keeps an admitted upload grant when a later label read has older metadata", async () => {
    vi.useFakeTimers();
    const read = (lastModified: string) => {
      const image = { ...observedImage(), metadata: { description: "Filename" }, userMetadata: { lastModified } };
      const overlay = { resource: structuredClone(resource) };
      attachEnrichment(image, overlay);
      stampImageRead(image, overlay, captureImageRead(), "lean");
      return { image, overlay };
    };
    const observation = { readImages: async () => [read("2026-12-07T00:00:02Z").image], publishImages: vi.fn() };
    const execute = vi.fn(async (command: { imageId: string; resource: typeof resource }): Promise<GridCommandResult> => {
      const stale = read("2026-12-07T00:00:01Z");
      const withheld = acceptImageOverlay(command.imageId, stale.overlay);
      expect(withheld.resource?.links).toEqual([]);
      acceptImageOverlay(command.imageId, withheld);
      return retainsEditGrant(command.imageId, command.resource)
        ? { outcome: "acknowledged", expected: { description: "Filename" } }
        : { outcome: "blocked", reason: "unavailable" };
    });
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination());
    try {
      const id = editor.getState().submit({ fieldId: "metadata_description", action: "if-empty", value: "Filename", targetIds: ["first"] }, false, undefined, "upload")!;
      await vi.runAllTimersAsync();
      expect(execute).toHaveBeenCalledOnce();
      expect(editor.getState().saves.get(id)?.items).toMatchObject([{ state: "accepted-awaiting-visibility", result: { outcome: "acknowledged" } }]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("advances a save's confirmed count image by image as by-ID reads return", async () => {
    const { confirmedOf } = await import("./activity-view");
    vi.useFakeTimers();
    const ids = ["a", "b", "c"];
    const delays: Record<string, number> = { a: 30, b: 10, c: 20 };
    const read = (id: string) => { const image = observedImage(id); attachEnrichment(image, { resource }); return image; };
    const readImages = vi.fn(async (requested: string[]) => requested.map(read));
    const readSingleImage = vi.fn((id: string) => new Promise<Image>(resolve => setTimeout(() => resolve(read(id)), delays[id])));
    const editor = createMetadataEditorStore(async () => ({ outcome: "acknowledged" }), { readImages, readSingleImage, publishImages: vi.fn() }, createEditingCoordination());
    const counts: number[] = [];
    const off = editor.subscribe(state => { const save = [...state.saves.values()][0]; if (save) counts.push(confirmedOf(save)); });
    try {
      editor.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ids });
      await vi.runAllTimersAsync();
      expect(readSingleImage).toHaveBeenCalledTimes(3);
      // One step per image, never backwards.
      expect([...new Set(counts)]).toEqual([0, 1, 2, 3]);
      expect(counts.every((value, index) => index === 0 || value >= counts[index - 1])).toBe(true);
    } finally { off(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("keeps observing healthy peers when one by-ID read fails transiently", async () => {
    vi.useFakeTimers();
    let indexed = false, failed = false;
    const read = (id: string) => {
      const image = observedImage(id, id === "b" && !indexed ? "old" : "news");
      if (indexed) image.userMetadata = { ...image.userMetadata, lastModified: "2026-11-07T00:00:00Z" };
      attachEnrichment(image, { resource }); return image;
    };
    const readSingleImage = vi.fn(async (id: string) => {
      if (id === "a" && !failed) { failed = true; throw Object.assign(new Error("Unavailable"), { status: 503 }); }
      return read(id);
    });
    const editor = createMetadataEditorStore(async () => ({ outcome: "acknowledged" }), { readImages: async ids => ids.map(read), readSingleImage, publishImages: vi.fn() }, createEditingCoordination());
    try {
      const id = editor.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ["a", "b", "c"] })!;
      await vi.advanceTimersByTimeAsync(0);
      indexed = true;
      await vi.runAllTimersAsync();
      expect(editor.getState().saves.get(id)?.items.map(item => item.observation)).toEqual(["observed", "observed", "observed"]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("sends a successor save even while grouped reads still lag a by-ID confirmation", async () => {
    vi.useFakeTimers();
    const ids = ["a", "b"];
    const state = new Map(ids.map(id => [id, { labels: [] as string[], version: 0 }]));
    const body = (id: string, current: boolean) => {
      const { labels, version } = current ? state.get(id)! : { labels: [], version: 0 };
      const image = { ...observedImage(id), userMetadata: { labels, lastModified: new Date(Date.UTC(2026, 10, 6, 0, 0, version)).toISOString() } };
      attachEnrichment(image, { resource }); return image;
    };
    const sent: string[] = [];
    const execute = vi.fn(async (command: { imageId: string; labels?: string[] }): Promise<GridCommandResult> => {
      const current = state.get(command.imageId)!;
      state.set(command.imageId, { labels: [...current.labels, ...(command.labels ?? [])], version: current.version + 1 });
      sent.push(`${command.imageId}:${command.labels?.join()}`);
      return { outcome: "acknowledged" };
    });
    // The search index never catches up in this fixture; only by-ID reads see the writes.
    const editor = createMetadataEditorStore(execute as never, { readImages: async requested => requested.map(id => body(id, false)),
      readSingleImage: async id => body(id, true), publishImages: vi.fn() }, createEditingCoordination());
    try {
      const first = editor.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ids })!;
      await vi.advanceTimersByTimeAsync(2000);
      expect(editor.getState().saves.get(first)?.items.map(item => item.observation)).toEqual(["observed", "observed"]);
      editor.getState().submit({ fieldId: "labels", action: "add", value: "sport", targetIds: ids });
      await vi.runAllTimersAsync();
      expect(sent).toEqual(["a:news", "b:news", "a:sport", "b:sport"]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("stops a successor save when its reread is refused after another reread failed", async () => {
    vi.useFakeTimers();
    const ids = ["a", "b"];
    const state = new Map(ids.map(id => [id, { labels: [] as string[], version: 0 }]));
    const body = (id: string, current: boolean) => {
      const { labels, version } = current ? state.get(id)! : { labels: [], version: 0 };
      const image = { ...observedImage(id), userMetadata: { labels, lastModified: new Date(Date.UTC(2026, 10, 6, 0, 0, version)).toISOString() } };
      attachEnrichment(image, { resource }); return image;
    };
    const sent: string[] = [];
    const execute = vi.fn(async (command: { imageId: string; labels?: string[] }): Promise<GridCommandResult> => {
      const current = state.get(command.imageId)!;
      state.set(command.imageId, { labels: [...current.labels, ...(command.labels ?? [])], version: current.version + 1 });
      sent.push(`${command.imageId}:${command.labels?.join()}`);
      return { outcome: "acknowledged" };
    });
    let rereading = false;
    const readSingleImage = vi.fn(async (id: string) => {
      if (!rereading) return body(id, true);
      // An ordinary failure arrives first; the session refusal arrives second.
      if (id === "a") throw Object.assign(new Error("Unavailable"), { status: 503 });
      await new Promise(resolve => setTimeout(resolve, 10));
      throw Object.assign(new Error("Session expired"), { status: 419 });
    });
    const editor = createMetadataEditorStore(execute as never, { readImages: async requested => requested.map(id => body(id, false)),
      readSingleImage, publishImages: vi.fn() }, createEditingCoordination());
    try {
      const first = editor.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ids })!;
      await vi.advanceTimersByTimeAsync(2000);
      expect(editor.getState().saves.get(first)?.items.map(item => item.observation)).toEqual(["observed", "observed"]);
      rereading = true;
      editor.getState().submit({ fieldId: "labels", action: "add", value: "sport", targetIds: ids });
      await vi.runAllTimersAsync();
      expect(sent).toEqual(["a:news", "b:news"]);
      expect(isGridSessionInvalidated()).toBe(true);
    } finally { editor.getState().dispose(); resetGridSessionForTests(); vi.useRealTimers(); }
  });

  it("halts every editor's unsent work as reload-required when the session expires", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 2, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string }): Promise<GridCommandResult> => {
      sent.push(command.imageId);
      await held;
      return { outcome: "acknowledged" };
    };
    const labels = createMetadataEditorStore(execute, observation, editing);
    const ids = ["a", "b", "c", "d"];
    try {
      expect(labels.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ids })).toBeDefined();
      await vi.advanceTimersByTimeAsync(0);
      expect(sent).toEqual(["a", "b"]);
      editing.halt();
      release();
      await vi.runAllTimersAsync();
      expect(sent).toEqual(["a", "b"]);
      expect([...labels.getState().saves.values()][0].items.slice(2)).toMatchObject([
        { state: "not-started", result: { outcome: "blocked", reason: "reload-required" } },
        { state: "not-started", result: { outcome: "blocked", reason: "reload-required" } },
      ]);
    } finally { release(); labels.getState().dispose(); vi.useRealTimers(); }
  });

  it("frees Rights permits during indexing and reads every action's Rights through one shared observer", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 2, reserved: 0 });
    const value = { category: "pay-to-use" } as const;
    let indexed = false;
    const reads: string[][] = [];
    const observation = { readImages: async (requested: string[]) => { reads.push(requested); return requested.map(id => {
      const image = observedImage(id);
      image.userMetadata = { ...image.userMetadata, usageRights: indexed ? value : {}, metadata: {} };
      attachEnrichment(image, { resource });
      return image;
    }); }, publishImages: vi.fn() };
    const sent: string[] = [];
    const execute = async (command: { imageId: string; operation: string }, observeRights?: import("./grid-commands").ObserveRights): Promise<GridCommandResult> => {
      sent.push(`put:${command.imageId}`);
      if (await observeRights!(command as import("./grid-commands").RightsCommand, metadataWriteFingerprint({})!) !== true) return { outcome: "acknowledged", metadataFromRights: "not-sent" };
      sent.push(`post:${command.imageId}`);
      return { outcome: "acknowledged", metadataFromRights: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute, observation, editing);
    try {
      editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value, targetIds: ["a", "b"] });
      editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value, targetIds: ["c", "d"] });
      await vi.advanceTimersByTimeAsync(0);
      expect(sent).toEqual(["put:a", "put:b", "put:c", "put:d"]);
      indexed = true;
      await vi.advanceTimersByTimeAsync(1000);
      expect(sent.slice(4).sort()).toEqual(["post:a", "post:b", "post:c", "post:d"]);
      expect(reads.some(ids => ["a", "b", "c", "d"].every(id => ids.includes(id)))).toBe(true);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("does not supersede a Location write that sets components the later write does not", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 1, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; fieldId?: string; value?: unknown }, ...rest: unknown[]): Promise<GridCommandResult> => {
      (rest[3] as (() => boolean) | undefined)?.();
      sent.push(`${command.fieldId}:${command.imageId}:${JSON.stringify(command.value)}`);
      if (command.imageId === "x") await held;
      return { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, editing);
    const location = (value: Record<string, string>) => editor.getState().submit({ fieldId: "location", action: "overwrite", value, targetIds: ["a"] }, false, undefined, "user")!;
    try {
      editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Block", targetIds: ["x"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(0);
      const wide = location({ city: "London", country: "UK" });
      await vi.advanceTimersByTimeAsync(0);
      location({ city: "Paris" });
      release();
      await vi.runAllTimersAsync();
      expect(editor.getState().saves.get(wide)?.items[0].state).not.toBe("stopped");
      expect(sent.filter(entry => entry.startsWith("location:a"))).toHaveLength(2);
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("a manual label removal supersedes an unsent preset add of the same label", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 1, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; operation: string }, ...rest: unknown[]): Promise<GridCommandResult> => {
      (rest[3] as (() => boolean) | undefined)?.();
      sent.push(`${command.operation}:${command.imageId}`);
      if (command.imageId === "x") await held;
      return { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, editing);
    try {
      editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Block", targetIds: ["x"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(0);
      const preset = editor.getState().submit({ fieldId: "labels", action: "add", value: ["news"], targetIds: ["a"] }, false, undefined, "upload")!;
      await vi.advanceTimersByTimeAsync(0);
      editor.getState().submit({ fieldId: "labels", action: "remove", value: "news", targetIds: ["a"] }, false, undefined, "user");
      release();
      await vi.runAllTimersAsync();
      expect(editor.getState().saves.get(preset)?.items).toMatchObject([{ state: "stopped", observation: "superseded" }]);
      expect(sent).not.toContain("add-labels:a");
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("supersedes an unsent earlier edit of the same field, reports it, and leaves other fields and sent writes alone", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 1, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; fieldId?: string; value?: unknown }): Promise<GridCommandResult> => {
      sent.push(`${command.fieldId}:${command.imageId}:${String(command.value)}`);
      if (command.imageId === "x") await held;
      return { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, editing);
    const description = (value: string) => editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value, targetIds: ["a"] }, false, undefined, "user")!;
    try {
      editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Block", targetIds: ["x"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(0);
      const credit = editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Keep", targetIds: ["a"] }, false, undefined, "user")!;
      const old = description("Old");
      await vi.advanceTimersByTimeAsync(0);
      expect(editor.getState().pendingEdit("a", "metadata_description")).toMatchObject({ count: 1, latest: { id: old } });
      const latest = description("New");
      expect(editor.getState().pendingEdit("a", "metadata_description")).toMatchObject({ count: 1, latest: { id: latest } });
      release();
      await vi.runAllTimersAsync();
      expect(sent).toContain("metadata_description:a:New");
      expect(sent).not.toContain("metadata_description:a:Old");
      expect(sent).toContain("metadata_credit:a:Keep");
      expect(editor.getState().saves.get(old)).toMatchObject({ state: "finished", items: [{ imageId: "a", state: "stopped", observation: "superseded" }] });
      const reported: { summary: string; attention: boolean }[] = [];
      reportUploadFollowups(editor as never, [{ label: "Description", id: old }], rows => { reported.push(...rows); });
      expect(reported.at(-1)).toMatchObject({ attention: false, summary: "" });
      expect(editor.getState().saves.get(credit)?.items[0].result?.outcome).toBe("acknowledged");
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("queues an operation while the observation budget is full instead of refusing it", async () => {
    const held = Array.from({ length: BATCH_POLICY.maxActiveGroups }, (_, index) => admitLabelObservation([`held-${index}`]) as number);
    const executor = vi.fn().mockResolvedValue({ outcome: "acknowledged" });
    const operation = createLabelOperation(executor, { readImages: async () => [], publishImages: vi.fn() }, "connected", { pacing: { nextStart: 0 } });
    const pending = operation.confirm(intent, targets);
    try {
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(executor).not.toHaveBeenCalled();
      releaseLabelObservation(held[0]);
      await pending;
      expect(executor).toHaveBeenCalledTimes(1);
      expect(operation.getSnapshot()?.blocked).toBeUndefined();
    } finally { for (const operationId of held) releaseLabelObservation(operationId); operation.stopRemaining(); operation.cancelObservation(); }
  });

  it("does not let an uncertain metadata write keep an earlier write's witness for a later overwrite", async () => {
    const release = watchQueuedLabelTargets(["first"])!;
    const run = async (result: GridCommandResult, current = resource) => {
      const operation = createMetadataOperation(vi.fn().mockResolvedValue(result), { readImages: async () => [], publishImages: vi.fn() }, { pacing: { nextStart: 0 } });
      await operation.confirm({ fieldId: "metadata_credit", action: "overwrite", value: "X", targetIds: ["first"] }, new Map([["first", { resource: current }]]));
      operation.cancelObservation();
    };
    try {
      await run({ outcome: "acknowledged", expected: { credit: "X" }, metadataWitness: "A" });
      expect(getMetadataWriteWitness("first")).toBe("A");
      // A fresh read, as the later save's preflight would have made.
      const current = structuredClone(resource);
      stampImageRead(observedImage("first"), { resource: current }, captureImageRead(), "lean");
      await run({ outcome: "unknown" }, current);
      expect(getMetadataWriteWitness("first")).toBeUndefined();
    } finally { release(); }
  });

  it("accepts either response as the source witness when two writes on one image are acknowledged out of order", () => {
    const release = watchQueuedLabelTargets(["first"])!;
    try {
      const one = admitLabelObservation(["first"]) as number;
      const two = admitLabelObservation(["first"]) as number;
      recordLabelOutcome(one, "first", "acknowledged", "A");
      recordLabelOutcome(two, "first", "acknowledged", "B");
      expect(["A", "B", "C"].map(fingerprint => isMetadataWitness("first", fingerprint))).toEqual([true, true, false]);
      clearMetadataWitness("first");
      expect(isMetadataWitness("first", "B")).toBe(false);
    } finally { release(); }
  });

  it("records a finished bulk save's rejected and unsent images as one activity entry, and nothing for a clean save", async () => {
    vi.useFakeTimers();
    const activity = createActivityStore({ storage: () => undefined });
    const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id); image.userMetadata = { ...image.userMetadata, metadata: { description: "x" } }; attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string }, ...rest: unknown[]): Promise<GridCommandResult> => {
      (rest[3] as (() => boolean) | undefined)?.();
      return command.imageId === "b" ? { outcome: "rejected", status: 403, errorKey: "forbidden" } : { outcome: "acknowledged", expected: { description: "x" } };
    };
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }), activity);
    try {
      editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "x", targetIds: ["a", "b", "c"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(15_000);
      const batchIssues = () => [...activity.getState().entries.values()].filter(entry => entry.kind === "batch-issue");
      expect(batchIssues()).toMatchObject([{ kind: "batch-issue", plane: "metadata", outcomeClass: "rejected", imageIds: ["b"], count: 1,
        payload: { fieldId: "metadata_description", rejected: 1, notSent: 0, total: 3 } }]);
      activity.getState().dismissIssue(batchIssues()[0].id);
      editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "y", targetIds: ["a", "c"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(15_000);
      expect(batchIssues()).toEqual([]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  describe("batch-issue receipts and upload edits", () => {
    const rig = (origin: "user" | "upload" = "user", activity = createActivityStore({ storage: () => undefined })) => {
      const failing = new Set<string>();
      const uncertain = new Set<string>();
      const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id); image.userMetadata = { ...image.userMetadata, metadata: { description: "x" } }; attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
      const execute = async (command: { imageId: string }, ...rest: unknown[]): Promise<GridCommandResult> => {
        (rest[3] as (() => boolean) | undefined)?.();
        return failing.has(command.imageId) ? { outcome: "rejected", status: 422, errorKey: "invalid" } : uncertain.has(command.imageId) ? { outcome: "unknown" } : { outcome: "acknowledged", expected: { description: "x" } };
      };
      const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }), activity);
      const entries = () => [...activity.getState().entries.values()].filter(entry => entry.kind === "batch-issue");
      const submit = async (targetIds: string[]) => {
        editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "x", targetIds }, true, undefined, origin);
        await vi.advanceTimersByTimeAsync(15_000);
      };
      return { failing, uncertain, activity, editor, entries, submit };
    };

    it.each(["same page", "after reload"])("clears a rejected one-image selection-panel receipt on later success (%s)", async (scenario) => {
      vi.useFakeTimers();
      const { failing, activity, editor, entries, submit } = rig();
      const next = scenario === "after reload" ? rig("user", activity) : undefined;
      try {
        failing.add("a");
        await submit(["a"]);
        expect(entries()).toEqual([]);
        const id = editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "x", targetIds: ["a"] }, true, undefined, "user")!;
        editor.setState(state => ({ panelSaves: [{ id, targetKey: "panel" }, ...state.panelSaves] }));
        await vi.advanceTimersByTimeAsync(15_000);
        expect(entries()).toMatchObject([{ imageIds: ["a"], count: 1, outcomeClass: "rejected" }]);
        expect(editor.getState().issueImageIds(entries()[0].id)).toEqual(["a"]);
        expect(editor.getState().issueImageIds("batch:unknown")).toBeUndefined();
        failing.delete("a");
        next?.editor.getState().restoreActivity(entries());
        await (next?.submit ?? submit)(["a"]);
        expect(entries()).toEqual([]);
      } finally { next?.editor.getState().dispose(); editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("keeps only peers whose partially saved label change still needs repair", async () => {
      vi.useFakeTimers();
      const activity = createActivityStore({ storage: () => undefined });
      const labels = new Map([["a", new Set<string>()], ["b", new Set(["second-old"])]]);
      const versions = new Map([["a", 0], ["b", 0]]);
      const execute = vi.fn().mockImplementation(async (command, _resource, _signal, _progress, canSend) => {
        canSend?.();
        const current = labels.get(command.imageId)!;
        if (command.operation === "edit-label-list" && command.remove.length && command.add.length) return {
          outcome: "partial", expected: { labels: [...current] },
          labelSteps: { acknowledged: 1, rejected: 1, uncertain: 0, notSent: current.size },
        };
        if (command.operation === "remove-label") current.delete(command.label);
        else for (const label of command.labels ?? command.add) current.add(label);
        versions.set(command.imageId, versions.get(command.imageId)! + 1);
        return { outcome: "acknowledged", expected: { labels: [...current] } };
      });
      const editor = createMetadataEditorStore(execute, { readImages: async ids => ids.map(id => {
        const image = observedImage(id);
        image.userMetadata!.labels = [...labels.get(id)!];
        image.userMetadata!.lastModified = new Date(Date.UTC(2026, 10, 6) + versions.get(id)!).toISOString();
        attachEnrichment(image, { resource });
        return image;
      }), publishImages: vi.fn() }, createEditingCoordination({ permits: 4, reserved: 0 }), activity);
      const entries = () => [...activity.getState().entries.values()].filter(entry => entry.kind === "batch-issue");
      const add = async (value: string, targetIds: string[], removed?: string[]) => {
        const id = editor.getState().submit({ fieldId: "labels", action: "add", value: [value], targetIds, ...(removed && { removed }) }, true);
        expect(id).toBeDefined();
        await vi.advanceTimersByTimeAsync(15_000);
        if (!removed) expect(editor.getState().saves.get(id!)?.items).toMatchObject([{ observation: "observed" }]);
      };
      try {
        await add("new", ["a", "b"], ["old", "second-old"]);
        expect(entries()).toMatchObject([{ imageIds: ["a", "b"], payload: { steps: { saved: 2, notSaved: 3 } } }]);
        await add("unrelated", ["b"]);
        expect(entries()[0].count).toBe(2);
        const removal = editor.getState().submit({ fieldId: "labels", action: "remove", value: "second-old", targetIds: ["b"] }, true)!;
        await vi.advanceTimersByTimeAsync(15_000);
        expect(editor.getState().saves.get(removal)?.items).toMatchObject([{ observation: "observed" }]);
        expect(entries()[0].imageIds).toEqual(["a", "b"]);
        expect(entries()[0].payload).not.toHaveProperty("steps");
        await add("new", ["a"]);
        expect(entries()).toMatchObject([{ imageIds: ["b"], count: 1 }]);
        expect(entries()[0].payload).not.toHaveProperty("steps");
        await add("new", ["b"]);
        expect(entries()).toEqual([]);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("gives a large unconfirmed save one receipt rather than an entry per image, and keeps every retry need in memory", async () => {
      vi.useFakeTimers();
      const { uncertain, activity, editor, entries, submit } = rig();
      try {
        const ids = Array.from({ length: 3_000 }, (_, index) => `img-${index}`);
        for (const id of ids) uncertain.add(id);
        await submit(ids);
        for (let round = 0; round < 40 && !entries().length; round++) await vi.advanceTimersByTimeAsync(60_000);
        expect(entries()).toMatchObject([{ outcomeClass: "uncertain", count: 3_000, payload: { uncertain: 3_000, rejected: 0, notSent: 0, total: 3_000 } }]);
        expect(entries()[0].imageIds.length).toBeLessThanOrEqual(500);
        expect([...activity.getState().entries.values()].filter(entry => entry.kind === "retry")).toEqual([]);
        expect(editor.getState().retryNeeds()).toHaveLength(3_000);
        expect(editor.getState().issueImageIds(entries()[0].id)).toHaveLength(3_000);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    }, 120_000);

    it("keeps one retry entry per image when only a few are unconfirmed", async () => {
      vi.useFakeTimers();
      const { uncertain, activity, editor, entries, submit } = rig();
      try {
        for (const id of ["a", "b", "c"]) uncertain.add(id);
        await submit(["a", "b", "c", "d"]);
        expect(entries()).toEqual([]);
        expect([...activity.getState().entries.values()].filter(entry => entry.kind === "retry")).toHaveLength(3);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("answers an old retry entry with the outcome of Activity's Retry: success clears it, failure records one new receipt for that image", async () => {
      vi.useFakeTimers();
      const { failing, uncertain, activity, editor, entries, submit } = rig();
      const retries = () => [...activity.getState().entries.values()].filter(entry => entry.kind === "retry");
      try {
        uncertain.add("a"); uncertain.add("b");
        await submit(["a", "b", "c"]);
        expect(retries()).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(120_000);
        uncertain.delete("a"); uncertain.delete("b"); failing.add("a");
        const [first, second] = editor.getState().retryNeeds();
        editor.getState().retry(first.saveId, first.imageId);
        editor.getState().retry(second.saveId, second.imageId);
        await vi.advanceTimersByTimeAsync(15_000);
        expect(retries()).toEqual([]);
        expect(entries()).toMatchObject([{ imageIds: ["a"], count: 1, outcomeClass: "rejected" }]);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("sorts a finished save: images it never reached are not saved, deliberate stops and replaced edits are not a problem", () => {
      const save = (items: object[], targetIds: string[], excluded = 0) => ({ id: 1, state: "finished", excluded, items, intent: { fieldId: "metadata_description", action: "overwrite", value: "x", targetIds } }) as never;
      const items = [{ imageId: "a", state: "rejected" }, { imageId: "b", state: "stopped" }, { imageId: "c", state: "not-started", result: { outcome: "blocked", reason: "unavailable" } },
        { imageId: "d", state: "stopped", observation: "superseded" }, { imageId: "e", state: "stopped", observation: "unavailable" }, { imageId: "f", state: "queued" }];
      const targets = ["a", "b", "c", "d", "e", "f", "g", "h"];
      expect(classifyReceipt(save(items, targets), false)).toMatchObject({ rejected: ["a"], unsent: ["b", "c", "f", "g", "h"] });
      expect(classifyReceipt(save(items, targets), true)).toMatchObject({ rejected: ["a"], unsent: ["c", "f"] });
      expect(classifyReceipt(save(items, targets, 1), false)).toMatchObject({ unsent: ["b", "c", "f"] });
      expect(classifyReceipt(save(items, targets), false, new Set(["h"])).unsent).toEqual(["b", "c", "f", "g"]);
    });

    it("tells a Rights save that went through from the fields it sets, and counts label steps", () => {
      const rights = { id: 1, state: "finished", excluded: 0, intent: { fieldId: "usageRights_category", action: "overwrite", value: { category: "agency" }, targetIds: ["a", "b"] },
        items: [{ imageId: "a", state: "accepted-awaiting-visibility", result: { outcome: "acknowledged", metadataFromRights: "not-sent" } },
          { imageId: "b", state: "accepted-awaiting-visibility", result: { outcome: "acknowledged", metadataFromRights: "acknowledged" } }] } as never;
      expect(classifyReceipt(rights, false)).toMatchObject({ rejected: ["a"], derived: ["a"] });
      const labels = { id: 2, state: "finished", excluded: 0, intent: { fieldId: "labels", action: "add", value: ["x", "y", "z", "w"], targetIds: ["a"] },
        items: [{ imageId: "a", state: "partial", result: { outcome: "partial", expected: {}, labelSteps: { acknowledged: 1, rejected: 1, uncertain: 2, notSent: 0 } } }] } as never;
      expect(classifyReceipt(labels, false)).toMatchObject({ rejected: ["a"], steps: { saved: 1, notSaved: 1, uncertain: 2 } });
    });

    it.each(["same page", "after reload"])("removes only the confirmed images from an earlier batch receipt (%s)", async (scenario) => {
      vi.useFakeTimers();
      const { failing, activity, editor, entries, submit } = rig();
      const next = scenario === "after reload" ? rig("user", activity) : undefined;
      try {
        failing.add("b"); failing.add("c");
        await submit(["a", "b", "c"]);
        expect(entries()).toMatchObject([{ imageIds: ["b", "c"], count: 2, outcomeClass: "rejected", payload: { rejected: 2 } }]);
        next?.editor.getState().restoreActivity(entries());
        failing.delete("b");
        await (next?.submit ?? submit)(["b"]);
        expect(entries()).toMatchObject([{ imageIds: ["c"], count: 1, payload: { rejected: 1 } }]);
        failing.delete("c");
        await (next?.submit ?? submit)(["c"]);
        expect(entries()).toEqual([]);
      } finally { next?.editor.getState().dispose(); editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("leaves unresolved images when the later save fails again", async () => {
      vi.useFakeTimers();
      const { failing, editor, entries, submit } = rig();
      try {
        failing.add("b"); failing.add("c");
        await submit(["a", "b", "c"]);
        await submit(["b", "c"]);
        expect(entries().flatMap(entry => entry.imageIds).sort()).toEqual(["b", "b", "c", "c"]);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("keeps a receipt when only a different scope of the same field is confirmed", async () => {
      vi.useFakeTimers();
      const { failing, editor, entries, submit } = rig();
      try {
        failing.add("b");
        await submit(["a", "b"]);
        // An append is a different scope from the failed overwrite, even though the field and image are the same.
        failing.delete("b");
        editor.getState().submit({ fieldId: "metadata_description", action: "append", value: "x", targetIds: ["b"] }, true, undefined, "user");
        await vi.advanceTimersByTimeAsync(15_000);
        expect(editor.getState().saves.get(2)?.items[0]).toMatchObject({ imageId: "b", state: "accepted-awaiting-visibility" });
        expect(entries()).toMatchObject([{ imageIds: ["b"], count: 1 }]);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("still records an image whose batch write failed when a newer write to it failed too", async () => {
      vi.useFakeTimers();
      const activity = createActivityStore({ storage: () => undefined });
      const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id); image.userMetadata = { ...image.userMetadata, metadata: { description: "x" } }; attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
      let release: () => void = () => {};
      const held = new Promise<void>(resolve => { release = resolve; });
      const execute = async (command: { imageId: string }, ...rest: unknown[]): Promise<GridCommandResult> => {
        (rest[3] as (() => boolean) | undefined)?.();
        if (command.imageId !== "b") return { outcome: "acknowledged", expected: { description: "x" } };
        await held;
        return { outcome: "rejected", status: 422, errorKey: "invalid" };
      };
      const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }), activity);
      const entries = () => [...activity.getState().entries.values()].filter(entry => entry.kind === "batch-issue");
      try {
        editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "x", targetIds: ["a", "b", "c"] }, true, undefined, "user");
        await vi.advanceTimersByTimeAsync(2_000);
        editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "y", targetIds: ["b"] }, true, undefined, "user");
        release();
        await vi.advanceTimersByTimeAsync(15_000);
        expect(editor.getState().saves.get(1)?.state).toBe("finished");
        expect(entries()).toMatchObject([{ imageIds: ["b"], count: 1 }]);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("counts only images refused for a changed syndication lease, and lowers the count once one is saved", async () => {
      vi.useFakeTimers();
      const activity = createActivityStore({ storage: () => undefined });
      const changed = new Set(["0", "1"]);
      const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id); image.leases = { leases: [] }; attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
      const execute = async (command: { imageId: string }, ...rest: unknown[]): Promise<GridCommandResult> => {
        if (changed.has(command.imageId)) return { outcome: "blocked", reason: "syndication-lease-changed" };
        (rest[3] as (() => boolean) | undefined)?.();
        return { outcome: "acknowledged", expectedLeases: leaseSetKey([]) };
      };
      const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 1, reserved: 0 }), activity);
      const entries = () => [...activity.getState().entries.values()].filter(entry => entry.kind === "batch-issue");
      const submit = async (targetIds: string[]) => {
        editor.getState().submit({ fieldId: "leases", action: "overwrite", value: { kind: "add", lease: { access: "deny-syndication" }, approvedLeaseIds: {} }, targetIds }, true, undefined, "user");
        await vi.advanceTimersByTimeAsync(15_000);
      };
      try {
        await submit(["0", "1", "2", "3"]);
        const [first] = entries();
        const { leaseChanged, notSent } = first.payload as { leaseChanged: number; notSent: number };
        expect(leaseChanged).toBe(1);
        expect(notSent).toBeGreaterThan(1);
        expect(first.payload).toMatchObject({ leaseChangedIds: ["0"] });
        expect(editor.getState().issueLeaseChangedIds(first.id)).toEqual(["0"]);
        changed.clear();
        await submit(["0"]);
        expect(entries()).toMatchObject([{ id: first.id, count: first.count - 1 }]);
        expect(entries()[0].payload).not.toHaveProperty("leaseChanged");
        // Ids too large for a stored payload are left out whole; the count stays.
        const long = "long".repeat(600);
        changed.add(long);
        await submit([long, "4"]);
        const oversized = entries().at(-1)!;
        expect(oversized.payload).toMatchObject({ leaseChanged: 1 });
        expect(oversized.payload).not.toHaveProperty("leaseChangedIds");
        expect(editor.getState().issueLeaseChangedIds(oversized.id)).toEqual([long]);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("records no activity for an automatic upload edit, but a manual edit is unaffected", async () => {
      vi.useFakeTimers();
      const upload = rig("upload");
      try {
        upload.failing.add("b"); upload.uncertain.add("a");
        await upload.submit(["a", "b", "c"]);
        const metadataEntries = (activity: ReturnType<typeof createActivityStore>) => [...activity.getState().entries.values()].filter(entry => entry.plane === "metadata");
        expect(metadataEntries(upload.activity)).toEqual([]);
        expect(upload.editor.getState().retries.size).toBe(1);
        const manual = rig();
        manual.uncertain.add("a");
        await manual.submit(["a"]);
        expect(metadataEntries(manual.activity)).toHaveLength(1);
        manual.editor.getState().dispose();
      } finally { upload.editor.getState().dispose(); vi.useRealTimers(); }
    });
  });

  describe("explicit Retry", () => {
    const retryRig = (field: string, activity = createActivityStore({ storage: () => undefined })) => {
      const sent: string[] = [];
      let version = 0;
      const observation = { readImages: async (requested: string[]) => requested.map(id => {
        const image = observedImage(id);
        image.userMetadata = { ...image.userMetadata, metadata: {}, lastModified: new Date(Date.UTC(2026, 10, 7) + ++version * 1000).toISOString() };
        attachEnrichment(image, { resource });
        return image;
      }), publishImages: vi.fn() };
      // The first write is sent but unanswered; a later one is acknowledged.
      const execute = async (command: { action: string; value: unknown }, ...rest: unknown[]): Promise<GridCommandResult> => {
        (rest[3] as (() => boolean) | undefined)?.();
        sent.push(`${command.action}:${command.value}`);
        return sent.length === 1 ? { outcome: "unknown" } : { outcome: "acknowledged", expected: { [field]: "x" } };
      };
      return { sent, activity, editor: createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }), activity) };
    };

    it("records the need as an activity entry, closes it on a later edit, and reopens a recorded one after a reload under its own id", async () => {
      vi.useFakeTimers();
      const { editor, activity } = retryRig("keywords");
      try {
        editor.getState().submit({ fieldId: "metadata_keywords", action: "add", value: "Late", targetIds: ["a"] }, false, undefined, "user");
        await vi.advanceTimersByTimeAsync(12_000);
        const [entry] = [...activity.getState().entries.values()].filter(candidate => candidate.kind === "retry");
        expect(entry).toMatchObject({ kind: "retry", plane: "metadata", outcomeClass: "uncertain", imageIds: ["a"] });
        resetImageFreshnessForTests();
        const other = retryRig("keywords");
        other.editor.getState().restoreActivity([entry]);
        const [restored] = other.editor.getState().retryNeeds();
        expect(restored).toMatchObject({ imageId: "a", fieldId: "metadata_keywords", safe: true });
        expect(restored.saveId).toBeLessThan(0);
        expect(restored.safe).toBe(true);
        other.editor.getState().restoreActivity([entry]);
        expect(other.editor.getState().retryNeeds()).toHaveLength(1);
        editor.getState().submit({ fieldId: "metadata_keywords", action: "overwrite", value: "Newer", targetIds: ["a"] }, false, undefined, "user");
        // Only the journal warnings of this rig's missing sessionStorage remain.
        expect([...activity.getState().entries.values()].filter(candidate => candidate.kind !== "recovery")).toEqual([]);
        other.editor.getState().dispose();
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("records the need after an uncertain write and retries it as a new edit once its window has passed", async () => {
      vi.useFakeTimers();
      const { sent, editor } = retryRig("keywords");
      try {
        const id = editor.getState().submit({ fieldId: "metadata_keywords", action: "add", value: "Late", targetIds: ["a"] }, false, undefined, "user")!;
        await vi.advanceTimersByTimeAsync(12_000);
        const [need] = editor.getState().retryNeeds();
        expect(need).toMatchObject({ saveId: id, imageId: "a", fieldId: "metadata_keywords", reason: "uncertain", safe: true });
        expect(editor.getState().retry(id, "a")).toBeUndefined();
        expect(sent).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(need.availableAt - Date.now() + 1);
        const again = editor.getState().retry(id, "a");
        expect(again).toBeDefined();
        await vi.advanceTimersByTimeAsync(1_000);
        expect(sent).toEqual(["add:Late", "add:Late"]);
        expect(editor.getState().retryNeeds().some(open => open.saveId === id)).toBe(false);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("records an append as not safe to repeat, and closes the need when a later edit of the field is made", async () => {
      vi.useFakeTimers();
      const { editor } = retryRig("description");
      try {
        editor.getState().submit({ fieldId: "metadata_description", action: "append", value: " more", targetIds: ["a"] }, false, undefined, "user");
        await vi.advanceTimersByTimeAsync(12_000);
        expect(editor.getState().retryNeeds()).toMatchObject([{ fieldId: "metadata_description", safe: false }]);
        editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "Newer", targetIds: ["a"] }, false, undefined, "user");
        expect(editor.getState().retryNeeds()).toEqual([]);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });
  });

  describe("acknowledged but not yet seen", () => {
    const rig = () => {
      const activity = createActivityStore({ storage: () => undefined });
      let version = 0;
      const observation = { readImages: async (requested: string[]) => requested.map(id => {
        const image = observedImage(id);
        image.userMetadata = { ...image.userMetadata, metadata: {}, lastModified: new Date(Date.UTC(2026, 10, 7) + ++version * 1000).toISOString() };
        attachEnrichment(image, { resource });
        return image;
      }), publishImages: vi.fn() };
      const execute = async (): Promise<GridCommandResult> => ({ outcome: "acknowledged", expected: { description: "x" } });
      const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }), activity);
      return { activity, editor };
    };
    const retryEntries = (activity: ReturnType<typeof createActivityStore>) => [...activity.getState().entries.values()].filter(entry => entry.kind === "retry");

    it("is saved: the short readback ends with no retry need, no issue and no follow-up attention", async () => {
      vi.useFakeTimers();
      const { activity, editor } = rig();
      try {
        const id = editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "x", targetIds: ["a"] }, false, undefined, "user")!;
        await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationWindowMs + 2_000);
        expect(editor.getState().saves.get(id)).toMatchObject({ state: "finished", items: [{ state: "accepted-awaiting-visibility", observation: "deadline" }] });
        expect(editor.getState().retryNeeds()).toEqual([]);
        expect(retryEntries(activity)).toEqual([]);
        const reported: { attention: boolean }[] = [];
        reportUploadFollowups(editor as never, [{ label: "Description", id }], rows => { reported.push(...rows); });
        expect(reported.at(-1)?.attention).toBe(false);
      } finally { editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("resolves a not-visible receipt stored by an earlier build instead of restoring it", () => {
      const { activity, editor } = rig();
      try {
        activity.getState().recordIssue({ id: "retry:a:metadata_description", kind: "retry", plane: "metadata", outcomeClass: "not-visible", imageIds: ["a"], count: 1,
          payload: { fieldId: "metadata_description", intent: { fieldId: "metadata_description", action: "overwrite", value: "x", targetIds: ["a"] }, reason: "not-visible", safe: true, availableAt: 0 } });
        const [entry] = retryEntries(activity);
        editor.getState().restoreActivity([entry]);
        expect(editor.getState().retryNeeds()).toEqual([]);
        expect(retryEntries(activity)).toEqual([]);
      } finally { editor.getState().dispose(); }
    });
  });

  it("sends a Byline edit made during a Rights save at once and sets it again once after the derived write", async () => {
    vi.useFakeTimers();
    const value = { category: "publisher-photography", creator: "Rights creator", publication: "Rights publication" } as const;
    const stored: Record<string, string> = { byline: "Original", credit: "Original credit" };
    let indexed = false;
    let version = 0;
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      image.userMetadata = { ...image.userMetadata, usageRights: indexed ? value : {}, metadata: {}, lastModified: new Date(Date.UTC(2026, 10, 7) + ++version * 1000).toISOString() };
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; operation: string; fieldId?: string; value?: unknown }, observeRights?: import("./grid-commands").ObserveRights, _derived?: unknown, _crop?: unknown, canSend?: () => boolean): Promise<GridCommandResult> => {
      canSend?.();
      if (command.operation === "edit-metadata") {
        sent.push(`${command.fieldId}:${command.value}`);
        stored[command.fieldId!.slice(9)] = String(command.value);
        return { outcome: "acknowledged", metadataWitness: metadataWriteFingerprint(stored) };
      }
      sent.push("rights");
      if (await observeRights!(command as import("./grid-commands").RightsCommand, metadataWriteFingerprint({})!) !== true) return { outcome: "acknowledged", metadataFromRights: "not-sent" };
      sent.push("derived");
      stored.byline = value.creator;
      stored.credit = value.publication;
      return { outcome: "acknowledged", metadataFromRights: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 1 }));
    try {
      const rights = editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value, targetIds: ["a"] }, false, undefined, "user")!;
      await vi.advanceTimersByTimeAsync(0);
      editor.getState().submit({ fieldId: "metadata_byline", action: "overwrite", value: "Mine", targetIds: ["a"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(0);
      expect(sent).toEqual(["rights", "metadata_byline:Mine"]);
      indexed = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect(sent).toEqual(["rights", "metadata_byline:Mine", "derived", "metadata_byline:Mine"]);
      expect(stored).toEqual({ byline: "Mine", credit: "Rights publication" });
      expect(editor.getState().saves.get(rights)?.reapplied).toBe(1);
      await vi.advanceTimersByTimeAsync(3000);
      expect(sent.filter(entry => entry === "derived")).toHaveLength(1);
      expect(sent.filter(entry => entry.startsWith("metadata_byline"))).toHaveLength(2);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  const rightsValue = { category: "publisher-photography", creator: "C", publication: "P" } as const;
  /** A publisher Rights save whose derived write waits for indexing; manual metadata writes go to `metadata`. */
  const written = (): GridCommandResult => ({ outcome: "acknowledged", metadataWitness: metadataWriteFingerprint({ byline: "Mine" }) });
  function rightsRig(metadata: (command: { imageId: string; fieldId: string }) => GridCommandResult | Promise<GridCommandResult> = written) {
    const rig = { indexed: false, value: rightsValue as Record<string, string>, sent: [] as string[], version: 0 };
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      image.userMetadata = { ...image.userMetadata, usageRights: rig.indexed ? rig.value : {}, metadata: {}, lastModified: new Date(Date.UTC(2026, 10, 7) + ++rig.version * 1000).toISOString() };
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; operation: string; fieldId?: string; value?: unknown; derivedAfter?: string }, observeRights?: import("./grid-commands").ObserveRights, _derived?: unknown, _crop?: unknown, canSend?: () => boolean): Promise<GridCommandResult> => {
      // As in executeGridCommand, a derived-only continuation does not report the moment before a write.
      if (!command.derivedAfter) canSend?.();
      if (command.operation === "edit-metadata") { rig.sent.push(`${command.fieldId}:${command.imageId}:${command.value}`); return metadata({ imageId: command.imageId, fieldId: command.fieldId! }); }
      rig.sent.push(`${command.derivedAfter ? "derived-only" : "rights"}:${command.imageId}`);
      if (await observeRights!(command as import("./grid-commands").RightsCommand, command.derivedAfter ?? metadataWriteFingerprint({})!) !== true) return { outcome: "acknowledged", metadataFromRights: "not-sent" };
      rig.sent.push(`derived:${command.imageId}`);
      return { outcome: "acknowledged", metadataFromRights: "acknowledged" };
    };
    return { rig, observation, execute: execute as never };
  }
  const rightsSave = (editor: ReturnType<typeof createMetadataEditorStore>, targetIds: string[], value: Record<string, string> = rightsValue) =>
    editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value: value as never, targetIds }, false, undefined, "user")!;
  const bylineSave = (editor: ReturnType<typeof createMetadataEditorStore>, targetIds: string[]) =>
    editor.getState().submit({ fieldId: "metadata_byline", action: "overwrite", value: "Mine", targetIds }, false, undefined, "user")!;

  it.each([false, true])("keeps a refusal when the same running publisher edit is submitted again (Rights starts later: %s)", async rightsStartsLater => {
    vi.useFakeTimers();
    let releasePeer!: () => void;
    const peer = new Promise<GridCommandResult>(resolve => { releasePeer = () => resolve(written()); });
    const { rig, observation, execute } = rightsRig(({ imageId }) => imageId === "b" ? peer : { outcome: "rejected", status: 403, errorKey: "forbidden" });
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination({ permits: 4, reserved: 0 }));
    try {
      if (!rightsStartsLater) {
        rightsSave(editor, ["a"]);
        await vi.advanceTimersByTimeAsync(0);
      }
      const manual = bylineSave(editor, ["a", "b"]);
      await vi.advanceTimersByTimeAsync(0);
      expect(editor.getState().saves.get(manual)?.items.find(item => item.imageId === "a")?.state).toBe("rejected");
      if (rightsStartsLater) {
        rightsSave(editor, ["a"]);
        await vi.advanceTimersByTimeAsync(0);
      }
      expect(bylineSave(editor, ["a", "b"])).toBe(manual);
      rig.indexed = true;
      await vi.advanceTimersByTimeAsync(3000);
      const manualWrites = ["metadata_byline:a:Mine", "metadata_byline:b:Mine"];
      expect(rig.sent).toEqual(rightsStartsLater ? [...manualWrites, "rights:a", "derived:a"] : ["rights:a", ...manualWrites, "derived:a"]);
    } finally { releasePeer(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it.each(["stopped", "rejected"])("does not set a manual Byline edit again after the derived write when it was %s", async scenario => {
    vi.useFakeTimers();
    const { rig, observation, execute } = rightsRig(() => ({ outcome: "rejected", status: 403, errorKey: "forbidden" }));
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination({ permits: 4, reserved: 0 }));
    try {
      rightsSave(editor, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      const manual = bylineSave(editor, ["a"]);
      if (scenario === "stopped") editor.getState().stop(manual);
      await vi.advanceTimersByTimeAsync(0);
      rig.indexed = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect(rig.sent).toEqual(scenario === "stopped" ? ["rights:a", "derived:a"] : ["rights:a", "metadata_byline:a:Mine", "derived:a"]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("sets a Byline edit again after a partial stop only for the images already written", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const { rig, observation, execute } = rightsRig(async () => { await held; return written(); });
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination({ permits: 1, reserved: 0 }));
    try {
      rightsSave(editor, ["a", "b"]);
      await vi.advanceTimersByTimeAsync(0);
      const bulk = bylineSave(editor, ["a", "b"]);
      await vi.advanceTimersByTimeAsync(0);
      expect(rig.sent.filter(entry => entry.startsWith("metadata_byline"))).toEqual(["metadata_byline:a:Mine"]);
      editor.getState().stop(bulk);
      release();
      rig.indexed = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect(rig.sent.filter(entry => entry.startsWith("metadata_byline"))).toEqual(["metadata_byline:a:Mine", "metadata_byline:a:Mine"]);
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("sets a Byline edit once after the last derived write that ran, even when the replacing Rights save never sends", async () => {
    vi.useFakeTimers();
    const { rig, observation, execute } = rightsRig();
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination({ permits: 4, reserved: 0 }));
    try {
      rightsSave(editor, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      bylineSave(editor, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      const replacement = rightsSave(editor, ["a"], { ...rightsValue, creator: "Other" });
      editor.getState().stop(replacement);
      rig.indexed = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect(rig.sent).toEqual(["rights:a", "metadata_byline:a:Mine", "derived:a", "metadata_byline:a:Mine"]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it.each([[false, ["a"]], [true, []]])("sends only when the item's sending mark is recorded (storage refusing after the record was stored: %s)", async (blocked, expected) => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    let refusing = false;
    const refuse = () => { if (refusing) throw new DOMException("Quota", "QuotaExceededError"); };
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { refuse(); storage.set(key, value); },
      removeItem: (key: string) => { refuse(); storage.delete(key); },
    });
    vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void> | void) => Promise.resolve(callback({})) } });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id); attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string }, _observe?: unknown, _derived?: unknown, _crop?: unknown, canSend?: () => boolean): Promise<GridCommandResult> => {
      if (canSend?.() === false) return { outcome: "blocked", reason: "stopped" };
      sent.push(command.imageId);
      return { outcome: "acknowledged", expected: { credit: "Desk" } };
    };
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination());
    try {
      const id = editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ["a"] }, false, undefined, "user")!;
      // The record was stored at submit; from here storage refuses writes and removals.
      refusing = blocked;
      await vi.advanceTimersByTimeAsync(2000);
      expect(sent).toEqual(expected);
      if (blocked) expect(editor.getState().saves.get(id)!.items[0]).toMatchObject({ state: "stopped" });
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("does not send the derived write when its mark cannot be recorded, leaving Rights acknowledged and the derived write not sent", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    let refusing = false;
    const refuse = () => { if (refusing) throw new DOMException("Quota", "QuotaExceededError"); };
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { refuse(); storage.set(key, value); },
      removeItem: (key: string) => { refuse(); storage.delete(key); },
    });
    vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void> | void) => Promise.resolve(callback({})) } });
    const { rig, observation, execute } = rightsRig();
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination({ permits: 4, reserved: 0 }));
    try {
      const id = rightsSave(editor, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      rig.indexed = true;
      refusing = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect(rig.sent).toEqual(["rights:a"]);
      expect(editor.getState().saves.get(id)!.items[0].result).toMatchObject({ outcome: "acknowledged", metadataFromRights: "not-sent" });
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("does not send a re-assert when its marker cannot be cleared from the Rights journal", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    let refusing = false;
    const refuse = () => { if (refusing) throw new DOMException("Quota", "QuotaExceededError"); };
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { refuse(); storage.set(key, value); },
      removeItem: (key: string) => { refuse(); storage.delete(key); },
    });
    vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void> | void) => Promise.resolve(callback({})) } });
    const { rig, observation, execute } = rightsRig();
    rig.sent = Object.assign([] as string[], { push(...entries: string[]) { if (entries[0] === "derived:a") refusing = true; return Array.prototype.push.apply(this, entries); } });
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination({ permits: 4, reserved: 0 }));
    try {
      rightsSave(editor, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      bylineSave(editor, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      rig.indexed = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect([...rig.sent]).toEqual(["rights:a", "metadata_byline:a:Mine", "derived:a"]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  // KUP-059: both writes read-merge-write the whole metadata map, so the manual write and the derived write must not overlap on one image.
  it.each(["a manual write starts during the derived write", "the derived write is ready while a manual write is in flight"])("never overlaps a manual publisher write with the derived write when %s", async scenario => {
    vi.useFakeTimers();
    const { rig, observation } = rightsRig();
    rig.indexed = true;
    const log: string[] = [];
    const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
    const manualMs = scenario.startsWith("a manual") ? 50 : 4000;
    const execute = async (command: { imageId: string; operation: string; derivedAfter?: string }, observeRights?: import("./grid-commands").ObserveRights, _derived?: unknown, _crop?: unknown, canSend?: () => boolean): Promise<GridCommandResult> => {
      if (!command.derivedAfter) canSend?.();
      if (command.operation === "edit-metadata") { log.push("manual:start"); await sleep(manualMs); log.push("manual:end"); return { outcome: "acknowledged" }; }
      if (await observeRights!(command as import("./grid-commands").RightsCommand, metadataWriteFingerprint({})!) !== true) return { outcome: "acknowledged", metadataFromRights: "not-sent" };
      log.push("derived:start"); await sleep(200); log.push("derived:end");
      return { outcome: "acknowledged", metadataFromRights: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }));
    try {
      rightsSave(editor, ["a"]);
      if (scenario.startsWith("a manual")) {
        for (let waited = 0; !log.includes("derived:start") && waited < 5000; waited += 10) await vi.advanceTimersByTimeAsync(10);
        expect(log).toEqual(["derived:start"]);
      }
      bylineSave(editor, ["a"]);
      await vi.advanceTimersByTimeAsync(10_000);
      const active = new Set<string>();
      const overlaps = log.filter(entry => {
        const [kind, phase] = entry.split(":");
        if (phase === "end") { active.delete(kind); return false; }
        active.add(kind);
        return active.size > 1;
      });
      expect(overlaps).toEqual([]);
      expect(log).toContain("manual:start");
      expect(log.filter(entry => entry === "derived:start")).toHaveLength(1);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  describe("after a reload", () => {
    const storage = new Map<string, string>();
    const locked = new Set<string>();
    beforeEach(() => {
      vi.useFakeTimers();
      storage.clear();
      locked.clear();
      vi.stubGlobal("sessionStorage", {
        get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
        getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
        removeItem: (key: string) => { storage.delete(key); },
      });
      vi.stubGlobal("navigator", { locks: { request: (name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: (lock: object | null) => Promise<void> | void) => {
        if (locked.has(name)) return options.ifAvailable ? Promise.resolve(callback(null))
          : new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
        locked.add(name);
        return Promise.resolve(callback({})).finally(() => locked.delete(name));
      } } });
    });
    afterEach(() => { vi.useRealTimers(); });
    /** The first page's Rights save has been acknowledged and waits for indexing; then the page dies and a second one resumes it. */
    async function reload(first: ReturnType<typeof createMetadataEditorStore>, secondRig: ReturnType<typeof rightsRig>, activity?: ReturnType<typeof createActivityStore>) {
      const kept = new Map(storage);
      first.getState().dispose();
      storage.clear(); kept.forEach((value, key) => storage.set(key, value));
      locked.clear();
      resetImageFreshnessForTests();
      const second = createMetadataEditorStore(secondRig.execute, secondRig.observation, createEditingCoordination({ permits: 4, reserved: 0 }), activity);
      await resumeMetadataWork(second);
      return second;
    }

    it("keeps a restored batch refusal when a newer overwrite fails", async () => {
      const rejected = { outcome: "rejected", status: 403, errorKey: "forbidden" } as const;
      let releasePeer!: (result: GridCommandResult) => void;
      const peer = new Promise<GridCommandResult>(resolve => { releasePeer = resolve; });
      const one = rightsRig(({ imageId }) => imageId === "a" ? rejected : peer);
      const first = createMetadataEditorStore(one.execute, one.observation, createEditingCoordination({ permits: 4, reserved: 0 }));
      bylineSave(first, ["a", "b"]);
      await vi.advanceTimersByTimeAsync(0);
      expect(readJournals("metadata")[0]?.items.a?.final).toMatchObject({ state: "rejected" });
      const activity = createActivityStore({ storage: () => undefined });
      const two = rightsRig(() => rejected);
      const second = await reload(first, two, activity);
      try {
        second.getState().submit({ fieldId: "metadata_byline", action: "overwrite", value: "Replacement", targetIds: ["a"] }, true, undefined, "user");
        await vi.advanceTimersByTimeAsync(15_000);
        expect(two.rig.sent).toEqual(["metadata_byline:a:Replacement"]);
        expect([...activity.getState().entries.values()].filter(entry => entry.kind === "batch-issue")).toMatchObject([
          { imageIds: ["a"], outcomeClass: "rejected" },
        ]);
      } finally { releasePeer({ outcome: "unknown" }); second.getState().dispose(); }
    });

    it("measures a resumed write's retry window from the recorded checkpoint, not from the reload", async () => {
      const hung = new Promise<GridCommandResult>(() => {});
      const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id); attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
      const sentFirst = async (_command: unknown, ...rest: unknown[]) => { (rest[3] as (() => boolean) | undefined)?.(); return hung; };
      const first = createMetadataEditorStore(sentFirst as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }), createActivityStore({ storage: () => undefined }));
      first.getState().submit({ fieldId: "metadata_keywords", action: "add", value: "Late", targetIds: ["a"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(0);
      const sentAtCheckpoint = Date.now();
      await vi.advanceTimersByTimeAsync(5_000);
      const kept = new Map(storage);
      first.getState().dispose();
      storage.clear(); kept.forEach((value, key) => storage.set(key, value));
      locked.clear();
      const second = createMetadataEditorStore((async (_command: unknown, ...rest: unknown[]) => { (rest[3] as (() => boolean) | undefined)?.(); return { outcome: "unknown" } as GridCommandResult; }) as never, observation,
        createEditingCoordination({ permits: 4, reserved: 0 }), createActivityStore({ storage: () => undefined }));
      await resumeMetadataWork(second);
      try {
        await vi.advanceTimersByTimeAsync(15_000);
        const [need] = second.getState().retryNeeds();
        expect(need.availableAt).toBeLessThanOrEqual(sentAtCheckpoint + 1_000 + BATCH_POLICY.commandTimeoutMs * 2);
        expect(need.availableAt).toBeGreaterThanOrEqual(sentAtCheckpoint + BATCH_POLICY.commandTimeoutMs * 2);
      } finally { second.getState().dispose(); }
    });

    it("does not revive a stopped Byline edit that was recorded for a later re-assert", async () => {
      const one = rightsRig();
      const first = createMetadataEditorStore(one.execute, one.observation, createEditingCoordination({ permits: 4, reserved: 0 }));
      rightsSave(first, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      first.getState().stop(bylineSave(first, ["a"]));
      await vi.advanceTimersByTimeAsync(0);
      const two = rightsRig();
      const second = await reload(first, two);
      try {
        two.rig.indexed = true;
        await vi.advanceTimersByTimeAsync(3000);
        expect(two.rig.sent).toEqual(["derived-only:a", "derived:a"]);
      } finally { second.getState().dispose(); }
    });

    it("does not revive a rejected Byline edit after its own save has finished", async () => {
      const one = rightsRig(() => ({ outcome: "rejected", status: 403, errorKey: "forbidden" }));
      const first = createMetadataEditorStore(one.execute, one.observation, createEditingCoordination({ permits: 4, reserved: 0 }));
      rightsSave(first, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      const manual = bylineSave(first, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      expect(first.getState().saves.get(manual)).toMatchObject({ state: "finished", items: [{ state: "rejected" }] });
      const two = rightsRig();
      const second = await reload(first, two);
      try {
        two.rig.indexed = true;
        await vi.advanceTimersByTimeAsync(3000);
        expect(two.rig.sent).toEqual(["derived-only:a", "derived:a"]);
      } finally { second.getState().dispose(); }
    });

    it("keeps a resumed derived write in place when the user replaces its Rights value", async () => {
      const one = rightsRig();
      const first = createMetadataEditorStore(one.execute, one.observation, createEditingCoordination({ permits: 4, reserved: 0 }));
      rightsSave(first, ["a"]);
      await vi.advanceTimersByTimeAsync(0);
      const two = rightsRig();
      const second = await reload(first, two);
      try {
        const replacement = { ...rightsValue, publication: "P2" };
        rightsSave(second, ["a"], replacement);
        two.rig.indexed = true;
        await vi.advanceTimersByTimeAsync(20_000);
        const old = [...second.getState().saves.values()].find(save => (save.intent.value as { publication?: string }).publication === "P")!;
        expect(old.items[0].observation).not.toBe("superseded");
        expect(two.rig.sent.indexOf("rights:a")).toBeGreaterThan(two.rig.sent.indexOf("derived:a"));
      } finally { second.getState().dispose(); }
    });
  });

  it("still sends the derived write when a manual write changes the metadata during the Rights poll", async () => {
    vi.useFakeTimers();
    const value = { category: "publisher-photography", creator: "C", publication: "P" } as const;
    let metadata: Record<string, unknown> = {};
    const posts: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      image.userMetadata = { ...image.userMetadata, usageRights: value, metadata };
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; operation: string }, observeRights?: import("./grid-commands").ObserveRights): Promise<GridCommandResult> => {
      if (command.operation !== "edit-rights") return { outcome: "acknowledged" };
      metadata = { byline: "Manual" };
      if (await observeRights!(command as import("./grid-commands").RightsCommand, metadataWriteFingerprint({})!) !== true) return { outcome: "acknowledged", metadataFromRights: "not-sent" };
      posts.push("derived");
      return { outcome: "acknowledged", metadataFromRights: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 2, reserved: 0 }));
    try {
      editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value, targetIds: ["a"] }, false, undefined, "user");
      await vi.advanceTimersByTimeAsync(3000);
      expect(posts).toEqual(["derived"]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("sends a photoshoot edit while a Rights write on the same image is still in flight", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 4, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; operation: string }): Promise<GridCommandResult> => {
      sent.push(`${command.operation}:${command.imageId}`);
      if (command.operation === "edit-rights") await held;
      return { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, editing);
    try {
      editor.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value: { category: "pay-to-use" }, targetIds: ["a", "b"] });
      await vi.advanceTimersByTimeAsync(0);
      editor.getState().submit({ fieldId: "photoshoot", action: "overwrite", value: "Shoot", targetIds: ["a"] });
      await vi.advanceTimersByTimeAsync(0);
      expect(sent).toContain("edit-photoshoot:a");
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("restores a superseded item as finished, an unsent one as nothing to resend and an absent one as unknown", () => {
    const record = { id: "r", kind: "metadata", createdAt: 1, payload: null,
      items: { a: { s: "done", final: { imageId: "a", state: "stopped", observation: "superseded" } }, b: { s: "unsent" } } };
    const { restored, derivedAfter } = restoreJournalItems(record as never, ["a", "b", "c"]);
    expect(restored.get("a")).toMatchObject({ state: "stopped", observation: "superseded" });
    expect(restored.has("b")).toBe(false);
    expect(restored.get("c")).toMatchObject({ state: "unknown", observation: "pending" });
    expect(derivedAfter.size).toBe(0);
    const liveOnly = { ...record, payload: { origin: "upload", liveOnly: true } };
    expect(restoreJournalItems(liveOnly as never, ["b", "c"]).restored).toEqual(new Map([
      ["b", { imageId: "b", state: "not-started", observation: "unavailable" }],
      ["c", { imageId: "c", state: "unknown", result: { outcome: "unknown" }, observation: "pending" }],
    ]));
  });

  it("discards recorded work written before the journal version, never resuming it", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void> | void) => Promise.resolve(callback({})) } });
    openJournal("metadata", { intent: { fieldId: "metadata_credit", action: "overwrite", value: "Old", targetIds: ["x"] } }, ["x"]).set("x", { s: "sending" });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => observedImage(id)), publishImages: vi.fn() };
    const activity = createActivityStore({ storage: () => undefined });
    const editor = createMetadataEditorStore((async (command: { imageId: string }) => { sent.push(command.imageId); return { outcome: "acknowledged" }; }) as never, observation, createEditingCoordination(), activity);
    try {
      await resumeMetadataWork(editor);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(sent).toEqual([]);
      expect(editor.getState().saves.size).toBe(0);
      // It was sent before the reload and the record cannot be read back, so the user is told it may have landed.
      expect([...activity.getState().entries.values()]).toMatchObject([{ kind: "recovery", plane: "journal", outcomeClass: "uncertain", imageIds: ["x"] }]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("tells the user when a journal could not be written, and when a claim fails because Web Locks are missing but not because another tab holds the work", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    let refuse = false;
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (refuse) throw new DOMException("Quota", "QuotaExceededError"); storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void> | void) => Promise.resolve(callback({})) } });
    const observation = { readImages: async (requested: string[]) => requested.map(id => observedImage(id)), publishImages: vi.fn() };
    const execute = (async () => ({ outcome: "acknowledged" })) as never;
    const activity = createActivityStore({ storage: () => undefined });
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination(), activity);
    try {
      refuse = true;
      editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ["x", "y"] }, false, undefined, "user");
      refuse = false;
      expect([...activity.getState().entries.values()]).toMatchObject([{ kind: "recovery", outcomeClass: "failed", cause: "storage-failed", count: 2 }]);
      await vi.advanceTimersByTimeAsync(0);
    } finally { editor.getState().dispose(); }

    storage.clear();
    openJournal("metadata", { v: METADATA_JOURNAL_VERSION, intent: { fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ["z"] } }, ["z"]).set("z", { s: "sending" });
    const claims = async (locks: unknown) => {
      vi.stubGlobal("navigator", locks === undefined ? {} : { locks });
      const other = createActivityStore({ storage: () => undefined });
      const second = createMetadataEditorStore(execute, observation, createEditingCoordination(), other);
      try { await resumeMetadataWork(second); } finally { second.getState().dispose(); }
      return [...other.getState().entries.values()];
    };
    // Another tab holds the work: that tab owns the outcome, so nothing is remembered here.
    expect(await claims({ request: (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void> | void) => Promise.resolve(callback(null)) })).toEqual([]);
    storage.clear();
    openJournal("metadata", { v: METADATA_JOURNAL_VERSION, intent: { fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ["z"] } }, ["z"]).set("z", { s: "sending" });
    expect(await claims(undefined)).toMatchObject([{ kind: "recovery", outcomeClass: "uncertain", imageIds: ["z"] }]);
    vi.useRealTimers();
  });

  it("after a reload continues only provably unsent work, never resending what was sent or acknowledged", async () => {
    vi.useFakeTimers();
    let storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    const locked = new Set<string>();
    vi.stubGlobal("navigator", { locks: { request: (name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: (lock: object | null) => Promise<void> | void) => {
      if (locked.has(name)) return options.ifAvailable ? Promise.resolve(callback(null))
        : new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
      locked.add(name);
      return Promise.resolve(callback({})).finally(() => locked.delete(name));
    } } });
    const value = { category: "pay-to-use" } as const;
    const indexed = new Set(["a"]);
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      image.userMetadata = { ...image.userMetadata, usageRights: indexed.has(id) ? value : {}, metadata: {} };
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const before = metadataWriteFingerprint({})!;
    type Execute = (command: import("./grid-commands").RightsCommand, observeRights?: import("./grid-commands").ObserveRights, derived?: unknown, crop?: unknown, canSend?: () => boolean) => Promise<GridCommandResult>;
    const never = new Promise<never>(() => {});
    // a: fully saved; b: Rights acknowledged, awaiting indexing; c: sent, no answer; d: still reading its source.
    const firstLife: Execute = async (command, observeRights, _derived, _crop, canSend) => {
      if (command.imageId === "d" || command.imageId === "e") await never;
      canSend?.();
      if (command.imageId === "c") await never;
      if (await observeRights!(command, before) !== true) return { outcome: "acknowledged", metadataFromRights: "not-sent" };
      return { outcome: "acknowledged", metadataFromRights: "acknowledged" };
    };
    const firstEditing = createEditingCoordination({ permits: 4, reserved: 0 });
    const first = createMetadataEditorStore(firstLife as never, observation, firstEditing);
    const firstLabels = first;
    first.getState().submit({ fieldId: "usageRights_category", action: "overwrite", value, targetIds: ["a", "b", "c", "d"] });
    expect(firstLabels.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ["e"] })).toBeDefined();
    await vi.advanceTimersByTimeAsync(1500);
    openJournal("metadata", { v: METADATA_JOURNAL_VERSION, origin: "upload", liveOnly: true,
      intent: { fieldId: "labels", action: "add", value: "news", targetIds: ["live-upload"] } }, ["live-upload"]);
    // Reload: the page dies with its work in flight; the tab keeps its sessionStorage.
    const reloaded = new Map(storage);
    first.getState().dispose();
    firstLabels.getState().dispose();
    storage = reloaded;
    // The unloaded page's Web Locks and in-memory freshness facts go with it.
    locked.clear();
    resetImageFreshnessForTests();

    const sent: string[] = [];
    indexed.add("b");
    const secondLife: Execute = async (command, observeRights) => {
      if (command.operation !== "edit-rights") { sent.push(`${command.imageId}:${command.operation}`); return { outcome: "acknowledged" }; }
      sent.push(`${command.imageId}${command.derivedAfter ? ":derived-only" : ""}`);
      if (await observeRights!(command, command.derivedAfter ?? before) !== true) return { outcome: "acknowledged", metadataFromRights: "not-sent" };
      return { outcome: "acknowledged", metadataFromRights: "acknowledged" };
    };
    const editing = createEditingCoordination({ permits: 4, reserved: 0 });
    const second = createMetadataEditorStore(secondLife as never, observation, editing);
    try {
      await resumeMetadataWork(second);
      const [save] = second.getState().saves.values();
      expect(save.intent.targetIds).toEqual(["a", "b", "c", "d"]);
      indexed.add("d");
      await vi.advanceTimersByTimeAsync(15_000);
      expect(sent.sort()).toEqual(["b:derived-only", "d", "e:add-labels"]);
      expect([...second.getState().saves.values()].find(save => save.intent.targetIds.includes("live-upload"))?.items)
        .toMatchObject([{ imageId: "live-upload", state: "not-started" }]);
      const items = new Map(second.getState().saves.get(save.id)!.items.map(item => [item.imageId, item]));
      expect(items.get("a")).toMatchObject({ observation: "observed" });
      expect(items.get("c")).toMatchObject({ state: "unknown" });
      expect(items.get("b")).toMatchObject({ result: { metadataFromRights: "acknowledged" } });
      expect(second.getState().saves.get(save.id)!.state).toBe("finished");
      expect([...storage.keys()].filter(key => key.startsWith("kupua:workJournal:"))).toEqual([]);
    } finally { second.getState().dispose(); vi.useRealTimers(); }
  });

  it("after a crash at any storage write, never sends again what was sent and never restores a sent item as unsent", async () => {
    vi.useFakeTimers();
    let storage = new Map<string, string>();
    const snapshots: Map<string, string>[] = [new Map()];
    const sentAt: number[] = [];
    let recording = true;
    const record = () => { if (recording) snapshots.push(new Map(storage)); };
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); record(); },
      removeItem: (key: string) => { storage.delete(key); record(); },
    });
    const locked = new Set<string>();
    vi.stubGlobal("navigator", { locks: { request: (name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: (lock: object | null) => Promise<void> | void) => {
      if (locked.has(name)) return options.ifAvailable ? Promise.resolve(callback(null))
        : new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
      locked.add(name);
      return Promise.resolve(callback({})).finally(() => locked.delete(name));
    } } });
    // Three Rights images, one of them with a manual Byline edit meanwhile: Rights PUT, derived POST and a re-assert all run.
    const first = rightsRig();
    first.rig.sent = Object.assign([] as string[], { push(...entries: string[]) { for (const _ of entries) sentAt.push(snapshots.length - 1); return Array.prototype.push.apply(this, entries); } });
    const editor = createMetadataEditorStore(first.execute, first.observation, createEditingCoordination({ permits: 4, reserved: 0 }));
    rightsSave(editor, ["a", "b", "c"]);
    await vi.advanceTimersByTimeAsync(0);
    bylineSave(editor, ["a"]);
    await vi.advanceTimersByTimeAsync(0);
    first.rig.indexed = true;
    await vi.advanceTimersByTimeAsync(5000);
    editor.getState().dispose();
    recording = false;
    // A restored derived-only continuation logs its start and then the derived write; only the write counts.
    const count = (entries: string[]) => entries.filter(entry => !entry.startsWith("derived-only:")).reduce((counts, entry) => counts.set(entry, (counts.get(entry) ?? 0) + 1), new Map<string, number>());
    const full = count(first.rig.sent);
    expect([...full.keys()].sort()).toEqual(["derived:a", "derived:b", "derived:c", "metadata_byline:a:Mine", "rights:a", "rights:b", "rights:c"]);
    expect(full.get("metadata_byline:a:Mine")).toBe(2);

    for (let crash = 0; crash < snapshots.length; crash++) {
      storage = new Map(snapshots[crash]);
      locked.clear();
      resetImageFreshnessForTests();
      const second = rightsRig();
      second.rig.indexed = true;
      const reloaded = createMetadataEditorStore(second.execute, second.observation, createEditingCoordination({ permits: 4, reserved: 0 }));
      try {
        await resumeMetadataWork(reloaded);
        await vi.advanceTimersByTimeAsync(5000);
      } finally { reloaded.getState().dispose(); }
      // Everything sent up to the crash had its mark stored first, so it must not be sent again.
      const before = first.rig.sent.filter((_, index) => sentAt[index] <= crash);
      const rightsRecord = readJournals("metadata").find(record => (record.payload as { intent?: { fieldId?: string } }).intent?.fieldId === "usageRights_category");
      for (const entry of before) if (entry.startsWith("rights:") && rightsRecord) expect(rightsRecord.items[entry.slice(7)].s, `crash after write ${crash}: ${entry}`).not.toBe("unsent");
      const total = count([...before, ...second.rig.sent]);
      for (const [entry, times] of total) expect(times, `crash after write ${crash}: ${entry}`).toBeLessThanOrEqual(full.get(entry) ?? 0);
    }
    expect(snapshots.length).toBeGreaterThan(20);
  }, 60_000);

  it("writes a journal volume proportional to its targets, not to their square", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    let characters = 0;
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { characters += value.length; storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void> | void) => Promise.resolve(callback({})) } });
    const ids = Array.from({ length: 200 }, (_, index) => `image-${index}`);
    const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id); attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
    const editor = createMetadataEditorStore(async (_command: unknown, _observe?: unknown, _derived?: unknown, _crop?: unknown, canSend?: () => boolean) => { canSend?.(); return { outcome: "acknowledged" }; }, observation, createEditingCoordination());
    try {
      const id = editor.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ids }, false, undefined, "user")!;
      await vi.runAllTimersAsync();
      expect(editor.getState().saves.get(id)!.items.filter(item => item.observation === "observed")).toHaveLength(200);
      // Header once, then at most a state string per event (and a few events per target) plus small detail pages.
      expect(characters).toBeGreaterThan(200 * 200);
      expect(characters).toBeLessThan(4 * 200 * (200 + 10 + 1000));
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("does not send an item whose action is stopped after its permit was granted", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 2, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string }, ...[, , , canSend]: [unknown?, unknown?, unknown?, (() => boolean)?]): Promise<GridCommandResult> => {
      await held;
      if (canSend?.() === false) return { outcome: "blocked", reason: "stopped" };
      sent.push(command.imageId);
      return { outcome: "acknowledged", expected: { credit: "Desk" } };
    };
    const editor = createMetadataEditorStore(execute, observation, editing);
    try {
      const id = editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ["a", "b", "c"] })!;
      await vi.advanceTimersByTimeAsync(0);
      editor.getState().stop(id);
      release();
      await vi.runAllTimersAsync();
      expect(sent).toEqual([]);
      expect(editor.getState().saves.get(id)!.items.map(item => item.state)).toEqual(["stopped", "stopped", "stopped"]);
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("records unsent targets as ended when a save is stopped or halted, so a reload cannot send them", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    const editing = createEditingCoordination({ permits: 1, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let preflight!: () => void;
    const preflightHeld = new Promise<void>(resolve => { preflight = resolve; });
    let holdPreflight = true;
    const observation = { readImages: async (requested: string[]) => {
      if (holdPreflight) await preflightHeld;
      return requested.map(id => { const image = observedImage(id); attachEnrichment(image, { resource }); return image; });
    }, publishImages: vi.fn() };
    const execute = async (_command: unknown, ...[, , , canSend]: [unknown?, unknown?, unknown?, (() => boolean)?]): Promise<GridCommandResult> => {
      canSend?.();
      await held;
      return { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute, observation, editing);
    const unsent = () => readJournals("metadata").flatMap(record => Object.values(record.items)).filter(item => item.s === "unsent");
    const ids = Array.from({ length: BATCH_POLICY.maxTargets + 2 }, (_, index) => `image-${index}`);
    try {
      // Stop while the preflight read is still pending.
      const first = editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ids })!;
      await vi.advanceTimersByTimeAsync(0);
      editor.getState().stop(first);
      expect(unsent()).toEqual([]);
      preflight(); holdPreflight = false;
      await vi.advanceTimersByTimeAsync(0);
      // Stop while a later chunk has not started.
      const second = editor.getState().submit({ fieldId: "metadata_byline", action: "overwrite", value: "Desk", targetIds: ids })!;
      await vi.advanceTimersByTimeAsync(0);
      expect(unsent().length).toBeGreaterThan(0);
      editor.getState().stop(second);
      expect(unsent()).toEqual([]);
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("queues an identical action submitted again after the first was stopped", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination({ permits: 1, reserved: 0 });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id); attachEnrichment(image, { resource }); return image;
    }), publishImages: vi.fn() };
    const editor = createMetadataEditorStore(async () => { await held; return { outcome: "acknowledged" }; }, observation, editing);
    const intent = { fieldId: "metadata_credit" as const, action: "overwrite" as const, value: "Desk", targetIds: ["a", "b", "c"] };
    try {
      const first = editor.getState().submit(intent)!;
      await vi.advanceTimersByTimeAsync(0);
      editor.getState().stop(first);
      expect(editor.getState().submit(intent)).not.toBe(first);
    } finally { release(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("does not leave a restored item blocking later edits of its image", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    const locked = new Set<string>();
    vi.stubGlobal("navigator", { locks: { request: (name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: (lock: object | null) => Promise<void> | void) => {
      if (locked.has(name)) return options.ifAvailable ? Promise.resolve(callback(null))
        : new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
      locked.add(name);
      return Promise.resolve(callback({})).finally(() => locked.delete(name));
    } } });
    // Life 1: a Description save was acknowledged and a Credit save for the same image never started.
    const description = openJournal("metadata", { v: METADATA_JOURNAL_VERSION, intent: { fieldId: "metadata_description", action: "overwrite", value: "Caption", targetIds: ["x"] } }, ["x"]);
    description.set("x", { s: "acked", result: { outcome: "acknowledged" } });
    vi.advanceTimersByTime(1);
    openJournal("metadata", { v: METADATA_JOURNAL_VERSION, intent: { fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ["x"] } }, ["x"]);
    locked.clear();
    resetImageFreshnessForTests();
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id); attachEnrichment(image, { resource }); return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; fieldId?: string }): Promise<GridCommandResult> => {
      sent.push(`${command.imageId}:${command.fieldId}`);
      return { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination());
    try {
      await resumeMetadataWork(editor);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(sent).toHaveLength(1);
      expect([...editor.getState().saves.values()].every(save => !save.message)).toBe(true);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("drops recorded unsent work for a field the user has edited since the reload, whatever its value", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    const locked = new Set<string>();
    vi.stubGlobal("navigator", { locks: { request: (name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: (lock: object | null) => Promise<void> | void) => {
      if (locked.has(name)) return options.ifAvailable ? Promise.resolve(callback(null))
        : new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
      locked.add(name);
      return Promise.resolve(callback({})).finally(() => locked.delete(name));
    } } });
    openJournal("metadata", { v: METADATA_JOURNAL_VERSION, intent: { fieldId: "metadata_credit", action: "overwrite", value: "Old", targetIds: ["x", "y"] } }, ["x", "y"]);
    locked.clear();
    resetImageFreshnessForTests();
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id); attachEnrichment(image, { resource }); return image;
    }), publishImages: vi.fn() };
    const execute = async (command: object): Promise<GridCommandResult> => { sent.push(JSON.stringify(command)); return { outcome: "acknowledged" }; };
    const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination());
    try {
      editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Mine", targetIds: ["x"] }, false, undefined, "user");
      await resumeMetadataWork(editor);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(sent.filter(command => command.includes("Mine"))).toHaveLength(1);
      expect(sent.filter(command => command.includes("Old")).map(command => command.includes("\"x\"") || command.includes("/x\""))).toEqual([false]);
      expect([...editor.getState().saves.values()].find(save => save.intent.value === "Old")!.items.find(item => item.imageId === "x")?.state).toBe("stopped");
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("drops recorded label work for an image whose labels were edited in the label panel since the reload", async () => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return storage.size; }, key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    const locked = new Set<string>();
    vi.stubGlobal("navigator", { locks: { request: (name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: (lock: object | null) => Promise<void> | void) => {
      if (locked.has(name)) return options.ifAvailable ? Promise.resolve(callback(null))
        : new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
      locked.add(name);
      return Promise.resolve(callback({})).finally(() => locked.delete(name));
    } } });
    openJournal("metadata", { v: METADATA_JOURNAL_VERSION, intent: { fieldId: "labels", action: "add", value: ["old-label"], targetIds: ["x"] } }, ["x"]);
    locked.clear();
    resetImageFreshnessForTests();
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id); attachEnrichment(image, { resource }); return image;
    }), publishImages: vi.fn() };
    const execute = async (command: object): Promise<GridCommandResult> => { sent.push(JSON.stringify(command)); return { outcome: "acknowledged" }; };
    const editing = createEditingCoordination();
    const editor = createMetadataEditorStore(execute as never, observation, editing);
    const labels = editor;
    try {
      expect(labels.getState().submit({ fieldId: "labels", action: "add", value: "mine", targetIds: ["x"] }, false, undefined, "user")).toBeDefined();
      await resumeMetadataWork(editor);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(sent.some(command => command.includes("mine"))).toBe(true);
      expect(sent.some(command => command.includes("old-label"))).toBe(false);
    } finally { labels.getState().dispose(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("does not make a label save wait for a witnessed metadata write on the same image", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination();
    const sent: string[] = [];
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id, "old");
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; operation: string; fieldId?: string }): Promise<GridCommandResult> => {
      sent.push(command.fieldId ?? command.operation);
      return command.operation === "edit-metadata"
        ? { outcome: "acknowledged", expected: { credit: "Manual" }, metadataWitness: metadataWriteFingerprint({ credit: "Manual" }) }
        : { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute, observation, editing);
    const labels = editor;
    try {
      editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Manual", targetIds: ["first"] }, false, undefined, "user");
      expect(labels.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ["first"] }, false, undefined, "user")).toBeDefined();
      await vi.advanceTimersByTimeAsync(0);
      expect(sent.sort()).toEqual(["add-labels", "metadata_credit"]);
    } finally { editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("lets a metadata edit proceed while a label write on the same image is in flight, and other images too", async () => {
    vi.useFakeTimers();
    const editing = createEditingCoordination();
    const order: string[] = [];
    let resume!: () => void;
    const held = new Promise<void>(resolve => { resume = resolve; });
    const observation = { readImages: async (requested: string[]) => requested.map(id => {
      const image = observedImage(id);
      attachEnrichment(image, { resource });
      return image;
    }), publishImages: vi.fn() };
    const execute = async (command: { imageId: string; operation: string }): Promise<GridCommandResult> => {
      order.push(`${command.operation}:${command.imageId}`);
      if (command.operation === "add-labels") await held;
      return command.operation === "edit-metadata" ? { outcome: "acknowledged", expected: { credit: "Manual" } } : { outcome: "acknowledged" };
    };
    const editor = createMetadataEditorStore(execute, observation, editing);
    const labels = editor;
    const manual = (id: string) => editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Manual", targetIds: [id] }, false, undefined, "user");
    try {
      const ids = ["shared", "bulk-1"];
      expect(labels.getState().submit({ fieldId: "labels", action: "add", value: "news", targetIds: ids })).toBeDefined();
      manual("outside");
      manual("shared");
      await vi.advanceTimersByTimeAsync(0);
      expect(order).toContain("edit-metadata:outside");
      expect(order).toContain("edit-metadata:shared");
      resume(); await vi.runAllTimersAsync();
      expect(order.filter(entry => entry === "edit-metadata:shared")).toHaveLength(1);
    } finally { resume(); labels.getState().dispose(); editor.getState().dispose(); vi.useRealTimers(); }
  });
  describe("label ordering", () => {
    const setup = (permits = 4) => {
      vi.useFakeTimers();
      const sent: string[] = [];
      const releases: (() => void)[] = [];
      const observation = { readImages: async (requested: string[]) => requested.map(id => { const image = observedImage(id, "old"); attachEnrichment(image, { resource }); return image; }), publishImages: vi.fn() };
      const execute = async (command: { imageId: string; operation: string; labels?: string[]; label?: string }, ...rest: unknown[]): Promise<GridCommandResult> => {
        (rest[3] as (() => boolean) | undefined)?.();
        const name = `${command.operation}:${command.imageId}:${command.labels?.join(",") ?? command.label ?? ""}`;
        sent.push(name);
        if (command.operation === "add-labels" && command.labels?.[0] === "hold" || command.operation === "edit-metadata") await new Promise<void>(resolve => releases.push(resolve));
        return { outcome: "acknowledged" };
      };
      const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits, reserved: 1 }));
      const label = (action: "add" | "remove", value: string, ids = ["a"]) => editor.getState().submit({ fieldId: "labels", action, value, targetIds: ids }, false, undefined, "user");
      return { editor, sent, releases, label };
    };

    it("orders an add and a remove of the same label, so the older add cannot land after the newer remove", async () => {
      const { editor, sent, releases, label } = setup();
      try {
        label("add", "hold");
        await vi.advanceTimersByTimeAsync(0);
        label("remove", "hold");
        await vi.advanceTimersByTimeAsync(100);
        expect(sent).toEqual(["add-labels:a:hold"]);
        releases.splice(0).forEach(release => release());
        await vi.advanceTimersByTimeAsync(1000);
        expect(sent).toEqual(["add-labels:a:hold", "remove-label:a:hold"]);
      } finally { releases.forEach(release => release()); editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("does not serialise operations on different labels of one image", async () => {
      const { editor, sent, releases, label } = setup();
      try {
        label("add", "hold");
        await vi.advanceTimersByTimeAsync(0);
        label("add", "other");
        label("remove", "unrelated");
        await vi.advanceTimersByTimeAsync(100);
        expect(sent.sort()).toEqual(["add-labels:a:hold", "add-labels:a:other", "remove-label:a:unrelated"]);
      } finally { releases.forEach(release => release()); editor.getState().dispose(); vi.useRealTimers(); }
    });

    it("sends a label add at once for an image inside an unrelated bulk save", async () => {
      const { editor, sent, releases, label } = setup(2);
      try {
        const ids = ["a", "b", "c", "d"];
        editor.getState().submit({ fieldId: "metadata_credit", action: "overwrite", value: "Bulk", targetIds: ids });
        await vi.advanceTimersByTimeAsync(0);
        label("add", "news");
        await vi.advanceTimersByTimeAsync(100);
        expect(sent).toContain("add-labels:a:news");
      } finally { releases.forEach(release => release()); editor.getState().dispose(); vi.useRealTimers(); }
    });
  });

  it.each(["label", "metadata"])("%s queue waits for all literal labels but permits unrelated observed labels", async route => {
    vi.useFakeTimers();
    const wanted = ["news", "Desk", "Finals"];
    const stale = observedImage(), current = observedImage();
    stale.userMetadata!.labels = ["news", "Desk", "finals"];
    current.userMetadata!.labels = ["unrelated", "Finals", "news", "Desk"];
    const publishImages = vi.fn(), observation = { readImages: vi.fn().mockResolvedValueOnce([stale]).mockResolvedValue([current]), publishImages };
    const execute = vi.fn().mockResolvedValue({ outcome: "acknowledged" });
    const operation = route === "label" ? createLabelOperation(execute, observation) : createMetadataOperation(execute, observation);
    try {
      if (route === "label") await (operation as ReturnType<typeof createLabelOperation>).confirm({ ...intent, additionalLabels: wanted.slice(1) }, targets);
      else await (operation as ReturnType<typeof createMetadataOperation>).confirm({ fieldId: "labels", action: "add", value: wanted, targetIds: ["first"] }, targets);
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current]);
    } finally { operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });
  it("observes unarchive even when usage independently keeps the same image in Library", async () => {
    vi.useFakeTimers();
    const kept = (archived: boolean) => {
      const image = observedImage(); image.userMetadata!.archived = archived;
      attachEnrichment(image, { persisted: { value: true, reasons: archived ? ["usages", "archived"] : ["usages"] }, resource });
      return image;
    };
    const current = kept(false), publishImages = vi.fn();
    const operation = createMetadataOperation(async () => ({ outcome: "acknowledged" }), {
      readImages: vi.fn().mockResolvedValueOnce([kept(true)]).mockResolvedValue([current]), publishImages,
    });
    try {
      await operation.confirm({ fieldId: "archived", action: "overwrite", value: "unarchive", targetIds: ["first"] }, new Map([["first", { resource, archiveGrant: true }]]));
      expect(operation.getSnapshot()?.items[0].result?.outcome).toBe("acknowledged");
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current]);
    } finally { operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });
  it("observes only the acknowledged label prefix and stops queued work on expiry without leaving a conflict", async () => {
    const result = { outcome: "partial", status: 419, expected: { labels: ["news"] },
      labelSteps: { acknowledged: 1, rejected: 1, notSent: 0, uncertain: 0 } } as const;
    const execute = vi.fn().mockResolvedValue(result);
    const current = observedImage(), publishImages = vi.fn();
    const operation = createMetadataOperation(execute, { readImages: async () => [current], publishImages },
      { pacing: { nextStart: 0 }, dispatchConcurrency: 1 });
    try {
      await operation.confirm({ fieldId: "labels", action: "add", value: ["news"], removed: ["old"], targetIds: ["first", "next"] }, new Map([...targets, ["next", { resource }]]));
      expect(execute).toHaveBeenCalledOnce();
      expect(operation.getSnapshot()?.items).toMatchObject([{ state: "partial", observation: "observed", result }, { state: "stopped" }]);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current]);
    } finally { operation.stopRemaining(); operation.cancelObservation(); }
  });
  it("retains shared capacity reservations until every queued owner releases them", () => {
    recordImageAvailability(Array.from({ length: BATCH_POLICY.maxTouchedImages - 1 }, (_, index) => `unavailable-${index}`), "unavailable");
    const first = watchQueuedLabelTargets(["shared"])!;
    const second = watchQueuedLabelTargets(["shared"])!;
    first(); first();
    expect(watchQueuedLabelTargets(["another"])).toBeUndefined();
    second();
    const available = watchQueuedLabelTargets(["another"]);
    expect(available).toBeTypeOf("function");
    available?.();
  });

  it("publishes metadata only after the command's exact expected fields become visible", async () => {
    vi.useFakeTimers();
    const stale = { ...observedImage(), metadata: { credit: "Earlier credit", city: "Keep city" } };
    const current = { ...observedImage(), metadata: { credit: "New credit", city: "Keep city" },
      userMetadata: { lastModified: "2026-11-06T00:01:00Z" } };
    const execute = vi.fn().mockResolvedValue({ outcome: "unknown", expected: { credit: "New credit" } });
    const publishImages = vi.fn();
    const readSingleImage = vi.fn();
    const operation = createMetadataOperation(execute, {
      readImages: vi.fn().mockResolvedValueOnce([stale]).mockResolvedValue([current]), readSingleImage, publishImages,
    });
    try {
      await operation.confirm({ fieldId: "metadata_credit", action: "overwrite", value: "New credit", targetIds: ["first"] }, targets);
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current]);
      expect(operation.getSnapshot()?.items).toMatchObject([{ state: "unknown", observation: "observed" }]);
      expect(execute).toHaveBeenCalledOnce();
      expect(readSingleImage).not.toHaveBeenCalled();
    } finally { operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("confirms an acknowledged singleton from its scheduled by-ID read without reading Search", async () => {
    vi.useFakeTimers();
    const stale = { ...observedImage(), metadata: { credit: "Earlier credit" } };
    const current = { ...observedImage(), metadata: { credit: "New credit" },
      userMetadata: { lastModified: "2026-11-06T00:01:00Z" } };
    const readImages = vi.fn().mockResolvedValue([stale]);
    const readSingleImage = vi.fn().mockResolvedValueOnce(stale).mockResolvedValueOnce(current);
    const publishImages = vi.fn();
    const observation = { readImages, readSingleImage, publishImages,
      standalone: () => ({ imageId: "other", isCurrent: () => true, read: vi.fn(), unavailable: vi.fn() }) };
    const operation = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: current.metadata }), observation);
    try {
      await operation.confirm({ fieldId: "metadata_credit", action: "overwrite", value: "New credit", targetIds: ["first"] }, targets);
      await vi.advanceTimersByTimeAsync(0);
      expect(readSingleImage).toHaveBeenCalledTimes(1);
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      expect(readSingleImage).toHaveBeenCalledTimes(2);
      expect(readImages).not.toHaveBeenCalled();
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current], { retainUnselected: true });
      expect(operation.getSnapshot()?.items[0].observation).toBe("observed");
      const staleSearchHit = { ...stale };
      stampImageRead(staleSearchHit, undefined, captureImageRead(), "lean");
      expect(acceptImageRead(staleSearchHit, current)).toBe(current);
    } finally { operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("keeps confirmation pending if retention fills during a Detail handoff", async () => {
    vi.useFakeTimers();
    let ownsDetail = false;
    let canRetain = true;
    let releaseDetail!: () => void;
    const heldDetail = new Promise<undefined>(resolve => { releaseDetail = () => resolve(undefined); });
    const confirmed = () => ({ ...observedImage(), metadata: { credit: "New credit" } });
    const readImages = vi.fn(async () => [confirmed()]);
    const readSingleImage = vi.fn(async () => { ownsDetail = true; return confirmed(); });
    const detailRead = vi.fn(() => heldDetail);
    const publishImages = vi.fn();
    const publicationReady = vi.fn(() => true);
    const operation = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: { credit: "New credit" } }), {
      readImages, readSingleImage, canRetainSingleImage: () => canRetain, publishImages, publicationReady,
      standalone: () => ({ imageId: "first", isCurrent: () => ownsDetail, read: detailRead, unavailable: vi.fn() }),
    });
    try {
      await operation.confirm({ fieldId: "metadata_credit", action: "overwrite", value: "New credit", targetIds: ["first"] }, targets);
      expect(detailRead).toHaveBeenCalledOnce();
      ownsDetail = false;
      canRetain = false;
      releaseDetail();
      await vi.advanceTimersByTimeAsync(0);
      expect(operation.getSnapshot()?.items[0].observation).toBe("pending");
      expect(publishImages).not.toHaveBeenCalled();
      expect(publicationReady).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      expect(readImages).toHaveBeenCalledOnce();
      expect(readSingleImage).toHaveBeenCalledOnce();
      expect(operation.getSnapshot()?.items[0].observation).toBe("observed");
    } finally { releaseDetail(); operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("does not confirm or replay a write when by-ID omits the image", async () => {
    vi.useFakeTimers();
    const execute = vi.fn(async (): Promise<GridCommandResult> => ({ outcome: "acknowledged", expected: { credit: "New credit" } }));
    const readSingleImage = vi.fn().mockResolvedValue(undefined);
    const readImages = vi.fn();
    const publishImages = vi.fn();
    const operation = createMetadataOperation(execute, { readSingleImage, readImages, publishImages });
    try {
      await operation.confirm({ fieldId: "metadata_credit", action: "overwrite", value: "New credit", targetIds: ["first"] }, targets);
      await vi.runAllTimersAsync();
      expect(readSingleImage).toHaveBeenCalled();
      expect(execute).toHaveBeenCalledOnce();
      expect(readImages).not.toHaveBeenCalled();
      expect(publishImages).not.toHaveBeenCalled();
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "accepted-awaiting-visibility", observation: "deadline" });
    } finally { operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("waits for subject order as well as membership before confirming the edit", async () => {
    vi.useFakeTimers();
    const stale = { ...observedImage(), metadata: { subjects: ["news", "sport"] } };
    const current = { ...observedImage(), metadata: { subjects: ["sport", "news"] } };
    const publishImages = vi.fn();
    const operation = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: current.metadata }), {
      readImages: vi.fn().mockResolvedValueOnce([stale]).mockResolvedValue([current]), publishImages,
    });
    try {
      await operation.confirm({ fieldId: "metadata_subjects", action: "add", value: "news", targetIds: ["first"] }, targets);
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current]);
    } finally { operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("settles rejected and superseded recipients without waiting for an unrelated peer", async () => {
    vi.useFakeTimers();
    const ids = ["first", "denied", "slow"];
    const release = watchQueuedLabelTargets(ids)!;
    const current = { ...observedImage(), metadata: { credit: "new" }, userMetadata: { metadata: { credit: "new" } } };
    const readImages = vi.fn().mockResolvedValue([]);
    const older = createMetadataOperation(async command => command.imageId === "denied" ? { outcome: "rejected", status: 403, errorKey: "permission-denied" }
      : { outcome: "acknowledged", expected: { credit: "old" }, metadataWitness: metadataWriteFingerprint({ credit: "old" }) }, { readImages, publishImages: vi.fn() });
    const newer = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: { credit: "new" }, metadataWitness: metadataWriteFingerprint({ credit: "new" }) }),
      { readImages: async () => [current], publishImages: vi.fn() });
    const edit = { fieldId: "metadata_credit", action: "overwrite" } as const;
    try {
      await older.confirm({ ...edit, value: "old", targetIds: ids }, new Map(ids.map(id => [id, { resource }])));
      const grant = { resource: structuredClone(resource) };
      stampImageRead(observedImage(), grant, captureImageRead(), "lean");
      acceptImageOverlay("first", grant);
      await newer.confirm({ ...edit, value: "new", targetIds: ["first"] }, new Map([["first", grant]]));
      expect(newer.getSnapshot()?.items[0].observation).toBe("observed");
      readImages.mockResolvedValue([current]);
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      expect(older.getSnapshot()?.items.map(item => item.observation)).toEqual(["superseded", "unavailable", "pending"]);
    } finally { older.cancelObservation(); newer.cancelObservation(); release(); vi.useRealTimers(); }
  });

  it.each([true, false])("sends only this image's overwrite decision (%s) and observes an uncertain lease addition without replay", async overwrite => {
    vi.useFakeTimers();
    const lease = { access: "allow-syndication" } as const;
    const current = { ...observedImage(), leases: { leases: [lease] } };
    const execute = vi.fn().mockResolvedValue({ outcome: "unknown", expectedLeases: leaseSetKey([lease]) });
    const publishImages = vi.fn();
    const operation = createMetadataOperation(execute, {
      readImages: vi.fn().mockResolvedValueOnce([{ ...current, leases: { leases: [] } }]).mockResolvedValue([current]), publishImages,
    });
    try {
      const leaseId = "23a47def-4fea-44bb-b706-30bd5e145f31";
      await operation.confirm({ fieldId: "leases", action: "overwrite", value: { kind: "add", lease, approvedLeaseIds: { [overwrite ? "first" : "other"]: leaseId } }, targetIds: ["first"] }, targets);
      expect(execute).toHaveBeenCalledExactlyOnceWith({ operation: "edit-leases", resource, imageId: "first", value: { kind: "add", lease, approvedLeaseId: overwrite ? leaseId : undefined } });
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current]);
      expect(operation.getSnapshot()?.items).toMatchObject([{ state: "unknown", observation: "observed" }]);
      expect(execute).toHaveBeenCalledOnce();
    } finally { operation.stopRemaining(); operation.cancelObservation(); vi.useRealTimers(); }
  });

  it.each(["current", "old", "unknown"] as const)("observes explicit filing with %s evidence alongside unrelated memberships", async evidence => {
    const filedAt = "2026-11-06T00:02:00Z";
    const image = { ...observedImage(), collections: [
      { pathId: "news", actionData: { date: evidence === "old" ? "2026-11-06T00:01:00Z" : filedAt } }, { pathId: "desk" },
    ] };
    const publishImages = vi.fn();
    const operation = createMetadataOperation(async () => ({ outcome: evidence === "unknown" ? "unknown" : "acknowledged",
      expected: { filedCollections: ["news"], "filed:news": evidence === "unknown" ? "" : filedAt } }), {
      readImages: async () => [image], publishImages,
    });
    try {
      await operation.confirm({ fieldId: "collections", action: "add", value: ["news"], targetIds: ["first"] },
        new Map([["first", { resource, collectionGrant: true }]]));
      expect(operation.getSnapshot()?.items[0]?.observation).toBe(evidence === "current" ? "observed" : "pending");
      if (evidence === "current") expect(publishImages).toHaveBeenCalledWith([image]);
      else expect(publishImages).not.toHaveBeenCalled();
    } finally { operation.cancelObservation(); }
  });

  it("keeps observed collections and their grants separate from newer metadata on stale projections", async () => {
    const first = "2026-11-06T00:01:00Z", later = "2026-11-06T00:02:00Z";
    const read = (paths: string[], lastModified: string, credit = "old") => {
      const image = { ...observedImage(), collections: paths.map(pathId => ({ pathId })), lastModified,
        metadata: { credit }, userMetadata: { lastModified: credit === "old" ? first : later } };
      const overlay = { resource: structuredClone(resource), valid: credit === "old", removableCollections: new Set(paths),
        actions: [{ name: "add-collection", method: "POST" as const, href: "/collections" }, { name: "other", method: "GET" as const, href: "/other" }] };
      attachEnrichment(image, overlay);
      stampImageRead(image, overlay, captureImageRead(), "lean");
      return { image, overlay };
    };
    const confirm = async (paths: string[], credit: string) => {
      const operation = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: { collections: paths } }), {
        readImages: async () => [read(paths, first, credit).image], publishImages: vi.fn(),
      });
      try {
        const grant = read(paths.length ? [] : ["news"], first, credit).overlay;
        await operation.confirm({ fieldId: "collections", action: paths.length ? "add" : "remove", value: ["news"], targetIds: ["first"] },
          new Map([["first", { resource: grant.resource, collectionGrant: true }]]));
        expect(operation.getSnapshot()?.items[0]?.observation).toBe("observed");
      } finally { operation.cancelObservation(); }
    };
    const held = read(["old"], later);
    await confirm(["news"], "old");
    const current = read(["news"], first);
    expect(acceptImageRead(current.image)).toBe(current.image);
    expect(acceptImageRead(held.image, current.image)).toBe(current.image);
    const stale = read(["old"], first, "new");
    const body = acceptImageRead(stale.image, current.image)!;
    expect(body).toMatchObject({ metadata: { credit: "new" }, collections: [{ pathId: "news" }] });
    const overlay = acceptImageOverlay("first", stale.overlay, current.overlay);
    expect(overlay.valid).toBe(false);
    expect(overlay.actions?.map(action => action.name)).toEqual(["other"]);
    expect(overlay.removableCollections?.has("old")).not.toBe(true);
    expect(resolveImageOverlay(body, stale.overlay)?.removableCollections?.has("old")).not.toBe(true);
    await confirm([], "new");
    expect(acceptImageRead(read(["news"], first, "new").image)?.collections).toEqual([]);
    const external = read(["external"], later, "new");
    expect(acceptImageOverlay("first", external.overlay)).toBe(external.overlay);
    expect(acceptImageRead(read([], first, "new").image)?.collections).toEqual(external.image.collections);
    expect(acceptImageRead(read(["external"], later, "new").image)?.collections).toEqual(external.image.collections);
    const { image: byIdBody, overlay: byIdOverlay } = read(["old"], first, "Confirmed credit");
    byIdBody.userMetadata.lastModified = "2026-11-06T00:03:00Z";
    const publishImages = vi.fn();
    const operation = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: { credit: "Confirmed credit" } }), {
      readImages: vi.fn(), readSingleImage: async () => {
        stampImageRead(byIdBody, byIdOverlay, captureImageRead(), "full");
        return byIdBody;
      }, publishImages,
    });
    try {
      await operation.confirm({ fieldId: "metadata_credit", action: "overwrite", value: "Confirmed credit", targetIds: ["first"] },
        new Map([["first", { resource: external.overlay.resource }]]));
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ collections: [{ pathId: "external" }] })],
        { retainUnselected: true });
      expect(publishImages.mock.calls[0][0][0]).not.toBe(byIdBody);
    } finally { operation.cancelObservation(); }
  });

  it.each([true, false])("fences later lease bodies and overlays until newer evidence or a confirmed clear (versioned: %s)", async versioned => {
    const lease = { id: "first-lease", access: "allow-use" } as const;
    const timestamp = "2026-11-06T00:01:00Z";
    const read = (leases: Image["leases"]) => {
      const image = { ...observedImage(), leases };
      const overlay = { resource: structuredClone(resource), leasesSummary: { currentCount: leases?.leases?.length ?? 0, inactiveCount: 0, hasActiveAllowLease: false } };
      attachEnrichment(image, overlay);
      stampImageRead(image, overlay, captureImageRead(), "full");
      return { image, overlay };
    };
    const confirm = async (records: typeof lease[]) => {
      const grant = read({ leases: [lease], lastModified: versioned ? timestamp : undefined });
      acceptImageOverlay("first", grant.overlay);
      const operation = createMetadataOperation(async () => ({ outcome: "acknowledged", expectedLeases: leaseSetKey(records) }), {
        readImages: async () => [read({ leases: records, lastModified: versioned ? (records.length ? timestamp : "2026-11-06T00:00:30Z") : undefined }).image], publishImages: vi.fn(),
      });
      try {
        await operation.confirm({ fieldId: "leases", action: "overwrite", value: { kind: "replace", leases: records.map(({ access }) => ({ access })) }, targetIds: ["first"] }, new Map([["first", grant.overlay]]));
        expect(operation.getSnapshot()?.items[0].observation).toBe("observed");
      } finally { operation.cancelObservation(); }
    };
    await confirm([lease]);
    const current = read({ leases: [lease], lastModified: versioned ? timestamp : undefined });
    expect(acceptImageRead(current.image)).toBe(current.image);
    expect(acceptImageOverlay("first", current.overlay)).toBe(current.overlay);
    for (const lastModified of versioned ? ["2026-11-06T00:00:00Z", timestamp, undefined] : [undefined]) {
      const stale = read({ leases: [], lastModified });
      expect(acceptImageRead(stale.image, current.image)).toBe(current.image);
      expect(acceptImageRead(stale.image, stale.image)).toBeUndefined();
      expect(acceptImageOverlay("first", stale.overlay, current.overlay)).toBe(current.overlay);
      expect(resolveImageOverlay(current.image, current.overlay, stale.overlay)).toBe(current.overlay);
    }
    await confirm([]);
    expect(acceptImageRead(read({ leases: [lease], lastModified: versioned ? timestamp : undefined }).image)).toBeUndefined();
    if (versioned) {
      const newer = read({ leases: [lease], lastModified: "2026-11-06T00:02:00Z" });
      expect(acceptImageRead(newer.image)).toBe(newer.image);
      expect(acceptImageOverlay("first", newer.overlay)).toBe(newer.overlay);
      expect(acceptImageRead(read({ leases: [], lastModified: timestamp }).image, newer.image)).toBe(newer.image);
    }
  });

  it.each(["deadline", "failed", "exhausted"])("preserves Byline authority when an older standalone Credit read ends (%s)", async end => {
    vi.useFakeTimers();
    const credit = { ...observedImage(), metadata: { credit: "A" } };
    const byline = { ...observedImage(), metadata: { credit: "A", byline: "B" } };
    const creditGrant = { resource: structuredClone(resource) };
    const bylineGrant = { resource: structuredClone(resource) };
    attachEnrichment(credit, creditGrant);
    attachEnrichment(byline, bylineGrant);
    let release!: (image: Image | undefined) => void;
    const owner = { imageId: credit.id, isCurrent: () => true, unavailable: vi.fn(),
      read: vi.fn(() => new Promise<Image | undefined>(resolve => { release = resolve; })) };
    const earlier = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: { credit: "A" } }),
      { readImages: async () => [credit], publishImages: vi.fn(), standalone: () => owner });
    const later = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: { byline: "B" } }),
      { readImages: async () => [byline], publishImages: vi.fn() });
    try {
      await earlier.confirm({ fieldId: "metadata_credit", action: "overwrite", value: "A", targetIds: [credit.id] }, targets);
      expect(owner.read).toHaveBeenCalledOnce();
      const heldFull = { ...credit };
      stampImageRead(heldFull, undefined, captureImageRead(), "full");
      await later.confirm({ fieldId: "metadata_byline", action: "overwrite", value: "B", targetIds: [credit.id] }, new Map([[credit.id, creditGrant]]));
      expect(later.getSnapshot()?.items[0].observation).toBe("observed");
      if (end === "failed") release(undefined);
      if (end === "exhausted") release(heldFull);
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationWindowMs);
      expect(owner.unavailable).not.toHaveBeenCalled();
      expect(earlier.getSnapshot()?.items[0].observation).toBe("superseded");
      expect(owner.read).toHaveBeenCalledOnce();
      expect(isLabelAuthorityCurrent(credit.id, bylineGrant.resource)).toBe(true);
    } finally { release?.(undefined); earlier.cancelObservation(); later.cancelObservation(); vi.useRealTimers(); }
  });

  it("continues partial-coverage removal after an unchanged target and observes both images", async () => {
    vi.useFakeTimers();
    const ids = ["first", "second"];
    const executor = vi.fn().mockResolvedValueOnce({ outcome: "unchanged" }).mockResolvedValueOnce({ outcome: "acknowledged" });
    const readImages = vi.fn(async (ids: string[]) => ids.map(id => ({ ...observedImage(id), userMetadata: { labels: [] } })));
    const operation = createLabelOperation(executor, { readImages, publishImages: vi.fn() }, "connected");
    const completion = operation.confirm({ ...intent, action: "remove", targetIds: ids }, new Map(ids.map(id => [id, { resource }])));
    try {
      await vi.advanceTimersByTimeAsync(1_000);
      await completion;
      expect(executor.mock.calls.map(([command]) => command.imageId)).toEqual(ids);
      expect(operation.getSnapshot()?.items).toMatchObject([
        { state: "unchanged", result: { outcome: "unchanged" }, observation: "observed" },
        { state: "accepted-awaiting-visibility", result: { outcome: "acknowledged" }, observation: "observed" },
      ]);
    } finally { operation.stopRemaining(); operation.cancelObservation(); await completion; vi.useRealTimers(); }
  });

  it.each(["connected", "simulated"] as const)("keeps observing after a matching read is rejected as stale (%s)", async mode => {
    vi.useFakeTimers();
    const baseline = observedImage("first", "other");
    const stale = observedImage();
    stale.userMetadata!.lastModified = "2026-11-05T00:00:00Z";
    const current = observedImage();
    current.userMetadata!.lastModified = "2026-11-07T00:00:00Z";
    const readImages = vi.fn().mockImplementationOnce(async () => {
      stampImageRead(baseline, undefined, captureImageRead(), "lean");
      expect(acceptImageRead(baseline)).toBe(baseline);
      return [stale];
    }).mockResolvedValue([current]);
    const execute = vi.fn().mockResolvedValue({ outcome: "acknowledged" });
    const publishImages = vi.fn();
    const operation = createLabelOperation(execute, { readImages, publishImages }, mode);
    try {
      await operation.confirm(intent, targets);
      await vi.advanceTimersByTimeAsync(0);
      expect(publishImages).not.toHaveBeenCalled();
      expect(operation.getSnapshot()?.items[0].observation).toBe("pending");
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([current]);
      expect(operation.getSnapshot()?.items[0].observation).toBe("observed");
      expect(execute).toHaveBeenCalledOnce();
    } finally { operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("observes 100 targets including visibility delayed after the last acknowledgement", async () => {
    vi.useFakeTimers();
    const ids = Array.from({ length: 100 }, (_, index) => `batch-${index}`);
    let lastAcknowledgedAt = Infinity;
    const executor = vi.fn(async (command: LabelCommand): Promise<GridCommandResult> => {
      if (command.imageId === ids.at(-1)) lastAcknowledgedAt = Date.now();
      return { outcome: "acknowledged" };
    });
    const readImages = vi.fn(async (requested: string[]) => requested.map(id =>
      id === ids.at(-1) && Date.now() < lastAcknowledgedAt + 4_000
        ? { ...observedImage(id), userMetadata: { labels: [] } } : observedImage(id)));
    const operation = createLabelOperation(executor, { readImages, publishImages: vi.fn() }, "connected");
    const completion = operation.confirm({ ...intent, targetIds: ids }, new Map(ids.map(id => [id, { resource }])));
    try {
      await vi.advanceTimersByTimeAsync((ids.length - 1) * BATCH_POLICY.speed.startIntervalMs + 3_999);
      expect(operation.getSnapshot()?.items.filter(item => item.observation === "observed")).toHaveLength(99);
      expect(operation.getSnapshot()?.items.at(-1)?.observation).toBe("pending");
      await vi.advanceTimersByTimeAsync(1);
      await completion;
      expect(executor.mock.calls.map(([command]) => command.imageId)).toEqual(ids);
      expect(operation.getSnapshot()?.items.every(item => item.state === "accepted-awaiting-visibility" && item.observation === "observed")).toBe(true);
      expect(readImages).toHaveBeenCalledTimes(9);
      expect(readImages.mock.calls.at(-1)?.[0]).toEqual([ids.at(-1)]);
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationWindowMs);
      expect(readImages).toHaveBeenCalledTimes(9);
    } finally { operation.stopRemaining(); operation.cancelObservation(); await completion; vi.useRealTimers(); }
  });

  it("bounds connected readback by the deadline without replaying writes", async () => {
    vi.useFakeTimers();
    const ids = ["first", "second"];
    const executor = vi.fn().mockResolvedValue({ outcome: "acknowledged" });
    const readImages = vi.fn().mockResolvedValue([]);
    const publishImages = vi.fn();
    const operation = createLabelOperation(executor, { readImages, publishImages }, "connected");
    const completion = operation.confirm({ ...intent, targetIds: ids }, new Map(ids.map(imageId => [imageId, { resource }])));
    try {
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.speed.startIntervalMs + BATCH_POLICY.observationWindowMs - 1);
      expect(operation.getSnapshot()?.items.every(item => item.observation === "pending")).toBe(true);
      expect(readImages).toHaveBeenCalledTimes(20);
      await vi.advanceTimersByTimeAsync(1);
      await completion;
      expect(operation.getSnapshot()?.items).toMatchObject(ids.map(imageId => ({ imageId,
        state: "accepted-awaiting-visibility", observation: "deadline" })));
      expect(readImages.mock.calls.at(-1)?.[1].aborted).toBe(true);
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationWindowMs);
      expect(readImages).toHaveBeenCalledTimes(20);
      expect(executor).toHaveBeenCalledTimes(2);
      expect(publishImages).not.toHaveBeenCalled();
    } finally { operation.stopRemaining(); operation.cancelObservation(); await completion; vi.useRealTimers(); }
  });

  it("delays unsent commands after throttling without replaying the uncertain command", async () => {
    vi.useFakeTimers();
    const executor = vi.fn().mockResolvedValueOnce({ outcome: "unknown", status: 429 })
      .mockResolvedValue({ outcome: "rejected", status: 403, errorKey: "permission-denied" });
    const operation = createLabelOperation(executor, undefined, "connected");
    const ids = Array.from({ length: 9 }, (_, index) => `target-${index}`);
    const completion = operation.confirm({ ...intent, targetIds: ids }, new Map(ids.map(imageId => [imageId, { resource }])));
    try {
      await vi.advanceTimersByTimeAsync(999);
      expect(executor).toHaveBeenCalledTimes(8);
      await vi.advanceTimersByTimeAsync(1);
      expect(executor).toHaveBeenCalledTimes(9);
      await completion;
      expect(executor.mock.calls.map(call => call[0].imageId)).toEqual(ids);
      expect(operation.getSnapshot()?.items.map(item => item.state)).toEqual(["unknown", ...ids.slice(1).map(() => "rejected")]);
    } finally { operation.stopRemaining(); await completion; vi.useRealTimers(); }
  });

  it("bounds immediate connected dispatch without changing captured targets", async () => {
    vi.useFakeTimers();
    const starts: number[] = [];
    const releases: ((result: GridCommandResult) => void)[] = [];
    const executor = vi.fn((_command: LabelCommand) => {
      starts.push(Date.now());
      return new Promise<GridCommandResult>(resolve => releases.push(resolve));
    });
    const operation = createLabelOperation(executor, undefined, "connected");
    const ids = Array.from({ length: 10 }, (_, index) => `target-${index}`);
    const input = { ...intent, targetIds: [...ids] };
    const releaseReservation = watchQueuedLabelTargets(ids)!;
    const completion = operation.confirm(input, new Map(input.targetIds.map(imageId => [imageId, { resource }])));
    try {
      input.targetIds.splice(0, ids.length, "changed");
      await vi.advanceTimersByTimeAsync(0);
      expect(executor).toHaveBeenCalledTimes(8);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(executor).toHaveBeenCalledTimes(8);
      releases[0]({ outcome: "rejected", status: 403, errorKey: "permission-denied" });
      await vi.advanceTimersByTimeAsync(0);
      expect(executor).toHaveBeenCalledTimes(9);
      expect(starts[1] - starts[0]).toBe(0);
      expect(executor.mock.calls.map(call => call[0].imageId)).toEqual(ids.slice(0, 9));
      releases[1]({ outcome: "unknown" });
      await vi.advanceTimersByTimeAsync(0);
      expect(executor).toHaveBeenCalledTimes(10);
      releases[2]({ outcome: "acknowledged" });
      releases[3]({ outcome: "rejected", status: 403, errorKey: "permission-denied" });
      for (const release of releases.slice(4)) release({ outcome: "acknowledged" });
      await completion;
      expect(operation.getSnapshot()?.items.map(item => item.state)).toEqual([
        "rejected", "unknown", "accepted-awaiting-visibility", "rejected",
        ...ids.slice(4).map(() => "accepted-awaiting-visibility"),
      ]);
    } finally {
      operation.stopRemaining();
      for (const release of releases) release({ outcome: "unknown" });
      await vi.runAllTimersAsync();
      await completion;
      releaseReservation();
      vi.useRealTimers();
    }
  });

  it("observes completed work while flights are held and stops unsent targets at the deadline", async () => {
    vi.useFakeTimers();
    const releases: ((result: GridCommandResult) => void)[] = [];
    const executor = vi.fn().mockResolvedValueOnce({ outcome: "acknowledged" })
      .mockImplementation(() => new Promise<GridCommandResult>(resolve => releases.push(resolve)));
    const readImages = vi.fn().mockResolvedValue([observedImage()]);
    const publishImages = vi.fn();
    const operation = createLabelOperation(executor, { readImages, publishImages }, "connected");
    const held = Array.from({ length: 8 }, (_, index) => `held-${index}`);
    const ids = ["first", ...held, "unsent", "withdrawn"];
    const completion = operation.confirm({ ...intent, targetIds: ids }, new Map(ids.map(imageId => [imageId, { resource }])));
    try {
      await vi.advanceTimersByTimeAsync(750);
      expect(readImages).toHaveBeenCalledExactlyOnceWith(["first"], expect.any(AbortSignal));
      expect(executor).toHaveBeenCalledTimes(9);
      const denied = { resource: { links: [] } };
      stampImageRead(observedImage("withdrawn"), denied, captureImageRead(), "lean");
      acceptImageOverlay("withdrawn", denied);
      await vi.advanceTimersByTimeAsync(119_250);
      expect(operation.getSnapshot()?.items.slice(-2).map(item => item.state)).toEqual(["stopped", "stopped"]);
      expect(executor).toHaveBeenCalledTimes(9);
      expect(operation.getSnapshot()?.items[1].observation).toBe("pending");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([observedImage()]);
      expect(operation.getSnapshot()?.items).toMatchObject([
        { state: "accepted-awaiting-visibility", observation: "observed" },
        ...held.map(() => ({ state: "submitted", observation: "deadline" })),
        { state: "stopped" },
        { state: "stopped" },
      ]);
      expect(isLabelAuthorityCurrent("unsent", resource)).toBe(true);
      expect(isLabelAuthorityCurrent("withdrawn", resource)).toBe(false);
      for (const release of releases) release({ outcome: "unknown" });
      await completion;
      expect(executor).toHaveBeenCalledTimes(9);
      expect(readImages).toHaveBeenCalledTimes(1);
    } finally {
      operation.stopRemaining();
      operation.cancelObservation();
      for (const release of releases) release({ outcome: "unknown" });
      await completion;
      vi.useRealTimers();
    }
  });

  it("keeps rejected removal separate from observation and never reads or publishes it", async () => {
    const readImages = vi.fn();
    const publishImages = vi.fn();
    const executor = vi.fn().mockResolvedValue({ outcome: "rejected", status: 403, errorKey: "permission-denied" });
    const operation = createLabelOperation(executor, { readImages, publishImages });
    await operation.confirm({ ...intent, action: "remove" }, targets);
    expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "rejected", observation: "unavailable" });
    expect(executor).toHaveBeenCalledTimes(1);
    expect(readImages).not.toHaveBeenCalled();
    expect(publishImages).not.toHaveBeenCalled();
  });

  it("does not observe removal from missing labels or a failed required read", async () => {
    vi.useFakeTimers();
    const readImages = vi.fn().mockResolvedValueOnce([{ ...observedImage(), userMetadata: undefined }])
      .mockRejectedValueOnce(new Error("Synthetic access failure"));
    const publishImages = vi.fn();
    const operation = createLabelOperation(async () => ({ outcome: "acknowledged" }), { readImages, publishImages });
    try {
      await operation.confirm({ ...intent, action: "remove" }, targets);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "accepted-awaiting-visibility", observation: "unavailable" });
      expect(publishImages).not.toHaveBeenCalled();
      expect(readImages).toHaveBeenCalledTimes(2);
    } finally { operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("retains the exact existing label and immutable target through held removal", async () => {
    vi.useFakeTimers();
    let release!: (result: GridCommandResult) => void;
    const executor = vi.fn(() => new Promise<GridCommandResult>(resolve => { release = resolve; }));
    const readImages = vi.fn().mockResolvedValue([]);
    const publishImages = vi.fn();
    const operation = createLabelOperation(executor, { readImages, publishImages });
    const input = { action: "remove" as const, label: " news ", targetIds: ["first"] };
    const completion = operation.confirm(input, targets);
    try {
      input.targetIds[0] = "other";
      input.label = "changed";
      expect(executor).toHaveBeenCalledExactlyOnceWith({ operation: "remove-label", imageId: "first", label: " news ", resource });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(operation.getSnapshot()?.intent).toMatchObject({ fieldId: "labels", action: "remove", value: " news ", targetIds: ["first"] });
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "submitted" });
      release({ outcome: "unknown" });
      await completion;
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "unknown" });
      expect(publishImages).not.toHaveBeenCalled();
      expect(executor).toHaveBeenCalledTimes(1);
    } finally { operation.cancelObservation(); release({ outcome: "unknown" }); await completion; vi.useRealTimers(); }
  });

  it("observes single-image removal only from returned exact-label absence, retaining uncertainty", async () => {
    vi.useFakeTimers();
    const remaining = observedImage("first", "news suffix");
    const readImages = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([observedImage()]).mockResolvedValueOnce([remaining]);
    const publishImages = vi.fn();
    const executor = vi.fn().mockResolvedValue({ outcome: "unknown" });
    const operation = createLabelOperation(executor, { readImages, publishImages });
    try {
      await operation.confirm({ ...intent, action: "remove" }, targets);
      expect(executor).toHaveBeenCalledExactlyOnceWith({ operation: "remove-label", imageId: "first", label: "news", resource });
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      expect(readImages).toHaveBeenCalledTimes(2);
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([remaining]);
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "unknown", observation: "observed" });
      expect(await operation.confirm({ ...intent, action: "remove" }, targets)).toBe(false);
      expect(executor).toHaveBeenCalledTimes(1);
    } finally { operation.cancelObservation(); vi.useRealTimers(); }
  });

  it("accounts for unavailable captured targets without dispatching an eligible subset", async () => {
    const executor = vi.fn();
    const operation = createLabelOperation(executor);
    recordImageAvailability(["missing"], "unavailable");
    await operation.confirm({ ...intent, targetIds: ["first", "missing"] }, new Map([...targets, ["missing", { resource }]]));
    expect(operation.getSnapshot()).toMatchObject({ blocked: "capabilities",
      intent: { targetIds: ["first", "missing"] }, counts: { selected: 2, eligible: 1, unavailable: 1 } });
    expect(executor).not.toHaveBeenCalled();
  });
  it("needs no edit grant for labels but blocks the whole operation on an unavailable target", async () => {
    recordImageAvailability(["gone"], "unavailable");
    const executor = vi.fn().mockResolvedValue({ outcome: "acknowledged" });
    const blocked = createLabelOperation(executor);
    await blocked.confirm({ ...intent, targetIds: ["first", "gone"] }, new Map([...targets, ["gone", { resource }]]));
    expect(blocked.getSnapshot()).toMatchObject({ blocked: "capabilities", counts: { selected: 2, eligible: 1, unavailable: 1 } });
    expect(executor).not.toHaveBeenCalled();
    const ungranted = createLabelOperation(executor);
    await ungranted.confirm({ ...intent, targetIds: ["denied"] }, new Map([["denied", { resource: { links: [] } }]]));
    expect(ungranted.getSnapshot()?.blocked).toBeUndefined();
    expect(executor).toHaveBeenCalledOnce();
  });

  it("keeps direct-ES read-only even when supplied capabilities and a fake executor", async () => {
    vi.stubEnv("VITE_USE_MEDIA_API", "false");
    const executor = vi.fn();
    const operation = createLabelOperation(executor);
    await operation.confirm(intent, targets);
    expect(operation.getSnapshot()?.blocked).toBe("read-only");
    expect(executor).not.toHaveBeenCalled();
  });

  it("admits each captured fake command once and retains distinct held and partial outcomes", async () => {
    let acknowledge!: (result: GridCommandResult) => void;
    const executor = vi.fn()
      .mockImplementationOnce(() => new Promise<GridCommandResult>((resolve) => { acknowledge = resolve; }))
      .mockResolvedValueOnce({ outcome: "rejected", status: 403, errorKey: "permission-denied" })
      .mockRejectedValueOnce(new TypeError("response lost"));
    const operation = createLabelOperation(executor);
    const listener = vi.fn();
    const unsubscribe = operation.subscribe(listener);
    const input = { ...intent, targetIds: ["first", "second", "third"] };
    const ownedResource = structuredClone(resource);
    const ownedTargets = new Map(input.targetIds.map((imageId) => [imageId, {
      resource: imageId === "first" ? ownedResource
        : { links: [{ rel: "edits", href: `https://metadata.example.test/metadata/${imageId}` }] },
    }]));
    const completion = operation.confirm(input, ownedTargets);
    expect(executor).toHaveBeenCalledTimes(3);
    expect(operation.getSnapshot()?.items[0].state).toBe("submitted");
    expect(await operation.confirm({ ...intent, label: "different" }, targets)).toBe(false);
    input.targetIds.splice(0, 3, "new-selection");
    ownedResource.links.length = 0;
    ownedTargets.clear();
    expect(executor.mock.calls[0][0]).toEqual({ operation: "add-labels", imageId: "first", labels: ["news"], resource });
    acknowledge({ outcome: "acknowledged" });
    await completion;
    expect(operation.getSnapshot()?.items.map((item) => item.state)).toEqual([
      "accepted-awaiting-visibility", "rejected", "unknown",
    ]);
    expect(operation.getSnapshot()?.intent.targetIds).toEqual(["first", "second", "third"]);
    expect(executor).toHaveBeenCalledTimes(3);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  it("retains expiry and not-started reload requirements without replay", async () => {
    const executor = vi.fn()
      .mockResolvedValueOnce({ outcome: "rejected", status: 419, errorKey: "authentication-expired" })
      .mockResolvedValueOnce({ outcome: "blocked", reason: "reload-required" });
    const expired = createLabelOperation(executor);
    await expired.confirm(intent, targets);
    expect(expired.getSnapshot()?.items[0]).toMatchObject({ state: "rejected", result: { status: 419 } });
    const subsequent = createLabelOperation(executor);
    await subsequent.confirm(intent, targets);
    expect(subsequent.getSnapshot()?.items[0]).toEqual({ imageId: "first", state: "not-started", result: { outcome: "blocked", reason: "reload-required" } });
    expect(executor).toHaveBeenCalledTimes(2);
    executor.mockResolvedValueOnce({ outcome: "rejected", status: 419, errorKey: "authentication-expired" })
      .mockResolvedValue({ outcome: "blocked", reason: "reload-required" });
    const batch = createLabelOperation(executor, undefined, "connected");
    const active = Array.from({ length: 7 }, (_, index) => `active-${index}`);
    const ids = ["first", ...active, "unsent"];
    await batch.confirm({ ...intent, targetIds: ids }, new Map(ids.map(imageId => [imageId, { resource }])));
    expect(batch.getSnapshot()?.items.map(item => item.state)).toEqual(["rejected", ...active.map(() => "not-started"), "stopped"]);
    expect(executor).toHaveBeenCalledTimes(10);
  });

  it.each(["acknowledged", "unknown"] as const)("observes exact canonical labels without changing the %s command outcome", async outcome => {
    vi.useFakeTimers();
    const label = 'Added to Photo Sales, literal "quoted"';
    const readImages = vi.fn()
      .mockResolvedValueOnce([observedImage("first", label.toUpperCase())])
      .mockResolvedValueOnce([observedImage("first", `${label} suffix`)])
      .mockResolvedValueOnce([observedImage("first", label)]);
    const publishImages = vi.fn();
    const operation = createLabelOperation(async () => ({ outcome }), { readImages, publishImages });
    try {
      await operation.confirm({ ...intent, label }, targets);
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs - 1);
      expect(readImages).toHaveBeenCalledTimes(1);
      expect(publishImages).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(readImages).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      expect(readImages).toHaveBeenCalledTimes(3);
      expect(publishImages).toHaveBeenCalledExactlyOnceWith([observedImage("first", label)]);
      expect(operation.getSnapshot()?.items[0]).toMatchObject({
        state: outcome === "unknown" ? "unknown" : "accepted-awaiting-visibility", observation: "observed", result: { outcome },
      });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(readImages).toHaveBeenCalledTimes(3);
    } finally { vi.useRealTimers(); }
  });

  it.each(["failure", "deadline"] as const)("stops readback on %s and rejects actual late delivery", async reason => {
    vi.useFakeTimers();
    let release!: (images: Image[]) => void;
    let reject!: (error: Error) => void;
    const readImages = vi.fn((_ids: string[], _signal: AbortSignal) => new Promise<Image[]>((resolve, fail) => { release = resolve; reject = fail; }));
    const publishImages = vi.fn();
    const executor = vi.fn().mockResolvedValue({ outcome: "unknown" });
    const operation = createLabelOperation(executor, { readImages, publishImages });
    try {
      await operation.confirm(intent, targets);
      if (reason === "failure") reject(new Error("required read failed"));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "unknown", observation: reason === "failure" ? "unavailable" : "deadline" });
      expect(readImages.mock.calls[0][1].aborted).toBe(true);
      release([observedImage()]);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(publishImages).not.toHaveBeenCalled();
      expect(readImages).toHaveBeenCalledTimes(1);
      expect(executor).toHaveBeenCalledTimes(1);
    } finally { release([]); vi.useRealTimers(); }
  });

  it("refuses target and document-lifetime capacity overflow without truncation or dispatch", async () => {
    const readImages = vi.fn();
    const publishImages = vi.fn();
    const executor = vi.fn().mockResolvedValue({ outcome: "rejected", status: 403 });
    const submit = async (ids: string[]) => {
      const operation = createLabelOperation(executor, { readImages, publishImages });
      await operation.confirm({ ...intent, targetIds: ids }, new Map(ids.map(id => [id, { resource }])));
      return operation.getSnapshot();
    };
    expect((await submit(Array.from({ length: BATCH_POLICY.maxTargets + 1 }, (_, index) => `too-many-${index}`)))?.blocked).toBe("target-limit");
    expect(executor).not.toHaveBeenCalled();
    for (let group = 0; group < BATCH_POLICY.maxTouchedImages / BATCH_POLICY.maxTargets; group++) {
      expect((await submit(Array.from({ length: BATCH_POLICY.maxTargets }, (_, index) => `target-${group * BATCH_POLICY.maxTargets + index}`)))?.blocked).toBeUndefined();
    }
    expect(executor).toHaveBeenCalledTimes(BATCH_POLICY.maxTouchedImages);
    expect((await submit(["over-capacity"]))?.blocked).toBe("freshness-capacity");
    expect(executor).toHaveBeenCalledTimes(BATCH_POLICY.maxTouchedImages);
    expect(readImages).not.toHaveBeenCalled();
  });

  describe("when the session is lost", () => {
    const rig = (lose: "before-send" | "after-send" | "renewed" | "never", result: GridCommandResult = { outcome: "acknowledged", expected: { description: "x" } }) => {
      const activity = createActivityStore({ storage: () => undefined });
      const observation = { readImages: async (requested: string[]) => {
        if (lose === "before-send") invalidateGridSession(419);
        return requested.map(id => { const image = observedImage(id); image.userMetadata = { ...image.userMetadata, metadata: { description: lose === "renewed" ? "x" : "y" } }; attachEnrichment(image, { resource }); return image; });
      }, publishImages: vi.fn() };
      const execute = async (_command: unknown, ...rest: unknown[]): Promise<GridCommandResult> => {
        (rest[3] as (() => boolean) | undefined)?.();
        if (lose === "after-send" || lose === "renewed") invalidateGridSession(419);
        return result;
      };
      const editor = createMetadataEditorStore(execute as never, observation, createEditingCoordination({ permits: 4, reserved: 0 }), activity);
      const entries = (kind: string) => [...activity.getState().entries.values()].filter(entry => entry.kind === kind);
      return { editor, entries, submit: async (targetIds: string[]) => {
        editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "x", targetIds }, false, undefined, "user");
        await vi.advanceTimersByTimeAsync(15_000);
      } };
    };
    const at = (year: number) => { vi.useFakeTimers(); vi.setSystemTime(Date.UTC(year, 0, 1)); };
    afterEach(() => { setGridSessionRenewer(undefined); resetGridSessionForTests(); vi.useRealTimers(); });

    it.each([["one image", ["a"]], ["a bulk save", ["a", "b", "c"]]])("records %s that was never sent, with when the session was lost", async (_label, ids) => {
      at(2030);
      const { editor, entries, submit } = rig("before-send");
      try {
        await submit(ids);
        expect(entries("batch-issue")).toMatchObject([{ outcomeClass: "not-sent", cause: "session-lost", imageIds: ids, count: ids.length }]);
        expect(entries("batch-issue")[0].lostAt).toBe(Date.UTC(2030, 0, 1));
        expect(JSON.stringify(entries("batch-issue"))).not.toContain("reload");
      } finally { editor.getState().dispose(); }
    });

    it("records an edit left unconfirmed by the loss as a retry need that names the cause", async () => {
      at(2031);
      const { editor, entries, submit } = rig("after-send", { outcome: "unknown" });
      try {
        await submit(["a"]);
        expect(entries("retry")).toMatchObject([{ outcomeClass: "uncertain", cause: "session-lost", lostAt: Date.UTC(2031, 0, 1) }]);
      } finally { editor.getState().dispose(); }
    });

    it("records nothing for a single image refused for another reason, and no cause when the session was fine", async () => {
      at(2032);
      const refused = rig("never", { outcome: "rejected", status: 403, errorKey: "forbidden" });
      try {
        await refused.submit(["a"]);
        expect(refused.entries("batch-issue")).toEqual([]);
        const unconfirmed = rig("never", { outcome: "unknown" });
        await unconfirmed.submit(["a"]);
        expect(unconfirmed.entries("retry")).toHaveLength(1);
        expect(unconfirmed.entries("retry")[0]).not.toHaveProperty("cause");
        unconfirmed.editor.getState().dispose();
      } finally { refused.editor.getState().dispose(); }
    });

    it("records nothing when quiet renewal made the loss invisible and the edit was resent", async () => {
      at(2033);
      setGridSessionRenewer(async () => true);
      const { editor, entries, submit } = rig("renewed");
      try {
        await submit(["a", "b", "c"]);
        expect(isGridSessionInvalidated()).toBe(false);
        expect(getLastGridSessionLoss()).toBeNull();
        expect(entries("batch-issue")).toEqual([]);
        expect(entries("retry").filter(entry => entry.cause)).toEqual([]);
      } finally { editor.getState().dispose(); }
    });

    it("records a lone image whose only request came back refused as unauthenticated", async () => {
      at(2034);
      const { editor, entries, submit } = rig("after-send", { outcome: "rejected", status: 419, errorKey: "expired" });
      try {
        await submit(["a"]);
        expect(entries("batch-issue")).toMatchObject([{ outcomeClass: "rejected", cause: "session-lost", lostAt: Date.UTC(2034, 0, 1), imageIds: ["a"] }]);
      } finally { editor.getState().dispose(); }
    });
  });
});
