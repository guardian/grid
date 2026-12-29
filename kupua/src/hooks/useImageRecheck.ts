/**
 * Reads the open image again by ID, at most once per visit, for Detail and the fullscreen preview:
 * after a settled pause (Detail), and to get a new link when its full picture fails.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { DETAIL_PICTURE_WAIT_MS, DETAIL_RECHECK_DELAY_MS, DETAIL_RECHECK_TIMEOUT_MS } from "@/constants/tuning";
import { recheckImages } from "@/lib/image-recheck";
import { recordFailedPictureLink } from "@/lib/image-publication";
import { useSearchStore } from "@/stores/search-store";
import type { Image } from "@/types/image";

interface Options {
  /** The open image, or null when none is. Each change starts a new visit. */
  imageId: string | null;
  /** The shown copy of the open image. */
  image: Image | null | undefined;
  fullUrlOf: (image: Image) => string | undefined;
  /** Read after the pause even when the picture has not failed. */
  whenSettled: boolean;
  /** Holds the pause, e.g. while cropping. */
  paused?: boolean;
  /** Asked when a read is about to start. */
  canRead: () => boolean;
  /** Another copy the page holds, whose link is tried before reading. */
  held?: () => Image | undefined;
}

interface Visit {
  imageId: string | null;
  failed: Set<string>;
  settled: boolean;
  read?: "pending" | "done";
  /** The latest other copy this visit got: what its read returned, or a held one. */
  other?: Image;
  waiting: boolean;
  waitTimer?: ReturnType<typeof setTimeout>;
  abort?: AbortController;
}

/** What to show now: the shown copy's link, another copy's once that one has failed, or neither. */
function resolve(visit: Visit, image: Options["image"], fullUrlOf: Options["fullUrlOf"]):
  { src: string | undefined; phase: "full" | "waiting" | "failed"; recovered?: Image } {
  const url = image ? fullUrlOf(image) : undefined;
  if (url === undefined || !visit.failed.has(url)) return { src: url, phase: "full" };
  const found = visit.other && fullUrlOf(visit.other);
  if (found && !visit.failed.has(found)) return { src: found, phase: "full", recovered: visit.other };
  return { src: url, phase: visit.waiting ? "waiting" : "failed" };
}

export function useImageRecheck(options: Options) {
  const { imageId, image, whenSettled, paused, fullUrlOf } = options;
  const latest = useRef(options);
  latest.current = options;
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const visit = useMemo<Visit>(() => ({ imageId, failed: new Set(), settled: false, waiting: false }), [imageId]);
  // The first image since one was opened: nothing has been shown yet, so it is worth a short wait.
  const openedRef = useRef<Visit | null>(null);
  if (imageId === null) openedRef.current = null;
  else openedRef.current ??= visit;

  const read = useCallback((target: Visit) => {
    if (target.read || !target.imageId || !latest.current.canRead()) return;
    const id = target.imageId;
    const abort = new AbortController();
    target.abort = abort;
    target.read = "pending";
    void recheckImages([id], useSearchStore.getState().dataSource, {
      timeoutMs: DETAIL_RECHECK_TIMEOUT_MS, signal: abort.signal,
    }).then(fresh => {
      if (abort.signal.aborted) return;
      target.read = "done";
      target.other = fresh?.get(id) ?? target.other;
      target.waiting = false;
      rerender();
    });
  }, []);

  useEffect(() => () => {
    visit.abort?.abort();
    clearTimeout(visit.waitTimer);
  }, [visit]);

  useEffect(() => {
    if (!visit.imageId || paused) return;
    const timer = setTimeout(() => {
      visit.settled = true;
      if (whenSettled || resolve(visit, latest.current.image, latest.current.fullUrlOf).phase !== "full") read(visit);
    }, DETAIL_RECHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [visit, paused, whenSettled, read]);

  const fail = useCallback((failedUrl: string) => {
    visit.failed.add(failedUrl);
    const { image, fullUrlOf, held } = latest.current;
    // So that no later publication keeps this link.
    const source = [image, visit.other].find(copy => copy && fullUrlOf(copy) === failedUrl);
    if (source) recordFailedPictureLink(source);
    const other = held?.();
    const otherUrl = other && fullUrlOf(other);
    const first = openedRef.current === visit;
    if (otherUrl && !visit.failed.has(otherUrl)) visit.other = other;
    else if (first || visit.settled) {
      read(visit);
      if (first && visit.read === "pending" && !visit.waitTimer) {
        visit.waiting = true;
        visit.waitTimer = setTimeout(() => { visit.waiting = false; rerender(); }, DETAIL_PICTURE_WAIT_MS);
      }
    }
    rerender();
  }, [visit, read]);

  /** Records that the image was just read by ID another way. */
  const markRead = useCallback(() => { visit.read ??= "done"; }, [visit]);

  return { ...resolve(visit, image, fullUrlOf), other: visit.other, fail, markRead };
}
