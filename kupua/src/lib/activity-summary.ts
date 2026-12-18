import { useSyncExternalStore } from "react";
import { activityIssues } from "./activity-issues";
import { countEntryGroups, fullFrameCounts, summariseLive, summariseUploads, uploadProgressText } from "./activity-view";
import { hasUploadReceipt, justUploaded, justUploadedVersion, noteUploadBatches, subscribeJustUploaded } from "./just-uploaded";
import { metadataEditorStore } from "@/stores/metadata-editor-store";
import { useImageActionStore } from "@/stores/image-action-store";
import { useImageLifecycleStore } from "@/stores/image-lifecycle-store";
import { useUploadJobsStore } from "@/stores/upload-jobs-store";

export interface ActivitySummary {
  problems: number;
  /** Uploads, metadata saves or Full frame batches are running. */
  running: boolean;
  done: number;
  total: number;
  /** Combined progress of everything running, a whole number so most ticks change nothing. */
  percent: number;
  /** Just-uploaded batches, the files in them, and a key that changes when the set does. */
  uploaded: number;
  uploadedFiles: number;
  uploadedKey: string;
  visible: boolean;
  label: string;
}

const EMPTY: ActivitySummary = { problems: 0, running: false, done: 0, total: 0, percent: 0, uploaded: 0, uploadedFiles: 0, uploadedKey: "", visible: false, label: "" };
let detailSnapshot = EMPTY;
let detailFrameId: number | undefined;
const sameSummary = (left: ActivitySummary, right: ActivitySummary) =>
  (Object.keys(left) as (keyof ActivitySummary)[]).every(key => left[key] === right[key]);

let editor = metadataEditorStore;
let snapshot = EMPTY;
let lastBatches: unknown;
let lastEntries: unknown;
let lastSaves: unknown;
let lastPanelSaves: unknown;
let lastFullFrames: unknown;
let uploads = { running: 0, done: 0, total: 0, problems: 0 };
let receiptCount = 0;
let live = { count: 0, done: 0, total: 0 };
let rowsBatches: unknown;
let rowsVersion = -1;
let rows: ReturnType<typeof justUploaded> = [];
let uploadedFiles = 0;
let uploadedKey = "";
let entryProblems = 0;
let detach: (() => void) | undefined;
let busy = false;
const listeners = new Set<() => void>();

/** Reads every source once per change, however many hosts are mounted; keeps the old object when nothing shown has changed. */
function refresh(): boolean {
  if (busy) return false;
  busy = true;
  try {
    const batches = useUploadJobsStore.getState().batches;
    const entries = activityIssues.getState().entries;
    const { saves, panelSaves } = editor.getState();
    const fullFrames = useImageActionStore.getState().fullFrameBatches;
    if (batches !== lastBatches) { lastBatches = batches; uploads = summariseUploads(batches); }
    if (entries !== lastEntries) { lastEntries = entries; entryProblems = countEntryGroups(entries); }
    if (saves !== lastSaves || panelSaves !== lastPanelSaves || fullFrames !== lastFullFrames) {
      lastSaves = saves; lastPanelSaves = panelSaves; lastFullFrames = fullFrames;
      live = summariseLive(saves, panelSaves, fullFrames);
    }
    if (batches !== rowsBatches || justUploadedVersion() !== rowsVersion) {
      rowsBatches = batches; rowsVersion = justUploadedVersion();
      rows = justUploaded(batches);
      uploadedFiles = rows.reduce((sum, row) => sum + row.count + row.duplicates, 0);
      const receipts = batches.filter(batch => hasUploadReceipt(batch.id));
      receiptCount = receipts.length;
      uploadedKey = receipts.map(batch => batch.id).join();
    }
    const problems = uploads.problems + entryProblems;
    const uploading = uploads.running > 0;
    const lifecycle = useImageLifecycleStore.getState().active;
    const summarise = (excluded?: ReturnType<typeof fullFrameCounts>): ActivitySummary => {
      const saving = live.count > (excluded ? 1 : 0) || lifecycle !== null;
      const total = (uploading ? uploads.total : 0) + live.total + (lifecycle?.ids.length ?? 0) - (excluded?.total ?? 0);
      const done = (uploading ? uploads.done : 0) + live.done + (lifecycle?.confirmed ?? 0) - (excluded?.confirmed ?? 0);
      const label = [problems && `${problems} ${problems === 1 ? "needs" : "need"} you`, uploading && uploadProgressText(uploads.done, uploads.total), saving && "saving",
        !problems && !uploading && !saving && receiptCount && (rows.length < receiptCount ? "upload batches" :
          rows.some(row => row.duplicates) ? `${uploadedFiles} ${uploadedFiles === 1 ? "file" : "files"} handled` : `${uploadedFiles} just uploaded`)].filter(Boolean).join(", ");
      const running = uploading || saving;
      return { problems, running, done: uploads.done, total: uploads.total, percent: total ? Math.floor(100 * done / total) : 0, uploaded: rows.length, uploadedFiles,
        uploadedKey, visible: problems > 0 || running || receiptCount > 0, label };
    };
    const next = summarise();
    const singleFrame = fullFrames.find(batch => batch.active && batch.receipts.length === 1);
    const nextDetail = singleFrame ? summarise(fullFrameCounts(singleFrame)) : EMPTY;
    const changed = !sameSummary(snapshot, next);
    const detailChanged = detailFrameId !== singleFrame?.id || !sameSummary(detailSnapshot, nextDetail);
    if (changed) snapshot = next;
    if (detailChanged) { detailSnapshot = nextDetail; detailFrameId = singleFrame?.id; }
    return changed || detailChanged;
  } finally { busy = false; }
}

function settle() {
  if (refresh()) for (const listener of listeners) listener();
}

function attach() {
  const stops = [useUploadJobsStore.subscribe(settle), activityIssues.subscribe(settle), editor.subscribe(settle), useImageActionStore.subscribe(settle), useImageLifecycleStore.subscribe(settle), subscribeJustUploaded(settle)];
  detach = () => { for (const stop of stops) stop(); };
  settle();
}

/** The app's editor store, which is not the module default; call once at start. */
export function setActivityEditor(next: typeof metadataEditorStore) {
  if (next === editor) return;
  editor = next;
  if (listeners.size) { detach?.(); attach(); }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) attach();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { detach?.(); detach = undefined; }
  };
}

const getSnapshot = () => { if (!listeners.size) refresh(); return snapshot; };
const idle = () => () => {};

/** Only a host that can show Activity passes `enabled`; all of them share one scan. */
export function useActivity(enabled = true, inlineFrameId?: number): ActivitySummary {
  return useSyncExternalStore(enabled ? subscribe : idle, () => {
    if (!enabled) return EMPTY;
    const current = getSnapshot();
    return inlineFrameId !== undefined && inlineFrameId === detailFrameId ? detailSnapshot : current;
  }, () => EMPTY);
}

/** Only the key of the just-uploaded set, so a list re-renders for that and not for every change in the summary. */
export function useUploadedKey(): string {
  return useSyncExternalStore(subscribe, () => getSnapshot().uploadedKey, () => "");
}

// Completion is stamped whether or not anything is rendering, so a batch that finishes while no host can show Activity is still offered later.
noteUploadBatches(useUploadJobsStore.getState().batches);
useUploadJobsStore.subscribe(state => { noteUploadBatches(state.batches); });
