import { expect, it } from "vitest";
import { createActivityStore } from "./activity-issues";
import { recordAbandonment, recordDiscard, recordUnreadable } from "./recovery-issues";
import { classify, type JournalRecord } from "./work-journal";

const store = () => createActivityStore({ storage: () => undefined });
const entries = (activity: ReturnType<typeof store>) => [...activity.getState().entries.values()];
const record = (items: JournalRecord["items"], payload: unknown = { intent: { fieldId: "metadata_credit", value: "Secret desk" } }): JournalRecord =>
  ({ id: "r1", kind: "metadata", createdAt: 1, payload, items, ids: Object.keys(items) });

it("remembers a journal that could not be written as a failure with its count and last checkpoint", () => {
  const activity = store();
  recordAbandonment({ id: "w1", kind: "metadata", count: 3, lastCheckpointAt: 42 }, activity);
  expect(entries(activity)).toMatchObject([{ id: "journal-abandoned:w1", kind: "recovery", plane: "journal", outcomeClass: "failed", cause: "storage-failed", count: 3, imageIds: [], payload: { operation: "metadata", lastCheckpointAt: 42 } }]);
});

it("keeps a discarded record only when something may have landed or is unknown, and never its request values", () => {
  const activity = store();
  const fine = record({ a: { s: "done", final: { imageId: "a", state: "unchanged", observation: "observed", result: { outcome: "unchanged" } } }, b: { s: "unsent" } });
  recordDiscard(fine, classify(fine), activity);
  expect(entries(activity)).toEqual([]);

  const sent = record({ a: { s: "unsent" }, b: { s: "sending" }, c: { s: "acked", result: { outcome: "acknowledged" } } });
  recordDiscard(sent, classify(sent), activity);
  expect(entries(activity)).toMatchObject([{ id: "recovery:r1", kind: "recovery", plane: "journal", outcomeClass: "uncertain", cause: "recovery-unavailable", imageIds: ["b", "c"], count: 2,
    payload: { operation: "metadata", fieldId: "metadata_credit", notApplied: 1 } }]);
  expect(JSON.stringify(entries(activity))).not.toContain("Secret desk");
});

it("counts, but does not list, ids and field names that do not look like identifiers", () => {
  const activity = store();
  const odd = record({ "ok-1": { s: "sending" }, "Secret desk value with spaces": { s: "sending" } }, { intent: { fieldId: "Secret desk value" } });
  recordDiscard(odd, classify(odd), activity);
  const [entry] = entries(activity);
  expect(entry).toMatchObject({ imageIds: ["ok-1"], count: 2 });
  expect(JSON.stringify(entry)).not.toContain("Secret");
});

it("remembers records that could not be read as a count without ids", () => {
  const activity = store();
  recordUnreadable(0, activity);
  expect(entries(activity)).toEqual([]);
  recordUnreadable(2, activity);
  expect(entries(activity)).toMatchObject([{ kind: "recovery", plane: "journal", outcomeClass: "discarded", cause: "recovery-unavailable", imageIds: [], count: 2 }]);
});
