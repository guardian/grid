import type { ActivityEntry } from "./activity-issues";
import { FIELDS_BY_ID } from "./field-registry";
import { pillDisplayField } from "./metadata-pill-fields";
import { formatRecentGridDate } from "./format-grid-date";
import { MAY_HAVE_SAVED, NOT_CONFIRMED, NOT_SAVED, activityState, countedLabel, downloadState } from "./outcome-wording";
import { justUploaded, type UploadedRow } from "./just-uploaded";
import { uploadFailureLabel } from "./upload-error";
import { attentionUploadPhases, uploadAttention, uploadPending, type UploadAttempt, type UploadBatch } from "@/stores/upload-jobs-store";

/** One projection of the two existing stores (upload batches and activity entries) for the Activity surface. Nothing here is stored. */
export const ACTIVITY_NAMES = 10;

export interface ActivityFile { id: string; name: string; reason?: string; error?: string; statusId?: string }

export interface NeedsRow {
  id: string;
  what: string;
  state: string;
  count: number;
  at: number;
  /** Up to `ACTIVITY_NAMES` upload files; `more` is the rest. */
  files: readonly ActivityFile[];
  more: number;
  attemptIds: readonly string[];
  entryIds: readonly string[];
  batchId?: string;
  /** Images that exist in Grid; `selectable` only when all of them are known. */
  imageIds: readonly string[];
  selectable: boolean;
  /** Upload attempts that can be re-observed without resending. */
  checkIds: readonly string[];
  /** An image to open (the crop's image). */
  openImage?: string;
  /** The crop entries the Retry action may belong to. */
  retryField?: string;
}

export interface ProgressRow {
  id: string;
  what: string;
  batchId: string;
  done: number;
  total: number;
  /** Paused work is waiting for the user, not running. */
  paused: boolean;
  checkIds: readonly string[];
  transferId?: string;
  stopCheckIds: readonly string[];
}

export interface ActivityView { needs: NeedsRow[]; progress: ProgressRow[]; uploaded: UploadedRow[] }

const followupKinds = { description: "Description", labels: "Labels" } as const;

/** What an upload attempt needs, as short phrases; dismissed attempts need nothing. */
interface Need { key: string; text: string; failure: boolean; followup: boolean }

function needsOf(attempt: UploadAttempt): Need[] {
  if (attempt.notificationDismissed || !uploadAttention(attempt)) return [];
  if (attentionUploadPhases.has(attempt.phase)) {
    const text = uploadFailureLabel(attempt) ?? NOT_CONFIRMED;
    return [{ key: text, text, failure: true, followup: false }];
  }
  const found = new Map<string, Need>();
  for (const result of attempt.followups ?? []) {
    if (!result.attention) continue;
    const saved = result.notSent === true || result.summary.startsWith(NOT_SAVED);
    const text = `${result.kind ? followupKinds[result.kind] : "Metadata"} ${saved ? "not saved" : "not confirmed"}`;
    if (!found.has(text)) found.set(text, { key: text, text, failure: false, followup: true });
  }
  return [...found.values()];
}

/** Uploaded attempts whose transfer outcome can be read again without resending. */
const checkable = (attempt: UploadAttempt) => !!attempt.statusId && (attempt.phase === "uncertain" || attempt.phase === "interrupted");

const payloadOf = (entry: ActivityEntry) => (entry.payload ?? {}) as Record<string, unknown>;

export function fieldLabel(fieldId: string) {
  return fieldId === "archived" ? "Library" : fieldId === "location" ? "Location" : fieldId === "metadata_byline" ? "Byline"
    : FIELDS_BY_ID.get(pillDisplayField(fieldId))?.label ?? "Metadata";
}

/** Retry entries are one per image and field; the surface shows one row per field and outcome. */
export function entryGroupKey(entry: ActivityEntry): string {
  if (entry.kind !== "retry") return entry.id;
  const field = payloadOf(entry).fieldId;
  return `retry:${typeof field === "string" ? field : ""}:${entry.outcomeClass}`;
}

function single(entry: ActivityEntry, lost: boolean) {
  const state = activityState(entry.outcomeClass, 1, undefined, lost).replace(/ on 1$/, "");
  return entry.outcomeClass === "uncertain" || entry.outcomeClass === "not-visible" ? `${state}. ${MAY_HAVE_SAVED}` : state;
}

function entryWording(entry: ActivityEntry, count: number): { what: string; state: string } {
  const payload = payloadOf(entry);
  const lost = entry.cause === "session-lost";
  const total = typeof payload.total === "number" ? payload.total : undefined;
  switch (entry.kind) {
    case "retry": return { what: fieldLabel(String(payload.fieldId ?? "")), state: activityState(entry.outcomeClass, count, undefined, lost) };
    case "batch-issue": return { what: fieldLabel(String(payload.fieldId ?? "")), state: activityState(entry.outcomeClass, count, total, lost) };
    case "crop": return { what: "Crop", state: single(entry, lost) };
    case "full-frame": {
      const notSaved = Number(payload.rejected ?? 0) + Number(payload.notSent ?? 0);
      const unconfirmed = Number(payload.uncertain ?? 0);
      if (typeof payload.rejected !== "number") return { what: "Full frame", state: activityState(entry.outcomeClass, count, total, lost) };
      return { what: "Full frame", state: [notSaved && activityState("failed", notSaved, total, lost), unconfirmed && activityState("uncertain", unconfirmed, total).replace(/^Not/, "not")].filter(Boolean).join(", ") };
    }
    case "collection": {
      const created = payload.operation === "create";
      const path = Array.isArray(payload.path) ? payload.path.join(" / ") : "";
      return { what: `Collection ${created ? "create" : "delete"}${path ? ` · ${path}` : ""}`, state: single(entry, lost) };
    }
    case "recovery": return { what: "Earlier edits", state: entry.cause === "storage-failed" ? "Recovery record couldn’t be saved" : "Unfinished edits couldn’t be recovered after reload" };
    default: return { what: "Download", state: downloadState(count, total) };
  }
}

const batchLabel = (batch: UploadBatch) => `Uploads ${formatRecentGridDate(batch.createdAt)}`;

/** Light pass for the trigger: counts only, no rows. */
export function summariseUploads(batches: readonly UploadBatch[]) {
  let running = 0, done = 0, total = 0, paused = 0, problems = 0;
  for (const batch of batches) {
    let pending = 0, needs = false;
    for (const attempt of batch.attempts) {
      if (uploadPending(attempt)) pending++;
      else if (attempt.phase === "paused") paused++;
      needs ||= !attempt.notificationDismissed && uploadAttention(attempt);
    }
    if (needs) problems++;
    if (pending) { running += pending; total += batch.attempts.length; done += batch.attempts.length - pending; }
  }
  return { running, done, total, paused, problems };
}

/** Work Grid acknowledged is saved: a legacy "not visible" entry, or a Full frame batch with nothing but unseen crops, is not a problem. */
export function entryHidden(entry: ActivityEntry): boolean {
  if (entry.outcomeClass === "not-visible") return true;
  if (entry.kind !== "full-frame") return false;
  const { rejected, notSent, uncertain } = payloadOf(entry) as Record<string, unknown>;
  return [rejected, notSent, uncertain].every(value => typeof value === "number") && !(rejected as number) && !(notSent as number) && !(uncertain as number);
}

export function countEntryGroups(entries: ReadonlyMap<string, ActivityEntry>) {
  const groups = new Set<string>();
  for (const entry of entries.values()) if (!entryHidden(entry)) groups.add(entryGroupKey(entry));
  return groups.size;
}

export function projectActivity(batches: readonly UploadBatch[], entries: ReadonlyMap<string, ActivityEntry>, now = Date.now()): ActivityView {
  const needs: NeedsRow[] = [];
  const progress: ProgressRow[] = [];
  for (const batch of [...batches].reverse()) {
    const pending: UploadAttempt[] = [];
    const paused: string[] = [];
    let transferId: string | undefined;
    const stopCheckIds: string[] = [];
    const row: NeedsRow = { id: `upload:${batch.id}`, what: batchLabel(batch), state: "", count: 0, at: batch.createdAt, files: [], more: 0, attemptIds: [], entryIds: [],
      batchId: batch.id, imageIds: [], selectable: false, checkIds: [] };
    const tally = new Map<string, { count: number; failure: boolean }>();
    for (const attempt of batch.attempts) {
      if (uploadPending(attempt)) {
        pending.push(attempt);
        if (attempt.phase === "transferring") transferId ??= attempt.id;
        if (attempt.statusId && attempt.submission && (attempt.phase === "processing" || attempt.phase === "visibility")) stopCheckIds.push(attempt.id);
      }
      if (attempt.phase === "paused") paused.push(attempt.id);
      const reasons = needsOf(attempt);
      if (!reasons.length) continue;
      row.count++;
      (row.attemptIds as string[]).push(attempt.id);
      if (checkable(attempt)) (row.checkIds as string[]).push(attempt.id);
      for (const need of reasons) tally.set(need.key, { count: (tally.get(need.key)?.count ?? 0) + 1, failure: need.failure });
      if (attempt.imageId) (row.imageIds as string[]).push(attempt.imageId);
      if (row.files.length < ACTIVITY_NAMES) (row.files as ActivityFile[]).push({ id: attempt.id, name: attempt.name, reason: reasons.map(need => need.text).join(", "),
        ...(attempt.serverError && { error: attempt.serverError }), ...(attempt.statusId && { statusId: attempt.statusId }) });
      else row.more++;
    }
    if (row.count) {
      const phrase = ([text, { count, failure }]: [string, { count: number; failure: boolean }]) => failure ? countedLabel(count, text) : `${count.toLocaleString()} ${text}`;
      const entries = [...tally];
      row.state = [...entries.filter(([, value]) => value.failure), ...entries.filter(([, value]) => !value.failure)].map(phrase).join(" · ");
      row.selectable = row.imageIds.length === row.count;
      needs.push(row);
    }
    if (pending.length) {
      const active = pending.some(attempt => attempt.phase !== "complete");
      progress.push({ id: `uploading:${batch.id}`, what: active ? "Uploading" : "Saving metadata", batchId: batch.id, done: batch.attempts.length - pending.length, total: batch.attempts.length,
        paused: false, checkIds: [], transferId, stopCheckIds });
    }
    if (paused.length) progress.push({ id: `paused:${batch.id}`, what: "Checks stopped", batchId: batch.id, done: 0, total: paused.length, paused: true, checkIds: paused, stopCheckIds: [] });
  }
  const grouped = new Map<string, NeedsRow>();
  for (const entry of entries.values()) {
    if (entryHidden(entry)) continue;
    const key = entryGroupKey(entry);
    const known = grouped.get(key);
    if (known) {
      (known.entryIds as string[]).push(entry.id);
      (known.imageIds as string[]).push(...entry.imageIds);
      known.count += entry.count;
      known.selectable &&= entry.imageIds.length >= entry.count;
      known.at = Math.max(known.at, entry.createdAt);
      continue;
    }
    grouped.set(key, { id: key, what: "", state: "", count: entry.count, at: entry.createdAt, files: [], more: 0, attemptIds: [], entryIds: [entry.id], imageIds: [...entry.imageIds],
      selectable: entry.imageIds.length > 0 && entry.imageIds.length >= entry.count, checkIds: [],
      ...(entry.kind === "crop" && entry.imageIds[0] && { openImage: entry.imageIds[0] }),
      ...(entry.kind === "retry" && { retryField: String(payloadOf(entry).fieldId ?? "") }) });
  }
  for (const row of grouped.values()) {
    const entry = entries.get(row.entryIds[0])!;
    Object.assign(row, entryWording(entry, row.count));
    needs.push(row);
  }
  needs.sort((left, right) => right.at - left.at);
  return { needs, progress, uploaded: justUploaded(batches, now) };
}
