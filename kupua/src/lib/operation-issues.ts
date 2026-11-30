import { activityIssues } from "./activity-issues";
import { plain } from "./recovery-issues";

type Activity = typeof activityIssues;

export type CropIssue = "rejected" | "not-sent" | "uncertain" | "not-visible";

/** A manual crop ended in a way the user may need to check; one open entry per image. */
export function recordCropIssue(info: { imageId: string; outcome: CropIssue; expectedId?: string; receiptId?: string }, activity: Activity = activityIssues): void {
  activity.getState().recordIssue({ id: `crop:${plain(info.imageId) ? info.imageId : Date.now().toString(36)}`, kind: "crop", plane: "crop", outcomeClass: info.outcome,
    imageIds: [info.imageId].filter(plain), count: 1,
    payload: { ...(plain(info.expectedId) && { expectedId: info.expectedId }), ...(plain(info.receiptId) && { receiptId: info.receiptId }) } });
}

export function clearCropIssue(imageId: string, activity: Activity = activityIssues): void {
  if (plain(imageId)) activity.getState().resolveIssue(`crop:${imageId}`);
}

const FULL_FRAME_ISSUES: Record<string, CropIssue> = { rejected: "rejected", unsent: "not-sent", uncertain: "uncertain", acknowledged: "not-visible" };

/** A finished Full frame batch; an acknowledged crop still unseen at the end of the batch is not visible. Skipped and settled images need nothing. */
export function recordFullFrameIssues(receipts: readonly { id: string; status: string }[], activity: Activity = activityIssues): void {
  const problems = receipts.filter(receipt => receipt.status in FULL_FRAME_ISSUES);
  if (!problems.length) return;
  const count = (status: string) => problems.filter(receipt => receipt.status === status).length;
  const kinds = new Set(problems.map(receipt => FULL_FRAME_ISSUES[receipt.status]));
  const createdAt = Date.now();
  activity.getState().recordIssue({ id: `full-frame:${createdAt.toString(36)}`, kind: "full-frame", plane: "full-frame", createdAt,
    outcomeClass: kinds.size === 1 ? [...kinds][0] : "partial", imageIds: problems.map(receipt => receipt.id).filter(plain), count: problems.length,
    payload: { rejected: count("rejected"), notSent: count("unsent"), uncertain: count("uncertain"), notVisible: count("acknowledged"), total: receipts.length } });
}

// Collection names are free text from the tree, so a path is kept only when every segment is short and printable.
const printable = /^[^\p{C}]{1,100}$/u;

/** A root or child collection change that was refused, lost or not seen in Browse; never records a change that was not sent. */
export function recordCollectionIssue(info: { operation: "create" | "delete"; path: readonly string[]; outcome: Exclude<CropIssue, "not-sent">; sentAt: number },
  activity: Activity = activityIssues): void {
  const named = info.path.length > 0 && info.path.length <= 20 && info.path.every(segment => printable.test(segment));
  activity.getState().recordIssue({ id: `collection:${info.sentAt.toString(36)}`, kind: "collection", plane: "collection", outcomeClass: info.outcome, imageIds: [], count: 1,
    sentAt: info.sentAt, payload: { operation: info.operation, depth: info.path.length, ...(named && { path: [...info.path] }) } });
}
