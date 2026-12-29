import type { ImageByIdResult, ImageDataSource } from "@/dal/types";
import type { Image } from "@/types/image";
import { acceptEnrichedImage, attachedEnrichment, attachEnrichment } from "@/stores/enrichment-store";
import { useSelectionStore } from "@/stores/selection-store";
import { captureImageRead, ensureImageRead, hasImageFence } from "@/lib/image-read-freshness";
import { getStandaloneCopy, hasNewerImageCopy, publishImages, tagStandalonePublication } from "@/lib/image-publication";
import { isGridSessionInvalidated } from "@/lib/grid-api-instance";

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
    publishImages(found.flatMap(({ image }) => {
      const accepted = hasImageFence(image.id) ? acceptEnrichedImage(image, getStandaloneCopy(image.id) ?? cache.get(image.id)) : image;
      return accepted && !hasNewerImageCopy(accepted) ? [{ image: accepted, enrichment: attachedEnrichment(accepted) }] : [];
    }));
  } catch { /* a failed read leaves nothing; a failed publication still leaves the bodies */ }
  return fresh;
}
