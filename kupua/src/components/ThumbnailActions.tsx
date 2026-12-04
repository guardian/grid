import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useEnrichedImage } from "@/hooks/useEnrichedImage";
import { cropAccess, cropEditingEnabled } from "@/lib/crop/crop-policy";
import { isGridSessionInvalidated, subscribeGridSessionChange } from "@/lib/grid-api-instance";
import type { Image } from "@/types/image";

const hoverCardSelector = ".form-density-item, [data-grid-cell]:not([data-measured-cell])";

function hasThumbnailFocus(anchor: HTMLElement | null) {
  const active = document.activeElement;
  return !!anchor && !!active?.matches(":focus-visible") && (anchor.contains(active)
    || active === anchor.parentElement && active.matches('[aria-label="Open image"]'));
}

export function CropIcon() {
  return <svg className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M6 2v16h16M2 6h16v16" />
  </svg>;
}

interface ThumbnailActionsProps {
  containerRef: RefObject<HTMLDivElement | null>;
  hideCrop: boolean;
  scrolling: boolean;
  resolveImage: (id: string) => Image | undefined;
  onCrop: (id: string) => void;
}

export function ThumbnailActions({ containerRef, hideCrop, scrolling, resolveImage, onCrop }: ThumbnailActionsProps) {
  const [target, setTarget] = useState<{ anchor: HTMLElement; imageId: string } | null>(null);
  const anchor = target?.anchor ?? null;
  const deferredTarget = useRef<EventTarget | null>(null);
  const focusedAnchor = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!anchor) return;
    const observer = new MutationObserver(() => {
      const imageId = anchor.dataset.thumbnailActions;
      setTarget(current => current?.anchor !== anchor || current.imageId === imageId ? current : imageId ? { anchor, imageId } : null);
    });
    observer.observe(anchor, { attributes: true, attributeFilter: ["data-thumbnail-actions"] });
    return () => observer.disconnect();
  }, [anchor]);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const findTarget = (target: EventTarget | null) => target instanceof Element
      ? target.closest<HTMLElement>(hoverCardSelector) : null;
    const showAnchor = (anchor: HTMLElement | null) => {
      const imageId = anchor?.dataset.thumbnailActions;
      setTarget(current => current?.anchor === anchor && current.imageId === imageId ? current : anchor && imageId ? { anchor, imageId } : null);
    };
    const showTarget = (target: HTMLElement | null) => {
      showAnchor(target?.querySelector<HTMLElement>("[data-thumbnail-actions]") ?? null);
    };
    if (!scrolling && deferredTarget.current && !hasThumbnailFocus(focusedAnchor.current)) {
      showTarget(findTarget(deferredTarget.current));
      deferredTarget.current = null;
    }
    const over = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      if (scrolling || hasThumbnailFocus(focusedAnchor.current)) { deferredTarget.current = event.target; return; }
      const next = findTarget(event.target);
      if (next !== findTarget(event.relatedTarget)) showTarget(next);
    };
    const leave = () => {
      deferredTarget.current = null;
      setTarget(current => hasThumbnailFocus(current?.anchor ?? null) ? current : null);
    };
    const focusIn = (event: FocusEvent) => {
      if (!(event.target instanceof Element) || !event.target.matches(":focus-visible")) return;
      const target = event.target.closest<HTMLElement>("[data-thumbnail-actions]")
        ?? (event.target.matches('[data-cell-id][aria-label="Open image"]')
          ? event.target.querySelector<HTMLElement>("[data-thumbnail-actions]") : null);
      if (target) {
        focusedAnchor.current = target;
        showAnchor(target);
      }
    };
    const focusOut = (event: FocusEvent) => {
      const previous = focusedAnchor.current;
      if (!previous || (event.relatedTarget instanceof Node && previous.contains(event.relatedTarget))) return;
      focusedAnchor.current = null;
      if (!previous.closest(hoverCardSelector)?.matches(":hover")) {
        const hovered = findTarget(deferredTarget.current);
        deferredTarget.current = null;
        showTarget(hovered?.matches(":hover") ? hovered : null);
      }
    };
    container.addEventListener("pointerover", over, { passive: true });
    container.addEventListener("pointerleave", leave, { passive: true });
    container.addEventListener("focusin", focusIn);
    container.addEventListener("focusout", focusOut);
    return () => {
      container.removeEventListener("pointerover", over);
      container.removeEventListener("pointerleave", leave);
      container.removeEventListener("focusin", focusIn);
      container.removeEventListener("focusout", focusOut);
    };
  }, [containerRef, scrolling]);

  const imageId = target?.imageId;
  const focused = anchor === focusedAnchor.current && hasThumbnailFocus(anchor);
  return (focused || !scrolling) && anchor?.isConnected && imageId && anchor.dataset.thumbnailActions === imageId
    && (focused || anchor.closest(hoverCardSelector)?.matches(":hover")) ? createPortal(
    <ActiveThumbnailActions key={imageId} imageId={imageId} image={resolveImage(imageId)}
      hideCrop={hideCrop} onCrop={onCrop} />, anchor,
  ) : null;
}

function ActiveThumbnailActions({ imageId, image, hideCrop, onCrop }: {
  imageId: string; image?: Image; hideCrop: boolean; onCrop: (id: string) => void;
}) {
  const enriched = useEnrichedImage(image);
  const sessionInvalidated = useSyncExternalStore(subscribeGridSessionChange, isGridSessionInvalidated, () => false);
  const canCrop = !hideCrop && cropEditingEnabled() && !cropAccess(enriched, true, sessionInvalidated).creationReason;
  return <div className="thumbnail-actions" onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
    <a href={`/images/${encodeURIComponent(imageId)}`} target="_blank" rel="noopener" title="Pop out" aria-label="Open image in new tab" draggable={false}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7ZM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7Z" />
      </svg>
    </a>
    {canCrop && <button type="button" title="Crop image" aria-label="Crop image"
      onClick={() => { if (!isGridSessionInvalidated()) onCrop(imageId); }}><CropIcon /></button>}
  </div>;
}