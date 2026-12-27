import { create } from "zustand";
import { CONFIRMATION_READS, UPLOAD_BATCH_MAX_AGE_MS } from "@/constants/tuning";
import type { Image } from "@/types/image";
import { getLifecycleIntent, predatesLifecycleIntent } from "@/lib/image-read-freshness";
import { apiSearchVisible } from "@/dal/grid-api-search-adapter";
import { BATCH_POLICY } from "@/lib/batch-execution";
import { uploadBatchMembership } from "@/lib/browsing-context";
import { BATCH_STORAGE_PREFIX, loadUploadBatches, saveUploadBatch, useLocalPersistenceStore } from "@/lib/local-batch-storage";
import { mintKupuaKey } from "@/lib/orchestration/history-key";
import { observeGridUpload, observeUploadedImage, submitGridUpload, type AlreadyInGrid, type UploadSubmission } from "@/lib/upload-commands";
import { getLastGridSessionLoss, isGridSessionInvalidated, subscribeGridSessionChange } from "@/lib/grid-api-instance";
import { sessionCause } from "@/lib/operation-issues";
import { redactUploadError } from "@/lib/upload-error";
import { claimWork, continuesRecordedWork, holdWork } from "@/lib/work-journal";

export type UploadPhase = "waiting" | "preparing" | "transferring" | "processing" | "visibility" | "complete" | "deleted-duplicate" | "restored-duplicate" | "failed" | "blocked" | "uncertain" | "interrupted";
export type UploadFollowup = { label: string; summary: string; pending: boolean; attention: boolean; kind?: FollowupNeed["kind"]; notSent?: true; count?: number };
/** What a follow-up still owes the image, kept in the descriptor so a reload can say it; a copy only displays it. */
export type FollowupNeed = { kind: "description" | "labels"; outcome: "not-sent" | "unconfirmed" | "interrupted"; count?: number; cause?: "editing-off" | "session-lost"; lostAt?: number };
export type UploadAttempt = {
  id: string;
  name: string;
  size: number;
  phase: UploadPhase;
  statusId?: string;
  imageId?: string;
  processingComplete?: boolean;
  knownRestoredDuplicate?: true;
  interrupted?: boolean;
  submission?: UploadSubmission;
  alreadyInGrid?: AlreadyInGrid | true;
  message?: string;
  notificationDismissed?: boolean;
  /** Preset labels captured at submission, kept until follow-ups are sent so a reload can still send them. */
  presets?: readonly string[];
  serverError?: string;
  followups?: readonly UploadFollowup[];
  followupNeeds?: readonly FollowupNeed[];
  recoveredByVisibility?: true;
};
export type UploadBatch = { id: string; createdAt: number; restored?: boolean; submittedFileCount?: number; attempts: readonly UploadAttempt[] };
export const activeUploadPhases = new Set<UploadPhase>(["waiting", "preparing", "transferring", "processing", "visibility"]);
export const attentionUploadPhases = new Set<UploadPhase>(["failed", "blocked", "uncertain", "interrupted"]);
export const useUploadJobsStore = create<{ batches: readonly UploadBatch[]; activityAttemptIds: ReadonlySet<string> }>(() => ({ batches: [], activityAttemptIds: new Set() }));
const reportedProblems = new Map<string, Set<string>>();
/** When each attempt's follow-ups began, so a session loss can be told from an older one. */
const followupStarted = new Map<string, number>();
const followupSessions = new Map<string, ReturnType<typeof getLastGridSessionLoss>>();
export const useUploadPresets = create<{ labels: readonly string[] }>(() => ({ labels: [] }));
let runFollowups: ((imageId: string, filename: string | undefined, labels: readonly string[], report: (results: readonly UploadFollowup[]) => void, liveOnly?: true) => void) | undefined;

export function configureUploadFollowups(run: typeof runFollowups): void { runFollowups = run; }
const searchVisible = (ids: string[]) => apiSearchVisible(ids, AbortSignal.timeout(BATCH_POLICY.commandTimeoutMs));
/** The latest running check of each image, with the lifecycle intents it started under. */
const restoreChecks = new Map<string, ReadonlyMap<string, number | undefined>>();

export function reconcileRestoredUploadDuplicate(id: string): void {
  void reconcileRestoredDuplicates([id]);
}

/** Results update often, so an image already being checked for its current intent does not start another check. */
export function reconcileRestoredDuplicateResults(ids: readonly string[]): void {
  const idle = ids.filter(id => !restoreChecks.has(id) || restoreChecks.get(id)!.get(id) !== getLifecycleIntent(id));
  if (idle.length) void reconcileRestoredDuplicates(idle);
}

/** A restored duplicate's batch reads it through ordinary Search, so it leaves deleted-duplicate only once Search shows it restored. */
export async function reconcileRestoredDuplicates(ids: readonly string[], read: (ids: string[]) => Promise<readonly Image[]> = searchVisible,
  current: (id: string) => boolean = () => true): Promise<void> {
  const pending = deletedUploadDuplicateIds(ids);
  const intents = new Map([...pending].map(id => [id, getLifecycleIntent(id)]));
  for (const id of pending) restoreChecks.set(id, intents);
  try {
    for (const delay of CONFIRMATION_READS.indexAgreementScheduleMs) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (!pending.size || isGridSessionInvalidated()) return;
      const images = await read([...pending]).catch(() => []);
      // A later Delete or Undelete of the same image owns its status, and an earlier-issued read cannot settle it.
      const restored = images.filter(image => pending.has(image.id) && !image.softDeletedMetadata && image.userMetadata?.archived === true
        && getLifecycleIntent(image.id) === intents.get(image.id) && !predatesLifecycleIntent(image) && current(image.id)).map(image => image.id);
      for (const id of restored) pending.delete(id);
      if (restored.length && !isGridSessionInvalidated()) markUploadDuplicatesRestored(restored, { pending: false });
    }
  } finally {
    for (const id of intents.keys()) if (restoreChecks.get(id) === intents) restoreChecks.delete(id);
  }
}

export function deletedUploadDuplicateIds(ids: readonly string[]): Set<string> {
  const wanted = new Set(ids);
  return new Set(useUploadJobsStore.getState().batches.flatMap(batch => batch.attempts.flatMap(attempt =>
    attempt.phase === "deleted-duplicate" && attempt.statusId && wanted.has(attempt.statusId) ? [attempt.statusId] : [])));
}

/** `duplicates: false` leaves deleted duplicates in their batch until Search shows them restored. */
export function markUploadDuplicatesRestored(ids: readonly string[], { pending = true, duplicates = true } = {}): void {
  const restored = new Set(ids);
  for (const batch of useUploadJobsStore.getState().batches) {
    for (const attempt of batch.attempts) {
      if (attempt.phase === "deleted-duplicate" && attempt.statusId && restored.has(attempt.statusId)) {
        if (duplicates) update(attempt.id, { phase: "restored-duplicate", imageId: attempt.statusId });
      } else if (pending && activeUploadPhases.has(attempt.phase) && attempt.statusId && restored.has(attempt.statusId) && !attempt.knownRestoredDuplicate) {
        update(attempt.id, { knownRestoredDuplicate: true, presets: undefined });
      }
    }
  }
}
export const uploadPending = (attempt: UploadAttempt) => activeUploadPhases.has(attempt.phase) || attempt.followups?.some(result => result.pending) === true;
export const availableWithUnconfirmedTransfer = (attempt: UploadAttempt) => attempt.phase === "complete" && !attempt.recoveredByVisibility &&
  (attempt.submission ? attempt.submission.outcome === "uncertain" : Boolean(attempt.statusId));
export const uploadAttention = (attempt: UploadAttempt) => ((attempt.phase === "deleted-duplicate" || attempt.phase === "restored-duplicate") && attempt.submission?.outcome === "uncertain") || attentionUploadPhases.has(attempt.phase) || availableWithUnconfirmedTransfer(attempt)
  || attempt.followups?.some(result => result.attention) === true;
/** Batches with unfinished or undismissed-problem work are never pruned. */
export const outstandingBatch = (batch: UploadBatch) => batch.attempts.some(attempt => uploadPending(attempt)
  || uploadAttention(attempt) && !attempt.notificationDismissed);
const expiredBatch = (batch: UploadBatch) => Date.now() - batch.createdAt > UPLOAD_BATCH_MAX_AGE_MS && !outstandingBatch(batch);

function dropBatches(drop: (batch: UploadBatch) => boolean, removeDescriptors = true): void {
  const dropped = useUploadJobsStore.getState().batches.filter(drop);
  if (!dropped.length) return;
  const ids = new Set(dropped.map(batch => batch.id));
  const attemptIds = new Set(dropped.flatMap(batch => batch.attempts.map(attempt => attempt.id)));
  if (removeDescriptors) {
    for (const id of ids) { try { sessionStorage.removeItem(BATCH_STORAGE_PREFIX + id); } catch { /* storage unavailable */ } }
  }
  for (const id of attemptIds) { reportedProblems.delete(id); followupStarted.delete(id); followupSessions.delete(id); }
  uploadBatchMembership.setState(state => ({ batches: new Map([...state.batches].filter(([id]) => !ids.has(id))) }));
  useUploadJobsStore.setState(state => ({ batches: state.batches.filter(batch => !ids.has(batch.id)),
    activityAttemptIds: new Set([...state.activityAttemptIds].filter(id => !attemptIds.has(id))) }));
}
const files = new Map<string, { file: File; batchId: string; dispatchedHashes: Set<string> }>();
const skippedCopies = new Map<string, Set<string>>();

function flushSkippedCopies(): void {
  if (!skippedCopies.size) return;
  const skipped = new Map(skippedCopies);
  skippedCopies.clear();
  const skippedIds = new Set([...skipped.values()].flatMap(ids => [...ids]));
  useUploadJobsStore.setState(state => ({
    batches: state.batches.map(batch => {
      const ids = skipped.get(batch.id);
      return ids ? { ...batch, attempts: batch.attempts.filter(attempt => !ids.has(attempt.id)) } : batch;
    }),
    activityAttemptIds: new Set([...state.activityAttemptIds].filter(id => !skippedIds.has(id))),
  }));
  refreshLifecycle();
}
const ownedBatches = new Set<string>();
const requests = new Map<string, AbortController>();
const observation = new Map<string, { due: number; deadline?: number; unchanged?: number; last?: string }>();
const OBSERVE_FOR = 5 * 60_000;
const OBSERVE_INTERVAL = 2_000;
const OBSERVE_FAST_CHECKS = 16;
const OBSERVE_MAX_INTERVAL = 30_000;
const OBSERVE_START_GAP = 50;
const TRANSFER_VISIBILITY_INTERVAL = 15_000;
let nextObservationStart = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let transferring = false;
let cancelTransferRecovery: (() => void) | undefined;
let observing = false;
let lifecycleOwned = false;

function attemptById(id: string): UploadAttempt | undefined {
  return useUploadJobsStore.getState().batches.flatMap(batch => batch.attempts).find(attempt => attempt.id === id);
}

/** What currently needs the user on an attempt, so a later, different need can be told from one already dismissed. */
export function attentionItems(attempt: UploadAttempt): Set<string> {
  const items = new Set<string>();
  if (attentionUploadPhases.has(attempt.phase)) items.add(`phase:${attempt.phase}`);
  for (const result of attempt.followups ?? []) if (result.attention) items.add(`followup:${result.kind ?? ""}:${result.label}:${result.notSent === true || result.summary.startsWith("Not saved") ? "saved" : "confirmed"}`);
  return items;
}

/** A dismissed attempt that gains a new need is shown again. */
export function applyAttemptPatch(attempt: UploadAttempt, patch: Partial<UploadAttempt>): UploadAttempt {
  const next = { ...attempt, ...patch };
  if (attempt.notificationDismissed && !("notificationDismissed" in patch)) {
    const before = attentionItems(attempt);
    if ([...attentionItems(next)].some(item => !before.has(item))) next.notificationDismissed = false;
  }
  return next;
}

const presentationOnly = new WeakSet<UploadBatch>();
function update(id: string, patch: Partial<UploadAttempt>, unchangedDescriptor = false): void {
  useUploadJobsStore.setState(state => ({ batches: state.batches.map(batch => {
    if (!batch.attempts.some(attempt => attempt.id === id)) return batch;
    const next = { ...batch, attempts: batch.attempts.map(attempt => attempt.id === id ? applyAttemptPatch(attempt, patch) : attempt) };
    if (unchangedDescriptor) presentationOnly.add(next);
    return next;
  }) }));
  const attempt = attemptById(id);
  if (attempt) reportProblem(attempt);
  refreshLifecycle();
}

function needsOf(rows: readonly UploadFollowup[], since: number | undefined, prior: readonly FollowupNeed[] = []): FollowupNeed[] {
  const rank = { "not-sent": 0, unconfirmed: 1, interrupted: 2 } as const;
  const tally = new Map<FollowupNeed["kind"], Map<FollowupNeed["outcome"], number>>();
  for (const row of rows) {
    const outcome = row.notSent ? "not-sent" : row.pending ? "interrupted" : row.attention ? "unconfirmed" : undefined;
    if (!row.kind || !outcome) continue;
    const outcomes = tally.get(row.kind) ?? tally.set(row.kind, new Map()).get(row.kind)!;
    outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
  }
  return [...tally].map(([kind, outcomes]) => {
    const outcome = [...outcomes.keys()].sort((a, b) => rank[a] - rank[b])[0];
    // A need keeps the cause it was first given, so a later loss is not read back onto it.
    const earlier = prior.find(need => need.kind === kind && need.outcome === outcome);
    const cause = earlier ? { ...(earlier.cause && { cause: earlier.cause }), ...(earlier.lostAt !== undefined && { lostAt: earlier.lostAt }) }
      : outcome !== "interrupted" && since !== undefined ? sessionCause(outcome === "unconfirmed" ? "uncertain" : "not-sent", since) : {};
    return { kind, outcome, ...(kind === "labels" && outcome !== "interrupted" && { count: outcomes.get(outcome) }), ...cause };
  });
}

function updateFollowups(id: string, followups: readonly UploadFollowup[]): void {
  const attempt = attemptById(id);
  if (!attempt) return;
  const previous = attempt.followups;
  if (previous?.length === followups.length && followups.every((result, index) => {
    const prior = previous[index];
    return result.label === prior.label && result.summary === prior.summary
      && result.pending === prior.pending && result.attention === prior.attention;
  })) return;
  const needsAttentionOnReload = (items?: readonly UploadFollowup[]) => items?.some(item => item.pending || item.attention) ?? false;
  const needs = needsOf(followups, followupStarted.get(id), attempt.followupNeeds);
  const sameNeeds = JSON.stringify(needs) === JSON.stringify(attempt.followupNeeds ?? []);
  update(id, { followups, followupNeeds: needs.length ? needs : undefined }, needsAttentionOnReload(previous) === needsAttentionOnReload(followups) && sameNeeds);
}

function reportProblem(attempt: UploadAttempt): void {
  const queued = attempt.submission?.queued;
  const problems: { stage: string; message: string; serverError?: string; httpStatus?: number }[] = [];
  if (queued && queued !== "acknowledged") {
    problems.push({ stage: "queued", message: attempt.submission?.reason ?? `Queued status update ${queued}.`, httpStatus: attempt.submission?.httpStatus });
  }
  if (attentionUploadPhases.has(attempt.phase)) {
    const stage = attempt.phase === "failed" && attempt.submission?.outcome === "accepted" ? "processing" : attempt.submission?.stage ?? attempt.phase;
    problems.push({ stage, message: attempt.message ?? `Upload ${attempt.phase} during ${stage}.`, serverError: attempt.serverError,
      ...(!queued ? { httpStatus: attempt.submission?.httpStatus } : {}) });
  }
  const previous = reportedProblems.get(attempt.id) ?? new Set<string>();
  for (const problem of problems) {
    const diagnostic = { ...problem, message: redactUploadError(problem.message),
      ...(problem.serverError ? { serverError: redactUploadError(problem.serverError) } : {}) };
    const signature = JSON.stringify(diagnostic);
    if (previous.has(signature)) continue;
    previous.add(signature);
    reportedProblems.set(attempt.id, previous);
    console.error("[Upload]", { filename: redactUploadError(attempt.name), mediaId: attempt.statusId ?? attempt.imageId ?? null, ...diagnostic });
  }
}

export function acknowledgeUploadNavigation(): void {
  const state = useUploadJobsStore.getState();
  const visible = state.batches.flatMap(batch => batch.attempts).filter(attempt => state.activityAttemptIds.has(attempt.id));
  if (visible.length && visible.every(attempt => attempt.phase === "complete" && !uploadPending(attempt) && !uploadAttention(attempt))) {
    useUploadJobsStore.setState({ activityAttemptIds: new Set() });
  }
}

export function dismissUploadAttempt(id: string): void {
  const attempt = attemptById(id);
  if (!attempt || !uploadAttention(attempt)) return;
  update(id, { notificationDismissed: true });
  useUploadJobsStore.setState(state => ({ activityAttemptIds: new Set([...state.activityAttemptIds].filter(attemptId => attemptId !== id)) }));
}

/** One state change for a whole group, so a batch of thousands is one write, not one per attempt. */
export function dismissUploadAttempts(ids: readonly string[]): void {
  const wanted = new Set(ids);
  const dismissible = (attempt: UploadAttempt) => wanted.has(attempt.id) && uploadAttention(attempt);
  useUploadJobsStore.setState(state => ({
    batches: state.batches.map(batch => batch.attempts.some(dismissible)
      ? { ...batch, attempts: batch.attempts.map(attempt => dismissible(attempt) ? { ...attempt, notificationDismissed: true } : attempt) } : batch),
    activityAttemptIds: new Set([...state.activityAttemptIds].filter(id => !wanted.has(id))),
  }));
  refreshLifecycle();
}

function warnBeforeUnload(event: BeforeUnloadEvent): void {
  if (!hasActiveWork()) return;
  event.preventDefault();
  event.returnValue = "";
}

function hasActiveWork(): boolean {
  const issues = useLocalPersistenceStore.getState().batchIssues;
  return useUploadJobsStore.getState().batches.some(batch => !!issues[batch.id] || batch.attempts.some(attempt =>
    uploadPending(attempt)));
}

export function retainUploadBatches(): void {
  for (const batch of useUploadJobsStore.getState().batches) {
    saveUploadBatch(batch, uploadBatchMembership.getState().batches.get(batch.id)!.revision);
  }
  refreshLifecycle();
}

function refreshLifecycle(): void {
  if (hasActiveWork()) ownLifecycle();
  else if (lifecycleOwned) {
    window.removeEventListener("beforeunload", warnBeforeUnload);
    window.removeEventListener("pagehide", onPageHide);
    lifecycleOwned = false;
  }
}

// A back/forward-cache entry is not unloaded: its work continues when the page is shown again.
function onPageHide(event: PageTransitionEvent): void {
  if (!event.persisted) disposeUploadJobs();
}

function ownLifecycle(): void {
  if (lifecycleOwned || typeof window === "undefined") return;
  lifecycleOwned = true;
  window.addEventListener("beforeunload", warnBeforeUnload);
  window.addEventListener("pagehide", onPageHide);
}

export function submitUploadFiles(submitted: readonly File[]): string | undefined {
  if (!submitted.length) return undefined;
  dropBatches(expiredBatch);
  const id = `local-${mintKupuaKey()}`;
  const dispatchedHashes = new Set<string>();
  const attempts = [...submitted].sort((first, second) => first.name.localeCompare(second.name)).map(file => {
    const attemptId = mintKupuaKey();
    files.set(attemptId, { file, batchId: id, dispatchedHashes });
    return { id: attemptId, name: file.name, size: file.size, phase: "waiting" as const, presets: [...useUploadPresets.getState().labels] };
  });
  holdWork(`upload:${id}`);
  ownedBatches.add(id);
  useUploadJobsStore.setState(state => {
    const previous = state.batches.flatMap(batch => batch.attempts).filter(attempt => state.activityAttemptIds.has(attempt.id));
    const continuing = previous.some(uploadPending);
    const retained = previous.filter(attempt => continuing || uploadAttention(attempt));
    return { batches: [...state.batches, { id, createdAt: Date.now(), submittedFileCount: submitted.length, attempts }],
      activityAttemptIds: new Set([...retained.map(attempt => attempt.id), ...attempts.map(attempt => attempt.id)]) };
  });
  ownLifecycle();
  void transferNext();
  return id;
}

async function transferNext(): Promise<void> {
  if (transferring) return;
  transferring = true;
  try {
    for (const [id, { file, batchId, dispatchedHashes }] of files) {
      const controller = new AbortController();
      const recovery = new AbortController();
      const recoverySignal = AbortSignal.any([controller.signal, recovery.signal]);
      let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
      const cancelRecovery = () => { clearTimeout(recoveryTimer); recovery.abort(); };
      cancelTransferRecovery = cancelRecovery;
      requests.set(id, controller);
      update(id, { phase: "preparing" }, true);
      try {
        let reportedStatusId: string | undefined;
        let repeated = false;
        const startedAt = Date.now();
        const sessionLoss = getLastGridSessionLoss();
        let visibility: { imageId: string; hasDescription?: true } | undefined;
        const canRecover = () => !recoverySignal.aborted && !isGridSessionInvalidated() && getLastGridSessionLoss() === sessionLoss;
        const canAdvance = () => files.size > 1 && ![...files].some(([otherId, queued]) => otherId !== id && queued.file.name === file.name);
        const scheduleRecovery = (imageId: string, until: number) => {
          if (!canRecover() || Date.now() + TRANSFER_VISIBILITY_INTERVAL > until) return;
          recoveryTimer = setTimeout(async () => {
            if (!canRecover() || Date.now() >= until) return;
            if (canAdvance()) {
              const result = await observeUploadedImage(imageId, recoverySignal, paceVisibilityRead);
              if (result.outcome === "visible" && canRecover() && canAdvance() && Date.now() < until) {
                visibility = { imageId, hasDescription: result.hasDescription };
                controller.abort("transfer-image-verified");
                return;
              }
            }
            scheduleRecovery(imageId, until);
          }, TRANSFER_VISIBILITY_INTERVAL);
        };
        const submission = await submitGridUpload(file, (stage, statusId, alreadyInGrid) => {
          if (controller.signal.aborted) return;
          if (statusId) flushSkippedCopies();
          update(id, { phase: stage === "preparation" ? "preparing" : stage === "transfer" ? "transferring" : "processing",
            ...(statusId ? { statusId } : {}), ...(alreadyInGrid && { alreadyInGrid }) }, !alreadyInGrid && (!statusId || statusId === reportedStatusId));
          if (statusId) reportedStatusId = statusId;
        }, controller.signal, { shouldCheck: () => canRecover() && canAdvance(),
          dispatched: statusId => scheduleRecovery(statusId, Date.now() + OBSERVE_FOR), settled: cancelRecovery }, imageId => {
          repeated = dispatchedHashes.has(imageId);
          dispatchedHashes.add(imageId);
          return repeated;
        });
        if (repeated) {
          const skipped = skippedCopies.get(batchId) ?? new Set<string>();
          skipped.add(id);
          skippedCopies.set(batchId, skipped);
          continue;
        }
        flushSkippedCopies();
        if (visibility && controller.signal.reason === "transfer-image-verified" && !attemptById(id)?.interrupted) {
          if (attemptById(id)?.knownRestoredDuplicate) {
            update(id, { phase: "restored-duplicate", imageId: visibility.imageId, statusId: visibility.imageId, submission, presets: undefined });
            continue;
          }
          const presets = attemptById(id)?.presets;
          const eligible = presets !== undefined && !isGridSessionInvalidated() && getLastGridSessionLoss() === sessionLoss;
          const followups: UploadFollowup[] = [];
          if (presets && runFollowups) {
            const status = eligible ? { summary: "", pending: true, attention: false }
              : { summary: "Not saved. Open it to check.", pending: false, attention: true, notSent: true as const };
            if (!visibility.hasDescription && !attemptById(id)?.alreadyInGrid) {
              followups.push(submission.duplicateLookupUnavailable ? unresolvedDuplicateCaption : { kind: "description", label: "Description", ...status });
            }
            if (presets.length) followups.push({ kind: "labels", label: "Preset labels", count: presets.length, ...status });
          }
          const followupNeeds = needsOf(followups, undefined).map(need => need.kind === "labels" ? { ...need, count: presets?.length } : need);
          update(id, { phase: "complete", imageId: visibility.imageId, statusId: visibility.imageId, submission,
            recoveredByVisibility: true, presets: undefined, followups, followupNeeds: followupNeeds.length ? followupNeeds : undefined });
          if (eligible) startUploadFollowups(id, visibility.imageId, file.name, visibility.hasDescription, presets, true);
          continue;
        }
        // Authentication refusals reach here as server or failed outcomes too, so a loss during the transfer counts unless the file was refused for its size.
        const lostAt = submission.failureKind === "session" ? getLastGridSessionLoss()?.lostAt
          : (submission.outcome !== "accepted" || submission.queued && submission.queued !== "acknowledged") && submission.failureKind !== "size" ? sessionCause("not-sent", startedAt).lostAt : undefined;
        update(id, { submission: lostAt === undefined ? submission : { ...submission, lostAt }, statusId: submission.imageId ?? attemptById(id)?.statusId,
          message: controller.signal.reason === "stop-transfer" ? "Transfer stopped; its outcome is not confirmed. No automatic retry." : controller.signal.aborted ? "This page was interrupted. Check status before taking further action." : submission.reason,
          phase: controller.signal.aborted ? "uncertain" : submission.outcome === "accepted" ? "processing" : submission.outcome });
        if (submission.outcome === "accepted" && submission.imageId && !controller.signal.aborted) {
          followupSessions.set(id, sessionLoss);
          observation.set(id, { due: Date.now() });
          scheduleObservation();
        }
      } catch {
        flushSkippedCopies();
        update(id, { phase: "uncertain", message: "Upload was interrupted. No automatic retry was made." });
      } finally {
        cancelRecovery();
        cancelTransferRecovery = undefined;
        files.delete(id);
        requests.delete(id);
      }
    }
  } finally { flushSkippedCopies(); transferring = false; }
}

export function stopUploadTransfer(id: string): void {
  if (attemptById(id)?.phase !== "transferring" || !files.has(id)) return;
  update(id, { presets: undefined });
  requests.get(id)?.abort("stop-transfer");
}

const unresolvedDuplicateCaption = { kind: "description", label: "Description", summary: "Not saved. Could not check whether this image already existed.",
  pending: false, attention: true, notSent: true } as const;

function startUploadFollowups(id: string, imageId: string, filename: string, hasDescription: true | undefined, presets: readonly string[], liveOnly?: true): void {
  const attempt = attemptById(id);
  const descriptionWanted = !hasDescription && !attempt?.alreadyInGrid;
  if (!hasDescription && !descriptionWanted && !presets.length) return;
  followupStarted.set(id, Date.now());
  if (runFollowups) {
    const preserved: UploadFollowup = { label: "Filename description", summary: "Existing description preserved", pending: false, attention: false };
    const unavailable = descriptionWanted && attempt?.submission?.duplicateLookupUnavailable;
    const visibleFilename = descriptionWanted && !unavailable ? filename : undefined;
    const report = (followups: readonly UploadFollowup[]) => updateFollowups(id, [
      ...(hasDescription ? [preserved] : unavailable ? [unresolvedDuplicateCaption] : []), ...followups,
    ]);
    if (visibleFilename === undefined && !presets.length) report([]);
    else runFollowups(imageId, visibleFilename, presets, report, ...(liveOnly ? [liveOnly] as const : []));
  } else {
    const wanted: FollowupNeed[] = [...descriptionWanted ? [{ kind: "description" as const, outcome: "not-sent" as const, cause: "editing-off" as const }] : [],
      ...presets.length ? [{ kind: "labels" as const, outcome: "not-sent" as const, count: presets.length, cause: "editing-off" as const }] : []];
    update(id, { followups: [{ label: "Metadata", summary: "Not sent: editing disabled", pending: false, attention: false }], ...(wanted.length && { followupNeeds: wanted }) });
  }
}

function scheduleObservation(): void {
  if (timer) clearTimeout(timer);
  timer = undefined;
  if (observing || !observation.size || isGridSessionInvalidated()) return;
  let next: string | undefined;
  let due = Infinity;
  for (const [id, entry] of observation) {
    if (entry.due < due) { next = id; due = entry.due; }
  }
  if (next === undefined) return;
  const id = next;
  timer = setTimeout(() => { timer = undefined; void observeAttempt(id); }, Math.max(0, Math.max(due, nextObservationStart) - Date.now()));
}

async function paceVisibilityRead(signal: AbortSignal): Promise<void> {
  const delay = nextObservationStart - Date.now();
  if (delay > 0) {
    await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(wait); signal.removeEventListener("abort", finish); resolve(); };
      const wait = setTimeout(finish, delay);
      signal.addEventListener("abort", finish, { once: true });
      if (signal.aborted) finish();
    });
  }
  signal.throwIfAborted();
  nextObservationStart = Date.now() + OBSERVE_START_GAP;
}

async function observeAttempt(id: string): Promise<void> {
  const batch = useUploadJobsStore.getState().batches.find(batch => batch.attempts.some(attempt => attempt.id === id));
  const attempt = batch?.attempts.find(attempt => attempt.id === id);
  const window = observation.get(id);
  if (!batch || !attempt?.statusId || !window || isGridSessionInvalidated()) return;
  observing = true;
  if (attempt.phase !== "visibility") nextObservationStart = Date.now() + OBSERVE_START_GAP;
  const controller = new AbortController();
  requests.set(id, controller);
  try {
    let result = attempt.phase === "visibility" ? await observeUploadedImage(attempt.statusId, controller.signal, paceVisibilityRead)
      : await observeGridUpload(attempt.statusId, controller.signal);
    const status = result.outcome === "status" ? result.status : result.outcome;
    const completed = result.outcome === "status" && result.status === "COMPLETED";
    const checkingVisibility = attempt.phase === "visibility" || completed;
    if (completed && !controller.signal.aborted) {
      result = await observeUploadedImage(attempt.statusId, controller.signal, paceVisibilityRead);
    } else if (result.outcome === "missing" && attempt.phase !== "visibility" && !controller.signal.aborted) {
      const image = await observeUploadedImage(attempt.statusId, controller.signal, paceVisibilityRead);
      if (image.outcome === "visible" || image.outcome === "deleted-duplicate") result = image;
    }
    if (controller.signal.aborted || !observation.has(id)) return;
    if (result.outcome === "deleted-duplicate") {
      observation.delete(id);
      followupSessions.delete(id);
      update(id, { phase: "deleted-duplicate", imageId: attempt.statusId, message: undefined, presets: undefined });
    } else if (result.outcome === "visible" && attemptById(id)?.knownRestoredDuplicate) {
      observation.delete(id);
      followupSessions.delete(id);
      update(id, { phase: "restored-duplicate", imageId: attempt.statusId, message: undefined, presets: undefined });
    } else if (result.outcome === "visible") {
      // Only the tab that owns the batch sends follow-ups; another tab's recheck stays read-only.
      const sessionLoss = getLastGridSessionLoss();
      const ownsFollowup = ownedBatches.has(batch.id) && followupSessions.has(id);
      const interruptedSession = ownsFollowup && followupSessions.get(id) !== sessionLoss;
      const eligible = ownsFollowup && !interruptedSession && !isGridSessionInvalidated();
      const presets = eligible ? attemptById(id)?.presets : undefined;
      const descriptionExpected = runFollowups !== undefined || attempt.submission?.outcome !== "accepted";
      const missingDescription = !eligible && !attempt.alreadyInGrid && descriptionExpected && attempt.presets !== undefined && !result.hasDescription
        && !attempt.followupNeeds?.some(need => need.kind === "description");
      const lookupUnavailable = attempt.submission?.duplicateLookupUnavailable;
      const labelsUnconfirmed = !ownsFollowup && (!attempt.submission || attempt.submission.outcome === "uncertain");
      const missingLabels = !!attempt.presets?.length && (labelsUnconfirmed || interruptedSession && !!runFollowups)
        && !attempt.followupNeeds?.some(need => need.kind === "labels") && !attempt.followups?.some(row => row.kind === "labels");
      const lost = { outcome: "not-sent", cause: "session-lost", lostAt: sessionLoss?.lostAt } as const;
      observation.delete(id);
      followupSessions.delete(id);
      update(id, { phase: "complete", imageId: attempt.statusId, message: undefined, ...((presets || interruptedSession) && { presets: undefined }),
        ...((missingDescription || missingLabels) && {
          followups: [...attempt.followups ?? [],
            ...missingDescription ? [lookupUnavailable && !interruptedSession ? unresolvedDuplicateCaption : { kind: "description" as const, label: "Description",
              summary: interruptedSession ? "Not saved. Open it to check." : "Not confirmed. Open it to check.", pending: false, attention: true }] : [],
            ...missingLabels ? [{ kind: "labels" as const, label: "Preset labels",
              summary: labelsUnconfirmed ? "Not confirmed. Open it to check." : "Not saved. Open it to check.", pending: false, attention: true }] : []],
          followupNeeds: [...attempt.followupNeeds ?? [],
            ...missingDescription ? [{ kind: "description" as const, ...(interruptedSession ? lost : { outcome: lookupUnavailable ? "not-sent" as const : "unconfirmed" as const }) }] : [],
            ...missingLabels ? [{ kind: "labels" as const, ...(labelsUnconfirmed ? { outcome: "unconfirmed" as const } : lost), count: attempt.presets?.length }] : []],
        }),
      });
      if (presets) startUploadFollowups(id, attempt.statusId, attempt.name, result.hasDescription, presets);
    } else if (result.outcome === "failed") {
      update(id, { phase: "failed", message: "The loader reports processing failed.", serverError: result.errorMessage });
      observation.delete(id);
      followupSessions.delete(id);
    } else if (window.deadline !== undefined && (result.outcome === "unavailable" || (result.outcome === "missing" && !checkingVisibility))) {
      update(id, { phase: "uncertain", ...(completed && { processingComplete: true }), message: result.outcome === "missing"
        ? "Upload status is missing or expired. This does not prove the upload failed."
        : "Status could not be checked. No upload was replayed." });
      observation.delete(id);
    } else if (window.deadline !== undefined && Date.now() >= window.deadline) {
      update(id, { phase: "uncertain", ...(completed && { processingComplete: true }),
        message: "Processing or search visibility is still unconfirmed. Check status again later." });
      observation.delete(id);
    } else {
      const processingComplete = attempt.processingComplete || completed;
      const phase = processingComplete ? "visibility" : "processing";
      if (phase !== attempt.phase || processingComplete !== !!attempt.processingComplete || useLocalPersistenceStore.getState().batchIssues[batch.id]) {
        update(id, { phase, processingComplete });
      }
      const last = `${status}:${result.outcome}`;
      const unchanged = window.last === last ? (window.unchanged ?? 0) + 1 : 1;
      const delay = window.deadline !== undefined ? OBSERVE_INTERVAL
        : Math.min(OBSERVE_INTERVAL * 2 ** Math.max(0, unchanged - OBSERVE_FAST_CHECKS), OBSERVE_MAX_INTERVAL);
      observation.set(id, { ...window, last, unchanged, due: Date.now() + delay });
    }
  } finally {
    requests.delete(id);
    observing = false;
    scheduleObservation();
  }
}

/** One state change for the whole group: one descriptor write and one observation reschedule. */
function patchAttempts(ids: ReadonlySet<string>, patch: (attempt: UploadAttempt) => Partial<UploadAttempt>): void {
  useUploadJobsStore.setState(state => ({ batches: state.batches.map(batch => batch.attempts.some(attempt => ids.has(attempt.id))
    ? { ...batch, attempts: batch.attempts.map(attempt => ids.has(attempt.id) ? applyAttemptPatch(attempt, patch(attempt)) : attempt) } : batch) }));
  refreshLifecycle();
}

export function checkUploadAttempts(ids: readonly string[]): void {
  const wanted = new Set(ids);
  const checking = new Map<string, UploadAttempt>();
  for (const batch of useUploadJobsStore.getState().batches) {
    for (const attempt of batch.attempts) {
      if (wanted.has(attempt.id) && attempt.statusId && ["uncertain", "interrupted"].includes(attempt.phase) && !files.has(attempt.id) && !observation.has(attempt.id)) checking.set(attempt.id, attempt);
    }
  }
  if (!checking.size) return;
  patchAttempts(new Set(checking.keys()), attempt => ({ phase: attempt.processingComplete ? "visibility" : "processing", interrupted: false, message: undefined }));
  for (const [id, attempt] of checking) observation.set(id, { due: Date.now(), deadline: attempt.submission?.outcome === "accepted" ? undefined : Date.now() + OBSERVE_FOR });
  scheduleObservation();
}

export const checkUploadAttempt = (id: string) => checkUploadAttempts([id]);

export function disposeUploadJobs(): void {
  flushSkippedCopies();
  if (timer) clearTimeout(timer);
  timer = undefined;
  nextObservationStart = 0;
  for (const controller of requests.values()) controller.abort();
  observation.clear();
  followupSessions.clear();
  restoreChecks.clear();
  files.clear();
  useUploadJobsStore.setState(state => ({ batches: state.batches.map(batch => ({ ...batch,
    attempts: batch.attempts.map(attempt => activeUploadPhases.has(attempt.phase)
      ? { ...attempt, phase: "uncertain", interrupted: true, message: "This page was interrupted. No upload will be replayed." } : attempt),
  })) }));
  for (const batch of useUploadJobsStore.getState().batches) {
    for (const attempt of batch.attempts) if (attempt.interrupted) reportProblem(attempt);
  }
  if (lifecycleOwned) {
    window.removeEventListener("beforeunload", warnBeforeUnload);
    window.removeEventListener("pagehide", onPageHide);
    lifecycleOwned = false;
  }
}

/** After a reload, accepted uploads resume reads only; saved receipts cannot authorize writes. */
export async function resumeUploadWork(): Promise<void> {
  for (const batch of useUploadJobsStore.getState().batches) {
    const resumable = batch.attempts.filter(attempt => (attempt.phase === "interrupted" || attempt.phase === "uncertain")
      && attempt.statusId && attempt.submission?.outcome === "accepted");
    if (!resumable.length || !await claimWork(`upload:${batch.id}`)) continue;
    for (const attempt of resumable) checkUploadAttempt(attempt.id);
  }
}

subscribeGridSessionChange(() => {
  if (isGridSessionInvalidated()) {
    cancelTransferRecovery?.();
    for (const id of observation.keys()) requests.get(id)?.abort();
  }
  scheduleObservation();
});

// Keep captured intent on reload for read-only issue reporting, but not in a copied tab.
const retainedBatches = loadUploadBatches().filter(batch => {
  if (!expiredBatch(batch)) return true;
  try { sessionStorage.removeItem(BATCH_STORAGE_PREFIX + batch.id); } catch { /* storage unavailable */ }
  return false;
}).map(batch => {
  if (continuesRecordedWork() || batch.attempts.every(attempt => !attempt.presets)) return batch;
  const stripped = { ...batch, attempts: batch.attempts.map(({ presets: _presets, ...attempt }) => attempt) };
  saveUploadBatch(stripped, batch.revision);
  return stripped;
});
function publishUploadMembership(batch: UploadBatch, revision?: number) {
  const ids: string[] = [];
  const deleted = new Set<string>();
  for (const attempt of batch.attempts) {
    if (attempt.phase === "deleted-duplicate" && attempt.statusId) {
      ids.push(attempt.statusId);
      deleted.add(attempt.statusId);
    } else if (attempt.imageId) ids.push(attempt.imageId);
  }
  uploadBatchMembership.getState().set(batch.id, ids, revision, true, deleted);
}
for (const batch of retainedBatches) publishUploadMembership(batch, batch.revision);
useUploadJobsStore.setState({ batches: retainedBatches,
  activityAttemptIds: new Set(retainedBatches.flatMap(batch => batch.attempts.filter(attempt => uploadAttention(attempt) && !attempt.notificationDismissed).map(attempt => attempt.id))) });
useUploadJobsStore.subscribe((state, previous) => {
  if (state.batches === previous.batches) return;
  for (const batch of state.batches) {
    if (previous.batches.includes(batch)) continue;
    const current = useUploadJobsStore.getState();
    if (current !== state && !current.batches.includes(batch)) continue;
    if (presentationOnly.has(batch) && !useLocalPersistenceStore.getState().batchIssues[batch.id]) continue;
    publishUploadMembership(batch);
    const evicted = saveUploadBatch(batch, uploadBatchMembership.getState().batches.get(batch.id)!.revision, () =>
      useUploadJobsStore.getState().batches.filter(other => other.id !== batch.id && !outstandingBatch(other)).map(other => other.id));
    if (evicted?.size) dropBatches(other => evicted.has(other.id), false);
  }
});