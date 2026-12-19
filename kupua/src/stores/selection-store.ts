/**
 * Selection store — multi-image selection state for Kupua.
 *
 * Separate from search-store because selection is a UI concern orthogonal
 * to the search lifecycle. A selected image stays selected through sort
 * changes and (optionally) search changes.
 *
 * Architecture: kupua/exploration/docs/00 Architecture and philosophy/05-selections.md
 *
 * Key invariants (enforced here, not expected from callers):
 * - `setAnchor(id)` MUST call `ensureMetadata([id])` — range-select's
 *   server-walk path needs the anchor's sort values in cache.
 * - `add(ids[])` MUST call `ensureMetadata(ids)` — reconciliation cannot
 *   run on uncached items.
 * - `add(ids[])` deduplicates against `selectedIds` BEFORE calling
 *   `ensureMetadata` — avoids refetching already-cached items.
 * - `add(ids[])` is ATOMIC — one sessionStorage write per call.
 * - Persist middleware writes are DEBOUNCED (~250ms trailing edge).
 * - `window.__kupua_selection_store__` exposed for Playwright perf tests.
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Image } from "@/types/image";
import type { ImageDataSource } from "@/dal/types";
import { appDataSource } from "@/dal";
import { ApiDataSource } from "@/dal/api-data-source";
import { activityIssues } from "@/lib/activity-issues";
import { RECONCILE_FIELDS } from "@/lib/field-registry";
import type { FieldDefinition } from "@/lib/field-registry";
import {
  recomputeAll,
  reconcileAdd,
  reconcileRemove,
  hasDirtyFields,
} from "@/lib/reconcile";
import type { ReconciledView, FieldReconciliation } from "@/lib/reconcile";
import {
  SELECTION_PERSIST_DEBOUNCE_MS,
  SELECTION_CAP,
  SELECTION_METADATA_LRU_CAP,
} from "@/constants/tuning";
import { addToast } from "@/stores/toast-store";
import { setRetainedCursorAnchor } from "@/lib/image-offset-cache";
import { canRepairSelectionRead, captureImageRead, hasImageFence, markSelectionReadRepairAttempted, needsImageRead, protectsImageOmission, selectionRepairBlockers } from "@/lib/image-read-freshness";
import { isGridSessionInvalidated } from "@/lib/grid-api-instance";
import { acceptEnrichedImage } from "@/stores/enrichment-store";
import { captureLifecycleIssueRead } from "@/stores/image-lifecycle-store";

// ---------------------------------------------------------------------------
// LRU cache — colocated because it's an implementation detail of this store
// ---------------------------------------------------------------------------

/**
 * Simple LRU Map with O(1) get, set, and eviction.
 * Uses Map's guaranteed insertion-order iteration: oldest = first key.
 */
class LruMap<K, V> {
  private readonly cap: number;
  private readonly map: Map<K, V>;

  constructor(cap: number) {
    this.cap = cap;
    this.map = new Map();
  }

  get(key: K): V | undefined {
    const value = this.map.get(key);
    if (value !== undefined) {
      // Re-insert to mark as most-recently-used.
      this.map.delete(key);
      this.map.set(key, value);
    }
    return value;
  }

  set(key: K, value: V, canEvict?: (key: K) => boolean): boolean {
    const hadKey = this.map.has(key);
    const changed = !hadKey || this.map.get(key) !== value;
    if (hadKey) {
      this.map.delete(key);
    } else if (this.map.size >= this.cap) {
      // Evict the oldest entry (first key in insertion order).
      const keys = this.map.keys();
      let oldest = keys.next();
      while (!oldest.done && canEvict && !canEvict(oldest.value)) oldest = keys.next();
      if (oldest.done) return false;
      this.map.delete(oldest.value);
    }
    this.map.set(key, value);
    return changed;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  canSet(key: K, canEvict: (key: K) => boolean): boolean {
    if (this.map.has(key) || this.map.size < this.cap) return true;
    for (const existing of this.map.keys()) if (canEvict(existing)) return true;
    return false;
  }

  peek(key: K): V | undefined {
    return this.map.get(key);
  }
}

// ---------------------------------------------------------------------------
// Debounced sessionStorage adapter
// ---------------------------------------------------------------------------

/**
 * Module-level state for the debounced writes.
 * Scoped to this module; reset between tests via `_resetDebounceState()`.
 */
const _debounceState = {
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
  pendingFn: undefined as (() => void) | undefined,
};

/**
 * Guards against double-firing the hydration drop toast in a single session.
 * Set true after the toast fires; reset on clear().
 * Exported for tests only.
 */
let _hydrationToastShown = false;

/** Exported for tests only — reset the hydration toast dedup flag. */
export function _resetHydrationToastShown(): void {
  _hydrationToastShown = false;
}

/** Exported for tests only — replace the metadataCache with a fresh LruMap. */
export function _resetMetadataCache(): void {
  useSelectionStore.setState((state) => ({
    metadataCache: new LruMap<string, Image>(SELECTION_METADATA_LRU_CAP),
    metadataRevision: state.metadataRevision + 1,
  }));
}

/** Exported for tests only — reset debounce timer between tests. */
export function _resetDebounceState(): void {
  if (_debounceState.timer !== undefined) {
    clearTimeout(_debounceState.timer);
    _debounceState.timer = undefined;
  }
  _debounceState.pendingFn = undefined;
}

/**
 * Zustand persist storage adapter backed by sessionStorage.
 *
 * Writes are debounced at ~250ms trailing edge to avoid thrashing
 * sessionStorage on rapid toggle/shift-click sequences.
 *
 * Falls back to a no-op store in non-browser environments (Vitest/Node)
 * — tests that need to verify persistence behaviour mock sessionStorage
 * with vi.stubGlobal before running store operations.
 */
const selectionStorage = createJSONStorage<PersistedSelectionState>(() => ({
  getItem: (name: string): string | null => {
    if (typeof sessionStorage === "undefined") return null;
    try {
      return sessionStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    _debounceState.pendingFn = () => {
      if (typeof sessionStorage === "undefined") return;
      try {
        sessionStorage.setItem(name, value);
      } catch {
        /* ignore quota errors */
      }
    };
    if (_debounceState.timer !== undefined) clearTimeout(_debounceState.timer);
    _debounceState.timer = setTimeout(() => {
      _debounceState.pendingFn?.();
      _debounceState.pendingFn = undefined;
      _debounceState.timer = undefined;
    }, SELECTION_PERSIST_DEBOUNCE_MS);
  },
  removeItem: (name: string): void => {
    // Removes are immediate — debounce only applies to writes.
    if (_debounceState.timer !== undefined) clearTimeout(_debounceState.timer);
    _debounceState.timer = undefined;
    _debounceState.pendingFn = undefined;
    if (typeof sessionStorage === "undefined") return;
    try {
      sessionStorage.removeItem(name);
    } catch {
      /* ignore */
    }
  },
}));

// ---------------------------------------------------------------------------
// Full reconciliation scheduler
// ---------------------------------------------------------------------------

let _pendingFullReconcile: object | null = null;

/** Exported for tests — invalidate pending reconciliation between tests. */
export function _resetReconcileQueue(): void {
  _pendingFullReconcile = null;
}

function scheduleIdle(fn: () => void): void {
  if (typeof requestIdleCallback !== "undefined") {
    requestIdleCallback(fn, { timeout: 2000 });
  } else {
    setTimeout(fn, 0);
  }
}

function requestFullReconcile(): void {
  if (_pendingFullReconcile) return;
  const request = {};
  _pendingFullReconcile = request;
  useSelectionStore.setState({ isReconciling: true });
  scheduleIdle(() => {
    if (_pendingFullReconcile !== request) return;
    const { metadataCache, selectedIds } = useSelectionStore.getState();
    const allCached: Image[] = [];
    for (const id of selectedIds) {
      const img = metadataCache.get(id);
      if (img !== undefined) allCached.push(img);
    }
    const nextView = recomputeAll(allCached, RECONCILE_FIELDS);
    _pendingFullReconcile = null;
    useSelectionStore.setState((state) => ({
      reconciledView: nextView,
      generationCounter: state.generationCounter + 1,
      isReconciling: false,
    }));
  });
}

// ---------------------------------------------------------------------------
// Field list for reconciliation
// ---------------------------------------------------------------------------

/**
 * Fields that participate in reconciliation.
 * In S4, this will be filtered to `multiSelectBehaviour === "reconcile"`.
 * In S1, we include all fields with accessors (= all fields in the registry).
 */
// RECONCILE_FIELDS is imported from field-registry.ts (exported from S4 onwards).
// It excludes always-suppress fields (IDs, filenames, dimensions, upload dates)
// so the reconciled view only contains fields meaningful across a selection.
//
// ---------------------------------------------------------------------------
// Anchor fallback helper
// ---------------------------------------------------------------------------

/**
 * Elect a fallback anchor from remaining selected IDs after the current anchor
 * has been deselected. Returns the last element of the Set (most-recently
 * individually selected) or null if empty.
 */
function electFallbackAnchor(remainingIds: Set<string>): string | null {
  if (remainingIds.size === 0) return null;
  // Set iterates in insertion order; last element = most recently added.
  let last: string | null = null;
  for (const id of remainingIds) last = id;
  return last;
}

// ---------------------------------------------------------------------------
// State types
// ---------------------------------------------------------------------------

/**
 * The subset of state persisted to sessionStorage.
 * `Set` serialised to `string[]` via partialize / merge.
 */
interface PersistedSelectionState {
  selectedIds: string[];
  anchorId: string | null;
}

export interface SelectionState {
  // --- Core (persisted) ---
  /** Set of selected image IDs. Sacred — never auto-pruned. */
  selectedIds: Set<string>;
  /** Sticky anchor for shift-click ranges. */
  anchorId: string | null;

  // --- Reconciliation (runtime only) ---
  /** Monotonic counter bumped on every selectedIds mutation and on each
    * full reconciliation completion. Use as memoisation key for selectors. */
  generationCounter: number;
  /** Null until first reconcile cycle completes. */
  reconciledView: ReconciledView | null;

  // --- Internal (runtime only) ---
  /** LRU cache of Image metadata, cap SELECTION_METADATA_LRU_CAP. */
  metadataCache: LruMap<string, Image>;
  metadataRevision: number;
  /** IDs for which a `getByIds` fetch is currently in flight. */
  pendingFetchIds: Set<string>;
  /** True while idle-frame reconciliation chunks are being processed. */
  isReconciling: boolean;
  /** True while a server-walk range selection is in flight. */
  isRangeWalking: boolean;
  /** Wall-clock time of the last completed range-walk (ms), or null. */
  rangeWalkTime: number | null;
  /** Data source — swappable in tests. */
  dataSource: ImageDataSource;

  // --- Actions ---
  /**
   * Toggle the selection state of a single image.
   * Also calls `ensureMetadata([id])` and `setAnchor(id)`.
   */
  toggle(id: string): false | void;
  /**
   * Add multiple IDs atomically (one sessionStorage write).
   * Deduplicates against existing `selectedIds`.
   * Calls `ensureMetadata(newIds)` asynchronously.
   */
  add(ids: string[]): false | void;
  /** Remove IDs from the selection (no-op for IDs not in `selectedIds`). */
  remove(ids: string[]): void;
  /** Clear the entire selection and reset reconciliation state. */
  clear(): void;
  /**
   * Set the anchor for shift-click range selection.
   * Also calls `ensureMetadata([id])` so range-select has sort values ready.
   */
  setAnchor(id: string | null): void;
  /**
   * Fetch metadata for the given IDs (deduped against cache and in-flight
   * requests), populate `metadataCache`, then enqueue reconciliation.
   */
  ensureMetadata(ids: string[], recoveryRepair?: boolean, refreshLifecycle?: boolean): Promise<void>;
  publishSelectedMetadata(images: readonly Image[], options?: { retainUnselected?: boolean }): void;
  canRetainConfirmedMetadata(imageId: string): boolean;
  /**
   * Run on mount: batch-fetch metadata for any IDs already in `selectedIds`
   * (restored from sessionStorage). Silently drops IDs that ES returns nothing
   * for. Drift toast is S3b -- not wired here yet.
   */
  hydrate(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

let hydrating = 0;
const queuedLifecycleRefresh = new Set<string>();

function drainLifecycleRefresh(): void {
  if (hydrating || !queuedLifecycleRefresh.size) return;
  const { ensureMetadata, pendingFetchIds, selectedIds } = useSelectionStore.getState();
  const ready: string[] = [];
  for (const id of queuedLifecycleRefresh) {
    if (pendingFetchIds.has(id)) continue;
    queuedLifecycleRefresh.delete(id);
    if (selectedIds.has(id)) ready.push(id);
  }
  if (ready.length) void ensureMetadata(ready, false, true);
}
let repairScheduled = false;
const recoveryGaps = new Set<string>();
const repairWaiters = new Set<Promise<void>>();
let stopWatchingRepairGaps: (() => void) | undefined;

function clearSelectionRepairGaps(): void {
  recoveryGaps.clear();
  stopWatchingRepairGaps?.();
  stopWatchingRepairGaps = undefined;
}

// Wait for startup hydration and any overlapping selection fetch before filling a gap.
function scheduleSelectionRepair(): void {
  if (!recoveryGaps.size || hydrating || repairScheduled) return;
  repairScheduled = true;
  queueMicrotask(() => {
    repairScheduled = false;
    if (hydrating) return;
    const { selectedIds, metadataCache, pendingFetchIds, ensureMetadata } = useSelectionStore.getState();
    if (selectedIds.size > SELECTION_CAP || isGridSessionInvalidated()) {
      clearSelectionRepairGaps();
      return;
    }
    const ids: string[] = [];
    let blocked = false;
    for (const id of recoveryGaps) {
      if (metadataCache.has(id)) {
        recoveryGaps.delete(id);
        continue;
      }
      if (!selectedIds.has(id)) {
        // Reselection can join this read, even if it fails without returning a body.
        if (!pendingFetchIds.has(id)) recoveryGaps.delete(id);
        continue;
      }
      if (pendingFetchIds.has(id)) blocked = true;
      for (const settled of selectionRepairBlockers(id)) {
        blocked = true;
        if (repairWaiters.has(settled)) continue;
        repairWaiters.add(settled);
        void settled.then(() => {
          repairWaiters.delete(settled);
          scheduleSelectionRepair();
        });
      }
      ids.push(id);
    }
    if (blocked) return;
    for (const id of ids) recoveryGaps.delete(id);
    if (!recoveryGaps.size) clearSelectionRepairGaps();
    if (ids.length) void ensureMetadata(ids, true);
  });
}

function repairRejectedSelectionImage(image: Image): void {
  const { selectedIds, metadataCache } = useSelectionStore.getState();
  if (recoveryGaps.has(image.id) || !selectedIds.has(image.id) || metadataCache.has(image.id) || !canRepairSelectionRead(image)) return;
  recoveryGaps.add(image.id);
  stopWatchingRepairGaps ??= useSelectionStore.subscribe((state, previous) => {
    if (state.selectedIds !== previous.selectedIds || state.metadataRevision !== previous.metadataRevision) scheduleSelectionRepair();
  });
  scheduleSelectionRepair();
}

export const useSelectionStore = create<SelectionState>()(
  persist(
    (set, get) => ({
      // --- Initial state ---
      selectedIds: new Set<string>(),
      anchorId: null,
      generationCounter: 0,
      reconciledView: null,
      metadataCache: new LruMap<string, Image>(SELECTION_METADATA_LRU_CAP),
      metadataRevision: 0,
      pendingFetchIds: new Set<string>(),
      isReconciling: false,
      isRangeWalking: false,
      rangeWalkTime: null,
      dataSource: appDataSource,

      // --- Actions ---

      toggle(id: string) {
        const { selectedIds, metadataCache, reconciledView } = get();
        const isSelected = selectedIds.has(id);
        if (!isSelected && selectedIds.size >= SELECTION_CAP) return refuseSelectionOverflow();

        if (isSelected) {
          // Remove
          const newIds = new Set(selectedIds);
          newIds.delete(id);

          let newView = reconciledView;
          const cachedImg = metadataCache.get(id);
          if (cachedImg !== undefined && reconciledView !== null) {
            newView = reconcileRemove(cachedImg, reconciledView, RECONCILE_FIELDS);
            if (hasDirtyFields(newView)) {
              // Schedule a full recompute on next idle frame.
              requestFullReconcile();
            }
          }

          // Re-elect anchor if we just deselected the current anchor.
          const newAnchor =
            get().anchorId === id
              ? electFallbackAnchor(newIds)
              : undefined; // undefined = no change

          if (newAnchor !== undefined) setRetainedCursorAnchor(newAnchor);
          set((s) => ({
            selectedIds: newIds,
            reconciledView: newView,
            generationCounter: s.generationCounter + 1,
            ...(newAnchor !== undefined ? { anchorId: newAnchor } : {}),
          }));
          if (selectedIds.size > SELECTION_CAP && newIds.size <= SELECTION_CAP) void get().hydrate();
        } else {
          // Add
          const newIds = new Set(selectedIds);
          newIds.add(id);

          let newView = reconciledView;
          const cachedImg = metadataCache.get(id);
          if (cachedImg !== undefined) {
            newView = reconcileAdd(cachedImg, reconciledView, RECONCILE_FIELDS);
          } else {
            // Mark all fields pending until metadata arrives.
            newView = markPending(reconciledView, RECONCILE_FIELDS);
          }

          set((s) => ({
            selectedIds: newIds,
            reconciledView: newView,
            generationCounter: s.generationCounter + 1,
          }));

          // Fetch metadata (cohesion rule: toggle MUST call ensureMetadata).
          // Reconciliation is triggered by ensureMetadata itself once the
          // fetch completes — do NOT chain .then(requestFullReconcile) here
          // because setAnchor's concurrent ensureMetadata call dedup-skips
          // toggle's call, causing .then() to fire before data arrives.
          void get().ensureMetadata([id]);
        }
      },

      add(ids: string[]) {
        const { selectedIds, metadataCache, reconciledView } = get();
        const nextIds = new Set(selectedIds);
        const newIds: string[] = [];
        for (const id of ids) {
          if (nextIds.has(id)) continue;
          if (nextIds.size >= SELECTION_CAP) return refuseSelectionOverflow();
          nextIds.add(id);
          newIds.push(id);
        }
        if (newIds.length === 0) return;

        // Split into cached vs uncached to avoid flicker for already-cached
        // items. All-cached: fold synchronously (view immediately correct).
        // Any-uncached: mark all pending, then full recompute after fetch.
        // Note: markPending sets every field to pending which makes the
        // incremental reconcileAdd path a no-op (pending is sticky), so we
        // must request a full recompute after all uncached
        // metadata arrives.
        const cachedIds: string[] = [];
        const uncachedIds: string[] = [];
        for (const id of newIds) {
          if (metadataCache.has(id) && (!hasImageFence(id) || !needsImageRead(metadataCache.get(id)!))) cachedIds.push(id);
          else uncachedIds.push(id);
        }

        let newView: ReconciledView | null = reconciledView;
        if (uncachedIds.length === 0) {
          // All cached: fold synchronously — no pending flicker.
          for (const id of cachedIds) {
            const img = metadataCache.get(id)!;
            newView = reconcileAdd(img, newView, RECONCILE_FIELDS);
          }
        } else {
          // Some uncached: whole view is uncertain until metadata arrives.
          newView = markPending(reconciledView, RECONCILE_FIELDS);
        }

        set((s) => ({
          selectedIds: nextIds,
          reconciledView: newView,
          generationCounter: s.generationCounter + 1,
        }));

        if (uncachedIds.length > 0) {
          // ensureMetadata auto-reconciles when fetched IDs are selected.
          void get().ensureMetadata(uncachedIds);
        }
        // All-cached path: no async work needed — view already correct.
      },

      remove(ids: string[]): void {
        const { selectedIds, metadataCache, reconciledView } = get();
        const nextIds = new Set(selectedIds);
        const toRemove: string[] = [];
        for (const id of ids) {
          if (nextIds.delete(id)) toRemove.push(id);
        }
        if (toRemove.length === 0) return;

        let newView = reconciledView;
        let needsFullRecompute = false;
        for (const id of toRemove) {
          const img = metadataCache.get(id);
          if (img !== undefined && newView !== null) {
            newView = reconcileRemove(img, newView, RECONCILE_FIELDS);
            if (hasDirtyFields(newView)) needsFullRecompute = true;
          }
        }

        if (needsFullRecompute) {
          requestFullReconcile();
        }

        // Re-elect anchor if the current anchor was among the removed IDs.
        const { anchorId } = get();
        const newAnchor =
          anchorId !== null && toRemove.includes(anchorId)
            ? electFallbackAnchor(nextIds)
            : undefined; // undefined = no change

        if (newAnchor !== undefined) setRetainedCursorAnchor(newAnchor);
        set((s) => ({
          selectedIds: nextIds,
          reconciledView: newView,
          generationCounter: s.generationCounter + 1,
          ...(newAnchor !== undefined ? { anchorId: newAnchor } : {}),
        }));
        if (selectedIds.size > SELECTION_CAP && nextIds.size <= SELECTION_CAP) void get().hydrate();
      },

      clear(): void {
        _resetReconcileQueue();
        // Reset hydration toast dedup so a future reload with missing IDs
        // can fire the toast again (user has cleared and restarted a session).
        _hydrationToastShown = false;
        setRetainedCursorAnchor(null);
        set((s) => ({
          selectedIds: new Set<string>(),
          anchorId: null,
          reconciledView: null,
          isReconciling: false,
          isRangeWalking: false,
          rangeWalkTime: null,
          generationCounter: s.generationCounter + 1,
        }));
      },

      setAnchor(id: string | null): void {
        setRetainedCursorAnchor(id);
        set({ anchorId: id });
        if (id !== null) {
          // Cohesion rule: range-select server-walk needs anchor metadata.
          void get().ensureMetadata([id]);
        }
      },

      async ensureMetadata(ids: string[], recoveryRepair = false, refreshLifecycle = false): Promise<void> {
        const { metadataCache, pendingFetchIds, dataSource } = get();
        if (refreshLifecycle && !(dataSource instanceof ApiDataSource)) return;
        if (refreshLifecycle) for (const id of ids) {
          if (hydrating || pendingFetchIds.has(id)) queuedLifecycleRefresh.add(id);
        }
        const needed = ids.filter(id => !pendingFetchIds.has(id)
          && !(hydrating && queuedLifecycleRefresh.has(id))
          && (refreshLifecycle || !metadataCache.has(id) || hasImageFence(id) && needsImageRead(metadataCache.get(id)!)));
        if (needed.length === 0) return;
        const reconcileLifecycle = dataSource instanceof ApiDataSource ? captureLifecycleIssueRead(needed) : undefined;
        if (refreshLifecycle && !reconcileLifecycle) return;
        if (recoveryRepair) needed.forEach(markSelectionReadRepairAttempted);

        // Mark as in-flight.
        set((s) => {
          const newPending = new Set(s.pendingFetchIds);
          for (const id of needed) newPending.add(id);
          return { pendingFetchIds: newPending };
        });

        let images: Image[] = [];
        const issued = captureImageRead();
        try {
          images = await dataSource.getByIds(needed);
        } catch {
          if (recoveryRepair) console.warn("Could not refresh selected metadata after edit recovery.");
          // Network / ES error — silently fail; metadata stays absent.
          // Reconcile will leave affected fields as pending.
        }

        // Populate cache and clear in-flight markers.
        const { metadataCache: cache } = get();
        let metadataChanged = false;
        const lifecycleImages = reconcileLifecycle ? [] as Image[] : undefined;
        for (const img of images) {
          const accepted = hasImageFence(img.id) ? acceptEnrichedImage(img, cache.get(img.id), issued) : img;
          if (accepted === img) lifecycleImages?.push(img);
          if (accepted && cache.set(img.id, accepted, id => !get().selectedIds.has(id))) metadataChanged = true;
          if (!accepted && !recoveryRepair) repairRejectedSelectionImage(img);
        }
        if (lifecycleImages && get().dataSource === dataSource) reconcileLifecycle?.(lifecycleImages);
        else reconcileLifecycle?.([]);

        set((s) => {
          const newPending = new Set(s.pendingFetchIds);
          for (const id of needed) newPending.delete(id);
          return {
            pendingFetchIds: newPending,
            generationCounter: s.generationCounter + 1,
            metadataRevision: s.metadataRevision + (metadataChanged ? 1 : 0),
          };
        });
        drainLifecycleRefresh();

        // Auto-reconcile: if any fetched ID is currently selected, trigger
        // a full recompute so chip counts reflect the newly-available metadata.
        // This is the authoritative reconcile trigger — callers should NOT
        // chain .then(requestFullReconcile) on ensureMetadata because the
        // dedup short-circuit (needed=[]) causes .then() to fire before the
        // actual fetch completes, producing stale counts.
        const { selectedIds: currentSelected } = get();
        if ((!recoveryRepair || metadataChanged) && needed.some((id) => currentSelected.has(id))) {
          requestFullReconcile();
        }
        scheduleSelectionRepair();
      },

      canRetainConfirmedMetadata(imageId): boolean {
        const { selectedIds, metadataCache } = get();
        return metadataCache.canSet(imageId, id => !selectedIds.has(id));
      },

      publishSelectedMetadata(images: readonly Image[], options?: { retainUnselected?: boolean }): void {
        const { selectedIds, metadataCache } = get();
        let changed = false;
        let selectedChanged = false;
        for (const image of images) {
          if ((options?.retainUnselected || selectedIds.has(image.id) || metadataCache.has(image.id)) && metadataCache.get(image.id) !== image) {
            if (metadataCache.set(image.id, image, id => !selectedIds.has(id))) {
              changed = true;
              selectedChanged ||= selectedIds.has(image.id);
            }
          }
        }
        if (!changed) return;
        set(state => ({ metadataRevision: state.metadataRevision + 1 }));
        if (selectedChanged) requestFullReconcile();
      },

      async hydrate(): Promise<void> {
        const { selectedIds, dataSource, anchorId } = get();
        setRetainedCursorAnchor(anchorId);
        if (selectedIds.size === 0) return;
        if (selectedIds.size > SELECTION_CAP) {
          addToast({ category: "warning", message: `Your previous selection is above the current limit. Reduce it to ${SELECTION_CAP.toLocaleString()} images or clear it before editing.` });
          return;
        }

        const ids = Array.from(selectedIds);
        let images: Image[] = [];
        const issued = captureImageRead();
        if (dataSource instanceof ApiDataSource) activityIssues.getState().restoreIfPending();
        const reconcileLifecycle = dataSource instanceof ApiDataSource ? captureLifecycleIssueRead(ids) : undefined;
        hydrating++;
        try {
          images = await dataSource.getByIds(ids);
        } catch {
          reconcileLifecycle?.([]);
          return; // Leave selection intact on network error.
        } finally {
          hydrating--;
          scheduleSelectionRepair();
          if (queuedLifecycleRefresh.size) queueMicrotask(drainLifecycleRefresh);
        }

        const fetchedIds = new Set(images.map((img) => img.id));
        const missingIds = ids.filter((id) => !fetchedIds.has(id) && !protectsImageOmission(id, issued));

        // Populate cache.
        const { metadataCache: cache } = get();
        let metadataChanged = false;
        const lifecycleImages = reconcileLifecycle ? [] as Image[] : undefined;
        for (const img of images) {
          const accepted = hasImageFence(img.id) ? acceptEnrichedImage(img, cache.get(img.id), issued) : img;
          if (accepted === img) lifecycleImages?.push(img);
          if (accepted && cache.set(img.id, accepted, id => !get().selectedIds.has(id))) metadataChanged = true;
          if (!accepted) repairRejectedSelectionImage(img);
        }
        if (lifecycleImages && get().dataSource === dataSource) reconcileLifecycle?.(lifecycleImages);
        else reconcileLifecycle?.([]);

        const ownsSelection = get().selectedIds === selectedIds && get().anchorId === anchorId;
        if (ownsSelection && missingIds.length > 0) {
          // Drop IDs that no longer exist in ES and notify the user once.
          const nextIds = new Set(selectedIds);
          for (const id of missingIds) nextIds.delete(id);
          const currentAnchor = get().anchorId;
          const nextAnchor = currentAnchor !== null && !nextIds.has(currentAnchor)
            ? electFallbackAnchor(nextIds)
            : currentAnchor;
          setRetainedCursorAnchor(nextAnchor);
          set((s) => ({
            selectedIds: nextIds,
            anchorId: nextAnchor,
            generationCounter: s.generationCounter + 1,
            metadataRevision: s.metadataRevision + (metadataChanged ? 1 : 0),
          }));

          // Fire hydration drop toast (deduped — at most once per session).
          if (!_hydrationToastShown) {
            _hydrationToastShown = true;
            addToast({
              category: "information",
              message: `${missingIds.length} item${missingIds.length === 1 ? "" : "s"} from your previous selection ${
                missingIds.length === 1 ? "is" : "are"
              } no longer available.`,
            });
          }
        } else {
          set((s) => ({
            generationCounter: s.generationCounter + 1,
            metadataRevision: s.metadataRevision + (metadataChanged ? 1 : 0),
          }));
        }

        if (ownsSelection || get().selectedIds.size > 0) requestFullReconcile();
      },
    }),
    {
      name: "kupua-selection",
      storage: selectionStorage,
      partialize: (state): PersistedSelectionState => ({
        selectedIds: Array.from(state.selectedIds),
        anchorId: state.anchorId,
      }),
      merge: (persisted, current) => {
        const p = persisted as PersistedSelectionState | undefined;
        return {
          ...current,
          selectedIds: p?.selectedIds ? new Set(p.selectedIds) : new Set<string>(),
          anchorId: p?.anchorId ?? null,
        };
      },
    },
  ),
);

export function useSelectionMetadataRevision(): number {
  return useSelectionStore((state) => state.metadataRevision);
}

export function refuseSelectionOverflow(): false {
  addToast({ category: "warning", message: `Select at most ${SELECTION_CAP.toLocaleString()} images. Selection unchanged.` });
  return false;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Return a new ReconciledView with all `reconcile` fields marked `pending`.
 * Used when adding items whose metadata hasn't been fetched yet.
 */
function markPending(
  prevView: ReconciledView | null,
  fields: readonly FieldDefinition[],
): ReconciledView {
  const next: ReconciledView = new Map(prevView ?? undefined);
  for (const field of fields) {
    const prev = next.get(field.id);
    // Only mark as pending if currently resolvable (don't overwrite dirty).
    if (!prev || prev.kind !== "dirty") {
      next.set(field.id, { kind: "pending" } as FieldReconciliation);
    }
  }
  return next;
}

// ---------------------------------------------------------------------------
// Playwright / perf test accessor
// ---------------------------------------------------------------------------

// Expose the store via window for Playwright perf tests (same pattern as
// window.__kupua_store__ for the search-store).
if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__kupua_selection_store__ =
    useSelectionStore;
}
