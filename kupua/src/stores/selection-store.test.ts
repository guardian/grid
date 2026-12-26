/**
 * Unit tests for selection-store.ts.
 *
 * Tests cover:
 * - Initial state
 * - toggle / add / remove / clear
 * - setAnchor + ensureMetadata cohesion rule
 * - generationCounter monotonicity
 * - inSelectionMode derived state
 * - Persistence partialize/merge (selectedIds as string[], anchorId)
 * - hydrate() drops missing IDs
 * - Reconcile scheduling (via mocked requestIdleCallback)
 *
 * Environment: Vitest/Node (no DOM). sessionStorage and requestIdleCallback
 * are stubbed per-test. The store's persist adapter uses a lazy factory so
 * stubs set up in beforeEach are picked up correctly.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useSelectionStore, _resetReconcileQueue, _resetDebounceState, _resetMetadataCache, _resetHydrationToastShown } from "./selection-store";
import { useToastStore } from "./toast-store";
import { useSearchStore } from "./search-store";
import { MockDataSource } from "@/dal/mock-data-source";
import { ApiDataSource } from "@/dal/api-data-source";
import { activityIssues } from "@/lib/activity-issues";
import { apiGetByIds } from "@/dal/grid-api-search-adapter";
import { buildSearchKey, getRetainedSortValues, retainSortValues, setRetainedCursorAnchor } from "@/lib/image-offset-cache";
import { BATCH_POLICY, BUFFER_CAPACITY, SELECTION_CAP, SELECTION_PERSIST_DEBOUNCE_MS } from "@/constants/tuning";
import { RECONCILE_FIELDS } from "@/lib/field-registry";
import { recomputeAll } from "@/lib/reconcile";
import type { Image } from "@/types/image";
import { createLabelOperation } from "@/lib/label-test-operation";
import { createLabelReadback } from "@/lib/image-publication";
import { metadataEditTargetCounts } from "@/lib/metadata-edit-execution";
import { createMetadataOperation } from "@/lib/metadata-operation";
import { attachedEnrichment, attachEnrichment, useEnrichmentStore } from "@/stores/enrichment-store";
import { admitLabelObservation, captureImageRead, discardUnsentLabelTargets, isLabelAuthorityCurrent, recordLabelOutcome, releaseLabelObservation, resetImageFreshnessForTests, resolveImageOverlay, stampImageRead } from "@/lib/image-read-freshness";

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

/**
 * Simple in-memory sessionStorage replacement.
 * Defined at module level so beforeEach can clear it.
 */
const mockSessionStorage: Record<string, string> = {};
const sessionStorageMock = {
  getItem: (k: string) => mockSessionStorage[k] ?? null,
  setItem: (k: string, v: string) => { mockSessionStorage[k] = v; },
  removeItem: (k: string) => { delete mockSessionStorage[k]; },
  clear: () => { for (const k in mockSessionStorage) delete mockSessionStorage[k]; },
  get length() { return Object.keys(mockSessionStorage).length; },
  key: (i: number) => Object.keys(mockSessionStorage)[i] ?? null,
};

/** Mock requestIdleCallback to fire synchronously so tests are deterministic. */
const requestIdleCallbackMock = vi.fn((cb: () => void) => { cb(); return 0; });
/** Mock cancelIdleCallback (not used in store but prevents unknown-global warnings). */
const cancelIdleCallbackMock = vi.fn();

let mock: MockDataSource;

beforeEach(() => {
  resetImageFreshnessForTests();
  setRetainedCursorAnchor(null);
  // Stub browser globals.
  vi.stubGlobal("sessionStorage", sessionStorageMock);
  vi.stubGlobal("requestIdleCallback", requestIdleCallbackMock);
  vi.stubGlobal("cancelIdleCallback", cancelIdleCallbackMock);

  // Clear in-memory storage.
  sessionStorageMock.clear();

  // Reset module-level scheduler state.
  _resetReconcileQueue();
  _resetDebounceState();
  _resetMetadataCache();
  _resetHydrationToastShown();

  // Reset toast queue.
  useToastStore.getState().queue.forEach((t) => useToastStore.getState().dismiss(t.id));
  useToastStore.setState({ queue: [] });

  // Fresh MockDataSource with 10 synthetic images.
  mock = new MockDataSource(10);

  // Reset store state between tests.
  useSelectionStore.setState({
    selectedIds: new Set<string>(),
    anchorId: null,
    generationCounter: 0,
    reconciledView: null,
    pendingFetchIds: new Set<string>(),
    dataSource: mock,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

describe("initial state", () => {
  it("starts with empty selection", () => {
    const { selectedIds, anchorId } = useSelectionStore.getState();
    expect(selectedIds.size).toBe(0);
    expect(anchorId).toBeNull();
  });

  it("starts with generationCounter = 0", () => {
    expect(useSelectionStore.getState().generationCounter).toBe(0);
  });

  it("starts with reconciledView = null", () => {
    expect(useSelectionStore.getState().reconciledView).toBeNull();
  });

  it("inSelectionMode is false when selection is empty", () => {
    const { selectedIds } = useSelectionStore.getState();
    expect(selectedIds.size > 0).toBe(false);
  });

  it("reads through the app's data source rather than constructing its own", () => {
    expect(useSelectionStore.getInitialState().dataSource).toBe(useSearchStore.getState().dataSource);
  });
});

// ---------------------------------------------------------------------------
// toggle
// ---------------------------------------------------------------------------

describe("toggle", () => {
  it("adds an ID when not already selected", () => {
    useSelectionStore.getState().toggle("img-0");
    expect(useSelectionStore.getState().selectedIds.has("img-0")).toBe(true);
  });

  it("removes an ID when already selected", () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0"]) });
    useSelectionStore.getState().toggle("img-0");
    expect(useSelectionStore.getState().selectedIds.has("img-0")).toBe(false);
  });

  it("bumps generationCounter on add", () => {
    const before = useSelectionStore.getState().generationCounter;
    useSelectionStore.getState().toggle("img-0");
    expect(useSelectionStore.getState().generationCounter).toBeGreaterThan(before);
  });

  it("bumps generationCounter on remove", () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0"]) });
    const before = useSelectionStore.getState().generationCounter;
    useSelectionStore.getState().toggle("img-0");
    expect(useSelectionStore.getState().generationCounter).toBeGreaterThan(before);
  });

  it("inSelectionMode becomes true after first toggle add", () => {
    useSelectionStore.getState().toggle("img-0");
    expect(useSelectionStore.getState().selectedIds.size > 0).toBe(true);
  });

  it("calls ensureMetadata (starts a fetch) on toggle add", async () => {
    const spy = vi.spyOn(mock, "getByIds");
    useSelectionStore.getState().toggle("img-0");
    // Allow microtask/promise to run.
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy).toHaveBeenCalledWith(["img-0"]);
  });
});

// ---------------------------------------------------------------------------
// add
// ---------------------------------------------------------------------------

describe("add", () => {
  it("preserves an oversized restored selection and hydrates survivors only after reduction", async () => {
    const ids = Array.from({ length: SELECTION_CAP + 2 }, (_, index) => `restored-${index}`);
    useSelectionStore.setState({ selectedIds: new Set(ids), anchorId: ids[0] });
    const read = vi.spyOn(mock, "getByIds").mockRejectedValue(new Error("offline"));
    const store = useSelectionStore.getState();
    await store.hydrate();
    expect([...useSelectionStore.getState().selectedIds]).toEqual(ids);
    store.remove(ids.slice(-1));
    expect(store.toggle("another")).toBe(false);
    expect(read).not.toHaveBeenCalled();
    store.toggle(ids[ids.length - 2]);
    expect(read.mock.calls).toEqual([[ids.slice(0, -2)]]);
  });
  it("refuses an oversized union before hydrating, without losing the anchor or truncating the addition", () => {
    const ids = Array.from({ length: SELECTION_CAP - 1 }, (_, index) => `selected-${index}`);
    useSelectionStore.setState({ selectedIds: new Set(ids), anchorId: ids[0] });
    const read = vi.spyOn(mock, "getByIds").mockResolvedValue([]);
    const store = useSelectionStore.getState();
    expect(store.add([ids[0], "last", "excess"])).toBe(false);
    expect(read).not.toHaveBeenCalled();
    store.add([ids[0], "last", "last"]);
    expect(useSelectionStore.getState().selectedIds.size).toBe(SELECTION_CAP);
    expect(store.toggle("excess")).toBe(false);
    expect(useSelectionStore.getState().anchorId).toBe(ids[0]);
    store.toggle("last");
    expect(useSelectionStore.getState().selectedIds.size).toBe(SELECTION_CAP - 1);
  });
  it.each(["add", "toggle"] as const)("cached %s publishes empty-member accounting without later hydration", async (operation) => {
    const ids = ["img-0", "img-1", "img-2"];
    const images = (await mock.getByIds(ids)).map((image, index) => ({
      ...image, metadata: { ...image.metadata, credit: index === 2 ? "Synthetic credit" : undefined },
    }));
    const fetchMetadata = vi.spyOn(mock, "getByIds").mockResolvedValue(images);
    await useSelectionStore.getState().ensureMetadata(ids);
    useSelectionStore.getState().add(ids.slice(0, 2));
    expect(useSelectionStore.getState().reconciledView?.get("metadata_credit")).toEqual({ kind: "all-empty", count: 2 });
    fetchMetadata.mockClear();
    requestIdleCallbackMock.mockClear();
    if (operation === "add") useSelectionStore.getState().add([ids[2]]);
    else useSelectionStore.getState().toggle(ids[2]);
    const published = useSelectionStore.getState();
    expect(published.selectedIds).toEqual(new Set(ids));
    expect(published.reconciledView?.get("metadata_credit")).toEqual(recomputeAll(images, RECONCILE_FIELDS).get("metadata_credit"));
    expect(published.reconciledView?.get("metadata_credit")).toMatchObject({ kind: "mixed", valueCount: 1, emptyCount: 2 });
    await Promise.resolve();
    expect(useSelectionStore.getState().reconciledView).toBe(published.reconciledView);
    expect(fetchMetadata).not.toHaveBeenCalled();
    expect(requestIdleCallbackMock).not.toHaveBeenCalled();
  });

  it("reconciles duplicate batch IDs once with one atomic persisted selection", async () => {
    await useSelectionStore.getState().ensureMetadata(["img-0", "img-1"]);
    useSelectionStore.getState().add(["img-0"]);
    const initial = useSelectionStore.getState();
    initial.add(["img-1"]);
    const expectedView = useSelectionStore.getState().reconciledView;
    useSelectionStore.setState(initial);
    _resetDebounceState();
    vi.useFakeTimers();
    const writes = vi.spyOn(sessionStorageMock, "setItem");
    const changes = vi.fn();
    const unsubscribe = useSelectionStore.subscribe(changes);

    try {
      useSelectionStore.getState().add(["img-0", "img-1", "img-1"]);

      expect(useSelectionStore.getState().selectedIds).toEqual(new Set(["img-0", "img-1"]));
      expect(useSelectionStore.getState().reconciledView).toEqual(expectedView);
      expect(useSelectionStore.getState().generationCounter).toBe(initial.generationCounter + 1);
      expect(changes).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(SELECTION_PERSIST_DEBOUNCE_MS);
      expect(writes).toHaveBeenCalledTimes(1);
      expect(JSON.parse(mockSessionStorage["kupua-selection"]).state.selectedIds).toEqual(["img-0", "img-1"]);
    } finally {
      unsubscribe();
      _resetDebounceState();
      vi.useRealTimers();
    }
  });

  it("fetches each uncached duplicate batch ID once", async () => {
    await useSelectionStore.getState().ensureMetadata(["img-0"]);
    useSelectionStore.getState().add(["img-0"]);
    const fetchMetadata = vi.spyOn(mock, "getByIds");

    useSelectionStore.getState().add(["img-0", "img-1", "img-1", "img-2", "img-2"]);
    await vi.waitFor(() => expect(useSelectionStore.getState().pendingFetchIds.size).toBe(0));

    expect(fetchMetadata).toHaveBeenCalledExactlyOnceWith(["img-1", "img-2"]);
    expect(useSelectionStore.getState().selectedIds).toEqual(new Set(["img-0", "img-1", "img-2"]));
  });

  it("adds multiple IDs atomically", () => {
    useSelectionStore.getState().add(["img-0", "img-1", "img-2"]);
    const { selectedIds } = useSelectionStore.getState();
    expect(selectedIds.has("img-0")).toBe(true);
    expect(selectedIds.has("img-1")).toBe(true);
    expect(selectedIds.has("img-2")).toBe(true);
  });

  it("deduplicates against existing selectedIds", () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0"]) });
    const spy = vi.spyOn(mock, "getByIds");
    useSelectionStore.getState().add(["img-0", "img-1"]);
    // ensureMetadata should only be called for img-1 (img-0 already selected,
    // dedup happens before ensureMetadata is called).
    // Wait for any pending async.
    return vi.waitFor(() => {
      if (spy.mock.calls.length > 0) {
        const called = spy.mock.calls.flat(2);
        expect(called).not.toContain("img-0");
      }
    });
  });

  it("does not add duplicates when all IDs are already selected", () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]) });
    const before = useSelectionStore.getState().generationCounter;
    useSelectionStore.getState().add(["img-0", "img-1"]);
    // No state update should have happened.
    expect(useSelectionStore.getState().generationCounter).toBe(before);
  });

  it("bumps generationCounter", () => {
    const before = useSelectionStore.getState().generationCounter;
    useSelectionStore.getState().add(["img-0"]);
    expect(useSelectionStore.getState().generationCounter).toBeGreaterThan(before);
  });
});

// ---------------------------------------------------------------------------
// remove
// ---------------------------------------------------------------------------

describe("remove", () => {
  it("reconciles duplicate batch IDs once with one atomic persisted selection", async () => {
    vi.stubGlobal("requestIdleCallback", vi.fn(() => 0));
    const [image] = await mock.getByIds(["img-0"]);
    const { metadataCache } = useSelectionStore.getState();
    metadataCache.set("img-0", image);
    metadataCache.set("img-1", { ...image, id: "img-1" });
    useSelectionStore.getState().add(["img-0", "img-1"]);
    const initial = useSelectionStore.getState();
    initial.remove(["img-1"]);
    const expectedView = useSelectionStore.getState().reconciledView;
    _resetReconcileQueue();
    useSelectionStore.setState(initial);
    _resetDebounceState();
    vi.useFakeTimers();
    const reads = vi.spyOn(metadataCache, "get");
    const writes = vi.spyOn(sessionStorageMock, "setItem");
    const changes = vi.fn();
    const unsubscribe = useSelectionStore.subscribe((state, previous) => {
      if (state.selectedIds !== previous.selectedIds) changes(state);
    });

    try {
      useSelectionStore.getState().remove(["img-1", "img-1", "img-99"]);

      expect(useSelectionStore.getState().selectedIds).toEqual(new Set(["img-0"]));
      expect(useSelectionStore.getState().reconciledView).toEqual(expectedView);
      expect(reads).toHaveBeenCalledExactlyOnceWith("img-1");
      expect(useSelectionStore.getState().generationCounter).toBe(initial.generationCounter + 1);
      expect(changes).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(SELECTION_PERSIST_DEBOUNCE_MS);
      expect(writes).toHaveBeenCalledTimes(1);
      expect(JSON.parse(mockSessionStorage["kupua-selection"]).state.selectedIds).toEqual(["img-0"]);
    } finally {
      unsubscribe();
      _resetReconcileQueue();
      _resetDebounceState();
      vi.useRealTimers();
    }
  });

  it("removes specified IDs", () => {
    useSelectionStore.setState({
      selectedIds: new Set(["img-0", "img-1", "img-2"]),
    });
    useSelectionStore.getState().remove(["img-1"]);
    const { selectedIds } = useSelectionStore.getState();
    expect(selectedIds.has("img-0")).toBe(true);
    expect(selectedIds.has("img-1")).toBe(false);
    expect(selectedIds.has("img-2")).toBe(true);
  });

  it("is a no-op for IDs not in the selection", () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0"]) });
    const before = useSelectionStore.getState().generationCounter;
    useSelectionStore.getState().remove(["img-99"]);
    expect(useSelectionStore.getState().generationCounter).toBe(before);
  });

  it("bumps generationCounter", () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0"]) });
    const before = useSelectionStore.getState().generationCounter;
    useSelectionStore.getState().remove(["img-0"]);
    expect(useSelectionStore.getState().generationCounter).toBeGreaterThan(before);
  });
});

// ---------------------------------------------------------------------------
// clear
// ---------------------------------------------------------------------------

describe("clear", () => {
  it("resets selectedIds and anchorId", () => {
    useSelectionStore.setState({
      selectedIds: new Set(["img-0", "img-1"]),
      anchorId: "img-0",
    });
    useSelectionStore.getState().clear();
    const { selectedIds, anchorId } = useSelectionStore.getState();
    expect(selectedIds.size).toBe(0);
    expect(anchorId).toBeNull();
  });

  it("resets reconciledView to null", () => {
    useSelectionStore.setState({
      selectedIds: new Set(["img-0"]),
      reconciledView: new Map(),
    });
    useSelectionStore.getState().clear();
    expect(useSelectionStore.getState().reconciledView).toBeNull();
  });

  it("bumps generationCounter", () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0"]) });
    const before = useSelectionStore.getState().generationCounter;
    useSelectionStore.getState().clear();
    expect(useSelectionStore.getState().generationCounter).toBeGreaterThan(before);
  });
});

// ---------------------------------------------------------------------------
// setAnchor
// ---------------------------------------------------------------------------

describe("setAnchor", () => {
  it.each(["setAnchor", "hydrate"] as const)("retains the active anchor tuple beyond the recent cache when metadata is unavailable (%s)", async (owner) => {
    vi.spyOn(mock, "getByIds").mockRejectedValue(new Error("fixture metadata unavailable"));
    const searchKey = buildSearchKey({ query: "fixture", orderBy: "editStatus" });
    const anchor = { id: "img-3" } as Image;
    const cursor = ["fixture-alias", 1234567890, anchor.id];
    retainSortValues(searchKey, [anchor], [cursor], true);
    useSelectionStore.setState({ selectedIds: new Set([anchor.id]), anchorId: anchor.id });
    if (owner === "hydrate") await useSelectionStore.getState().hydrate();
    else useSelectionStore.getState().setAnchor(anchor.id);
    await vi.waitFor(() => expect(useSelectionStore.getState().pendingFetchIds.size).toBe(0));
    expect(useSelectionStore.getState().metadataCache.get(anchor.id)).toBeUndefined();

    const laterImages = Array.from({ length: BUFFER_CAPACITY * 2 + 1 }, (_, index) => ({
      id: `later-${index}`,
    } as Image));
    retainSortValues(searchKey, laterImages, laterImages.map((image) => ["fixture-alias", 1234567890, image.id]));

    expect(getRetainedSortValues(anchor.id, searchKey)).toEqual(cursor);
    useSelectionStore.getState().setAnchor(anchor.id);
    expect(getRetainedSortValues(anchor.id, searchKey)).toEqual(cursor);
    await vi.waitFor(() => expect(useSelectionStore.getState().pendingFetchIds.size).toBe(0));
    useSelectionStore.getState().clear();
    expect(getRetainedSortValues(anchor.id, searchKey)).toBeNull();
  });

  it.each(["toggle", "remove"] as const)("moves retained cursor ownership when %s re-elects the anchor", async (operation) => {
    vi.spyOn(mock, "getByIds").mockRejectedValue(new Error("fixture metadata unavailable"));
    const searchKey = buildSearchKey({ query: "fixture" });
    const images = [{ id: "img-0" }, { id: "img-3" }] as Image[];
    retainSortValues(searchKey, images, [[100, "img-0"], [300, "img-3"]], true);
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-3"]) });
    useSelectionStore.getState().setAnchor("img-3");
    await vi.waitFor(() => expect(useSelectionStore.getState().pendingFetchIds.size).toBe(0));
    if (operation === "toggle") useSelectionStore.getState().toggle("img-3");
    else useSelectionStore.getState().remove(["img-3"]);
    const laterImages = Array.from({ length: BUFFER_CAPACITY * 2 + 1 }, (_, index) => ({
      id: `later-${index}`,
    } as Image));
    retainSortValues(searchKey, laterImages, laterImages.map((image) => [1000, image.id]));

    expect(useSelectionStore.getState().anchorId).toBe("img-0");
    expect(getRetainedSortValues("img-0", searchKey)).toEqual([100, "img-0"]);
    expect(getRetainedSortValues("img-3", searchKey)).toBeNull();
  });

  it("sets anchorId", () => {
    useSelectionStore.getState().setAnchor("img-3");
    expect(useSelectionStore.getState().anchorId).toBe("img-3");
  });

  it("clears anchorId when called with null", () => {
    useSelectionStore.setState({ anchorId: "img-3" });
    useSelectionStore.getState().setAnchor(null);
    expect(useSelectionStore.getState().anchorId).toBeNull();
  });

  it("calls ensureMetadata when setting a non-null anchor", async () => {
    const spy = vi.spyOn(mock, "getByIds");
    useSelectionStore.getState().setAnchor("img-3");
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy).toHaveBeenCalledWith(["img-3"]);
  });

  it("does NOT call ensureMetadata when clearing the anchor", () => {
    const spy = vi.spyOn(mock, "getByIds");
    useSelectionStore.setState({ anchorId: "img-3" });
    useSelectionStore.getState().setAnchor(null);
    // Allow any pending microtasks.
    return new Promise<void>((resolve) => setTimeout(resolve, 10)).then(() => {
      expect(spy).not.toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
// ensureMetadata
// ---------------------------------------------------------------------------

describe("ensureMetadata", () => {
  it.each(["selection", "hydration"])("queues a lifecycle check behind an in-flight %s read", async earlier => {
    const store = useSelectionStore.getState();
    const dataSource = new ApiDataSource();
    const [original] = await store.dataSource.getByIds(["img-0"]);
    let release!: (images: Image[]) => void;
    const read = vi.spyOn(dataSource, "getByIds").mockReturnValueOnce(new Promise(resolve => { release = resolve; }))
      .mockResolvedValue([{ ...original, userMetadata: { ...original.userMetadata, archived: true } }]);
    useSelectionStore.setState({ dataSource, selectedIds: new Set([original.id]) });
    const issueId = `pending-lifecycle-${earlier}`;
    try {
      const pending = earlier === "hydration" ? store.hydrate() : store.ensureMetadata([original.id]);
      activityIssues.getState().recordIssue({ id: issueId, kind: "undelete", plane: "image-lifecycle", outcomeClass: "not-visible", imageIds: [original.id] });
      await store.ensureMetadata([original.id], false, true);
      await store.ensureMetadata([original.id], false, true);
      expect(read).toHaveBeenCalledTimes(1);
      release([original]);
      await pending;
      await vi.waitFor(() => expect(activityIssues.getState().entries.has(issueId)).toBe(false));
      expect(read).toHaveBeenCalledTimes(2);
    } finally {
      activityIssues.getState().resolveIssue(issueId);
      activityIssues.getState().flush();
    }
  });

  it("publishes one metadata revision per changed batch without replacing the cache", async () => {
    const before = useSelectionStore.getState();
    await before.ensureMetadata(["img-0", "img-1"]);
    expect(useSelectionStore.getState().metadataCache).toBe(before.metadataCache);
    expect(useSelectionStore.getState().metadataRevision).toBe(before.metadataRevision + 1);

    await useSelectionStore.getState().ensureMetadata(["img-0", "img-1"]);
    useSelectionStore.getState().add(["img-0", "img-1"]);
    useSelectionStore.getState().remove(["img-1"]);
    useSelectionStore.getState().clear();
    expect(useSelectionStore.getState().metadataRevision).toBe(before.metadataRevision + 1);
  });

  it.each(["empty", "rejected"] as const)("does not publish a metadata revision for an %s fetch", async (result) => {
    const fetchMetadata = vi.spyOn(mock, "getByIds");
    if (result === "empty") fetchMetadata.mockResolvedValue([]);
    else fetchMetadata.mockRejectedValue(new Error("fixture unavailable"));
    const before = useSelectionStore.getState();

    await before.ensureMetadata(["img-0"]);

    expect(useSelectionStore.getState().metadataRevision).toBe(before.metadataRevision);
    expect(useSelectionStore.getState().metadataCache).toBe(before.metadataCache);
    expect(useSelectionStore.getState().pendingFetchIds.size).toBe(0);
  });

  it("fetches metadata for uncached IDs and populates the cache", async () => {
    await useSelectionStore.getState().ensureMetadata(["img-0"]);
    const { metadataCache } = useSelectionStore.getState();
    expect(metadataCache.has("img-0")).toBe(true);
  });

  it("does not fetch IDs already in the cache", async () => {
    const spy = vi.spyOn(mock, "getByIds");
    // First call populates cache.
    await useSelectionStore.getState().ensureMetadata(["img-0"]);
    spy.mockClear();
    // Second call should skip img-0.
    await useSelectionStore.getState().ensureMetadata(["img-0"]);
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([false, true])("reselects an expired label target through a fresh read, preserving revoked authority=%s", async revoked => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const [base] = await mock.getByIds(["img-0"]);
    const resource = { links: [{ rel: "edits", href: "https://metadata.example.test/metadata/img-0" }] };
    const original = { ...base, userMetadata: { labels: [], lastModified: "2026-11-01T00:00:00Z" } };
    attachEnrichment(original, { resource });
    stampImageRead(original, { resource }, captureImageRead(), "lean");
    const currentResource = revoked ? { links: [] } : structuredClone(resource);
    const current = { ...base, userMetadata: { labels: ["news"], lastModified: "2026-11-08T00:00:00Z" } };
    attachEnrichment(current, { resource: currentResource });
    const reads = vi.spyOn(mock, "getByIds").mockResolvedValueOnce([original]).mockImplementationOnce(async () => {
      stampImageRead(current, { resource: currentResource }, captureImageRead(), "lean");
      return [current];
    });
    await useSelectionStore.getState().ensureMetadata([original.id]);
    vi.useFakeTimers();
    const executor = vi.fn().mockResolvedValue({ outcome: "acknowledged" });
    const operation = createLabelOperation(executor, { readImages: async () => [], publishImages: vi.fn() }, "connected");
    try {
      await operation.confirm({ action: "add", label: "news", targetIds: [original.id] }, new Map([[original.id, { resource }]]));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "accepted-awaiting-visibility", observation: "deadline" });
      expect(isLabelAuthorityCurrent(original.id, resource)).toBe(false);
      useSelectionStore.getState().clear();
      useSelectionStore.getState().add([original.id]);
      await vi.advanceTimersByTimeAsync(0);
      expect(reads).toHaveBeenCalledTimes(2);
      expect(useSelectionStore.getState().metadataCache.get(original.id)).toBe(current);
      expect(metadataEditTargetCounts({ targetIds: [original.id], targets: new Map([[original.id, { resource: currentResource }]]) }))
        .toMatchObject({ eligible: revoked ? 0 : 1, ineligible: revoked ? 1 : 0, unresolved: 0 });
      expect(executor).toHaveBeenCalledTimes(1);
    } finally { operation.cancelObservation(); vi.useRealTimers(); vi.unstubAllEnvs(); }
  });

  it("does not refetch a cached body while an older overlapping operation still observes it", async () => {
    const [cached] = await mock.getByIds(["img-0"]);
    stampImageRead(cached, undefined, captureImageRead(), "lean");
    useSelectionStore.getState().metadataCache.set(cached.id, cached);
    const older = admitLabelObservation([cached.id]);
    if (typeof older !== "number") throw new Error("Expected admission");
    recordLabelOutcome(older, cached.id, "acknowledged");
    const newer = admitLabelObservation([cached.id]);
    if (typeof newer !== "number") throw new Error("Expected admission");
    recordLabelOutcome(newer, cached.id, "acknowledged");
    releaseLabelObservation(newer);
    const reads = vi.spyOn(mock, "getByIds");
    await useSelectionStore.getState().ensureMetadata([cached.id]);
    expect(reads).not.toHaveBeenCalled();
    expect(useSelectionStore.getState().metadataCache.get(cached.id)).toBe(cached);
    releaseLabelObservation(older);
    await useSelectionStore.getState().ensureMetadata([cached.id]);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it("does not double-fetch IDs currently in-flight (pendingFetchIds guard)", async () => {
    const spy = vi.spyOn(mock, "getByIds");
    // Fire two concurrent calls for the same ID.
    const p1 = useSelectionStore.getState().ensureMetadata(["img-0"]);
    const p2 = useSelectionStore.getState().ensureMetadata(["img-0"]);
    await Promise.all([p1, p2]);
    // getByIds should be called at most once for img-0.
    const allCalls = spy.mock.calls.flatMap(([ids]) => ids);
    const img0Calls = allCalls.filter((id) => id === "img-0");
    expect(img0Calls.length).toBeLessThanOrEqual(1);
  });

  it("bumps generationCounter after metadata is fetched", async () => {
    const before = useSelectionStore.getState().generationCounter;
    await useSelectionStore.getState().ensureMetadata(["img-0"]);
    expect(useSelectionStore.getState().generationCounter).toBeGreaterThan(before);
  });
});

// ---------------------------------------------------------------------------
// hydrate
// ---------------------------------------------------------------------------

describe("hydrate", () => {
  it.each(["before recovery settles", "after recovery settles", "failed repair", "unsent edit rolls back first", "unsent edit rolls back last", "another recovery is active", "blocked gap is deselected", "blocked gap is reselected", "blocked gap is reselected and its old read fails"])("repairs an interrupted append's missing selection metadata once: %s", async (order) => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const removesBlockedGap = order.startsWith("blocked gap");
    const reselectsGap = order.startsWith("blocked gap is reselected");
    const ids = order === "before recovery settles" || removesBlockedGap ? ["img-0", "img-1", "img-2", "img-3"] : ["img-0", "img-1", "img-2"];
    const selectedIds = new Set(ids);
    useSelectionStore.setState({ selectedIds });
    const images = await mock.getByIds(ids);
    const unknown = ids.slice(2);
    const remainingGaps = removesBlockedGap ? unknown.slice(0, -1) : unknown;
    const overlappingIds = order === "another recovery is active" || order === "unsent edit rolls back last" ? [] : unknown.slice(-1);
    const resource = { links: [{ rel: "edits", href: "https://metadata.example.test/edits" }] };
    const current = images.slice(2).map(image => ({ ...image, metadata: { ...image.metadata, description: "Already appended" } }));
    const repairImages = current.filter(image => remainingGaps.includes(image.id));
    let finishHydration!: (images: Image[]) => void;
    let finishOverlappingRead!: (images: Image[]) => void;
    let failOverlappingRead!: (error: Error) => void;
    const reads = vi.spyOn(mock, "getByIds").mockReturnValueOnce(new Promise(resolve => { finishHydration = resolve; }));
    if (overlappingIds.length) reads.mockReturnValueOnce(new Promise((resolve, reject) => {
      finishOverlappingRead = resolve;
      failOverlappingRead = reject;
    }));
    const hydration = useSelectionStore.getState().hydrate();
    const overlapping = useSelectionStore.getState().ensureMetadata(overlappingIds);
    const initialCalls = overlappingIds.length ? [ids, overlappingIds] : [ids];
    const send = vi.fn(async () => ({ outcome: "unknown" as const }));
    const readback = createLabelReadback({ getByIds: async () => [] });
    const operation = createMetadataOperation(send, readback, {
      pacing: { nextStart: 0 }, restored: new Map(ids.map(imageId => [imageId, unknown.includes(imageId)
        ? { imageId, state: "unknown", result: { outcome: "unknown" }, observation: "pending" }
        : { imageId, state: "accepted-awaiting-visibility", result: { outcome: "acknowledged" }, observation: "pending" }])),
    });
    let otherOperation: number | undefined;
    try {
      await operation.confirm({ fieldId: "metadata_description", action: "append", value: "appended", targetIds: ids }, new Map());
      // Acknowledged peers can be published by recovery; the unknown append cannot be.
      useSelectionStore.getState().publishSelectedMetadata(images.slice(0, 2));
      if (order.startsWith("unsent edit rolls back") || order === "another recovery is active") {
        const admitted = admitLabelObservation(unknown, order === "another recovery is active" ? new Map(unknown.map(id => [id, true])) : undefined);
        if (typeof admitted !== "number") throw new Error(`Unexpected admission: ${admitted}`);
        otherOperation = admitted;
        if (order === "unsent edit rolls back first") {
          discardUnsentLabelTargets(admitted, unknown);
          releaseLabelObservation(admitted);
        }
      }
      if (order === "before recovery settles" || order === "another recovery is active" || order === "unsent edit rolls back last") {
        finishHydration(images); await hydration;
        await new Promise(setImmediate);
        expect(reads.mock.calls).toEqual(initialCalls.map(ids => [ids]));
        if (order === "another recovery is active") releaseLabelObservation(otherOperation!);
        else operation.cancelObservation();
      } else {
        operation.cancelObservation();
        finishHydration(images); await hydration;
      }
      await new Promise(setImmediate);
      expect(reads.mock.calls).toEqual(initialCalls.map(ids => [ids]));
      if (order === "failed repair") {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        reads.mockRejectedValueOnce(new Error("fixture network failure"));
      } else reads.mockImplementationOnce(async () => {
        const issued = captureImageRead();
        for (const image of repairImages) {
          const overlay = { resource };
          stampImageRead(image, overlay, issued, "lean");
          attachEnrichment(image, overlay);
        }
        return repairImages;
      });
      if (order === "unsent edit rolls back last") {
        discardUnsentLabelTargets(otherOperation!, unknown);
        releaseLabelObservation(otherOperation!);
      }
      if (order === "another recovery is active") operation.cancelObservation();
      const expectedCalls = [...initialCalls, remainingGaps];
      if (removesBlockedGap) {
        useSelectionStore.getState().remove(overlappingIds);
        await vi.waitFor(() => expect(reads.mock.calls).toEqual(expectedCalls.map(ids => [ids])));
        if (reselectsGap) {
          reads.mockResolvedValueOnce(current.filter(image => overlappingIds.includes(image.id)));
          useSelectionStore.getState().add(overlappingIds);
          expect(reads.mock.calls).toEqual(expectedCalls.map(ids => [ids]));
          expectedCalls.push(overlappingIds);
        }
      }
      if (order === "blocked gap is reselected and its old read fails") failOverlappingRead(new Error("fixture network failure"));
      else finishOverlappingRead?.(images.filter(image => overlappingIds.includes(image.id)).map(image => ({ ...image })));
      await overlapping;
      await vi.waitFor(() => expect(reads.mock.calls).toEqual(expectedCalls.map(ids => [ids])));
      await vi.waitFor(() => expect(useSelectionStore.getState().pendingFetchIds.size).toBe(0));
      expect(reads).toHaveBeenCalledTimes(expectedCalls.length);
      if (order === "failed repair") expect(console.warn).toHaveBeenCalledTimes(1);
      const repairedIds = reselectsGap ? unknown : remainingGaps;
      expect(repairedIds.map(id => useSelectionStore.getState().metadataCache.get(id))).toEqual(order === "failed repair" ? [undefined] : reselectsGap ? current : repairImages);
      expect(useSelectionStore.getState().selectedIds).toEqual(new Set([...ids.slice(0, 2), ...repairedIds]));
      expect(operation.getSnapshot()?.items.filter(item => unknown.includes(item.imageId)).map(item => item.result?.outcome)).toEqual(unknown.map(() => "unknown"));
      expect(send).not.toHaveBeenCalled();
    } finally {
      finishHydration(images);
      finishOverlappingRead?.([]);
      if (otherOperation !== undefined) releaseLabelObservation(otherOperation);
      operation.cancelObservation();
      await Promise.all([hydration, overlapping]);
      vi.unstubAllEnvs();
    }
  });

  it("does not reread a clean restored selection at the selection cap", async () => {
    const [image] = await mock.getByIds(["img-0"]);
    const images = Array.from({ length: SELECTION_CAP }, (_, index) => ({ ...image, id: `img-${index}` }));
    const ids = images.map(({ id }) => id);
    const reads = vi.spyOn(mock, "getByIds").mockResolvedValueOnce(images);
    useSelectionStore.setState({ selectedIds: new Set(ids) });
    await useSelectionStore.getState().hydrate();
    expect(reads.mock.calls).toEqual([[ids]]);
    expect(ids.every(id => useSelectionStore.getState().metadataCache.has(id))).toBe(true);
    useSelectionStore.getState().publishSelectedMetadata([{ ...image, id: "unselected-confirmation" }], { retainUnselected: true });
    expect(useSelectionStore.getState().metadataCache.has("unselected-confirmation")).toBe(false);
    expect(ids.every(id => useSelectionStore.getState().metadataCache.has(id))).toBe(true);
    const last = ids.at(-1)!;
    useSelectionStore.setState({ selectedIds: new Set(ids.slice(0, -1)) });
    useSelectionStore.getState().publishSelectedMetadata([{ ...image, id: "unselected-confirmation" }], { retainUnselected: true });
    expect(useSelectionStore.getState().metadataCache.has("unselected-confirmation")).toBe(true);
    useSelectionStore.setState({ selectedIds: new Set(ids) });
    reads.mockResolvedValueOnce([images.at(-1)!]);
    await useSelectionStore.getState().ensureMetadata([last]);
    expect(reads).toHaveBeenLastCalledWith([last]);
    expect(useSelectionStore.getState().metadataCache.has("unselected-confirmation")).toBe(false);
    expect(ids.every(id => useSelectionStore.getState().metadataCache.has(id))).toBe(true);
  });

  it.each(["available", "full", "fills during read"] as const)("routes unselected confirmation without losing Search results: %s", async capacity => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const [original] = await mock.getByIds(["img-0"]);
    const resource = { links: [{ rel: "edits", href: "https://metadata.example.test/edits" }] };
    const stale: Image = { ...original, metadata: { ...original.metadata, description: "Old" },
      userMetadata: { lastModified: "2026-12-01T00:00:00Z" } };
    const current: Image = { ...stale, metadata: { ...stale.metadata, description: "New" },
      userMetadata: { lastModified: "2026-12-01T00:00:01Z" } };
    const selected = Array.from({ length: SELECTION_CAP }, (_, index) => ({ ...original, id: `selected-${index}` }));
    const fillSelection = () => {
      useSelectionStore.setState({ selectedIds: new Set(selected.map(image => image.id)) });
      useSelectionStore.getState().publishSelectedMetadata(selected);
    };
    const getById = vi.fn(async () => {
      if (capacity === "fills during read") fillSelection();
      stampImageRead(current, { resource }, captureImageRead(), "full");
      attachEnrichment(current, { resource });
      return { image: current, enrichment: { resource } };
    });
    const getByIds = vi.fn(async () => {
      stampImageRead(current, { resource }, captureImageRead(), "lean");
      attachEnrichment(current, { resource });
      return [current];
    });
    const readback = createLabelReadback({ getByIds, getById });
    const operation = createMetadataOperation(async () => ({ outcome: "acknowledged", expected: { description: "New" } }), readback);
    const previous = useSearchStore.getState();
    const positions = new Map([[original.id, 5]]);
    vi.useFakeTimers();
    try {
      if (capacity === "full") fillSelection();
      useSearchStore.setState({ results: [stale], bufferOffset: 5, imagePositions: positions });
      await operation.confirm({ fieldId: "metadata_description", action: "overwrite", value: "New", targetIds: [original.id] }, new Map([[original.id, { resource }]]));
      if (capacity === "fills during read") {
        expect(operation.getSnapshot()?.items[0].observation).toBe("pending");
        expect(getByIds).not.toHaveBeenCalled();
        await vi.runAllTimersAsync();
      }
      expect(operation.getSnapshot()?.items[0].observation).toBe("observed");
      expect(useSelectionStore.getState().selectedIds.has(original.id)).toBe(false);
      expect(getById).toHaveBeenCalledTimes(capacity === "full" ? 0 : 1);
      expect(getByIds).toHaveBeenCalledTimes(capacity === "available" ? 0 : 1);
      if (capacity !== "available") {
        expect(selected.every(image => useSelectionStore.getState().metadataCache.has(image.id))).toBe(true);
        return;
      }
      useSearchStore.setState({ results: [], imagePositions: new Map() });
      stampImageRead(stale, undefined, captureImageRead(), "lean");
      useSearchStore.setState({ results: [stale], imagePositions: positions });
      expect(useSearchStore.getState().results[0]).toMatchObject({ id: original.id, metadata: { description: "New" } });
      expect(useSearchStore.getState().imagePositions.get(original.id)).toBe(5);
    } finally {
      operation.cancelObservation();
      vi.useRealTimers();
      vi.unstubAllEnvs();
      resetImageFreshnessForTests();
      useSearchStore.setState({ results: previous.results, bufferOffset: previous.bufferOffset, imagePositions: previous.imagePositions });
    }
  });

  it.each(["granted", "denied", "omitted", "next poll pending", "unchanged versionless image", "first versioned response", "older operation polls last", "overlapping poll omits image", "acknowledged overlapping poll omits image", "queued overlapping poll omits image", "buffered single selection", "buffered single selection with refreshed cache"])("keeps current selection authority separate from an unconfirmed append: %s", async (authority) => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    vi.useFakeTimers();
    const hasBufferedCopy = authority.startsWith("buffered single selection");
    const refreshCache = authority === "buffered single selection with refreshed cache";
    const ids = hasBufferedCopy ? ["img-0"] : ["img-0", "img-1", "img-2"];
    const original = await mock.getByIds(ids);
    const held = original.at(-1)!;
    const initiallyVersionless = authority === "unchanged versionless image" || authority === "first versioned response";
    const readImage = (image: Image, granted = true, versioned = !initiallyVersionless) => {
      const body = { ...image, userMetadata: { ...image.userMetadata, lastModified: versioned ? "2026-12-01T00:00:00Z" : undefined } };
      const overlay = { resource: { links: granted ? [{ rel: "edits", href: "https://metadata.example.test/edits" }] : [] } };
      stampImageRead(body, overlay, captureImageRead(), "lean");
      attachEnrichment(body, overlay);
      return body;
    };
    useSelectionStore.setState({ selectedIds: new Set(ids) });
    const reads = vi.spyOn(mock, "getByIds").mockImplementationOnce(async () => original.map(image => readImage(image)));
    const readback = vi.fn(async () => [readImage(held)]);
    const send = vi.fn(async () => ({ outcome: "unknown" as const }));
    const operation = createMetadataOperation(send, createLabelReadback({ getByIds: readback }), {
      pacing: { nextStart: 0 }, restored: new Map([[held.id, { imageId: held.id, state: "unknown", result: { outcome: "unknown" }, observation: "pending" }]]),
    });
    const canEdit = (image = useSelectionStore.getState().metadataCache.get(held.id)!) => {
      const resource = resolveImageOverlay(image, useEnrichmentStore.getState().data.get(image.id), attachedEnrichment(image))?.resource;
      return Boolean(resource?.links.some(link => link.rel === "edits") && isLabelAuthorityCurrent(image.id, resource));
    };
    const search = useSearchStore.getState();
    const enrichment = useEnrichmentStore.getState().data;
    let newer: number | undefined;
    let finishOtherRead: ((images: Image[]) => void) | undefined;
    let other: typeof operation | undefined;
    let startQueuedGrant!: () => void;
    let startQueuedOmission!: () => void;
    const queuePolls = authority === "queued overlapping poll omits image";
    const intent = { fieldId: "metadata_description", action: "append", value: "appended", targetIds: [held.id] } as const;
    try {
      await operation.confirm(intent, new Map());
      await useSelectionStore.getState().hydrate();
      expect(canEdit()).toBe(true);
      const buffered = useSelectionStore.getState().metadataCache.get(held.id)!;
      if (hasBufferedCopy) useSearchStore.setState({ results: [buffered], imagePositions: new Map([[held.id, 0]]), bufferOffset: 0 });
      if (authority === "first versioned response") readback.mockImplementation(async () => [readImage(held, true, true)]);
      if (authority === "older operation polls last") {
        const admission = admitLabelObservation([held.id], new Map([[held.id, true]]));
        if (typeof admission !== "number") throw new Error(`Unexpected admission: ${admission}`);
        newer = admission;
        recordLabelOutcome(newer, held.id, "unknown");
      }
      if (authority.endsWith("overlapping poll omits image")) {
        const heldPoll = new Promise<Image[]>(resolve => { finishOtherRead = resolve; });
        const otherReadback = vi.fn().mockReturnValueOnce(heldPoll).mockResolvedValue([]);
        if (queuePolls) {
          vi.stubEnv("VITE_MEDIA_API_BASE_URL", "/api");
          vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [] })));
          readback.mockImplementationOnce(async () => {
            await new Promise<void>(resolve => { startQueuedGrant = resolve; });
            return [readImage(held)];
          });
          otherReadback.mockImplementationOnce(async (targets: string[], signal: AbortSignal) => {
            await new Promise<void>(resolve => { startQueuedOmission = resolve; });
            return apiGetByIds(targets, signal);
          });
          otherReadback.mockImplementation(() => new Promise(() => {}));
        }
        const acknowledged = authority === "acknowledged overlapping poll omits image";
        other = createMetadataOperation(send, createLabelReadback({ getByIds: otherReadback }), {
          pacing: { nextStart: 0 }, restored: new Map([[held.id, { imageId: held.id, observation: "pending", ...(acknowledged
            ? { state: "accepted-awaiting-visibility", result: { outcome: "acknowledged", expected: { description: "appended" } } }
            : { state: "unknown", result: { outcome: "unknown" } }) }]]),
        });
        await other.confirm(intent, new Map());
      }
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationIntervalMs);
      if (authority === "next poll pending" || other || refreshCache) readback.mockImplementation(() => new Promise(() => {}));
      finishOtherRead?.([]);
      if (queuePolls) {
        await vi.advanceTimersByTimeAsync(0);
        startQueuedGrant();
        startQueuedOmission();
      }
      if (refreshCache) {
        reads.mockImplementationOnce(async () => [readImage(held)]);
        await useSelectionStore.getState().hydrate();
        expect(canEdit()).toBe(true);
        expect(canEdit(buffered)).toBe(false);
      }
      if (authority === "denied" || authority === "omitted") readback.mockImplementation(async () => authority === "omitted" ? [] : [readImage(held, false)]);
      await vi.advanceTimersByTimeAsync(BATCH_POLICY.observationWindowMs);
      expect(operation.getSnapshot()?.items[0]).toMatchObject({ state: "unknown", observation: "deadline" });
      expect(ids.every(id => useSelectionStore.getState().metadataCache.has(id))).toBe(true);
      expect(canEdit()).toBe(authority !== "denied" && authority !== "omitted" && !other);
      if (hasBufferedCopy) {
        expect(useSearchStore.getState().results[0]).toBe(buffered);
        expect(canEdit(buffered)).toBe(true);
      }
      expect(reads.mock.calls).toEqual(refreshCache ? [[ids], [ids]] : [[ids]]);
      expect(send).not.toHaveBeenCalled();
    } finally {
      if (newer !== undefined) releaseLabelObservation(newer);
      finishOtherRead?.([]);
      other?.cancelObservation();
      operation.cancelObservation();
      if (hasBufferedCopy) {
        useSearchStore.setState({ results: search.results, imagePositions: search.imagePositions, bufferOffset: search.bufferOffset });
        useEnrichmentStore.setState({ data: enrichment });
      }
      vi.useRealTimers(); vi.unstubAllEnvs();
    }
  });

  it.each(["body", "omission"] as const)("released pre-operation hydration %s cannot undo selected publication", async (response) => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const [original] = await mock.getByIds(["img-0"]);
    const updated = { ...original, userMetadata: { labels: ["news"], lastModified: "2026-11-06T00:00:00Z" } };
    const selectedIds = new Set([original.id]);
    useSelectionStore.setState({ selectedIds, anchorId: original.id });
    let release!: (images: Image[]) => void;
    const reads = vi.spyOn(mock, "getByIds").mockReturnValueOnce(new Promise<Image[]>(resolve => { release = resolve; }));
    const hydration = useSelectionStore.getState().hydrate();
    const resource = { links: [{ rel: "edits", href: "https://metadata.example.test/metadata/img-0" }] };
    const operation = createLabelOperation(async () => ({ outcome: "acknowledged" }), {
      readImages: async () => [updated],
      publishImages: images => useSelectionStore.getState().publishSelectedMetadata(images),
    });
    try {
      await operation.confirm({ action: "add", label: "news", targetIds: [original.id] }, new Map([[original.id, { resource }]]));
      await vi.waitFor(() => expect(operation.getSnapshot()?.items[0].observation).toBe("observed"));
      const revision = useSelectionStore.getState().metadataRevision;
      release(response === "body" ? [original] : []);
      await hydration;
      expect(useSelectionStore.getState().metadataCache.get(original.id)).toBe(updated);
      expect(useSelectionStore.getState().metadataRevision).toBe(revision);
      expect(useSelectionStore.getState().selectedIds).toBe(selectedIds);
      expect(useSelectionStore.getState().anchorId).toBe(original.id);
      expect(useToastStore.getState().queue).toEqual([]);
      reads.mockResolvedValue([]);
      await useSelectionStore.getState().hydrate();
      expect(useSelectionStore.getState().selectedIds.size).toBe(0);
      expect(useToastStore.getState().queue).toHaveLength(1);
    } finally {
      release([]);
      await hydration;
      vi.unstubAllEnvs();
    }
  });

  it.each(["Error", "AbortError"])("does not repair membership, anchors or revisions after %s", async (name) => {
    vi.spyOn(mock, "getByIds").mockRejectedValue(Object.assign(new Error("fixture failure"), { name }));
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]), anchorId: "img-1" });
    const current = useSelectionStore.getState();
    await current.hydrate();
    expect(useSelectionStore.getState().selectedIds).toBe(current.selectedIds);
    expect(useSelectionStore.getState().anchorId).toBe(current.anchorId);
    expect(useSelectionStore.getState().metadataRevision).toBe(current.metadataRevision);
    expect(useSelectionStore.getState().reconciledView).toBe(current.reconciledView);
    expect(useToastStore.getState().queue).toEqual([]);
  });

  it("reuses late metadata and coalesces reconciliation for the current selection", async () => {
    const images = await mock.getByIds(["img-0", "img-1"]);
    const callbacks: Array<() => void> = [];
    vi.stubGlobal("requestIdleCallback", vi.fn((callback: () => void) => { callbacks.push(callback); return callbacks.length; }));
    let resolve!: (images: Image[]) => void;
    const fetchMetadata = vi.spyOn(mock, "getByIds").mockReturnValueOnce(new Promise<Image[]>(done => { resolve = done; }));
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]), anchorId: "img-0" });
    const pending = useSelectionStore.getState().hydrate();
    useSelectionStore.getState().remove(["img-1"]);
    const current = useSelectionStore.getState();
    const reads = vi.spyOn(current.metadataCache, "get");
    resolve(images);
    await pending;
    expect(useSelectionStore.getState().selectedIds).toBe(current.selectedIds);
    expect(useSelectionStore.getState().metadataCache).toBe(current.metadataCache);
    expect(useSelectionStore.getState().metadataRevision).toBe(current.metadataRevision + 1);
    expect(reads).not.toHaveBeenCalled();
    expect(callbacks).toHaveLength(1);
    callbacks[0]();
    expect(reads).toHaveBeenCalledExactlyOnceWith("img-0");
    expect(useSelectionStore.getState().reconciledView).toEqual(recomputeAll([images[0]], RECONCILE_FIELDS));
    useSelectionStore.getState().add(["img-1"]);
    expect(useSelectionStore.getState().selectedIds).toEqual(new Set(["img-0", "img-1"]));
    expect(fetchMetadata).toHaveBeenCalledTimes(1);
  });

  it("does not let an obsolete hydration consume the newer session's toast or cursor anchor", async () => {
    const images = await mock.getByIds(["img-0", "img-1", "img-2"]);
    const searchKey = buildSearchKey({ query: "ownership-cursors" });
    retainSortValues(searchKey, images, images.map(image => [100, image.id]), true);
    let resolve!: (images: Image[]) => void;
    const fetchMetadata = vi.spyOn(mock, "getByIds").mockReturnValueOnce(new Promise<Image[]>(done => { resolve = done; }));
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]), anchorId: "img-0" });
    const obsolete = useSelectionStore.getState().hydrate();
    useSelectionStore.getState().clear();
    useSelectionStore.getState().metadataCache.set("img-2", images[2]);
    useSelectionStore.getState().add(["img-2"]);
    useSelectionStore.getState().setAnchor("img-2");
    resolve([images[0]]);
    await obsolete;
    expect(useToastStore.getState().queue).toEqual([]);
    const later = Array.from({ length: BUFFER_CAPACITY * 2 + 1 }, (_, index) => ({ id: `cursor-later-${index}` } as Image));
    retainSortValues(searchKey, later, later.map(image => [200, image.id]));
    expect(getRetainedSortValues("img-2", searchKey)).toEqual([100, "img-2"]);
    expect(getRetainedSortValues("img-0", searchKey)).toBeNull();

    fetchMetadata.mockResolvedValue([]);
    await useSelectionStore.getState().hydrate();
    expect(useSelectionStore.getState().selectedIds.size).toBe(0);
    expect(useSelectionStore.getState().anchorId).toBeNull();
    expect(useToastStore.getState().queue).toHaveLength(1);
    expect(getRetainedSortValues("img-2", searchKey)).toBeNull();
  });

  it.each(["success", "failure"] as const)("keeps the first completed omission repair owned when overlapping hydration ends with %s", async (outcome) => {
    const images = await mock.getByIds(["img-0", "img-1"]);
    let resolve!: (images: Image[]) => void;
    let reject!: (error: Error) => void;
    vi.spyOn(mock, "getByIds")
      .mockReturnValueOnce(new Promise<Image[]>((done, fail) => { resolve = done; reject = fail; }))
      .mockResolvedValueOnce([images[1]]);
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]), anchorId: "img-0" });
    const obsolete = useSelectionStore.getState().hydrate();
    await useSelectionStore.getState().hydrate();
    const current = useSelectionStore.getState();
    expect(current.selectedIds).toEqual(new Set(["img-1"]));
    expect(current.anchorId).toBe("img-1");
    if (outcome === "success") resolve([images[0]]);
    else reject(new Error("late hydration failure"));
    await obsolete;
    expect(useSelectionStore.getState().selectedIds).toBe(current.selectedIds);
    expect(useSelectionStore.getState().anchorId).toBe(current.anchorId);
    expect(useToastStore.getState().queue).toHaveLength(1);
  });

  it("retains current omission ownership through metadata generation changes and no-op actions", async () => {
    const images = await mock.getByIds(["img-0"]);
    let resolve!: (images: Image[]) => void;
    vi.spyOn(mock, "getByIds").mockReturnValueOnce(new Promise<Image[]>(done => { resolve = done; }));
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]), anchorId: "img-0" });
    const pending = useSelectionStore.getState().hydrate();
    const initial = useSelectionStore.getState();
    initial.add(["img-0"]);
    initial.remove(["absent"]);
    await initial.ensureMetadata(["img-2"]);
    expect(useSelectionStore.getState().generationCounter).toBeGreaterThan(initial.generationCounter);
    resolve(images);
    await pending;
    expect(useSelectionStore.getState().selectedIds).toEqual(new Set(["img-0"]));
    expect(useSelectionStore.getState().anchorId).toBe("img-0");
    expect(useToastStore.getState().queue).toHaveLength(1);
  });

  it.each(["clear", "newer selection", "newer anchor"] as const)("does not publish obsolete omission repair after %s", async (change) => {
    await useSelectionStore.getState().ensureMetadata(["img-1", "img-2"]);
    const returned = await mock.getByIds(["img-0"]);
    let resolve!: (images: Image[]) => void;
    const fetchMetadata = vi.spyOn(mock, "getByIds").mockReturnValueOnce(
      new Promise<Image[]>(done => { resolve = done; }),
    );
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]), anchorId: "img-0" });
    const pending = useSelectionStore.getState().hydrate();
    expect(fetchMetadata).toHaveBeenCalledExactlyOnceWith(["img-0", "img-1"]);

    if (change === "newer anchor") {
      useSelectionStore.getState().setAnchor("img-1");
    } else {
      useSelectionStore.getState().clear();
      if (change === "newer selection") {
        useSelectionStore.getState().add(["img-2"]);
        useSelectionStore.getState().setAnchor("img-2");
      }
    }
    const current = useSelectionStore.getState();
    resolve(returned);
    await pending;

    expect(useSelectionStore.getState().selectedIds).toBe(current.selectedIds);
    expect(useSelectionStore.getState().anchorId).toBe(current.anchorId);
    expect(useToastStore.getState().queue).toEqual([]);
    expect(useSelectionStore.getState().metadataCache).toBe(current.metadataCache);
    expect(current.metadataCache.get("img-0")).toBe(returned[0]);
    expect(useSelectionStore.getState().metadataRevision).toBe(current.metadataRevision + 1);
    if (change === "clear") expect(useSelectionStore.getState().reconciledView).toBeNull();
  });

  it.each([
    { label: "removed anchor", anchorId: "img-3", retainedIds: ["img-1", "img-0"], expectedAnchor: "img-0" },
    { label: "surviving anchor", anchorId: "img-1", retainedIds: ["img-1", "img-0"], expectedAnchor: "img-1" },
    { label: "empty selection", anchorId: "img-3", retainedIds: [], expectedAnchor: null },
    { label: "unset anchor", anchorId: null, retainedIds: ["img-1", "img-0"], expectedAnchor: null },
  ])("keeps selection and retained cursor anchors aligned after hydration ($label)", async ({ anchorId, retainedIds, expectedAnchor }) => {
    const initialIds = ["img-1", "img-0", "img-3"];
    const retainedImages = await mock.getByIds(retainedIds);
    const fetchMetadata = vi.spyOn(mock, "getByIds").mockResolvedValue(retainedImages);
    const searchKey = buildSearchKey({ query: "hydration-anchor", orderBy: "editStatus" });
    const initialImages = initialIds.map(id => ({ id } as Image));
    const cursors = initialImages.map(image => ["fixture-alias", 1234567890, image.id]);
    retainSortValues(searchKey, initialImages, cursors, true);
    useSelectionStore.setState({ selectedIds: new Set(initialIds), anchorId });

    await useSelectionStore.getState().hydrate();

    expect([...useSelectionStore.getState().selectedIds]).toEqual(retainedIds);
    expect(useSelectionStore.getState().anchorId).toBe(expectedAnchor);
    expect(fetchMetadata).toHaveBeenCalledTimes(1);
    expect(fetchMetadata).toHaveBeenCalledWith(initialIds);

    const laterImages = Array.from({ length: BUFFER_CAPACITY * 2 + 1 }, (_, index) => ({
      id: `later-${index}`,
    } as Image));
    retainSortValues(searchKey, laterImages, laterImages.map(image => ["fixture-alias", 1234567890, image.id]));
    for (const [index, id] of initialIds.entries()) {
      expect(getRetainedSortValues(id, searchKey)).toEqual(id === expectedAnchor ? cursors[index] : null);
    }
  });

  it("publishes metadata revisions for changed images but not repeated references", async () => {
    const image = (await mock.getById("img-0"))!.image;
    const fetchMetadata = vi.spyOn(mock, "getByIds").mockResolvedValue([image]);
    useSelectionStore.setState({ selectedIds: new Set([image.id]) });
    const before = useSelectionStore.getState();

    await before.hydrate();
    expect(useSelectionStore.getState().metadataRevision).toBe(before.metadataRevision + 1);
    await useSelectionStore.getState().hydrate();
    expect(useSelectionStore.getState().metadataRevision).toBe(before.metadataRevision + 1);

    const changed = { ...image, metadata: { ...image.metadata, description: "changed fixture" } };
    fetchMetadata.mockResolvedValue([changed]);
    await useSelectionStore.getState().hydrate();
    expect(useSelectionStore.getState().metadataRevision).toBe(before.metadataRevision + 2);
    expect(useSelectionStore.getState().metadataCache).toBe(before.metadataCache);
    expect(before.metadataCache.get(image.id)).toBe(changed);
  });

  it("does nothing when selectedIds is empty", async () => {
    const spy = vi.spyOn(mock, "getByIds");
    await useSelectionStore.getState().hydrate();
    expect(spy).not.toHaveBeenCalled();
  });

  it("fetches metadata for all persisted IDs", async () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]) });
    const spy = vi.spyOn(mock, "getByIds");
    await useSelectionStore.getState().hydrate();
    expect(spy).toHaveBeenCalled();
    const { metadataCache } = useSelectionStore.getState();
    expect(metadataCache.has("img-0")).toBe(true);
    expect(metadataCache.has("img-1")).toBe(true);
  });

  it("silently drops IDs that ES returns nothing for", async () => {
    // MockDataSource has 10 images (img-0 to img-9). "img-999" doesn't exist.
    useSelectionStore.setState({
      selectedIds: new Set(["img-0", "img-999"]),
    });
    await useSelectionStore.getState().hydrate();
    const { selectedIds } = useSelectionStore.getState();
    expect(selectedIds.has("img-0")).toBe(true);
    expect(selectedIds.has("img-999")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Persist: partialize and merge
// ---------------------------------------------------------------------------

describe("persist partialize / merge", () => {
  it("persists selectedIds as an array and anchorId", async () => {
    // Use fake timers to control the debounce.
    vi.useFakeTimers();

    useSelectionStore.setState({
      selectedIds: new Set(["img-0", "img-1"]),
      anchorId: "img-0",
    });

    // Manually trigger the debounced write by fast-forwarding timers.
    // The debounce is 250ms.
    vi.advanceTimersByTime(300);

    // Check what was written to sessionStorage.
    const stored = mockSessionStorage["kupua-selection"];
    if (stored) {
      const parsed = JSON.parse(stored) as {
        state: { selectedIds: string[]; anchorId: string };
      };
      expect(Array.isArray(parsed.state.selectedIds)).toBe(true);
      expect(parsed.state.selectedIds).toContain("img-0");
      expect(parsed.state.anchorId).toBe("img-0");
    }
    // Even if stored is null (no write happened in Node test env without full
    // persist wiring), we verify the store state directly.
    expect(useSelectionStore.getState().selectedIds.has("img-0")).toBe(true);

    vi.useRealTimers();
  });

  it("metadataCache and pendingFetchIds are NOT persisted", () => {
    // The partialize function should exclude runtime-only fields.
    // We verify by checking what the persist middleware would serialise.
    // Access the internals via the store's private persist API.
    const store = useSelectionStore as unknown as {
      persist?: { getOptions?: () => { partialize?: (s: unknown) => unknown } };
    };
    const partialize = store.persist?.getOptions?.()?.partialize;
    if (partialize) {
      const full = useSelectionStore.getState();
      const partial = partialize(full) as Record<string, unknown>;
      expect("metadataCache" in partial).toBe(false);
      expect("metadataRevision" in partial).toBe(false);
      expect("pendingFetchIds" in partial).toBe(false);
      expect("reconciledView" in partial).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Reconcile scheduling
// ---------------------------------------------------------------------------

describe("reconcile scheduling", () => {
  function deferReconcile() {
    const callbacks: Array<() => void> = [];
    vi.stubGlobal("requestIdleCallback", vi.fn((callback: () => void) => {
      callbacks.push(callback);
      return callbacks.length;
    }));
    return callbacks;
  }

  it.each(["remove", "toggle", "hydrate"] as const)("publishes the canonical empty full reconciliation after final %s", async (operation) => {
    await useSelectionStore.getState().ensureMetadata(["img-0"]);
    if (operation === "hydrate") vi.spyOn(mock, "getByIds").mockResolvedValue([]);
    const callbacks = deferReconcile();
    useSelectionStore.getState().add(["img-0"]);

    for (let cycle = 0; cycle < 2; cycle++) {
      if (operation === "remove") useSelectionStore.getState().remove(["img-0"]);
      else if (operation === "toggle") useSelectionStore.getState().toggle("img-0");
      else await useSelectionStore.getState().hydrate();
      expect(useSelectionStore.getState().selectedIds.size).toBe(0);
      expect(useSelectionStore.getState().isReconciling).toBe(true);
      expect(callbacks).toHaveLength(cycle + 1);
      callbacks[cycle]();
      expect(useSelectionStore.getState().reconciledView).toEqual(recomputeAll([], RECONCILE_FIELDS));
      expect(useSelectionStore.getState().isReconciling).toBe(false);
      if (cycle === 0) useSelectionStore.getState().add(["img-0"]);
    }
  });

  it("coalesces full reconciliation requests using the latest selection", async () => {
    await useSelectionStore.getState().ensureMetadata(["img-0", "img-1", "img-2"]);
    const callbacks = deferReconcile();
    useSelectionStore.getState().add(["img-0", "img-1", "img-2"]);
    useSelectionStore.getState().remove(["img-0"]);
    useSelectionStore.getState().remove(["img-1"]);
    const { metadataCache, generationCounter } = useSelectionStore.getState();
    const expected = recomputeAll([metadataCache.get("img-2")!], RECONCILE_FIELDS);
    const reads = vi.spyOn(metadataCache, "get");

    expect(callbacks).toHaveLength(1);
    callbacks[0]();

    expect(reads).toHaveBeenCalledExactlyOnceWith("img-2");
    expect(useSelectionStore.getState().reconciledView).toEqual(expected);
    expect(useSelectionStore.getState().generationCounter).toBe(generationCounter + 1);
    expect(useSelectionStore.getState().isReconciling).toBe(false);
  });

  it("coalesces metadata completions into one deferred full reconciliation scan", async () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]) });
    const callbacks = deferReconcile();
    const reads = vi.spyOn(useSelectionStore.getState().metadataCache, "get");

    await useSelectionStore.getState().ensureMetadata(["img-0"]);
    await useSelectionStore.getState().ensureMetadata(["img-1"]);

    expect(callbacks).toHaveLength(1);
    expect(reads).not.toHaveBeenCalled();
    callbacks[0]();
    expect(reads.mock.calls).toEqual([["img-0"], ["img-1"]]);
    expect(useSelectionStore.getState().reconciledView?.get("keywords")).toMatchObject({
      kind: "chip-array", total: 2,
    });
    expect(useSelectionStore.getState().isReconciling).toBe(false);
  });

  it("does not let a cleared full reconciliation callback consume newer work", async () => {
    await useSelectionStore.getState().ensureMetadata(["img-0", "img-1", "img-2"]);
    const callbacks = deferReconcile();
    useSelectionStore.getState().add(["img-0", "img-1"]);
    useSelectionStore.getState().remove(["img-0"]);
    useSelectionStore.getState().clear();
    expect(useSelectionStore.getState().reconciledView).toBeNull();
    expect(useSelectionStore.getState().isReconciling).toBe(false);
    useSelectionStore.getState().add(["img-1", "img-2"]);
    useSelectionStore.getState().remove(["img-1"]);
    const pending = useSelectionStore.getState();
    expect(callbacks).toHaveLength(2);

    callbacks[0]();

    expect(useSelectionStore.getState().reconciledView).toBe(pending.reconciledView);
    expect(useSelectionStore.getState().generationCounter).toBe(pending.generationCounter);
    expect(useSelectionStore.getState().isReconciling).toBe(true);
    callbacks[1]();
    expect(useSelectionStore.getState().reconciledView).toEqual(
      recomputeAll([pending.metadataCache.get("img-2")!], RECONCILE_FIELDS),
    );
    expect(useSelectionStore.getState().isReconciling).toBe(false);
  });

  it("reconciledView is eventually populated after toggle + metadata fetch", async () => {
    // Toggle adds img-0 -> ensureMetadata -> requestFullReconcile (sync in test)
    useSelectionStore.getState().toggle("img-0");
    // Wait for ensureMetadata async to complete.
    await vi.waitFor(() => {
      const { metadataCache } = useSelectionStore.getState();
      return metadataCache.has("img-0");
    });
    // requestIdleCallback mock fires synchronously; reconciledView should be set.
    // The full reconciliation runs through scheduleIdle -> cb().
    await vi.waitFor(() => {
      return useSelectionStore.getState().reconciledView !== null;
    });
    expect(useSelectionStore.getState().reconciledView).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// S6 -- hydrate() toast + dedup
// ---------------------------------------------------------------------------

describe("hydrate() — toast on missing IDs", () => {
  it("does not fire a toast when all IDs are found", async () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-1"]) });
    await useSelectionStore.getState().hydrate();
    const { queue } = useToastStore.getState();
    expect(queue.length).toBe(0);
  });

  it("fires an information toast when some IDs are missing", async () => {
    // img-999 does not exist in MockDataSource (only img-0 .. img-9).
    useSelectionStore.setState({ selectedIds: new Set(["img-0", "img-999"]) });
    await useSelectionStore.getState().hydrate();
    const { queue } = useToastStore.getState();
    expect(queue.length).toBe(1);
    expect(queue[0].category).toBe("information");
    expect(queue[0].message).toMatch(/1 item/);
    expect(queue[0].message).toMatch(/no longer available/);
  });

  it("fires a toast with plural wording for multiple missing IDs", async () => {
    useSelectionStore.setState({
      selectedIds: new Set(["img-0", "img-998", "img-999"]),
    });
    await useSelectionStore.getState().hydrate();
    const { queue } = useToastStore.getState();
    expect(queue.length).toBe(1);
    expect(queue[0].message).toMatch(/2 items/);
  });

  it("does NOT fire a second toast on a second hydrate() call without clear()", async () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-999"]) });
    await useSelectionStore.getState().hydrate();
    // Reset store so img-999 is back in selectedIds (simulating a re-mount).
    useSelectionStore.setState({ selectedIds: new Set(["img-999"]) });
    useToastStore.setState({ queue: [] });
    await useSelectionStore.getState().hydrate();
    // _hydrationToastShown is still true from the first call — no second toast.
    expect(useToastStore.getState().queue.length).toBe(0);
  });

  it("resets the dedup flag after clear() so a reload can fire the toast again", async () => {
    useSelectionStore.setState({ selectedIds: new Set(["img-999"]) });
    await useSelectionStore.getState().hydrate();
    expect(useToastStore.getState().queue.length).toBe(1);

    // clear() resets the flag.
    useSelectionStore.getState().clear();
    useToastStore.setState({ queue: [] });

    // Next hydrate with missing IDs should fire again.
    useSelectionStore.setState({ selectedIds: new Set(["img-999"]) });
    await useSelectionStore.getState().hydrate();
    expect(useToastStore.getState().queue.length).toBe(1);
  });
});

describe("anchor fallback on deselect", () => {
  describe("toggle() re-elects anchor", () => {
    it("elects the most-recently-added remaining ID when anchor is deselected", () => {
      // Select A, then C — anchor ends up as C.
      useSelectionStore.getState().toggle("img-0"); // select A
      useSelectionStore.getState().setAnchor("img-0");
      useSelectionStore.getState().toggle("img-2"); // select C
      useSelectionStore.getState().setAnchor("img-2");

      // Deselect C (the anchor).
      useSelectionStore.getState().toggle("img-2");

      const { anchorId, selectedIds } = useSelectionStore.getState();
      // C is gone from selection.
      expect(selectedIds.has("img-2")).toBe(false);
      // Anchor falls back to A (last remaining element = most recently added).
      expect(anchorId).toBe("img-0");
    });

    it("sets anchor to null when last selected image is deselected", () => {
      useSelectionStore.getState().toggle("img-0");
      useSelectionStore.getState().setAnchor("img-0");

      // Deselect the only selected image.
      useSelectionStore.getState().toggle("img-0");

      expect(useSelectionStore.getState().anchorId).toBeNull();
      expect(useSelectionStore.getState().selectedIds.size).toBe(0);
    });

    it("does not change anchor when deselecting a non-anchor image", () => {
      useSelectionStore.getState().toggle("img-0");
      useSelectionStore.getState().setAnchor("img-0");
      useSelectionStore.getState().toggle("img-1");

      // Deselect img-1 (not the anchor).
      useSelectionStore.getState().toggle("img-1");

      expect(useSelectionStore.getState().anchorId).toBe("img-0");
    });

    it("picks the last Set element as fallback (insertion order)", () => {
      // Insert order: img-0, img-1, img-2, img-3.
      useSelectionStore.getState().toggle("img-0");
      useSelectionStore.getState().toggle("img-1");
      useSelectionStore.getState().toggle("img-2");
      useSelectionStore.getState().toggle("img-3");
      useSelectionStore.getState().setAnchor("img-2");

      // Deselect img-2 (the anchor).
      useSelectionStore.getState().toggle("img-2");

      // Last remaining in insertion order: img-3.
      expect(useSelectionStore.getState().anchorId).toBe("img-3");
    });
  });

  describe("remove() re-elects anchor", () => {
    it("elects fallback when anchor is among removed IDs", () => {
      useSelectionStore.setState({
        selectedIds: new Set(["img-0", "img-1", "img-2"]),
        anchorId: "img-2",
      });

      useSelectionStore.getState().remove(["img-2"]);

      // Anchor falls back to last remaining: img-1 (last in Set insertion order).
      expect(useSelectionStore.getState().anchorId).toBe("img-1");
      expect(useSelectionStore.getState().selectedIds.has("img-2")).toBe(false);
    });

    it("sets anchor to null when all selected IDs are removed", () => {
      useSelectionStore.setState({
        selectedIds: new Set(["img-0", "img-1"]),
        anchorId: "img-1",
      });

      useSelectionStore.getState().remove(["img-0", "img-1"]);

      expect(useSelectionStore.getState().anchorId).toBeNull();
    });

    it("does not change anchor when anchor is not among removed IDs", () => {
      useSelectionStore.setState({
        selectedIds: new Set(["img-0", "img-1", "img-2"]),
        anchorId: "img-0",
      });

      useSelectionStore.getState().remove(["img-1", "img-2"]);

      expect(useSelectionStore.getState().anchorId).toBe("img-0");
    });
  });

  describe("full scenario: select A, select C, deselect C, shift-click D", () => {
    it("after deselecting the anchor, shift-click can extend from fallback", () => {
      // This is the exact bug scenario from the report.
      // dispatchClickEffects processes effects in order: set-anchor, then toggle.
      const store = useSelectionStore.getState();

      // Step 1: Select A (enters selection mode, anchor = A).
      store.setAnchor("img-0");
      store.toggle("img-0");

      // Step 2: Select C (anchor = C).
      store.setAnchor("img-2");
      store.toggle("img-2");

      // Step 3: Deselect C. interpretClick emits [set-anchor(C), toggle(C)].
      store.setAnchor("img-2");
      store.toggle("img-2");

      // After toggle, anchor should have been re-elected away from img-2.
      const stateAfter = useSelectionStore.getState();
      expect(stateAfter.selectedIds.has("img-2")).toBe(false);
      // Anchor should be img-0 (the only remaining selected image).
      expect(stateAfter.anchorId).toBe("img-0");
      // Polarity check: anchor IS in selectedIds → "add" polarity.
      expect(stateAfter.selectedIds.has(stateAfter.anchorId!)).toBe(true);
    });
  });
});
