import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { apiGetByIds } from "@/dal/grid-api-search-adapter";
import { activityIssues } from "@/lib/activity-issues";
import { BATCH_POLICY } from "@/lib/batch-execution";
import { executeImageLifecycle } from "@/lib/grid-commands";
import { invalidateGridSession, resetGridSessionForTests, restoreGridSession } from "@/lib/grid-api-instance";
import { publishImages } from "@/lib/image-publication";
import { acceptImageRead, captureImageRead, hasImageFence, recordConfirmedState, recordImageLifecycleRead, resetImageFreshnessForTests, stampImageRead, watchQueuedLabelTargets } from "@/lib/image-read-freshness";
import { CONFIRMATION_READS } from "@/constants/tuning";
import type { Image } from "@/types/image";
import { captureLifecycleIssueRead, startImageLifecycle, useImageLifecycleStore } from "./image-lifecycle-store";
import { useUploadJobsStore } from "./upload-jobs-store";

const byId = vi.hoisted(() => ({ reads: [] as string[], refuse: new Set<string>() }));
// Small rounds read by ID; the fixture serves them from the same grouped reader so one mock owns every read.
vi.mock("@/dal/grid-api-search-adapter", () => {
  class SearchAfterApiError extends Error { constructor(readonly kind: string, readonly status?: number) { super(kind); } }
  const apiGetByIds = vi.fn(async (_ids: string[]) => [] as Image[]);
  return { apiGetByIds, apiSearchVisible: async () => [], SearchAfterApiError, apiGetImage: async (id: string) => {
    byId.reads.push(id);
    if (byId.refuse.has(id)) throw new SearchAfterApiError("refused", 419);
    const [image] = await apiGetByIds([id]);
    return image && { image };
  } };
});
vi.mock("@/lib/grid-commands", () => ({ gridLabelEditingEnabled: () => true, executeImageLifecycle: vi.fn(async () => ({ outcome: "acknowledged" })) }));
vi.mock("@/lib/image-publication", () => ({ publishImages: vi.fn(), hasNewerImageCopy: () => false,
  ownsStandalonePublication: () => false, readForStandalonePublication: async () => undefined, tagStandalonePublication: (result: unknown) => result }));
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
afterEach(() => {
  resetGridSessionForTests(); resetImageFreshnessForTests(); vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals();
  byId.reads.length = 0; byId.refuse.clear();
});
const stamped = (body: Image) => { stampImageRead(body, undefined, captureImageRead(), "lean"); return body; };

it("a realtime read that moves the version floor does not make an older indexed body current again", () => {
  const body = (version: string, issued: number, projection: "lean" | "full") => {
    const read = { id: "floor", userMetadata: { archived: true, lastModified: version } } as Image;
    stampImageRead(read, undefined, issued, projection);
    return read;
  };
  recordImageLifecycleRead(body("2026-12-20T00:00:01Z", 1, "lean"));
  const indexed = body("2026-12-20T00:00:01Z", 20, "lean");
  expect(acceptImageRead(indexed)).toBe(indexed);
  const realtime = body("2026-12-20T00:00:02Z", 19, "full");
  expect(acceptImageRead(realtime)).toBe(realtime);
  expect(acceptImageRead(indexed)).toBeUndefined();
});

it("a shown copy that fails the metadata floor is not kept to satisfy a confirmed crop", () => {
  const crop = (lastModified: string, version: string, issued: number, withCrop: boolean) => {
    const read = { id: "held", lastModified, userMetadata: { lastModified: version }, ...(withCrop && { exports: [{ id: "crop" }] }) } as unknown as Image;
    stampImageRead(read, undefined, issued, "lean");
    return read;
  };
  recordConfirmedState(crop("2026-12-20T00:00:01Z", "2026-12-20T00:00:01Z", 5, true), "crop", body => !!body.exports?.length);
  const newerMetadata = crop("2026-12-20T00:00:01Z", "2026-12-20T00:00:02Z", 10, true);
  expect(acceptImageRead(newerMetadata)).toBe(newerMetadata);
  const shown = crop("2026-12-20T00:00:01Z", "2026-12-20T00:00:01Z", 6, true);
  expect(acceptImageRead(crop("2026-12-20T00:00:00Z", "2026-12-20T00:00:00Z", 11, false), shown)).not.toBe(shown);
});

it("a stale hit is refused when two lean confirming bodies each contradict the other hold", () => {
  const read = (state: "deleted" | "ordinary", issued: number, cropped = false) => {
    const body = { ...image("both", state), ...(cropped && { exports: [{ id: "crop" }] }) } as Image;
    stampImageRead(body, undefined, issued, "lean");
    return body;
  };
  recordConfirmedState(read("ordinary", 1, true), "crop", body => !body.softDeletedMetadata && !!body.exports?.length);
  recordConfirmedState(read("deleted", 2), "lifecycle", body => !!body.softDeletedMetadata);
  expect(acceptImageRead(read("ordinary", 3))).toBeUndefined();
});

it("a hold and a queued edit's reservation never delete each other's record", () => {
  const expiry = CONFIRMATION_READS.stateHoldMs + 1;
  const hold = (id: string) => recordConfirmedState({ id } as Image, "crop", () => true);
  const release = watchQueuedLabelTargets(["reserved"])!;
  hold("reserved");
  vi.advanceTimersByTime(expiry);
  expect(hasImageFence("reserved")).toBe(true);
  release();
  expect(hasImageFence("reserved")).toBe(false);
  hold("held-first");
  watchQueuedLabelTargets(["held-first"])!();
  expect(hasImageFence("held-first")).toBe(true);
  vi.advanceTimersByTime(expiry);
  expect(hasImageFence("held-first")).toBe(false);
});

it.each([1, 51])("a later unrefreshed Search hit cannot undo a Delete confirmed in a round of %i", async count => {
  vi.mocked(apiGetByIds).mockImplementation(async ids => ids.map(id => stamped(image(id, "deleted"))));
  const confirmed = vi.fn();
  const targets = ["fenced-delete", ...Array.from({ length: count - 1 }, (_, index) => `fenced-peer-${index}`)];
  expect(startImageLifecycle("delete", targets, confirmed)).toBe(true);
  await vi.advanceTimersByTimeAsync(1000);
  await vi.waitFor(() => expect(confirmed).toHaveBeenCalledWith(targets));
  expect(byId.reads).toEqual(count === 1 ? targets : []);
  const deleted = vi.mocked(publishImages).mock.calls[0][0][0].image;
  expect(acceptImageRead(stamped(image("fenced-delete", "ordinary")), deleted)).toBe(deleted);
  expect(acceptImageRead(stamped(image("fenced-delete", "ordinary")))).toBe(deleted);
  vi.mocked(executeImageLifecycle).mockResolvedValueOnce({ outcome: "rejected", status: 403, errorKey: "forbidden" });
  expect(startImageLifecycle("undelete", ["fenced-delete"])).toBe(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(acceptImageRead(stamped(image("fenced-delete", "ordinary")), deleted)).toBe(deleted);
  // A realtime read is authoritative: another user's restore shows at once.
  const restored = { ...image("fenced-delete", "archived"), userMetadata: { archived: true, lastModified: "2026-12-20T00:00:00Z" } } as Image;
  stampImageRead(restored, undefined, captureImageRead(), "full");
  expect(acceptImageRead(restored, deleted)).toBe(restored);
});

it("a by-ID body is not overtaken by an equivalent Search read issued after it", () => {
  const body = (projection: "lean" | "full") => {
    const read = { ...image("equivalent", "archived"), userMetadata: { archived: true, lastModified: "2026-12-20T00:00:00Z" } } as Image;
    stampImageRead(read, undefined, captureImageRead(), projection);
    return read;
  };
  recordImageLifecycleRead(body("lean"));
  const realtime = body("full");
  const indexed = body("lean");
  expect(acceptImageRead(indexed)).toBe(indexed);
  expect(acceptImageRead(realtime)).toBe(realtime);
});

it("a session refusal during by-ID confirmation stops a matching peer from publishing", async () => {
  const peer = "refused-peer";
  byId.refuse.add("refused-first");
  vi.mocked(apiGetByIds).mockImplementation(async ids => {
    await new Promise(resolve => setTimeout(resolve, 50));
    return ids.map(id => stamped(image(id, "deleted")));
  });
  const confirmed = vi.fn();
  expect(startImageLifecycle("delete", ["refused-first", peer], confirmed)).toBe(true);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(useImageLifecycleStore.getState().active).toBeNull();
  expect(byId.reads).toContain(peer);
  expect(publishImages).not.toHaveBeenCalled();
  expect(confirmed).not.toHaveBeenCalled();
  useImageLifecycleStore.setState({ uncertain: new Set() });
});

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
  // A confirmation read is not proof of Search visibility, which the fixture never shows.
  useUploadJobsStore.setState({ batches: [{ id: "local", createdAt: Date.now(),
    attempts: [{ id: "attempt", name: "dup.jpg", size: 1, phase: "deleted-duplicate", statusId: targets[0] }] }] });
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
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("deleted-duplicate");
  } finally {
    release();
    await vi.runAllTimersAsync();
    useUploadJobsStore.setState({ batches: [] });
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