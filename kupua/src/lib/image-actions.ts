import type { Image } from "@/types/image";
import { attachedEnrichment, useEnrichmentStore, type EnrichmentFields } from "@/stores/enrichment-store";
import { useSelectionStore } from "@/stores/selection-store";
import { useSearchStore } from "@/stores/search-store";
import { getImageAvailability, getImageReadSequence, isActionAuthorityPending, isImageMetadataCurrent, resolveImageOverlay } from "./image-read-freshness";
import { DOWNLOAD_ZIP_LIMIT_BYTES, FULL_FRAME_TARGET_LIMIT, SELECTION_CAP } from "@/constants/tuning";
import { humanisePersistedReasons } from "./image-persistence";
import { isGridSessionInvalidated } from "./grid-api-instance";
import { getCropSettings, type CropSettings } from "./crop/crop-options";
import { cropEditingEnabled, imageHasFullFrame } from "./crop/crop-policy";
import { formatBytes, zipEntryName, type DownloadItem } from "./image-download";

export type ImageAction = "share" | "full-frame" | "download" | "delete" | "undelete" | "library";
export const IMAGE_ACTIONS: readonly ImageAction[] = ["share", "full-frame", "download", "delete", "library"];
export const SHARE_IMAGE_LIMIT = 44;

export { FULL_FRAME_TARGET_LIMIT };

export interface ImageActionTarget {
  id: string;
  image?: Image;
  overlay?: EnrichmentFields;
  pending?: boolean;
  /** Newest overlay read, even while an edit withholds `overlay`; Full frame acts on it as if the edit succeeded. */
  lastKnown?: EnrichmentFields;
  /** The image itself is still loading; only this blocks Full frame when `lastKnown` is set. */
  loading?: boolean;
}

export interface ImageActionContext {
  targets: readonly ImageActionTarget[];
  api: boolean;
  archive: boolean | null;
  pending?: boolean;
  metadataSaving?: boolean;
  cropSettings?: CropSettings;
  fullFrameBusy?: boolean;
  lifecycleBusy?: string;
  canUndelete?: (image: Image) => boolean;
  onLifecycleConfirmed?: (ids: string[], action: "delete" | "undelete") => void;
}

export interface ImageActionDescription {
  libraryIcon?: "add" | "remove" | "locked";
  label: string;
  shortLabel: string;
  reason?: string;
  pending?: boolean;
  operation: ImageAction | "archive" | "unarchive";
  eligibleIds: readonly string[];
  skipped: readonly { id: string; reason: string }[];
}

export interface PreparedImageAction {
  readonly operation: ImageActionDescription["operation"];
  readonly label: string;
  readonly targetIds: readonly string[];
  readonly eligibleIds: readonly string[];
  readonly skipped: readonly Readonly<{ id: string; reason: string }>[];
  readonly commands: readonly Readonly<{
    imageId: string;
    method: "GET" | "POST" | "PUT" | "DELETE";
    resource: "crop" | "delete" | "archived";
    href?: string;
    body?: Readonly<Record<string, string | boolean>>;
  }>[];
}

export function prepareImageAction(action: ImageAction, context: ImageActionContext): PreparedImageAction | undefined {
  if (action === "share" || action === "delete" || action === "undelete") return undefined;
  if (action === "full-frame") context = cropContext(context);
  const description = describeImageAction(action, action === "full-frame" ? { ...context, cropSettings: getCropSettings() } : context);
  if (description.reason) return undefined;
  const commands: PreparedImageAction["commands"][number][] = [];
  const eligible = new Set(description.eligibleIds);
  for (const target of context.targets) {
    if (!eligible.has(target.id)) continue;
    const imageId = target.id;
    if (action === "full-frame") commands.push(Object.freeze({ imageId, method: "POST", resource: "crop",
      body: Object.freeze({ type: "full", source: target.overlay!.resource!.uri! }) }));
    else if (action === "library") commands.push(Object.freeze({ imageId, method: "PUT", resource: "archived",
      body: Object.freeze({ data: description.operation === "archive" }) }));
  }
  return Object.freeze({ operation: description.operation, label: description.label,
    targetIds: Object.freeze(context.targets.map(target => target.id)),
    eligibleIds: Object.freeze([...description.eligibleIds]), skipped: Object.freeze(description.skipped.map(item => Object.freeze({ ...item }))),
    commands: Object.freeze(commands) });
}

/** What to fetch, and what to call each file, for the images Download described as eligible. */
export function downloadItems(context: ImageActionContext, eligibleIds: readonly string[]): DownloadItem[] {
  const eligible = new Set(eligibleIds);
  return context.targets.filter(target => eligible.has(target.id)).map(target => ({ id: target.id,
    href: target.overlay!.resource!.links.find(link => link.rel === "download")!.href,
    name: zipEntryName(target.image!), bytes: target.image!.source?.size ?? 0 }));
}

/** A pending edit can't change crop facts the crop command doesn't reread and cropper doesn't validate itself. */
function cropContext(context: ImageActionContext): ImageActionContext {
  return { ...context, targets: context.targets.map(target => target.lastKnown && !target.image?.__availability
    ? { ...target, overlay: target.lastKnown, pending: target.loading } : target) };
}

export function selectionImageActionContext(archive: boolean | null): ImageActionContext {
  const selection = useSelectionStore.getState();
  const search = useSearchStore.getState();
  const overlays = useEnrichmentStore.getState().data;
  return {
    api: import.meta.env.VITE_USE_MEDIA_API === "true", archive,
    pending: selection.isRangeWalking,
    targets: [...selection.selectedIds].map(id => {
      const position = search.imagePositions.get(id);
      const cached = selection.metadataCache.get(id);
      const buffered = position === undefined ? undefined : search.results[position - search.bufferOffset];
      const resident = buffered?.id === id ? buffered : undefined;
      const image = cached && resident ? getImageReadSequence(resident) > getImageReadSequence(cached) ? resident : cached : cached ?? resident;
      const attached = image ? attachedEnrichment(image) : undefined;
      const stored = overlays.get(id);
      const candidates = getImageReadSequence(stored) > getImageReadSequence(attached) ? [stored, attached] : [attached, stored];
      const overlay = image ? resolveImageOverlay(image, ...candidates) : stored;
      const loading = selection.pendingFetchIds.has(id);
      const lastKnown = getImageAvailability(id) ? undefined : candidates.find(candidate => candidate !== undefined);
      return { id, image, overlay, loading, ...(lastKnown && { lastKnown }), pending: loading
        || Boolean(image && (!isImageMetadataCurrent(image, overlay) || isActionAuthorityPending(image, overlay))) };
    }),
  };
}

export function describeImageAction(action: ImageAction, context: ImageActionContext): ImageActionDescription {
  if (action === "full-frame") context = cropContext(context);
  const targets = context.targets;
  const labels = {
    share: ["Share with URL", "Share"], "full-frame": ["Crop full frame", "Full frame"],
    download: ["Download", "Download"], delete: ["Delete", "Delete"], undelete: ["Undelete", "Undelete"], library: ["Add to Library", "Library"],
  } as const;
  const result: ImageActionDescription = { label: labels[action][0], shortLabel: labels[action][1], operation: action,
    eligibleIds: targets.map(target => target.id), skipped: [] };
  const blocked = (reason: string, pending = false): ImageActionDescription => ({ ...result, reason, ...(pending && { pending: true }), eligibleIds: [] });
  if (!targets.length) return blocked("No images selected");
  if (context.pending) return blocked("Selection is still changing", true);
  if (action === "download" && context.metadataSaving) return blocked("Saving selected metadata");
  if (action === "share") return targets.length > SHARE_IMAGE_LIMIT
    ? blocked(`You can't share all these images at once, please reduce to ${SHARE_IMAGE_LIMIT} or less`)
    : result;
  if (!context.api) return blocked("Available in media-api mode only");
  if (action === "full-frame" && !cropEditingEnabled(context.api)) return blocked("Editing is disabled");
  if (action === "full-frame" && context.fullFrameBusy) return blocked("Full frame crops are still saving");
  if (isGridSessionInvalidated()) return blocked("Reload after signing in again");
  if ((action === "delete" || action === "undelete") && context.lifecycleBusy) return blocked(context.lifecycleBusy);
  if (action === "undelete") {
    if (!context.canUndelete) return blocked("Checking restore permission", true);
    return targets.every(target => target.image && !target.pending && !target.image.__availability && context.canUndelete!(target.image))
      ? result : blocked(targets.length === 1 ? "This image cannot be restored" : "Not all selected images can be restored");
  }
  const knownUnavailable = (target: ImageActionTarget) => Boolean(target.image?.__availability || target.image?.softDeletedMetadata);
  if (action === "library" && targets.some(knownUnavailable)) {
    if (targets.every(target => target.image?.softDeletedMetadata || target.image?.__availability === "deleted")) result.libraryIcon = "locked";
    return blocked(targets.length === 1 ? "This image is unavailable or deleted" : "One or more selected images are unavailable or deleted");
  }
  const tolerant = action === "full-frame" || action === "download";
  if (targets.some(target => !(tolerant && knownUnavailable(target))
    && (target.pending || !target.image || !target.overlay))) return blocked("Image information is not ready",
      targets.some(target => target.pending && !(tolerant && knownUnavailable(target))));
  if (action === "full-frame" && targets.length > FULL_FRAME_TARGET_LIMIT) return blocked(`Select at most ${FULL_FRAME_TARGET_LIMIT} images`);
  if ((action === "library" || action === "delete") && targets.length > SELECTION_CAP) return blocked(`Select at most ${SELECTION_CAP} images`);
  const unavailable = targets.some(target => target.image!.__availability || target.image!.softDeletedMetadata);
  if (action === "full-frame") {
    if ((context.cropSettings ?? getCropSettings()).lockedType !== undefined) return blocked("Use Crop image for the requested crop ratio");
    if (targets.some(target => !knownUnavailable(target) && !Array.isArray(target.image!.exports))) return blocked("Crop information is not ready");
    const skipped: { id: string; reason: string }[] = [];
    const eligibleIds = targets.filter(target => {
      const reason = target.image!.__availability || target.image!.softDeletedMetadata ? "Image unavailable"
        : imageHasFullFrame(target.image!) ? "Already has a full frame"
        : target.overlay!.valid === false || !target.overlay!.resource?.uri || !target.overlay!.resource.links.some(link => link.rel === "crops") ? "Cannot crop" : undefined;
      if (reason) skipped.push({ id: target.id, reason });
      return !reason;
    }).map(target => target.id);
    const skipSummary = targets.length === 1 ? skipped[0]?.reason : [...new Set(skipped.map(item => item.reason))]
      .map(reason => `${reason} (${skipped.filter(item => item.reason === reason).length})`).join("; ");
    return { ...result, eligibleIds, skipped, ...(!eligibleIds.length && { reason: skipSummary }) };
  }
  if (action === "download") {
    const skipped: { id: string; reason: string }[] = [];
    const eligible = targets.filter(target => {
      const reason = knownUnavailable(target) ? "Image unavailable"
        : !target.overlay!.resource?.links.some(link => link.rel === "download") ? "Not available to download" : undefined;
      if (reason) skipped.push({ id: target.id, reason });
      return !reason;
    });
    if (!eligible.length) return blocked(targets.length > 1 ? "None of the selected images are available to download"
      : knownUnavailable(targets[0]) ? "This image is unavailable or deleted" : "This image is not available to download");
    const bytes = eligible.reduce((sum, target) => sum + (target.image!.source?.size ?? 0), 0);
    if (eligible.length > 1 && bytes > DOWNLOAD_ZIP_LIMIT_BYTES) {
      return blocked(`Selected images total ${formatBytes(bytes)}; the limit for one download is ${formatBytes(DOWNLOAD_ZIP_LIMIT_BYTES)}`);
    }
    return { ...result, eligibleIds: eligible.map(target => target.id), skipped };
  }
  if (unavailable) {
    return blocked(targets.length === 1 ? "This image is unavailable or deleted" : "One or more selected images are unavailable or deleted");
  }
  if (action === "delete") {
    if (targets.some(target => !target.overlay!.actions?.some(command => command.name === "delete" && command.method === "DELETE"))) {
      if (targets.some(target => target.image?.exports?.length || target.image?.usages?.length)) {
        return blocked(targets.length === 1 ? "This image has crops or usages" : "One or more selected images have crops or usages");
      }
      return blocked(targets.length === 1 ? "This image cannot be deleted" : "Not all selected images can be deleted");
    }
  }
  if (action === "library") {
    if (targets.some(target => !target.overlay!.persisted)) return blocked("Library information is not ready");
    const noneCanChange = targets.every(target => {
      const persisted = target.overlay!.persisted!;
      return persisted.value && !(persisted.reasons.length === 1 && persisted.reasons[0] === "archived");
    });
    if (noneCanChange) {
      const reasons = [...new Set(targets.flatMap(target => target.overlay!.persisted!.reasons))];
      return { ...result, libraryIcon: "locked", label: "Kept in Library", eligibleIds: [],
        reason: `Kept in Library because ${targets.length === 1 ? "the image has" : "the images have"} been ${humanisePersistedReasons(reasons, targets.length === 1 ? "and" : "or")}.` };
    }
    const remove = targets.every(target => target.overlay!.persisted!.value);
    result.label = remove ? "Remove from Library" : "Add to Library";
    result.libraryIcon = remove ? "remove" : "add";
    result.operation = remove ? "unarchive" : "archive";
    if (context.archive !== true) return blocked(context.archive === null ? "Library permission is loading" : "Library permission unavailable", context.archive === null);
    result.eligibleIds = targets.filter(target => Boolean(target.image!.userMetadata?.archived) === remove).map(target => target.id);
  }
  return result;
}