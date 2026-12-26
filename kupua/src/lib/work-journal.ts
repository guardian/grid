import { z } from "zod";

/** Per-tab record of mutation work, so a reload can tell unsent, sent and acknowledged items apart. */
const PREFIX = "kupua:workJournal:";
const LOCK_PREFIX = "kupua-work:";
/** Targets per detail page. */
const PAGE = 64;

const itemSchema = z.object({
  s: z.enum(["unsent", "sending", "acked", "rights", "derived", "done"]),
  at: z.number().optional(),
  result: z.unknown().optional(),
  before: z.string().optional(),
  final: z.unknown().optional(),
  /** Manual edits to fields a Rights write derives, to set once more after the derived write (by field id). */
  reassert: z.record(z.string(), z.unknown()).optional(),
});
// Full frame batches (at most 50 images) keep this single JSON record; metadata work uses the header, state and detail keys below.
const recordSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("full-frame"),
  createdAt: z.number(),
  payload: z.unknown(),
  items: z.record(z.string(), itemSchema),
});

export const METADATA_JOURNAL_VERSION = 3;
const headerSchema = z.object({
  v: z.literal(METADATA_JOURNAL_VERSION),
  id: z.string().min(1),
  createdAt: z.number(),
  payload: z.unknown(),
  /** Only when `payload.intent.targetIds` is not the id list. */
  ids: z.array(z.string()).optional(),
});

export type JournalItem = z.infer<typeof itemSchema>;
export interface JournalRecord {
  id: string;
  kind: "metadata" | "full-frame";
  createdAt: number;
  payload: unknown;
  /** Decoded and complete: every id has an entry, and anything not recorded reads as sent with no known answer. */
  items: Record<string, JournalItem>;
  /** Metadata only: the ids in ordinal order. */
  ids?: string[];
  /** Metadata only: no later than this, the last recorded state change (an upper bound for when any item was sent). */
  checkpointAt?: number;
}

export interface JournalAbandonment { id: string; kind: JournalRecord["kind"]; count: number; lastCheckpointAt?: number }
export interface JournalOptions { onAbandon?: (info: JournalAbandonment) => void }

// Unloading aborts in-flight reads, and their "not sent" endings must not stop the next page continuing them; marks and genuine answers are still recorded.
let unloading = false;
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", event => { if (!(event as PageTransitionEvent).persisted) unloading = true; });
  window.addEventListener("pageshow", () => { unloading = false; });
}
const notSentEnding = (item: JournalItem) => {
  const final = item.s === "done" ? item.final as { state?: string; status?: string } | undefined : undefined;
  return final?.state === "stopped" || final?.state === "not-started" || final?.status === "unsent";
};
const recordedWhileUnloading = (item: JournalItem) => !unloading || !notSentEnding(item);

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

// ---- Metadata layout: `<id>:h` header, `<id>:s` state string, `<id>:d<n>` detail pages ----

/** What a state character cannot say: result fragments (`r`), item-level reload flag (`x`), Rights hash (`h`), re-assert markers (`ra`). */
interface Detail { r?: Record<string, unknown>; x?: 1; h?: string; ra?: Record<string, unknown> }
interface Cell { c: string; d?: Detail }
interface FinalItem { state?: string; observation?: string; result?: Record<string, unknown>; reloadRequired?: true }

/**
 * State characters. Lowercase: u unsent, s sending, k unknown (optional result detail), r Rights acknowledged (detail: hash of before),
 * d derived dispatched, a acknowledged awaiting observation (detail: result). Terminal characters pair an item state with its
 * observation; each has a plain form and, from the free characters, a form that always has detail, so a missing page is detectable.
 */
const FINAL_KEYS: string[] = [];
for (const state of ["accepted-awaiting-visibility", "unchanged", "partial", "rejected", "unknown"]) {
  for (const observation of ["observed", "deadline", "unavailable", "superseded"]) FINAL_KEYS.push(`${state}|${observation}`);
}
FINAL_KEYS.push("not-started|", "stopped|", "stopped|superseded");
// An item that never started or was stopped is still given an observation when its action settles.
FINAL_KEYS.push("not-started|deadline", "not-started|unavailable", "not-started|superseded", "stopped|deadline", "stopped|unavailable");
const PLAIN = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ!#"].slice(0, FINAL_KEYS.length);
const WITH_DETAIL = [..."abcdefghijklmnopqrstuvwxyz0123456789"].filter(char => !"uskrda".includes(char)).slice(0, FINAL_KEYS.length);
const FINAL_OF = new Map<string, { key: string; detailed: boolean }>([
  ...PLAIN.map((char, index) => [char, { key: FINAL_KEYS[index], detailed: false }] as const),
  ...WITH_DETAIL.map((char, index) => [char, { key: FINAL_KEYS[index], detailed: true }] as const),
]);
const IMPLIED_OUTCOME: Record<string, string | undefined> = { "accepted-awaiting-visibility": "acknowledged", unchanged: "unchanged", partial: "partial", rejected: "rejected", unknown: "unknown", "not-started": "blocked" };

const HASHED = /^[0-9a-z]{16}$/;
function hash(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (a >>> 0).toString(36).padStart(8, "0") + (b >>> 0).toString(36).padStart(8, "0");
}

const withoutDisplayOnly = ({ metadataWitness: _witness, crop: _crop, ...rest }: Record<string, unknown>) => rest;
const asRecord = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : undefined;

function encodeFinal(final: FinalItem | undefined): Cell | undefined {
  if (!final) return;
  const index = FINAL_KEYS.indexOf(`${final.state}|${final.observation ?? ""}`);
  if (index < 0) return;
  const implied = IMPLIED_OUTCOME[final.state!];
  let r: Record<string, unknown> | undefined;
  if (final.result) {
    // An outcome the state does not imply cannot be restored faithfully from a character.
    if (!implied || final.result.outcome !== implied) return;
    const { outcome: _outcome, ...rest } = withoutDisplayOnly(final.result);
    // The merged values to observe against and the lease key are display-only once the item has ended.
    if (final.state !== "partial" && final.state !== "rejected") { delete rest.expected; delete rest.expectedLeases; }
    if (Object.keys(rest).length) r = rest;
  } else if (implied && final.state !== "not-started") return;
  if (!r && !final.reloadRequired) return { c: PLAIN[index] };
  return { c: WITH_DETAIL[index], d: { ...(r && { r }), ...(final.reloadRequired && { x: 1 as const }) } };
}

function baseCell(item: JournalItem): Cell {
  const result = asRecord(item.result) && withoutDisplayOnly(asRecord(item.result)!);
  switch (item.s) {
    case "unsent": return { c: "u" };
    case "derived": return { c: "d" };
    case "rights": return typeof item.before === "string" ? { c: "r", d: { h: HASHED.test(item.before) ? item.before : hash(item.before) } } : { c: "d" };
    case "acked": return result ? { c: "a", d: { r: result } } : { c: "k" };
    case "sending": return result ? { c: "k", d: { r: result } } : { c: "s" };
    case "done": {
      const final = asRecord(item.final) as FinalItem | undefined;
      const encoded = encodeFinal(final);
      if (encoded) return encoded;
      const kept = asRecord(final?.result) && withoutDisplayOnly(asRecord(final?.result)!);
      return kept ? { c: "k", d: { r: kept } } : { c: "k" };
    }
  }
}

function encode(item: JournalItem): Cell {
  const cell = baseCell(item);
  return item.reassert && Object.keys(item.reassert).length ? { c: cell.c, d: { ...cell.d, ra: item.reassert } } : cell;
}

/** Absent, unreadable or unrecognised: sent with no known answer, so watched and never resent. */
const UNKNOWN: JournalItem = { s: "sending" };
/** Rights acknowledged but its hash is gone: the derived write is still watched, never resent. */
const LOST_RIGHTS: JournalItem = { s: "derived" };
/** Decoded items that stand in for something the journal could not read, as distinct from a recorded `sending`. */
const unrecorded = new WeakSet<object>();

function decode(imageId: string, char: string | undefined, detail: Detail | undefined): JournalItem {
  const item = ((): JournalItem => {
    switch (char) {
      case undefined: return UNKNOWN;
      case "u": return { s: "unsent" };
      case "s": return { s: "sending" };
      case "k": return { s: "sending", ...(detail?.r && { result: detail.r }) };
      case "a": return detail?.r ? { s: "acked", result: detail.r } : UNKNOWN;
      case "r": return typeof detail?.h === "string" ? { s: "rights", before: detail.h } : LOST_RIGHTS;
      case "d": return { s: "derived" };
    }
    const kind = FINAL_OF.get(char);
    if (!kind || kind.detailed && !detail) return UNKNOWN;
    const [state, observation] = kind.key.split("|");
    const result = state === "not-started" ? detail?.r && { outcome: "blocked", ...detail.r }
      : state === "stopped" ? undefined : { outcome: IMPLIED_OUTCOME[state], ...detail?.r };
    return { s: "done", final: { imageId, state, ...(observation && { observation }), ...(result && { result }), ...(detail?.x && { reloadRequired: true }) } };
  })();
  const decoded = detail?.ra && Object.keys(detail.ra).length ? { ...item, reassert: detail.ra } : item;
  if (item === UNKNOWN || item === LOST_RIGHTS) unrecorded.add(decoded);
  return decoded;
}

const hKey = (id: string) => `${PREFIX}${id}:h`;
const sKey = (id: string) => `${PREFIX}${id}:s`;
const dKey = (id: string, page: number) => `${PREFIX}${id}:d${page}`;
const stamp = (at: number) => `${at.toString(36)}|`;

function storedKeys(): string[] {
  return Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index)).filter((key): key is string => !!key?.startsWith(PREFIX));
}

/** Removes every key of a record in either layout, the header first so a partial removal leaves only orphans. */
function removeStored(id: string) {
  try {
    sessionStorage.removeItem(hKey(id));
    for (const key of storedKeys()) if (key === PREFIX + id || key.startsWith(`${PREFIX}${id}:`)) sessionStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}

interface MetadataInit { id: string; createdAt: number; payload: unknown; ids: readonly string[]; cells: readonly Cell[]; checkpointAt: number; header?: object }

function metadataJournal(init: MetadataInit, release: Promise<(() => void) | undefined>, options: JournalOptions | undefined): WorkJournal {
  const { id, ids } = init;
  const index = new Map(ids.map((imageId, ordinal) => [imageId, ordinal] as const));
  const chars = init.cells.map(cell => cell.c);
  const details = init.cells.map(cell => cell.d);
  const stored = new Set<number>(details.flatMap((detail, ordinal) => detail ? [Math.floor(ordinal / PAGE)] : []));
  let active = true;
  // Set when storage refuses a write and a record written earlier, which may still read as unsent, could not be made unreadable.
  let stale = false;
  // A resumed record is already stored.
  let persisted = !init.header;
  let checkpoint = init.checkpointAt;
  const releaseLock = () => { void release.then(done => done?.()); };
  const pageJson = (page: number) => {
    const entries: Record<number, Detail> = {};
    for (let ordinal = page * PAGE; ordinal < Math.min(ids.length, (page + 1) * PAGE); ordinal++) if (details[ordinal]) entries[ordinal - page * PAGE] = details[ordinal]!;
    return JSON.stringify(entries);
  };
  /** True when the stored record can no longer be resumed as unsent: header gone, or failing that the state gone (then everything reads unknown). */
  const withdraw = (): boolean => {
    let safe = false;
    try { sessionStorage.removeItem(hKey(id)); safe = true; }
    catch { try { sessionStorage.removeItem(sKey(id)); safe = true; } catch { /* nothing more can be done */ } }
    try {
      sessionStorage.removeItem(sKey(id));
      for (const page of stored) sessionStorage.removeItem(dKey(id, page));
    } catch { /* orphans are swept at the next restore */ }
    return safe;
  };
  let reported = false;
  const abandon = () => {
    // An unrecorded send must not look unsent after a reload, so give up on resuming this work, also while unloading.
    active = false;
    stale = persisted && !withdraw();
    releaseLock();
    if (!reported) { reported = true; options?.onAbandon?.({ id, kind: "metadata", count: ids.length, lastCheckpointAt: checkpoint }); }
  };
  const write = (pages: ReadonlySet<number>, stateChanged: boolean): boolean => {
    if (!active) return !stale;
    try {
      // Detail is staged before the state character that depends on it.
      for (const page of pages) { sessionStorage.setItem(dKey(id, page), pageJson(page)); stored.add(page); }
      if (stateChanged) { const at = Date.now(); sessionStorage.setItem(sKey(id), stamp(at) + chars.join("")); checkpoint = at; }
      persisted = true;
      return true;
    } catch { abandon(); return !stale; }
  };
  const apply = (entries: readonly [string, JournalItem][]): boolean => {
    let stateChanged = false;
    const pages = new Set<number>();
    for (const [imageId, item] of entries) {
      if (!recordedWhileUnloading(item)) continue;
      const ordinal = index.get(imageId);
      if (ordinal === undefined) continue;
      const cell = encode(item);
      if (chars[ordinal] !== cell.c) { chars[ordinal] = cell.c; stateChanged = true; }
      if (details[ordinal] || cell.d) { details[ordinal] = cell.d; pages.add(Math.floor(ordinal / PAGE)); }
    }
    return stateChanged || pages.size ? write(pages, stateChanged) : !stale;
  };
  if (init.header) {
    try {
      sessionStorage.setItem(hKey(id), JSON.stringify(init.header));
      persisted = true;
      sessionStorage.setItem(sKey(id), stamp(checkpoint) + chars.join(""));
    } catch { abandon(); }
  }
  return {
    id,
    set: (imageId, item) => apply([[imageId, item]]),
    setMany: entries => apply(entries),
    close() {
      if (unloading) return;
      active = false;
      withdraw();
      releaseLock();
    },
  };
}

function readMetadataRecord(id: string): JournalRecord | undefined {
  let header: z.infer<typeof headerSchema>;
  try {
    const parsed = headerSchema.safeParse(JSON.parse(sessionStorage.getItem(hKey(id)) ?? "null"));
    if (!parsed.success || parsed.data.id !== id) return;
    header = parsed.data;
  } catch { return; }
  const embedded = (header.payload as { intent?: { targetIds?: unknown } } | null)?.intent?.targetIds;
  const ids = header.ids ?? embedded;
  if (!Array.isArray(ids) || !ids.every(imageId => typeof imageId === "string")) return;
  const read = (key: string) => { try { return sessionStorage.getItem(key); } catch { return null; } };
  const state = read(sKey(id));
  const bar = state?.indexOf("|") ?? -1;
  const written = bar > 0 ? Number.parseInt(state!.slice(0, bar), 36) : Number.NaN;
  const chars = bar > 0 && Number.isFinite(written) ? state!.slice(bar + 1) : "";
  const pages: (Record<string, Detail> | undefined)[] = [];
  const page = (number: number) => {
    if (number in pages) return pages[number];
    let entries: Record<string, Detail> | undefined;
    try { entries = asRecord(JSON.parse(read(dKey(id, number)) ?? "null")) as Record<string, Detail> | undefined; } catch { /* unreadable: no detail */ }
    return pages[number] = entries;
  };
  const items: Record<string, JournalItem> = {};
  (ids as string[]).forEach((imageId, ordinal) => {
    items[imageId] = decode(imageId, chars[ordinal], page(Math.floor(ordinal / PAGE))?.[ordinal % PAGE]);
  });
  return { id, kind: "metadata", createdAt: header.createdAt, payload: header.payload, items, ids: ids as string[], checkpointAt: Number.isFinite(written) ? written : header.createdAt };
}

function journal(record: Omit<JournalRecord, "kind"> & { kind: "full-frame" }, release: Promise<(() => void) | undefined>, options?: JournalOptions, resumed = false): WorkJournal {
  let active = true;
  // Set when storage refuses a write and a record written earlier, which may still read as unsent, could not be removed.
  let stale = false;
  let persisted = resumed;
  let reported = false;
  let written: number | undefined;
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
    try { sessionStorage.setItem(key, JSON.stringify(record)); persisted = true; written = Date.now(); return true; }
    catch {
      // An unrecorded send must not look unsent after a reload, so give up on resuming this work, also while unloading.
      active = false;
      try { sessionStorage.removeItem(key); } catch { stale = persisted; }
      releaseLock();
      if (!reported) { reported = true; options?.onAbandon?.({ id: record.id, kind: "full-frame", count: Object.keys(record.items).length, lastCheckpointAt: written }); }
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

export function openJournal(kind: JournalRecord["kind"], payload: unknown, ids: readonly string[], options?: JournalOptions): WorkJournal {
  const id = crypto.randomUUID();
  const createdAt = Date.now();
  if (kind === "full-frame") {
    return journal({ id, kind, createdAt, payload, items: Object.fromEntries(ids.map(imageId => [imageId, { s: "unsent" as const }])) }, hold(id), options);
  }
  const embedded = (payload as { intent?: { targetIds?: unknown } } | null)?.intent?.targetIds === ids;
  return metadataJournal({ id, createdAt, payload, ids, cells: ids.map(() => ({ c: "u" })), checkpointAt: createdAt,
    header: { v: METADATA_JOURNAL_VERSION, id, createdAt, payload, ...(!embedded && { ids }) } }, hold(id), options);
}

/** Decodes every stored record, removing what is unreadable (counted) and leftovers of closed records. */
function scanJournals(): { records: JournalRecord[]; unreadable: number } {
  const records: JournalRecord[] = [];
  let unreadable = 0;
  try {
    const keys = storedKeys();
    const idOf = (key: string) => key.slice(PREFIX.length).split(":")[0];
    const headed = new Set(keys.filter(key => key.endsWith(":h")).map(idOf));
    for (const key of keys) {
      const rest = key.slice(PREFIX.length);
      const suffix = rest.slice(rest.indexOf(":") + 1);
      if (!rest.includes(":")) {
        let parsed: ReturnType<typeof recordSchema.safeParse>;
        try { parsed = recordSchema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null")); } catch { parsed = recordSchema.safeParse(null); }
        if (!parsed.success || key !== PREFIX + parsed.data.id) { sessionStorage.removeItem(key); unreadable++; continue; }
        records.push(parsed.data);
      } else if (suffix === "h") {
        const record = readMetadataRecord(idOf(key));
        if (record) records.push(record); else { removeStored(idOf(key)); unreadable++; }
      } else if (!headed.has(idOf(key))) sessionStorage.removeItem(key);
    }
  } catch { /* storage unavailable: nothing to resume */ }
  unreadableSeen += unreadable;
  return { records: records.sort((first, second) => first.createdAt - second.createdAt), unreadable };
}

let unreadableSeen = 0;
/** Records removed as unreadable (old build, corrupt storage) by scans since the last call. */
export function takeUnreadableCount(): number { const count = unreadableSeen; unreadableSeen = 0; return count; }

export function readJournals(kind: JournalRecord["kind"]): JournalRecord[] {
  return scanJournals().records.filter(record => record.kind === kind);
}

export type WorkClass = "safe" | "notApplied" | "mayHaveLanded" | "unknown";
export interface WorkClassification { counts: Record<WorkClass, number>; ids: Record<WorkClass, string[]> }
const CLASSIFIED_IDS = 500;
const fullFrameIds = (payload: unknown) => {
  const commands = (payload as { commands?: { imageId?: unknown }[] } | null)?.commands;
  return Array.isArray(commands) ? commands.flatMap(command => typeof command?.imageId === "string" ? [command.imageId] : []) : undefined;
};

/**
 * What a record proves, for the reader of a record about to be dropped or resumed. `safe`: finished with a known outcome;
 * `notApplied`: provably never sent; `mayHaveLanded`: sent or acknowledged without a confirmed outcome; `unknown`: not readable.
 * Ids are bounded; counts are exact.
 */
export function classify(view: JournalRecord): WorkClassification {
  const result: WorkClassification = { counts: { safe: 0, notApplied: 0, mayHaveLanded: 0, unknown: 0 }, ids: { safe: [], notApplied: [], mayHaveLanded: [], unknown: [] } };
  const add = (kind: WorkClass, imageId: string) => { result.counts[kind]++; if (result.ids[kind].length < CLASSIFIED_IDS) result.ids[kind].push(imageId); };
  for (const imageId of view.ids ?? (view.kind === "full-frame" ? fullFrameIds(view.payload) : undefined) ?? Object.keys(view.items)) {
    const item = view.items[imageId] ?? UNKNOWN;
    if (unrecorded.has(item)) { add("unknown", imageId); continue; }
    if (item.s === "unsent") { add("notApplied", imageId); continue; }
    if (item.s !== "done") { add("mayHaveLanded", imageId); continue; }
    const final = asRecord(item.final) as (FinalItem & { status?: string }) | undefined;
    if (view.kind === "full-frame") add(final?.status === "unsent" ? "notApplied" : final?.status === "uncertain" || final?.status === "acknowledged" ? "mayHaveLanded" : "safe", imageId);
    else if (final?.state === "stopped" || final?.state === "not-started") add("notApplied", imageId);
    else if (final?.state === "rejected" || final?.state === "unchanged" || (final?.observation === "observed" || final?.observation === "superseded") && final?.state !== "unknown") add("safe", imageId);
    else add("mayHaveLanded", imageId);
  }
  return result;
}

/** Decoded views of the records stored by this tab, in creation order. */
export function inspectRecordedWork(kind?: JournalRecord["kind"]): JournalRecord[] {
  const { records } = scanJournals();
  return kind ? records.filter(record => record.kind === kind) : records;
}

export type DiscardReason = "not-a-reload" | "editing-disabled";
/** Classifies everything recorded, then deletes it; `unreadable` counts records that could not be read (old build, corrupt storage). */
export function discardRecordedWork(_reason: DiscardReason): { classified: { record: JournalRecord; classification: WorkClassification }[]; unreadable: number } {
  const { records, unreadable } = scanJournals();
  const classified = records.map(record => ({ record, classification: classify(record) }));
  try { for (const key of storedKeys()) sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
  return { classified, unreadable };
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

/** Claims work recorded before a reload; undefined while another tab holds it. */
export function claimWork(id: string, waitMs = 2_000): Promise<(() => void) | undefined> {
  return hold(id, AbortSignal.timeout(waitMs));
}

/**
 * Claims a restored record for this tab. A duplicated tab copies sessionStorage while the
 * original still holds the work; it then gets undefined and forgets its copy.
 */
export async function resumeJournal(record: JournalRecord, waitMs = 2_000, options?: JournalOptions): Promise<WorkJournal | undefined> {
  const release = await claimWork(record.id, waitMs);
  if (!release) { removeStored(record.id); return; }
  if (record.kind === "full-frame") return journal(structuredClone(record) as Parameters<typeof journal>[0], Promise.resolve(release), options, true);
  const ids = record.ids ?? Object.keys(record.items);
  return metadataJournal({ id: record.id, createdAt: record.createdAt, payload: record.payload, ids,
    cells: ids.map(imageId => encode(record.items[imageId] ?? UNKNOWN)), checkpointAt: record.checkpointAt ?? record.createdAt }, Promise.resolve(release), options);
}
