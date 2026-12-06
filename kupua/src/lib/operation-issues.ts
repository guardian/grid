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

const FULL_FRAME_ISSUES: Record<string, CropIssue> = { rejected: "rejected", unsent: "not-sent", uncertain: "uncertain", acknowledged: "not-visible" };

/** A finished Full frame batch; an acknowledged crop still unseen at the end of the batch is not visible. Skipped and settled images need nothing. */
export function recordFullFrameIssues(receipts: readonly { id: string; status: string; reason?: string }[], since?: number, authRefused = false, activity: Activity = activityIssues): void {
  const problems = receipts.filter(receipt => receipt.status in FULL_FRAME_ISSUES);
  if (!problems.length) return;
  const count = (status: string) => problems.filter(receipt => receipt.status === status).length;
  const kinds = new Set(problems.map(receipt => FULL_FRAME_ISSUES[receipt.status]));
  const outcomeClass = kinds.size === 1 ? [...kinds][0] : "partial";
  // A reasoned unsent crop (for example one already being saved) is not the session's doing.
  const lost = since !== undefined && (authRefused || problems.some(receipt => receipt.status !== "rejected" && (receipt.reason === undefined || receipt.reason === "Reload page")));
  const createdAt = Date.now();
  activity.getState().recordIssue({ id: `full-frame:${createdAt.toString(36)}`, kind: "full-frame", plane: "full-frame", createdAt,
    outcomeClass, ...(lost ? sessionCause("uncertain", since!) : {}),
    imageIds: problems.map(receipt => receipt.id).filter(plain), count: problems.length,
    payload: { rejected: count("rejected"), notSent: count("unsent"), uncertain: count("uncertain"), notVisible: count("acknowledged"), total: receipts.length } });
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
