import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { activityIssues } from "@/lib/activity-issues";
import type { Image } from "@/types/image";
import { captureLifecycleIssueRead, startImageLifecycle, useImageLifecycleStore } from "./image-lifecycle-store";

vi.mock("@/dal/grid-api-search-adapter", () => ({ apiGetByIds: async () => [], apiGetImage: async () => undefined }));
vi.mock("@/lib/grid-commands", () => ({ gridLabelEditingEnabled: () => true, executeImageLifecycle: async () => ({ outcome: "acknowledged" }) }));
vi.mock("@/lib/image-publication", () => ({ publishImages: vi.fn() }));
vi.mock("./enrichment-store", () => ({}));

const image = (id: string, state: "archived" | "deleted" | "ordinary") => ({ id,
  ...(state === "archived" && { userMetadata: { archived: true } }),
  ...(state === "deleted" && { softDeletedMetadata: { deletedBy: "fixture", deleteTime: "2026-12-13T00:00:00Z" } }),
}) as Image;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  activityIssues.setState({ entries: new Map(), imageIds: new Set() });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("merges separate matching reads without clearing unknown or unrepresented targets", () => {
  const { recordIssue } = activityIssues.getState();
  recordIssue({ id: "restore", kind: "undelete", plane: "image-lifecycle", outcomeClass: "not-visible", imageIds: ["first", "second"], count: 3 });
  recordIssue({ id: "unknown", kind: "undelete", plane: "image-lifecycle", outcomeClass: "uncertain", imageIds: ["first"] });
  const first = captureLifecycleIssueRead(["first"])!;
  const second = captureLifecycleIssueRead(["second"])!;
  first([image("first", "ordinary")]);
  expect(activityIssues.getState().entries.get("restore")?.count).toBe(3);
  captureLifecycleIssueRead(["first"])!([image("first", "archived")]);
  second([image("second", "archived")]);
  expect(activityIssues.getState().entries.get("restore")).toMatchObject({ count: 1, imageIds: [] });
  expect(activityIssues.getState().entries.has("unknown")).toBe(true);
});

it("keeps a newer Undelete locked until it is observed, even if its receipt is dismissed", async () => {
  const target = "restoring";
  activityIssues.getState().recordIssue({ id: "old-delete", kind: "delete", plane: "image-lifecycle", outcomeClass: "not-visible", imageIds: [target] });
  const oldRead = captureLifecycleIssueRead([target])!;
  activityIssues.getState().recordIssue({ id: "other-restore", kind: "undelete", plane: "image-lifecycle", outcomeClass: "not-visible", imageIds: ["other"] });
  const otherRead = captureLifecycleIssueRead(["other"])!;
  expect(startImageLifecycle("undelete", [target])).toBe(true);
  otherRead([image("other", "archived")]);
  expect(activityIssues.getState().entries.has("other-restore")).toBe(false);
  await vi.advanceTimersByTimeAsync(12_000);
  expect(useImageLifecycleStore.getState().active).toBeNull();
  oldRead([image(target, "deleted")]);
  captureLifecycleIssueRead([target])!([image(target, "deleted")]);
  expect(activityIssues.getState().entries.has("old-delete")).toBe(true);
  expect(useImageLifecycleStore.getState().uncertain.has(target)).toBe(true);
  const unseen = [...activityIssues.getState().entries.values()].find(entry => entry.kind === "undelete")!;
  activityIssues.getState().dismissIssue(unseen.id);
  captureLifecycleIssueRead([target])!([image(target, "archived")]);
  expect(useImageLifecycleStore.getState().uncertain.has(target)).toBe(false);
});