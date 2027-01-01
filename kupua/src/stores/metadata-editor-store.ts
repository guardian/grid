import { createStore } from "zustand/vanilla";
import { z } from "zod";
import { pillCommandField, SUBJECTS } from "@/lib/metadata-pill-fields";
import { BATCH_POLICY } from "@/lib/batch-execution";
import { createEditGate, createEditScheduler, ALL_LABELS_KEY, type EditFamily, type EditGate, type EditPriority, type EditReservation, type EditScheduler } from "@/lib/edit-scheduler";
import { addressableLabel } from "@/lib/grid-mutation-policy";
import { SELECTION_CAP } from "@/constants/tuning";
import { createMetadataOperation, createRightsReadback, matchesPhotoshoot, type MetadataIntent, type MetadataReceipt } from "@/lib/metadata-operation";
import { readConfirmations } from "@/lib/confirmation-read";
import { NOT_CONFIRMED, NOT_SAVED, TOO_MANY_EDITS, blockedWording } from "@/lib/outcome-wording";
import { createItemJournal, isLeaseChanged, isNotSaved, isSavedUnseen, metadataEditTargetCounts, nextEditSequence, restoreJournalItems, sessionStopReason, type MetadataEditItem, type MetadataEditObservation, type MetadataEditTarget } from "@/lib/metadata-edit-execution";
import { METADATA_JOURNAL_VERSION, openJournal, readJournals, resumeJournal, type JournalItem, type JournalRecord, type WorkJournal } from "@/lib/work-journal";
import { rightsValueSchema, type MetadataCommand } from "@/lib/grid-commands";
import { leaseChangeSchema, type LeaseChange } from "@/lib/lease-change";
import { attachedEnrichment } from "./enrichment-store";
import { useCollectionStore } from "./collection-store";
import { acceptImageOverlay, acceptImageRead, captureImageRead, editKey, ensureImageRead, getImageReadSequence, getMetadataWriteWitness, isEquivalentOvertakenRead, isLabelAuthorityCurrent, noteEditedSinceLoad, wasEditedSinceLoad, watchAcceptedImageReads, watchQueuedLabelTargets } from "@/lib/image-read-freshness";
import type { Image } from "@/types/image";
import { useMetadataDrafts } from "./metadata-drafts-store";
import { getLastGridSessionLoss, invalidateGridSession, isGridSessionInvalidated, subscribeGridSessionInvalidation } from "@/lib/grid-api-instance";
import { sessionCause } from "@/lib/operation-issues";
import { labelTargetKey } from "@/lib/target-key";
import { activityIssues, ACTIVITY_MAX_PAYLOAD, type ActivityEntry } from "@/lib/activity-issues";
import { recordAbandonment, recordDiscard } from "@/lib/recovery-issues";

const publisherFields = ["metadata_byline", "metadata_credit", "metadata_imageType"];
const scalarFields = new Set(["metadata_title", "metadata_description", "metadata_specialInstructions", "metadata_byline", "metadata_credit",
  "metadata_copyright", "metadata_dateTaken", "metadata_imageType"]);

function sessionReadFailure(error: unknown): boolean {
  return !!error && typeof error === "object" && "status" in error && (error.status === 401 || error.status === 419);
}

/** A finished write that was sent but not confirmed, which the user may explicitly repeat; the single source for field notes, panels and the Activity UI. */
export interface RetryNeed {
  saveId: number;
  imageId: string;
  fieldId: string;
  intent: MetadataIntent;
  reason: "uncertain" | "not-visible";
  /** False for append, prepend and lease additions: repeating a write that did land would duplicate it. */
  safe: boolean;
  availableAt: number;
}

export interface MetadataSave {
  settled?: { confirmed: number; observed: number; unknown: number; rejected: number; superseded: number; reload: boolean };
  id: number;
  sequence?: number;
  draftRevision?: number;
  intent: MetadataIntent;
  state: "queued" | "saving" | "finished";
  items: MetadataReceipt["items"];
  excluded: number;
  message?: string;
  /** Images whose manual edit of a Rights-derived field was set again after the derived write. */
  reapplied?: number;
}

export function metadataIntent(fieldId: string, action: string, value: string | string[] | Record<string, string | undefined> | LeaseChange, targetIds: readonly string[], removed?: string[]): MetadataIntent | undefined {
  if (fieldId === "archived") return action === "overwrite" && (value === "archive" || value === "unarchive") ? { fieldId, action, value, targetIds } : undefined;
  if (fieldId === "collections") {
    if (Array.isArray(value) && (action === "overwrite" || action === "add" && value.length) && value.every(path => path.length > 0)) return { fieldId, action: value.length ? "add" : "overwrite", ...(value.length && { fillMissing: true as const }), value: [...new Set(value)], targetIds };
    if ((action === "add" || action === "remove") && typeof value === "string" && value.length) return { fieldId, action, value: [value], targetIds };
    return;
  }
  if (fieldId === "photoshoot") return action === "overwrite" && typeof value === "string" ? { fieldId, action, value: value.trim(), targetIds } : undefined;
  if (Array.isArray(value)) {
    if (fieldId === "labels" && action === "add") {
      const labels = [...new Set(value.map(label => label.trim()))];
      return labels.length && labels.every(addressableLabel) ? { fieldId, action, value: labels, targetIds } : undefined;
    }
    if (fieldId === "subjects" && action === "add" && (value.length || removed?.length) && [...value, ...(removed ?? [])].every(subject => SUBJECTS.includes(subject)))
      return { fieldId: "metadata_subjects", action, value, removed, targetIds };
    if (action === "add" && (fieldId === "keywords" || fieldId === "people") && value.length && value.every(item => item.trim()))
      return { fieldId: fieldId === "keywords" ? "metadata_keywords" : "metadata_peopleInImage", action, value, targetIds };
    if (action !== "overwrite" || value.some(item => !item.trim())) return;
    if (fieldId === "labels") return { fieldId, action: value.length ? "add" : "overwrite", value, targetIds };
    if (fieldId !== "people" && fieldId !== "keywords" && fieldId !== "subjects") return;
    return { fieldId: pillCommandField(fieldId) as MetadataCommand["fieldId"], action: value.length ? "add" : "overwrite",
      value: fieldId === "subjects" ? value.filter(subject => SUBJECTS.includes(subject)) : value, targetIds };
  }
  if (fieldId === "leases" && action === "overwrite") {
    const change = leaseChangeSchema.safeParse(value);
    return change.success ? { fieldId, action, value: change.data, targetIds } : undefined;
  }
  if (typeof value !== "string" && "kind" in value) return;
  if (fieldId === "usageRights_category" && action === "overwrite") {
    const rights = rightsValueSchema.safeParse(value);
    return rights.success ? { fieldId, action, value: rights.data, targetIds } : undefined;
  }
  if (fieldId === "labels" && (action === "add" || action === "remove") && typeof value === "string" && value.trim()) return { fieldId, action, value: action === "remove" ? value : value.trim(), targetIds };
  const field = pillCommandField(fieldId);
  if (field === "metadata_subjects" && (typeof value !== "string" || !(action === "remove" || action === "add" && SUBJECTS.includes(value)))) return;
  if (field.startsWith("location_")) return { fieldId: "location", action: "overwrite", value: { [field.slice(9)]: value as string }, targetIds };
  if (!scalarFields.has(field) && !["metadata_keywords", "metadata_peopleInImage", "metadata_subjects", "location"].includes(field)) return;
  if (field === "metadata_dateTaken") {
    if (typeof value !== "string" || !value || !Number.isFinite(Date.parse(value))) return;
    value = new Date(value).toISOString();
  }
  return { fieldId: field as MetadataCommand["fieldId"], action: action as MetadataCommand["action"], value, targetIds };
}

function familyOf(intent: MetadataIntent): EditFamily | undefined {
  switch (intent.fieldId) {
    case "archived": return undefined;
    case "labels": return "labels";
    case "leases": return "leases";
    case "collections": return "collections";
    case "photoshoot": return "photoshoot";
    default: return "metadata";
  }
}

/** Labels an edit names; ALL_LABELS_KEY when it replaces the whole set. Only operations sharing a label are ordered. */
function labelKeys(intent: MetadataIntent): string[] | undefined {
  if (intent.fieldId !== "labels") return;
  const values = Array.isArray(intent.value) ? intent.value : [intent.value];
  if (intent.action === "overwrite" && !values.length) return [ALL_LABELS_KEY];
  return [...new Set([...values, ...intent.removed ?? []])].sort();
}

/** Scheduler lane: one per (image, family), per label set for labels, and separate for manual edits of the fields Rights derive, so those never queue behind a Rights save. */
function laneFamily(intent: MetadataIntent): string | undefined {
  const keys = labelKeys(intent);
  if (keys) return `labels:${JSON.stringify(keys)}`;
  return isPublisherEdit(intent) ? "metadata:publisher" : familyOf(intent);
}

/** A manual overwrite of a field the derived Rights write also sets (Byline, Credit, Image type). */
function isPublisherEdit(intent: MetadataIntent): boolean {
  return publisherFields.includes(intent.fieldId) && intent.action === "overwrite";
}

function isPublisherRights(intent: MetadataIntent): boolean {
  return intent.fieldId === "usageRights_category" && (intent.value.category === "publisher-photography" || intent.value.category === "publisher-illustration");
}

/** Ordering keys within a family: Rights and publisher-field edits do not wait for each other; everything else on the metadata map waits for both. */
function gateKeys(intent: MetadataIntent): string[] | undefined {
  if (intent.fieldId === "usageRights_category") return ["rights"];
  return labelKeys(intent) ?? (isPublisherEdit(intent) ? ["publisher"] : undefined);
}

function usesGroupedReceipt(intent: MetadataIntent) {
  return (intent.fieldId === "archived" || intent.fieldId === "photoshoot") && intent.targetIds.length > BATCH_POLICY.maxTargets;
}

export interface EditingCoordination {
  gate: EditGate; scheduler: EditScheduler; halt: () => void; resume: () => void;
  /** Bounds the tab's concurrent editing reads (preflight and visibility). */
  limitReads: (observation: MetadataEditObservation) => MetadataEditObservation;
}

function createReadBudget(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = (signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    if (active < limit) { active++; resolve(); return; }
    const start = () => { signal.removeEventListener("abort", abort); resolve(); };
    const abort = () => { waiting.splice(waiting.indexOf(start), 1); reject(signal.reason); };
    waiting.push(start);
    signal.addEventListener("abort", abort, { once: true });
  });
  // A finished read hands its slot straight to the next waiter.
  const release = () => { const next = waiting.shift(); if (next) next(); else active--; };
  return async <T>(signal: AbortSignal, read: () => Promise<T>) => {
    await acquire(signal);
    try { return await read(); } finally { release(); }
  };
}

export function createEditingCoordination(options?: Parameters<typeof createEditScheduler>[0]): EditingCoordination {
  const scheduler = createEditScheduler(options);
  const budget = createReadBudget(BATCH_POLICY.maxConcurrentReads);
  return { gate: createEditGate(), scheduler, halt: () => scheduler.halt(), resume: () => scheduler.resume(),
    limitReads: observation => ({ ...observation, readImages: (ids, signal) => budget(signal, () => observation.readImages(ids, signal)),
      ...(observation.readSingleImage && {
        readSingleImage: (id, signal) => budget(signal, () => observation.readSingleImage!(id, signal)),
      }),
    }) };
}

/** What a save changes, as the selection disclosure scopes it: adding "sports" never answers a failed "news", nor City a failed Country. */
const scopeKeys = (intent: MetadataIntent): string[] => {
  const { fieldId, action, value } = intent;
  const removed = "removed" in intent && Array.isArray(intent.removed) ? intent.removed : [];
  if (fieldId === "location") return typeof value === "object" && value ? Object.keys(value).map(component => `location:${component}`) : [fieldId];
  if (action === "add" || action === "remove") return [...(Array.isArray(value) ? value : [value]).map(item => JSON.stringify([fieldId, action, item])), ...removed.map(item => JSON.stringify([fieldId, "remove", item]))];
  return [JSON.stringify(action === "prepend" || action === "append" ? [fieldId, action, value] : action === "overwrite" ? [fieldId] : [fieldId, action])];
};
const CONFIRMED_SCOPES_MAX = 2000;
interface BatchIssue { rejected: Set<string>; unsent: Set<string>;
  /** Sent, outcome unknown: kept here only when there are too many for one retry entry each. */
  uncertain: Set<string>;
  /** Rejected images whose Rights save itself went through; only the fields Rights sets did not. */
  derived: Set<string>;
  /** Images refused because their syndication lease is no longer the approved one. */
  leaseChanged: Set<string>;
  /** Label and collection steps across the images, when the save was made of steps. */
  steps?: { saved: number; notSaved: number; uncertain: number };
  /** Per image, the scope keys of the failed save it has not yet been confirmed for. */ open: Map<string, Set<string>>;
  excluded: number; total: number; createdAt: number; sequence: number; fieldId: string; action: string; cause?: "session-lost"; lostAt?: number }
const derivedFailed = (item: MetadataEditItem) => item.result?.outcome === "acknowledged" && !!item.result.metadataFromRights && item.result.metadataFromRights !== "acknowledged";

/** Above this many unconfirmed images a save gets one receipt rather than an entry per image (Retry is offered for no more than this many). */
export const RETRY_ENTRY_MAX = 10;

/**
 * Sorts a finished save's images into what the user must be told. An image the save never reached (stopped by the deadline or scheduler,
 * blocked locally, or with no record at all) is not saved; a deliberate stop or an edit that replaced it is not a problem.
 */
export function classifyReceipt(save: MetadataSave, userStopped: boolean, supersededIds?: ReadonlySet<string>) {
  const rejected: string[] = [], unsent: string[] = [], derived: string[] = [], leaseChanged: string[] = [];
  let reload = false;
  let steps: BatchIssue["steps"];
  const seen = new Set<string>();
  for (const item of save.items) {
    seen.add(item.imageId);
    if (item.observation === "superseded" || supersededIds?.has(item.imageId) || item.state === "stopped" && item.observation === "unavailable") continue;
    const derivedOutcome = item.result?.outcome === "acknowledged" ? item.result.metadataFromRights : undefined;
    const derivedBad = derivedOutcome === "rejected" || derivedOutcome === "not-sent";
    if (item.state === "rejected" || item.state === "partial" || item.result?.outcome === "rejected" || item.result?.outcome === "partial" || derivedBad) {
      rejected.push(item.imageId);
      if (derivedBad && item.state !== "rejected" && item.state !== "partial") derived.push(item.imageId);
    } else if (item.state === "not-started" || item.state === "queued" || item.state === "stopped" && !userStopped) unsent.push(item.imageId);
    else continue;
    if (isLeaseChanged(item)) leaseChanged.push(item.imageId);
    const status = (item.result as { status?: number } | undefined)?.status;
    reload ||= !!item.reloadRequired || (item.result as { reason?: string } | undefined)?.reason === "reload-required" || status === 401 || status === 419;
    const counts = item.result && "labelSteps" in item.result ? item.result.labelSteps : undefined;
    if (counts) {
      steps ??= { saved: 0, notSaved: 0, uncertain: 0 };
      steps.saved += counts.acknowledged; steps.notSaved += counts.rejected + counts.notSent; steps.uncertain += counts.uncertain;
    }
  }
  // Targets with no record at all were never reached, unless some were excluded on purpose.
  if (!userStopped && !save.excluded) for (const imageId of save.intent.targetIds) if (!seen.has(imageId) && !supersededIds?.has(imageId)) unsent.push(imageId);
  return { rejected, unsent, derived, leaseChanged, reload, steps };
}
export const retryEntryId = (need: RetryNeed) => `retry:${need.imageId}:${need.fieldId}${need.fieldId === "location" && typeof need.intent.value === "object" ? ":" + Object.keys(need.intent.value).sort().join(",") : ""}`;
const safeToRepeat = (intent: MetadataIntent) => intent.action !== "append" && intent.action !== "prepend" && !(intent.fieldId === "leases" && intent.value.kind === "add");
const retryPayload = z.object({ fieldId: z.string(), intent: z.object({ fieldId: z.string(), action: z.string(), targetIds: z.array(z.string()) }).passthrough(),
  reason: z.enum(["uncertain", "not-visible"]), safe: z.boolean(), availableAt: z.number() });

export function createMetadataEditorStore(
  execute?: import("@/lib/metadata-operation").EditorCommandExecutor,
  unlimitedObservation?: MetadataEditObservation,
  shared?: EditingCoordination,
  activity: typeof activityIssues = activityIssues,
) {
  const { gate, scheduler, limitReads } = shared ?? createEditingCoordination();
  const observation = unlimitedObservation && limitReads(unlimitedObservation);
  const sessionReadError = (error: unknown) => {
    if (!sessionReadFailure(error)) return false;
    invalidateGridSession();
    return true;
  };
  const rightsReadback = observation && createRightsReadback(observation.readImages, sessionReadError, observation.readSingleImage);
  let disposed = false;
  let nextId = 0;
  let restoredId = 0;
  const pending: number[] = [];
  const gates = new Map<number, EditReservation>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const capturedDrafts = new Map<number, { imageId: string; fieldId: string; revision: number }>();
  const detailsSingles = new WeakSet<MetadataIntent>();
  const userSingles = new WeakSet<MetadataIntent>();
  let detailsPreflight: { id: number; controller: AbortController } | undefined;
  const submittedDrafts = new Map<string, number>();
  const running = new Map<number, Set<ReturnType<typeof createMetadataOperation>>>();
  const stopped = new Set<number>();
  /** Saves begun from Activity's Retry: a failure there has no field beside it, so it is recorded even for one image. */
  const retrySaves = new Set<number>();
  /** Unconfirmed images of a finished save that are too many for an entry each; its one receipt names them. */
  const unconfirmedOverflow = new Map<number, string[]>();
  /** Images whose item in an earlier save was replaced by a later explicit edit before it was sent. */
  const superseded = new Map<number, Set<string>>();
  const sentImages = new Map<number, Set<string>>();
  /** The latest save that named each (image, field), and when each item was sent: retry needs close on a newer edit and open 30 s after the send. */
  const lastSaveFor = new Map<string, number>();
  const sentAt = new Map<string, number>();
  /** Live batch receipts by activity id, and by scope key so a confirmed save finds only the receipts it can answer. */
  const batchIssues = new Map<string, BatchIssue>();
  const batchIssuesByScope = new Map<string, Set<string>>();
  /** The newest save that confirmed each image and scope, so a receipt recorded late is not left for work a newer save already answered; the oldest are dropped. */
  const confirmedAt = new Map<string, number>();
  const reservations = new Map<number, () => void>();
  const pillSources = new Map<number, string>();
  const pillApplications = new Map<number, { key: string; captured: readonly string[] }>();
  const keyFor = editKey;
  const latestSingle = new Map<string, number>();
  const origins = new Map<number, "details-scalar" | "user" | "upload">();
  /** Unfinished saves per (family, image): lets an interactive edit tell that earlier queued work sits on its lane. */
  const pendingByLane = new Map<string, number>();
  const promotedLanes = new Map<number, [string, string][]>();
  const laneKey = (imageId: string, family: string) => `${family}\0${imageId}`;
  const pendingByField = new Map<string, Set<number>>();
  /** Images with any pending work, per field id: lets an editor ask "is anything pending for my fields?" without scanning every selected image. */
  const pendingImagesByField = new Map<string, Set<string>>();
  const selectedIdSets = new WeakMap<readonly string[], Set<string>>();
  const pairsFor = (intent: MetadataIntent): [string, string][] => intent.targetIds.flatMap(id => (intent.fieldId === "location" && typeof intent.value === "object"
    ? Object.keys(intent.value).map(component => `location_${component}`) : [intent.fieldId]).map(field => [id, field] as [string, string]));
  const keysFor = (intent: MetadataIntent) => pairsFor(intent).map(([id, field]) => keyFor(id, field));
  const journals = new Map<number, ReturnType<typeof createItemJournal>>();
  const resumes = new Map<number, { restored: ReadonlyMap<string, MetadataEditItem>; derivedAfter: ReadonlyMap<string, string> }>();
  const closeJournal = (id: number) => { journals.get(id)?.close(); journals.delete(id); resumes.delete(id); };
  let resuming: { journal: WorkJournal; items: Readonly<Record<string, JournalItem>>; restored: ReadonlyMap<string, MetadataEditItem>; derivedAfter: ReadonlyMap<string, string>; reasserts: ReadonlyMap<string, Record<string, unknown>> } | undefined;
  /** An image's unfinished publisher-category Rights saves: a manual edit of a derived field made meanwhile is set again, once, after the last derived write that ran. */
  const rightsOfImage = new Map<string, Set<number>>();
  type ReassertRefusal = "rejected" | "blocked";
  const publisherRefusals = new Map<number, Map<string, ReassertRefusal>>();
  interface ReassertEdit { intent: MetadataIntent; saveId?: number; refusal?: ReassertRefusal; /** A derived write has run since this edit was captured. */ overwritten?: boolean }
  const reassertWindows = new Map<string, { edits: Map<string, ReassertEdit>; marked: Set<number> }>();
  const derivedDone = new Set<string>();
  const settleUnsent = (id: number, ended: (imageId: string) => MetadataEditItem) => {
    const earlier = resumes.get(id);
    const ids = store.getState().saves.get(id)?.intent.targetIds.filter(imageId => !earlier?.restored.has(imageId) && !earlier?.derivedAfter.has(imageId));
    if (ids?.length) journals.get(id)?.settleUnsent(ids.map(ended));
  };
  // Work a halted session had not sent must not resume after a reload.
  const unsubscribeHalt = subscribeGridSessionInvalidation(() => {
    for (const id of [...journals.keys()]) settleUnsent(id, imageId => ({ imageId, state: "not-started", result: { outcome: "blocked", reason: "reload-required" } }));
  });
  const store = createStore<{
    connected: boolean;
    latestSingle: (imageId: string, field: string) => MetadataSave | undefined;
    hasPendingField: (imageId: string, field: string) => boolean;
    hasPendingFields: (imageIds: readonly string[], fields: readonly string[]) => boolean;
    pendingFieldIds: (imageId: string, field: string) => Iterable<number>;
    /** Unfinished edits for one image field and the latest of them. */
    pendingEdit: (imageId: string, field: string) => { count: number; latest?: { id: number; intent: MetadataIntent; origin?: "details-scalar" | "user" | "upload" } };
    saves: ReadonlyMap<number, MetadataSave>;
    retries: ReadonlyMap<string, RetryNeed>;
    retryNeeds: () => RetryNeed[];
    /** Every image a recorded batch issue still names, while this page holds it; undefined after a reload. */
    issueImageIds: (entryId: string) => string[] | undefined;
    /** Those of them refused because their syndication lease changed. */
    issueLeaseChangedIds: (entryId: string) => string[] | undefined;
    /** Repeats one image's unconfirmed edit as a new explicit edit; undefined while unavailable or when the need is not safe to repeat. */
    retry: (saveId: number, imageId: string) => number | undefined;
    dismissRetry: (saveId: number, imageId: string) => void;
    /** Reopens retry needs recorded before a reload, under synthetic ids that cannot collide with this page's saves. */
    restoreActivity: (entries: readonly ActivityEntry[]) => void;
    derivedOwners: ReadonlyMap<string, number>;
    formRightsSaves: ReadonlyMap<string, { id: number; revision: number; superseded?: boolean }>;
    formLeaseSaves: ReadonlyMap<string, { id: number; revision: number }>;
    trackFormLease: (imageId: string, id: number, revision: number) => void;
    trackFormRights: (imageId: string, id: number, revision: number) => void;
    panelSaves: readonly { id: number; targetKey: string; returnFocus?: WeakRef<HTMLElement> }[];
    arrowSaves: ReadonlyMap<string, number>;
    removedPills: ReadonlyMap<string, readonly string[]>;
    submitArrow: (intent: MetadataIntent, key: string) => void;
    submit: (intent: MetadataIntent, newRevision?: boolean | number, pillSource?: string, origin?: "details-scalar" | "user" | "upload", liveOnly?: true) => number | undefined;
    /** Continues a save recorded before a reload; `journal` is undefined when another tab owns it. */
    resumeWork: (record: JournalRecord, journal: WorkJournal | undefined) => void;
    schedule: (imageId: string, fieldId: string) => void;
    flush: (imageId: string, fieldId: string, expectedRevision?: number) => void;
    pause: (imageId: string, fieldId: string) => void;
    stop: (id: number) => void;
    dispose: () => void;
  }>((set, get) => ({
    connected: Boolean(execute && observation), saves: new Map(), retries: new Map(), derivedOwners: new Map(), panelSaves: [], arrowSaves: new Map(),
    formRightsSaves: new Map(), formLeaseSaves: new Map(), removedPills: new Map(),
    retryNeeds: () => [...get().retries.values()],
    issueImageIds(entryId) {
      const issue = batchIssues.get(entryId);
      return issue && [...issue.rejected, ...issue.unsent, ...issue.uncertain];
    },
    issueLeaseChangedIds(entryId) {
      const issue = batchIssues.get(entryId);
      return issue && [...issue.leaseChanged];
    },
    retry(saveId, imageId) {
      const need = get().retries.get(`${saveId}\0${imageId}`);
      if (!need?.safe || Date.now() < need.availableAt) return;
      const id = get().submit({ ...need.intent, targetIds: [imageId] }, false, undefined, "user");
      if (id !== undefined) retrySaves.add(id);
      return id;
    },
    dismissRetry(saveId, imageId) { closeRetries(need => need.saveId === saveId && need.imageId === imageId); },
    restoreActivity(entries) {
      const added = new Map<string, RetryNeed>();
      for (const entry of entries) {
        if (entry.kind === "batch-issue") { restoreBatchIssue(entry); continue; }
        const payload = entry.kind === "retry" && entry.restorable !== false ? retryPayload.safeParse(entry.payload) : undefined;
        if (!payload?.success || entry.imageIds.length !== 1) continue;
        // An earlier build recorded index lag as a problem; Grid had acknowledged the write, so it never was one.
        if (payload.data.reason === "not-visible") { activity.getState().resolveIssue(entry.id); continue; }
        const intent = payload.data.intent as unknown as MetadataIntent;
        const need: RetryNeed = { saveId: --restoredId, imageId: entry.imageIds[0], fieldId: payload.data.fieldId, intent,
          reason: payload.data.reason, safe: safeToRepeat(intent), availableAt: payload.data.availableAt };
        // A stored need never outlives an edit of the same field made since this page loaded.
        if (retryEntryId(need) !== entry.id || keysFor(intent).some(wasEditedSinceLoad)) { restoredId++; continue; }
        if ([...get().retries.values(), ...added.values()].some(open => retryEntryId(open) === entry.id)) { restoredId++; continue; }
        added.set(`${need.saveId}\0${need.imageId}`, need);
      }
      if (added.size) set(state => ({ retries: new Map([...state.retries, ...added]) }));
    },
    trackFormLease(imageId, id, revision) { set(state => ({ formLeaseSaves: new Map(state.formLeaseSaves).set(imageId, { id, revision }) })); },
    trackFormRights(imageId, id, revision) { set(state => ({ formRightsSaves: new Map(state.formRightsSaves).set(imageId, { id, revision }) })); },
    latestSingle: (imageId, field) => get().saves.get(latestSingle.get(keyFor(imageId, field)) ?? -1),
    pendingFieldIds: (imageId, field) => pendingByField.get(keyFor(imageId, field)) ?? [],
    pendingEdit: (imageId, field) => {
      let count = 0;
      let latest: MetadataSave | undefined;
      for (const owner of pendingByField.get(keyFor(imageId, field)) ?? []) {
        const save = get().saves.get(owner);
        if (!save || save.state === "finished") continue;
        count++;
        if (!latest || save.id > latest.id) latest = save;
      }
      return latest ? { count, latest: { id: latest.id, intent: latest.intent, origin: origins.get(latest.id) } } : { count };
    },
    hasPendingField: (imageId, field) => {
      const owners = pendingByField.get(keyFor(imageId, field));
      if (owners) for (const owner of owners) if (get().saves.get(owner)?.state !== "finished") return true;
      return false;
    },
    hasPendingFields: (imageIds, fields) => {
      for (const field of fields) {
        const pendingImages = pendingImagesByField.get(field);
        if (!pendingImages?.size) continue;
        if (pendingImages.size >= imageIds.length) {
          for (const imageId of imageIds) if (pendingImages.has(imageId) && get().hasPendingField(imageId, field)) return true;
        } else {
          let wanted = selectedIdSets.get(imageIds);
          if (!wanted) selectedIdSets.set(imageIds, wanted = new Set(imageIds));
          for (const imageId of pendingImages) if (wanted.has(imageId) && get().hasPendingField(imageId, field)) return true;
        }
      }
      return false;
    },
    submitArrow(intent, key) {
      const id = get().submit(intent, false, undefined, "user");
      const captured = get().removedPills.get(key);
      if (id !== undefined && captured && get().saves.get(id)?.state !== "finished") pillApplications.set(id, { key, captured });
      if (id !== undefined) set({ arrowSaves: new Map(get().arrowSaves).set(key, id) });
    },
    resumeWork(record, journal) {
      const payload = record.payload as { intent?: MetadataIntent; origin?: "details-scalar" | "user" | "upload"; v?: number } | null;
      const intent = payload?.intent;
      // Records written before the supersede rewrite are discarded, never resumed.
      if (payload?.v !== METADATA_JOURNAL_VERSION || !execute || !observation || disposed || !intent || !Array.isArray(intent.targetIds) || !intent.targetIds.length) {
        journal?.close();
        if (journal || !locksPresent()) recordDiscard(record, undefined, activity);
        return;
      }
      if (!journal) {
        // Another tab holding the work owns its outcome; without Web Locks nobody does, so the work may have landed unobserved.
        if (!locksPresent()) recordDiscard(record, undefined, activity);
        const id = ++nextId;
        set({ saves: new Map(get().saves).set(id, { id, intent, state: "finished", items: [], excluded: 0, message: "Not continued here: another tab is completing this save" }) });
        return;
      }
      const { restored, derivedAfter, reasserts } = restoreJournalItems(record, intent.targetIds);
      // An edit made since the reload beats older recorded work on the same field, even when the values differ.
      for (const imageId of intent.targetIds) {
        if (restored.has(imageId) || derivedAfter.has(imageId) || !keysFor({ ...intent, targetIds: [imageId] }).some(wasEditedSinceLoad)) continue;
        const item = { imageId, state: "stopped" as const, observation: "unavailable" as const };
        restored.set(imageId, item);
        journal.set(imageId, { s: "done", final: item });
      }
      resuming = { journal, items: record.items, restored, derivedAfter, reasserts };
      let id: number | undefined;
      try { id = get().submit(intent, true, undefined, payload.origin); } finally { resuming = undefined; }
      // A save refused at admission is finished; its record must not run on a later reload.
      if (id === undefined || !journals.has(id)) { journal.close(); recordDiscard(record, undefined, activity); return; }
      // Items the record shows as sent take the last checkpoint as their send time, an upper bound, so the retry window errs late and never early.
      for (const [imageId, item] of restored) if (item.state === "unknown" || item.state === "accepted-awaiting-visibility") sentAt.set(`${id}\0${imageId}`, record.checkpointAt ?? record.createdAt);
      // A reload between the derived write and its re-assert: send the re-assert now, once.
      for (const [imageId, item] of restored) if (item.result?.outcome === "acknowledged" && item.result.metadataFromRights === "acknowledged") derivedWritten(id, imageId);
      // The restored selection's panel shows the resumed save's progress, as before the reload.
      if (id !== undefined && intent.targetIds.length > 1) set(state => ({ panelSaves: [{ id: id!, targetKey: labelTargetKey(intent.targetIds) }, ...state.panelSaves] }));
    },
    submit(input, newRevision = false, pillSource, origin, liveOnly) {
      if (!execute || !observation || disposed || !input.targetIds.length) return;
      const resumed = resuming;
      const targetIds = [...new Set(input.targetIds)];
      const intent: MetadataIntent = input.fieldId === "leases" ? { ...input, targetIds, value: structuredClone(input.value) } : input.fieldId === "usageRights_category" ? { ...input, targetIds, value: { ...input.value } } : input.fieldId === "labels" ? { ...input, targetIds, value: Array.isArray(input.value) ? [...input.value] : input.value }
        : input.fieldId === "archived" ? { ...input, targetIds } : input.fieldId === "collections" ? { ...input, targetIds, value: [...input.value] } : input.fieldId === "photoshoot" ? { ...input, targetIds, value: input.value.trim() }
        : { ...input, targetIds, value: typeof input.value === "string" ? input.value : Array.isArray(input.value) ? [...input.value] : { ...input.value } };
      if (!newRevision) {
        const targets = new Set(targetIds);
        const latest = [...get().saves.values()].findLast(save => !stopped.has(save.id) && save.intent.fieldId === intent.fieldId
          && save.intent.targetIds.some(id => targets.has(id)));
        if (latest && latest.state !== "finished" && JSON.stringify(latest.intent) === JSON.stringify(intent)) {
          if (!resumed) captureReassert(intent, targetIds, latest.id);
          return latest.id;
        }
      }
      const id = ++nextId;
      const sequence = nextEditSequence();
      const draftRevision = typeof newRevision === "number" ? newRevision : undefined;
      if (targetIds.length === 1) for (const key of keysFor(intent)) latestSingle.set(key, id);
      if ((intent.fieldId === "photoshoot" || intent.fieldId === "archived") && targetIds.length > SELECTION_CAP) {
        set({ saves: new Map(get().saves).set(id, { id, intent, sequence, state: "finished", items: [], excluded: 0,
          message: `Not saved: select at most ${SELECTION_CAP.toLocaleString()} images.` }) });
        return id;
      }
      const release = watchQueuedLabelTargets(intent.targetIds);
      if (!release) {
        set({ saves: new Map(get().saves).set(id, { id, intent, sequence, draftRevision, state: "finished", items: [], excluded: 0,
          message: TOO_MANY_EDITS }) });
        return id;
      }
      const pairs = pairsFor(intent);
      const family = laneFamily(intent);
      if (origin) origins.set(id, origin);
      // A resumed derived-only write was sent before the reload, so a later Rights edit does not supersede it.
      if (resumed?.derivedAfter.size) sentImages.set(id, new Set(resumed.derivedAfter.keys()));
      if (intent.fieldId === "usageRights_category" && ["publisher-photography", "publisher-illustration"].includes(intent.value.category)) {
        for (const imageId of targetIds) for (const field of publisherFields) pairs.push([imageId, field]);
      }
      const keys = pairs.map(([imageId, field]) => keyFor(imageId, field));
      for (const key of keys) lastSaveFor.set(key, id);
      // A later explicit edit of the field wins: no retry is offered for an earlier one.
      closeRetries(need => keysFor({ ...need.intent, targetIds: [need.imageId] }).some(key => keys.includes(key)));
      if (isPublisherRights(intent)) {
        for (const imageId of targetIds) (rightsOfImage.get(imageId) ?? rightsOfImage.set(imageId, new Set()).get(imageId)!).add(id);
        // Recorded edits that the user has since overtaken after a reload are dropped.
        if (resumed?.reasserts.size) {
          for (const [imageId, edits] of resumed.reasserts) {
            const live = Object.entries(edits).filter(([field]) => !wasEditedSinceLoad(keyFor(imageId, field)));
            if (!live.length) continue;
            const window = reassertWindows.get(imageId) ?? reassertWindows.set(imageId, { edits: new Map(), marked: new Set() }).get(imageId)!;
            for (const [field, edit] of live) window.edits.set(field, { intent: edit as MetadataIntent });
            window.marked.add(id);
          }
        }
      }
      pairs.forEach(([imageId, field], index) => {
        const key = keys[index];
        const owners = pendingByField.get(key) ?? new Set<number>();
        owners.add(id); pendingByField.set(key, owners);
        let images = pendingImagesByField.get(field);
        if (!images) pendingImagesByField.set(field, images = new Set());
        images.add(imageId);
        if (!resumed) noteEditedSinceLoad(key);
      });
      reservations.set(id, () => {
        pillSources.delete(id); pillApplications.delete(id); origins.delete(id);
        publisherRefusals.delete(id);
        if (isPublisherRights(intent)) for (const imageId of targetIds) rightsSettled(id, imageId);
        const promotedList = promotedLanes.get(id);
        if (promotedList) { for (const [imageId, lane] of promotedList) scheduler.unpromote(imageId, lane); promotedLanes.delete(id); }
        if (family) for (const imageId of targetIds) {
          const key = laneKey(imageId, family);
          const left = (pendingByLane.get(key) ?? 1) - 1;
          if (left) pendingByLane.set(key, left); else pendingByLane.delete(key);
        }
        pairs.forEach(([imageId, field], index) => {
          const key = keys[index];
          const owners = pendingByField.get(key);
          owners?.delete(id);
          if (!owners?.size) {
            pendingByField.delete(key);
            const images = pendingImagesByField.get(field);
            images?.delete(imageId);
            if (!images?.size) pendingImagesByField.delete(field);
          }
        });
        release();
      });
      if (pillSource) pillSources.set(id, pillSource);
      if (!resumed) captureReassert(intent, targetIds, id);
      if (get().derivedOwners.size) {
        const keys = intent.fieldId === "usageRights_category" ? publisherFields : [intent.fieldId];
        const affected = targetIds.flatMap(imageId => keys.map(field => keyFor(imageId, field))).filter(key => get().derivedOwners.has(key));
        if (affected.length) { const owners = new Map(get().derivedOwners); affected.forEach(key => owners.delete(key)); set({ derivedOwners: owners }); }
      }
      pending.push(id);
      if (!resumed) supersedeEarlier(id, intent);
      journals.set(id, createItemJournal(resumed?.journal ?? openJournal("metadata", { intent, origin, liveOnly, v: METADATA_JOURNAL_VERSION }, targetIds, { onAbandon: info => recordAbandonment(info, activity) }), resumed?.items, intent.fieldId));
      if (resumed) resumes.set(id, resumed);
      // Metadata saves preflight-read their targets after admission, so an early fresh release is safe for them.
      gates.set(id, gate.reserve(resumed ? targetIds.filter(imageId => !resumed.restored.has(imageId)) : targetIds, familyOf(intent), true, gateKeys(intent)));
      if (origin && origin !== "upload" && targetIds.length === 1) {
        userSingles.add(intent);
        // Queued bulk work on this image's lane, or on the lane it is ordered against, must run first, so it jumps the queue.
        const lanes = family ? (family === "metadata" || family === "metadata:publisher" ? ["metadata", "metadata:publisher"] : [family]) : [];
        const promoted = lanes.filter(lane => pendingByLane.get(laneKey(targetIds[0], lane)));
        for (const lane of promoted) scheduler.promote(targetIds[0], lane);
        if (promoted.length) promotedLanes.set(id, promoted.map(lane => [targetIds[0], lane]));
      }
      if (family) for (const imageId of targetIds) pendingByLane.set(laneKey(imageId, family), (pendingByLane.get(laneKey(imageId, family)) ?? 0) + 1);
      if (origin === "details-scalar" && targetIds.length === 1 && scalarFields.has(intent.fieldId)) detailsSingles.add(intent);
      set({ saves: new Map(get().saves).set(id, { id, intent, sequence, draftRevision, state: "queued", items: [], excluded: 0 }) });
      if (userSingles.has(intent)) pump();
      else queueMicrotask(pump);
      return id;
    },
    pause(imageId, fieldId) {
      const key = keyFor(imageId, fieldId);
      clearTimeout(timers.get(key));
      timers.delete(key);
    },
    schedule(imageId, fieldId) {
      get().pause(imageId, fieldId);
      const key = keyFor(imageId, fieldId);
      if (get().connected && fieldId !== "photoshoot") timers.set(key, setTimeout(() => get().flush(imageId, fieldId), 600));
    },
    flush(imageId, fieldId, expectedRevision) {
      const key = keyFor(imageId, fieldId);
      const draft = useMetadataDrafts.getState().drafts.get(imageId)?.get(fieldId);
      if (expectedRevision !== undefined && draft?.revision !== expectedRevision) return;
      get().pause(imageId, fieldId);
      if (!draft) return;
      if (submittedDrafts.get(key) === draft.revision) {
        if (draft.saveDeferred) useMetadataDrafts.getState().setSaveDeferred(imageId, fieldId, draft.revision, false);
        return;
      }
      const intent = metadataIntent(fieldId, "overwrite", draft.dateInstant ?? draft.value, [imageId]);
      if (!intent) return;
      for (const [id, captured] of capturedDrafts) {
        const save = get().saves.get(id);
        const unsent = save?.state === "queued" || save?.state === "saving" && save.items.every(item => item.state === "queued");
        if (captured.imageId === imageId && captured.fieldId === fieldId && unsent) get().stop(id);
      }
      const id = get().submit(intent, draft.revision, undefined, "user");
      if (id !== undefined) {
        capturedDrafts.set(id, { imageId, fieldId, revision: draft.revision });
        submittedDrafts.set(key, draft.revision);
        if (draft.saveDeferred) useMetadataDrafts.getState().setSaveDeferred(imageId, fieldId, draft.revision, false);
      }
    },
    stop(id) {
      stopped.add(id);
      dropStoppedReasserts(id);
      if (detailsPreflight?.id === id) detailsPreflight.controller.abort();
      for (const operation of running.get(id) ?? []) operation.stopTargets(get().saves.get(id)!.intent.targetIds);
      if (get().saves.get(id)?.state === "queued") {
        gates.get(id)?.release();
        reservations.get(id)?.(); reservations.delete(id);
        capturedDrafts.delete(id);
        closeJournal(id);
        const { intent } = get().saves.get(id)!;
        update(id, { state: "finished", message: "Stopped. Not saved.", ...(usesGroupedReceipt(intent) && { items: intent.targetIds.map(imageId => ({ imageId, state: "stopped" as const })) }) });
      } else settleUnsent(id, imageId => ({ imageId, state: "stopped" }));
    },
    dispose() {
      disposed = true;
      unsubscribeHalt();
      batchIssues.clear(); batchIssuesByScope.clear(); confirmedAt.clear();
      detailsPreflight?.controller.abort();
      for (const timer of timers.values()) clearTimeout(timer);
      for (const operation of new Set([...running.values()].flatMap(operations => [...operations]))) { operation.stopRemaining(); operation.cancelObservation(); }
      for (const release of reservations.values()) release();
      reservations.clear();
      for (const reservation of gates.values()) reservation.release();
      for (const id of [...journals.keys()]) closeJournal(id);
    },
  }));
  function replaces(next: MetadataIntent, earlier: MetadataIntent): boolean {
    // A Location write replaces another only if it covers every component of the earlier one.
    if (next.fieldId === "location" && earlier.fieldId === "location") return typeof next.value === "object" && typeof earlier.value === "object"
      && Object.keys(earlier.value).every(component => component in (next.value as object));
    if (next.fieldId === "labels" || earlier.fieldId === "labels") {
      const one = (value: unknown) => typeof value === "string" ? value : Array.isArray(value) && value.length === 1 ? String(value[0]) : undefined;
      const flip = (next.action === "add" && earlier.action === "remove") || (next.action === "remove" && earlier.action === "add");
      return next.fieldId === earlier.fieldId && flip && one(next.value) !== undefined && one(next.value) === one(earlier.value);
    }
    return next.action === "overwrite" && next.fieldId !== "leases" && next.fieldId !== "collections";
  }

  /** A later explicit overwrite replaces earlier items for the same image field that have not been sent; sent writes are untouched. */
  function supersedeEarlier(id: number, intent: MetadataIntent) {
    const stops = new Map<number, string[]>();
    for (const [imageId, field] of pairsFor(intent)) {
      for (const ownerId of [...pendingByField.get(keyFor(imageId, field)) ?? []]) {
        const owner = ownerId < id ? store.getState().saves.get(ownerId) : undefined;
        if (!owner || owner.state === "finished" || stopped.has(ownerId) || sentImages.get(ownerId)?.has(imageId) || superseded.get(ownerId)?.has(imageId)) continue;
        if (resumes.get(ownerId)?.restored.has(imageId)) continue;
        if (!replaces(intent, owner.intent) || !pairsFor({ ...owner.intent, targetIds: [imageId] }).some(([, ownField]) => ownField === field)) continue;
        (superseded.get(ownerId) ?? superseded.set(ownerId, new Set()).get(ownerId)!).add(imageId);
        (stops.get(ownerId) ?? stops.set(ownerId, []).get(ownerId)!).push(imageId);
        const owners = pendingByField.get(keyFor(imageId, field));
        owners?.delete(ownerId);
        if (!owners?.size) {
          pendingByField.delete(keyFor(imageId, field));
          const images = pendingImagesByField.get(field);
          images?.delete(imageId);
          if (!images?.size) pendingImagesByField.delete(field);
        }
        gates.get(ownerId)?.release([imageId]);
      }
    }
    for (const [ownerId, imageIds] of stops) {
      // Journalled as superseded before the scheduler's stop hook records a plain stop.
      journals.get(ownerId)?.settleUnsent(imageIds.map(imageId => ({ imageId, state: "stopped" as const, observation: "superseded" as const })));
      for (const operation of running.get(ownerId) ?? []) operation.stopTargets(imageIds);
    }
  }

  /** Remembers a manual edit of a field a pending publisher-category Rights save will derive, to set it once more after the last derived write that runs. */
  function captureReassert(intent: MetadataIntent, targetIds: readonly string[], saveId: number) {
    if (!isPublisherEdit(intent)) return;
    const recorded = new Set<string>();
    for (const imageId of targetIds) {
      if (!rightsOfImage.get(imageId)?.size) continue;
      const window = reassertWindows.get(imageId) ?? reassertWindows.set(imageId, { edits: new Map(), marked: new Set() }).get(imageId)!;
      if (window.edits.get(intent.fieldId)?.saveId === saveId) continue;
      window.edits.set(intent.fieldId, { intent: { ...intent, targetIds: [imageId] }, saveId, refusal: publisherRefusals.get(saveId)?.get(imageId) });
      recorded.add(imageId);
    }
    writeMarkers(recorded);
  }

  /** Mirrors non-refused edits into Rights journals, clearing any older markers for refused edits. */
  function writeMarkers(imageIds: Iterable<string>) {
    const entries = new Map<number, [string, Record<string, unknown> | undefined][]>();
    for (const imageId of imageIds) {
      const window = reassertWindows.get(imageId);
      if (!window) continue;
      const edits = [...window.edits].filter(([, edit]) => !edit.refusal);
      const record = edits.length ? Object.fromEntries(edits.map(([field, edit]) => [field, edit.intent])) : undefined;
      const activeRights = rightsOfImage.get(imageId);
      for (const rightsId of activeRights ?? []) {
        (entries.get(rightsId) ?? entries.set(rightsId, []).get(rightsId)!).push([imageId, record]);
        window.marked.add(rightsId);
      }
      if (edits.length !== window.edits.size) {
        const refused = new Set([...window.edits].filter(([, edit]) => edit.refusal).map(([field]) => field));
        for (const rightsId of window.marked) {
          if (!activeRights?.has(rightsId)) journals.get(rightsId)?.removeReasserts(imageId, refused);
        }
      }
    }
    for (const [rightsId, rows] of entries) journals.get(rightsId)?.reasserts(rows);
  }

  function endWindow(imageId: string): boolean {
    const window = reassertWindows.get(imageId);
    if (!window) return true;
    reassertWindows.delete(imageId);
    let cleared = true;
    for (const rightsId of window.marked) if (journals.get(rightsId)?.reasserts([[imageId, undefined]]) === false) cleared = false;
    return cleared;
  }

  /** A stopped edit that was never sent must not come back, now or after a reload; one already written still is set again. */
  function dropStoppedReasserts(saveId: number) {
    const changed: string[] = [];
    for (const [imageId, window] of reassertWindows) {
      for (const [field, edit] of window.edits) {
        if (edit.saveId === saveId && !sentImages.get(saveId)?.has(imageId)) { window.edits.delete(field); changed.push(imageId); }
      }
    }
    writeMarkers(changed.filter(imageId => reassertWindows.get(imageId)?.edits.size));
    for (const imageId of changed) if (!reassertWindows.get(imageId)?.edits.size) endWindow(imageId);
  }

  function recordPublisherRefusal(save: MetadataSave, item: MetadataEditItem) {
    if (disposed) return;
    const refusal = item.state === "rejected" || item.result?.outcome === "rejected" ? "rejected"
      : item.result?.outcome === "blocked" && !sentImages.get(save.id)?.has(item.imageId) ? "blocked" : undefined;
    if (!refusal || !isPublisherEdit(save.intent)) return;
    const refusals = publisherRefusals.get(save.id) ?? publisherRefusals.set(save.id, new Map()).get(save.id)!;
    refusals.set(item.imageId, refusal);
    const captured = reassertWindows.get(item.imageId)?.edits.get(save.intent.fieldId);
    if (captured?.saveId !== save.id || captured.refusal === refusal) return;
    captured.refusal = refusal;
    writeMarkers([item.imageId]);
  }

  /** The original manual write is set again unless it was refused or never sent; an acknowledged, uncertain or still-live one is. */
  function reassertable({ saveId, refusal }: ReassertEdit, imageId: string) {
    if (refusal) return false;
    if (saveId === undefined) return true;
    if (sentImages.get(saveId)?.has(imageId)) return true;
    const save = store.getState().saves.get(saveId);
    return !(save?.state === "finished" || superseded.get(saveId)?.has(imageId));
  }

  /** The Rights save's derived write was acknowledged: its edits are set again unless a later Rights save will overwrite them once more. */
  function derivedWritten(rightsId: number, imageId: string) {
    const flag = `${rightsId}\0${imageId}`;
    if (derivedDone.has(flag)) return;
    derivedDone.add(flag);
    const active = rightsOfImage.get(imageId);
    active?.delete(rightsId);
    const window = reassertWindows.get(imageId);
    if (!window) return;
    if (active?.size) { for (const edit of window.edits.values()) edit.overwritten = true; return; }
    reassert(imageId, rightsId, false);
  }

  /** A Rights save has finished with this image; if it was the last and an earlier derived write ran, the edits are set again now. */
  function rightsSettled(rightsId: number, imageId: string) {
    derivedDone.delete(`${rightsId}\0${imageId}`);
    const active = rightsOfImage.get(imageId);
    active?.delete(rightsId);
    if (active?.size) return;
    rightsOfImage.delete(imageId);
    reassert(imageId, rightsId, true);
  }

  /** One new write per edited field, after the derived write that overwrote it: a fresh reread and merge, never a resend of the first write. */
  function reassert(imageId: string, rightsId: number, onlyOverwritten: boolean) {
    const window = reassertWindows.get(imageId);
    if (!window) return;
    const due = [...window.edits.values()].filter(edit => !(onlyOverwritten && !edit.overwritten) && reassertable(edit, imageId));
    // The markers are committed away before the follow-up is sent, so a crash loses a re-assert rather than repeating one; a marker that cannot be cleared vetoes it.
    if (!endWindow(imageId)) return;
    for (const edit of due) store.getState().submit(edit.intent, true, undefined, "user");
    if (due.length) update(rightsId, { reapplied: (store.getState().saves.get(rightsId)?.reapplied ?? 0) + 1 });
  }


  function closeRetries(matches: (need: RetryNeed) => boolean) {
    const open = store.getState().retries;
    if (!open.size) return;
    const closing = [...open.values()].filter(matches);
    if (!closing.length) return;
    store.setState({ retries: new Map([...open].filter(([, need]) => !closing.includes(need))) });
    for (const need of closing) activity.getState().resolveIssue(retryEntryId(need));
  }

  /** Opens a retry need for each sent item of a finished save that is not confirmed, unless a later edit of that field exists. */
  function recordRetries(saveId: number) {
    const save = store.getState().saves.get(saveId);
    if (!save || save.state !== "finished") return;
    const { intent } = save;
    const safe = safeToRepeat(intent);
    const added = new Map<string, RetryNeed>();
    for (const item of save.items) {
      const derivedUnknown = item.result?.outcome === "acknowledged" && item.result.metadataFromRights === "unknown";
      const sent = item.state === "unknown" || item.state === "accepted-awaiting-visibility";
      if (!sent || item.observation === "superseded" || item.observation === "observed" && !derivedUnknown || isSavedUnseen(item)) continue;
      const own = { ...intent, targetIds: [item.imageId] };
      if (keysFor(own).some(key => (lastSaveFor.get(key) ?? 0) > saveId)) continue;
      added.set(`${saveId}\0${item.imageId}`, { saveId, imageId: item.imageId, fieldId: intent.fieldId, intent: own,
        reason: item.state === "unknown" || derivedUnknown ? "uncertain" : "not-visible", safe,
        availableAt: (sentAt.get(`${saveId}\0${item.imageId}`) ?? Date.now()) + BATCH_POLICY.commandTimeoutMs * 2 });
    }
    if (!added.size) return;
    store.setState(state => ({ retries: new Map([...state.retries, ...added]) }));
    // Upload presents its own automatic follow-ups; a second activity entry would name the same edit twice.
    if (origins.get(saveId) === "upload") return;
    // Too many for an entry each: the save's one receipt (recordBatchIssue) names them; the in-memory needs above are unchanged.
    if (added.size > RETRY_ENTRY_MAX) { unconfirmedOverflow.set(saveId, [...added.values()].map(need => need.imageId)); return; }
    for (const need of added.values()) {
      activity.getState().recordIssue({ id: retryEntryId(need), kind: "retry", plane: "metadata", outcomeClass: need.reason, imageIds: [need.imageId],
        sentAt: need.availableAt - BATCH_POLICY.commandTimeoutMs * 2, ...sessionCause(need.reason, need.availableAt - BATCH_POLICY.commandTimeoutMs * 2),
        payload: { fieldId: need.fieldId, intent: need.intent, reason: need.reason, safe: need.safe, availableAt: need.availableAt } });
    }
  }

  /** A finished save that left rejected, never-sent or (for a large save) unconfirmed images becomes one persistent receipt; a few unconfirmed ones are retry entries instead. A lone image is recorded only when the session loss left it unsent, or from the selection panel, an image action or Activity's Retry. */
  function recordBatchIssue(saveId: number) {
    const save = store.getState().saves.get(saveId);
    if (!save || save.state !== "finished" || origins.get(saveId) === "upload") return;
    const { rejected, unsent, derived, leaseChanged, reload, steps } = classifyReceipt(save, stopped.has(saveId), superseded.get(saveId));
    const uncertain = unconfirmedOverflow.get(saveId) ?? [];
    unconfirmedOverflow.delete(saveId);
    if (!rejected.length && !unsent.length && !uncertain.length && !save.excluded) return;
    // A lone image is field-local, except for saves from the selection panel, an image action or Activity's Retry, which have no field to carry the signal.
    if (save.intent.targetIds.length < 2 && !reload && !retrySaves.has(saveId) && !store.getState().panelSaves.some(entry => entry.id === saveId)) return;
    const createdAt = Date.now();
    const id = `batch:${createdAt.toString(36)}:${saveId}`;
    const scopes = scopeKeys(save.intent);
    for (const knownId of [...batchIssues.keys()]) if (!activity.getState().entries.has(knownId)) forgetBatchIssue(knownId);
    const sequence = save.sequence ?? saveId;
    // Only scopes a newer save confirmed for that image are answered; a newer failed or different edit hides nothing.
    const labelState = new Map<string, ReadonlySet<string>>();
    if (save.intent.fieldId === "labels" && save.intent.action === "add") {
      for (const { imageId, result } of save.items) {
        if (result?.outcome === "partial" && !result.labelSteps.uncertain && result.expected.labels) {
          labelState.set(imageId, new Set(result.expected.labels));
        }
      }
    }
    const issue: BatchIssue = { rejected: new Set(rejected), unsent: new Set(unsent), uncertain: new Set(uncertain), derived: new Set(derived), leaseChanged: new Set(leaseChanged), ...(steps && { steps }), open: new Map(), excluded: save.excluded,
      total: save.intent.targetIds.length, createdAt, sequence, fieldId: save.intent.fieldId, action: save.intent.action,
      ...(reload && { cause: "session-lost" as const, ...(getLastGridSessionLoss() && { lostAt: getLastGridSessionLoss()!.lostAt }) }) };
    for (const imageId of [...rejected, ...unsent, ...uncertain]) {
      const current = labelState.get(imageId);
      const required = current ? scopes.filter(scope => {
        const [, action, label] = JSON.parse(scope) as [string, string, string];
        return current.has(label) !== (action === "add");
      }) : scopes;
      const open = required.filter(scope => (confirmedAt.get(`${scope}\0${imageId}`) ?? 0) <= sequence);
      if (open.length < required.length) issue.steps = undefined;
      if (open.length) issue.open.set(imageId, new Set(open)); else dropFromIssue(issue, imageId);
    }
    if (!issue.rejected.size && !issue.unsent.size && !issue.uncertain.size && !issue.excluded) return;
    indexBatchIssue(id, issue, scopes);
    writeBatchIssue(id);
  }

  function indexBatchIssue(id: string, issue: BatchIssue, scopes: readonly string[]) {
    batchIssues.set(id, issue);
    for (const scope of scopes) (batchIssuesByScope.get(scope) ?? batchIssuesByScope.set(scope, new Set()).get(scope)!).add(id);
  }

  function restoreBatchIssue(entry: ActivityEntry) {
    if (entry.plane !== "metadata" || entry.restorable === false || batchIssues.has(entry.id) || !activity.getState().entries.has(entry.id)) return;
    const payload = entry.payload as Partial<Pick<BatchIssue, "fieldId" | "action" | "total" | "excluded"> & { derived: number; rejected: number; notSent: number; uncertain: number }> | undefined;
    if (typeof payload?.fieldId !== "string" || !payload.fieldId.startsWith("metadata_") || payload.action !== "overwrite" ||
        payload.derived !== 0 || payload.excluded !== 0 || typeof payload.total !== "number" || !Number.isSafeInteger(payload.total) || payload.total < entry.count) return;
    const ids = new Set(entry.imageIds);
    if (!ids.size || ids.size !== entry.count || ids.size !== entry.imageIds.length) return;
    const { rejected, notSent, uncertain } = payload;
    if (!((rejected === ids.size && notSent === 0 && uncertain === 0) ||
        (notSent === ids.size && rejected === 0 && uncertain === 0) || (uncertain === ids.size && rejected === 0 && notSent === 0))) return;
    const scope = JSON.stringify([payload.fieldId]);
    const open = new Map<string, Set<string>>();
    for (const imageId of ids) if (!confirmedAt.has(`${scope}\0${imageId}`)) open.set(imageId, new Set([scope]));
    const remaining = () => new Set(open.keys());
    indexBatchIssue(entry.id, { fieldId: payload.fieldId, action: payload.action, total: payload.total, excluded: 0, derived: new Set(), leaseChanged: new Set(),
      rejected: rejected ? remaining() : new Set(), unsent: notSent ? remaining() : new Set(), uncertain: uncertain ? remaining() : new Set(),
      open, sequence: 0, createdAt: entry.createdAt, ...(entry.cause === "session-lost" && { cause: entry.cause, lostAt: entry.lostAt }) }, [scope]);
    if (open.size !== ids.size) writeBatchIssue(entry.id);
  }

  function dropFromIssue(issue: BatchIssue, imageId: string) {
    issue.derived.delete(imageId);
    issue.leaseChanged.delete(imageId);
    return issue.rejected.delete(imageId) || issue.unsent.delete(imageId) || issue.uncertain.delete(imageId);
  }

  function forgetBatchIssue(id: string) {
    batchIssues.delete(id);
    for (const [scope, ids] of batchIssuesByScope) if (ids.delete(id) && !ids.size) batchIssuesByScope.delete(scope);
  }

  /** Rewrites one batch receipt from the images still unresolved; with none left the receipt is resolved. Excluded images are only a count, so a receipt left with just those clears by dismissal or expiry. */
  function writeBatchIssue(id: string) {
    const issue = batchIssues.get(id);
    if (!issue) return;
    const { rejected, unsent, uncertain, derived, leaseChanged, steps, excluded, total, createdAt, cause, lostAt, fieldId, action } = issue;
    const count = rejected.size + unsent.size + uncertain.size + excluded;
    if (!count) { activity.getState().resolveIssue(id); forgetBatchIssue(id); return; }
    const notSaved = rejected.size + unsent.size + excluded;
    const payload = { fieldId, action, rejected: rejected.size, notSent: unsent.size, uncertain: uncertain.size, excluded, total, derived: derived.size, ...(steps && { steps }),
      ...(leaseChanged.size > 0 && { leaseChanged: leaseChanged.size }) };
    // All the changed ids or none: an oversized payload would be dropped whole after a reload.
    const named = { ...payload, leaseChangedIds: [...leaseChanged] };
    activity.getState().recordIssue({ id, kind: "batch-issue", plane: "metadata", createdAt, cause, lostAt,
      outcomeClass: !notSaved ? "uncertain" : uncertain.size || (rejected.size && unsent.size) || (excluded && rejected.size) ? "partial" : rejected.size && !unsent.size && !excluded ? "rejected" : "not-sent",
      imageIds: [...rejected, ...unsent, ...uncertain], count,
      payload: leaseChanged.size > 0 && JSON.stringify(named).length <= ACTIVITY_MAX_PAYLOAD ? named : payload });
  }

  /** A later confirmed save clears the images it confirmed, for the scopes it covers, from earlier receipts. */
  function resolveBatchIssues(saveId: number) {
    const save = store.getState().saves.get(saveId);
    if (!save || save.state !== "finished") return;
    const confirmed = save.items.filter(item => !derivedFailed(item) && (item.observation === "observed" || isSavedUnseen(item)) && (item.state === "accepted-awaiting-visibility" || item.state === "unchanged")).map(item => item.imageId);
    if (!confirmed.length) return;
    const sequence = save.sequence ?? saveId;
    const scopes = scopeKeys(save.intent);
    for (const imageId of confirmed) for (const scope of scopes) {
      const key = `${scope}\0${imageId}`;
      confirmedAt.delete(key);
      confirmedAt.set(key, Math.max(sequence, confirmedAt.get(key) ?? 0));
    }
    while (confirmedAt.size > CONFIRMED_SCOPES_MAX) confirmedAt.delete(confirmedAt.keys().next().value!);
    const candidates = new Set(scopes.flatMap(scope => [...batchIssuesByScope.get(scope) ?? []]));
    for (const id of candidates) {
      const issue = batchIssues.get(id)!;
      if (!activity.getState().entries.has(id)) { forgetBatchIssue(id); continue; }
      if (issue.sequence >= sequence) continue;
      let changed = false;
      for (const imageId of confirmed) {
        const open = issue.open.get(imageId);
        if (!open) continue;
        for (const scope of scopes) {
          if (open.delete(scope)) changed = true;
        }
        if (!open.size) { issue.open.delete(imageId); changed = dropFromIssue(issue, imageId) || changed; }
      }
      if (changed) {
        issue.steps = undefined;
        writeBatchIssue(id);
      }
    }
  }

  function privateHead() {
    while (pending.length && stopped.has(pending[0])) pending.shift();
    return store.getState().saves.get(pending[0]);
  }

  function priorityOf(intent: MetadataIntent): EditPriority {
    if (intent.targetIds.length > 1) return "bulk";
    return userSingles.has(intent) ? "interactive" : "automatic";
  }

  function update(id: number, patch: Partial<MetadataSave>) {
    store.setState(state => ({ saves: new Map(state.saves).set(id, { ...state.saves.get(id)!, ...patch }) }));
  }

  function pump() {
    if (disposed || !execute || !observation) return;
    const groupable = (intent: MetadataIntent, id: number) => !resumes.has(id) && intent.targetIds.length === 1 && intent.fieldId !== "photoshoot" && intent.fieldId !== "archived";
    for (let save = privateHead(); save; save = privateHead()) {
      pending.shift();
      const group = [save];
      const images = new Set(save.intent.targetIds);
      // Singles submitted together share one preflight read; only already-admitted ones, so a group never waits on itself.
      if (groupable(save.intent, save.id) && gates.get(save.id)?.isOpen()) while (pending.length && group.length < BATCH_POLICY.maxTargets) {
        const candidate = store.getState().saves.get(pending[0])!;
        if (stopped.has(candidate.id)) { pending.shift(); continue; }
        const imageId = candidate.intent.targetIds[0];
        if (!groupable(candidate.intent, candidate.id) || images.has(imageId) || priorityOf(candidate.intent) !== priorityOf(save.intent) || !gates.get(candidate.id)?.isOpen()
          || laneFamily(candidate.intent) !== laneFamily(save.intent)) break;
        pending.shift();
        group.push(candidate);
        images.add(imageId);
      }
      void runSave(group);
    }
  }

  function haltReason(items: MetadataReceipt["items"]) {
    if (isGridSessionInvalidated() || items.some(item => item.reloadRequired)) return "reload-required";
    for (const item of items) {
      const reason = sessionStopReason(item.result);
      if (reason) return reason;
    }
  }

  async function runSave(members: MetadataSave[]) {
    if (!execute || !observation) return;
    let group = members;
    const save = group[0];
    const id = save.id;
    const priority = priorityOf(save.intent);
    const groupedAction = usesGroupedReceipt(save.intent);
    // Photoshoot and Library batches go image by image like Kahuna: readable images are sent and the rest reported.
    const perImage = save.intent.fieldId === "photoshoot" || save.intent.fieldId === "archived";
    const boundedProgress = groupedAction || scalarFields.has(save.intent.fieldId) && save.intent.targetIds.length > BATCH_POLICY.maxTargets;
    let settled = { confirmed: 0, observed: 0, unknown: 0, rejected: 0, superseded: 0, reload: false };
    const activeProgress = new Map<ReturnType<typeof createMetadataOperation>, typeof settled>();
    const emptyProgress = () => ({ confirmed: 0, observed: 0, unknown: 0, rejected: 0, superseded: 0, reload: false });
    const countOutcome = (counts: typeof settled, item: MetadataEditItem) => {
      if (item.observation === "observed") {
        counts.observed++;
        if (item.state === "accepted-awaiting-visibility" || item.state === "unchanged") counts.confirmed++;
      }
      if (item.state === "unknown") counts.unknown++;
      if (item.observation === "superseded") counts.superseded++;
      if (item.state === "rejected" || item.result?.outcome === "blocked") counts.rejected++;
      counts.reload ||= Boolean(item.reloadRequired || sessionStopReason(item.result) === "reload-required");
      return counts;
    };
    const progress = new Map<number, { items: MetadataReceipt["items"][number][]; excluded: number }>();
    const windows = new Set<() => void>();
    const chunks = new Set<ReturnType<typeof createMetadataOperation>>();
    const tasks: Promise<void>[] = [];
    let abortRest: { reason?: "unavailable" | "disabled" | "reload-required" } | undefined;
    const abortAfter = (items: MetadataReceipt["items"], blocked: boolean, carried: ReadonlyMap<string, MetadataEditItem> | undefined, self: ReturnType<typeof createMetadataOperation>, early: boolean, isDropped: (imageId: string) => boolean) => {
      if (abortRest) return;
      const own = items.filter(item => !carried?.has(item.imageId));
      const halt = haltReason(own);
      const unsent = halt || blocked || own.some(item => !perImage && item.result?.outcome === "blocked" || !early && item.state === "stopped" && !isDropped(item.imageId));
      if (!unsent) return;
      abortRest = halt ? { reason: halt } : groupedAction ? { reason: "unavailable" } : {};
      for (const other of chunks) if (other !== self) other.stopRemaining();
    };
    const releaseGates = () => { for (const member of group) { gates.get(member.id)?.release(); gates.delete(member.id); } };
    const sessionAtStart = getLastGridSessionLoss();
    const sessionLost = () => isGridSessionInvalidated() || getLastGridSessionLoss() !== sessionAtStart;
    try {
      await Promise.all(group.map(member => gates.get(member.id)?.ready));
      group = group.filter(member => !stopped.has(member.id));
      if (disposed || !group.length) return;
      const detailsTurn = group.length === 1 && detailsSingles.has(save.intent);
      for (const member of group) progress.set(member.id, { items: [], excluded: 0 });
      const owners = new Map(group.flatMap(member => member.intent.targetIds.filter(imageId => !resumes.get(member.id)?.restored.has(imageId)).map(imageId => [imageId, member] as const)));
      const allIds = [...owners.keys()];
      const ownerOf = (imageId: string) => owners.get(imageId) ?? save;
      const dropped = (imageId: string) => { const owner = owners.get(imageId)!.id; return stopped.has(owner) || !!superseded.get(owner)?.has(imageId); };
      let carriedUsed = false;
      const resumed = resumes.get(id);
      const turnObservation = { ...observation, onReadError: sessionReadError,
        readSingleImage: members.length === 1 && !resumed
          ? observation.readSingleImage : undefined };
      const notSent = (ids: readonly string[], reason: "unavailable" | "disabled" | "reload-required") => {
        for (const imageId of ids) {
          const owner = owners.get(imageId)!;
          if (dropped(imageId)) continue;
          const item = { imageId, state: "not-started" as const, result: { outcome: "blocked" as const, reason } };
          recordPublisherRefusal(owner, item);
          progress.get(owner.id)!.items.push(item);
          journals.get(owner.id)?.record([item]);
        }
      };
      store.setState(state => ({ saves: new Map([...state.saves].map(([saveId, value]) => [saveId,
        progress.has(saveId) ? { ...value, state: "saving" as const } : value])) }));
      for (let offset = 0; (offset < allIds.length || offset === 0 && resumed?.restored.size) && !disposed; offset += BATCH_POLICY.maxTargets) {
        // Items from before a reload ride with the first chunk: shown and observed, never sent.
        if (abortRest) { if (abortRest.reason) notSent(allIds.slice(offset), abortRest.reason); break; }
        const carried = offset === 0 ? resumed?.restored : undefined;
        const ids = allIds.slice(offset, offset + BATCH_POLICY.maxTargets).filter(imageId => !dropped(imageId));
        if (!ids.length && !carried?.size) continue;
        if (sessionLost()) { notSent(allIds.slice(offset), "reload-required"); break; }
        const issued = captureImageRead();
        let images: Awaited<ReturnType<typeof observation.readImages>>;
        const timeout = AbortSignal.timeout(BATCH_POLICY.commandTimeoutMs);
        if (detailsTurn) detailsPreflight = { id, controller: new AbortController() };
        // A user's own save reads outside the shared budget so background reads cannot delay it.
        const preflightRead = priority === "interactive" ? unlimitedObservation!.readImages : observation.readImages;
        try { images = ids.length ? await preflightRead([...ids], detailsTurn && detailsPreflight ? AbortSignal.any([timeout, detailsPreflight.controller.signal]) : timeout) : []; }
        catch (error) {
          if (!disposed && !(detailsTurn && stopped.has(id))) notSent(allIds.slice(offset), turnObservation.onReadError(error) || sessionLost() ? "reload-required" : "unavailable");
          break;
        } finally { if (detailsTurn) detailsPreflight = undefined; }
        if (disposed) break;
        if (sessionLost()) { notSent(allIds.slice(offset), "reload-required"); break; }
        const targets = new Map<string, MetadataEditTarget>();
        const overtakingReads = new Map<string, Image | undefined>();
        for (let retry = 0, rereadFailed = false; !disposed && !sessionLost(); retry++) {
          targets.clear();
          const stale = new Set<string>();
          for (let image of images) {
            if (!ids.includes(image.id) || dropped(image.id)) continue;
            let overlay = attachedEnrichment(image);
            ensureImageRead(image, issued, "lean", overlay);
            const accepted = acceptImageRead(image);
            if (accepted !== image) {
              if (accepted && !accepted.__availability && getImageReadSequence(accepted) === getImageReadSequence(image)) {
                image = accepted;
                overlay = attachedEnrichment(accepted) ?? overlay;
              } else {
                // Use the accepted observation, never the stale body or a grant missing from either read.
                const observed = overtakingReads.get(image.id);
                const observedOverlay = observed && attachedEnrichment(observed);
                const href = overlay?.resource?.links.find(link => link.rel === "edits")?.href;
                if (!observed || !href || href !== observedOverlay?.resource?.links.find(link => link.rel === "edits")?.href
                  || !isEquivalentOvertakenRead(image, observed) || acceptImageRead(observed) !== observed) { stale.add(image.id); continue; }
                overlay = observedOverlay;
              }
            }
            const intent = owners.get(image.id)!.intent;
            const held = new Set(image.collections?.map(member => member.pathId));
            const target = { resource: overlay?.resource ?? (intent.fieldId === "labels" ? { links: [] } : undefined), ...(intent.fieldId === "archived" && { archiveGrant: !image.softDeletedMetadata && typeof image.userMetadata?.archived === "boolean" }), ...(intent.fieldId === "collections" && { collectionGrant: Array.isArray(image.collections) && (
              intent.action === "add" ? intent.fillMissing && intent.value.every(key => held.has(key)) || !!overlay?.actions?.some(action => action.name === "add-collection" && action.method === "POST" && !!action.href)
                : (intent.action === "overwrite" ? [...held] : intent.value).every(key => !held.has(key) || !!key && overlay?.removableCollections?.has(key))) }) };
            const counts = metadataEditTargetCounts({ targetIds: [image.id], targets: new Map([[image.id, target]]) }, intent.fieldId === "labels");
            if (intent.fieldId !== "labels" && intent.fieldId !== "archived" && intent.fieldId !== "collections" && overlay?.resource
              && (counts.eligible || counts.ineligible && isLabelAuthorityCurrent(image.id, overlay.resource))) acceptImageOverlay(image.id, overlay);
            if (counts.eligible) {
              targets.set(image.id, target);
            }
            // An observation can advance the authority cutoff without accepting a new image body.
            else if (counts.unresolved && target.resource) stale.add(image.id);
          }
          if (!stale.size || retry === 2 || rereadFailed) break;
          const again = captureImageRead();
          let stopWatching: (() => void) | undefined;
          if (retry === 1 && priority === "bulk" && scalarFields.has(save.intent.fieldId)) {
            for (const imageId of stale) overtakingReads.set(imageId, undefined);
            stopWatching = watchAcceptedImageReads(overtakingReads);
          }
          try {
            // The first reread of a few stale images goes by ID: a grouped body is treated as possibly lagging a by-ID confirmation's.
            // Later rereads stay grouped so an overtaking selection hydration (also grouped) remains comparable.
            let refused = false;
            const reread = await readConfirmations([...stale], AbortSignal.timeout(BATCH_POLICY.commandTimeoutMs),
              { grouped: preflightRead, byId: priority === "interactive" ? unlimitedObservation!.readSingleImage : observation.readSingleImage },
              { byId: retry === 0, onError: error => { refused ||= turnObservation.onReadError(error); } });
            if (refused) break;
            const fresh = reread.images;
            for (const image of fresh) ensureImageRead(image, again, reread.byId ? "full" : "lean", attachedEnrichment(image));
            const returned = new Set(fresh.map(image => image.id));
            images = [...images.filter(image => !returned.has(image.id)), ...fresh];
            // Recheck the remaining targets once after a failed reread; do not retry the failed request.
            if (reread.errors.length) { overtakingReads.clear(); rereadFailed = true; }
          } catch (error) {
            overtakingReads.clear();
            if (turnObservation.onReadError(error)) break;
            // Recheck the remaining targets once after a failed reread; do not retry the failed request.
            rereadFailed = true;
          } finally {
            stopWatching?.();
          }
        }
        if (disposed) break;
        if (sessionLost()) { notSent(allIds.slice(offset), "reload-required"); break; }
        for (const imageId of ids) {
          const owner = owners.get(imageId)!;
          if (!targets.has(imageId) && !dropped(imageId)) progress.get(owner.id)!.excluded++;
        }
        const listAddition = save.intent.fieldId === "labels" && save.intent.targetIds.length > 1 && Array.isArray(save.intent.value) && save.intent.action === "add" && !save.intent.removed?.length;
        if ((listAddition) && targets.size !== ids.length) { notSent([...targets.keys(), ...allIds.slice(offset + ids.length)], "unavailable"); break; }
        if (!targets.size && !carried?.size) continue;
        const intents = new Map([...targets.keys()].map(imageId => [imageId, owners.get(imageId)!.intent]));
        const shoot = save.intent.fieldId === "photoshoot" ? save.intent.value : undefined;
        if (carried) carriedUsed = true;
        let queuedNow!: () => void;
        const queued = new Promise<void>(resolve => { queuedNow = resolve; });
        const operation = createMetadataOperation(execute, turnObservation, {
          onQueued: queuedNow,
          matchingPhotoshoots: shoot === undefined ? undefined : new Set(images.filter(image => matchesPhotoshoot(image, shoot)).map(image => image.id)),
          onDerivedDispatch: (imageId, fields) => {
            const ownerId = owners.get(imageId)!.id;
            store.setState(state => {
              const changed = new Map(state.derivedOwners);
              for (const field of fields) changed.set(keyFor(imageId, field), ownerId);
              return { derivedOwners: changed };
            });
          },
          pacing: { nextStart: 0 }, continueAfterLocalBlock: group.length > 1 || perImage, pool: { scheduler, priority, family: laneFamily(save.intent), chain: tasks,
            unfinishedLimit: save.intent.fieldId === "usageRights_category" ? BATCH_POLICY.maxTargets : undefined }, rightsReadback,
          dispatchConcurrency: undefined,
          restored: carried, derivedAfter: resumed?.derivedAfter,
          journal: {
            sending: imageId => {
              const ownerId = owners.get(imageId)!.id;
              if (journals.get(ownerId)?.hooks.sending(imageId) === false) return false;
              (sentImages.get(ownerId) ?? sentImages.set(ownerId, new Set()).get(ownerId)!).add(imageId); sentAt.set(`${ownerId}\0${imageId}`, Date.now());
              return true;
            },
            rights: (imageId, before) => journals.get(owners.get(imageId)!.id)?.hooks.rights?.(imageId, before),
            derived: imageId => journals.get(owners.get(imageId)!.id)?.hooks.derived?.(imageId),
          },
        }, intents);
        for (const member of group) (running.get(member.id) ?? running.set(member.id, new Set()).get(member.id)!).add(operation);
        chunks.add(operation);
        let finish!: () => void;
        const done = new Promise<void>(resolve => { finish = resolve; });
        const releaseWindow = operation.subscribe(() => {
          const receipt = operation.getSnapshot()!;
          for (const item of receipt.items) {
            const owner = ownerOf(item.imageId);
            const gateOf = gates.get(owner.id);
            const field = intents.get(item.imageId)?.fieldId;
            // Witnessed metadata writes let a successor on this image merge from source without waiting for indexing.
            if ((field?.startsWith("metadata_") || field === "location" || field === "usageRights_category")
              && (item.result?.outcome === "acknowledged" || item.result?.outcome === "unchanged") && typeof getMetadataWriteWitness(item.imageId) === "string") gateOf?.releaseFresh([item.imageId]);
            if (item.state !== "queued" && item.state !== "submitted" && (item.observation !== "pending" || field === "labels")) gateOf?.release([item.imageId]);
            recordPublisherRefusal(owner, item);
            if (reassertWindows.size && item.result?.outcome === "acknowledged" && item.result.metadataFromRights === "acknowledged") derivedWritten(owner.id, item.imageId);
          }
          for (const member of group) journals.get(member.id)?.record(receipt.items.filter(item => ownerOf(item.imageId) === member));
          // A local block or session loss abandons later groups at once, not after this group is observed.
          if (group.length === 1) abortAfter(receipt.items, false, carried, operation, true, dropped);
          let otherProgress = settled;
          if (boundedProgress) {
            activeProgress.set(operation, receipt.items.reduce(countOutcome, emptyProgress()));
            otherProgress = { ...settled };
            for (const [chunk, counts] of activeProgress) if (chunk !== operation) {
              otherProgress.confirmed += counts.confirmed;
              otherProgress.observed += counts.observed;
              otherProgress.unknown += counts.unknown;
              otherProgress.rejected += counts.rejected;
              otherProgress.superseded += counts.superseded;
              otherProgress.reload ||= counts.reload;
            }
          }
          store.setState(state => {
            const saves = new Map(state.saves);
            for (const member of group) {
              const own = progress.get(member.id)!;
              const items = boundedProgress ? receipt.items : [...own.items, ...[...chunks].flatMap(chunk => chunk.getSnapshot()?.items.filter(item => ownerOf(item.imageId).id === member.id) ?? [])];
              saves.set(member.id, { ...saves.get(member.id)!, items, excluded: own.excluded,
                ...(boundedProgress && { settled: otherProgress }), ...(receipt.blocked && !groupedAction ? { message: blockedWording(receipt.blocked) } : {}) });
            }
            return { saves };
          });
          if (!receipt.items.some(item => item.state === "queued" || item.state === "submitted" || item.observation === "pending")) finish();
        });
        windows.add(releaseWindow);
        const confirming = operation.confirm({ ...save.intent, targetIds: [...targets.keys(), ...carried?.keys() ?? []] }, targets);
        const finalize = async () => {
          await confirming;
          await done;
          releaseWindow();
          windows.delete(releaseWindow);
          chunks.delete(operation);
          activeProgress.delete(operation);
          for (const member of group) running.get(member.id)?.delete(operation);
          const receipt = operation.getSnapshot()!;
          if (boundedProgress) settled = { ...settled };
          for (const received of receipt.items) {
            // Work abandoned because the session ended reads as not sent for that reason, as for groups never created.
            const item = abortRest?.reason && received.state === "stopped" && !received.result && !dropped(received.imageId)
              ? { imageId: received.imageId, state: "not-started" as const, result: { outcome: "blocked" as const, reason: abortRest.reason } } : received;
            const own = progress.get(ownerOf(item.imageId).id)!;
            if (groupedAction && (item.state === "not-started" || item.state === "stopped") && !stopped.has(id) && !item.result) {
              own.items.push({ ...item, result: { outcome: "blocked", reason: "unavailable" } });
            } else own.items.push(item);
            if (boundedProgress) countOutcome(settled, item);
          }
          abortAfter(receipt.items, !!receipt.blocked, carried, operation, false, dropped);
        };
        const task = finalize();
        void task.catch(() => {});
        tasks.push(task);
        await Promise.race([queued, confirming]);
      }
      await Promise.all(tasks);
      // Items from before the reload keep their outcomes even if this life sent nothing.
      if (resumed?.restored.size && !carriedUsed) progress.get(id)?.items.push(...[...resumed.restored.values()].map(item =>
        item.observation === "pending" ? { ...item, observation: "unavailable" as const } : item));
      store.setState(state => {
        const saves = new Map(state.saves);
        for (const member of group) {
          const completed = progress.get(member.id)!;
          const gone = superseded.get(member.id);
          if (gone?.size) {
            const seen = new Set<string>();
            completed.items = completed.items.map(item => { seen.add(item.imageId); return gone.has(item.imageId) && item.state === "stopped" ? { ...item, observation: "superseded" as const } : item; });
            for (const imageId of gone) if (!seen.has(imageId)) completed.items.push({ imageId, state: "stopped", observation: "superseded" });
          }
          // Chunks can finish out of order; the receipt lists targets in the order they were selected.
          const position = new Map(member.intent.targetIds.map((imageId, index) => [imageId, index]));
          completed.items.sort((left, right) => (position.get(left.imageId) ?? 0) - (position.get(right.imageId) ?? 0));
          if (groupedAction) {
            const byId = new Map(completed.items.map(item => [item.imageId, item]));
            completed.items = member.intent.targetIds.map(imageId => byId.get(imageId) ?? { imageId, state: "stopped" });
          }
          saves.set(member.id, { ...saves.get(member.id)!, ...completed, settled: undefined, state: "finished",
            ...(stopped.has(member.id) ? { message: "Stopped. Remaining images not saved." } : {}) });
        }
        let removedPills: Map<string, readonly string[]> | undefined;
        for (const member of group) {
          const source = pillSources.get(member.id), applied = pillApplications.get(member.id);
          if (!source && !applied) continue;
          const final = saves.get(member.id)!;
          if (final.excluded || final.items.length !== final.intent.targetIds.length || !final.items.every(item => item.observation === "observed" && (item.state === "unchanged" || item.state === "accepted-awaiting-visibility"))) continue;
          const history = removedPills ??= new Map(state.removedPills);
          if (applied && history.get(applied.key) === applied.captured) history.delete(applied.key);
          if (source && Array.isArray(final.intent.value)) {
            const values = new Set(history.get(source));
            for (const removed of final.intent.removed ?? []) values.add(removed);
            for (const added of final.intent.value) values.delete(added);
            if (values.size) history.set(source, [...values]); else history.delete(source);
          } else if (source && typeof final.intent.value === "string") {
            const values = new Set(history.get(source));
            if (final.intent.action === "remove") values.add(final.intent.value); else values.delete(final.intent.value);
            if (values.size) history.set(source, [...values]); else history.delete(source);
          }
        }
        let owners: Map<string, number> | undefined;
        let rightsSaves: Map<string, { id: number; revision: number; superseded?: boolean }> | undefined;
        for (const member of group) {
          if (member.intent.fieldId !== "usageRights_category") continue;
          for (const item of progress.get(member.id)!.items) {
            const older = state.formRightsSaves.get(item.imageId);
            if (older && older.id < member.id && item.observation === "observed" && (item.state === "unchanged" ||
              item.result?.outcome === "acknowledged" && (!item.result.metadataFromRights || item.result.metadataFromRights === "acknowledged"))) {
              (rightsSaves ??= new Map(state.formRightsSaves)).set(item.imageId, { ...older, superseded: true });
            }
            if (item.observation !== "observed" || item.result?.outcome !== "acknowledged" || item.result.metadataFromRights !== "acknowledged") continue;
            for (const field of publisherFields) {
              const key = keyFor(item.imageId, field);
              if (state.derivedOwners.get(key) === member.id) (owners ??= new Map(state.derivedOwners)).delete(key);
            }
          }
        }
        return { saves, ...(removedPills && { removedPills }), ...(owners && { derivedOwners: owners }), ...(rightsSaves && { formRightsSaves: rightsSaves }) };
      });
      if (group.some(member => member.intent.fieldId === "collections" && progress.get(member.id)!.items.some(({ result, observation }) =>
        result?.outcome === "acknowledged" ||
        (result?.outcome === "partial" || result?.outcome === "unknown") &&
          ((result.labelSteps?.acknowledged ?? 0) > 0 || observation === "observed")))) useCollectionStore.getState().invalidateCounts();
      for (const member of group) {
        const { items } = progress.get(member.id)!;
        if ((member.intent.fieldId === "usageRights_category" || member.intent.fieldId === "leases") && member.intent.targetIds.length === 1) {
          const imageId = member.intent.targetIds[0];
          const tracked = (member.intent.fieldId === "leases" ? store.getState().formLeaseSaves : store.getState().formRightsSaves).get(imageId);
          if (tracked?.id === member.id && items.length === 1 && items[0].observation === "observed" &&
            (items[0].state === "accepted-awaiting-visibility" || items[0].state === "unchanged")) {
            useMetadataDrafts.getState().clearDraft(imageId, member.intent.fieldId, tracked.revision);
          }
        }
        const draft = capturedDrafts.get(member.id);
        if (draft && items.length === 1 && ["acknowledged", "unchanged"].includes(items[0].result?.outcome ?? "") && items[0].observation === "observed") {
          useMetadataDrafts.getState().clearDraft(draft.imageId, draft.fieldId, draft.revision);
        }
        capturedDrafts.delete(member.id);
      }
    } catch {
      // Chunks already queued finish as before; only work not yet started is abandoned.
      await Promise.allSettled(tasks);
      for (const release of windows) release();
      for (const member of group) {
        if (!boundedProgress && priority !== "bulk") {
          update(member.id, { state: "finished", message: "Save unavailable; no automatic retry" });
          continue;
        }
        const active = [...running.get(member.id) ?? []];
        const byId = new Map([...progress.get(member.id)?.items ?? [], ...active.flatMap(operation => operation.getSnapshot()?.items ?? [])].map(item => [item.imageId, item]));
        for (const operation of active) { operation.stopRemaining(); operation.cancelObservation(); }
        const unsentState = stopped.has(member.id) ? "stopped" : "not-started";
        const items = member.intent.targetIds.map((imageId): MetadataEditItem => {
          const item = byId.get(imageId);
          if (!item || item.state === "queued") return sentImages.get(member.id)?.has(imageId)
            ? { imageId, state: "unknown" as const, result: { outcome: "unknown" as const }, observation: "unavailable" as const }
            : { imageId, state: unsentState };
          return { ...item, ...(item.state === "submitted" && { state: "unknown" as const }), ...(item.observation === "pending" && { observation: "unavailable" as const }) };
        });
        running.delete(member.id);
        update(member.id, { state: "finished", items, settled: undefined, ...(!groupedAction && { message: "Save unavailable; no automatic retry" }) });
      }
    } finally {
      for (const member of group) { recordRetries(member.id); resolveBatchIssues(member.id); recordBatchIssue(member.id); reservations.get(member.id)?.(); reservations.delete(member.id); closeJournal(member.id); }
      releaseGates();
    }
  }
  return store;
}

const locksPresent = () => typeof navigator !== "undefined" && !!navigator.locks;

export const metadataEditorStore = createMetadataEditorStore();

/** After a reload, continues this tab's recorded saves in their original order. */
export async function resumeMetadataWork(editor: typeof metadataEditorStore) {
  for (const record of readJournals("metadata")) editor.getState().resumeWork(record, await resumeJournal(record, undefined, { onAbandon: recordAbandonment }));
}

/** What a finished save tells the user, from its items and message; the wording of the message stays in this module. */
export function saveOutcome(save: MetadataSave): "not-saved" | "not-confirmed" {
  if (save.items.some(item => item.state === "unknown")) return "not-confirmed";
  if (save.message) return save.message.startsWith(NOT_SAVED) ? "not-saved" : "not-confirmed";
  return save.excluded > 0 || save.items.some(isNotSaved) ? "not-saved" : "not-confirmed";
}

const followupWording = (save: MetadataSave) => saveOutcome(save) === "not-saved" ? NOT_SAVED : NOT_CONFIRMED;

export function reportUploadFollowups(editor: typeof metadataEditorStore, operations: readonly { label: string; id: number | undefined; kind?: "description" | "labels" }[], report: (rows: readonly import("./upload-jobs-store").UploadFollowup[]) => void) {
  const publish = () => {
    const { saves } = editor.getState();
    const rows = operations.map(operation => {
      const save = operation.id === undefined ? undefined : saves.get(operation.id);
      const attention = !save || save.state === "finished"
        && (Boolean(save.message) || save.excluded > 0 || save.items.some(item => item.state === "unknown" || item.observation !== "observed" && item.observation !== "superseded" && !isSavedUnseen(item)));
      return { label: operation.label, summary: !save ? NOT_SAVED : attention ? followupWording(save) : "",
        pending: Boolean(save && save.state !== "finished"), attention,
        ...(operation.kind && { kind: operation.kind }), ...(!save || save.state === "finished" && save.items.length > 0 && save.items.every(item => item.state === "not-started") ? { notSent: true as const } : {}) };
    });
    if (operations.every(({ id }) => id === undefined || saves.get(id)?.state === "finished")) unsubscribe();
    report(rows);
  };
  const unsubscribe = editor.subscribe((next, previous) => {
    if (operations.some(({ id }) => id !== undefined && next.saves.get(id) !== previous.saves.get(id))) publish();
  });
  publish();
}