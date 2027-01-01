import { attachedEnrichment, type EnrichmentFields } from "@/stores/enrichment-store";
import type { GridCommandResult } from "./grid-commands";
import { findLink } from "@/dal/grid-api/argo";
import type { Image } from "@/types/image";
import { acceptImageOverlay, acceptObservedImages, admitLabelObservation, captureImageRead, clearMetadataWitness, copyImageRead, discardUnsentLabelTargets, ensureImageRead, fullProjectionMatches, getImageAvailability, getImageBatchReadSequence, getMetadataWriteWitness, hasNewerImageOperation, isLabelAuthorityCurrent, nextObservationCapacity, noteRecoveryAuthorityOmission, recordLabelOutcome, recordObservedMetadataWitness, releaseLabelObservation, retainsEditGrant } from "./image-read-freshness";
import { BATCH_POLICY, createBatchExecution } from "./batch-execution";
import type { EditItemContext, EditPriority, EditScheduler } from "./edit-scheduler";
import type { JournalItem, JournalRecord, WorkJournal } from "./work-journal";
import { BY_ID_CONFIRMATION_MAX, readConfirmations } from "./confirmation-read";

const SESSION_REFUSED = Symbol("session refused");

export interface MetadataEditTarget {
  archiveGrant?: boolean;
  collectionGrant?: boolean;
  resource?: EnrichmentFields["resource"];
  pending?: boolean;
}

let editSequence = 0;
export function nextEditSequence() { return ++editSequence; }

export const isNotSaved = (item: { state: string; result?: { outcome: string } }) => ["not-started", "queued", "stopped", "rejected"].includes(item.state) || item.result?.outcome === "blocked";

/** Refused before sending: the image's syndication lease is no longer the one the user approved replacing. */
export const isLeaseChanged = ({ result }: { result?: GridCommandResult }) => result?.outcome === "blocked" && result.reason === "syndication-lease-changed";

export function labelStepStatus(result?: GridCommandResult): string | undefined {
  if (!result || !("labelSteps" in result) || !result.labelSteps) return;
  const { rejected, notSent, uncertain } = result.labelSteps;
  const notSaved = rejected + notSent;
  return [notSaved && `${notSaved} not saved`, uncertain && `${uncertain} not confirmed`].filter(Boolean).join(", ");
}

export function sessionStopReason(result?: GridCommandResult): "disabled" | "reload-required" | undefined {
  if (result?.outcome === "acknowledged" && result.reloadRequired) return "reload-required";
  if (result?.outcome === "partial" && result.reason === "reload-required") return result.reason;
  if (result?.outcome === "blocked" && (result.reason === "disabled" || result.reason === "reload-required")) return result.reason;
  if (result && "status" in result && (result.status === 401 || result.status === 419)) return "reload-required";
}

export interface MetadataEditContext {
  targetIds: readonly string[];
  targets: ReadonlyMap<string, MetadataEditTarget>;
  pending?: boolean;
}

export function captureMetadataEditTargets(ids: readonly string[], targets: ReadonlyMap<string, MetadataEditTarget>) {
  return new Map(ids.map(id => {
    const source = targets.get(id)!.resource!;
    const resource = { links: source.links.map(({ rel, href }) => ({ rel, href })) };
    copyImageRead(source, resource);
    return [id, { resource, collectionGrant: targets.get(id)?.collectionGrant, archiveGrant: targets.get(id)?.archiveGrant }] as const;
  }));
}

/** `authenticatedOnly` families (labels) need no grant: any available target of a settled selection is eligible. */
export function metadataEditTargetCounts(context: MetadataEditContext, authenticatedOnly = false) {
  const ids = [...new Set(context.targetIds)];
  const counts = { selected: ids.length, eligible: 0, ineligible: 0, unresolved: 0, unavailable: 0 };
  for (const imageId of ids) {
    const target = context.targets.get(imageId);
    if (getImageAvailability(imageId)) counts.unavailable++;
    else if (authenticatedOnly) counts.eligible++;
    else if (context.pending || target?.pending || !target?.resource) counts.unresolved++;
    else if (target.archiveGrant ?? target.collectionGrant ?? findLink(target.resource, "edits")) {
      if (isLabelAuthorityCurrent(imageId, target.resource)) counts.eligible++;
      else counts.unresolved++;
    }
    else counts.ineligible++;
  }
  return counts;
}

export interface MetadataEditReceipt<Intent> {
  readonly intent: Readonly<Intent>;
  readonly mode: "disconnected" | "simulated" | "connected";
  readonly counts: Readonly<{ selected: number; eligible: number; ineligible: number; unresolved: number; unavailable: number }>;
  readonly blocked?: "read-only" | "capabilities" | "unsupported" | "busy" | "target-limit" | "freshness-capacity";
  readonly items: readonly Readonly<MetadataEditItem>[];
}

export interface MetadataEditItem {
  imageId: string;
  state: "not-started" | "queued" | "stopped" | "submitted" | "accepted-awaiting-visibility" | "unchanged" | "partial" | "rejected" | "unknown";
  result?: Readonly<GridCommandResult>;
  observation?: "pending" | "observed" | "deadline" | "unavailable" | "superseded";
  reloadRequired?: true;
}

/** Grid acknowledged the write; the short readback ended without seeing it, which is search-index lag and not a problem. Genuinely uncertain Rights-derived writes are excluded. */
/** Grid acknowledged the write but the readback did not show it (index lag) or could not run: acknowledged is saved. */
export const isSavedUnseen = (item: MetadataEditItem) => (item.state === "accepted-awaiting-visibility" || item.state === "unchanged") && (item.observation === "deadline" || item.observation === "unavailable")
  && !(item.result?.outcome === "acknowledged" && item.result.metadataFromRights && item.result.metadataFromRights !== "acknowledged");

export interface MetadataEditObservation {
  onReadError?: (error: unknown) => boolean;
  readImages: (ids: string[], signal: AbortSignal) => Promise<Image[]>;
  readSingleImage?: (id: string, signal: AbortSignal) => Promise<Image | undefined>;
  canRetainSingleImage?: (id: string) => boolean;
  publishImages: (images: Image[], options?: { retainUnselected: boolean }) => void;
  refreshRecoveredSelection?: (images: readonly Image[]) => void;
  standalone?: () => MetadataEditStandaloneOwner | undefined;
  publicationReady?: (image: Image) => boolean;
}

export interface MetadataEditStandaloneOwner {
  imageId: string;
  isCurrent: () => boolean;
  read: (signal: AbortSignal) => Promise<Image | undefined>;
  unavailable: () => void;
}

export function createMetadataEditExecution<Intent extends { targetIds: readonly string[] }, Command extends { imageId: string }>(
  behavior: {
    valid: (intent: Intent) => boolean;
    normalize: (intent: Intent) => Intent;
    unsupported: (intent: Intent) => boolean;
    command: (intent: Intent, imageId: string, resource: NonNullable<MetadataEditTarget["resource"]>) => Command;
    matches: (image: Image, intent: Intent, result: GridCommandResult | undefined) => boolean;
    metadataWitness?: (image: Image, intent: Intent) => string | undefined;
    /** Labels need only a signed-in session: no edit grant is required of the target. */
    authenticatedOnly?: (intent: Intent) => boolean;
    dispatchConcurrency?: number;
  },
  simulate?: (command: Command, item?: EditItemContext) => Promise<GridCommandResult>,
  observation?: MetadataEditObservation,
  mode: "simulated" | "connected" = "simulated",
  execution?: { pacing: { nextStart: number }; continueAfterLocalBlock?: boolean; pool?: { scheduler: EditScheduler; priority: EditPriority; family?: string; chain?: object; unfinishedLimit?: number };
    /** Called once the batch is queued with the scheduler, before any item has been sent. */
    onQueued?: () => void;
    journal?: ItemJournalHooks;
    /** Items from before a reload: shown and, when pending, observed, but never sent. */
    restored?: ReadonlyMap<string, MetadataEditItem> },
) {
  const batched = mode === "connected";
  let receipt: MetadataEditReceipt<Intent> | undefined;
  const listeners = new Set<() => void>();
  let observe = () => {};
  let cancelObservation = () => {};
  let operationId: number | undefined;
  const outcomes = new Map<string, GridCommandResult>();
  let aborted = false;
  let cancelCapacityWait: (() => void) | undefined;
  let waitingFor: readonly string[] | undefined;
  const earlyStops = new Set<string>();
  let stopRemaining = () => { aborted = true; cancelCapacityWait?.(); };
  let stopTargets = (ids: readonly string[]) => {
    for (const id of ids) earlyStops.add(id);
    if (cancelCapacityWait && waitingFor?.every(id => earlyStops.has(id))) { aborted = true; cancelCapacityWait(); }
  };
  let finishDispatch = () => {};
  let startDispatchClock = () => {};

  /** A busy observation budget queues the batch instead of refusing it. */
  async function admitQueued(ids: readonly string[]) {
    for (;;) {
      const admission = admitLabelObservation(ids, execution?.restored);
      if (admission !== "busy" || !batched) return admission;
      if (aborted) return "aborted" as const;
      const wait = nextObservationCapacity();
      cancelCapacityWait = wait.cancel;
      waitingFor = ids;
      await wait.ready;
      cancelCapacityWait = undefined;
      waitingFor = undefined;
      if (aborted) return "aborted" as const;
    }
  }

  function matchesExpectedMetadata(image: Image): boolean {
    return behavior.matches(image, receipt!.intent, receipt!.items.find(item => item.imageId === image.id)?.result);
  }

  function publish(next: MetadataEditReceipt<Intent>) {
    receipt = Object.freeze(next);
    for (const listener of listeners) listener();
  }

  function recordOutcome(imageId: string, result: GridCommandResult) {
    const queued = outcomes.size > 0;
    outcomes.set(imageId, result);
    if (queued) return;
    queueMicrotask(() => {
      if (!receipt) return;
      publish({ ...receipt, items: Object.freeze(receipt.items.map(item => {
        const result = outcomes.get(item.imageId);
        if (!result) return item;
        const state = result.outcome === "acknowledged" ? "accepted-awaiting-visibility"
          : result.outcome === "blocked" ? "not-started" : result.outcome;
        return Object.freeze({ ...item, state, result: Object.freeze({ ...result }),
          ...(item.observation === "pending" && (state === "rejected" || state === "not-started") && { observation: "unavailable" as const }) });
      })) });
      outcomes.clear();
      observe();
    });
  }

  function startObservation() {
    if (!observation || !receipt) return;
    const controller = new AbortController();
    const verified = new Map<string, Image>();
    const singletonReads = new WeakSet<Image>();
    const published = new Set<string>();
    const unavailable = new Set<string>();
    const superseded = new Set<string>();
    const refreshRecoveredSelection = execution?.restored?.size ? observation.refreshRecoveredSelection : undefined;
    let latestRecoveryReads: Image[] | undefined;
    let fullAttempted = false;
    let fullPending: { image: Image; owner: MetadataEditStandaloneOwner } | undefined;
    let settled = false;
    let running = false;
    let attempts = 0;
    let reloadRequired = false;
    let lastAttempt = -Infinity;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let dispatching = batched;
    let hardDeadlineAt = batched ? Infinity : Date.now() + BATCH_POLICY.observationWindowMs;
    let deadlineAt = hardDeadlineAt;
    let deadline: ReturnType<typeof setTimeout> | undefined = batched ? undefined : setTimeout(() => finish("deadline"), deadlineAt - Date.now());
    let clockStarted = false;
    // A queued batch's deadline counts from its first send, not from when it was queued.
    startDispatchClock = () => {
      if (!batched || clockStarted || settled) return;
      clockStarted = true;
      hardDeadlineAt = Date.now() + BATCH_POLICY.observationWindowMs + BATCH_POLICY.dispatchDeadlineMs;
      deadlineAt = hardDeadlineAt;
      clearTimeout(deadline);
      deadline = setTimeout(() => finish("deadline"), deadlineAt - Date.now());
    };

    function publishVerified() {
      let retentionBlocked = false;
      const ready = [...verified.values()].filter(image => {
        if (published.has(image.id)) return false;
        if (singletonReads.has(image) && observation!.canRetainSingleImage?.(image.id) === false) {
          verified.delete(image.id);
          retentionBlocked = true;
          return false;
        }
        return observation!.publicationReady?.(image) ?? true;
      });
      const accepted = acceptObservedImages(ready, operationId!, image => {
        const result = receipt?.items.find(item => item.imageId === image.id)?.result;
        return !!result && "expectedLeases" in result;
      }, image => {
        const result = receipt?.items.find(item => item.imageId === image.id)?.result;
        return !!result && "expected" in result
          && (Array.isArray(result.expected?.collections) || Array.isArray(result.expected?.filedCollections));
      });
      if (accepted.length) {
        const retainUnselected = ready.some(image => singletonReads.has(image) && accepted.some(acceptedImage => acceptedImage.id === image.id));
        if (retainUnselected) observation!.publishImages(accepted, { retainUnselected });
        else observation!.publishImages(accepted);
      }
      for (const image of accepted) {
        published.add(image.id);
        recordObservedMetadataWitness(operationId!, image.id, behavior.metadataWitness?.(image, receipt!.intent));
      }
      for (const image of ready) if (!published.has(image.id)) verified.delete(image.id);
      if (!settled && receipt && (accepted.length || superseded.size) && receipt.items.some(item => item.observation === "pending" && (published.has(item.imageId) || superseded.has(item.imageId)))) {
        publish({ ...receipt, items: Object.freeze(receipt.items.map(item => {
          if (item.observation !== "pending") return item;
          if (published.has(item.imageId)) return Object.freeze({ ...item, observation: "observed" as const });
          if (superseded.has(item.imageId)) return Object.freeze({ ...item, observation: "superseded" as const });
          return item;
        })) });
      }
      return retentionBlocked || accepted.length < ready.length;
    }

    finishDispatch = () => {
      if (settled) return;
      dispatching = false;
      clearTimeout(deadline);
      deadlineAt = Math.min(hardDeadlineAt, Date.now() + BATCH_POLICY.observationWindowMs);
      deadline = setTimeout(() => finish("deadline"), Math.max(0, deadlineAt - Date.now()));
      observe();
    };

    function standaloneUnavailable(owner: MetadataEditStandaloneOwner, reason: "deadline" | "unavailable" | "superseded" = "unavailable") {
      if (hasNewerImageOperation(owner.imageId, operationId!)) superseded.add(owner.imageId);
      else {
        if (reason === "unavailable") unavailable.add(owner.imageId);
        owner.unavailable();
      }
    }

    function finish(reason: "deadline" | "unavailable" | "superseded") {
      if (settled || !receipt) return;
      settled = true;
      stopRemaining();
      clearTimeout(deadline);
      clearTimeout(retry);
      controller.abort();
      observe = () => {};
      cancelObservation = () => {};
      if (fullPending) {
        if (!fullPending.owner.isCurrent()) verified.set(fullPending.image.id, fullPending.image);
        else standaloneUnavailable(fullPending.owner, reason);
      }
      publishVerified();
      if (reason === "deadline" && !reloadRequired && latestRecoveryReads?.length) {
        refreshRecoveredSelection?.(latestRecoveryReads.filter(image => !superseded.has(image.id)));
      }
      latestRecoveryReads = undefined;
      releaseLabelObservation(operationId!);
      publish({ ...receipt, items: Object.freeze(receipt.items.map(item => Object.freeze({
        ...item,
        ...(item.observation === "pending" && {
          ...(reloadRequired && { reloadRequired: true as const }),
          observation: published.has(item.imageId) ? "observed" as const : superseded.has(item.imageId) ? "superseded" as const : unavailable.has(item.imageId) ? "unavailable" as const
            : verified.has(item.imageId) ? "superseded" as const : reason,
        }),
      }))) });
      verified.clear();
    }

    cancelObservation = () => {
      verified.clear();
      fullPending = undefined;
      finish("superseded");
    };

    observe = () => {
      if (settled || running || !receipt) return;
      if (dispatching && attempts > 0) return;
      const queued = receipt.items.some(item => item.state === "queued");
      const ids = receipt.items.filter(item => item.observation === "pending" && !verified.has(item.imageId) && !unavailable.has(item.imageId) && !superseded.has(item.imageId)
        && (item.state === "accepted-awaiting-visibility" || item.state === "unchanged" || item.state === "partial" || item.state === "unknown"))
        .map(item => item.imageId);
      const submitted = queued || receipt.items.some(item => item.state === "submitted");
      if (!ids.length) {
        if (!submitted) {
          if (!batched && publishVerified()) observe();
          else finish("unavailable");
        }
        return;
      }
      if (!batched && attempts === BATCH_POLICY.observationAttempts) { finish("deadline"); return; }
      const delay = lastAttempt + BATCH_POLICY.observationIntervalMs - Date.now();
      if (delay > 0) {
        clearTimeout(retry);
        retry = setTimeout(() => observe(), delay);
        return;
      }
      attempts++;
      lastAttempt = Date.now();
      running = true;
      const issued = captureImageRead();
      const owner = observation!.readSingleImage ? observation!.standalone?.() : undefined;
      const byId = observation!.readSingleImage && !execution?.restored?.size && ids.length <= BY_ID_CONFIRMATION_MAX
        && ids.every(id => {
          const result = receipt!.items.find(item => item.imageId === id)?.result;
          return result?.outcome === "acknowledged" && !result.reloadRequired && !(owner?.imageId === id && owner.isCurrent())
            && observation!.canRetainSingleImage?.(id) !== false;
        });
      const consider = (images: Image[], missingAuthority?: Set<string>) => {
        for (const image of images) {
          if (!ids.includes(image.id)) continue;
          const overlay = attachedEnrichment(image);
          ensureImageRead(image, issued, byId ? "full" : "lean", overlay);
          if (overlay) {
            missingAuthority?.delete(image.id);
            acceptImageOverlay(image.id, overlay);
          }
          if (matchesExpectedMetadata(image)) {
            const owner = observation!.standalone?.();
            if (byId && observation!.canRetainSingleImage?.(image.id) === false) continue;
            // Detail opened on this image mid-round: the next round reads it through Detail's own path.
            if (byId && ids.length > 1 && owner?.imageId === image.id && owner.isCurrent()) continue;
            if (owner?.imageId === image.id && owner.isCurrent()) {
              if (!fullAttempted) {
                fullAttempted = true;
                fullPending = { image, owner };
              } else standaloneUnavailable(owner);
            } else verified.set(image.id, image);
            if (byId) singletonReads.add(image);
          } else {
            if (hasNewerImageOperation(image.id, operationId!)) {
              const witness = getMetadataWriteWitness(image.id);
              if (typeof witness === "string" && behavior.metadataWitness?.(image, receipt!.intent) === witness) superseded.add(image.id);
            }
            if (refreshRecoveredSelection && execution?.restored?.get(image.id)?.state === "unknown" && !superseded.has(image.id)) {
              // A non-matching read can refresh Details without observing the write.
              (latestRecoveryReads ??= []).push(image);
            }
          }
        }
      };
      // Each by-ID confirmation publishes as it arrives, so progress advances image by image.
      let refused = false;
      const read = byId && receipt.intent.targetIds.length === 1 ? observation!.readSingleImage!(ids[0], controller.signal).then(image => image ? [image] : [])
        : byId ? readConfirmations(ids, controller.signal, { grouped: observation!.readImages, byId: observation!.readSingleImage }, { onImages: images => {
        if (settled || !receipt || refused) return;
        consider(images);
        if (batched) publishVerified();
      }, onError: error => { refused ||= observation!.onReadError?.(error) === true; } }).then(() =>
        // A failed by-ID read only affects its image, which the next round reads again; a session refusal halts the round.
        refused ? Promise.reject(SESSION_REFUSED) : [] as Image[])
        : observation!.readImages(ids, controller.signal);
      void read.then(async images => {
        if (settled || !receipt) return;
        latestRecoveryReads = undefined;
        const missingAuthority = refreshRecoveredSelection ? new Set(ids.filter(id => execution?.restored?.has(id))) : undefined;
        consider(images, missingAuthority);
        if (missingAuthority?.size) {
          const started = getImageBatchReadSequence(images) ?? issued;
          for (const id of missingAuthority) noteRecoveryAuthorityOmission(id, started);
        }
        if (fullPending) {
          if (batched) publishVerified();
          if (settled) return;
          const pending = fullPending;
          let full: Image | undefined;
          try { if (pending.owner.isCurrent()) full = await pending.owner.read(controller.signal); }
          catch (error) { reloadRequired = observation!.onReadError?.(error) === true; full = undefined; }
          if (settled || !receipt) return;
          fullPending = undefined;
          const overlay = full && attachedEnrichment(full);
          if (full?.id === pending.image.id && overlay) acceptImageOverlay(full.id, overlay);
          if (!pending.owner.isCurrent()) verified.set(pending.image.id, pending.image);
          else if (full && full.id === pending.image.id && matchesExpectedMetadata(full)
            && fullProjectionMatches(full, pending.image)) verified.set(full.id, full);
          else standaloneUnavailable(pending.owner);
        }
        if (batched) publishVerified();
        running = false;
        observe();
      }, (error: unknown) => {
        if (settled) return;
        reloadRequired = error === SESSION_REFUSED || observation!.onReadError?.(error) === true;
        if (reloadRequired) { finish("unavailable"); return; }
        if (execution?.continueAfterLocalBlock && dispatching) {
          for (const id of ids) unavailable.add(id);
          running = false;
          observe();
        } else finish("unavailable");
      });
    };
    publish({ ...receipt, items: Object.freeze(receipt.items.map(item => Object.freeze({
      ...item, observation: execution?.restored?.get(item.imageId)?.observation ?? "pending" as const,
    }))) });
  }

  return {
    getSnapshot: () => receipt,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    cancelObservation: () => cancelObservation(),
    stopRemaining: () => stopRemaining(),
    stopTargets: (ids: readonly string[]) => stopTargets(ids),
    async confirm(input: Intent, targets: ReadonlyMap<string, MetadataEditTarget>): Promise<boolean> {
      if (receipt) return false;
      if (!behavior.valid(input)) return false;
      const intent = Object.freeze({ ...behavior.normalize(input), targetIds: Object.freeze([...new Set(input.targetIds)]) });
      const restored = execution?.restored;
      const sendIds = intent.targetIds.filter(id => !restored?.has(id));
      const counts = metadataEditTargetCounts({ targetIds: sendIds, targets }, behavior.authenticatedOnly?.(intent));
      let blocked: MetadataEditReceipt<Intent>["blocked"] = import.meta.env.VITE_USE_MEDIA_API !== "true" ? "read-only"
        : counts.ineligible || counts.unresolved || counts.unavailable ? "capabilities"
        : simulate && (batched ? sendIds.length > BATCH_POLICY.maxTargets
          : behavior.unsupported(intent)) ? "target-limit" : undefined;
      let restoreUnsent: typeof discardUnsentLabelTargets | undefined;
      let abortedBeforeAdmission = false;
      // Items restored from before a reload are never sent here; their recorded outcome settles the admission, and only an uncertain one keeps the image blocked.
      const settleRestored = (operation: number) => {
        for (const [imageId, item] of restored ?? []) {
          const result = item.result;
          const outcome: GridCommandResult["outcome"] = item.state === "stopped" || item.state === "not-started" ? "blocked"
            : !result || result.outcome === "acknowledged" && result.metadataFromRights === "unknown" ? "unknown"
            : result.outcome === "partial" ? "acknowledged" : result.outcome;
          recordLabelOutcome(operation, imageId, outcome);
        }
      };
      if (simulate && observation && !blocked) {
        if (batched) restoreUnsent = discardUnsentLabelTargets;
        let admission: Awaited<ReturnType<typeof admitQueued>> = admitLabelObservation(intent.targetIds, restored);
        if (admission === "busy" && batched) admission = await admitQueued(intent.targetIds);
        if (typeof admission === "number") { operationId = admission; settleRestored(admission); }
        else if (admission === "aborted") abortedBeforeAdmission = true;
        else blocked = admission;
      }
      const capturedTargets = captureMetadataEditTargets(simulate && !blocked ? sendIds : [], targets);
      const commands = [...capturedTargets].map(([imageId, target]) => behavior.command(intent, imageId, target.resource));
      publish({
        intent,
        mode: simulate ? mode : "disconnected",
        counts: Object.freeze(counts),
        blocked,
        items: Object.freeze(intent.targetIds.map((imageId) => restored?.get(imageId) ?? Object.freeze({ imageId,
          state: commands.length ? batched ? "queued" as const : "submitted" as const : "not-started" as const }))),
      });
      if (simulate && !blocked) {
        if (abortedBeforeAdmission) {
          publish({ ...receipt!, items: Object.freeze(receipt!.items.map(item => Object.freeze({ ...item, state: "stopped" as const }))) });
          return true;
        }
        const execute = async (command: Command, item?: EditItemContext) => {
          let result: GridCommandResult;
          const target = capturedTargets.get(command.imageId)!;
          const journal = execution?.journal;
          // Recorded as sending just before the write, so a reload never resends it; a mark that cannot be recorded vetoes the send.
          const context = item && journal ? { ...item, stopRequested: () => item.stopRequested() || journal.sending(command.imageId) === false } : item;
          try { result = mode === "connected" && ("operation" in command && command.operation === "set-archive" ? !target.archiveGrant || !!getImageAvailability(command.imageId) : "operation" in command && command.operation === "edit-memberships" ? !target.collectionGrant || !!getImageAvailability(command.imageId) : behavior.authenticatedOnly?.(intent) ? !!getImageAvailability(command.imageId) : !retainsEditGrant(command.imageId, target.resource))
            ? { outcome: "blocked", reason: "unavailable" } : await simulate(command, context); }
          catch { result = { outcome: "unknown" }; }
          // Nothing was sent; the scheduler reports it through the stopped hook.
          if (result.outcome === "blocked" && result.reason === "stopped") return result;
          const metadataWitness = "operation" in command && (command.operation === "edit-metadata" || command.operation === "edit-rights")
            && (result.outcome === "acknowledged" || result.outcome === "unchanged") ? result.metadataWitness ?? null : undefined;
          const uncertainMetadata = result.outcome === "acknowledged" && result.metadataFromRights === "unknown";
          if ("operation" in command && (command.operation === "edit-metadata" || command.operation === "edit-rights") && (result.outcome === "unknown" || uncertainMetadata)) clearMetadataWitness(command.imageId);
          if (operationId !== undefined) {
            if ("operation" in command && command.operation === "set-archive" && (result.outcome === "blocked" || result.outcome === "rejected")) restoreUnsent?.(operationId, [command.imageId]);
            else recordLabelOutcome(operationId, command.imageId, uncertainMetadata ? "unknown" : result.outcome === "partial" ? "acknowledged" : result.outcome, metadataWitness);
          }
          const reported = { ...result };
          if ("metadataWitness" in reported) delete reported.metadataWitness;
          recordOutcome(command.imageId, reported);
          return result;
        };
        if (batched) {
          const dispatch = createBatchExecution(commands, async (command, item) => {
            const result = await execute(command, item);
            if (result.outcome === "blocked" && result.reason === "stopped") return { stop: false, throttled: false, stopped: true };
            return { stop: !!sessionStopReason(result) || result.outcome === "blocked" && !execution?.continueAfterLocalBlock,
              throttled: "status" in result && result.status === 429,
              uncertain: result.outcome === "unknown" || result.outcome === "acknowledged" && result.metadataFromRights === "unknown" };
          }, {
            stopped: (unsent, reason) => {
              if (operationId !== undefined) restoreUnsent?.(operationId, unsent.map(command => command.imageId));
              const stoppedIds = new Set(unsent.map(command => command.imageId));
              publish({ ...receipt!, items: Object.freeze(receipt!.items.map(item => (item.state === "queued" || item.state === "submitted") && stoppedIds.has(item.imageId)
                ? Object.freeze(reason ? { ...item, state: "not-started" as const, observation: undefined, result: Object.freeze({ outcome: "blocked" as const, reason }) }
                  : { ...item, state: "stopped" as const, observation: undefined }) : item)) });
              observe();
            },
            started: command => {
              startDispatchClock();
              publish({ ...receipt!, items: Object.freeze(receipt!.items.map(item => item.imageId === command.imageId
                ? Object.freeze({ ...item, state: "submitted" as const }) : item)) });
            },
          }, execution?.pacing ?? { nextStart: 0 }, behavior.dispatchConcurrency, undefined,
            execution?.pool && { ...execution.pool, imageId: command => command.imageId });
          stopRemaining = dispatch.stopRemaining;
          stopTargets = ids => {
            const selected = new Set(ids);
            dispatch.stopMatching(command => selected.has(command.imageId));
          };
          startObservation();
          dispatch.start();
          if (earlyStops.size) stopTargets([...earlyStops]);
          execution?.onQueued?.();
          await dispatch.done;
          finishDispatch();
        } else {
          startObservation();
          await Promise.all(commands.map(command => execute(command)));
        }
      }
      return true;
    },
  };
}

export interface ItemJournalHooks {
  /** False vetoes the send: the mark could not be recorded. */
  sending: (imageId: string) => boolean | void;
  /** The Rights write was acknowledged; `before` is the metadata fingerprint the derived write must still find. */
  rights?: (imageId: string, before: string) => void;
  /** False vetoes the derived write: the mark could not be recorded. */
  derived?: (imageId: string) => boolean | void;
}

/** Mirrors an action's item states into its journal: before each send, and after each acknowledgement or outcome. */
export function createItemJournal(journal: WorkJournal, initial?: Readonly<Record<string, JournalItem>>, fieldId?: string) {
  const written = new Map<string, JournalItem>();
  const states = new Map<string, JournalItem>();
  const reasserts = new Map<string, Record<string, unknown>>();
  for (const [imageId, item] of Object.entries(initial ?? {})) {
    const { reassert, ...base } = item;
    states.set(imageId, base);
    if (reassert) reasserts.set(imageId, reassert);
    written.set(imageId, item);
  }
  // Receipts are re-offered whole on every event, so unchanged items are recognised without serialising them.
  const unchanged = (before: JournalItem, after: JournalItem) => {
    const finalBefore = before.final as MetadataEditItem | undefined, finalAfter = after.final as MetadataEditItem | undefined;
    return before.s === after.s && before.result === after.result && before.before === after.before && before.reassert === after.reassert
      && (finalBefore === finalAfter || !!finalBefore && !!finalAfter && finalBefore.state === finalAfter.state && finalBefore.observation === finalAfter.observation
        && finalBefore.result === finalAfter.result && finalBefore.reloadRequired === finalAfter.reloadRequired);
  };
  const put = (entries: [string, JournalItem][]): boolean => {
    const changed: [string, JournalItem][] = [];
    for (const [imageId, base] of entries) {
      states.set(imageId, base);
      const item = reasserts.has(imageId) ? { ...base, reassert: reasserts.get(imageId) } : base;
      const previous = written.get(imageId);
      if (previous && unchanged(previous, item)) continue;
      written.set(imageId, item);
      changed.push([imageId, item]);
    }
    return changed.length ? journal.setMany(changed) : true;
  };
  const hooks: ItemJournalHooks = {
    // A derived continuation keeps its Rights state until the derived write itself is sent.
    sending: imageId => states.get(imageId)?.s === "rights" || put([[imageId, { s: "sending" }]]),
    rights: (imageId, before) => { put([[imageId, { s: "rights", before }]]); },
    derived: imageId => put([[imageId, { s: "derived" }]]),
  };
  // Label observation compares the intent, never the merged list, which can be large and is the same for every image.
  const stripped = new WeakMap<object, object>();
  const kept = (result: GridCommandResult | undefined) => {
    if (fieldId !== "labels" || !result || !("expected" in result)) return result;
    let copy = stripped.get(result);
    if (!copy) { const { expected: _expected, ...rest } = result; stripped.set(result, copy = rest); }
    return copy as GridCommandResult;
  };
  const record = (items: readonly MetadataEditItem[]) => {
    put(items.flatMap((item): [string, JournalItem][] => {
      if (item.state === "queued" || item.state === "submitted") return [];
      if (item.observation !== "pending") return [[item.imageId, { s: "done", final: item }]];
      if (item.state === "unknown") return [[item.imageId, { s: "sending", result: kept(item.result) }]];
      if (item.result?.outcome === "acknowledged" && item.result.metadataFromRights === "unknown") return [[item.imageId, { s: "derived", result: item.result }]];
      return [[item.imageId, { s: "acked", result: kept(item.result) }]];
    }));
  };
  return {
    hooks,
    record,
    /** Records (or with undefined clears) the edits to set again after each image's derived Rights write. */
    reasserts: (entries: readonly [string, Record<string, unknown> | undefined][]) => {
      for (const [imageId, edits] of entries) if (edits) reasserts.set(imageId, edits); else reasserts.delete(imageId);
      return put(entries.map(([imageId]): [string, JournalItem] => [imageId, states.get(imageId) ?? { s: "unsent" }]));
    },
    removeReasserts: (imageId: string, fields: ReadonlySet<string>) => {
      const current = reasserts.get(imageId);
      if (!current || !Object.keys(current).some(field => fields.has(field))) return;
      const retained = Object.entries(current).filter(([field]) => !fields.has(field));
      if (retained.length) reasserts.set(imageId, Object.fromEntries(retained)); else reasserts.delete(imageId);
      put([[imageId, states.get(imageId) ?? { s: "unsent" }]]);
    },
    /** Ends items no operation has recorded, so a reload cannot resume them as unsent after a Stop or halt. */
    settleUnsent: (items: readonly MetadataEditItem[]) => record(items.filter(item => !states.has(item.imageId))),
    close: () => journal.close(),
  };
}

/** Splits a reloaded record: items to show or observe without sending, and Rights items whose derived write may continue. */
export function restoreJournalItems(record: JournalRecord, ids: readonly string[]) {
  const payload = record.payload as { origin?: unknown; liveOnly?: unknown } | null;
  const liveOnly = payload?.origin === "upload" && payload.liveOnly === true;
  const restored = new Map<string, MetadataEditItem>();
  const derivedAfter = new Map<string, string>();
  const reasserts = new Map<string, Record<string, unknown>>();
  for (const imageId of ids) {
    const entry = record.items[imageId];
    if (entry?.reassert && Object.keys(entry.reassert).length) reasserts.set(imageId, entry.reassert);
    if (!entry) { restored.set(imageId, { imageId, state: "unknown", result: { outcome: "unknown" }, observation: "pending" }); continue; }
    if (entry.s === "unsent") {
      if (liveOnly) restored.set(imageId, { imageId, state: "not-started", observation: "unavailable" });
      continue;
    }
    if (entry.s === "rights" && entry.before) { derivedAfter.set(imageId, entry.before); continue; }
    if (entry.s === "done" && entry.final) { restored.set(imageId, entry.final as MetadataEditItem); continue; }
    const result = entry.result as GridCommandResult | undefined;
    if (entry.s === "acked" && result && (result.outcome === "acknowledged" || result.outcome === "unchanged" || result.outcome === "partial")) {
      restored.set(imageId, { imageId, state: result.outcome === "acknowledged" ? "accepted-awaiting-visibility" : result.outcome, result, observation: "pending" });
      continue;
    }
    // Sent with no recorded answer: it may still land, so watch for it and never resend.
    restored.set(imageId, entry.s === "derived" || entry.s === "rights"
      ? { imageId, state: "accepted-awaiting-visibility", result: { outcome: "acknowledged", metadataFromRights: "unknown" }, observation: "pending" }
      : { imageId, state: "unknown", result: result ?? { outcome: "unknown" }, observation: "pending" });
  }
  return { restored, derivedAfter, reasserts };
}