import type { ImageByIdResult, ImageDataSource } from "@/dal/types";
import type { Image } from "@/types/image";
import { acceptEnrichedImage, attachedEnrichment, attachEnrichment } from "@/stores/enrichment-store";
import { useSelectionStore } from "@/stores/selection-store";
import { acceptImageRead, captureImageRead, ensureImageRead, getImageReadSequence, hasImageFence } from "@/lib/image-read-freshness";
import { getStandaloneCopy, hasNewerImageCopy, publishImages, tagStandalonePublication } from "@/lib/image-publication";
import { isGridSessionInvalidated } from "@/lib/grid-api-instance";
import { useSearchStore } from "@/stores/search-store";

/**
 * Reads these images again by ID and publishes what comes back. The returned bodies are as read, for decisions,
 * whether or not publication accepted them. IDs Grid did not return are absent; undefined means the read failed,
 * timed out or was aborted. Never throws.
 */
export async function recheckImages(
  ids: readonly string[],
  source: Pick<ImageDataSource, "getById" | "getByIds">,
  { timeoutMs, signal }: { timeoutMs: number; signal?: AbortSignal },
): Promise<Map<string, Image> | undefined> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const bounded = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let fresh: Map<string, Image> | undefined;
  try {
    const issued = captureImageRead();
    let found: ImageByIdResult[];
    if (ids.length === 1) {
      const result = tagStandalonePublication(await source.getById(ids[0], bounded));
      if (result) {
        ensureImageRead(result.image, issued, "full", result.enrichment);
        if (result.enrichment) attachEnrichment(result.image, result.enrichment);
      }
      found = result ? [result] : [];
    } else {
      found = (await source.getByIds([...ids], bounded)).map(image => {
        ensureImageRead(image, issued);
        return { image, enrichment: attachedEnrichment(image) };
      });
    }
    if (bounded.aborted) return;
    fresh = new Map(found.map(({ image }) => [image.id, image]));
    if (isGridSessionInvalidated()) return fresh;
    const cache = useSelectionStore.getState().metadataCache;
    const { results, imagePositions, bufferOffset } = useSearchStore.getState();
    publishImages(found.flatMap(({ image }) => {
      const position = imagePositions.get(image.id);
      const atPosition = position === undefined ? undefined : results[position - bufferOffset];
      const resident = atPosition?.id === image.id ? atPosition : undefined;
      let body = image;
      // Asked before accepting: accepting raises the freshness floor, and a shown copy left below it loses its actions.
      // A later Search hit counts too: its own permissions would outrank this read's.
      if (hasNewerImageCopy(image)) {
        // If only the selection read it since, pass that copy on so the results catch up. Never a newer results copy: Search can lag.
        if ([resident, getStandaloneCopy(image.id)].some(copy => getImageReadSequence(copy) > getImageReadSequence(image))) return [];
        body = cache.get(image.id)!;
      }
      let accepted: Image | undefined = body;
      if (hasImageFence(image.id)) {
        const current = getStandaloneCopy(image.id) ?? (body === image ? cache.get(image.id) : undefined) ?? resident;
        // A refused body must not bring its permissions either; they would replace those of the shown one.
        if (current && acceptImageRead(body, current) === current) return [];
        accepted = acceptEnrichedImage(body, current);
      }
      return accepted ? [{ image: accepted, enrichment: attachedEnrichment(accepted) }] : [];
    }));
  } catch { /* a failed read leaves nothing; a failed publication still leaves the bodies */ }
  return fresh;
}
