import { z } from "zod";

/** Per-tab record of mutation work, so a reload can tell unsent, sent and acknowledged items apart. */
const PREFIX = "kupua:workJournal:";
const LOCK_PREFIX = "kupua-work:";

const itemSchema = z.object({
  s: z.enum(["unsent", "sending", "acked", "rights", "derived", "done"]),
  at: z.number().optional(),
  result: z.unknown().optional(),
  before: z.string().optional(),
  final: z.unknown().optional(),
  /** Manual edits to fields a Rights write derives, to set once more after the derived write (by field id). */
  reassert: z.record(z.string(), z.unknown()).optional(),
});
const recordSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["metadata", "full-frame"]),
  createdAt: z.number(),
  payload: z.unknown(),
  items: z.record(z.string(), itemSchema),
});

export type JournalItem = z.infer<typeof itemSchema>;
export type JournalRecord = z.infer<typeof recordSchema>;

// Unloading aborts in-flight reads, and their "not sent" endings must not stop the next page continuing them.
let unloading = false;
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", event => { if (!(event as PageTransitionEvent).persisted) unloading = true; });
  window.addEventListener("pageshow", () => { unloading = false; });
}
const recordedWhileUnloading = (item: JournalItem) => !unloading || item.s === "sending" || item.s === "derived";
export interface WorkJournal {
  readonly id: string;
  /** False only when the journal cannot be made safe to send against: the write failed and the stale record could not be removed. */
  set: (imageId: string, item: JournalItem) => boolean;
  setMany: (entries: readonly [string, JournalItem][]) => boolean;
  close: () => void;
}

function hold(id: string, signal?: AbortSignal): Promise<(() => void) | undefined> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return Promise.resolve(undefined);
  return new Promise(resolve => {
    void locks.request(LOCK_PREFIX + id, signal ? { signal } : { ifAvailable: true }, lock => {
      if (!lock) { resolve(undefined); return; }
      return new Promise<void>(release => resolve(release));
    }).catch(() => resolve(undefined));
  });
}

function journal(record: JournalRecord, release: Promise<(() => void) | undefined>): WorkJournal {
  let active = true;
  // Set when storage refuses a write and a record written earlier, which may still read as unsent, could not be removed.
  let stale = false;
  let persisted = false;
  const key = PREFIX + record.id;
  const releaseLock = () => { void release.then(done => done?.()); };
  const close = () => {
    if (unloading) return;
    active = false;
    try { sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
    releaseLock();
  };
  const write = (): boolean => {
    if (!active) return !stale;
    try { sessionStorage.setItem(key, JSON.stringify(record)); persisted = true; return true; }
    catch {
      // An unrecorded send must not look unsent after a reload, so give up on resuming this work, also while unloading.
      active = false;
      try { sessionStorage.removeItem(key); } catch { stale = persisted; }
      releaseLock();
      return !stale;
    }
  };
  write();
  return {
    id: record.id,
    set(imageId, item) {
      if (!recordedWhileUnloading(item)) return true;
      record.items[imageId] = item;
      return write();
    },
    setMany(entries) {
      const kept = entries.filter(([, item]) => recordedWhileUnloading(item));
      if (!kept.length) return true;
      for (const [imageId, item] of kept) record.items[imageId] = item;
      return write();
    },
    close,
  };
}

export const METADATA_JOURNAL_VERSION = 2;

export function openJournal(kind: JournalRecord["kind"], payload: unknown, ids: readonly string[]): WorkJournal {
  const id = crypto.randomUUID();
  return journal({ id, kind, createdAt: Date.now(), payload, items: Object.fromEntries(ids.map(imageId => [imageId, { s: "unsent" as const }])) }, hold(id));
}

export function readJournals(kind: JournalRecord["kind"]): JournalRecord[] {
  const records: JournalRecord[] = [];
  try {
    const keys = Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index));
    for (const key of keys) {
      if (!key?.startsWith(PREFIX)) continue;
      let parsed: ReturnType<typeof recordSchema.safeParse>;
      try { parsed = recordSchema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null")); } catch { parsed = recordSchema.safeParse(null); }
      if (!parsed.success || key !== PREFIX + parsed.data.id) { sessionStorage.removeItem(key); continue; }
      if (parsed.data.kind === kind) records.push(parsed.data);
    }
  } catch { /* storage unavailable: nothing to resume */ }
  return records.sort((first, second) => first.createdAt - second.createdAt);
}

/** Holds work for this page until it unloads, so a duplicated tab cannot claim it. */
export function holdWork(id: string): void { void hold(id); }

/**
 * Only a reload continues recorded work. A duplicated or history-restored tab copies sessionStorage but
 * may hold an outdated record of work the original tab has since sent, so it must never resume it.
 */
export function continuesRecordedWork(): boolean {
  const entry = typeof performance === "undefined" ? undefined : performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return entry?.type === "reload";
}

/** Drops copied records this page must not resume. */
export function forgetRecordedWork(): void {
  try {
    const keys = Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index));
    for (const key of keys) if (key?.startsWith(PREFIX)) sessionStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}

/** Claims work recorded before a reload; undefined while another tab holds it. */
export function claimWork(id: string, waitMs = 2_000): Promise<(() => void) | undefined> {
  return hold(id, AbortSignal.timeout(waitMs));
}

/**
 * Claims a restored record for this tab. A duplicated tab copies sessionStorage while the
 * original still holds the work; it then gets undefined and forgets its copy.
 */
export async function resumeJournal(record: JournalRecord, waitMs = 2_000): Promise<WorkJournal | undefined> {
  const release = await claimWork(record.id, waitMs);
  if (!release) {
    try { sessionStorage.removeItem(PREFIX + record.id); } catch { /* storage unavailable */ }
    return;
  }
  return journal(structuredClone(record), Promise.resolve(release));
}
