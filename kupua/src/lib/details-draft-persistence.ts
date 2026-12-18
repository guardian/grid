import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { z } from "zod";

/**
 * Unsent Details panel field text, kept in its own tab-scoped key so a reload does not lose it. Drafts are user text:
 * they are never logged, never copied to Activity and never sent; restoring only puts the text back in its field.
 * Writes are coalesced (idle, blur, pagehide) and bounded; a draft that cannot be stored stays in memory and is flagged.
 */
export const DRAFTS_KEY = "kupua:drafts:v1";
export const DRAFTS_MAX_IMAGES = 50;
export const DRAFTS_MAX_DRAFT_BYTES = 16 * 1024;
export const DRAFTS_MAX_BYTES = 128 * 1024;
export const DRAFTS_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const DRAFTS_IDLE_MS = 1000;

export interface StoredDetailsDraft { imageId: string; fieldId: string; baseline: string; value: string; revision: number; savedAt: number }

export const draftKey = (imageId: string, fieldId: string) => `${imageId}\u0001${fieldId}`;

const bytes = (text: string) => new TextEncoder().encode(text).length;

const draftSchema = z.object({ imageId: z.string().min(1), fieldId: z.string().min(1), baseline: z.string(), value: z.string(), revision: z.number(), savedAt: z.number() });
const recordSchema = z.object({ v: z.literal(1), drafts: z.array(z.unknown()) });

export interface DetailsDraftState {
  /** Drafts read after a reload that no editor has taken yet. */
  restored: ReadonlyMap<string, StoredDetailsDraft>;
  /** Drafts held in memory that a reload cannot bring back (too large, over budget or storage refused). */
  unrestorable: ReadonlySet<string>;
  /** Restored drafts whose image no longer holds the value the user started from; the user must save explicitly. */
  changedSince: ReadonlySet<string>;
  /** Stored drafts that were unreadable or malformed and deleted. */
  invalid: number;
  put: (imageId: string, fieldId: string, baseline: string, value: string) => number;
  /** With a revision, removes only that draft so a late result cannot clear newer text. */
  remove: (imageId: string, fieldId: string, revision?: number) => void;
  /** The current revision of a held draft, for a later revision-guarded remove. */
  revisionOf: (imageId: string, fieldId: string) => number | undefined;
  /** An editor adopted the restored draft; it stays held and persisted as a live draft. */
  take: (imageId: string, fieldId: string) => void;
  markChanged: (imageId: string, fieldId: string) => void;
  /** Reads the stored drafts once; call only after a real reload. */
  restore: () => void;
  /** After a reload, a write that comes before `restore` first merges what is stored. */
  expectRestore: () => void;
  /** For a tab that was not reloaded: drops the copied key. */
  discardStored: () => void;
  flush: () => void;
  /** Forgets everything held in memory (a simulated reload in tests); storage is untouched. */
  reset: () => void;
}

export function createDetailsDraftStore(options: { storage?: () => Storage | undefined; now?: () => number } = {}) {
  const storage = options.storage ?? (() => { try { return typeof sessionStorage === "undefined" ? undefined : sessionStorage; } catch { return undefined; } });
  const now = options.now ?? Date.now;
  const drafts = new Map<string, StoredDetailsDraft>();
  const removedEarly = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  let restored = false;
  let expecting = false;

  /** Newest first, within the image, per-draft and total bounds; the rest are returned as not restorable. */
  function select(): { text: string | undefined; lost: Set<string> } {
    const lost = new Set<string>();
    const kept: StoredDetailsDraft[] = [];
    const images = new Set<string>();
    let size = 32;
    for (const draft of [...drafts.values()].sort((a, b) => b.savedAt - a.savedAt)) {
      if (draft.savedAt + DRAFTS_LIFETIME_MS <= now()) continue;
      const length = bytes(JSON.stringify(draft)) + 1;
      if (length > DRAFTS_MAX_DRAFT_BYTES || size + length > DRAFTS_MAX_BYTES || !images.has(draft.imageId) && images.size >= DRAFTS_MAX_IMAGES) {
        lost.add(draftKey(draft.imageId, draft.fieldId));
        continue;
      }
      images.add(draft.imageId);
      size += length;
      kept.push(draft);
    }
    return { text: kept.length ? JSON.stringify({ v: 1, drafts: kept }) : undefined, lost };
  }

  function write() {
    timer = undefined;
    if (expecting && !restored) store.getState().restore();
    const target = storage();
    const { text, lost } = select();
    try {
      if (!target) throw new Error("no storage");
      if (text === undefined) target.removeItem(DRAFTS_KEY); else target.setItem(DRAFTS_KEY, text);
    } catch {
      // The old record may hold superseded text for a draft that can no longer be stored.
      try { target?.removeItem(DRAFTS_KEY); } catch { /* nothing more to do */ }
      for (const draft of drafts.values()) lost.add(draftKey(draft.imageId, draft.fieldId));
    }
    const previous = store.getState().unrestorable;
    if (lost.size !== previous.size || [...lost].some(key => !previous.has(key))) store.setState({ unrestorable: lost });
  }
  const schedule = () => { if (timer !== undefined) clearTimeout(timer); timer = setTimeout(write, DRAFTS_IDLE_MS); };
  const without = <T>(set: ReadonlySet<T>, key: T) => { const next = new Set(set); next.delete(key); return next; };

  const store = createStore<DetailsDraftState>((set, get) => ({
    restored: new Map(), unrestorable: new Set(), changedSince: new Set(), invalid: 0,
    put(imageId, fieldId, baseline, value) {
      const key = draftKey(imageId, fieldId);
      const next = ++revision;
      drafts.set(key, { imageId, fieldId, baseline, value, revision: next, savedAt: now() });
      removedEarly.delete(key);
      if (get().restored.has(key)) { const next = new Map(get().restored); next.delete(key); set({ restored: next }); }
      schedule();
      return next;
    },
    remove(imageId, fieldId, expected) {
      const key = draftKey(imageId, fieldId);
      const held = drafts.get(key);
      if (expected !== undefined && held && held.revision !== expected) return;
      drafts.delete(key);
      if (expecting && !restored) removedEarly.add(key);
      const state = get();
      if (state.restored.has(key)) { const next = new Map(state.restored); next.delete(key); set({ restored: next }); }
      if (state.changedSince.has(key)) set({ changedSince: without(state.changedSince, key) });
      if (state.unrestorable.has(key)) set({ unrestorable: without(state.unrestorable, key) });
      schedule();
    },
    revisionOf: (imageId, fieldId) => drafts.get(draftKey(imageId, fieldId))?.revision,
    take(imageId, fieldId) {
      const key = draftKey(imageId, fieldId);
      if (!get().restored.has(key)) return;
      const next = new Map(get().restored);
      next.delete(key);
      set({ restored: next });
    },
    markChanged(imageId, fieldId) { set({ changedSince: new Set(get().changedSince).add(draftKey(imageId, fieldId)) }); },
    restore() {
      if (restored) return;
      restored = true;
      const target = storage();
      let text: string | null = null;
      try { text = target?.getItem(DRAFTS_KEY) ?? null; } catch { /* unreadable: nothing to restore */ }
      if (text === null) return;
      const parsed = (() => { try { return recordSchema.safeParse(JSON.parse(text)); } catch { return undefined; } })();
      if (!parsed?.success) {
        try { target?.removeItem(DRAFTS_KEY); } catch { /* nothing more to do */ }
        set({ invalid: get().invalid + 1 });
        return;
      }
      const adopted = new Map(get().restored);
      let invalid = get().invalid;
      for (const raw of parsed.data.drafts) {
        const draft = draftSchema.safeParse(raw);
        if (!draft.success || bytes(JSON.stringify(draft.data)) > DRAFTS_MAX_DRAFT_BYTES) { invalid++; continue; }
        const key = draftKey(draft.data.imageId, draft.data.fieldId);
        if (draft.data.savedAt + DRAFTS_LIFETIME_MS <= now() || drafts.has(key) || removedEarly.has(key)) continue;
        const entry = { ...draft.data, revision: ++revision };
        drafts.set(key, entry);
        adopted.set(key, entry);
      }
      set({ restored: adopted, invalid });
    },
    expectRestore() { expecting = true; },
    discardStored() { try { storage()?.removeItem(DRAFTS_KEY); } catch { /* nothing more to do */ } },
    flush() { if (timer === undefined) return; clearTimeout(timer); write(); },
    reset() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined; restored = false; expecting = false;
      drafts.clear(); removedEarly.clear();
      set({ restored: new Map(), unrestorable: new Set(), changedSince: new Set(), invalid: 0 });
    },
  }));
  return store;
}

export const detailsDrafts = createDetailsDraftStore();
if (typeof window !== "undefined") window.addEventListener("pagehide", () => detailsDrafts.getState().flush());

export const useStoredDetailsDraft = (imageId: string | undefined, fieldId: string) =>
  useStore(detailsDrafts, state => imageId === undefined ? undefined : state.restored.get(draftKey(imageId, fieldId)));
