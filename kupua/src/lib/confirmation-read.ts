import type { Image } from "@/types/image";
import { CONFIRMATION_READS } from "@/constants/tuning";

export const BY_ID_CONFIRMATION_MAX = CONFIRMATION_READS.byIdMax;
const BY_ID_CONCURRENCY = CONFIRMATION_READS.byIdConcurrency;

export interface ConfirmationReaders {
  grouped: (ids: string[], signal: AbortSignal) => Promise<Image[]>;
  byId?: (id: string, signal: AbortSignal) => Promise<Image | undefined>;
}

/**
 * Reads images to confirm a write. The grouped read is a search and sees a write only after the index refreshes;
 * a by-ID read sees it once stored, so small rounds read by ID. `onImages` receives each by-ID result as it returns.
 * Every failed read is reported in `errors` alongside whatever did return; absence never means the write is missing.
 */
export async function readConfirmations(ids: string[], signal: AbortSignal, readers: ConfirmationReaders,
  options?: { byId?: boolean; onImages?: (images: Image[]) => void; onError?: (error: unknown) => void; readTimeoutMs?: number }): Promise<{ images: Image[]; errors: unknown[]; byId: boolean }> {
  const byId = !!readers.byId && options?.byId !== false && ids.length > 0 && ids.length <= BY_ID_CONFIRMATION_MAX;
  if (!byId) {
    const groupedSignal = options?.readTimeoutMs === undefined ? signal : AbortSignal.any([signal, AbortSignal.timeout(options.readTimeoutMs)]);
    try { return { images: await readers.grouped(ids, groupedSignal), errors: [], byId }; }
    catch (error) { options?.onError?.(error); return { images: [], errors: [error], byId }; }
  }
  const images: Image[] = [], errors: unknown[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(BY_ID_CONCURRENCY, ids.length) }, async () => {
    while (next < ids.length) {
      const id = ids[next++];
      try {
        // A per-read limit starts when the read is sent, so reads queued behind slow ones still get their full time.
        const readSignal = options?.readTimeoutMs === undefined ? signal : AbortSignal.any([signal, AbortSignal.timeout(options.readTimeoutMs)]);
        const image = await readers.byId!(id, readSignal);
        if (!image) continue;
        images.push(image);
        options?.onImages?.([image]);
      } catch (error) { errors.push(error); options?.onError?.(error); }
    }
  }));
  return { images, errors, byId };
}
