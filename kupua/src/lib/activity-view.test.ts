import { afterEach, expect, it } from "vitest";
import { activityFile, projectActivity, summariseUploads, countEntryGroups, liveProgressRows, summariseLive, confirmedOf } from "./activity-view";
import { hasUploadReceipt, noteUploadBatches, justUploaded, resetJustUploaded } from "./just-uploaded";
import { createActivityStore } from "./activity-issues";
import type { UploadAttempt, UploadBatch } from "@/stores/upload-jobs-store";
import type { MetadataSave } from "@/stores/metadata-editor-store";
import type { FullFrameBatch } from "@/stores/image-action-store";

afterEach(resetJustUploaded);

const damaged = (id: number): UploadAttempt => ({ id: `a${id}`, name: `f${id}.jpg`, size: 1, phase: "failed", serverError: "ImageProcessingException" });
const batch = (id: string, attempts: UploadAttempt[]): UploadBatch => ({ id, createdAt: 1_000, attempts });

it("collapses thousands of failed attempts into one row without losing any files from review", () => {
  const attempts = Array.from({ length: 3_000 }, (_, index) => damaged(index));
  attempts.push({ id: "big", name: "big.tif", size: 1, phase: "failed", submission: { outcome: "failed", stage: "preparation", failureKind: "size" } });
  const view = projectActivity([batch("b1", attempts)], new Map());
  expect(view.needs).toHaveLength(1);
  const [row] = view.needs;
  expect(row.state).toBe("3,001 files need attention");
  expect(row.count).toBe(3_001);
  expect(row.files.map(file => file.id)).toEqual(attempts.map(attempt => attempt.id));
  expect(row.attemptIds).toHaveLength(3_001);
  expect(summariseUploads([batch("b1", attempts)]).problems).toBe(1);
});

it("words entries by what happened, hides saved work, and never calls possibly-landed work not saved", () => {
  const store = createActivityStore({ storage: () => undefined });
  const record = (entry: Parameters<ReturnType<typeof store.getState>["recordIssue"]>[0]) => store.getState().recordIssue(entry);
  record({ id: "ff", kind: "full-frame", plane: "full-frame", outcomeClass: "partial", imageIds: ["a", "b", "c"], count: 5,
    payload: { rejected: 1, notSent: 1, uncertain: 1, notVisible: 2, total: 10 } });
  record({ id: "ff-seen", kind: "full-frame", plane: "full-frame", outcomeClass: "not-visible", imageIds: ["z"], count: 2, payload: { rejected: 0, notSent: 0, uncertain: 0, notVisible: 2, total: 2 } });
  record({ id: "crop:old", kind: "crop", plane: "crop", outcomeClass: "not-visible", imageIds: ["o"], count: 1 });
  record({ id: "rec:1", kind: "recovery", plane: "journal", outcomeClass: "uncertain", cause: "recovery-unavailable", imageIds: ["r"], count: 4 });
  record({ id: "rec:2", kind: "recovery", plane: "journal", outcomeClass: "failed", cause: "storage-failed", imageIds: [], count: 1 });
  const { needs } = projectActivity([], store.getState().entries);
  expect(needs.map(row => [row.what, row.state])).toEqual(expect.arrayContaining([
    ["Full frame", "Not saved on 2 of 10, not confirmed on 1 of 10"],
    ["Earlier edits", "Unfinished edits couldn’t be recovered after reload"],
    ["Earlier edits", "Recovery record couldn’t be saved"],
  ]));
  expect(needs).toHaveLength(3);
  expect(countEntryGroups(store.getState().entries)).toBe(3);
});

it("groups retry entries by field and outcome and reads counts from the true entry count", () => {
  const store = createActivityStore({ storage: () => undefined });
  for (const image of ["x", "y", "z"]) store.getState().recordIssue({ id: `retry:${image}:credit`, kind: "retry", plane: "metadata", outcomeClass: "uncertain", imageIds: [image], payload: { fieldId: "metadata_credit" } });
  store.getState().recordIssue({ id: "batch:1", kind: "batch-issue", plane: "metadata", outcomeClass: "partial", imageIds: ["p", "q"], count: 3, payload: { fieldId: "metadata_credit", total: 120 } });
  store.getState().recordIssue({ id: "dl", kind: "zip", plane: "download", outcomeClass: "partial", imageIds: ["p"], count: 1, payload: { total: 10 } });
  const { needs } = projectActivity([], store.getState().entries);
  expect(needs.map(row => [row.what, row.state, row.selectable])).toEqual(expect.arrayContaining([
    ["Credit", "Not confirmed on 3", true], ["Credit", "Not saved on 3 of 120", false], ["Download", "Not downloaded: 1 of 10", true],
  ]));
  expect(needs).toHaveLength(3);
});

it.each([false, true])("keeps Just uploaded only for batches seen finishing without a problem (recovered: %s)", recovered => {
  const running = batch("b1", [{ id: "a", name: "a.jpg", size: 1, phase: "transferring" }]);
  const done = batch("b1", [{ id: "a", name: "a.jpg", size: 1, phase: "complete",
    ...(recovered && { recoveredByVisibility: true, submission: { outcome: "uncertain", stage: "transfer" } }) }]);
  expect(noteUploadBatches([done], 0)).toBe(false);
  noteUploadBatches([running], 0);
  expect(noteUploadBatches([done], 100)).toBe(true);
  expect(justUploaded([done]).map(row => row.count)).toEqual([1]);
  resetJustUploaded();
  noteUploadBatches([running], 0);
  const failed = batch("b1", [{ id: "a", name: "a.jpg", size: 1, phase: "failed" }]);
  expect(noteUploadBatches([failed], 5)).toBe(true);
  expect(justUploaded([failed])).toEqual([]);
  expect(hasUploadReceipt(failed.id)).toBe(true);
  noteUploadBatches([]);
  expect(hasUploadReceipt(failed.id)).toBe(false);
});

it("records a clean deleted re-upload without counting it as newly uploaded", () => {
  const running = batch("b1", [{ id: "a", name: "a.jpg", size: 1, phase: "transferring" }]);
  const done = batch("b1", [{ id: "a", name: "a.jpg", size: 1, phase: "deleted-duplicate" }]);
  noteUploadBatches([running], 0);
  noteUploadBatches([done], 1);
  expect(justUploaded([done])).toMatchObject([{ count: 0, duplicates: 1 }]);
});

it("withdraws a success row once a follow-up needs the user", () => {
  const running = batch("b1", [{ id: "a", name: "a.jpg", size: 1, phase: "transferring" }]);
  const done = batch("b1", [{ id: "a", name: "a.jpg", size: 1, phase: "complete" }]);
  noteUploadBatches([running], 0);
  noteUploadBatches([done], 1);
  expect(justUploaded([done])).toHaveLength(1);
  const late = batch("b1", [{ ...done.attempts[0], followups: [{ label: "Labels", summary: "Not saved", pending: false, attention: true, kind: "labels" }] }]);
  expect(justUploaded([late])).toEqual([]);
  const [issue] = projectActivity([late], new Map()).needs;
  expect(issue.state).toBe("1 file needs attention");
  expect(activityFile(issue.files[0]).reason).toBe("Uploaded; Labels not saved");
  const pending = batch("b1", [{ ...done.attempts[0], followups: [{ label: "Labels", summary: "Saving", pending: true, attention: false }] }]);
  noteUploadBatches([pending], 4);
  expect(justUploaded([pending])).toEqual([]);
});

it("words a save receipt by what went through: Rights apart from the fields it sets, label steps, and unconfirmed images", () => {
  const store = createActivityStore({ storage: () => undefined });
  const record = (id: string, fieldId: string, outcomeClass: "rejected" | "uncertain" | "partial", count: number, payload: object) =>
    store.getState().recordIssue({ id, kind: "batch-issue", plane: "metadata", outcomeClass, imageIds: ["a"], count, payload: { fieldId, total: 10, rejected: 0, notSent: 0, excluded: 0, uncertain: 0, derived: 0, ...payload } });
  record("rights", "usageRights_category", "rejected", 3, { rejected: 3, derived: 3 });
  record("labels", "labels", "partial", 3, { rejected: 1, steps: { saved: 1, notSaved: 1, uncertain: 2 } });
  record("large", "metadata_credit", "uncertain", 3_000, { uncertain: 3_000, total: 3_000 });
  record("mixed", "metadata_byline", "partial", 5, { rejected: 2, uncertain: 3 });
  record("lease", "leases", "rejected", 1, { rejected: 1, total: 1 });
  record("changed", "leases", "rejected", 40, { notSent: 40, leaseChanged: 1, leaseChangedIds: ["a"], total: 50 });
  record("partly-named", "leases", "rejected", 3, { notSent: 3, leaseChanged: 2, leaseChangedIds: ["a"] });
  const needs = projectActivity([], store.getState().entries).needs;
  expect(Object.fromEntries(needs.filter(row => row.leaseChangedIds).map(row => [row.id, row.leaseChangedIds]))).toEqual({ changed: ["a"] });
  const rows = new Map(needs.map(row => [row.id, [row.what, row.state]]));
  expect(rows.get("changed")).toEqual(["Leases", "Not saved on 40 of 50. Syndication lease changed on 1 image."]);
  expect(rows.get("lease")).toEqual(["Leases", "Not saved on 1"]);
  expect(rows.get("rights")).toEqual(["Rights", "Rights saved · fields set by Rights not saved on 3"]);
  expect(rows.get("labels")).toEqual(["Labels", "1 saved, 1 not saved, 2 not confirmed"]);
  expect(rows.get("large")).toEqual(["Credit", "Not confirmed on 3,000"]);
  expect(rows.get("mixed")).toEqual(["Byline", "Not saved on 2 of 10, not confirmed on 3 of 10"]);
});

it("projects running saves and Full frame batches into count-free rows and summarises their progress", () => {
  const running = { id: 1, intent: { fieldId: "metadata_credit", action: "overwrite", value: "x", targetIds: ["a", "b", "c"] }, state: "saving", excluded: 0,
    items: [{ imageId: "a", state: "unchanged", observation: "observed" }] } as MetadataSave;
  const finished = { ...running, id: 2, state: "finished" } as MetadataSave;
  const saves = new Map([[1, running], [2, finished]]);
  const batches: FullFrameBatch[] = [{ id: 7, active: true, receipts: [{ id: "a", status: "saved" }, { id: "b", status: "working" }, { id: "c", status: "skipped" }] },
    { id: 6, active: false, receipts: [] }];
  const rows = liveProgressRows(saves, [{ id: 2 }, { id: 1 }], batches);
  expect(rows.map(row => [row.id, row.what, row.total])).toEqual([["save:1", "Credit on 3 images", 3], ["full-frame:7", "Full frame on 2 images", 2]]);
  expect(confirmedOf(running)).toBe(1);
  expect(summariseLive(saves, [{ id: 2 }, { id: 1 }], batches)).toEqual({ count: 2, done: 2, total: 5 });
});
