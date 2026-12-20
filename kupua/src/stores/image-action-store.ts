import { create } from "zustand";
import { FULL_FRAME_TARGET_LIMIT, prepareImageAction, type ImageAction, type ImageActionContext, type PreparedImageAction } from "@/lib/image-actions";
import { addToast } from "./toast-store";
import { beginCropSave, finishCropSave } from "./crop-save-store";
import { attachedEnrichment } from "./enrichment-store";
import { createBatchExecution } from "@/lib/batch-execution";
import { CROP_CONCURRENCY, CROP_READ_TIMEOUT_MS, CROP_SAVE_TIMEOUT_MS, CROP_VISIBILITY_MS } from "@/constants/tuning";
import { imageHasFullFrame } from "@/lib/crop/crop-policy";
import { openJournal, readJournals, resumeJournal, type JournalRecord, type WorkJournal } from "@/lib/work-journal";
import { recordAbandonment, recordDiscard } from "@/lib/recovery-issues";
import { reconcileFullFrameIssues, recordFullFrameIssues } from "@/lib/operation-issues";
import { executeGridCommand, observeSavedCrop, showsSavedCrop, type CropReceipt } from "@/lib/grid-commands";
import { invalidateGridSession, isGridSessionInvalidated } from "@/lib/grid-api-instance";
import { isImageMetadataCurrent, recordConfirmedState } from "@/lib/image-read-freshness";
import { hasNewerImageCopy, publishImages, readForStandalonePublication, tagStandalonePublication } from "@/lib/image-publication";
import { apiGetByIds, apiGetImage, SearchAfterApiError } from "@/dal/grid-api-search-adapter";
import { readConfirmations } from "@/lib/confirmation-read";
import type { Image } from "@/types/image";

export type FullFrameStatus = "queued" | "preflight" | "working" | "acknowledged" | "saved" | "unchanged" | "rejected" | "uncertain" | "unsent" | "skipped";
export type FullFrameReceipt = { id: string; status: FullFrameStatus; reason?: string };
export type FullFrameBatch = { id: number; active: boolean; receipts: readonly FullFrameReceipt[] };

const CROP_POLL_MS = [250, 500, 1000, 2000, 4000];
const STANDALONE_READ_MS = [0, 500, 1000, 2000, 4000];
const RETAINED_BATCHES = 5;

interface ImageActionState {
  prepare: (action: ImageAction, context: ImageActionContext, returnFocus?: HTMLElement) => PreparedImageAction | false;
  fullFrameBatches: readonly FullFrameBatch[];
  submitFullFrame: (intent: PreparedImageAction) => boolean;
  /** Continues a batch recorded before a reload; `journal` is undefined when another tab owns it. */
  resumeFullFrame: (record: JournalRecord, journal: WorkJournal | undefined) => void;
  /** Keeps the single batch slot for a recorded batch while its ownership is being claimed. */
  holdForRestore: (held: boolean) => void;
}

type FullFrameCommand = PreparedImageAction["commands"][number];
type Restored = { status: FullFrameStatus; reason?: string; receipt?: CropReceipt; lockedUntil?: number };
const finalStatuses = new Set<FullFrameStatus>(["saved", "unchanged", "rejected", "unsent", "skipped", "uncertain"]);
// Without a receipt the crop was sent before a reload with no answer: any full frame shows it landed.
const shows = (image: Image, receipt: CropReceipt | undefined) => receipt ? showsSavedCrop(image, attachedEnrichment(image), receipt) : imageHasFullFrame(image);

/** Full frame crops run on their own plane: they share nothing with metadata and label editing. One batch at a time. */
export function createImageActionStore(execute = executeGridCommand,
  readImages: (ids: string[], signal: AbortSignal) => Promise<Image[]> = apiGetByIds,
  readImage: ((id: string, signal: AbortSignal) => Promise<Image | undefined>) | undefined = readImages === apiGetByIds
    ? async (id, signal) => tagStandalonePublication(await apiGetImage(id, signal))?.image : undefined) {
  let batches = 0;
  let restoring = false;
  const pacing = { nextStart: 0 };
  return create<ImageActionState>((set, get) => {
  function run(commands: readonly FullFrameCommand[], skipped: PreparedImageAction["skipped"], journal: WorkJournal, restored = new Map<string, Restored>()) {
    const batchId = ++batches;
    const startedAt = Date.now();
    let authRefused = false;
    const skippedReasons = new Map(skipped.map(item => [item.id, item.reason]));
    const receipts = [...commands.map(command => command.imageId), ...skipped.map(item => item.id)].map((id): FullFrameReceipt => {
      const prior = restored.get(id);
      return skippedReasons.has(id) ? { id, status: "skipped", reason: skippedReasons.get(id) }
        : prior ? { id, status: prior.status, ...(prior.reason !== undefined && { reason: prior.reason }) } : { id, status: "queued" };
    });
    set(state => ({ fullFrameBatches: [{ id: batchId, active: true, receipts }, ...state.fullFrameBatches].slice(0, RETAINED_BATCHES) }));
    const update = (ids: ReadonlySet<string>, status: FullFrameStatus, reason = isGridSessionInvalidated() && status !== "saved" ? "Reload page" : undefined) => {
      set(state => ({
        fullFrameBatches: state.fullFrameBatches.map(batch => batch.id !== batchId ? batch : { ...batch, receipts: batch.receipts.map(receipt =>
          ids.has(receipt.id) ? { id: receipt.id, status, ...(reason !== undefined && { reason }) } : receipt) }),
      }));
      if (finalStatuses.has(status)) journal.setMany([...ids].map(id => [id, { s: "done", final: { status, ...(reason !== undefined && { reason }) } }]));
    };

    // An entry without a receipt was sent before a reload with no answer: any new full frame shows it landed.
    const awaiting = new Map<string, { receipt?: CropReceipt; until: number }>();
    let observing: Promise<void> | undefined;
    const poll = async () => {
      for (let attempt = 0; awaiting.size && !isGridSessionInvalidated(); attempt++) {
        await new Promise(resolve => setTimeout(resolve, CROP_POLL_MS[Math.min(attempt, CROP_POLL_MS.length - 1)]));
        const now = performance.now();
        for (const [id, entry] of awaiting) if (now > entry.until) {
          awaiting.delete(id);
          // Grid acknowledged the crop, so not seeing it yet is index lag: it is saved. Without a receipt nothing is known.
          if (entry.receipt) update(new Set([id]), "saved");
          else journal.set(id, { s: "done", final: { status: "uncertain" } });
        }
        if (!awaiting.size || isGridSessionInvalidated()) break;
        const accept = (images: Image[], full: boolean) => {
          const seen = images.flatMap(image => {
            const entry = awaiting.get(image.id);
            return entry && shows(image, entry.receipt) && isImageMetadataCurrent(image)
              ? [{ image, receipt: entry.receipt }] : [];
          });
          if (!seen.length || isGridSessionInvalidated()) return;
          const fenced = new Set<string>();
          for (const { image, receipt } of seen) {
            awaiting.delete(image.id);
            if (full && recordConfirmedState(image, "crop", body => shows(body, receipt))) fenced.add(image.id);
          }
          publishImages(seen.filter(({ image }) => !hasNewerImageCopy(image, fenced.has(image.id))).map(({ image }) => ({ image, enrichment: attachedEnrichment(image) })));
          update(new Set(seen.map(({ image }) => image.id)), "saved");
          if (full) return;
          // The open Detail refresh must not delay confirming the batch's other crops.
          for (const { image: { id }, receipt } of seen) if (receipt) void readForStandalonePublication(id, () => observeSavedCrop(id, receipt, STANDALONE_READ_MS)).then(result => {
            if (result && isImageMetadataCurrent(result.image) && !hasNewerImageCopy(result.image) && !isGridSessionInvalidated()) publishImages([result]);
          }, () => {});
        };
        // By-ID results are accepted as they return, so each crop shows as saved on its own.
        const refused = (error: unknown) => error instanceof SearchAfterApiError && (error.status === 401 || error.status === 419);
        const { images, errors, byId } = await readConfirmations([...awaiting.keys()], AbortSignal.timeout(CROP_READ_TIMEOUT_MS), { grouped: readImages, byId: readImage },
          { onImages: images => accept(images, true), onError: error => { if (refused(error)) invalidateGridSession(); } });
        if (errors.some(refused)) {
          invalidateGridSession();
          const acknowledged = [...awaiting].filter(([, entry]) => entry.receipt).map(([id]) => id);
          update(new Set(acknowledged), "acknowledged");
          journal.setMany(acknowledged.map(id => [id, { s: "done", final: { status: "acknowledged", reason: "Reload page" } }]));
          break;
        }
        if (!byId) accept(images, false);
      }
    };
    const observe = (): Promise<void> => observing ??= poll().finally(() => {
      observing = undefined;
      if (awaiting.size && !isGridSessionInvalidated()) void observe();
    });
    for (const [id, prior] of restored) {
      if (prior.receipt) awaiting.set(id, { receipt: prior.receipt, until: performance.now() + CROP_VISIBILITY_MS });
      else if (prior.lockedUntil !== undefined) {
        // The crop lock keeps any other crop of this image unsent until the old POST can no longer land.
        if (beginCropSave(id)) finishCropSave(id, true, prior.lockedUntil);
        awaiting.set(id, { until: performance.now() + CROP_VISIBILITY_MS });
      }
    }
    if (awaiting.size) void observe();

    const execution = createBatchExecution(commands.filter(command => !restored.has(command.imageId)), async ({ imageId, body }) => {
      const ids = new Set([imageId]);
      const settle = (status: FullFrameStatus, reason?: string) => update(ids, status, reason);
      let throttled = false;
      if (isGridSessionInvalidated() || typeof body?.source !== "string") settle("unsent");
      else if (!beginCropSave(imageId)) settle("unsent", "A crop is already being saved for this image");
      else {
        let uncertain = false;
        try {
          const result = await execute({ operation: "create-crop", imageId, request: { type: "full", source: body.source } },
            undefined, undefined, { onPost: () => { if (!journal.set(imageId, { s: "sending", at: Date.now() })) return false; settle("working"); } });
          if (result.outcome === "acknowledged" && result.crop) {
            journal.set(imageId, { s: "acked", result: { crop: result.crop } });
            settle("acknowledged");
            awaiting.set(imageId, { receipt: result.crop, until: performance.now() + CROP_VISIBILITY_MS });
            void observe();
          } else if (result.outcome === "unchanged") settle("unchanged");
          else if (result.outcome === "blocked") settle("unsent");
          else if (result.outcome === "rejected") { settle("rejected"); authRefused ||= result.status === 401 || result.status === 419; }
          else {
            settle("uncertain");
            uncertain = true;
          }
          throttled = "status" in result && result.status === 429;
        } catch {
          settle("uncertain");
          uncertain = true;
        } finally {
          finishCropSave(imageId, uncertain);
        }
      }
      return { stop: isGridSessionInvalidated(), throttled };
    }, {
      started: item => update(new Set([item.imageId]), "preflight"),
      stopped: items => update(new Set(items.map(item => item.imageId)), "unsent"),
    }, pacing, CROP_CONCURRENCY, null);
    void (async () => {
      execution.start();
      await execution.done;
      while (observing) await observing.catch(() => {});
      const finalReceipts = get().fullFrameBatches.find(batch => batch.id === batchId)?.receipts ?? [];
      reconcileFullFrameIssues(finalReceipts);
      recordFullFrameIssues(finalReceipts, startedAt, authRefused);
      journal.close();
      set(state => ({ fullFrameBatches: state.fullFrameBatches.map(batch => batch.id === batchId ? { ...batch, active: false } : batch) }));
    })();
  }
  return {
  fullFrameBatches: [],
  submitFullFrame(intent) {
    if (restoring || get().fullFrameBatches.some(batch => batch.active) || intent.operation !== "full-frame" || !intent.commands.length
      || intent.targetIds.length > FULL_FRAME_TARGET_LIMIT || isGridSessionInvalidated()) return false;
    const commands = intent.commands.map(({ imageId, body }) => ({ imageId, body }));
    run(intent.commands, intent.skipped, openJournal("full-frame", { commands, skipped: intent.skipped }, commands.map(command => command.imageId), { onAbandon: info => recordAbandonment(info) }));
    return true;
  },
  holdForRestore(held) { restoring = held; },
  resumeFullFrame(record, journal) {
    const payload = record.payload as { commands?: FullFrameCommand[]; skipped?: PreparedImageAction["skipped"] } | null;
    const commands = Array.isArray(payload?.commands) ? payload.commands.filter(command => typeof command?.imageId === "string") : [];
    const skipped = Array.isArray(payload?.skipped) ? payload.skipped : [];
    if (!commands.length || !journal || get().fullFrameBatches.some(batch => batch.active)) {
      journal?.close();
      // Another tab holding the batch owns its outcome; without Web Locks nobody does. Items, not commands, name the targets here.
      if (journal || !(typeof navigator !== "undefined" && navigator.locks)) recordDiscard({ ...record, ids: Object.keys(record.items) });
      if (commands.length) set(state => ({ fullFrameBatches: [{ id: ++batches, active: false, receipts: commands.map(({ imageId }) =>
        ({ id: imageId, status: "unsent" as const, reason: "Not continued here: another tab is saving this batch" })) }, ...state.fullFrameBatches].slice(0, RETAINED_BATCHES) }));
      return;
    }
    const restored = new Map<string, Restored>();
    for (const { imageId } of commands) {
      const entry = record.items[imageId];
      if (entry?.s === "unsent") continue;
      if (!entry) { restored.set(imageId, { status: "uncertain", lockedUntil: Date.now() + CROP_SAVE_TIMEOUT_MS }); continue; }
      const final = entry.final as { status?: FullFrameStatus; reason?: string } | undefined;
      const crop = (entry.result as { crop?: CropReceipt } | undefined)?.crop;
      if (entry.s === "done" && final?.status) restored.set(imageId, { status: final.status, reason: final.reason });
      else if (entry.s === "acked" && crop) restored.set(imageId, { status: "acknowledged", receipt: crop });
      else restored.set(imageId, { status: "uncertain", lockedUntil: (entry.at ?? Date.now()) + CROP_SAVE_TIMEOUT_MS });
    }
    run(commands, skipped, journal, restored);
  },
  prepare(action, context) {
    const intent = prepareImageAction(action, context);
    if (!intent) return false;
    if (action === "full-frame") {
      if (get().submitFullFrame(intent)) return intent;
      addToast({ category: "information", message: "Full frame not saved. Another Full frame batch is still saving." });
      return false;
    }
    const count = intent.skipped.length;
    const reasons = new Set(intent.skipped.map(item => item.reason));
    const skippedText = count ? `; ${intent.eligibleIds.length} prepared; ${count} skipped${reasons.size === 1 ? ` (${intent.skipped[0].reason})` : ""}` : "";
    addToast({ category: "information", message: `Not sent - ${intent.label}${skippedText}` });
    return intent;
  },
  };
  });
}

export const useImageActionStore = createImageActionStore();

/** After a reload, continues this tab's recorded Full frame batch. */
export async function resumeFullFrameWork(store: typeof useImageActionStore) {
  const records = readJournals("full-frame");
  if (!records.length) return;
  store.getState().holdForRestore(true);
  try {
    for (const record of records) {
      const journal = await resumeJournal(record, undefined, { onAbandon: recordAbandonment });
      store.getState().holdForRestore(false);
      store.getState().resumeFullFrame(record, journal);
    }
  } finally { store.getState().holdForRestore(false); }
}
