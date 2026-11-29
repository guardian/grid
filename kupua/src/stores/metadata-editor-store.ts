import { createStore } from "zustand/vanilla";
import { pillCommandField, SUBJECTS } from "@/lib/metadata-pill-fields";
import { BATCH_POLICY } from "@/lib/batch-execution";
import { createEditGate, createEditScheduler, type EditGate, type EditPriority, type EditReservation, type EditScheduler } from "@/lib/edit-scheduler";
import { addressableLabel } from "@/lib/grid-mutation-policy";
import { SELECTION_CAP } from "@/constants/tuning";
import { createMetadataOperation, createRightsReadback, matchesPhotoshoot, type MetadataIntent, type MetadataReceipt } from "@/lib/metadata-operation";
import { createItemJournal, metadataEditTargetCounts, nextEditSequence, restoreJournalItems, sessionStopReason, type MetadataEditItem, type MetadataEditObservation, type MetadataEditTarget } from "@/lib/metadata-edit-execution";
import { openJournal, readJournals, resumeJournal, type JournalRecord, type WorkJournal } from "@/lib/work-journal";
import { rightsValueSchema, type MetadataCommand } from "@/lib/grid-commands";
import { leaseChangeSchema, type LeaseChange } from "@/lib/lease-change";
import { attachedEnrichment } from "./enrichment-store";
import { useCollectionStore } from "./collection-store";
import { acceptImageRead, captureImageRead, editKey, ensureImageRead, getMetadataWriteWitness, noteEditedSinceLoad, wasEditedSinceLoad, watchQueuedLabelTargets } from "@/lib/image-read-freshness";
import { useMetadataDrafts } from "./metadata-drafts-store";
import { invalidateGridSession, isGridSessionInvalidated, subscribeGridSessionInvalidation } from "@/lib/grid-api-instance";
import { labelTargetKey } from "./label-editor-store";

const publisherFields = ["metadata_byline", "metadata_credit", "metadata_imageType"];
const scalarFields = new Set(["metadata_title", "metadata_description", "metadata_specialInstructions", "metadata_byline", "metadata_credit",
  "metadata_copyright", "metadata_dateTaken", "metadata_imageType"]);

function sessionReadFailure(error: unknown): boolean {
  return !!error && typeof error === "object" && "status" in error && (error.status === 401 || error.status === 419);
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
}

export function metadataIntent(fieldId: string, action: string, value: string | string[] | Record<string, string | undefined> | LeaseChange, targetIds: readonly string[], removed?: string[]): MetadataIntent | undefined {
  if (fieldId === "archived") return action === "overwrite" && (value === "archive" || value === "unarchive") ? { fieldId, action, value, targetIds } : undefined;
  if (fieldId === "collections") {
    if (action === "overwrite" && Array.isArray(value) && value.every(path => path.length > 0)) return { fieldId, action: value.length ? "add" : "overwrite", ...(value.length && { fillMissing: true as const }), value: [...new Set(value)], targetIds };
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

function usesGroupedReceipt(intent: MetadataIntent) {
  return (intent.fieldId === "archived" || intent.fieldId === "photoshoot") && intent.targetIds.length > BATCH_POLICY.maxTargets;
}

export function metadataSaveStatus(save: MetadataSave): string {
  if (save.message) return save.message;
  const observed = (save.settled?.observed ?? 0) + save.items.filter(item => item.observation === "observed" && !(item.result && "labelSteps" in item.result && item.result.labelSteps)).length;
  const steps = { acknowledged: 0, rejected: 0, uncertain: 0, notSent: 0 };
  for (const { result } of save.items) {
    if (!result || !("labelSteps" in result) || !result.labelSteps) continue;
    for (const key of ["acknowledged", "rejected", "uncertain", "notSent"] as const) steps[key] += result.labelSteps[key];
  }
  const stepSummary = [steps.acknowledged && `${steps.acknowledged} acknowledged`, steps.rejected && `${steps.rejected} rejected`,
    steps.uncertain && `${steps.uncertain} uncertain`, steps.notSent && `${steps.notSent} not sent`].filter(Boolean).join(" · ");
  const unknown = (save.settled?.unknown ?? 0) + save.items.filter(item => item.state === "unknown").length;
  const superseded = (save.settled?.superseded ?? 0) + save.items.filter(item => item.observation === "superseded").length;
  const grouped = usesGroupedReceipt(save.intent);
  const notSent = grouped ? save.items.filter(item => item.state === "not-started" || item.state === "stopped" || item.result?.outcome === "blocked").length : 0;
  const rejected = (save.settled?.rejected ?? 0) + save.items.filter(item => grouped ? item.state === "rejected" && item.result?.outcome !== "blocked" : item.state === "rejected" || item.result?.outcome === "blocked").length;
  const derived = save.items.flatMap(item => item.result?.outcome === "acknowledged" && item.result.metadataFromRights ? [item.result.metadataFromRights] : []);
  const notSaved = derived.filter(state => state === "rejected" || state === "not-sent").length;
  const notConfirmed = derived.filter(state => state === "unknown").length;
  return `${save.state === "queued" ? "Queued" : save.state === "saving" ? "Saving" : "Finished"}: ${observed}/${save.intent.targetIds.length} visible`
    + (unknown ? `; ${unknown} uncertain` : "") + (rejected ? `; ${rejected} ${grouped ? "rejected" : "not saved"}` : "") + (notSent ? `; ${notSent} not sent` : "")
    + (superseded ? `; ${superseded} superseded` : "")
    + (save.excluded ? `; ${save.excluded} excluded` : "")
    + (save.items.some(item => item.result?.outcome === "blocked" && item.result.reason === "unaddressable-label") ? "; An existing label cannot be removed by Grid's member URL" : "")
    + (stepSummary ? `; Interrupted ${save.intent.fieldId === "collections" ? "collection" : "label"} steps: ${stepSummary}` : "")
    + (notSaved || notConfirmed ? `; Metadata from rights: ${[notSaved && `${notSaved} not saved`, notConfirmed && `${notConfirmed} not confirmed`].filter(Boolean).join(" · ")}` : "");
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
    limitReads: observation => ({ ...observation, readImages: (ids, signal) => budget(signal, () => observation.readImages(ids, signal)) }) };
}

export function createMetadataEditorStore(
  execute?: import("@/lib/metadata-operation").EditorCommandExecutor,
  unlimitedObservation?: MetadataEditObservation,
  shared?: EditingCoordination,
) {
  const { gate, scheduler, limitReads } = shared ?? createEditingCoordination();
  const observation = unlimitedObservation && limitReads(unlimitedObservation);
  const sessionReadError = (error: unknown) => {
    if (!sessionReadFailure(error)) return false;
    invalidateGridSession();
    return true;
  };
  const rightsReadback = observation && createRightsReadback(observation.readImages, sessionReadError);
  let disposed = false;
  let nextId = 0;
  const pending: number[] = [];
  const gates = new Map<number, EditReservation>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const capturedDrafts = new Map<number, { imageId: string; fieldId: string; revision: number }>();
  const detailsSingles = new WeakSet<MetadataIntent>();
  const userSingles = new WeakSet<MetadataIntent>();
  let detailsPreflight: { id: number; controller: AbortController } | undefined;
  const submittedDrafts = new Map<string, number>();
  const deferredDrafts = new Map<string, number>();
  const running = new Map<number, ReturnType<typeof createMetadataOperation>>();
  const stopped = new Set<number>();
  const reservations = new Map<number, () => void>();
  const pillSources = new Map<number, string>();
  const pillApplications = new Map<number, { key: string; captured: readonly string[] }>();
  const keyFor = editKey;
  const latestSingle = new Map<string, number>();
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
  let resuming: { journal: WorkJournal; restored: ReadonlyMap<string, MetadataEditItem>; derivedAfter: ReadonlyMap<string, string> } | undefined;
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
    pendingArchiveIds: ReadonlySet<string>;
    latestSingle: (imageId: string, field: string) => MetadataSave | undefined;
    hasPendingField: (imageId: string, field: string) => boolean;
    hasPendingFields: (imageIds: readonly string[], fields: readonly string[]) => boolean;
    pendingFieldIds: (imageId: string, field: string) => Iterable<number>;
    saves: ReadonlyMap<number, MetadataSave>;
    derivedOwners: ReadonlyMap<string, number>;
    formRightsSaves: ReadonlyMap<string, { id: number; revision: number; superseded?: boolean }>;
    formLeaseSaves: ReadonlyMap<string, { id: number; revision: number }>;
    trackFormLease: (imageId: string, id: number, revision: number) => void;
    trackFormRights: (imageId: string, id: number, revision: number) => void;
    panelSaves: readonly { id: number; targetKey: string; returnFocus?: WeakRef<HTMLElement> }[];
    arrowSaves: ReadonlyMap<string, number>;
    removedPills: ReadonlyMap<string, readonly string[]>;
    submitArrow: (intent: MetadataIntent, key: string) => void;
    submit: (intent: MetadataIntent, newRevision?: boolean | number, pillSource?: string, origin?: "details-scalar" | "user" | "upload") => number | undefined;
    /** Continues a save recorded before a reload; `journal` is undefined when another tab owns it. */
    resumeWork: (record: JournalRecord, journal: WorkJournal | undefined) => void;
    schedule: (imageId: string, fieldId: string) => void;
    deferDraft: (imageId: string, fieldId: string) => void;
    settleDraftGrant: (imageId: string, fieldId: string, granted: boolean) => void;
    flush: (imageId: string, fieldId: string) => void;
    pause: (imageId: string, fieldId: string) => void;
    stop: (id: number) => void;
    dispose: () => void;
  }>((set, get) => ({
    connected: Boolean(execute && observation), pendingArchiveIds: new Set(), saves: new Map(), derivedOwners: new Map(), panelSaves: [], arrowSaves: new Map(),
    formRightsSaves: new Map(), formLeaseSaves: new Map(), removedPills: new Map(),
    trackFormLease(imageId, id, revision) { set(state => ({ formLeaseSaves: new Map(state.formLeaseSaves).set(imageId, { id, revision }) })); },
    trackFormRights(imageId, id, revision) { set(state => ({ formRightsSaves: new Map(state.formRightsSaves).set(imageId, { id, revision }) })); },
    latestSingle: (imageId, field) => get().saves.get(latestSingle.get(keyFor(imageId, field)) ?? -1),
    pendingFieldIds: (imageId, field) => pendingByField.get(keyFor(imageId, field)) ?? [],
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
      const payload = record.payload as { intent?: MetadataIntent; origin?: "details-scalar" | "user" | "upload" } | null;
      const intent = payload?.intent;
      if (!execute || !observation || disposed || !intent || !Array.isArray(intent.targetIds) || !intent.targetIds.length) { journal?.close(); return; }
      if (!journal) {
        const id = ++nextId;
        set({ saves: new Map(get().saves).set(id, { id, intent, state: "finished", items: [], excluded: 0, message: "Not continued here: another tab is completing this save" }) });
        return;
      }
      const { restored, derivedAfter, locks } = restoreJournalItems(record, intent.targetIds);
      // An edit made since the reload beats older recorded work on the same field, even when the values differ.
      for (const imageId of intent.targetIds) {
        if (restored.has(imageId) || derivedAfter.has(imageId) || !keysFor({ ...intent, targetIds: [imageId] }).some(wasEditedSinceLoad)) continue;
        const item = { imageId, state: "stopped" as const, observation: "unavailable" as const };
        restored.set(imageId, item);
        journal.set(imageId, { s: "done", final: item });
      }
      for (const [imageId, until] of locks) scheduler.lockLane(imageId, until);
      resuming = { journal, restored, derivedAfter };
      let id: number | undefined;
      try { id = get().submit(intent, true, undefined, payload.origin); } finally { resuming = undefined; }
      // A save refused at admission is finished; its record must not run on a later reload.
      if (id === undefined || !journals.has(id)) { journal.close(); return; }
      // The restored selection's panel shows the resumed save's progress, as before the reload.
      if (id !== undefined && intent.targetIds.length > 1) set(state => ({ panelSaves: [{ id: id!, targetKey: labelTargetKey(intent.targetIds) }, ...state.panelSaves] }));
    },
    submit(input, newRevision = false, pillSource, origin) {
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
        if (latest && latest.state !== "finished" && JSON.stringify(latest.intent) === JSON.stringify(intent)) return latest.id;
      }
      const id = ++nextId;
      const sequence = nextEditSequence();
      const draftRevision = typeof newRevision === "number" ? newRevision : undefined;
      if (targetIds.length === 1) for (const key of keysFor(intent)) latestSingle.set(key, id);
      if ((intent.fieldId === "photoshoot" || intent.fieldId === "archived") && targetIds.length > SELECTION_CAP) {
        set({ saves: new Map(get().saves).set(id, { id, intent, sequence, state: "finished", items: [], excluded: 0,
          message: `Not sent: select at most ${SELECTION_CAP.toLocaleString()} images.` }) });
        return id;
      }
      const release = watchQueuedLabelTargets(intent.targetIds);
      if (!release) {
        set({ saves: new Map(get().saves).set(id, { id, intent, sequence, draftRevision, state: "finished", items: [], excluded: 0,
          message: "Not sent: session editing capacity reached. Reload before starting this action." }) });
        return id;
      }
      const pairs = pairsFor(intent);
      if (intent.fieldId === "usageRights_category" && ["publisher-photography", "publisher-illustration"].includes(intent.value.category)) {
        for (const imageId of targetIds) for (const field of publisherFields) pairs.push([imageId, field]);
      }
      const keys = pairs.map(([imageId, field]) => keyFor(imageId, field));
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
        pillSources.delete(id); pillApplications.delete(id);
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
        if (intent.fieldId === "archived") set(state => {
          const pendingArchiveIds = new Set(state.pendingArchiveIds);
          for (const imageId of targetIds) if (!pendingByField.has(keyFor(imageId, "archived"))) pendingArchiveIds.delete(imageId);
          return { pendingArchiveIds };
        });
      });
      if (pillSource) pillSources.set(id, pillSource);
      if (get().derivedOwners.size) {
        const keys = intent.fieldId === "usageRights_category" ? publisherFields : [intent.fieldId];
        const affected = targetIds.flatMap(imageId => keys.map(field => keyFor(imageId, field))).filter(key => get().derivedOwners.has(key));
        if (affected.length) { const owners = new Map(get().derivedOwners); affected.forEach(key => owners.delete(key)); set({ derivedOwners: owners }); }
      }
      pending.push(id);
      journals.set(id, createItemJournal(resumed?.journal ?? openJournal("metadata", { intent, origin }, targetIds)));
      if (resumed) resumes.set(id, resumed);
      // Metadata saves preflight-read their targets after admission, so an early fresh release is safe for them.
      gates.set(id, gate.reserve(resumed ? targetIds.filter(imageId => !resumed.restored.has(imageId)) : targetIds, intent.fieldId === "usageRights_category" ? "rights" : intent.fieldId === "photoshoot" ? "photoshoot" : undefined, true));
      if (origin && origin !== "upload" && targetIds.length === 1) userSingles.add(intent);
      if (origin === "details-scalar" && targetIds.length === 1 && scalarFields.has(intent.fieldId)) detailsSingles.add(intent);
      set({ saves: new Map(get().saves).set(id, { id, intent, sequence, draftRevision, state: "queued", items: [], excluded: 0 }),
        ...(intent.fieldId === "archived" && { pendingArchiveIds: new Set([...get().pendingArchiveIds, ...targetIds]) }) });
      if (userSingles.has(intent)) pump();
      else queueMicrotask(pump);
      return id;
    },
    pause(imageId, fieldId) {
      const key = keyFor(imageId, fieldId);
      clearTimeout(timers.get(key));
      timers.delete(key);
    },
    deferDraft(imageId, fieldId) {
      get().pause(imageId, fieldId);
      const revision = useMetadataDrafts.getState().drafts.get(imageId)?.get(fieldId)?.revision;
      if (revision !== undefined) deferredDrafts.set(keyFor(imageId, fieldId), revision);
    },
    settleDraftGrant(imageId, fieldId, granted) {
      const key = keyFor(imageId, fieldId), revision = deferredDrafts.get(key);
      if (revision === undefined) return;
      deferredDrafts.delete(key);
      if (granted && useMetadataDrafts.getState().drafts.get(imageId)?.get(fieldId)?.revision === revision) get().schedule(imageId, fieldId);
    },
    schedule(imageId, fieldId) {
      get().pause(imageId, fieldId);
      const key = keyFor(imageId, fieldId);
      deferredDrafts.delete(key);
      if (get().connected && fieldId !== "photoshoot") timers.set(key, setTimeout(() => get().flush(imageId, fieldId), 600));
    },
    flush(imageId, fieldId) {
      get().pause(imageId, fieldId);
      const key = keyFor(imageId, fieldId);
      deferredDrafts.delete(key);
      const draft = useMetadataDrafts.getState().drafts.get(imageId)?.get(fieldId);
      if (!draft) return;
      if (submittedDrafts.get(key) === draft.revision) return;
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
      }
    },
    stop(id) {
      stopped.add(id);
      if (detailsPreflight?.id === id) detailsPreflight.controller.abort();
      running.get(id)?.stopTargets(get().saves.get(id)!.intent.targetIds);
      if (get().saves.get(id)?.state === "queued") {
        gates.get(id)?.release();
        reservations.get(id)?.(); reservations.delete(id);
        capturedDrafts.delete(id);
        closeJournal(id);
        const { intent } = get().saves.get(id)!;
        update(id, { state: "finished", message: "Stopped; changes not sent", ...(usesGroupedReceipt(intent) && { items: intent.targetIds.map(imageId => ({ imageId, state: "stopped" as const })) }) });
      } else settleUnsent(id, imageId => ({ imageId, state: "stopped" }));
    },
    dispose() {
      disposed = true;
      unsubscribeHalt();
      detailsPreflight?.controller.abort();
      for (const timer of timers.values()) clearTimeout(timer);
      for (const operation of new Set(running.values())) { operation.stopRemaining(); operation.cancelObservation(); }
      for (const release of reservations.values()) release();
      reservations.clear();
      for (const reservation of gates.values()) reservation.release();
      for (const id of [...journals.keys()]) closeJournal(id);
    },
  }));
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
        if (!groupable(candidate.intent, candidate.id) || images.has(imageId) || priorityOf(candidate.intent) !== priorityOf(save.intent) || !gates.get(candidate.id)?.isOpen()) break;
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
    const boundedProgress = groupedAction || scalarFields.has(save.intent.fieldId) && save.intent.targetIds.length > BATCH_POLICY.maxTargets;
    let settled = { confirmed: 0, observed: 0, unknown: 0, rejected: 0, superseded: 0, reload: false };
    const progress = new Map<number, { items: MetadataReceipt["items"][number][]; excluded: number }>();
    let releaseWindow: (() => void) | undefined;
    const releaseGates = () => { for (const member of group) { gates.get(member.id)?.release(); gates.delete(member.id); } };
    const turnObservation = { ...observation, onReadError: sessionReadError };
    try {
      await Promise.all(group.map(member => gates.get(member.id)?.ready));
      group = group.filter(member => !stopped.has(member.id));
      if (disposed || !group.length) return;
      const detailsTurn = group.length === 1 && detailsSingles.has(save.intent);
      for (const member of group) progress.set(member.id, { items: [], excluded: 0 });
      const owners = new Map(group.flatMap(member => member.intent.targetIds.filter(imageId => !resumes.get(member.id)?.restored.has(imageId)).map(imageId => [imageId, member] as const)));
      const allIds = [...owners.keys()];
      const ownerOf = (imageId: string) => owners.get(imageId) ?? save;
      let carriedUsed = false;
      const resumed = resumes.get(id);
      const notSent = (ids: readonly string[], reason: "unavailable" | "disabled" | "reload-required") => {
        for (const imageId of ids) {
          const owner = owners.get(imageId)!.id;
          if (stopped.has(owner)) continue;
          const item = { imageId, state: "not-started" as const, result: { outcome: "blocked" as const, reason } };
          progress.get(owner)!.items.push(item);
          journals.get(owner)?.record([item]);
        }
      };
      store.setState(state => ({ saves: new Map([...state.saves].map(([saveId, value]) => [saveId,
        progress.has(saveId) ? { ...value, state: "saving" as const } : value])) }));
      for (let offset = 0; (offset < allIds.length || offset === 0 && resumed?.restored.size) && !disposed; offset += BATCH_POLICY.maxTargets) {
        // Items from before a reload ride with the first chunk: shown and observed, never sent.
        const carried = offset === 0 ? resumed?.restored : undefined;
        const ids = allIds.slice(offset, offset + BATCH_POLICY.maxTargets).filter(imageId => !stopped.has(owners.get(imageId)!.id));
        if (!ids.length && !carried?.size) continue;
        if (isGridSessionInvalidated()) { notSent(allIds.slice(offset), "reload-required"); break; }
        const issued = captureImageRead();
        let images: Awaited<ReturnType<typeof observation.readImages>>;
        const timeout = AbortSignal.timeout(BATCH_POLICY.commandTimeoutMs);
        if (detailsTurn) detailsPreflight = { id, controller: new AbortController() };
        // A user's own save reads outside the shared budget so background reads cannot delay it.
        const preflightRead = priority === "interactive" ? unlimitedObservation!.readImages : observation.readImages;
        try { images = ids.length ? await preflightRead([...ids], detailsTurn && detailsPreflight ? AbortSignal.any([timeout, detailsPreflight.controller.signal]) : timeout) : []; }
        catch (error) {
          if (!disposed && !(detailsTurn && stopped.has(id))) notSent(allIds.slice(offset), turnObservation.onReadError(error) ? "reload-required" : "unavailable");
          break;
        } finally { if (detailsTurn) detailsPreflight = undefined; }
        if (disposed) break;
        if (isGridSessionInvalidated()) { notSent(allIds.slice(offset), "reload-required"); break; }
        const targets = new Map<string, MetadataEditTarget>();
        for (const image of images) {
          if (!ids.includes(image.id) || stopped.has(owners.get(image.id)!.id)) continue;
          const overlay = attachedEnrichment(image);
          ensureImageRead(image, issued, "lean", overlay);
          if (acceptImageRead(image) !== image) continue;
          const intent = owners.get(image.id)!.intent;
          const held = new Set(image.collections?.map(member => member.pathId));
          const target = { resource: overlay?.resource, ...(intent.fieldId === "archived" && { archiveGrant: !image.softDeletedMetadata && typeof image.userMetadata?.archived === "boolean" }), ...(intent.fieldId === "collections" && { collectionGrant: Array.isArray(image.collections) && (
            intent.action === "add" ? intent.fillMissing && intent.value.every(key => held.has(key)) || !!overlay?.actions?.some(action => action.name === "add-collection" && action.method === "POST" && !!action.href)
              : (intent.action === "overwrite" ? [...held] : intent.value).every(key => !held.has(key) || !!key && overlay?.removableCollections?.has(key))) }) };
          if (metadataEditTargetCounts({ targetIds: [image.id], targets: new Map([[image.id, target]]) }).eligible) targets.set(image.id, target);
        }
        if (groupedAction && targets.size !== ids.length) { notSent(allIds.slice(offset), "unavailable"); break; }
        for (const imageId of ids) {
          const owner = owners.get(imageId)!;
          if (!targets.has(imageId) && !stopped.has(owner.id)) progress.get(owner.id)!.excluded++;
        }
        const listAddition = save.intent.fieldId === "labels" && save.intent.targetIds.length > 1 && Array.isArray(save.intent.value) && save.intent.action === "add" && !save.intent.removed?.length;
        if ((save.intent.fieldId === "photoshoot" || save.intent.fieldId === "archived" || listAddition) && targets.size !== ids.length) { notSent([...targets.keys(), ...allIds.slice(offset + ids.length)], "unavailable"); break; }
        if (!targets.size && !carried?.size) continue;
        const intents = new Map([...targets.keys()].map(imageId => [imageId, owners.get(imageId)!.intent]));
        const shoot = save.intent.fieldId === "photoshoot" ? save.intent.value : undefined;
        if (carried) carriedUsed = true;
        const operation = createMetadataOperation(execute, turnObservation, {
          matchingPhotoshoots: shoot === undefined ? undefined : new Set(images.filter(image => matchesPhotoshoot(image, shoot)).map(image => image.id)),
          onDerivedDispatch: (imageId, fields) => {
            const ownerId = owners.get(imageId)!.id;
            store.setState(state => {
              const changed = new Map(state.derivedOwners);
              for (const field of fields) changed.set(keyFor(imageId, field), ownerId);
              return { derivedOwners: changed };
            });
          },
          pacing: { nextStart: 0 }, continueAfterLocalBlock: group.length > 1, pool: { scheduler, priority }, rightsReadback,
          dispatchConcurrency: save.intent.fieldId === "photoshoot" ? 1 : undefined,
          restored: carried, derivedAfter: resumed?.derivedAfter,
          journal: {
            sending: imageId => journals.get(owners.get(imageId)!.id)?.hooks.sending(imageId),
            rights: (imageId, before) => journals.get(owners.get(imageId)!.id)?.hooks.rights?.(imageId, before),
            derived: imageId => journals.get(owners.get(imageId)!.id)?.hooks.derived?.(imageId),
          },
        }, intents);
        for (const member of group) running.set(member.id, operation);
        let finish!: () => void;
        const done = new Promise<void>(resolve => { finish = resolve; });
        releaseWindow = operation.subscribe(() => {
          const receipt = operation.getSnapshot()!;
          for (const member of group) journals.get(member.id)?.record(receipt.items.filter(item => ownerOf(item.imageId) === member));
          store.setState(state => {
            const saves = new Map(state.saves);
            for (const member of group) {
              const own = progress.get(member.id)!;
              const items = boundedProgress ? receipt.items : [...own.items, ...receipt.items.filter(item => ownerOf(item.imageId).id === member.id)];
              saves.set(member.id, { ...saves.get(member.id)!, items, excluded: own.excluded,
                ...(boundedProgress && { settled }), ...(receipt.blocked && !groupedAction ? { message: `Not sent: ${receipt.blocked}` } : {}) });
            }
            return { saves };
          });
          if (!receipt.items.some(item => item.state === "queued" || item.state === "submitted" || item.observation === "pending")) finish();
        });
        await operation.confirm({ ...save.intent, targetIds: [...targets.keys(), ...carried?.keys() ?? []] }, targets);
        // Witnessed metadata writes let a successor merge from source without waiting for indexing.
        if (!disposed && offset + BATCH_POLICY.maxTargets >= allIds.length
          && operation.getSnapshot()!.items.every(item => { const field = intents.get(item.imageId)?.fieldId;
            return (field?.startsWith("metadata_") || field === "location" || field === "usageRights_category")
            && (item.result?.outcome === "acknowledged" || item.result?.outcome === "unchanged")
            && typeof getMetadataWriteWitness(item.imageId) === "string"; })) for (const member of group) gates.get(member.id)?.releaseFresh();
        await done;
        releaseWindow();
        releaseWindow = undefined;
        for (const member of group) running.delete(member.id);
        const receipt = operation.getSnapshot()!;
        if (boundedProgress) settled = { ...settled };
        for (const item of receipt.items) {
          const own = progress.get(ownerOf(item.imageId).id)!;
          if (groupedAction && (item.state === "not-started" || item.state === "stopped") && !stopped.has(id) && !item.result) {
            own.items.push({ ...item, result: { outcome: "blocked", reason: "unavailable" } });
          } else own.items.push(item);
          if (boundedProgress) {
            if (item.observation === "observed") { settled.observed++; if (item.state === "accepted-awaiting-visibility" || item.state === "unchanged") settled.confirmed++; }
            if (item.state === "unknown") settled.unknown++;
            if (item.observation === "superseded") settled.superseded++;
            if (item.state === "rejected" || item.result?.outcome === "blocked") settled.rejected++;
            settled.reload ||= Boolean(item.reloadRequired || sessionStopReason(item.result) === "reload-required");
          }
        }
        const halt = haltReason(receipt.items.filter(item => !carried?.has(item.imageId)));
        if (halt) { notSent(allIds.slice(offset + BATCH_POLICY.maxTargets), halt); break; }
        if (receipt.blocked || receipt.items.some(item => !carried?.has(item.imageId) && (item.result?.outcome === "blocked" || item.state === "stopped" && !stopped.has(ownerOf(item.imageId).id)))) {
          if (groupedAction) notSent(allIds.slice(offset + BATCH_POLICY.maxTargets), "unavailable");
          break;
        }
      }
      // Items from before the reload keep their outcomes even if this life sent nothing.
      if (resumed?.restored.size && !carriedUsed) progress.get(id)?.items.push(...[...resumed.restored.values()].map(item =>
        item.observation === "pending" ? { ...item, observation: "unavailable" as const } : item));
      store.setState(state => {
        const saves = new Map(state.saves);
        for (const member of group) {
          const completed = progress.get(member.id)!;
          if (groupedAction) {
            const byId = new Map(completed.items.map(item => [item.imageId, item]));
            completed.items = member.intent.targetIds.map(imageId => byId.get(imageId) ?? { imageId, state: "stopped" });
          }
          saves.set(member.id, { ...saves.get(member.id)!, ...completed, settled: undefined, state: "finished",
            ...(stopped.has(member.id) ? { message: "Stopped remaining; submitted outcomes retained" } : {}) });
        }
        let removedPills: Map<string, readonly string[]> | undefined;
        for (const member of group) {
          const source = pillSources.get(member.id), applied = pillApplications.get(member.id);
          if (!source && !applied) continue;
          const final = saves.get(member.id)!;
          if (final.excluded || final.items.length !== final.intent.targetIds.length || !final.items.every(item => item.observation === "observed" && (item.state === "unchanged" || item.state === "accepted-awaiting-visibility"))) continue;
          const history = removedPills ??= new Map(state.removedPills);
          if (applied && history.get(applied.key) === applied.captured) history.delete(applied.key);
          if (source && (final.intent.fieldId === "metadata_subjects" || final.intent.fieldId === "labels") && Array.isArray(final.intent.value)) {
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
      releaseWindow?.();
      for (const member of group) {
        if (!boundedProgress) { update(member.id, { state: "finished", message: "Save unavailable; no automatic retry" }); continue; }
        const active = running.get(member.id);
        const byId = new Map([...progress.get(member.id)?.items ?? [], ...active?.getSnapshot()?.items ?? []].map(item => [item.imageId, item]));
        active?.stopRemaining();
        active?.cancelObservation();
        const items = member.intent.targetIds.map(imageId => {
          const item = byId.get(imageId);
          if (!item || item.state === "queued") return { imageId, state: "not-started" as const };
          return { ...item, ...(item.state === "submitted" && { state: "unknown" as const }), ...(item.observation === "pending" && { observation: "unavailable" as const }) };
        });
        running.delete(member.id);
        update(member.id, { state: "finished", items, settled: undefined, ...(!groupedAction && { message: "Save unavailable; no automatic retry" }) });
      }
    } finally {
      for (const member of group) { reservations.get(member.id)?.(); reservations.delete(member.id); closeJournal(member.id); }
      releaseGates();
    }
  }
  return store;
}

export const metadataEditorStore = createMetadataEditorStore();

/** After a reload, continues this tab's recorded saves in their original order. */
export async function resumeMetadataWork(editor: typeof metadataEditorStore) {
  for (const record of readJournals("metadata")) editor.getState().resumeWork(record, await resumeJournal(record));
}

export function reportUploadFollowups(editor: typeof metadataEditorStore, operations: readonly { label: string; id: number | undefined }[], report: (rows: readonly import("./upload-jobs-store").UploadFollowup[]) => void) {
  const publish = () => {
    const { saves } = editor.getState();
    const rows = operations.map(operation => {
      const save = operation.id === undefined ? undefined : saves.get(operation.id);
      return { label: operation.label, summary: save ? metadataSaveStatus(save) : "Not sent",
        pending: Boolean(save && save.state !== "finished"), attention: !save || save.state === "finished"
          && (Boolean(save.message) || save.excluded > 0 || save.items.some(item => item.state === "unknown" || item.observation !== "observed")) };
    });
    if (operations.every(({ id }) => id === undefined || saves.get(id)?.state === "finished")) unsubscribe();
    report(rows);
  };
  const unsubscribe = editor.subscribe((next, previous) => {
    if (operations.some(({ id }) => id !== undefined && next.saves.get(id) !== previous.saves.get(id))) publish();
  });
  publish();
}