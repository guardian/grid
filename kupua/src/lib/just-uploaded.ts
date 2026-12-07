import { hasUnconfirmedTransfer, uploadAttention, uploadPending, type UploadBatch } from "@/stores/upload-jobs-store";

export const JUST_UPLOADED_MS = 10 * 60_000;

export interface UploadedRow { id: string; batchId: string; count: number; at: number }

/** In memory only: a batch is "just uploaded" from the moment this page saw it finish without a problem. */
const finishedAt = new Map<string, number>();
const seenRunning = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
/** Changes whenever a stamp is set, removed, or the shown batch changes; the cached rows are good until it does or one expires. */
export const justUploadedVersion = () => version;
const notify = () => { version++; for (const listener of listeners) listener(); };

export function subscribeJustUploaded(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Every attempt finished, with nothing pending and no follow-up that needs the user. */
const clean = (batch: UploadBatch) => batch.attempts.length > 0 && batch.attempts.every(attempt => attempt.phase === "complete" && !hasUnconfirmedTransfer(attempt) && !uploadPending(attempt) && !uploadAttention(attempt));

export function noteUploadBatches(batches: readonly UploadBatch[], now = Date.now()): boolean {
  let changed = false;
  const ids = new Set<string>();
  for (const batch of batches) {
    ids.add(batch.id);
    if (batch.attempts.some(attempt => uploadPending(attempt))) { seenRunning.add(batch.id); continue; }
    if (!seenRunning.delete(batch.id)) continue;
    if (clean(batch)) { finishedAt.set(batch.id, now); changed = true; }
  }
  for (const id of [...finishedAt.keys()]) if (!ids.has(id)) { finishedAt.delete(id); changed = true; }
  if (changed) notify();
  return changed;
}

export function dismissJustUploaded(batchId: string): boolean {
  const changed = finishedAt.delete(batchId);
  if (changed) notify();
  return changed;
}

/** The batch currently shown on /upload; its row is hidden, not removed. */
let shownBatch: string | undefined;
export function setShownUploadBatch(batchId: string | undefined) {
  if (shownBatch === batchId) return;
  shownBatch = batchId;
  notify();
}

export function justUploaded(batches: readonly UploadBatch[], now = Date.now()): UploadedRow[] {
  const rows: UploadedRow[] = [];
  for (const batch of batches) {
    const at = finishedAt.get(batch.id);
    if (at === undefined || now - at >= JUST_UPLOADED_MS || batch.id === shownBatch || !clean(batch)) continue;
    rows.push({ id: `uploaded:${batch.id}`, batchId: batch.id, count: batch.attempts.filter(attempt => attempt.phase === "complete").length, at });
  }
  return rows.sort((left, right) => right.at - left.at);
}

/** Time until the earliest just-uploaded row expires, if any. */
export function nextJustUploadedExpiry(now = Date.now()): number | undefined {
  let next: number | undefined;
  for (const at of finishedAt.values()) if (now - at < JUST_UPLOADED_MS) next = Math.min(next ?? Infinity, at + JUST_UPLOADED_MS - now);
  return next;
}

export function resetJustUploaded() { finishedAt.clear(); seenRunning.clear(); shownBatch = undefined; version++; }
