/**
 * Reads the shown image again by ID: once after it has stayed open for a pause (Detail), once per real return
 * to the tab or window (Detail and the results panel), and once to get a new link when its full picture fails (Detail
 * and the fullscreen preview).
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from "react";
import { DETAIL_PICTURE_WAIT_MS, DETAIL_RECHECK_DELAY_MS, DETAIL_RECHECK_TIMEOUT_MS, TAB_RETURN_MIN_AWAY_MS } from "@/constants/tuning";
import { recheckImages } from "@/lib/image-recheck";
import { recordFailedPictureLink } from "@/lib/image-publication";
import { selectionRepairBlockers } from "@/lib/image-read-freshness";
import { hasChangedDetails, subscribeDetailsGuards } from "@/lib/details-departure";
import { useSessionRenewalStore } from "@/lib/session-renewal";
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
  /** Read again when the user comes back to the tab or window. */
  onReturn?: boolean;
  /** Holds the pause, e.g. while cropping. A session renewal holds it too. */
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
  /** Real returns to the tab or window during this visit. */
  returns: number;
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
  const { imageId, image, whenSettled, onReturn, paused, fullUrlOf } = options;
  const latest = useRef(options);
  latest.current = options;
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const visitRef = useRef<Visit>(undefined);
  const visit = useMemo<Visit>(() => {
    // A return whose read has not finished passes to the next image shown. Detail reads on opening anyway.
    const last = visitRef.current;
    const returns = !whenSettled && last?.returns && last.read !== "done" ? 1 : 0;
    return { imageId, failed: new Set(), settled: false, returns, waiting: false };
  }, [imageId]);
  visitRef.current = visit;
  const held = useSessionRenewalStore(state => state.phase !== "idle") || !!paused;
  const drafting = useSyncExternalStore(subscribeDetailsGuards, hasChangedDetails);
  // Only a return read waits for an unsaved edit; the opening read does not.
  const waitingForEdit = visit.returns > 0 && drafting;
  // The first image since one was opened: nothing has been shown yet, so it is worth a short wait.
  const openedRef = useRef<Visit | null>(null);
  if (imageId === null) openedRef.current = null;
  else openedRef.current ??= visit;

  const read = useCallback((target: Visit) => {
    if (target.read || !target.imageId || latest.current.paused || useSessionRenewalStore.getState().phase !== "idle"
      || (target.returns && hasChangedDetails()) || !latest.current.canRead()) return;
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
    if (!visit.imageId || held || waitingForEdit) return;
    let cancelled = false;
    // A read sent while a save is being read back can overtake it with the old body and lose the edit grant.
    const readAfterSaves = () => {
      if (cancelled) return;
      const saves = selectionRepairBlockers(visit.imageId!);
      if (saves.length) void Promise.all(saves).then(readAfterSaves);
      else read(visit);
    };
    const timer = setTimeout(() => {
      visit.settled = true;
      if (whenSettled || visit.returns || resolve(visit, latest.current.image, latest.current.fullUrlOf).phase !== "full") readAfterSaves();
    }, DETAIL_RECHECK_DELAY_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [visit, visit.returns, held, waitingForEdit, whenSettled, read]);

  // A read caught by a hold starts over once the hold ends. A read's own refused request cannot keep doing
  // this: the hold ends only after the session is confirmed again, and the next refusal then either leaves the
  // phase alone or goes to the sign-in notice.
  useEffect(() => {
    if (!held || visit.read !== "pending") return;
    visit.abort?.abort();
    visit.read = undefined;
  }, [visit, held]);

  useEffect(() => {
    if (!onReturn) return;
    let awayAt = document.visibilityState === "hidden" || !document.hasFocus() ? Date.now() : undefined;
    // Away: the tab is hidden or the window has lost focus. Back: the tab shows again, or the window gets focus.
    const onAwayOrBack = (event: Event) => {
      // Only the window's own focus and blur, not an element's.
      if (event.target !== event.currentTarget) return;
      if (event.type === "blur" || document.visibilityState === "hidden") {
        awayAt ??= Date.now();
        return;
      }
      const away = awayAt !== undefined && Date.now() - awayAt >= TAB_RETURN_MIN_AWAY_MS;
      // Shown without focus, the user is still elsewhere: after a read, count again from now.
      if (document.hasFocus()) awayAt = undefined;
      else if (away) awayAt = Date.now();
      if (!away) return;
      const target = visitRef.current!;
      // A read still pending was issued before the user left.
      target.abort?.abort();
      target.read = undefined;
      target.settled = false;
      target.returns++;
      rerender();
    };
    document.addEventListener("visibilitychange", onAwayOrBack);
    window.addEventListener("blur", onAwayOrBack);
    window.addEventListener("focus", onAwayOrBack);
    return () => {
      document.removeEventListener("visibilitychange", onAwayOrBack);
      window.removeEventListener("blur", onAwayOrBack);
      window.removeEventListener("focus", onAwayOrBack);
    };
  }, [onReturn]);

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
