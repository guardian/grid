import { expect, it } from "vitest";
import { createActivityStore } from "./activity-issues";
import { reconcileFullFrameIssues, recordFullFrameIssues } from "./operation-issues";

const receipts = (statuses: Record<string, string>) => Object.entries(statuses).map(([id, status]) => ({ id, status }));

it("leaves acknowledged crops out of a Full frame receipt, however many are unseen", () => {
  const activity = createActivityStore({ storage: () => undefined });
  recordFullFrameIssues(receipts({ a: "acknowledged", b: "acknowledged", c: "saved" }), undefined, false, activity);
  expect(activity.getState().entries.size).toBe(0);
  recordFullFrameIssues(receipts({ a: "acknowledged", b: "rejected", c: "uncertain" }), undefined, false, activity);
  expect([...activity.getState().entries.values()]).toMatchObject([{ imageIds: ["b", "c"], count: 2, payload: { rejected: 1, notSent: 0, uncertain: 1, total: 3 } }]);
});

it("answers earlier Full frame receipts by image id when a later batch saves those images, and resolves one left with nothing", () => {
  const activity = createActivityStore({ storage: () => undefined });
  recordFullFrameIssues(receipts({ a: "rejected", b: "rejected", c: "unsent", d: "uncertain" }), undefined, false, activity);
  const [entry] = [...activity.getState().entries.values()];
  reconcileFullFrameIssues(receipts({ b: "saved", d: "unchanged", z: "saved" }), activity);
  expect(activity.getState().entries.get(entry.id)).toMatchObject({ imageIds: ["a", "c"], count: 2, payload: { rejected: 1, notSent: 1, uncertain: 0, total: 4 } });
  reconcileFullFrameIssues(receipts({ a: "rejected", z: "saved" }), activity);
  expect(activity.getState().entries.get(entry.id)?.count).toBe(2);
  reconcileFullFrameIssues(receipts({ a: "saved", c: "saved" }), activity);
  expect(activity.getState().entries.size).toBe(0);
});
