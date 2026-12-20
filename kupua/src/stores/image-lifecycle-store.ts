import { create } from "zustand";
import { apiGetByIds, apiGetImage, SearchAfterApiError } from "@/dal/grid-api-search-adapter";
import { activityIssues } from "@/lib/activity-issues";
import { BATCH_POLICY, createBatchExecution } from "@/lib/batch-execution";
import { executeImageLifecycle, gridLabelEditingEnabled, type ImageLifecycleAction } from "@/lib/grid-commands";
import { getLastGridSessionLoss, invalidateGridSession, isGridSessionInvalidated } from "@/lib/grid-api-instance";
import { hasNewerImageCopy, ownsStandalonePublication, publishImages, readForStandalonePublication, tagStandalonePublication } from "@/lib/image-publication";
import { SELECTION_CAP } from "@/constants/tuning";
import { attachedEnrichment } from "./enrichment-store";
import { acceptImageRead, clearConfirmedState, lockImageMetadata, noteLifecycleIntent, recordConfirmedState, recordImageLifecycleRead } from "@/lib/image-read-freshness";
import type { Image } from "@/types/image";
import { readConfirmations } from "@/lib/confirmation-read";

interface LifecycleProgress {
  id: string;
  action: ImageLifecycleAction;
  ids: readonly string[];
  targetIds: ReadonlySet<string>;
  confirmed: number;
}

export const useImageLifecycleStore = create<{
  active: LifecycleProgress | null;
  uncertain: ReadonlySet<string>;
}>(() => ({ active: null, uncertain: new Set() }));

const matches = (action: ImageLifecycleAction, image: Image) => action === "delete"
  ? Boolean(image.softDeletedMetadata) : !image.softDeletedMetadata && image.userMetadata?.archived === true;

const acknowledgedUnseen = new Map<string, ImageLifecycleAction>();
const refusal = (error: unknown): undefined => {
  if (error instanceof SearchAfterApiError && (error.status === 401 || error.status === 419)) invalidateGridSession();
  return undefined;
};
const lifecycleIssueReads = new Set<Set<string>>();

export function captureLifecycleIssueRead(ids: readonly string[]): ((images: readonly Image[]) => void) | undefined {
  const { entries, imageIds } = activityIssues.getState();
  if (isGridSessionInvalidated()) return;
  const active = useImageLifecycleStore.getState().active;
  const requested = new Set(ids.filter(id => !active?.targetIds.has(id) && (imageIds.has(id) || acknowledgedUnseen.has(id))));
  if (!requested.size) return;
  const candidates = [...entries.values()].filter(entry => entry.plane === "image-lifecycle" && entry.outcomeClass === "not-visible"
    && (entry.kind === "undelete" || entry.kind === "delete") && entry.imageIds.some(id => requested.has(id)));
  const locks = new Map([...requested].flatMap(id => {
    const action = acknowledgedUnseen.get(id);
    return action ? [[id, action] as const] : [];
  }));
  if (!candidates.length && !locks.size) return;
  const session = getLastGridSessionLoss();
  lifecycleIssueReads.add(requested);
  return images => {
    if (!lifecycleIssueReads.delete(requested) || isGridSessionInvalidated() || getLastGridSessionLoss() !== session) return;
    const observed = new Map(images.filter(image => requested.has(image.id) && !image.__availability).map(image => [image.id, image]));
    const unlocked = new Set<string>();
    for (const [id, action] of locks) {
      const image = observed.get(id);
      if (image && matches(action, image) && acknowledgedUnseen.get(id) === action) {
        acknowledgedUnseen.delete(id);
        unlocked.add(id);
      }
    }
    const { resolveIssue, recordIssue } = activityIssues.getState();
    for (const candidate of candidates) {
      const entry = activityIssues.getState().entries.get(candidate.id);
      if (!entry || entry.createdAt !== candidate.createdAt || entry.kind !== candidate.kind || entry.outcomeClass !== "not-visible") continue;
      const action = entry.kind === "delete" ? "delete" : "undelete";
      const remaining = entry.imageIds.filter(id => {
        const image = observed.get(id);
        if (!image || !matches(action, image)) return true;
        return locks.has(id) && locks.get(id) !== action;
      });
      const removed = entry.imageIds.length - remaining.length;
      if (!removed) continue;
      if (entry.count === removed) resolveIssue(entry.id);
      else recordIssue({ ...entry, imageIds: remaining, count: entry.count - removed });
    }
    if (unlocked.size) useImageLifecycleStore.setState(state => ({ uncertain: new Set([...state.uncertain].filter(id => !unlocked.has(id))) }));
  };
}

export function startImageLifecycle(action: ImageLifecycleAction, targetIds: readonly string[], onConfirmed?: (ids: string[]) => void): boolean {
  const targets = new Set(targetIds);
  const ids = [...targets];
  const { active, uncertain } = useImageLifecycleStore.getState();
  if (!gridLabelEditingEnabled() || isGridSessionInvalidated() || active || !ids.length || ids.length > SELECTION_CAP
    || ids.some(id => uncertain.has(id))) return false;
  for (const request of lifecycleIssueReads) for (const imageId of ids) request.delete(imageId);
  noteLifecycleIntent(ids);
  const progress = { id: crypto.randomUUID(), action, ids, targetIds: targets, confirmed: 0 };
  const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
  window.addEventListener("beforeunload", warn);
  useImageLifecycleStore.setState({ active: progress });
  void runLifecycle(progress, onConfirmed).finally(() => {
    window.removeEventListener("beforeunload", warn);
    useImageLifecycleStore.setState({ active: null });
  });
  return true;
}

async function runLifecycle(progress: LifecycleProgress, onConfirmed?: (ids: string[]) => void) {
  const { id, action, ids } = progress;
  const issues = { "not-sent": new Set<string>(), rejected: new Set<string>(), uncertain: new Set<string>(), "not-visible": new Set<string>() };
  const confirmedIds: string[] = [];
  const confirmedById = new Set<string>();
  const pacing = { nextStart: 0 };
  const session = getLastGridSessionLoss();
  const sessionEnded = () => isGridSessionInvalidated() || getLastGridSessionLoss() !== session;
  async function verifyGroup(awaiting: Set<string>) {
    for (const delay of [0, 1000, 2500, 5000]) {
      if (!awaiting.size || sessionEnded()) break;
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (sessionEnded()) break;
      const accept = async (images: Image[], full: boolean) => {
        const seen = images.filter(image => awaiting.has(image.id) && matches(action, image));
        const entries = await Promise.all(seen.map(async image => {
          if (full) return { image, enrichment: attachedEnrichment(image) };
          const standalone = await readForStandalonePublication(image.id,
            () => apiGetImage(image.id, AbortSignal.timeout(BATCH_POLICY.commandTimeoutMs))).catch(refusal);
          if (!standalone && ownsStandalonePublication(image.id)) return undefined;
          return standalone ?? { image, enrichment: attachedEnrichment(image) };
        }));
        if (sessionEnded()) return;
        const accepted = entries.filter(entry => entry && matches(action, entry.image) && (full || !hasNewerImageCopy(entry.image))
          && acceptImageRead(entry.image) === entry.image).filter(entry => entry !== undefined);
        const fenced = new Set<string>();
        for (const { image } of accepted) {
          recordImageLifecycleRead(image);
          if (full && recordConfirmedState(image, "lifecycle", body => action === "delete" ? Boolean(body.softDeletedMetadata) : !body.softDeletedMetadata)) fenced.add(image.id);
        }
        // Once the realtime state is fenced, only a newer realtime copy outranks it; lagging Search copies are arbitrated by the fence.
        publishImages(accepted.filter(({ image }) => !full || !hasNewerImageCopy(image, fenced.has(image.id))));
        for (const { image } of accepted) {
          awaiting.delete(image.id);
          issues.uncertain.delete(image.id);
          confirmedIds.push(image.id);
          if (full) confirmedById.add(image.id);
        }
        if (accepted.length) useImageLifecycleStore.setState({ active: { ...progress, confirmed: confirmedIds.length } });
      };
      // By-ID results are accepted as they return, so progress advances image by image.
      const pending: Promise<void>[] = [];
      const { images, byId } = await readConfirmations([...awaiting], AbortSignal.timeout(BATCH_POLICY.commandTimeoutMs),
        { grouped: apiGetByIds, byId: async (imageId, signal) => tagStandalonePublication(await apiGetImage(imageId, signal))?.image },
        { onImages: images => { if (!sessionEnded()) pending.push(accept(images, true)); },
          onError: refusal });
      if (!byId && !sessionEnded()) pending.push(accept(images, false));
      await Promise.all(pending);
    }
    for (const imageId of awaiting) if (!issues.uncertain.has(imageId)) issues["not-visible"].add(imageId);
  }
  let previousGroup: Set<string> | undefined;
  for (let offset = 0; offset < ids.length; offset += BATCH_POLICY.maxTargets) {
    const group = ids.slice(offset, offset + BATCH_POLICY.maxTargets);
    if (sessionEnded()) {
      for (const imageId of ids.slice(offset)) issues["not-sent"].add(imageId);
      break;
    }
    const awaiting = new Set<string>();
    const execution = createBatchExecution(group, async imageId => {
      const unlock = await lockImageMetadata(imageId);
      if (sessionEnded()) {
        unlock();
        issues["not-sent"].add(imageId);
        return { stop: true, throttled: false };
      }
      const result = await executeImageLifecycle(action, imageId).finally(unlock);
      if (result.outcome === "acknowledged" || result.outcome === "unknown") clearConfirmedState(imageId, "lifecycle");
      if (result.outcome === "acknowledged") awaiting.add(imageId);
      else if (result.outcome === "unknown") { issues.uncertain.add(imageId); awaiting.add(imageId); }
      else if (result.outcome === "rejected") issues.rejected.add(imageId);
      else issues["not-sent"].add(imageId);
      return { stop: sessionEnded(), throttled: "status" in result && result.status === 429 };
    }, { started: () => {}, stopped: unsent => { for (const imageId of unsent) issues["not-sent"].add(imageId); } }, pacing);
    execution.start();
    if (previousGroup) await Promise.all([execution.done, verifyGroup(previousGroup)]);
    else await execution.done;
    previousGroup = awaiting;
  }
  if (previousGroup) await verifyGroup(previousGroup);
  for (const [outcomeClass, imageIds] of Object.entries(issues) as [keyof typeof issues, Set<string>][]) {
    if (imageIds.size) activityIssues.getState().recordIssue({ id: `${id}:${outcomeClass}`, kind: action,
      plane: "image-lifecycle", imageIds: [...imageIds], outcomeClass });
  }
  for (const imageId of issues["not-visible"]) acknowledgedUnseen.set(imageId, action);
  if (issues.uncertain.size || issues["not-visible"].size) useImageLifecycleStore.setState(state => ({
    uncertain: new Set([...state.uncertain, ...issues.uncertain, ...issues["not-visible"]]),
  }));
  if (confirmedIds.length && !sessionEnded()) {
    if (action === "undelete") {
      const { markUploadDuplicatesRestored, reconcileRestoredDuplicates } = await import("./upload-jobs-store");
      if (sessionEnded()) return;
      markUploadDuplicatesRestored(confirmedIds.filter(imageId => !confirmedById.has(imageId)));
      markUploadDuplicatesRestored([...confirmedById], { duplicates: false });
      void reconcileRestoredDuplicates([...confirmedById],
        ids => apiGetByIds(ids, AbortSignal.timeout(BATCH_POLICY.commandTimeoutMs)).catch(error => { refusal(error); throw error; }),
        () => !sessionEnded());
    }
    if (!sessionEnded()) onConfirmed?.(confirmedIds);
  }
}