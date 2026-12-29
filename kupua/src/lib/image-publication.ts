import type { Image } from "@/types/image";
import { acceptEnrichedImage, attachedEnrichment, attachEnrichment, useEnrichmentStore, type EnrichmentFields } from "@/stores/enrichment-store";
import { getSearchGeneration, useSearchStore } from "@/stores/search-store";
import { useSelectionStore } from "@/stores/selection-store";
import { imageRatio, retainResultsGeometry } from "@/lib/result-geometry";
import type { ImageByIdResult, ImageDataSource } from "@/dal/types";
import { copyImageRead, getImageAvailability, getImageReadSequence, getOrderingRevision, isImageAuthorityReadCurrent, isImageMetadataCurrent, isIndexedImageRead, isLabelAuthorityCurrent, recordImageAvailability, resolveImageOverlay, unavailableImage } from "@/lib/image-read-freshness";
import { isGridSessionInvalidated } from "@/lib/grid-api-instance";
import { findLink } from "@/dal/grid-api/argo";
import { isSamePictureLink } from "@/lib/image-urls";
import type { MetadataEditObservation, MetadataEditStandaloneOwner } from "@/lib/metadata-edit-execution";
import { mountedResultsFitViewport } from "@/lib/scroll-container-ref";

interface StandalonePublicationOwner extends MetadataEditStandaloneOwner {
  publish: (image: Image) => void;
  /** The image standalone Detail currently shows, if any. */
  current?: () => Image | undefined;
  publishUnavailable?: (state: NonNullable<Image["__availability"]>) => void;
  token: object;
}

let standaloneOwner: StandalonePublicationOwner | undefined;
const fullOwners = new WeakMap<Image, object>();

export function ownStandalonePublication(owner: Omit<StandalonePublicationOwner, "token">): () => void {
  const registration = { ...owner, token: {} };
  standaloneOwner = registration;
  return () => { if (standaloneOwner === registration) standaloneOwner = undefined; };
}

export function ownsStandalonePublication(imageId: string): boolean {
  return standaloneOwner?.imageId === imageId && standaloneOwner.isCurrent();
}

/** The image standalone Detail currently shows for this ID, if any. */
export function getStandaloneCopy(imageId: string): Image | undefined {
  return standaloneOwner?.imageId === imageId && standaloneOwner.isCurrent() ? standaloneOwner.current?.() : undefined;
}

/** True when results, selection or standalone Detail already hold a later read of this image; `realtimeOnly` ignores lagging Search copies that are not newer versions. */
export function hasNewerImageCopy(image: Image, realtimeOnly = false): boolean {
  const search = useSearchStore.getState();
  const position = search.imagePositions.get(image.id);
  const resident = position === undefined ? undefined : search.results[position - search.bufferOffset];
  return [resident, useSelectionStore.getState().metadataCache.get(image.id), getStandaloneCopy(image.id)]
    .some(copy => copy?.id === image.id && getImageReadSequence(copy) > getImageReadSequence(image)
      && !(realtimeOnly && isIndexedImageRead(copy) && !(Date.parse(copy.lastModified ?? "") > Date.parse(image.lastModified ?? ""))));
}

/** Lets a read issued for another purpose also refresh standalone Detail, if it still shows that image. */
export function tagStandalonePublication(result: ImageByIdResult | undefined) {
  const owner = standaloneOwner;
  if (result && owner?.imageId === result.image.id && owner.isCurrent()) fullOwners.set(result.image, owner.token);
  return result;
}

export async function readForStandalonePublication(imageId: string, read: () => Promise<ImageByIdResult | undefined>) {
  const current = () => standaloneOwner?.imageId === imageId && standaloneOwner.isCurrent() ? standaloneOwner : undefined;
  if (!current()) return;
  const result = await read();
  const owner = current();
  if (!owner || result?.image.id !== imageId) return;
  fullOwners.set(result.image, owner.token);
  return result;
}

export function createLabelReadback(source: Pick<ImageDataSource, "getByIds"> & Partial<Pick<ImageDataSource, "getById">>): MetadataEditObservation {
  const getById = source.getById?.bind(source);
  return {
    readImages: (ids, signal) => source.getByIds(ids, signal),
    ...(getById && {
      readSingleImage: async (id, signal) => (await getById(id, signal))?.image,
      canRetainSingleImage: (id: string) => useSelectionStore.getState().canRetainConfirmedMetadata(id),
    }),
    standalone: () => {
      const owner = standaloneOwner;
      return owner && { ...owner, read: async signal => {
        const image = await owner.read(signal);
        if (image) fullOwners.set(image, owner.token);
        return image;
      } };
    },
    publicationReady: image => {
      if (!standaloneOwner || standaloneOwner.imageId !== image.id || fullOwners.get(image) === standaloneOwner.token) return true;
      standaloneOwner.unavailable();
      return true;
    },
    publishImages: (images, options) => {
      if (options?.retainUnselected) useSelectionStore.getState().publishSelectedMetadata(images, options);
      publishImages(images.map(image => ({ image, enrichment: attachedEnrichment(image) })));
    },
    refreshRecoveredSelection: images => {
      if (!images.length || isGridSessionInvalidated()) return;
      const selection = useSelectionStore.getState();
      const { data: enrichment, upsertEnrichment } = useEnrichmentStore.getState();
      const search = useSearchStore.getState();
      const accepted: Image[] = [];
      const overlays = new Map<string, EnrichmentFields>();
      function shareResidentOverlay(id: string, overlay: EnrichmentFields): void {
        const position = search.imagePositions.get(id);
        const buffered = position === undefined ? undefined : search.results[position - search.bufferOffset];
        if (buffered?.id !== id || !isImageMetadataCurrent(buffered, overlay)) return;
        const current = resolveImageOverlay(buffered, enrichment.get(id), attachedEnrichment(buffered))?.resource;
        if (!current || !findLink(current, "edits")) overlays.set(id, overlay);
      }
      for (const image of images) {
        if (!selection.selectedIds.has(image.id)) continue;
        const retained = selection.metadataCache.get(image.id);
        if (!retained) continue; // Missing bodies use the separate selection repair.
        const current = resolveImageOverlay(retained, enrichment.get(image.id), attachedEnrichment(retained));
        if (current?.resource && findLink(current.resource, "edits")) {
          // Single-selection Details can still be displaying a separate, current buffered body.
          if (isImageAuthorityReadCurrent(image.id, current.resource)) shareResidentOverlay(image.id, current);
          continue;
        }
        const resource = attachedEnrichment(image)?.resource;
        if (!resource || !findLink(resource, "edits") || !isImageAuthorityReadCurrent(image.id, resource)) continue;
        const next = acceptEnrichedImage(image);
        if (!next || next.__availability || !isLabelAuthorityCurrent(next.id, resource)) continue;
        accepted.push(next);
        const overlay = attachedEnrichment(next);
        if (overlay) shareResidentOverlay(next.id, overlay);
      }
      if (overlays.size) upsertEnrichment(overlays);
      if (accepted.length) selection.publishSelectedMetadata(accepted);
    },
  };
}

export function publishImage(
  image: Image,
  overlay: EnrichmentFields,
): void {
  publishImages([{ image, enrichment: overlay }]);
}

export function publishUnavailableImages(ids: readonly string[], availability: NonNullable<Image["__availability"]>): void {
  if (!ids.length) return;
  recordImageAvailability(ids, availability);
  const { results } = useSearchStore.getState();
  const selected = useSelectionStore.getState();
  const resident = new Map(results.filter(image => image !== undefined).map(image => [image.id, image]));
  publishImages([...new Set(ids)].map(id => ({
    image: unavailableImage(id, getImageAvailability(id)!, resident.get(id) ?? selected.metadataCache.get(id)),
    enrichment: { resource: { links: [] }, actions: [] },
  })));
  if (standaloneOwner?.isCurrent() && ids.includes(standaloneOwner.imageId)) {
    standaloneOwner.publishUnavailable?.(getImageAvailability(standaloneOwner.imageId)!);
  }
}

/** The same publication as another object: what is known by object identity goes with it. */
function replaceBody(image: Image, changes: Partial<Image>): Image {
  const replaced = { ...image, ...changes };
  copyImageRead(image, replaced);
  const enrichment = attachedEnrichment(image);
  if (enrichment) attachEnrichment(replaced, enrichment);
  const owner = fullOwners.get(image);
  if (owner) fullOwners.set(replaced, owner);
  return replaced;
}

/** Link templates whose full picture failed to load, oldest first. */
const failedLinks = new Set<string>();
const MAX_FAILED_LINKS = 100;
const fullLinkTemplate = (image: Image) => image.__mediaLinks?.optimisedPng ?? image.__mediaLinks?.optimised;

export function recordFailedPictureLink(image: Image): void {
  const link = fullLinkTemplate(image);
  if (!link) return;
  failedLinks.add(link);
  if (failedLinks.size > MAX_FAILED_LINKS) failedLinks.delete(failedLinks.values().next().value!);
}

export function resetFailedPictureLinksForTests(): void { failedLinks.clear(); }

/**
 * The server signs picture links anew on every read, and publishing a new one makes the browser download the
 * picture again. Keeps the held links when the signature is all that differs, unless the held picture failed
 * and this body has another address for it (signed imgproxy's address is fixed).
 */
function keepHeldLinks(image: Image, held: Image | undefined): Image {
  if (!held || held === image) return image;
  const heldFull = fullLinkTemplate(held);
  if (heldFull !== fullLinkTemplate(image) && failedLinks.has(heldFull ?? "")) return image;
  const links = [
    [held.__mediaLinks?.optimised, image.__mediaLinks?.optimised],
    [held.__mediaLinks?.optimisedPng, image.__mediaLinks?.optimisedPng],
    [held.thumbnail?.secureUrl, image.thumbnail?.secureUrl],
  ];
  if (links.every(([before, after]) => before === after)
    || !links.every(([before, after]) => isSamePictureLink(before, after))) return image;
  return replaceBody(image, {
    ...(held.__mediaLinks && { __mediaLinks: held.__mediaLinks }),
    ...(image.thumbnail && { thumbnail: { ...image.thumbnail, secureUrl: held.thumbnail?.secureUrl } }),
  });
}

export function publishImages(entries: readonly ImageByIdResult[]): void {
  if (!entries.length) return;
  const state = useSearchStore.getState();
  const { results } = state;
  const incoming = new Map(entries.map(entry => [entry.image.id, entry]));
  const publications = new Map(incoming);
  const retainedEnrichment = useEnrichmentStore.getState().data;
  const overlays = new Map<string, EnrichmentFields>();
  let nextResults: typeof results | undefined;
  let sameGeometry = true;
  for (let index = 0; index < results.length; index++) {
    const previous = results[index];
    const entry = previous && publications.get(previous.id);
    if (!entry || !previous) continue;
    let image = keepHeldLinks(entry.image, previous);
    if (previous.__aiScore !== undefined) image = replaceBody(image, { __aiScore: previous.__aiScore });
    publications.set(image.id, { ...entry, image });
    if (previous !== image) {
      nextResults ??= results.slice();
      nextResults[index] = image;
      sameGeometry &&= imageRatio(previous) === imageRatio(image);
    }
    if (entry.enrichment) overlays.set(image.id, entry.enrichment);
  }
  for (const { image, enrichment } of publications.values()) {
    if (!enrichment) continue;
    attachEnrichment(image, enrichment);
    if (retainedEnrichment.has(image.id)) overlays.set(image.id, enrichment);
  }
  const compact = entries.some(entry => entry.image.__availability === "deleted")
    && nextResults?.some(image => image?.__availability === "deleted")
    && !state.loading && state.bufferOffset === 0 && results.length === state.total && state._displayEnd <= state.total
    && results.every(image => image !== undefined)
    && mountedResultsFitViewport(results.map(image => image!.id));
  if (compact) nextResults = nextResults!.filter(image => image?.__availability !== "deleted");
  if (nextResults && sameGeometry && !compact) retainResultsGeometry(results, nextResults);
  if (overlays.size) useEnrichmentStore.getState().upsertEnrichment(overlays);
  useSelectionStore.getState().publishSelectedMetadata([...publications.values()].map(entry => entry.image));
  if (nextResults) {
    const positions = compact ? new Map(nextResults.map((image, index) => [image!.id, index])) : state.imagePositions;
    useSearchStore.setState({ results: nextResults, ...(compact && {
      imagePositions: positions, total: nextResults.length, _displayEnd: 0,
      _terminalEnd: state.endCursor ? { cursor: state.endCursor, position: nextResults.length,
        searchGeneration: getSearchGeneration(), orderingRevision: getOrderingRevision() } : null,
      focusedImageId: state.focusedImageId && positions.has(state.focusedImageId) ? state.focusedImageId : null,
      _focusedImageKnownOffset: state.focusedImageId ? positions.get(state.focusedImageId) ?? null : null,
    }) });
  }
  if (standaloneOwner?.isCurrent()) {
    // Standalone Detail compares against its own copy, which may hold other links than the results do.
    const entry = incoming.get(standaloneOwner.imageId);
    if (entry && fullOwners.get(entry.image) === standaloneOwner.token) {
      if (entry.enrichment) attachEnrichment(entry.image, entry.enrichment);
      standaloneOwner.publish(keepHeldLinks(entry.image, standaloneOwner.current?.()));
    }
  }
}