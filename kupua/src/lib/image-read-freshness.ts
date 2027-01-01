import type { Image } from "@/types/image";
import { attachedEnrichment, attachEnrichment, type EnrichmentFields } from "@/stores/enrichment-store";
import type { GridCommandResult } from "./grid-commands";
import { BATCH_POLICY } from "./batch-execution";
import { CONFIRMATION_READS } from "@/constants/tuning";

interface ReadEvidence {
  issued: number;
  projection: "lean" | "full";
  version?: number;
  leases?: Image["leases"];
  leaseWitness?: LeaseWitness;
  collections: Image["collections"];
  imageModified?: string;
}

interface LeaseWitness { version?: number; key: string }

interface CollectionFact {
  members: NonNullable<Image["collections"]>;
  key: string;
  issued: number;
  highWater?: number;
}

function collectionKey(members: Image["collections"]): string | undefined {
  if (members?.every(member => typeof member.pathId === "string")) return JSON.stringify(members.map(member => member.pathId).sort());
}

function collectionCurrent(floor: CollectionFact, stamp?: ReadEvidence): boolean {
  if (!stamp || stamp.issued < floor.issued) return false;
  const key = collectionKey(stamp.collections);
  if (key === undefined) return false;
  const version = Date.parse(stamp.imageModified ?? "");
  if (key !== floor.key) return floor.highWater !== undefined && version > floor.highWater;
  return stamp.issued === floor.issued || !Number.isFinite(version) || floor.highWater === undefined || version >= floor.highWater;
}

function observeCollections(fact: ImageFact, stamp: ReadEvidence): void {
  const key = collectionKey(stamp.collections);
  if (key === undefined || !stamp.collections) return;
  const version = Date.parse(stamp.imageModified ?? "");
  const previous = fact.collections?.highWater;
  fact.collections = { members: stamp.collections, key, issued: stamp.issued,
    highWater: Number.isFinite(version) ? Math.max(previous ?? version, version) : previous };
}

function collectionOverlay(fact: ImageFact, overlay: EnrichmentFields, advance = false): EnrichmentFields {
  if (!fact.collections) return overlay;
  const stamp = evidence.get(overlay);
  if (stamp && collectionCurrent(fact.collections, stamp)) {
    if (advance) observeCollections(fact, stamp);
    return overlay;
  }
  const safe = { ...overlay, actions: overlay.actions?.filter(action => action.name !== "add-collection"), removableCollections: undefined };
  copyImageRead(overlay, safe);
  if (withheldOverlays.has(overlay)) withheldOverlays.add(safe);
  return safe;
}

function leaseWitness(stamp?: ReadEvidence): LeaseWitness | undefined {
  const records = stamp?.leases?.leases;
  if (!stamp || !records) return undefined;
  if (!stamp.leaseWitness) {
    const version = Date.parse(stamp.leases?.lastModified ?? "");
    const key = JSON.stringify(records.map(lease => JSON.stringify([lease.id, lease.access, lease.startDate, lease.endDate,
      lease.notes, lease.leasedBy, lease.mediaId, lease.createdAt])).sort());
    stamp.leaseWitness = { version: Number.isFinite(version) ? version : undefined, key };
  }
  return stamp.leaseWitness;
}

function leaseCurrent(fact: ImageFact, stamp?: ReadEvidence): boolean {
  if (!fact.lease) return true;
  if (!stamp || stamp.issued < fact.lease.issued) return false;
  const incoming = leaseWitness(stamp);
  if (!incoming) return false;
  if (incoming.version !== undefined && fact.lease.highWater !== undefined && incoming.version > fact.lease.highWater) return true;
  return incoming.key === fact.lease.key && (incoming.version === undefined || fact.lease.version === undefined || incoming.version >= fact.lease.version);
}

function advanceLease(fact: ImageFact, stamp: ReadEvidence): void {
  if (!fact.lease) return;
  const incoming = leaseWitness(stamp);
  if (incoming?.version !== undefined && (fact.lease.version === undefined || incoming.version > fact.lease.version)) {
    Object.assign(fact.lease, incoming);
    fact.lease.highWater = Math.max(fact.lease.highWater ?? incoming.version, incoming.version);
  }
}

interface OperationEntry { command: "submitted" | GridCommandResult["outcome"]; before: { operation: number; command: ImageFact["command"] }; releasedAt?: number }

interface ImageFact {
  /** The maximum operation id ever admitted for the image: the issue cutoff, never lowered. */
  operation: number;
  command: "submitted" | GridCommandResult["outcome"];
  /** Operations admitted and not yet released, plus any that ended uncertain. */
  ops?: Map<number, OperationEntry>;
  /** Latest restored operation, retained when newer unsent work masks its cutoff. */
  restoredCutoff?: number;
  selectionRepairAttempted?: boolean;
  hasFloor: boolean;
  floor?: number;
  acceptedRead: number;
  lease?: LeaseWitness & { issued: number; operation: number; highWater?: number };
  collections?: CollectionFact;
  authorityRead: number;
  recoveryAuthorityOmission?: number;
  editsHref?: string;
  projection?: string;
  metadataWitness?: string | null;
  /** Fingerprints of concurrent writes acknowledged before the latest one: the source may show either. */
  otherWitnesses?: Set<string>;
  witnessContested?: boolean;
  availability?: { state: NonNullable<Image["__availability"]>; issued: number };
  lifecycleRead?: number;
  confirmedStates?: Map<ConfirmedKind, ConfirmedState>;
}

export type ConfirmedKind = "lifecycle" | "crop";
interface ConfirmedState { image: Image; holds: (image: Image) => boolean; version?: number; timer: ReturnType<typeof setTimeout> }

const facts = new Map<string, ImageFact>();
const queuedReservations = new Map<string, number>();
const watchedReads = new Set<Map<string, Image | undefined>>();

export function watchAcceptedImageReads(candidates: Map<string, Image | undefined>): () => void {
  watchedReads.add(candidates);
  return () => { watchedReads.delete(candidates); };
}

/** Image fields the user has edited since this page loaded; recorded work from before a reload must not overwrite them. */
const editedSinceLoad = new Set<string>();
export const editKey = (imageId: string, fieldId: string) => JSON.stringify([imageId, fieldId]);
export const noteEditedSinceLoad = (key: string) => { editedSinceLoad.add(key); };
export const wasEditedSinceLoad = (key: string) => editedSinceLoad.has(key);
const evidence = new WeakMap<object, ReadEvidence>();
const withheldOverlays = new WeakSet<EnrichmentFields>();
const overlayBodies = new WeakMap<EnrichmentFields, Image>();
const contradictedOverlay = (fact: ImageFact, overlay: EnrichmentFields) => {
  const body = overlayBodies.get(overlay);
  return !!body && contradictsConfirmedState(fact, body);
};
const batchReadSequences = new WeakMap<readonly Image[], number>();
const unavailableAuthority: EnrichmentFields = { resource: { links: [] }, actions: [] };
let sequence = 0;
const activeGroups = new Map<number, readonly string[]>();
const selectionRepairWaiters = new Map<number, { settled: Promise<void>; release: () => void }>();
const capacityWaiters: (() => void)[] = [];
let orderingRevision = 0;

function hasActiveOperation(fact: ImageFact): boolean {
  if (activeGroups.has(fact.operation)) return true;
  if (fact.ops) for (const operation of fact.ops.keys()) if (activeGroups.has(operation)) return true;
  return false;
}

export function captureImageRead(): number { return ++sequence; }
export function getImageReadSequence(value: object | undefined): number { return value ? evidence.get(value)?.issued ?? 0 : 0; }
/** Lean bodies come from Search or a grouped ID read; they are treated as able to lag a by-ID read, as Search can. */
export function isIndexedImageRead(image: Image): boolean { return evidence.get(image)?.projection === "lean"; }
const documentTime = (value?: string) => value == null ? -Infinity : Date.parse(value);

export function indexedImagePredatesFullRead(indexed: Image, full: Image): boolean {
  const hit = evidence.get(indexed);
  const read = evidence.get(full);
  if (indexed.id !== full.id || indexed.__availability || hit?.projection !== "lean" || read?.projection !== "full"
    || !isImageMetadataCurrent(full)) return false;
  // An indexed response can finish later (or even be issued later) and still see the pre-refresh document.
  const version = documentTime(read.imageModified);
  const indexedVersion = documentTime(hit.imageModified);
  if (version !== indexedVersion) return indexedVersion < version;
  // Thrall may apply an older event without advancing the image-wide timestamp.
  const leaseVersion = documentTime(read.leases?.lastModified);
  const indexedLeaseVersion = documentTime(hit.leases?.lastModified);
  const metadataVersion = read.version ?? -Infinity;
  const indexedMetadataVersion = hit.version ?? -Infinity;
  return indexedLeaseVersion <= leaseVersion && indexedMetadataVersion <= metadataVersion
    && (indexedLeaseVersion < leaseVersion || indexedMetadataVersion < metadataVersion);
}
export function stampImageBatchRead(images: readonly Image[], issued: number): void { batchReadSequences.set(images, issued); }
export function getImageBatchReadSequence(images: readonly Image[]): number | undefined { return batchReadSequences.get(images); }
export function hasImageFences(): boolean { return facts.size > 0; }
export function hasImageFence(id: string): boolean { return facts.has(id); }
export function isActionAuthorityPending(image: Image, overlay: EnrichmentFields | undefined): boolean {
  if (overlay !== unavailableAuthority || image.__availability || image.softDeletedMetadata) return false;
  const fact = facts.get(image.id);
  return !!fact && !fact.availability && hasActiveOperation(fact);
}
export function isPendingFormGrant(image: Image, selected: EnrichmentFields["resource"], attached: EnrichmentFields | undefined): boolean {
  const fact = facts.get(image.id);
  return !!fact && fact.operation > 0 && !fact.availability && !image.__availability && selected === unavailableAuthority.resource
    && !!attached?.resource && getImageReadSequence(attached) > 0 && getImageReadSequence(attached) < Math.max(fact.operation, fact.authorityRead)
    && retainsEditGrant(image.id, attached.resource);
}
const metadataLockTails = new Map<string, Promise<void>>();
/** Grid's metadata writes replace the whole map from a prior read, so two on one image must not overlap; resolves with an idempotent release. */
export async function lockImageMetadata(imageId: string): Promise<() => void> {
  const previous = metadataLockTails.get(imageId) ?? Promise.resolve();
  let open!: () => void;
  const tail = previous.then(() => new Promise<void>(resolve => { open = resolve; }));
  metadataLockTails.set(imageId, tail);
  await previous;
  return () => { open(); if (metadataLockTails.get(imageId) === tail) metadataLockTails.delete(imageId); };
}
export function getMetadataWriteWitness(id: string): string | null | undefined { return facts.get(id)?.metadataWitness; }
/** True when a source fingerprint is the state of the latest acknowledged write, or of a write that was in flight with it. */
export function isMetadataWitness(id: string, fingerprint: string | undefined): boolean {
  const fact = facts.get(id);
  return fingerprint !== undefined && !!fact && (fact.metadataWitness === fingerprint || !!fact.otherWitnesses?.has(fingerprint));
}
export function hasNewerImageOperation(id: string, operation: number): boolean { return (facts.get(id)?.operation ?? 0) > operation; }
export function getOrderingRevision(): number { return orderingRevision; }
export function hasOrderingUncertainty(): boolean { return facts.size > 0; }

export function getImageAvailability(id: string): Image["__availability"] { return facts.get(id)?.availability?.state; }

export function recordImageLifecycleRead(image: Image): void {
  const issued = getImageReadSequence(image);
  if (!issued) return;
  const existing = facts.get(image.id);
  if (!existing && facts.size >= BATCH_POLICY.maxTouchedImages) return;
  const fact = existing ?? { operation: 0, command: "blocked", hasFloor: false, acceptedRead: 0, authorityRead: 0 };
  fact.lifecycleRead = Math.max(fact.lifecycleRead ?? 0, issued);
  facts.set(image.id, fact);
  orderingRevision++;
}

const imageVersion = (image: Image) => { const parsed = Date.parse(image.lastModified ?? ""); return Number.isFinite(parsed) ? parsed : undefined; };

/**
 * Records a state confirmed by a realtime by-ID or grouped read. Search can return the pre-write body for about a second after,
 * so for `stateHoldMs` a lean body is accepted only if it agrees or the image has since changed. False at capacity.
 */
export function recordConfirmedState(image: Image, kind: ConfirmedKind, holds: (image: Image) => boolean): boolean {
  const existing = facts.get(image.id);
  if (!existing && facts.size >= BATCH_POLICY.maxTouchedImages) return false;
  const fact = existing ?? { operation: 0, command: "blocked", hasFloor: false, acceptedRead: 0, authorityRead: 0 };
  const states = fact.confirmedStates ??= new Map();
  clearTimeout(states.get(kind)?.timer);
  const state: ConfirmedState = { image, holds, version: imageVersion(image), timer: setTimeout(() => {
    if (states.get(kind) !== state) return;
    states.delete(kind);
    orderingRevision++;
    // A fact that only carried this hold must not keep using freshness capacity.
    if (!states.size && !fact.operation && !fact.hasFloor && !fact.authorityRead && !fact.availability && !fact.lifecycleRead
      && !fact.lease && !fact.collections && !fact.ops?.size && !queuedReservations.has(image.id) && facts.get(image.id) === fact) facts.delete(image.id);
  }, CONFIRMATION_READS.stateHoldMs) };
  states.set(kind, state);
  facts.set(image.id, fact);
  orderingRevision++;
  return true;
}

/** This tab's newest Delete/Undelete intent per image, as a read sequence: earlier reads cannot settle its Upload status. */
const lifecycleIntents = new Map<string, number>();
export function noteLifecycleIntent(ids: readonly string[]): void { for (const id of ids) lifecycleIntents.set(id, ++sequence); }
export function getLifecycleIntent(id: string): number | undefined { return lifecycleIntents.get(id); }
export function predatesLifecycleIntent(image: Image): boolean { return getImageReadSequence(image) < (lifecycleIntents.get(image.id) ?? 0); }

/** This tab's next acknowledged write of the same kind replaces its confirmed state, which would otherwise hide the result. */
export function clearConfirmedState(id: string, kind: ConfirmedKind): void {
  const states = facts.get(id)?.confirmedStates;
  const state = states?.get(kind);
  if (!state) return;
  clearTimeout(state.timer);
  states!.delete(kind);
  orderingRevision++;
}

function contradictsConfirmedState(fact: ImageFact | undefined, image: Image): boolean {
  if (!fact?.confirmedStates?.size || evidence.get(image)?.projection === "full") return false;
  const version = imageVersion(image);
  for (const state of fact.confirmedStates.values()) {
    if (!state.holds(image) && (state.version === undefined || version === undefined || version <= state.version)) return true;
  }
  return false;
}

/** The latest confirming body that no hold rejects; a lean one can contradict the image's other hold. */
function confirmedFallback(fact: ImageFact): Image | undefined {
  let latest: Image | undefined;
  for (const { image } of fact.confirmedStates?.values() ?? []) {
    if (!contradictsConfirmedState(fact, image) && (!latest || getImageReadSequence(image) > getImageReadSequence(latest))) latest = image;
  }
  return latest;
}

export function retainsEditGrant(id: string, resource: NonNullable<EnrichmentFields["resource"]>): boolean {
  const fact = facts.get(id);
  const href = resource.links.find(link => link.rel === "edits")?.href;
  return Boolean(href && (!fact || !fact.availability && (fact.authorityRead <= getImageReadSequence(resource) || fact.editsHref === href)));
}

export function recordImageAvailability(ids: readonly string[], state: NonNullable<Image["__availability"]>): void {
  const unique = new Set(ids);
  if (facts.size + [...unique].filter(id => !facts.has(id)).length > BATCH_POLICY.maxTouchedImages) throw new Error("Image freshness capacity exceeded");
  const issued = ++sequence;
  for (const id of unique) {
    const fact = facts.get(id) ?? { operation: 0, command: "blocked", hasFloor: false, acceptedRead: 0, authorityRead: 0 };
    fact.availability = { state: fact.availability?.state === "deleted" ? "deleted" : state, issued };
    fact.authorityRead = issued;
    facts.set(id, fact);
  }
  if (unique.size) orderingRevision++;
}

export function unavailableImage(id: string, state: NonNullable<Image["__availability"]>, previous?: Image): Image {
  if (previous?.__availability === state) return previous;
  const image: Image = { id, __availability: state, uploadTime: previous?.uploadTime ?? "", uploadedBy: "",
    metadata: {}, __aiScore: previous?.__aiScore,
    source: { mimeType: previous?.source?.mimeType ?? "", dimensions: previous?.source?.dimensions ?? { width: 1, height: 1 },
      orientedDimensions: previous?.source?.orientedDimensions } };
  if (previous) copyImageRead(previous, image);
  return image;
}

export function stampImageRead(image: Image, overlay: EnrichmentFields | undefined, issued: number, projection: ReadEvidence["projection"]): void {
  const parsed = Date.parse(image.userMetadata?.lastModified ?? "");
  const stamp = { issued, projection, version: Number.isFinite(parsed) ? parsed : undefined, leases: image.leases,
    collections: image.collections, imageModified: image.lastModified };
  evidence.set(image, stamp);
  if (overlay) { evidence.set(overlay, stamp); overlayBodies.set(overlay, image); }
  if (overlay?.resource) evidence.set(overlay.resource, stamp);
}

export function isLabelAuthorityCurrent(id: string, resource: NonNullable<EnrichmentFields["resource"]>): boolean {
  const fact = facts.get(id);
  if (!fact) return true;
  if (fact.availability) return false;
  if (!fact.operation && !fact.authorityRead && !fact.hasFloor) return true;
  const stamp = evidence.get(resource);
  return Boolean(currentAuthorityStamp(fact, stamp)
    && (!fact.hasFloor || stamp.issued === fact.acceptedRead
      || (stamp.version !== undefined && fact.floor !== undefined && stamp.version >= fact.floor)));
}

function currentAuthorityStamp(fact: ImageFact, stamp: ReadEvidence | undefined): stamp is ReadEvidence {
  return !!stamp && !fact.availability && leaseCurrent(fact, stamp) && stamp.issued >= Math.max(fact.operation, fact.authorityRead);
}

/** Check read order and lease before accepting a new body and its grant together. */
export function isImageAuthorityReadCurrent(id: string, resource: NonNullable<EnrichmentFields["resource"]>): boolean {
  const fact = facts.get(id);
  const stamp = evidence.get(resource);
  return !!fact && currentAuthorityStamp(fact, stamp) && stamp.issued > (fact.recoveryAuthorityOmission ?? 0);
}

/** An omitted recovery target is not a deletion, but older polls cannot restore its grant. */
export function noteRecoveryAuthorityOmission(id: string, issued: number): void {
  const fact = facts.get(id);
  if (fact && issued > (fact.recoveryAuthorityOmission ?? 0)) fact.recoveryAuthorityOmission = issued;
}

export function copyImageRead(source: object, target: object): void {
  const stamp = evidence.get(source);
  if (stamp) evidence.set(target, stamp);
}

export function ensureImageRead(image: Image, issued: number, projection: ReadEvidence["projection"] = "lean", overlay?: EnrichmentFields): void {
  if (!evidence.has(image)) stampImageRead(image, overlay, issued, projection);
}

export function fullProjectionMatches(full: Image, lean: Image): boolean {
  const fullStamp = evidence.get(full);
  const leanStamp = evidence.get(lean);
  return fullStamp?.projection === "full" && (leanStamp?.version === undefined
    || (fullStamp.version !== undefined && fullStamp.version >= leanStamp.version));
}

export function withholdImageAuthority(id: string): void {
  const fact = facts.get(id);
  if (fact) { fact.authorityRead = ++sequence; fact.editsHref = undefined; }
}

export function watchQueuedLabelTargets(ids: readonly string[]): (() => void) | undefined {
  const unique = [...new Set(ids)];
  const missing = unique.filter(id => !facts.has(id));
  if (facts.size + missing.length > BATCH_POLICY.maxTouchedImages) return undefined;
  for (const id of missing) {
    const fact: ImageFact = { operation: 0, command: "blocked", hasFloor: false, acceptedRead: 0, authorityRead: 0 };
    facts.set(id, fact);
  }
  for (const id of unique) queuedReservations.set(id, (queuedReservations.get(id) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const id of unique) {
      const count = (queuedReservations.get(id) ?? 1) - 1;
      if (count) queuedReservations.set(id, count);
      else {
        queuedReservations.delete(id);
        const fact = facts.get(id);
        if (fact) { fact.metadataWitness = undefined; fact.otherWitnesses = undefined; }
        if (fact && !fact.operation && !fact.hasFloor && !fact.authorityRead && !fact.availability && !fact.confirmedStates?.size) facts.delete(id);
      }
    }
  };
}

/** Removes only this operation's own still-submitted entries. The cutoff returns to its prior value only while this operation is still the maximum, so a newer or concurrent operation's cutoff is never lowered. */
export function discardUnsentLabelTargets(operation: number, unsent: readonly string[]): void {
  for (const id of unsent) {
    const fact = facts.get(id);
    const entry = fact?.ops?.get(operation);
    if (!fact || entry?.command !== "submitted") continue;
    fact.ops!.delete(operation);
    // Entries that would restore to this discarded operation restore to what preceded it.
    for (const other of fact.ops!.values()) if (other.before.operation === operation) other.before = entry.before;
    if (fact.operation === operation) { fact.operation = entry.before.operation; fact.command = entry.before.command; }
    if (!entry.before.operation && !fact.ops!.size && !fact.hasFloor && !fact.authorityRead && !fact.availability && !queuedReservations.has(id) && !fact.confirmedStates?.size) facts.delete(id);
  }
}

/**
 * True while only this tab's own operation withholds the image's edit grant and the last-known grant is retained.
 * An uncertain earlier write keeps the fence. This is a presentation hint: every save re-reads and re-checks the grant when it is sent.
 */
export function isEditGrantRetained(image: Image, selected: EnrichmentFields["resource"], attached: EnrichmentFields | undefined): boolean {
  return facts.get(image.id)?.command !== "unknown" && isPendingFormGrant(image, selected, attached);
}

export function admitLabelObservation(ids: readonly string[], restored?: ReadonlyMap<string, unknown>): number | "busy" | "target-limit" | "freshness-capacity" {
  if (ids.length > BATCH_POLICY.maxObservationTargets) return "target-limit";
  if (activeGroups.size >= BATCH_POLICY.maxActiveGroups
    || [...activeGroups.values()].reduce((total, targets) => total + targets.length, ids.length) > BATCH_POLICY.maxActiveObservationTargets) return "busy";
  if (facts.size + ids.filter(id => !facts.has(id)).length > BATCH_POLICY.maxTouchedImages) return "freshness-capacity";
  const operation = ++sequence;
  for (const id of ids) {
    const previous = facts.get(id);
    const ops = previous?.ops ?? new Map<number, OperationEntry>();
    // Released operations that stayed unanswered or uncertain are forgotten once their window has passed.
    for (const [staleOperation, stale] of ops) if (stale.releasedAt !== undefined && Date.now() - stale.releasedAt > BATCH_POLICY.commandTimeoutMs * 4) ops.delete(staleOperation);
    ops.set(operation, { command: "submitted", before: { operation: previous?.operation ?? 0, command: previous?.command ?? "blocked" } });
    facts.set(id, { hasFloor: false, acceptedRead: 0, authorityRead: 0, ...previous,
      operation, command: "submitted", ops, ...(restored?.has(id) && { restoredCutoff: operation }) });
  }
  activeGroups.set(operation, [...ids]);
  if (ids.length > 0) orderingRevision++;
  return operation;
}

export function recordLabelOutcome(operation: number, id: string, outcome: GridCommandResult["outcome"], metadataWitness?: string | null): void {
  const fact = facts.get(id);
  const entry = fact?.ops?.get(operation);
  if (!fact || !entry && fact.operation !== operation) return;
  if (entry) entry.command = outcome;
  if (fact.operation === operation) fact.command = outcome;
  if (metadataWitness !== undefined) {
    const next = queuedReservations.has(id) ? metadataWitness : undefined;
    // A witness recorded while another write was in flight is not authoritative: the server may apply the two in either order.
    fact.otherWitnesses = fact.witnessContested && typeof fact.metadataWitness === "string" && typeof next === "string"
      ? new Set([...fact.otherWitnesses ?? [], fact.metadataWitness]) : undefined;
    fact.metadataWitness = next;
    fact.witnessContested = !!fact.ops && [...fact.ops.values()].some(other => other !== entry && other.command === "submitted");
  }
}

/** An uncertain metadata write supplies no fingerprint: an earlier write's witness must not make a later overwrite wait for a state that may never appear. */
export function clearMetadataWitness(id: string): void {
  const fact = facts.get(id);
  if (fact) { fact.metadataWitness = undefined; fact.otherWitnesses = undefined; }
}

export function recordObservedMetadataWitness(operation: number, id: string, witness: string | undefined): void {
  const fact = facts.get(id);
  if (fact && (fact.operation === operation || fact.ops?.has(operation)) && fact.metadataWitness === null && witness !== undefined && queuedReservations.has(id)) {
    fact.metadataWitness = witness;
  }
}

export function releaseLabelObservation(operation: number): void {
  for (const id of activeGroups.get(operation) ?? []) {
    const entry = facts.get(id)?.ops?.get(operation);
    // A write still unanswered at release may yet be recorded as uncertain; keep it until pruned.
    if (entry?.command === "submitted" || entry?.command === "unknown") entry.releasedAt = Date.now();
    else facts.get(id)?.ops?.delete(operation);
  }
  activeGroups.delete(operation);
  selectionRepairWaiters.get(operation)?.release();
  selectionRepairWaiters.delete(operation);
  for (const wake of capacityWaiters.splice(0)) wake();
}

/** Resolves the next time an observation group is released; admission "busy" queues on it instead of refusing. */
export function nextObservationCapacity(): { ready: Promise<void>; cancel: () => void } {
  let wake!: () => void;
  const ready = new Promise<void>(resolve => { wake = resolve; });
  capacityWaiters.push(wake);
  return { ready, cancel: () => { const at = capacityWaiters.indexOf(wake); if (at >= 0) capacityWaiters.splice(at, 1); wake(); } };
}

export function protectsImageOmission(id: string, issued: number): boolean {
  const fact = facts.get(id);
  return Boolean(fact && (fact.availability || issued < Math.max(fact.operation, fact.acceptedRead)));
}

/** A selection body predating a recovered cutoff may get one replacement read. */
export function canRepairSelectionRead(image: Image): boolean {
  const fact = facts.get(image.id);
  const stamp = evidence.get(image);
  return Boolean(fact?.restoredCutoff && !fact.selectionRepairAttempted && !fact.availability && stamp && stamp.issued < fact.restoredCutoff);
}

export function markSelectionReadRepairAttempted(id: string): void {
  const fact = facts.get(id);
  if (fact) fact.selectionRepairAttempted = true;
}

/** A still-active observation can advance the edit grant without publishing its read. */
export function selectionRepairBlockers(id: string): Promise<void>[] {
  const blockers: Promise<void>[] = [];
  for (const operation of facts.get(id)?.ops?.keys() ?? []) {
    if (!activeGroups.has(operation)) continue;
    let waiter = selectionRepairWaiters.get(operation);
    if (!waiter) {
      let release!: () => void;
      const settled = new Promise<void>(resolve => { release = resolve; });
      waiter = { settled, release };
      selectionRepairWaiters.set(operation, waiter);
    }
    blockers.push(waiter.settled);
  }
  return blockers;
}

export function isImageMetadataCurrent(image: Image, ...overlays: (EnrichmentFields | undefined)[]): boolean {
  const fact = facts.get(image.id);
  if (image.__availability || fact?.availability) return false;
  if (!fact?.hasFloor) return true;
  const stamp = evidence.get(image);
  const atFloor = stamp?.issued === fact.acceptedRead
    || (stamp?.version !== undefined && fact.floor !== undefined && stamp.version >= fact.floor);
  return atFloor && leaseCurrent(fact, stamp) && !overlays.some(overlay => {
    const incoming = overlay && evidence.get(overlay);
    return incoming?.version !== undefined && stamp?.version !== undefined && incoming.version > stamp.version;
  });
}

export function needsImageRead(image: Image): boolean {
  const fact = facts.get(image.id);
  if (!fact || fact.availability || hasActiveOperation(fact)
    || (!fact.operation && !fact.authorityRead && !fact.hasFloor)) return false;
  const stamp = evidence.get(image);
  return !isImageMetadataCurrent(image) || !stamp || stamp.issued < Math.max(fact.operation, fact.authorityRead);
}

export function acceptImageRead(image: Image, current?: Image): Image | undefined {
  return acceptRead(image, current);
}

const metadataProjection = (image: Image) => JSON.stringify([image.metadata, image.userMetadata, image.usageRights]);

/** True when only read order rejected an equivalent, versioned preflight body. */
export function isEquivalentOvertakenRead(image: Image, observed: Image): boolean {
  const fact = facts.get(image.id);
  const stamp = evidence.get(image);
  const newer = evidence.get(observed);
  return !!fact?.hasFloor && !fact.availability && !image.__availability && observed.id === image.id
    && !!stamp && !!newer && stamp.projection === newer.projection
    && stamp.issued >= fact.operation && stamp.issued < fact.acceptedRead && newer.issued === fact.acceptedRead
    && stamp.version !== undefined && stamp.version === fact.floor && leaseCurrent(fact, stamp)
    && metadataProjection(image) === fact.projection;
}

function acceptRead(image: Image, current?: Image, confirmedLeaseOperation?: number, confirmedCollections = false): Image | undefined {
  const fact = facts.get(image.id);
  if (!fact) return image;
  if (contradictsConfirmedState(fact, image)) {
    if (current && !contradictsConfirmedState(fact, current) && isImageMetadataCurrent(current)
      && (!fact.collections || collectionKey(current.collections) === fact.collections.key)) return current;
    // The confirming body still has to pass every other fence.
    const fallback = confirmedFallback(fact);
    return fallback && acceptRead(fallback, current);
  }
  const stamp = evidence.get(image);
  if (fact.lifecycleRead && (!stamp || stamp.issued < fact.lifecycleRead)) {
    return current && getImageReadSequence(current) >= fact.lifecycleRead ? current : undefined;
  }
  if (fact.availability && (fact.availability.state === "deleted" || !stamp || stamp.issued <= fact.availability.issued)) {
    return unavailableImage(image.id, fact.availability.state, current ?? image);
  }
  const retained = fact.availability ? unavailableImage(image.id, fact.availability.state, current ?? image)
    : current && isImageMetadataCurrent(current) && (!fact.collections || collectionKey(current.collections) === fact.collections.key) ? current : undefined;
  const confirmed = confirmedLeaseOperation !== undefined && (confirmedLeaseOperation === fact.operation || fact.ops?.has(confirmedLeaseOperation)) ? leaseWitness(stamp) : undefined;
  const replacesLease = confirmed && fact.lease?.operation !== confirmedLeaseOperation;
  if (!stamp || stamp.issued < fact.operation || (!replacesLease && !leaseCurrent(fact, stamp))) return retained;
  if (stamp.issued === fact.acceptedRead && !confirmed && !confirmedCollections && !fact.collections) return image;
  const projection = metadataProjection(image);
  if (fact.hasFloor && (stamp.version === undefined || (fact.floor !== undefined && stamp.version <= fact.floor))) {
    // A realtime read that is equivalent to a later indexed one is not older evidence.
    const sameProjection = (stamp.issued >= fact.acceptedRead || stamp.projection === "full") && stamp.version === fact.floor && projection === fact.projection;
    if (!sameProjection) return retained;
    // Equivalent to the body already accepted; it must not move the read-order floor backwards.
    if (stamp.issued < fact.acceptedRead) return image;
  }
  if (!fact.hasFloor || stamp.version !== fact.floor) orderingRevision++;
  fact.hasFloor = true;
  fact.floor = stamp.version;
  fact.acceptedRead = stamp.issued;
  fact.projection = projection;
  if (confirmed) {
    const previous = fact.lease?.highWater;
    const highWater = confirmed.version === undefined ? previous : Math.max(confirmed.version, previous ?? confirmed.version);
    fact.lease = { ...confirmed, issued: stamp.issued, operation: confirmedLeaseOperation!, highWater };
  }
  else advanceLease(fact, stamp);
  fact.availability = undefined;
  if (confirmedCollections || (fact.collections && collectionCurrent(fact.collections, stamp))) observeCollections(fact, stamp);
  else if (fact.collections && image.collections !== fact.collections.members) {
    const repaired = { ...image, collections: fact.collections.members };
    copyImageRead(image, repaired);
    const overlay = attachedEnrichment(image);
    if (overlay) attachEnrichment(repaired, collectionOverlay(fact, overlay));
    image = repaired;
  }
  if (watchedReads.size) for (const candidates of watchedReads) if (candidates.has(image.id)) candidates.set(image.id, image);
  return image;
}

export function acceptObservedImages(images: Image[], operation: number, confirmedLease?: (image: Image) => boolean, confirmedCollections?: (image: Image) => boolean): Image[] {
  return images.flatMap(image => {
    const owns = facts.get(image.id)?.operation === operation || !!facts.get(image.id)?.ops?.has(operation);
    if (!owns && !activeGroups.get(operation)?.includes(image.id)) return [];
    if (contradictsConfirmedState(facts.get(image.id), image)) return [];
    const membership = confirmedCollections?.(image);
    if (membership && !owns) return [];
    const accepted = acceptRead(image, undefined, confirmedLease?.(image) ? operation : undefined, membership);
    return accepted && !accepted.__availability ? [accepted] : [];
  });
}

export function acceptImageOverlay(id: string, overlay: EnrichmentFields, current?: EnrichmentFields): EnrichmentFields {
  const fact = facts.get(id);
  if (!fact) return overlay;
  if (fact.availability) return unavailableAuthority;
  if (contradictedOverlay(fact, overlay)) return current ?? unavailableAuthority;
  const stamp = evidence.get(overlay);
  if (fact.lifecycleRead && (!stamp || stamp.issued < fact.lifecycleRead)) {
    return current && getImageReadSequence(current) >= fact.lifecycleRead ? current : unavailableAuthority;
  }
  if (!leaseCurrent(fact, stamp)) {
    const previous = current && evidence.get(current);
    const cutoff = Math.max(fact.operation, fact.authorityRead);
    if (current && previous && previous.issued >= cutoff && leaseCurrent(fact, previous)
      && (!stamp || stamp.issued < cutoff || (JSON.stringify(current.resource) === JSON.stringify(overlay.resource)
        && JSON.stringify(current.actions) === JSON.stringify(overlay.actions)))) return current;
    if (stamp && stamp.issued >= cutoff) { fact.authorityRead = stamp.issued; fact.editsHref = undefined; }
    return unavailableAuthority;
  }
  if (!stamp || stamp.issued < Math.max(fact.operation, fact.authorityRead)) return current ? collectionOverlay(fact, current) : unavailableAuthority;
  if (withheldOverlays.has(overlay)) return overlay;
  const editsHref = overlay.resource?.links.find(link => link.rel === "edits")?.href;
  const retainedGrant = editsHref !== undefined && editsHref === fact.editsHref;
  fact.authorityRead = stamp.issued;
  fact.editsHref = undefined;
  if (fact.hasFloor && stamp.issued !== fact.acceptedRead && (stamp.version === undefined || fact.floor === undefined || stamp.version < fact.floor)) {
    if (retainedGrant) fact.editsHref = editsHref;
    const withheld = { ...overlay, resource: { links: [] }, actions: [], removableCollections: undefined };
    withheldOverlays.add(withheld);
    evidence.set(withheld, stamp);
    return withheld;
  }
  fact.editsHref = editsHref;
  advanceLease(fact, stamp);
  return collectionOverlay(fact, overlay, true);
}

export function resolveImageOverlay(image: Image, ...overlays: (EnrichmentFields | undefined)[]): EnrichmentFields | undefined {
  const fact = facts.get(image.id);
  if (image.__availability || fact?.availability) return unavailableAuthority;
  if (!fact) return overlays.find(overlay => overlay !== undefined);
  if (!isImageMetadataCurrent(image)) return unavailableAuthority;
  let accepted: EnrichmentFields | undefined;
  let latest = Math.max(fact.operation, fact.authorityRead);
  for (const overlay of overlays) {
    const stamp = overlay && evidence.get(overlay);
    if (overlay && stamp && stamp.issued >= latest && leaseCurrent(fact, stamp) && !contradictedOverlay(fact, overlay)) {
      latest = stamp.issued;
      accepted = fact.hasFloor && stamp.issued !== fact.acceptedRead && (stamp.version === undefined || fact.floor === undefined || stamp.version < fact.floor)
        ? unavailableAuthority : collectionOverlay(fact, overlay);
    }
  }
  return accepted ?? unavailableAuthority;
}

export function resetImageFreshnessForTests(): void {
  for (const fact of facts.values()) for (const state of fact.confirmedStates?.values() ?? []) clearTimeout(state.timer);
  lifecycleIntents.clear();
  metadataLockTails.clear();
  facts.clear();
  editedSinceLoad.clear();
  queuedReservations.clear();
  watchedReads.clear();
  activeGroups.clear();
  selectionRepairWaiters.clear();
  capacityWaiters.length = 0;
  orderingRevision = 0;
}