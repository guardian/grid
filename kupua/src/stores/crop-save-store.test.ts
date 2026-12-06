// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type { Image } from "@/types/image";
import { activityIssues } from "@/lib/activity-issues";

const session = vi.hoisted(() => ({ loss: null as { lostAt: number } | null, invalid: false }));
vi.mock("@/lib/grid-api-instance", () => ({ isGridSessionInvalidated: () => session.invalid, invalidateGridSession: vi.fn(), getLastGridSessionLoss: () => session.loss }));
const commands = vi.hoisted(() => ({ execute: vi.fn(), observe: vi.fn() }));
vi.mock("@/lib/grid-commands", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/grid-commands")>(), executeGridCommand: commands.execute, observeSavedCrop: commands.observe }));
vi.mock("@/lib/image-publication", () => ({ publishImages: vi.fn(), hasNewerImageCopy: () => false, tagStandalonePublication: <T,>(result: T) => result }));
const read = vi.hoisted(() => vi.fn());
const reloaded = vi.hoisted(() => ({ value: true }));
vi.mock("@/lib/work-journal", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/work-journal")>(), continuesRecordedWork: () => reloaded.value }));
vi.mock("@/dal/grid-api-search-adapter", () => ({ apiGetImage: read, SearchAfterApiError: class extends Error {} }));

afterEach(() => { vi.useRealTimers(); session.loss = null; session.invalid = false; read.mockReset(); commands.execute.mockReset(); commands.observe.mockReset(); activityIssues.setState({ entries: new Map(), imageIds: new Set() }); });
const issues = () => [...activityIssues.getState().entries.values()];

const frame = { version: 1 as const, imageId: "A", size: { width: 1200, height: 800 }, cropKey: "freeform", ratio: null,
  rect: { x: 0, y: 0, width: 600, height: 400 } };
const withExport = (date: string): { image: Image; enrichment: object } => ({
  image: { id: "A", uploadTime: "", uploadedBy: "", metadata: {}, source: { mimeType: "image/jpeg", dimensions: frame.size },
    exports: [{ id: "0_0_600_400", date, assets: [{ mimeType: "image/jpeg", dimensions: { width: 600, height: 400 }, file: "/c.jpg" }] }] } as Image,
  enrichment: { resource: { links: [{ rel: "crops", href: "https://cropper.example.test/crops/A" }] } },
});

it("resumes a reloaded manual crop by reading, lands only a newer export, and gives up at its deadline", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
  vi.setSystemTime(1_000_000);
  sessionStorage.setItem("kupua.crop.saving", JSON.stringify([{ imageId: "A", startedAt: 1_000_000, expectedId: "0_0_600_400",
    priorDate: "2026-11-01T00:00:00.000Z", frame }]));
  const store = await import("./crop-save-store");
  const { useToastStore } = await import("./toast-store");
  const landed = vi.fn();
  store.onCropLanded("A", landed);
  activityIssues.getState().recordIssue({ id: "crop:A", kind: "crop", plane: "crop", outcomeClass: "rejected", imageIds: ["A"] });
  read.mockResolvedValueOnce(withExport("2026-10-01T00:00:00.000Z")).mockResolvedValueOnce(withExport("2026-11-01T00:00:00.000Z"))
    .mockResolvedValueOnce(withExport("2026-11-27T00:00:00.000Z"));
  store.resumeCropSaves();
  expect(store.useCropSaveStore.getState().saves.get("A")?.phase).toBe("saving");
  await vi.advanceTimersByTimeAsync(1000);
  expect(landed).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  expect(landed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ image: expect.objectContaining({ id: "A" }) }), "0_0_600_400");
  expect(store.isCropBusy("A")).toBe(false);
  expect(issues()).toEqual([]);
  expect(sessionStorage.getItem("kupua.crop.saving")).toBeNull();

  sessionStorage.setItem("kupua.crop.saving", JSON.stringify([{ imageId: "A", startedAt: Date.now(), expectedId: "0_0_600_400", priorDate: null, frame }]));
  read.mockResolvedValue(undefined);
  store.resumeCropSaves();
  await vi.advanceTimersByTimeAsync(store.CROP_RESUME_MS + 30_000);
  expect(store.isCropBusy("A")).toBe(false);
  expect(useToastStore.getState().queue.at(-1)?.message).toBe("Could not confirm whether the crop was saved");
  expect(read.mock.calls.length).toBeLessThan(40);
  expect(issues()).toMatchObject([{ id: "crop:A", kind: "crop", plane: "crop", outcomeClass: "uncertain", imageIds: ["A"], payload: { expectedId: "0_0_600_400" } }]);

  expect(store.beginCropSave("B")).toBe(true);
  store.finishCropSave("B", true);
  store.useCropSaveStore.setState({ saves: new Map() });
  store.resumeCropSaves();
  expect(store.beginCropSave("B")).toBe(false);
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  expect(store.isCropBusy("B")).toBe(false);
});

it("remembers each manual crop outcome the user may need to check, and clears it when a later crop lands", async () => {
  const store = await import("./crop-save-store");
  const request = { x: 0, y: 0, width: 600, height: 400 } as never;
  const save = async () => { activityIssues.setState({ entries: new Map(), imageIds: new Set() }); store.saveCrop("A", request, frame, null); await vi.waitFor(() => expect(store.useCropSaveStore.getState().saves.get("A")?.phase).not.toBe("saving")); };
  const receipt = { id: "0_0_600_400", date: "2026-11-27T00:00:00.000Z" };
  for (const [result, outcomeClass] of [[{ outcome: "rejected", status: 403, errorKey: "no" }, "rejected"], [{ outcome: "blocked", reason: "unavailable" }, "not-sent"],
    [{ outcome: "unknown" }, "uncertain"]] as const) {
    commands.execute.mockResolvedValueOnce(result);
    await save();
    expect(issues()).toMatchObject([{ id: "crop:A", outcomeClass, imageIds: ["A"], count: 1, payload: { expectedId: "0_0_600_400" } }]);
    store.resetCropSavesForTests();
  }
  commands.execute.mockRejectedValueOnce(new Error("private detail"));
  await save();
  expect(issues()).toMatchObject([{ outcomeClass: "uncertain" }]);
  expect(JSON.stringify(issues())).not.toContain("private detail");
  store.resetCropSavesForTests();
  commands.execute.mockResolvedValueOnce({ outcome: "acknowledged", crop: receipt });
  commands.observe.mockResolvedValueOnce(undefined);
  await save();
  expect(issues()).toMatchObject([{ id: "crop:A", outcomeClass: "not-visible", payload: { expectedId: "0_0_600_400", receiptId: "0_0_600_400" } }]);
  store.resetCropSavesForTests();
  commands.execute.mockResolvedValueOnce({ outcome: "acknowledged", crop: receipt });
  commands.observe.mockResolvedValueOnce(withExport(receipt.date));
  await save();
  expect(issues()).toEqual([]);
});

it("keeps the crop saving, persisted and locked through a lagging readback, then reports once with a Check again scoped to that attempt", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
  const store = await import("./crop-save-store");
  const { useToastStore } = await import("./toast-store");
  const request = { x: 0, y: 0, width: 600, height: 400 } as never;
  const receipt = { id: "0_0_600_400", date: "2026-11-27T00:00:00.000Z" };
  const landed = vi.fn();
  store.onCropLanded("A", landed);
  useToastStore.setState({ queue: [] });
  let settle!: (value: unknown) => void;
  commands.execute.mockResolvedValueOnce({ outcome: "acknowledged", crop: receipt });
  commands.observe.mockReturnValueOnce(new Promise(resolve => { settle = resolve; }));
  store.saveCrop("A", request, frame, null);
  await vi.advanceTimersByTimeAsync(60_000);
  // Still acknowledged-but-unseen: the saving state, its session record and the lock all remain, with nothing said.
  expect(store.useCropSaveStore.getState().saves.get("A")?.phase).toBe("saving");
  expect(store.isCropBusy("A")).toBe(true);
  expect(sessionStorage.getItem("kupua.crop.saving")).toContain(receipt.id);
  expect(useToastStore.getState().queue).toEqual([]);
  expect(issues()).toEqual([]);
  settle(undefined);
  await vi.advanceTimersByTimeAsync(0);
  expect(store.isCropBusy("A")).toBe(false);
  expect(useToastStore.getState().queue.map(toast => toast.message)).toEqual(["Crop saved, but Grid isn't showing it yet"]);
  expect(issues()).toMatchObject([{ id: "crop:A", outcomeClass: "not-visible", payload: { receiptId: receipt.id } }]);
  const stale = useToastStore.getState().queue[0].action!;

  // A newer crop of the same image owns the image now: the old notice's Check again does nothing.
  commands.execute.mockResolvedValueOnce({ outcome: "acknowledged", crop: { ...receipt, date: "2026-11-28T00:00:00.000Z" } });
  commands.observe.mockReturnValueOnce(new Promise(() => {}));
  store.saveCrop("A", request, frame, null);
  await vi.advanceTimersByTimeAsync(0);
  const looks = commands.observe.mock.calls.length;
  stale.run();
  await vi.advanceTimersByTimeAsync(0);
  expect(commands.observe).toHaveBeenCalledTimes(looks);
  expect(landed).not.toHaveBeenCalled();

  // Within its own attempt, Check again only looks: it publishes, clears that attempt's issue, and never closes the editor.
  store.resetCropSavesForTests();
  store.onCropLanded("A", landed);
  useToastStore.setState({ queue: [] });
  commands.execute.mockResolvedValueOnce({ outcome: "acknowledged", crop: receipt });
  commands.observe.mockResolvedValueOnce(undefined);
  store.saveCrop("A", request, frame, null);
  await vi.advanceTimersByTimeAsync(0);
  commands.observe.mockResolvedValueOnce(withExport(receipt.date));
  useToastStore.getState().queue[0].action!.run();
  await vi.advanceTimersByTimeAsync(0);
  expect(issues()).toEqual([]);
  expect(landed).not.toHaveBeenCalled();
});

it("does not report a crop as not showing when the session was lost during its readback", async () => {
  const store = await import("./crop-save-store");
  const { useToastStore } = await import("./toast-store");
  useToastStore.setState({ queue: [] });
  commands.execute.mockResolvedValueOnce({ outcome: "acknowledged", crop: { id: "0_0_600_400", date: "2026-11-27T00:00:00.000Z" } });
  commands.observe.mockImplementationOnce(async () => { session.invalid = true; return undefined; });
  store.saveCrop("A", { x: 0, y: 0, width: 600, height: 400 } as never, frame, null);
  await vi.waitFor(() => expect(store.isCropBusy("A")).toBe(false));
  expect(useToastStore.getState().queue).toEqual([]);
  expect(issues()).toEqual([]);
});

it("remembers a reloaded crop that is too old to wait for, and one whose recovery read is refused", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
  vi.setSystemTime(10_000_000);
  const store = await import("./crop-save-store");
  const { SearchAfterApiError } = await import("@/dal/grid-api-search-adapter");
  const saved = (startedAt: number, extra = {}) => ({ imageId: "A", startedAt, expectedId: "0_0_600_400", priorDate: null, frame, ...extra });
  const stale = () => sessionStorage.setItem("kupua.crop.saving", JSON.stringify([saved(10_000_000 - store.CROP_RESUME_MS - 1, { receipt: { id: "0_0_600_400", date: "2026-11-27T00:00:00.000Z" } })]));
  stale();
  reloaded.value = false;
  store.resumeCropSaves();
  expect(issues()).toEqual([]);
  reloaded.value = true;
  stale();
  store.resumeCropSaves();
  expect(issues()).toMatchObject([{ id: "crop:A", outcomeClass: "not-visible", payload: { receiptId: "0_0_600_400" } }]);
  store.resetCropSavesForTests();
  activityIssues.setState({ entries: new Map(), imageIds: new Set() });

  sessionStorage.setItem("kupua.crop.saving", JSON.stringify([saved(Date.now())]));
  read.mockRejectedValue(Object.assign(new SearchAfterApiError("unavailable"), { status: 401 }));
  const lostAt = Date.now() + 1;
  session.loss = { lostAt };
  store.resumeCropSaves();
  await vi.advanceTimersByTimeAsync(10);
  expect(store.isCropBusy("A")).toBe(false);
  expect(issues()).toMatchObject([{ id: "crop:A", outcomeClass: "uncertain", cause: "session-lost", lostAt }]);
});

it("names a session loss as the cause of a crop that was not sent or not confirmed, never of a plain rejection", async () => {
  const store = await import("./crop-save-store");
  const request = { x: 0, y: 0, width: 600, height: 400 } as never;
  const save = async () => { activityIssues.setState({ entries: new Map(), imageIds: new Set() }); store.resetCropSavesForTests(); store.saveCrop("A", request, frame, null); await vi.waitFor(() => expect(store.useCropSaveStore.getState().saves.get("A")?.phase).not.toBe("saving")); return issues()[0]; };
  const lostAt = Date.now() + 60_000;
  session.loss = { lostAt };
  commands.execute.mockResolvedValueOnce({ outcome: "blocked", reason: "reload-required" });
  expect(await save()).toMatchObject({ outcomeClass: "not-sent", cause: "session-lost", lostAt });
  commands.execute.mockResolvedValueOnce({ outcome: "unknown" });
  expect(await save()).toMatchObject({ outcomeClass: "uncertain", cause: "session-lost", lostAt });
  commands.execute.mockResolvedValueOnce({ outcome: "rejected", status: 403, errorKey: "no" });
  expect(await save()).not.toHaveProperty("cause");
  session.loss = { lostAt: 1 };
  commands.execute.mockResolvedValueOnce({ outcome: "blocked", reason: "unavailable" });
  expect(await save()).not.toHaveProperty("cause");
});
