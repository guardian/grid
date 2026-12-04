import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { z } from "zod";

/**
 * Receipts for work that ended in a way the user may need to act on. Producers push at their terminal points;
 * nothing here subscribes to live progress. One tab-scoped key holds everything (never a key scan), written coalesced.
 * An entry is a record of what happened, never a request: no grants, URLs, cookies or request bodies.
 */
export const ACTIVITY_KEY = "kupua:activity:v1";
export const ACTIVITY_MAX_ENTRIES = 200;
export const ACTIVITY_MAX_BYTES = 256 * 1024;
export const ACTIVITY_MAX_IDS = 500;
export const ACTIVITY_MAX_PAYLOAD = 2 * 1024;
export const ACTIVITY_LIFETIME_MS = 24 * 60 * 60 * 1000;
const WRITE_DELAY_MS = 250;

/** Open vocabularies: a new owner (for example deletion) adds a plane and kind without touching this module. */
export interface ActivityEntry {
  /** Stable per situation: recording the same id again replaces the entry. */
  id: string;
  kind: string;
  plane: string;
  createdAt: number;
  expiresAt: number;
  /** The true number of images, which may exceed the stored `imageIds`. */
  count: number;
  imageIds: string[];
  outcomeClass: "not-sent" | "rejected" | "uncertain" | "not-visible" | "partial" | "failed" | "discarded";
  /** Historical cause, never a current remedy. */
  cause?: "session-lost" | "storage-failed" | "recovery-unavailable";
  sentAt?: number;
  lostAt?: number;
  /** Kind-specific and complete, or absent; a payload too large to persist is dropped and `restorable` is false after a reload. */
  payload?: unknown;
  restorable?: boolean;
}

export type NewActivityEntry = Omit<ActivityEntry, "createdAt" | "expiresAt" | "count" | "imageIds"> & { imageIds: readonly string[]; count?: number; createdAt?: number };

const entrySchema = z.object({
  id: z.string().min(1), kind: z.string(), plane: z.string(), createdAt: z.number(), expiresAt: z.number(), count: z.number(),
  imageIds: z.array(z.string()), outcomeClass: z.enum(["not-sent", "rejected", "uncertain", "not-visible", "partial", "failed", "discarded"]),
  cause: z.enum(["session-lost", "storage-failed", "recovery-unavailable"]).optional(), sentAt: z.number().optional(), lostAt: z.number().optional(),
  payload: z.unknown().optional(), restorable: z.boolean().optional(),
});
const recordSchema = z.object({ v: z.literal(1), entries: z.array(z.unknown()), dropped: z.number() });

export interface ActivityState {
  entries: ReadonlyMap<string, ActivityEntry>;
  /** Images named by any entry: a row reads one boolean from this, never the entry list. */
  imageIds: ReadonlySet<string>;
  /** Entries lost to expiry, the size bounds or unreadable storage; never dropped silently. */
  dropped: number;
  /** True while a write has failed and the page holds newer entries than storage. */
  unsaved: boolean;
  recordIssue: (entry: NewActivityEntry) => void;
  resolveIssue: (id: string) => void;
  dismissIssue: (id: string) => void;
  /** Reads the stored entries once; call only after a real reload. */
  restore: () => ActivityEntry[];
  /** After a real reload, a write that comes before `restore` first merges what is stored instead of replacing it. */
  expectRestore: () => void;
  flush: () => void;
}

const forPersistence = (entry: ActivityEntry): ActivityEntry => {
  if (entry.payload === undefined || JSON.stringify(entry.payload).length <= ACTIVITY_MAX_PAYLOAD) return entry;
  const { payload: _payload, ...rest } = entry;
  return { ...rest, restorable: false };
};

export function createActivityStore(options: { storage?: () => Storage | undefined; now?: () => number } = {}) {
  const storage = options.storage ?? (() => { try { return typeof sessionStorage === "undefined" ? undefined : sessionStorage; } catch { return undefined; } });
  const now = options.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let restored = false;
  let expecting = false;
  /** Entries a write restored on the caller's behalf, handed to the next `restore` call. */
  let unclaimed: ActivityEntry[] = [];
  /** Resolved or dismissed before the restore ran: the stored copy of these must not come back. */
  const resolvedEarly = new Set<string>();

  const idsOf = (entries: ReadonlyMap<string, ActivityEntry>) => new Set([...entries.values()].flatMap(entry => entry.imageIds));

  /** Drops the oldest entries until the record fits; returns how many went. */
  function fit(entries: Map<string, ActivityEntry>, dropped: number): { text: string; lost: number } {
    let lost = 0;
    const ordered = () => [...entries.values()].sort((a, b) => a.createdAt - b.createdAt);
    while (entries.size > ACTIVITY_MAX_ENTRIES) { entries.delete(ordered()[0].id); lost++; }
    for (;;) {
      const text = JSON.stringify({ v: 1, entries: [...entries.values()].map(forPersistence), dropped: dropped + lost });
      if (text.length <= ACTIVITY_MAX_BYTES || !entries.size) return { text, lost };
      entries.delete(ordered()[0].id);
      lost++;
    }
  }

  function write() {
    timer = undefined;
    if (expecting && !restored) unclaimed = store.getState().restore();
    const target = storage();
    const state = store.getState();
    if (!target) { if (state.entries.size && !state.unsaved) store.setState({ unsaved: true }); return; }
    const entries = new Map(state.entries);
    const expired = [...entries.values()].filter(entry => entry.expiresAt <= now());
    for (const entry of expired) entries.delete(entry.id);
    const { text, lost } = fit(entries, state.dropped + expired.length);
    try {
      if (!entries.size && !state.dropped && !lost && !expired.length) target.removeItem(ACTIVITY_KEY);
      else target.setItem(ACTIVITY_KEY, text);
      if (lost || expired.length || state.unsaved) store.setState({ entries, imageIds: idsOf(entries), dropped: state.dropped + lost + expired.length, unsaved: false });
    } catch {
      if (!state.unsaved) store.setState({ unsaved: true });
    }
  }
  const schedule = () => { timer ??= setTimeout(write, WRITE_DELAY_MS); };

  const store = createStore<ActivityState>((set, get) => ({
    entries: new Map(), imageIds: new Set(), dropped: 0, unsaved: false,
    recordIssue(input) {
      const createdAt = input.createdAt ?? now();
      const entry: ActivityEntry = { ...input, createdAt, expiresAt: createdAt + ACTIVITY_LIFETIME_MS, count: input.count ?? input.imageIds.length, imageIds: input.imageIds.slice(0, ACTIVITY_MAX_IDS) };
      const entries = new Map(get().entries).set(entry.id, entry);
      set({ entries, imageIds: idsOf(entries) });
      schedule();
    },
    resolveIssue(id) {
      if (!get().entries.has(id)) {
        if (expecting && !restored) { resolvedEarly.add(id); schedule(); }
        return;
      }
      const entries = new Map(get().entries);
      entries.delete(id);
      set({ entries, imageIds: idsOf(entries) });
      schedule();
    },
    dismissIssue(id) { get().resolveIssue(id); },
    restore() {
      if (restored) { const handed = unclaimed; unclaimed = []; return handed; }
      restored = true;
      const target = storage();
      let text: string | null = null;
      try { text = target?.getItem(ACTIVITY_KEY) ?? null; } catch { /* unreadable: counted below */ }
      if (text === null) return [];
      const parsed = (() => { try { return recordSchema.safeParse(JSON.parse(text)); } catch { return undefined; } })();
      if (!parsed?.success) { try { target?.removeItem(ACTIVITY_KEY); } catch { /* nothing more to do */ } set({ dropped: get().dropped + 1 }); return []; }
      const entries = new Map(get().entries);
      let dropped = get().dropped + parsed.data.dropped;
      const restoredEntries: ActivityEntry[] = [];
      for (const raw of parsed.data.entries) {
        const entry = entrySchema.safeParse(raw);
        if (!entry.success || entry.data.expiresAt <= now()) { dropped++; continue; }
        const value = entry.data as ActivityEntry;
        if (entries.has(value.id) || resolvedEarly.has(value.id)) continue;
        entries.set(value.id, value);
        restoredEntries.push(value);
      }
      set({ entries, imageIds: idsOf(entries), dropped });
      return restoredEntries;
    },
    expectRestore() { expecting = true; },
    flush() { const pending = timer !== undefined; if (pending) clearTimeout(timer); if (pending || get().unsaved) write(); },
  }));
  return store;
}

export const activityIssues = createActivityStore();
if (typeof window !== "undefined") window.addEventListener("pagehide", () => activityIssues.getState().flush());

export const useActivityCount = () => useStore(activityIssues, state => state.entries.size);
export const useActivityEntries = () => useStore(activityIssues, state => state.entries);
export const useImageHasIssue = (imageId: string) => useStore(activityIssues, state => state.imageIds.has(imageId));
