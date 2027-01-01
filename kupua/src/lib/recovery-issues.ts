import { activityIssues, type ActivityEntry } from "./activity-issues";
import { classify, type JournalAbandonment, type JournalRecord, type WorkClassification } from "./work-journal";

type Activity = typeof activityIssues;

// Records can be old, corrupt or foreign, so nothing read from one is kept unless it has the plain shape of an identifier.
const PLAIN = /^[\w.:-]{1,128}$/;
export const plain = (value: unknown): value is string => typeof value === "string" && PLAIN.test(value);

/** The recovery record for running work could not be written, so a reload will not continue it. */
export function recordAbandonment(info: JournalAbandonment, activity: Activity = activityIssues): void {
  activity.getState().recordIssue({ id: `journal-abandoned:${plain(info.id) ? info.id : Date.now().toString(36)}`, kind: "recovery", plane: "journal", outcomeClass: "failed", cause: "storage-failed",
    imageIds: [], count: info.count, payload: { operation: info.kind, ...(info.lastCheckpointAt !== undefined && { lastCheckpointAt: info.lastCheckpointAt }) } });
}

/**
 * A recorded batch is being dropped. Finished and provably unsent images need no receipt; images that may have landed, or that
 * the record cannot account for, do. Request values are never kept, and ids that do not look like ids are counted, not listed.
 */
export function recordDiscard(record: JournalRecord, classification: WorkClassification = classify(record), activity: Activity = activityIssues): void {
  const { counts, ids } = classification;
  const unaccounted = counts.mayHaveLanded + counts.unknown;
  if (!unaccounted) return;
  const fieldId = (record.payload as { intent?: { fieldId?: unknown } } | null)?.intent?.fieldId;
  const outcomeClass: ActivityEntry["outcomeClass"] = counts.mayHaveLanded ? "uncertain" : "discarded";
  activity.getState().recordIssue({ id: `recovery:${plain(record.id) ? record.id : Date.now().toString(36)}`, kind: "recovery", plane: "journal", outcomeClass, cause: "recovery-unavailable",
    imageIds: [...ids.mayHaveLanded, ...ids.unknown].filter(plain), count: unaccounted,
    payload: { operation: record.kind, ...(plain(fieldId) && { fieldId }), notApplied: counts.notApplied, safe: counts.safe } });
}

/** Records that could not be read are known only by count; no ids are kept. */
export function recordUnreadable(count: number, activity: Activity = activityIssues): void {
  if (!count) return;
  activity.getState().recordIssue({ id: `recovery:unreadable:${Date.now().toString(36)}`, kind: "recovery", plane: "journal", outcomeClass: "discarded", cause: "recovery-unavailable",
    imageIds: [], count });
}
