import { useSyncExternalStore } from "react";
import { activityIssues } from "./activity-issues";
import { countEntryGroups, summariseUploads } from "./activity-view";
import { justUploaded, nextJustUploadedExpiry, noteUploadBatches, subscribeJustUploaded } from "./just-uploaded";
import { useUploadJobsStore } from "@/stores/upload-jobs-store";

export interface ActivitySummary {
  problems: number;
  running: boolean;
  paused: boolean;
  done: number;
  total: number;
  /** Just-uploaded batches, the files in them, and a key that changes when the set does. */
  uploaded: number;
  uploadedFiles: number;
  uploadedKey: string;
  visible: boolean;
  label: string;
}

const EMPTY: ActivitySummary = { problems: 0, running: false, paused: false, done: 0, total: 0, uploaded: 0, uploadedFiles: 0, uploadedKey: "", visible: false, label: "" };

let snapshot = EMPTY;
let lastBatches: unknown;
let lastEntries: unknown;
let uploads = { running: 0, done: 0, total: 0, paused: 0, problems: 0 };
let entryProblems = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let detach: (() => void) | undefined;
let busy = false;
const listeners = new Set<() => void>();

/** Reads both stores once per change, however many hosts are mounted; keeps the old object when nothing shown has changed. */
function refresh(): boolean {
  if (busy) return false;
  busy = true;
  try {
    const batches = useUploadJobsStore.getState().batches;
    const entries = activityIssues.getState().entries;
    if (batches !== lastBatches) { lastBatches = batches; uploads = summariseUploads(batches); }
    if (entries !== lastEntries) { lastEntries = entries; entryProblems = countEntryGroups(entries); }
    const rows = justUploaded(batches);
    const problems = uploads.problems + entryProblems;
    const running = uploads.running > 0;
    const paused = uploads.paused > 0;
    const uploadedFiles = rows.reduce((sum, row) => sum + row.count, 0);
    const label = [problems && `${problems} ${problems === 1 ? "needs" : "need"} you`, running && `uploading ${uploads.done} of ${uploads.total}`,
      paused && "checks stopped", !problems && !running && !paused && rows.length && `${uploadedFiles} just uploaded`].filter(Boolean).join(", ");
    const next: ActivitySummary = { problems, running, paused, done: uploads.done, total: uploads.total, uploaded: rows.length, uploadedFiles,
      uploadedKey: rows.map(row => row.id).join(), visible: problems > 0 || running || paused || rows.length > 0, label };
    const same = (Object.keys(next) as (keyof ActivitySummary)[]).every(key => next[key] === snapshot[key]);
    if (!same) snapshot = next;
    return !same;
  } finally { busy = false; }
}

function settle() {
  const changed = refresh();
  if (timer) clearTimeout(timer);
  const wait = listeners.size ? nextJustUploadedExpiry() : undefined;
  timer = wait === undefined ? undefined : setTimeout(settle, wait + 50);
  if (changed) for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    const stops = [useUploadJobsStore.subscribe(settle), activityIssues.subscribe(settle), subscribeJustUploaded(settle)];
    detach = () => { for (const stop of stops) stop(); };
    settle();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { detach?.(); detach = undefined; if (timer) clearTimeout(timer); timer = undefined; }
  };
}

const getSnapshot = () => { if (!listeners.size) refresh(); return snapshot; };
const idle = () => () => {};

/** Only a host that can show Activity passes `enabled`; all of them share one scan and one expiry timer. */
export function useActivity(enabled = true): ActivitySummary {
  return useSyncExternalStore(enabled ? subscribe : idle, enabled ? getSnapshot : () => EMPTY, () => EMPTY);
}

// Completion is stamped whether or not anything is rendering, so a batch that finishes while no host can show Activity is still offered later.
noteUploadBatches(useUploadJobsStore.getState().batches);
useUploadJobsStore.subscribe(state => { noteUploadBatches(state.batches); });
