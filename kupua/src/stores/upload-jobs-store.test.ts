import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadBatchMembership } from "@/lib/browsing-context";
import { acknowledgeUploadNavigation, applyAttemptPatch, checkUploadAttempt, checkUploadAttempts, configureUploadFollowups, dismissUploadAttempt, disposeUploadJobs, outstandingBatch, retainUploadBatches, submitUploadFiles, uploadAttention, useUploadJobsStore, useUploadPresets, type UploadBatch } from "./upload-jobs-store";
import { markUploadDuplicatesRestored, reconcileRestoredDuplicates } from "./upload-jobs-store";
import { captureImageRead, noteLifecycleIntent, stampImageRead } from "@/lib/image-read-freshness";
import type { Image } from "@/types/image";
import { observeGridUpload, observeUploadedImage, submitGridUpload } from "@/lib/upload-commands";
import { BATCH_STORAGE_BUDGET, BATCH_STORAGE_PREFIX, loadUploadBatches, saveUploadBatch, useLocalPersistenceStore } from "@/lib/local-batch-storage";
import { invalidateGridSession, resetGridSessionForTests, restoreGridSession } from "@/lib/grid-api-instance";
import { uploadBatchFacts } from "@/lib/just-uploaded";

it("reports owned followup transitions but not unrelated metadata activity", async () => {
  const { createMetadataEditorStore, reportUploadFollowups } = await import("./metadata-editor-store");
  const editor = createMetadataEditorStore();
  const save = { id: 1, state: "queued", items: [], excluded: 0, intent: { fieldId: "metadata_description", action: "if-empty", value: "Caption", targetIds: ["upload"] } } as const;
  editor.setState({ saves: new Map([[1, save]]) });
  const report = vi.fn();
  try {
    report.mockImplementationOnce(() => {
      editor.setState({ saves: new Map(editor.getState().saves).set(2, { ...save, id: 2 }) });
      expect(report).toHaveBeenCalledTimes(1);
      editor.setState({ saves: new Map(editor.getState().saves).set(1, { ...save, state: "finished", message: "Save unavailable" }) });
    });
    reportUploadFollowups(editor, [{ id: 1, label: "Filename" }], report);
    expect(report.mock.calls[0][0][0].pending).toBe(true);
    expect(report.mock.lastCall?.[0]).toEqual([{ label: "Filename", pending: false, attention: true, summary: "Not confirmed" }]);
    editor.setState({ saves: new Map() });
    expect(report).toHaveBeenCalledTimes(2);
  } finally { editor.getState().dispose(); }
});

it("reports a follow-up whose queued edit was halted before sending as not sent, not unconfirmed", async () => {
  const { createMetadataEditorStore, reportUploadFollowups } = await import("./metadata-editor-store");
  const editor = createMetadataEditorStore();
  const halted = { id: 1, state: "finished", items: [{ imageId: "upload", state: "not-started", result: { outcome: "blocked", reason: "reload-required" } }], excluded: 0,
    intent: { fieldId: "labels", action: "add", value: "Preset", targetIds: ["upload"] } } as const;
  editor.setState({ saves: new Map([[1, halted]]) });
  const report = vi.fn();
  try {
    reportUploadFollowups(editor, [{ id: 1, label: "Preset label: Preset", kind: "labels" }], report);
    expect(report.mock.lastCall?.[0]).toMatchObject([{ kind: "labels", attention: true, notSent: true }]);
  } finally { editor.getState().dispose(); }
});

vi.mock("@/lib/upload-commands", () => ({ submitGridUpload: vi.fn(), observeGridUpload: vi.fn(), observeUploadedImage: vi.fn() }));
const file = (name: string, bytes = name) => Object.assign(new Blob([bytes]), { name }) as File;
const trackDescriptorWrites = () => {
  const stored = new Map<string, string>();
  const persist = vi.fn((key: string, value: string) => { stored.set(key, value); });
  vi.stubGlobal("sessionStorage", {
    get length() { return stored.size; }, key: (index: number) => [...stored.keys()][index] ?? null,
    getItem: (key: string) => stored.get(key) ?? null, setItem: persist,
    removeItem: (key: string) => stored.delete(key),
  });
  return { stored, persist };
};
afterEach(async () => {
  disposeUploadJobs();
  configureUploadFollowups(undefined);
  useUploadPresets.setState({ labels: [] });
  await Promise.resolve();
  useUploadJobsStore.setState({ batches: [], activityAttemptIds: new Set() });
  uploadBatchMembership.setState({ batches: new Map() });
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe("route-independent upload jobs", () => {
  it("submits one signed attempt per hash within a batch, keeping the first attempt's failure", async () => {
    const { persist } = trackDescriptorWrites();
    const hash = "a".repeat(40);
    const prepared: string[] = [];
    vi.mocked(submitGridUpload).mockImplementation(async (file, _progress, _signal, _recovery, isRepeatedHash) => {
      if (isRepeatedHash?.(hash)) return { outcome: "blocked", stage: "preparation", imageId: hash };
      prepared.push(file.name);
      return { outcome: "failed", stage: "preparation", imageId: hash };
    });
    const batchId = submitUploadFiles([file("a.jpg", "same bytes"), ...Array.from({ length: 25 }, (_, index) => file(`copy-${index}.jpg`, "same bytes"))]);
    submitUploadFiles([file("c.jpg", "same bytes")]);
    await vi.waitFor(() => expect(useUploadJobsStore.getState().batches.map(batch => batch.attempts.map(attempt => [attempt.name, attempt.phase])))
      .toEqual([[ ["a.jpg", "failed"] ], [ ["c.jpg", "failed"] ]]));
    expect(useUploadJobsStore.getState().batches.find(batch => batch.id === batchId)?.submittedFileCount).toBe(26);
    expect(prepared).toEqual(["a.jpg", "c.jpg"]);
    expect(persist.mock.calls.filter(([key]) => key.endsWith(`:${batchId}`))).toHaveLength(3);
  });

  it("retains a large batch and prior history under the descriptor budget", () => {
    const { stored } = trackDescriptorWrites();
    const attempts = Array.from({ length: 3_480 }, (_, index) => {
      const statusId = index.toString(16).padStart(40, "0");
      return {
        id: `35f3b45a-c4aa-46b2-bd81-${String(index).padStart(12, "0")}`,
        name: `20261201-editorial-upload-${index}.jpg`, size: 2_860, statusId,
        submission: { outcome: "accepted", stage: "queued", imageId: statusId, queued: "rejected", httpStatus: 400 } as const,
        ...(index < 952 ? { phase: "complete" as const, imageId: statusId } : {
          phase: "uncertain" as const, presets: [],
          message: "Processing or search visibility is still unconfirmed. Check status again later.",
        }),
      };
    });

    const older = { id: "local-older", createdAt: 1, attempts: attempts.slice(0, 500) };
    const batch = { id: "local-large", createdAt: 2, attempts };
    try {
      saveUploadBatch(older, 1);
      saveUploadBatch(batch, 2);
      expect(loadUploadBatches()).toEqual([{ ...older, restored: true, revision: 1 }, { ...batch, restored: true, revision: 2 }]);
      const bytes = [...stored].reduce((total, [key, value]) => total + 2 * (key.length + value.length), 0);
      expect(bytes).toBeLessThan(BATCH_STORAGE_BUDGET * 0.9);
    } finally { vi.unstubAllGlobals(); }
  });

  it("preserves distinct and missing identities, filenames, and recovery outcomes across reload", () => {
    trackDescriptorWrites();
    const statusId = "a".repeat(40);
    const imageId = "b".repeat(40);
    const first = { id: "first", name: 'caf\u00e9 "caption".jpg', size: 42, phase: "uncertain", statusId, imageId,
      message: "", notificationDismissed: false, processingComplete: true, presets: ["News"], serverError: "Loader diagnostic",
      followupNeeds: [{ kind: "labels", outcome: "not-sent", count: 1, cause: "session-lost", lostAt: 4 }],
      submission: { outcome: "uncertain", stage: "queued", queued: "uncertain", failureKind: "session", lostAt: 0, httpStatus: 401,
        duplicateLookupUnavailable: true },
    } as const;
    const second = { id: "second", name: first.name, size: first.size, phase: "waiting" } as const;
    try {
      saveUploadBatch({ id: "local-recovery", createdAt: 1, attempts: [first, second] }, 1);
      const [saved, interrupted] = loadUploadBatches()[0].attempts;
      expect(saved).toEqual(first);
      expect(interrupted).toMatchObject({ ...second, phase: "interrupted" });
      expect(interrupted.statusId).toBeUndefined();
      expect(interrupted.imageId).toBeUndefined();
      expect(interrupted.submission).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });

  it("stops only the active transfer and continues the queue without replay", async () => {
    vi.useFakeTimers();
    vi.mocked(submitGridUpload).mockImplementationOnce(async (_file, progress, signal) => {
      progress("transfer", "a".repeat(40));
      await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
      return { outcome: "uncertain", stage: "transfer", imageId: "a".repeat(40) };
    }).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId: "b".repeat(40) });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "visible" });
    submitUploadFiles([file("a.jpg"), file("b.jpg")]);
    const { stopUploadTransfer } = await import("./upload-jobs-store");
    stopUploadTransfer(useUploadJobsStore.getState().batches[0].attempts[0].id);
    await vi.advanceTimersByTimeAsync(1);
    const [stopped, next] = useUploadJobsStore.getState().batches[0].attempts;
    expect(stopped).toMatchObject({ phase: "uncertain", statusId: "a".repeat(40) });
    expect(next.phase).toBe("complete");
    expect(submitGridUpload).toHaveBeenCalledTimes(2);
  });

  it.each(["new", "described", "duplicate", "unknown"])("continues a waiting batch after a held %s signed transfer", async caption => {
    vi.useFakeTimers();
    trackDescriptorWrites();
    const firstId = "a".repeat(40);
    const nextId = "b".repeat(40);
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>((_id, _filename, _labels, report) => report([]));
    configureUploadFollowups(followups);
    useUploadPresets.setState({ labels: ["News"] });
    vi.mocked(submitGridUpload).mockImplementationOnce(async (_file, progress, signal, recovery) => {
      progress("transfer", firstId, caption === "duplicate" ? { uploadTime: "2026-12-01T00:00:00Z", uploadedBy: "original-uploader" } : undefined);
      recovery?.dispatched(firstId);
      await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
      return { outcome: "uncertain", stage: "transfer", imageId: firstId,
        ...(caption === "unknown" && { duplicateLookupUnavailable: true }) };
    }).mockResolvedValueOnce({ outcome: "failed", stage: "transfer", imageId: nextId });
    vi.mocked(observeUploadedImage).mockResolvedValueOnce({ outcome: "missing" })
      .mockResolvedValueOnce({ outcome: "unavailable" }).mockResolvedValue({ outcome: "visible", ...(caption === "described" && { hasDescription: true }) });
    try {
      const batchId = submitUploadFiles([file("a.jpg")]);
      submitUploadFiles([file("b.jpg")]);
      const firstCompletedPendingKinds: (string | undefined)[][] = [];
      const unsubscribe = useUploadJobsStore.subscribe(state => {
        const attempt = state.batches.find(batch => batch.id === batchId)?.attempts[0];
        if (attempt?.phase === "complete") firstCompletedPendingKinds.push(attempt.followups?.filter(row => row.pending).map(row => row.kind) ?? []);
      });
      try {
      await vi.advanceTimersByTimeAsync(30_000);
      expect(observeUploadedImage).toHaveBeenCalledTimes(2);
      expect(submitGridUpload).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(15_000);
      const [first] = useUploadJobsStore.getState().batches[0].attempts;
      expect(first).toMatchObject({ phase: "complete", imageId: firstId, submission: { outcome: "uncertain" } });
      expect(firstCompletedPendingKinds[0]).toEqual(caption === "new" ? ["description", "labels"] : ["labels"]);
      expect(followups).toHaveBeenCalledExactlyOnceWith(firstId, caption === "new" ? "a.jpg" : undefined, ["News"], expect.any(Function), true);
      expect(uploadAttention(first)).toBe(caption === "unknown");
      expect(loadUploadBatches()[0].attempts[0]).toMatchObject({ recoveredByVisibility: true, submission: { outcome: "uncertain" } });
      expect(vi.mocked(submitGridUpload).mock.calls.map(([input]) => input.name)).toEqual(["a.jpg", "b.jpg"]);
      } finally { unsubscribe(); }
    } finally { vi.unstubAllGlobals(); }
  });
  it("starts uploads in current batch filename order even when the picker returns them out of order", async () => {
    vi.useFakeTimers();
    vi.mocked(submitGridUpload).mockImplementation(async input => ({
      outcome: "accepted", stage: "transfer", imageId: input.name[0].repeat(40),
    }));
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "visible" });
    const id = submitUploadFiles([file("c.jpg"), file("b.jpg"), file("a.jpg")]);
    await vi.advanceTimersByTimeAsync(1);
    const attempts = useUploadJobsStore.getState().batches.find(batch => batch.id === id)?.attempts;
    expect(vi.mocked(submitGridUpload).mock.calls.map(([input]) => input.name)).toEqual(attempts?.map(attempt => attempt.name));
    expect(attempts?.map(attempt => attempt.name)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  });

  it("retains a dispatched match across interruption without admitting a failed upload to the batch", async () => {
    vi.useFakeTimers();
    const stored = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return stored.size; }, key: (index: number) => [...stored.keys()][index] ?? null,
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key),
    });
    const imageId = "a".repeat(40);
    let failTransfer!: () => void;
    vi.mocked(submitGridUpload).mockImplementationOnce(async (_file, progress) => {
      progress("preparation", imageId);
      progress("transfer", imageId, { uploadTime: "2026-12-01T12:00:00Z", uploadedBy: "original-uploader" });
      await new Promise<void>(resolve => { failTransfer = resolve; });
      return { outcome: "failed", stage: "transfer", imageId };
    });
    submitUploadFiles([file("duplicate.jpg")]);
    await vi.advanceTimersByTimeAsync(1);
    const interrupted = loadUploadBatches()[0].attempts[0];
    expect(interrupted).toMatchObject({ phase: "interrupted", statusId: imageId, alreadyInGrid: true });
    expect(interrupted.submission).toBeUndefined();
    expect([...stored.values()].join("")).not.toContain("original-uploader");

    failTransfer();
    await vi.advanceTimersByTimeAsync(1);
    const batch = useUploadJobsStore.getState().batches[0];
    expect(uploadAttention(batch.attempts[0])).toBe(true);
    const { copies, ordinaryMatches } = uploadBatchFacts(batch);
    expect(copies).toEqual([batch.attempts[0]]);
    expect(ordinaryMatches.has(imageId)).toBe(false);
  });

  it.each([false, true])("settles deleted duplicates without new-upload follow-ups (restored before readback: %s)", async restored => {
    vi.useFakeTimers();
    const imageId = "e".repeat(40);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockImplementation(async () => {
      if (restored) markUploadDuplicatesRestored([imageId]);
      return { outcome: restored ? "visible" : "deleted-duplicate" };
    });
    const followups = vi.fn();
    configureUploadFollowups(followups);
    useUploadPresets.setState({ labels: ["Captured"] });
    submitUploadFiles([file("deleted.jpg")]);
    await vi.advanceTimersByTimeAsync(35_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0]).toMatchObject({ phase: restored ? "restored-duplicate" : "deleted-duplicate", statusId: imageId });
    expect(observeUploadedImage).toHaveBeenCalledOnce();
    expect(followups).not.toHaveBeenCalled();
    if (restored) return;
    const restoredBody = () => {
      const body = { id: imageId, userMetadata: { archived: true } } as Image;
      stampImageRead(body, undefined, captureImageRead(), "lean");
      return body;
    };
    // A Search read issued before a later Delete, or a poll that outlives one, cannot settle the duplicate as restored.
    const early = restoredBody();
    noteLifecycleIntent([imageId]);
    let fresh = false;
    void reconcileRestoredDuplicates([imageId], async () => [fresh ? restoredBody() : early]);
    await vi.advanceTimersByTimeAsync(0);
    noteLifecycleIntent([imageId]);
    fresh = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("deleted-duplicate");
    void reconcileRestoredDuplicates([imageId], async () => [restoredBody()]);
    await vi.advanceTimersByTimeAsync(0);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("restored-duplicate");
  });

  it.each(["known duplicate", "unavailable lookup"])("keeps a captionless %s out of filename saves without losing presets", async scenario => {
    vi.useFakeTimers();
    const imageId = "e".repeat(40);
    const existing = scenario === "known duplicate";
    vi.mocked(submitGridUpload).mockImplementation(async (_file, progress) => {
      if (existing) progress("transfer", imageId, { uploadTime: "2026-12-01T00:00:00Z", uploadedBy: "original-uploader" });
      return { outcome: "accepted", stage: "queued", imageId, queued: "acknowledged",
        ...(!existing && { duplicateLookupUnavailable: true as const }) };
    });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValueOnce({ outcome: "missing" }).mockResolvedValue({ outcome: "visible" });
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>(
      (_imageId, _filename, _labels, report) => report([{ label: "Preset: News", summary: "Saved", pending: false, attention: false }]));
    configureUploadFollowups(followups);
    useUploadPresets.setState({ labels: ["News"] });
    submitUploadFiles([file("different-name.jpg")]);
    await vi.advanceTimersByTimeAsync(1);
    expect(followups).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    const attempt = useUploadJobsStore.getState().batches[0].attempts[0];
    expect(attempt.imageId).toBe(imageId);
    expect(!!attempt.alreadyInGrid).toBe(existing);
    expect(followups).toHaveBeenCalledExactlyOnceWith(imageId, undefined, ["News"], expect.any(Function));
    expect(uploadAttention(attempt)).toBe(!existing);
    expect(attempt.followupNeeds).toEqual(existing ? undefined : [{ kind: "description", outcome: "not-sent" }]);
  });

  it.each(["claimed", "pending", "not sent", "uncertain", "confirmed"])("restores a legacy caption (%s) as ordinary follow-up state without replay", async status => {
    vi.useFakeTimers();
    const { stored } = trackDescriptorWrites();
    const imageId = "e".repeat(40);
    const id = "local-caption";
    const key = BATCH_STORAGE_PREFIX + id;
    const pending = status === "pending";
    const receipt = status === "claimed" ? undefined : {
      kind: "description", label: "Filename description", summary: "", pending, attention: status !== "confirmed" && !pending,
      ...(status === "not sent" && { notSent: true }),
    };
    stored.set(key, JSON.stringify({ version: 2, id, createdAt: Date.now(), revision: 1, messages: [],
      attempts: [["attempt", "legacy.jpg", 1, "interrupted", { s: imageId, processingComplete: true, presets: [],
        r: { o: "accepted", t: "queued", i: true, q: "acknowledged" }, earlyCaption: { receipt } }]],
    }));
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    const followups = vi.fn();
    configureUploadFollowups(followups);
    const loaded = loadUploadBatches();
    expect(uploadAttention(loaded[0].attempts[0])).toBe(true); // The transfer was interrupted.
    expect(loaded[0].attempts[0].followups?.some(row => row.attention)).toBe(status === "confirmed" ? undefined : true);
    useUploadJobsStore.setState({ batches: loaded });
    checkUploadAttempt("attempt");
    await vi.advanceTimersByTimeAsync(1);
    const batch = useUploadJobsStore.getState().batches[0];
    expect(batch.attempts[0]).toMatchObject({ phase: "complete", imageId });
    expect(batch.attempts[0]).not.toHaveProperty("earlyCaption");
    expect(uploadAttention(batch.attempts[0])).toBe(status !== "confirmed");
    const needs = status === "confirmed" ? undefined : [{ kind: "description", outcome: status === "not sent" ? "not-sent" : "unconfirmed" }];
    expect(batch.attempts[0].followupNeeds).toEqual(needs);
    expect(followups).not.toHaveBeenCalled();
    expect(submitGridUpload).not.toHaveBeenCalled();
    expect(stored.get(key)).not.toContain("earlyCaption");
    expect(loadUploadBatches()[0].attempts[0].followupNeeds).toEqual(needs);
  });

  it("captures submission presets once and retains separate uncertain follow-up activity without replay", async () => {
    vi.useFakeTimers();
    const imageId = "e".repeat(40);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    const followups = vi.fn<Parameters<typeof configureUploadFollowups>[0] extends infer Callback ? NonNullable<Callback> : never>();
    configureUploadFollowups(followups);
    useUploadPresets.setState({ labels: ["Captured"] });
    submitUploadFiles([file("submitted-name.jpg")]);
    useUploadPresets.setState({ labels: ["Later preset"] });
    await vi.advanceTimersByTimeAsync(1);
    expect(observeUploadedImage).toHaveBeenCalledExactlyOnceWith(imageId, expect.any(AbortSignal), expect.any(Function));
    expect(followups).toHaveBeenCalledExactlyOnceWith(imageId, "submitted-name.jpg", ["Captured"], expect.any(Function));
    const report = followups.mock.calls[0][3];
    const attempt = useUploadJobsStore.getState().batches[0].attempts[0];
    expect(attempt.phase).toBe("complete");
    const persist = vi.fn();
    vi.stubGlobal("sessionStorage", { length: 0, setItem: persist });
    try {
      const saving = { label: "Filename description", summary: "Saving", pending: true, attention: false };
      report([saving]);
      report([{ ...saving }]);
      report([{ ...saving, summary: "Saving: 0/1 visible" }]);
      expect(persist).toHaveBeenCalledTimes(1);
      acknowledgeUploadNavigation();
      expect(useUploadJobsStore.getState().activityAttemptIds.size).toBe(1);
      report([{ ...saving, summary: "Uncertain", pending: false, attention: true }]);
      expect(persist).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
    acknowledgeUploadNavigation();
    expect(useUploadJobsStore.getState().activityAttemptIds.size).toBe(1);
    checkUploadAttempt(attempt.id);
    await vi.advanceTimersByTimeAsync(1);
    expect(followups).toHaveBeenCalledOnce();
    dismissUploadAttempt(attempt.id);
    expect(useUploadJobsStore.getState().activityAttemptIds.size).toBe(0);
    expect(submitGridUpload).toHaveBeenCalledOnce();
  });

  it.each([{ labels: [] }, { labels: ["Preset"] }])("preserves an existing description while still submitting captured presets ($labels)", async ({ labels }) => {
    vi.useFakeTimers();
    const imageId = "d".repeat(40);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible", hasDescription: true });
    const presetReport = { label: "Preset", summary: "Saved", pending: false, attention: false };
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>(
      (_imageId, _filename, _labels, report) => report([presetReport]));
    configureUploadFollowups(followups);
    useUploadPresets.setState({ labels });
    submitUploadFiles([file("keep-caption.jpg")]);
    await vi.advanceTimersByTimeAsync(1);
    if (labels.length) expect(followups).toHaveBeenCalledExactlyOnceWith(imageId, undefined, labels, expect.any(Function));
    else expect(followups).not.toHaveBeenCalled();
    expect(useUploadJobsStore.getState().batches[0].attempts[0].followups).toEqual([
      { label: "Filename description", summary: "Existing description preserved", pending: false, attention: false },
      ...(labels.length ? [presetReport] : []),
    ]);
  });

  it("records which follow-ups were wanted and not sent, in flight or unconfirmed, and keeps that across a reload", async () => {
    vi.useFakeTimers();
    const stored = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return stored.size; }, key: (index: number) => [...stored.keys()][index] ?? null,
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key),
    });
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId: "a".repeat(40) });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    const needs = () => useUploadJobsStore.getState().batches[0].attempts[0].followupNeeds;
    useUploadPresets.setState({ labels: ["Preset", "Other"] });

    // Editing off: nothing is sent, the row stays quiet, and the data says what was wanted.
    submitUploadFiles([file("a.jpg")]);
    await vi.advanceTimersByTimeAsync(1);
    expect(needs()).toEqual([{ kind: "description", outcome: "not-sent", cause: "editing-off" }, { kind: "labels", outcome: "not-sent", count: 2, cause: "editing-off" }]);
    expect(uploadAttention(useUploadJobsStore.getState().batches[0].attempts[0])).toBe(false);
    expect([...stored.values()].join("")).toContain("editing-off");

    // In flight, then unconfirmed, then confirmed: the need follows the row and clears when nothing is left to check.
    useUploadJobsStore.setState({ batches: [], activityAttemptIds: new Set() });
    uploadBatchMembership.setState({ batches: new Map() });
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>();
    configureUploadFollowups(followups);
    submitUploadFiles([file("b.jpg")]);
    await vi.advanceTimersByTimeAsync(100);
    const report = followups.mock.calls[0][3];
    const row = { label: "Filename description", summary: "Saving", pending: true, attention: false, kind: "description" as const };
    report([row, { label: "Preset label: Preset", summary: "Saving", pending: true, attention: false, kind: "labels" }]);
    expect(needs()).toEqual([{ kind: "description", outcome: "interrupted" }, { kind: "labels", outcome: "interrupted" }]);
    const label = (summary: string, extra: object) => ({ label: `Preset label: ${summary}`, summary, pending: false, attention: false, kind: "labels" as const, ...extra });
    report([row, label("One", { attention: true }), label("Two", { notSent: true, attention: true }), label("Three", { notSent: true, attention: true })]);
    expect(needs()).toEqual([{ kind: "description", outcome: "interrupted" }, { kind: "labels", outcome: "not-sent", count: 2 }]);
    report([{ ...row, pending: false, attention: true, summary: "Uncertain" }, { label: "Preset label: Preset", summary: "Saved", pending: false, attention: false, kind: "labels" }]);
    expect(needs()).toEqual([{ kind: "description", outcome: "unconfirmed" }]);
    const batchId = useUploadJobsStore.getState().batches[0].id;
    disposeUploadJobs();
    vi.resetModules();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" } as PerformanceNavigationTiming]);
    const restored = await import("./upload-jobs-store");
    try {
      const attempt = restored.useUploadJobsStore.getState().batches.find(batch => batch.id === batchId)!.attempts[0];
      expect(attempt.followupNeeds).toEqual([{ kind: "description", outcome: "unconfirmed" }]);
      expect(attempt.followups).toMatchObject([{ label: "Description", summary: "Not confirmed. Open it to check.", attention: true }]);
    } finally {
      restored.disposeUploadJobs();
      restored.useUploadJobsStore.setState({ batches: [] });
      vi.unstubAllGlobals();
      vi.mocked(performance.getEntriesByType).mockRestore();
    }
  });

  it("names a session lost while follow-ups were being sent as the cause of those it could not send", async () => {
    vi.useFakeTimers();
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId: "a".repeat(40) });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>();
    configureUploadFollowups(followups);
    try {
      submitUploadFiles([file("c.jpg")]);
      await vi.advanceTimersByTimeAsync(1);
      vi.advanceTimersByTime(5);
      const report = followups.mock.calls[0][3];
      const unconfirmed = { label: "Filename description", summary: "Uncertain", pending: false, attention: true, kind: "description" as const };
      report([unconfirmed]);
      expect(useUploadJobsStore.getState().batches[0].attempts[0].followupNeeds).toEqual([{ kind: "description", outcome: "unconfirmed" }]);
      invalidateGridSession(419);
      report([unconfirmed, { label: "Preset label: Preset", summary: "Not sent", pending: false, attention: true, notSent: true, kind: "labels" }]);
      expect(useUploadJobsStore.getState().batches[0].attempts[0].followupNeeds).toEqual([{ kind: "description", outcome: "unconfirmed" },
        { kind: "labels", outcome: "not-sent", count: 1, cause: "session-lost", lostAt: expect.any(Number) }]);
    } finally { resetGridSessionForTests(); }
  });

  it("keeps when the session was lost beside a transfer that ended unsent or unconfirmed, and nothing for an older loss or a size refusal", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(submitGridUpload)
        .mockResolvedValueOnce({ outcome: "blocked", stage: "preparation", reason: "Session expired", failureKind: "session" })
        .mockImplementationOnce(async () => { invalidateGridSession(419); return { outcome: "failed", stage: "transfer", reason: "Server error", failureKind: "server" }; })
        .mockResolvedValueOnce({ outcome: "failed", stage: "preparation", reason: "Too large", failureKind: "size" });
      invalidateGridSession(419);
      submitUploadFiles([file("d.jpg"), file("e.jpg"), file("f.jpg")]);
      await vi.advanceTimersByTimeAsync(1);
      const [session, midTransfer, size] = useUploadJobsStore.getState().batches[0].attempts.map(attempt => attempt.submission);
      expect(session).toMatchObject({ failureKind: "session", lostAt: expect.any(Number) });
      expect(midTransfer).toMatchObject({ failureKind: "server", lostAt: expect.any(Number) });
      expect(size).not.toHaveProperty("lostAt");

      vi.mocked(submitGridUpload).mockResolvedValueOnce({ outcome: "failed", stage: "transfer", reason: "Server error", failureKind: "server" });
      await vi.advanceTimersByTimeAsync(50);
      submitUploadFiles([file("g.jpg")]);
      await vi.advanceTimersByTimeAsync(1);
      expect(useUploadJobsStore.getState().batches[1].attempts[0].submission).not.toHaveProperty("lostAt");
    } finally { resetGridSessionForTests(); }
  });

  it("logs a queued rejection once without concealing a later processing failure", async () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "queued", imageId: "4".repeat(40), queued: "rejected" });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "failed" });
    try {
      submitUploadFiles([file("processing-failure.jpg")]);
      await vi.advanceTimersByTimeAsync(1);
      expect(errors).toHaveBeenCalledTimes(2);
      expect(errors).toHaveBeenCalledWith("[Upload]", expect.objectContaining({ stage: "queued", message: "Queued status update rejected." }));
      expect(errors).toHaveBeenCalledWith("[Upload]", expect.objectContaining({ stage: "processing", message: "The loader reports processing failed." }));
    } finally { errors.mockRestore(); }
  });

  it("keeps only the current activity round, preserves running work through navigation and acknowledges individual errors without deleting history", async () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const firstId = "1".repeat(40);
    const secondId = "2".repeat(40);
    useUploadJobsStore.setState({ batches: [{ id: "local-old", createdAt: 1, attempts: [
      { id: "old-success", name: "old.jpg", size: 1, phase: "complete", imageId: "0".repeat(40) },
    ] }] });
    vi.mocked(submitGridUpload).mockResolvedValueOnce({ outcome: "accepted", stage: "transfer", imageId: firstId })
      .mockResolvedValueOnce({ outcome: "accepted", stage: "transfer", imageId: secondId })
      .mockResolvedValueOnce({ outcome: "failed", stage: "transfer", imageId: "3".repeat(40), reason: "Synthetic transfer rejection." });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    try {
      submitUploadFiles([file("first.jpg")]);
      submitUploadFiles([file("second.jpg")]);
      expect(useUploadJobsStore.getState().activityAttemptIds.size).toBe(2);
      acknowledgeUploadNavigation();
      expect(useUploadJobsStore.getState().activityAttemptIds.size).toBe(2);
      await vi.advanceTimersByTimeAsync(2_100);
      expect(useUploadJobsStore.getState().activityAttemptIds.has("old-success")).toBe(false);
      expect(errors).not.toHaveBeenCalled();
      const previousRound = [...useUploadJobsStore.getState().activityAttemptIds];
      const batchId = submitUploadFiles([file("failed.jpg")])!;
      await vi.advanceTimersByTimeAsync(1);
      expect(previousRound.some(id => useUploadJobsStore.getState().activityAttemptIds.has(id))).toBe(false);
      const attempt = useUploadJobsStore.getState().batches.find(batch => batch.id === batchId)!.attempts[0];
      acknowledgeUploadNavigation();
      expect(useUploadJobsStore.getState().activityAttemptIds.has(attempt.id)).toBe(true);
      expect(errors).toHaveBeenCalledWith("[Upload]", expect.objectContaining({
        filename: "failed.jpg", mediaId: "3".repeat(40), message: "Synthetic transfer rejection.",
      }));
      vi.mocked(submitGridUpload).mockResolvedValueOnce({ outcome: "accepted", stage: "transfer", imageId: "4".repeat(40) });
      submitUploadFiles([file("next-round.jpg")]);
      expect(useUploadJobsStore.getState().activityAttemptIds.has(attempt.id)).toBe(true);
      await vi.advanceTimersByTimeAsync(2_100);
      dismissUploadAttempt(attempt.id);
      expect(useUploadJobsStore.getState().activityAttemptIds.size).toBe(1);
      acknowledgeUploadNavigation();
      expect(useUploadJobsStore.getState().activityAttemptIds.size).toBe(0);
      expect(useUploadJobsStore.getState().batches.find(batch => batch.id === batchId)?.attempts[0])
        .toMatchObject({ phase: "failed", notificationDismissed: true });
    } finally { errors.mockRestore(); }
  });

  it("drops finished batches older than a day, and the oldest finished ones when storage is full, never unfinished work", async () => {
    vi.useFakeTimers();
    const stored = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return stored.size; }, key: (index: number) => [...stored.keys()][index] ?? null,
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { if (!stored.has(key) && stored.size >= 3) throw new DOMException("Quota", "QuotaExceededError"); stored.set(key, value); },
      removeItem: (key: string) => stored.delete(key),
    });
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId: "a".repeat(40) });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    const finished = async (name: string) => {
      const id = submitUploadFiles([file(name)])!;
      await vi.advanceTimersByTimeAsync(10);
      return id;
    };
    try {
      const old = await finished("old.jpg");
      vi.setSystemTime(Date.now() + 25 * 60 * 60_000);
      const first = await finished("first.jpg");
      expect(useUploadJobsStore.getState().batches.map(batch => batch.id)).toEqual([first]);
      expect(uploadBatchMembership.getState().batches.has(old)).toBe(false);
      const second = await finished("second.jpg");
      const third = await finished("third.jpg");
      const fourth = await finished("fourth.jpg");
      expect(useUploadJobsStore.getState().batches.map(batch => batch.id)).toEqual([second, third, fourth]);
      expect(useLocalPersistenceStore.getState().batchIssues[fourth]).toBeUndefined();
    } finally { disposeUploadJobs(); vi.unstubAllGlobals(); }
  });

  it.each(["oversized", "protected work", "recoverable"] as const)("culls finished history only when it can help (%s)", scenario => {
    const { stored } = trackDescriptorWrites();
    const attempts: UploadBatch["attempts"] = Array.from({ length: 4_000 }, (_, index) => ({
      id: `35f3b45a-c4aa-46b2-bd81-${String(index).padStart(12, "0")}`, name: `${"a".repeat(230)}-${index}.jpg`, size: 10, phase: "waiting",
    }));
    const old: UploadBatch = { id: "local-old", createdAt: Date.now(), attempts: [{ id: "old", name: "old.jpg", size: 10, phase: "complete" }] };
    const previous = scenario === "oversized" ? [old] : [old, {
      id: "local-prior", createdAt: Date.now(), attempts: attempts.slice(0, 2_000).map(attempt =>
        scenario === "recoverable" ? { ...attempt, phase: "complete" as const } : attempt),
    }];
    const next: UploadBatch = { id: "local-next", createdAt: Date.now(), attempts: scenario === "oversized" ? attempts : attempts.slice(2_000) };
    try {
      useUploadJobsStore.setState({ batches: previous });
      expect(stored.size).toBe(previous.length);
      const snapshot = [...stored];
      useUploadJobsStore.setState({ batches: [...previous, next] });
      if (scenario === "recoverable") {
        expect(useLocalPersistenceStore.getState().batchIssues[next.id]).toBeUndefined();
        expect(loadUploadBatches().map(batch => batch.id)).toEqual([next.id]);
        expect(useUploadJobsStore.getState().batches).toEqual([next]);
      } else {
        expect(useLocalPersistenceStore.getState().batchIssues[next.id]).toBeTruthy();
        expect([...stored.keys()]).toEqual(snapshot.map(([key]) => key));
        expect(snapshot.every(([key, value]) => stored.get(key) === value)).toBe(true);
        expect(useUploadJobsStore.getState().batches).toEqual([...previous, next]);
      }
    } finally {
      useUploadJobsStore.setState({ batches: [] });
      vi.unstubAllGlobals();
    }
  });

  it("does not restore an evicted batch while saving multiple snapshots", () => {
    const { stored, persist } = trackDescriptorWrites();
    const active: UploadBatch = { id: "local-active", createdAt: Date.now(), attempts: [{
      id: "active", name: "active.jpg", size: 10, phase: "waiting",
    }] };
    const done: UploadBatch = { id: "local-done", createdAt: Date.now(), attempts: [{
      id: "done", name: "done.jpg", size: 10, phase: "complete", imageId: "a".repeat(40),
    }] };
    try {
      useUploadJobsStore.setState({ batches: [active, done] });
      persist.mockImplementation((key, value) => {
        if (key.endsWith(active.id) && stored.size > 1) throw new DOMException("Quota", "QuotaExceededError");
        stored.set(key, value);
      });
      disposeUploadJobs();
      expect(loadUploadBatches().map(batch => batch.id)).toEqual([active.id]);
      expect(uploadBatchMembership.getState().batches.has(done.id)).toBe(false);
      expect(useLocalPersistenceStore.getState().batchIssues[done.id]).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });

  it("keeps new work in memory when descriptor storage refuses writes", async () => {
    const stored = new Map<string, string>();
    let refuse = false;
    const listeners = new Map<string, EventListener>();
    vi.stubGlobal("window", { addEventListener: (name: string, listener: EventListener) => listeners.set(name, listener),
      removeEventListener: (name: string) => listeners.delete(name) });
    vi.stubGlobal("sessionStorage", {
      get length() { return stored.size; }, key: (index: number) => [...stored.keys()][index] ?? null,
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { if (refuse) throw new DOMException("Quota", "QuotaExceededError"); stored.set(key, value); },
      removeItem: (key: string) => stored.delete(key),
    });
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "blocked", stage: "preparation" });
    try {
      const ids = Array.from({ length: 7 }, (_, index) => submitUploadFiles([file(`photo-${index}.jpg`)]));
      await vi.waitFor(() => expect(useUploadJobsStore.getState().batches.every(batch => batch.attempts[0].phase === "blocked")).toBe(true));
      const previous = new Map(stored);
      refuse = true;
      const latest = submitUploadFiles([file("latest.jpg")])!;
      await vi.waitFor(() => expect(useUploadJobsStore.getState().batches.at(-1)?.attempts[0].phase).toBe("blocked"));
      expect(stored).toEqual(previous);
      expect(ids.every(id => uploadBatchMembership.getState().batches.has(id!))).toBe(true);
      expect(useUploadJobsStore.getState().batches).toHaveLength(8);
      expect(useLocalPersistenceStore.getState().batchIssues[latest]).toBeTruthy();
      const leaving = { preventDefault: vi.fn(), returnValue: undefined };
      listeners.get("beforeunload")?.(leaving as unknown as Event);
      expect(leaving.preventDefault).toHaveBeenCalledOnce();
      refuse = false;
      retainUploadBatches();
      expect(useLocalPersistenceStore.getState().batchIssues[latest]).toBeUndefined();
      expect(stored.size).toBe(8);
      expect(submitGridUpload).toHaveBeenCalledTimes(8);
      expect(listeners.has("beforeunload")).toBe(false);
    } finally { disposeUploadJobs(); vi.unstubAllGlobals(); }
  });

  it("restores ordered uploads and reads accepted jobs without automatically editing metadata after reload", async () => {
    vi.useFakeTimers();
    const stored = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return stored.size; }, key: (index: number) => [...stored.keys()][index] ?? null,
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key),
    });
    const readyId = "a".repeat(40);
    const pendingId = "b".repeat(40);
    vi.mocked(submitGridUpload).mockImplementation(async input => {
      if (input.name === "too-large.jpg") return { outcome: "failed", stage: "preparation", reason: "File exceeds the configured upload size limit." };
      if (input.name === "z.jpg") return { outcome: "accepted", stage: "queued", imageId: readyId, queued: "rejected" };
      return { outcome: "accepted", stage: "transfer", imageId: input.name === "pending.jpg" ? pendingId : readyId };
    });
    vi.mocked(observeGridUpload).mockImplementation(async id => ({ outcome: "status", status: id === readyId ? "COMPLETED" : "QUEUED" }));
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    const followup = vi.fn((_id: string, name: string | undefined, _labels: readonly string[], report: (items: readonly { label: string; summary: string; pending: boolean; attention: boolean }[]) => void) => {
      report([{ label: "private preset", summary: "Not saved", pending: false, attention: name === "z.jpg" }]);
    });
    configureUploadFollowups(followup);
    const batchId = submitUploadFiles([file("z.jpg"), file("a.jpg"), file("pending.jpg"), file("too-large.jpg")])!;
    await vi.advanceTimersByTimeAsync(2_100);
    dismissUploadAttempt(useUploadJobsStore.getState().batches.find(batch => batch.id === batchId)!.attempts.find(attempt => attempt.name === "too-large.jpg")!.id);
    const revision = uploadBatchMembership.getState().batches.get(batchId)!.revision;
    disposeUploadJobs();
    vi.resetModules();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" } as PerformanceNavigationTiming]);
    const restored = await import("./upload-jobs-store");
    try {
      const batch = restored.useUploadJobsStore.getState().batches.find(item => item.id === batchId);
      expect(batch?.attempts.map(attempt => attempt.name)).toEqual(["a.jpg", "pending.jpg", "too-large.jpg", "z.jpg"]);
      expect(batch?.attempts.map(attempt => attempt.phase)).toEqual(["complete", "interrupted", "failed", "complete"]);
      expect(batch?.attempts.find(attempt => attempt.name === "too-large.jpg")?.message).toBe("File exceeds the configured upload size limit.");
      const dismissed = batch?.attempts.find(attempt => attempt.name === "too-large.jpg");
      expect(dismissed?.notificationDismissed).toBe(true);
      expect(restored.useUploadJobsStore.getState().activityAttemptIds.has(dismissed!.id)).toBe(false);
      expect(batch?.attempts.find(attempt => attempt.name === "z.jpg")?.submission?.queued).toBe("rejected");
      const affected = batch!.attempts.find(attempt => attempt.name === "z.jpg")!;
      expect(restored.useUploadJobsStore.getState().activityAttemptIds.has(affected.id)).toBe(true);
      expect(restored.uploadAttention(affected)).toBe(true);
      expect([...stored.values()].join("")).not.toContain("private preset");
      expect(followup).toHaveBeenCalledTimes(2);
      const membership = (await import("@/lib/browsing-context")).uploadBatchMembership.getState().batches.get(batchId);
      expect(membership?.ids).toEqual([readyId]);
      expect(membership?.revision).toBe(revision);
      vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: object, callback: (lock: object) => unknown) => Promise.resolve(callback({})) } });
      vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
      restored.configureUploadFollowups(followup);
      await restored.resumeUploadWork();
      await vi.advanceTimersByTimeAsync(1);
      const recovered = restored.useUploadJobsStore.getState().batches.find(item => item.id === batchId)?.attempts;
      expect(recovered?.map(attempt => attempt.phase)).toEqual(["complete", "complete", "failed", "complete"]);
      expect(recovered?.find(attempt => attempt.name === "pending.jpg")?.followupNeeds).toEqual([{ kind: "description", outcome: "unconfirmed" }]);
      expect(followup).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(submitGridUpload).toHaveBeenCalledTimes(4);
    } finally {
      restored.disposeUploadJobs();
      restored.configureUploadFollowups(undefined);
      restored.useUploadJobsStore.setState({ batches: [] });
      vi.unstubAllGlobals();
      vi.mocked(performance.getEntriesByType).mockRestore();
    }
  });

  it("submits live follow-ups despite storage failure but does not replay them or recheck an absent ID after reload", async () => {
    vi.useFakeTimers();
    const { persist, stored } = trackDescriptorWrites();
    const knownId = "a".repeat(40);
    const missingId = "b".repeat(40);
    let refuse = false;
    persist.mockImplementation((key, value) => {
      if (refuse) throw new DOMException("Quota", "QuotaExceededError");
      stored.set(key, value);
    });
    let acceptSecond!: () => void;
    const secondAccepted = new Promise<void>(resolve => { acceptSecond = resolve; });
    vi.mocked(submitGridUpload).mockImplementation(async input => {
      if (input.name === "b.jpg") await secondAccepted;
      return { outcome: "accepted", stage: "transfer", imageId: input.name === "a.jpg" ? knownId : missingId };
    });
    let completed = false;
    vi.mocked(observeGridUpload).mockImplementation(async id => ({
      outcome: "status", status: id === knownId && completed ? "COMPLETED" : "QUEUED",
    }));
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible", hasDescription: true });
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>();
    configureUploadFollowups(followups);
    useUploadPresets.setState({ labels: ["News"] });
    try {
      const batchId = submitUploadFiles([file("a.jpg"), file("b.jpg")])!;
      await vi.advanceTimersByTimeAsync(1);
      expect(loadUploadBatches()[0].attempts[0]).toMatchObject({ statusId: knownId, submission: { outcome: "accepted" }, presets: ["News"] });
      refuse = true;
      completed = true;
      acceptSecond();
      await vi.advanceTimersByTimeAsync(2_100);
      expect(useUploadJobsStore.getState().batches[0].attempts).toMatchObject([
        { phase: "complete", imageId: knownId }, { statusId: missingId, submission: { outcome: "accepted" } },
      ]);
      expect(useLocalPersistenceStore.getState().batchIssues[batchId]).toBeTruthy();
      expect(loadUploadBatches()[0].attempts[1].statusId).toBeUndefined();
      expect(followups).toHaveBeenCalledExactlyOnceWith(knownId, undefined, ["News"], expect.any(Function));

      disposeUploadJobs();
      refuse = false;
      vi.resetModules();
      vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" } as PerformanceNavigationTiming]);
      vi.stubGlobal("navigator", { locks: { request: (_name: string, _options: object, callback: (lock: object) => unknown) => Promise.resolve(callback({})) } });
      const restored = await import("./upload-jobs-store");
      try {
        restored.configureUploadFollowups(followups);
        vi.mocked(observeGridUpload).mockClear();
        await restored.resumeUploadWork();
        await vi.advanceTimersByTimeAsync(2_100);
        expect(restored.useUploadJobsStore.getState().batches[0].attempts).toMatchObject([
          { phase: "complete", imageId: knownId }, { phase: "interrupted", name: "b.jpg" },
        ]);
        expect(observeGridUpload).toHaveBeenCalledExactlyOnceWith(knownId, expect.any(AbortSignal));
        expect(followups).toHaveBeenCalledExactlyOnceWith(knownId, undefined, ["News"], expect.any(Function));
        expect(submitGridUpload).toHaveBeenCalledTimes(2);
      } finally {
        restored.disposeUploadJobs();
        restored.configureUploadFollowups(undefined);
        vi.mocked(performance.getEntriesByType).mockRestore();
      }
    } finally { acceptSecond(); vi.unstubAllGlobals(); }
  });

  it("drops preset follow-ups from batches copied into a duplicated tab, in memory and in storage", async () => {
    vi.useFakeTimers();
    const stored = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      get length() { return stored.size; }, key: (index: number) => [...stored.keys()][index] ?? null,
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key),
    });
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId: "a".repeat(40) });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "QUEUED" });
    useUploadPresets.setState({ labels: ["Preset"] });
    submitUploadFiles([file("a.jpg")]);
    await vi.advanceTimersByTimeAsync(10);
    expect([...stored.values()].join("")).toContain("Preset");
    disposeUploadJobs();
    vi.resetModules();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "navigate" } as PerformanceNavigationTiming]);
    const copy = await import("./upload-jobs-store");
    try {
      expect(copy.useUploadJobsStore.getState().batches[0].attempts[0].presets).toBeUndefined();
      expect([...stored.values()].join("")).not.toContain("Preset");
    } finally {
      copy.disposeUploadJobs();
      copy.useUploadJobsStore.setState({ batches: [] });
      vi.unstubAllGlobals();
      vi.mocked(performance.getEntriesByType).mockRestore();
    }
  });

  it.each([false, true])("publishes transfer progress but saves only new recovery facts (first ID save fails: %s)", async failIdSave => {
    const imageId = "d".repeat(40);
    const { persist } = trackDescriptorWrites();
    let finish!: () => void;
    const submission = new Promise<Awaited<ReturnType<typeof submitGridUpload>>>(resolve => {
      finish = () => resolve({ outcome: "accepted", stage: "queued", imageId, queued: "acknowledged" });
    });
    vi.mocked(submitGridUpload).mockReturnValue(submission);
    try {
      const batchId = submitUploadFiles([file("progress.jpg")])!;
      const progress = vi.mocked(submitGridUpload).mock.calls[0][1];
      const phase = () => useUploadJobsStore.getState().batches[0].attempts[0].phase;
      const record = () => loadUploadBatches()[0].attempts[0];
      progress("preparation");
      expect(phase()).toBe("preparing");
      expect(persist).toHaveBeenCalledTimes(1);
      expect(record()).toMatchObject({ phase: "interrupted" });
      if (failIdSave) persist.mockImplementationOnce(() => { throw new Error("Storage unavailable"); });
      progress("preparation", imageId);
      if (failIdSave) expect(useLocalPersistenceStore.getState().batchIssues[batchId]).toBeTruthy();
      else expect(record()).toMatchObject({ phase: "interrupted", statusId: imageId });
      const writes = persist.mock.calls.length;
      progress("transfer", imageId);
      expect(persist).toHaveBeenCalledTimes(writes + Number(failIdSave));
      expect(phase()).toBe("transferring");
      expect(useLocalPersistenceStore.getState().batchIssues[batchId]).toBeUndefined();
      expect(record()).toMatchObject({ phase: "interrupted", statusId: imageId });
      persist.mockClear();
      progress("queued", imageId);
      expect(phase()).toBe("processing");
      expect(persist).not.toHaveBeenCalled();
      finish();
      await Promise.resolve();
      expect(record().submission).toMatchObject({ outcome: "accepted", queued: "acknowledged" });
    } finally { finish(); await submission; disposeUploadJobs(); vi.unstubAllGlobals(); }
  });

  it("keeps polling without publishing or saving unchanged progress", async () => {
    vi.useFakeTimers();
    const imageId = "c".repeat(40);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId });
    vi.mocked(observeGridUpload).mockResolvedValueOnce({ outcome: "status", status: "PROCESSING" })
      .mockResolvedValueOnce({ outcome: "status", status: "PROCESSING" })
      .mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValueOnce({ outcome: "missing" }).mockResolvedValue({ outcome: "visible" });
    let unavailable = true;
    const { persist, stored } = trackDescriptorWrites();
    persist.mockImplementation((key, value) => {
      if (unavailable) throw new Error("Storage unavailable");
      stored.set(key, value);
    });
    const published = vi.fn();
    const unsubscribe = useUploadJobsStore.subscribe(published);
    try {
      const batchId = submitUploadFiles([file("later.jpg")])!;
      await Promise.resolve();
      expect(useLocalPersistenceStore.getState().batchIssues[batchId]).toBeTruthy();
      unavailable = false;
      await vi.advanceTimersByTimeAsync(1);
      expect(useLocalPersistenceStore.getState().batchIssues[batchId]).toBeUndefined();
      expect(loadUploadBatches()[0].attempts[0]).toMatchObject({ statusId: imageId });
      persist.mockClear();
      published.mockClear();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(observeGridUpload).toHaveBeenCalledTimes(2);
      expect(published).not.toHaveBeenCalled();
      expect(persist).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(loadUploadBatches()[0].attempts[0]).toMatchObject({ statusId: imageId, processingComplete: true });
      await vi.advanceTimersByTimeAsync(2_000);
      expect(loadUploadBatches()[0].attempts[0]).toMatchObject({ phase: "complete", imageId });
    } finally { unsubscribe(); vi.unstubAllGlobals(); }
  });

  it.each([
    { status: "COMPLETED", visible: true, phase: "complete" },
    { status: "COMPLETED", visible: false, phase: "visibility" },
    { status: "PROCESSING", visible: false, phase: "processing" },
  ] as const)("settles a deadline-crossing $status response (visible: $visible) as $phase", async ({ status, visible, phase }) => {
    vi.useFakeTimers();
    const imageId = "c".repeat(40);
    const deadline = Date.now() + 5 * 60_000;
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>();
    configureUploadFollowups(followups);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId });
    vi.mocked(observeGridUpload).mockImplementation(async () => {
      if (Date.now() < deadline - 2_000) return { outcome: "status", status: "PROCESSING" };
      await new Promise<void>(resolve => setTimeout(resolve, deadline + 1 - Date.now()));
      return { outcome: "status", status };
    });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: visible ? "visible" : "missing" });
    submitUploadFiles([file("late.jpg")]);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("processing");
    expect(observeUploadedImage).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe(phase);
    if (status === "COMPLETED") expect(observeUploadedImage).toHaveBeenCalledExactlyOnceWith(imageId, expect.any(AbortSignal), expect.any(Function));
    else expect(observeUploadedImage).not.toHaveBeenCalled();
    if (visible) expect(followups).toHaveBeenCalledExactlyOnceWith(imageId, "late.jpg", [], expect.any(Function));
    else expect(followups).not.toHaveBeenCalled();
    expect(submitGridUpload).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(visible ? 0 : 1);
  });

  it("keeps an accepted upload pending past five minutes and starts its original follow-up once", async () => {
    vi.useFakeTimers();
    const imageId = "c".repeat(40);
    const readyAt = Date.now() + 6 * 60_000;
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>();
    configureUploadFollowups(followups);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId });
    vi.mocked(observeGridUpload).mockImplementation(async () => ({ outcome: "status", status: Date.now() < readyAt ? "PROCESSING" : "COMPLETED" }));
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });

    submitUploadFiles([file("late.jpg")]);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("processing");
    expect(followups).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("complete");
    expect(followups).toHaveBeenCalledExactlyOnceWith(imageId, "late.jpg", [], expect.any(Function));
    expect(submitGridUpload).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("paces status and visibility reads for a 50-file queue without starving peers", async () => {
    vi.useFakeTimers();
    const inputs = Array.from({ length: 50 }, (_, index) => file(`${String(index).padStart(2, "0")}.jpg`));
    vi.mocked(submitGridUpload).mockImplementation(async input => ({ outcome: "accepted", stage: "transfer",
      imageId: Number.parseInt(input.name, 10).toString(16).padStart(40, "0") }));
    const starts: { id: string; at: number }[] = [];
    const statuses: string[] = [];
    vi.mocked(observeGridUpload).mockImplementation(async id => {
      starts.push({ id, at: Date.now() });
      statuses.push(id);
      return { outcome: "status", status: Number.parseInt(id, 16) % 2 === 0 ? "COMPLETED" : "PROCESSING" };
    });
    vi.mocked(observeUploadedImage).mockImplementation(async (id, signal, pace) => {
      if (!pace) throw new Error("Expected visibility pacing");
      await pace(signal);
      starts.push({ id, at: Date.now() });
      await pace(signal);
      starts.push({ id, at: Date.now() });
      return { outcome: "visible" };
    });

    submitUploadFiles(inputs);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(new Set(statuses.slice(0, 50)).size).toBe(50);
    expect(starts.length).toBeGreaterThan(100);
    expect(starts.slice(1).every((entry, index) => entry.at - starts[index].at >= 50)).toBe(true);
    expect(useUploadJobsStore.getState().batches[0].attempts.filter(attempt => attempt.phase === "complete")).toHaveLength(25);
  });

  it("suspends observation during session loss and verifies without starting halted metadata", async () => {
    vi.useFakeTimers();
    const imageId = "e".repeat(40);
    const followups = vi.fn<NonNullable<Parameters<typeof configureUploadFollowups>[0]>>();
    configureUploadFollowups(followups);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId });
    vi.mocked(observeGridUpload).mockResolvedValueOnce({ outcome: "status", status: "PROCESSING" })
      .mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    try {
      submitUploadFiles([file("session.jpg")]);
      await vi.advanceTimersByTimeAsync(1);
      invalidateGridSession();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(observeGridUpload).toHaveBeenCalledOnce();
      expect(followups).not.toHaveBeenCalled();
      restoreGridSession({ identity: "fixture", permissions: { canUpload: true } });
      await vi.advanceTimersByTimeAsync(1);
      expect(useUploadJobsStore.getState().batches[0].attempts[0]).toMatchObject({ phase: "complete",
        followupNeeds: [{ kind: "description", outcome: "not-sent", cause: "session-lost" }] });
      expect(followups).not.toHaveBeenCalled();
      expect(submitGridUpload).toHaveBeenCalledOnce();
    } finally { resetGridSessionForTests(); }
  });

  it("finds a readable image after processing completed and its status record expired", async () => {
    vi.useFakeTimers();
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId: "c".repeat(40) });
    vi.mocked(observeGridUpload).mockResolvedValueOnce({ outcome: "status", status: "COMPLETED" }).mockResolvedValue({ outcome: "missing" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "missing" });
    submitUploadFiles([file("later.jpg")]);
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1);
    const attempt = useUploadJobsStore.getState().batches[0].attempts[0];
    expect(attempt.phase).toBe("visibility");
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].imageId).toBe("c".repeat(40));
    expect(submitGridUpload).toHaveBeenCalledOnce();
  });

  it("retains interruption and partial receipts when an accepted result arrives after pagehide", async () => {
    let release!: (result: Awaited<ReturnType<typeof submitGridUpload>>) => void;
    vi.mocked(submitGridUpload).mockImplementation(() => new Promise(resolve => { release = resolve; }));
    submitUploadFiles([file("interrupted.jpg")]);
    disposeUploadJobs();
    release({ outcome: "accepted", stage: "queued", imageId: "d".repeat(40), queued: "uncertain" });
    await vi.waitFor(() => expect(useUploadJobsStore.getState().batches[0].attempts[0].submission).toBeDefined());
    expect(useUploadJobsStore.getState().batches[0].attempts[0]).toMatchObject({
      phase: "uncertain", statusId: "d".repeat(40), submission: { queued: "uncertain" },
    });
  });

  it("protects an active transfer but releases unload protection after pre-transfer refusal", async () => {
    const listeners = new Map<string, EventListener>();
    vi.stubGlobal("sessionStorage", { length: 0, key: () => null, getItem: () => null, setItem: () => {} });
    vi.stubGlobal("window", { addEventListener: (name: string, listener: EventListener) => listeners.set(name, listener),
      removeEventListener: (name: string) => listeners.delete(name) });
    let release!: (result: Awaited<ReturnType<typeof submitGridUpload>>) => void;
    vi.mocked(submitGridUpload).mockImplementation(() => new Promise(resolve => { release = resolve; }));
    try {
      submitUploadFiles([file("blocked.jpg")]);
      const active = { preventDefault: vi.fn(), returnValue: undefined };
      listeners.get("beforeunload")?.(active as unknown as Event);
      expect(active.preventDefault).toHaveBeenCalledOnce();
      release({ outcome: "blocked", stage: "preparation" });
      await vi.waitFor(() => expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("blocked"));
      const settled = { preventDefault: vi.fn(), returnValue: undefined };
      listeners.get("beforeunload")?.(settled as unknown as Event);
      expect(settled.preventDefault).not.toHaveBeenCalled();
    } finally { disposeUploadJobs(); vi.unstubAllGlobals(); }
  });

  it("retains same-name attempts, mixed outcomes and deduplicated canonical membership", async () => {
    vi.useFakeTimers();
    const id = "a".repeat(40);
    vi.mocked(submitGridUpload).mockResolvedValueOnce({ outcome: "accepted", stage: "queued", imageId: id, queued: "rejected" })
      .mockResolvedValueOnce({ outcome: "failed", stage: "transfer" })
      .mockResolvedValueOnce({ outcome: "accepted", stage: "transfer", imageId: id })
      .mockResolvedValueOnce({ outcome: "accepted", stage: "transfer", imageId: "e".repeat(40) });
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue({ outcome: "visible" });
    const batch = submitUploadFiles([file("same.jpg", "one"), file("same.jpg", "bad"), file("same.jpg", "one"), file("same.jpg", "two")])!;
    await vi.advanceTimersByTimeAsync(2_100);
    const attempts = useUploadJobsStore.getState().batches[0].attempts;
    expect(new Set(attempts.map(attempt => attempt.id)).size).toBe(4);
    expect(attempts.map(attempt => attempt.phase)).toEqual(["complete", "failed", "complete", "complete"]);
    expect(attempts[0].submission?.queued).toBe("rejected");
    expect(uploadBatchMembership.getState().batches.get(batch)?.ids).toEqual([id, "e".repeat(40)]);
  });

  it.each([[true, true, true], [false, true, true], [true, false, true], [true, true, false]])("retains uncertainty after a read-only upload recheck (Description: %s, receipt: %s, presets: %s)", async (hasDescription, hasReceipt, hasPresets) => {
    vi.useFakeTimers();
    trackDescriptorWrites();
    const statusId = "a".repeat(40);
    const batch: UploadBatch = { id: "local-interrupted", createdAt: Date.now(), restored: true, attempts: [{
      id: "unowned-attempt", name: "interrupted.jpg", size: 10, phase: "interrupted", statusId, presets: hasPresets ? ["News"] : [],
      ...(hasReceipt && { submission: { outcome: "uncertain", stage: "transfer" } }),
    }] };
    const followups = vi.fn();
    configureUploadFollowups(followups);
    vi.mocked(observeGridUpload).mockResolvedValue({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValue(hasDescription ? { outcome: "visible", hasDescription: true } : { outcome: "visible" });
    try {
      useUploadJobsStore.setState({ batches: [batch] });
      checkUploadAttempt(batch.attempts[0].id);
      await vi.advanceTimersByTimeAsync(1);
      const current = useUploadJobsStore.getState().batches[0];
      const attempt = current.attempts[0];
      expect(attempt).toMatchObject({ phase: "complete", imageId: statusId });
      expect(attempt.submission?.outcome).toBe(hasReceipt ? "uncertain" : undefined);
      expect(loadUploadBatches()[0].attempts[0].submission?.outcome).toBe(hasReceipt ? "uncertain" : undefined);
      expect(uploadAttention(attempt)).toBe(true);
      expect(outstandingBatch(current)).toBe(true);
      const expected = [
        ...hasDescription ? [] : [{ kind: "description", outcome: "unconfirmed" }],
        ...hasPresets ? [{ kind: "labels", outcome: "unconfirmed", count: 1 }] : [],
      ];
      expect(loadUploadBatches()[0].attempts[0].followupNeeds).toEqual(expected.length ? expected : undefined);
      if (hasPresets) expect(attempt.followups).toContainEqual({ kind: "labels", label: "Preset labels", summary: "Not confirmed. Open it to check.", pending: false, attention: true });
      const { activityFile } = await import("@/lib/activity-view");
      const restoredRow = activityFile(loadUploadBatches()[0].attempts[0]);
      expect(restoredRow.reason).toContain("Image available; transfer not confirmed");
      if (hasPresets) expect(restoredRow.reason).toContain("Labels not confirmed");
      expect(observeGridUpload).toHaveBeenCalledTimes(1);
      expect(observeUploadedImage).toHaveBeenCalledTimes(1);
      expect(followups).not.toHaveBeenCalled();
      expect(submitGridUpload).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it("quietly reconciles a missing status and a transient read failure", async () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = "b".repeat(40);
    vi.mocked(submitGridUpload).mockResolvedValue({ outcome: "accepted", stage: "transfer", imageId: id });
    vi.mocked(observeGridUpload).mockResolvedValueOnce({ outcome: "missing" }).mockResolvedValueOnce({ outcome: "unavailable" }).mockResolvedValueOnce({ outcome: "status", status: "COMPLETED" });
    vi.mocked(observeUploadedImage).mockResolvedValueOnce({ outcome: "missing" }).mockResolvedValue({ outcome: "visible" });
    submitUploadFiles([file("missing.jpg")]);
    await vi.advanceTimersByTimeAsync(1);
    const attempt = useUploadJobsStore.getState().batches[0].attempts[0];
    expect(attempt.phase).toBe("processing");
    expect(attempt.statusId).toBe(id);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("processing");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useUploadJobsStore.getState().batches[0].attempts[0].phase).toBe("complete");
    expect(submitGridUpload).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("group actions and dismissal", () => {
  it("checks many attempts with one descriptor write and one observation timer", () => {
    vi.useFakeTimers();
    const { persist } = trackDescriptorWrites();
    const attempts = Array.from({ length: 500 }, (_, index) => ({ id: `a${index}`, name: `f${index}.jpg`, size: 1, phase: "uncertain" as const, statusId: String(index).padStart(40, "0") }));
    const ids = attempts.map(attempt => attempt.id);
    useUploadJobsStore.setState({ batches: [{ id: "local-big", createdAt: 1, attempts }] });
    persist.mockClear();
    checkUploadAttempts(ids);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    expect(useUploadJobsStore.getState().batches[0].attempts.every(attempt => attempt.phase === "processing")).toBe(true);
  });

  it("shows a dismissed attempt again only when it gains a need it did not have", () => {
    const labels = { label: "Labels", summary: "Not saved", pending: false, attention: true, kind: "labels" as const };
    const description = { label: "Description", summary: "Saving", pending: true, attention: false, kind: "description" as const };
    const dismissed = { id: "a", name: "a.jpg", size: 1, phase: "complete" as const, notificationDismissed: true, followups: [labels, description] };
    expect(applyAttemptPatch(dismissed, { followups: [labels, description] }).notificationDismissed).toBe(true);
    expect(applyAttemptPatch(dismissed, { followups: [labels, { ...description, summary: "Not confirmed", pending: false, attention: true }] }).notificationDismissed).toBe(false);
    const presetA = { ...labels, label: "Preset label: A" };
    const presetB = { label: "Preset label: B", summary: "Not saved", pending: true, attention: false, kind: "labels" as const };
    const afterA = { ...dismissed, followups: [presetA, presetB] };
    expect(applyAttemptPatch(afterA, { followups: [presetA, { ...presetB, pending: false, attention: true }] }).notificationDismissed).toBe(false);
  });
});
