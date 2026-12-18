import { activityIssues, type ActivityEntry } from "./activity-issues";
import { getLastGridSessionLoss } from "./grid-api-instance";
import { plain } from "./recovery-issues";

type Activity = typeof activityIssues;

const UNSENT_OR_UNCONFIRMED = new Set<ActivityEntry["outcomeClass"]>(["not-sent", "uncertain", "not-visible"]);

/**
 * `cause` and `lostAt` for work that ended unsent or unconfirmed after the session was lost while it ran (`since` is when it began or was sent).
 * A refusal counts only when Grid said 401 or 419. Loss that quiet renewal repaired never latches, so resent work records nothing.
 */
export function sessionCause(outcome: ActivityEntry["outcomeClass"], since: number, status?: number): { cause?: "session-lost"; lostAt?: number } {
  const loss = getLastGridSessionLoss();
  if (!loss || loss.lostAt < since) return {};
  return UNSENT_OR_UNCONFIRMED.has(outcome) || status === 401 || status === 419 ? { cause: "session-lost", lostAt: loss.lostAt } : {};
}

export type CropIssue = "rejected" | "not-sent" | "uncertain" | "not-visible";

/** A manual crop ended in a way the user may need to check; one open entry per image. */
export function recordCropIssue(info: { imageId: string; outcome: CropIssue; expectedId?: string; receiptId?: string; since?: number; status?: number }, activity: Activity = activityIssues): void {
  activity.getState().recordIssue({ id: `crop:${plain(info.imageId) ? info.imageId : Date.now().toString(36)}`, kind: "crop", plane: "crop", outcomeClass: info.outcome,
    ...(info.since !== undefined && sessionCause(info.outcome, info.since, info.status)),
    imageIds: [info.imageId].filter(plain), count: 1,
    payload: { ...(plain(info.expectedId) && { expectedId: info.expectedId }), ...(plain(info.receiptId) && { receiptId: info.receiptId }) } });
}

/** With `receiptId`, resolves only the issue recorded for that crop attempt. */
export function clearCropIssue(imageId: string, activity: Activity = activityIssues, receiptId?: string): void {
  if (!plain(imageId)) return;
  const id = `crop:${imageId}`;
  if (receiptId !== undefined && (activity.getState().entries.get(id)?.payload as { receiptId?: string } | undefined)?.receiptId !== receiptId) return;
  activity.getState().resolveIssue(id);
}

const FULL_FRAME_ISSUES: Record<string, CropIssue> = { rejected: "rejected", unsent: "not-sent", uncertain: "uncertain" };
const FULL_FRAME_ORDER = ["rejected", "unsent", "uncertain"] as const;

/** A finished Full frame batch. An acknowledged crop is saved, so it is no problem even while unseen; skipped and settled images need nothing. */
export function recordFullFrameIssues(receipts: readonly { id: string; status: string; reason?: string }[], since?: number, authRefused = false, activity: Activity = activityIssues): void {
  const problems = receipts.filter(receipt => receipt.status in FULL_FRAME_ISSUES);
  if (!problems.length) return;
  const count = (status: string) => problems.filter(receipt => receipt.status === status).length;
  const kinds = new Set(problems.map(receipt => FULL_FRAME_ISSUES[receipt.status]));
  const outcomeClass = kinds.size === 1 ? [...kinds][0] : "partial";
  // A reasoned unsent crop (for example one already being saved) is not the session's doing.
  const lost = since !== undefined && (authRefused || problems.some(receipt => receipt.status !== "rejected" && (receipt.reason === undefined || receipt.reason === "Reload page")));
  const createdAt = Date.now();
  // Ids are listed rejected, then unsent, then uncertain, so a later reconcile can tell which count an id belongs to.
  const imageIds = FULL_FRAME_ORDER.flatMap(status => problems.filter(receipt => receipt.status === status).map(receipt => receipt.id)).filter(plain);
  activity.getState().recordIssue({ id: `full-frame:${createdAt.toString(36)}`, kind: "full-frame", plane: "full-frame", createdAt,
    outcomeClass, ...(lost ? sessionCause("uncertain", since!) : {}),
    imageIds, count: problems.length,
    payload: { rejected: count("rejected"), notSent: count("unsent"), uncertain: count("uncertain"), total: receipts.length } });
}

/** A later Full frame that saved or confirmed an image answers earlier receipts that named it, by image id. */
export function reconcileFullFrameIssues(receipts: readonly { id: string; status: string }[], activity: Activity = activityIssues): void {
  const done = new Set(receipts.filter(receipt => receipt.status === "saved" || receipt.status === "unchanged").map(receipt => receipt.id));
  if (!done.size) return;
  for (const entry of [...activity.getState().entries.values()]) {
    if (entry.kind !== "full-frame") continue;
    const payload = (entry.payload ?? {}) as Record<string, number>;
    const left = { rejected: 0, notSent: 0, uncertain: 0 };
    const keptIds: string[] = [];
    let index = 0, removed = 0;
    for (const [key, size] of [["rejected", payload.rejected], ["notSent", payload.notSent], ["uncertain", payload.uncertain]] as const) {
      const named = Math.min(size ?? 0, Math.max(0, entry.imageIds.length - index));
      for (let step = 0; step < named; step++) {
        const id = entry.imageIds[index++];
        if (done.has(id)) removed++; else { keptIds.push(id); left[key]++; }
      }
      left[key] += (size ?? 0) - named;
    }
    if (!removed) continue;
    const count = left.rejected + left.notSent + left.uncertain;
    if (!count) { activity.getState().resolveIssue(entry.id); continue; }
    activity.getState().recordIssue({ ...entry, imageIds: keptIds, count, createdAt: entry.createdAt, payload: { ...payload, ...left } });
  }
}

// Collection names are free text from the tree, so a path is kept only when every segment is short and printable.
const printable = /^[^\p{C}]{1,100}$/u;

/** A root or child collection change that was refused, lost or not seen in Browse; never records a change that was not sent. */
export function recordCollectionIssue(info: { operation: "create" | "delete"; path: readonly string[]; outcome: Exclude<CropIssue, "not-sent">; sentAt: number; status?: number },
  activity: Activity = activityIssues): void {
  const named = info.path.length > 0 && info.path.length <= 20 && info.path.every(segment => printable.test(segment));
  activity.getState().recordIssue({ id: `collection:${info.sentAt.toString(36)}`, kind: "collection", plane: "collection", outcomeClass: info.outcome, imageIds: [], count: 1,
    ...sessionCause(info.outcome, info.sentAt, info.status),
    sentAt: info.sentAt, payload: { operation: info.operation, depth: info.path.length, ...(named && { path: [...info.path] }) } });
}

export function reconcileCollectionCreate(path: readonly string[], sentAt: number, activity: Activity = activityIssues): void {
  activity.getState().restoreIfPending();
  const { entries, resolveIssue } = activity.getState();
  for (const entry of entries.values()) {
    if (entry.kind !== "collection" || entry.outcomeClass !== "rejected" || entry.sentAt === undefined || entry.sentAt >= sentAt) continue;
    const payload = entry.payload as { operation?: unknown; path?: unknown } | undefined;
    const previousPath = payload?.path;
    if (payload?.operation === "create" && Array.isArray(previousPath) && previousPath.length === path.length
      && path.every((segment, index) => segment === previousPath[index])) resolveIssue(entry.id);
  }
}
