import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { apiGetByIds } from "@/dal/grid-api-search-adapter";
import { activityIssues } from "@/lib/activity-issues";
import { BATCH_POLICY } from "@/lib/batch-execution";
import { executeImageLifecycle } from "@/lib/grid-commands";
import { invalidateGridSession, resetGridSessionForTests, restoreGridSession } from "@/lib/grid-api-instance";
import { publishImages } from "@/lib/image-publication";
import type { Image } from "@/types/image";
import { captureLifecycleIssueRead, startImageLifecycle, useImageLifecycleStore } from "./image-lifecycle-store";

// Small rounds read by ID; the fixture serves them from the same grouped reader so one mock owns every read.
vi.mock("@/dal/grid-api-search-adapter", () => {
  const apiGetByIds = vi.fn(async (_ids: string[]) => [] as Image[]);
  return { apiGetByIds, apiGetImage: async (id: string) => { const [image] = await apiGetByIds([id]); return image && { image }; } };
});
vi.mock("@/lib/grid-commands", () => ({ gridLabelEditingEnabled: () => true, executeImageLifecycle: vi.fn(async () => ({ outcome: "acknowledged" })) }));
vi.mock("@/lib/image-publication", () => ({ publishImages: vi.fn(), hasNewerImageCopy: () => false,
  ownsStandalonePublication: () => false, readForStandalonePublication: async () => undefined }));
vi.mock("./enrichment-store", () => ({ attachedEnrichment: () => undefined }));

const image = (id: string, state: "archived" | "deleted" | "ordinary") => ({ id,
  ...(state === "archived" && { userMetadata: { archived: true } }),
  ...(state === "deleted" && { softDeletedMetadata: { deletedBy: "fixture", deleteTime: "2026-12-13T00:00:00Z" } }),
}) as Image;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  activityIssues.setState({ entries: new Map(), imageIds: new Set() });
});
afterEach(() => { resetGridSessionForTests(); vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([1, 101, 500])("bounds lifecycle writes and readback with %i targets", async count => {
  const targets = Array.from({ length: count }, (_, index) => `rollover-${count}-${index}`);
  const firstGroup = targets.slice(0, BATCH_POLICY.maxTargets);
  const twoGroups = targets.slice(0, 2 * BATCH_POLICY.maxTargets);
  let activeWrites = 0;
  let peakWrites = 0;
  vi.mocked(executeImageLifecycle).mockImplementation(async () => {
    peakWrites = Math.max(peakWrites, ++activeWrites);
    await new Promise(resolve => setTimeout(resolve, 2));
    activeWrites--;
    return { outcome: "acknowledged" };
  });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  vi.mocked(apiGetByIds).mockImplementationOnce(async ids => {
    await held;
    return ids.map(id => image(id, "archived"));
  }).mockImplementation(async ids => ids.map(id => image(id, "archived")));
  const confirmed = vi.fn();
  expect(startImageLifecycle("undelete", targets, confirmed)).toBe(true);
  try {
    await vi.advanceTimersByTimeAsync(1000);
    expect(apiGetByIds).toHaveBeenCalledTimes(1);
    expect(vi.mocked(executeImageLifecycle).mock.calls.map(([, id]) => id)).toEqual(twoGroups);
    expect(vi.mocked(apiGetByIds).mock.calls[0][0]).toEqual(firstGroup);
    expect(confirmed).not.toHaveBeenCalled();
    release();
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(confirmed).toHaveBeenCalledWith(targets));
    expect(vi.mocked(executeImageLifecycle).mock.calls.map(([, id]) => id)).toEqual(targets);
    expect(vi.mocked(apiGetByIds).mock.calls.flatMap(([ids]) => ids)).toEqual(targets);
    expect(peakWrites).toBe(Math.min(count, BATCH_POLICY.speed.concurrency));
  } finally {
    release();
    await vi.runAllTimersAsync();
  }
});

it("does not resume held lifecycle work after the successor group loses its session", async () => {
  const targets = Array.from({ length: 2 * BATCH_POLICY.maxTargets + 1 }, (_, index) => `session-rollover-${index}`);
  const firstSuccessor = targets[BATCH_POLICY.maxTargets];
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  vi.mocked(apiGetByIds).mockImplementationOnce(async ids => {
    await held;
    return ids.map(id => image(id, "archived"));
  });
  vi.mocked(executeImageLifecycle).mockImplementation(async (_, id) => {
    if (id !== firstSuccessor) return { outcome: "acknowledged" };
    invalidateGridSession(419);
    return { outcome: "unknown" };
  });
  const confirmed = vi.fn();
  expect(startImageLifecycle("undelete", targets, confirmed)).toBe(true);
  try {
    await vi.waitFor(() => expect(executeImageLifecycle).toHaveBeenCalledWith("undelete", firstSuccessor));
    restoreGridSession({ permissions: {}, identity: null });
    release();
    await vi.waitFor(() => expect(useImageLifecycleStore.getState().active).toBeNull());
    expect(publishImages).not.toHaveBeenCalled();
    expect(confirmed).not.toHaveBeenCalled();
    expect(vi.mocked(executeImageLifecycle).mock.calls.map(([, id]) => id)).toEqual(targets.slice(0, BATCH_POLICY.maxTargets + 1));
    expect(apiGetByIds).toHaveBeenCalledTimes(1);
    expect(useImageLifecycleStore.getState().uncertain.has(firstSuccessor)).toBe(true);
  } finally {
    release();
    await vi.runAllTimersAsync();
    useImageLifecycleStore.setState({ uncertain: new Set() });
  }
});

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