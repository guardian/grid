import { availableWithUnconfirmedTransfer, uploadAttention, uploadPending, type UploadAttempt, type UploadBatch } from "@/stores/upload-jobs-store";

export interface UploadedRow { id: string; batchId: string; count: number; duplicates: number; at: number }

/** Settled batch receipts are in memory only; upload problems remain on their retained batch. */
const finishedAt = new Map<string, number>();
const seenRunning = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
/** Changes whenever a completion stamp is set or removed. */
export const justUploadedVersion = () => version;
const notify = () => { version++; for (const listener of listeners) listener(); };

export function subscribeJustUploaded(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function uploadDuplicateLabel(attempt: UploadAttempt): string | undefined {
  if (attempt.phase === "deleted-duplicate") return "Previously deleted";
  if (attempt.phase === "restored-duplicate" || attempt.alreadyInGrid) return "Already in Grid";
}

type OrdinaryMatch = NonNullable<UploadAttempt["alreadyInGrid"]>;
const facts = new WeakMap<UploadBatch, { count: number; copies: UploadBatch["attempts"]; ordinaryMatches: ReadonlyMap<string, OrdinaryMatch>;
  pending: boolean; needsAttention: boolean; clean: boolean }>();

export function uploadBatchFacts(batch: UploadBatch) {
  const cached = facts.get(batch);
  if (cached) return cached;
  let count = 0, pending = false, needsAttention = false, clean = batch.attempts.length > 0;
  const copies: UploadBatch["attempts"][number][] = [];
  const ordinaryMatches = new Map<string, OrdinaryMatch>();
  for (const attempt of batch.attempts) {
    const lifecycleDuplicate = attempt.phase === "deleted-duplicate" || attempt.phase === "restored-duplicate";
    const copy = uploadDuplicateLabel(attempt) !== undefined;
    if (copy) copies.push(attempt);
    if (!lifecycleDuplicate && attempt.alreadyInGrid && attempt.imageId) ordinaryMatches.set(attempt.imageId, attempt.alreadyInGrid);
    if (!copy && attempt.phase === "complete" && !availableWithUnconfirmedTransfer(attempt)) count++;
    const active = uploadPending(attempt);
    const attention = uploadAttention(attempt);
    pending ||= active;
    needsAttention ||= attention && !attempt.notificationDismissed;
    clean &&= (attempt.phase === "complete" || lifecycleDuplicate) && !active && !attention;
  }
  const result = { count, copies, ordinaryMatches, pending, needsAttention, clean };
  facts.set(batch, result);
  return result;
}

export function noteUploadBatches(batches: readonly UploadBatch[], now = Date.now()): boolean {
  let changed = false;
  const ids = new Set<string>();
  for (const batch of batches) {
    ids.add(batch.id);
    const { pending, needsAttention } = uploadBatchFacts(batch);
    if (pending) { seenRunning.add(batch.id); continue; }
    if (seenRunning.delete(batch.id) || (!finishedAt.has(batch.id) && needsAttention)) {
      finishedAt.set(batch.id, now); changed = true;
    }
  }
  for (const id of seenRunning) if (!ids.has(id)) seenRunning.delete(id);
  for (const id of [...finishedAt.keys()]) if (!ids.has(id)) { finishedAt.delete(id); changed = true; }
  if (changed) notify();
  return changed;
}

export function dismissJustUploaded(batchId: string): boolean {
  const changed = finishedAt.delete(batchId);
  if (changed) notify();
  return changed;
}

export function justUploaded(batches: readonly UploadBatch[]): UploadedRow[] {
  const rows: UploadedRow[] = [];
  for (const batch of batches) {
    const at = finishedAt.get(batch.id);
    if (at === undefined) continue;
    const { clean, count, copies } = uploadBatchFacts(batch);
    if (clean) rows.push({ id: `uploaded:${batch.id}`, batchId: batch.id, count, duplicates: copies.length, at });
  }
  return rows.sort((left, right) => right.at - left.at);
}

export function hasUploadReceipt(batchId: string): boolean { return finishedAt.has(batchId); }

export function resetJustUploaded() { finishedAt.clear(); seenRunning.clear(); version++; }
