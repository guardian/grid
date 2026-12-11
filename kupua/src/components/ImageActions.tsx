import { useDeleteConfirmation } from "@/hooks/useDeleteConfirmation";
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { MetadataEditorContext, MetadataSaveFeedback, OutlineWarningGlyph, useMetadataCommit } from "./MetadataEditing";
import { labelTargetKey } from "@/lib/target-key";
import { useSelectionStore } from "@/stores/selection-store";
import { useSearchStore } from "@/stores/search-store";
import { useEnrichmentStore } from "@/stores/enrichment-store";
import { getGridSessionIdentity, getGridSessionPermissions, isGridSessionInvalidated, serviceLink, serviceLinkAvailable, subscribeGridSessionChange } from "@/lib/grid-api-instance";
import { useImageActionStore } from "@/stores/image-action-store";
import { startImageLifecycle, useImageLifecycleStore } from "@/stores/image-lifecycle-store";
import { ProgressGlyph } from "./ProgressGlyph";
import { gridLabelEditingEnabled, mayUndeleteImage } from "@/lib/grid-commands";
import { addToast } from "@/stores/toast-store";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useActionPopupPlacement } from "@/hooks/useActionPopupPlacement";
import { Chevron } from "./Chevron";
import { useCropSettings } from "@/hooks/useCropSettings";
import { describeImageAction, downloadItems, IMAGE_ACTIONS, selectionImageActionContext, SHARE_IMAGE_LIMIT, type ImageAction, type ImageActionContext } from "@/lib/image-actions";
import { startDownload } from "@/lib/image-download";

import { LibraryIcon } from "./LibraryIcon";

function ImageActionIcon({ action }: { action: Exclude<ImageAction, "library"> }) {
  if (action === "undelete") return <svg className="size-4 shrink-0" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M440-320h80v-166l64 62 56-56-160-160-160 160 56 56 64-62v166ZM280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520Zm-400 0v520-520Z" /></svg>;
  const paths = {
    share: "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7a3.2 3.2 0 0 0 0-1.4l7.05-4.11A3 3 0 1 0 15 5c0 .24.03.47.09.7L8.04 9.81a3 3 0 1 0 0 4.38l7.12 4.16A3 3 0 1 0 18 16.08Z",
    "full-frame": "M6 2v4H2v2h4v10h12v4h2v-4h2v-2H8V2H6Zm4 4v2h6v6h2V6h-8Z",
    download: "M19 9h-4V3H9v6H5l7 7 7-7ZM5 18v3h14v-3H5Z",
    delete: "M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12ZM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4Z",
  };
  return <svg className="size-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={paths[action]} /></svg>;
}

function ImageActionOptions({ context, resolveContext, actions, label, disabled = false, selectedIds, presentation }: {
  context: ImageActionContext; resolveContext?: () => ImageActionContext; actions: readonly ImageAction[]; label: string; disabled?: boolean;
  selectedIds?: ReadonlySet<string>; presentation?: ImageActionsProps["presentation"];
}) {
  const fullFrame = label === "Full frame options";
  const [expanded, setOpen] = useState(false);
  const open = expanded && !disabled;
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  const placement = useActionPopupPlacement(trigger, popup, open, true);
  const targetKey = JSON.stringify(context.targets.map(target => target.id));
  useEffect(() => { setOpen(false); }, [targetKey, disabled]);
  useFocusTrap(popup, open);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  return <div ref={ref} data-image-action-options data-crop-options={fullFrame || undefined} className={`relative flex shrink-0 ${fullFrame ? "self-center h-11" : "self-stretch"}`}>
    <button ref={trigger} type="button" disabled={disabled} aria-label={label} title={disabled ? "Cannot crop" : fullFrame ? "Crop full frame" : label} aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)} className={`flex ${fullFrame ? "w-[22px] h-11" : "w-8 h-full"} items-center justify-center enabled:hover:bg-grid-hover enabled:cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed`}>
      {fullFrame ? <Chevron direction={open ? "up" : "down"} />
        : <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" /></svg>}
    </button>
    {open && <div ref={popup} tabIndex={-1} id={id} data-image-action-popup
      onKeyDown={event => {
        if (event.key !== "Tab") event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
      }}
      style={{ maxHeight: placement.maxHeight, width: "min(260px, calc(100vw - 16px))", translate: `${placement.shiftX}px 0` }}
      className={`absolute right-0 ${placement.below ? "top-full mt-2" : "bottom-full mb-2"} z-[60] overflow-y-auto border border-grid-separator bg-grid-bg shadow-lg outline-none`}>
      <ImageActions context={context} resolveContext={resolveContext} actions={actions} expanded selectedIds={selectedIds} presentation={presentation} directFullFrame={fullFrame} showReasons={!fullFrame} onPrepared={() => { setOpen(false); trigger.current?.focus(); }} />
    </div>}
  </div>;
}

export function FullFrameOptions({ context, disabled }: { context: ImageActionContext; disabled?: boolean }) {
  return <ImageActionOptions context={context} actions={["full-frame"]} label="Full frame options" disabled={disabled} />;
}

interface ImageActionsProps {
  onMoreLikeThis?: () => void;
  directFullFrame?: boolean;
  context: ImageActionContext;
  resolveContext?: () => ImageActionContext;
  actions?: readonly ImageAction[];
  expanded?: boolean;
  onPrepared?: () => void;
  presentation?: "toolbar" | "detail" | "floaty";
  showReasons?: boolean;
  iconOnly?: boolean;
  uploadForm?: boolean;
  selectedIds?: ReadonlySet<string>;
  inactive?: boolean;
}

let latestShare = 0;

async function shareImages(ids: readonly string[], selection: boolean) {
  const attempt = ++latestShare;
  const path = selection
    ? `/search?nonFree=true&ids=${ids.map(id => encodeURIComponent(id)).join(",")}`
    : `/images/${encodeURIComponent(ids[0])}`;
  const href = new URL(path, window.location.origin).href;
  const link = { href, label: "Open link" };
  let copied = false;
  try {
    await navigator.clipboard.writeText(href);
    copied = true;
  } catch { /* The same link remains available. */ }
  if (attempt !== latestShare) return;
  addToast({ category: copied ? "success" : "information", message: copied ? "Share link copied to clipboard." : "Share with URL",
    lifespan: "sticky", interaction: "share", link });
}

export function SelectionImageActions(props: Omit<ImageActionsProps, "context" | "resolveContext">) {
  const selected = useSelectionStore(state => state.selectedIds);
  const targetKey = useMemo(() => labelTargetKey([...selected]), [selected]);
  const editor = useContext(MetadataEditorContext);
  const saving = (state: ReturnType<typeof editor.getState>, key: string) => state.panelSaves.some(entry => {
    if (entry.targetKey !== key) return false;
    const save = state.saves.get(entry.id);
    return save?.intent.fieldId !== "archived" && (save?.state === "queued" || save?.state === "saving");
  });
  const metadataSaving = useStore(editor, state => saving(state, targetKey));
  useSelectionStore(state => state.metadataRevision);
  useSelectionStore(state => state.pendingFetchIds);
  useSelectionStore(state => state.isRangeWalking);
  useSearchStore(state => state.results);
  useEnrichmentStore(state => state.data);
  return <ImageActions {...props} selectedIds={selected} context={{ ...selectionImageActionContext(null), metadataSaving }} resolveContext={() => {
    const context = selectionImageActionContext(null);
    return { ...context, metadataSaving: saving(editor.getState(), labelTargetKey(context.targets.map(target => target.id))) };
  }} />;
}

const actionButtonClass = "image-action group/action flex shrink-0 items-center justify-center gap-1.5 px-2 text-sm hover:bg-grid-hover disabled:opacity-40 disabled:cursor-not-allowed aria-disabled:cursor-not-allowed cursor-pointer";

export function MoreLikeThisButton({ onClick, iconOnly }: { onClick: () => void; iconOnly?: boolean }) {
  return <button type="button" aria-label="More like this" title="Search for a selection of images with similarities to this"
    onClick={onClick} className={`${actionButtonClass} text-grid-text-muted self-stretch`}>
    <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 -960 960 960" fill="currentColor">
      <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h200v80H200v560h560v-214l80 80v134q0 33-23.5 56.5T760-120H200Zm40-160 120-160 90 120 120-160 150 200H240Zm622-144L738-548q-21 14-45 21t-51 7q-74 0-126-52.5T464-700q0-75 52.5-127.5T644-880q75 0 127.5 52.5T824-700q0 27-8 52t-20 46l122 122-56 56ZM644-600q42 0 71-29t29-71q0-42-29-71t-71-29q-42 0-71 29t-29 71q0 42 29 71t71 29Z" />
    </svg>
    {!iconOnly && <><span className="image-action-short">More like this</span><span className="image-action-full">More like this</span></>}
  </button>;
}

export function ImageActions({ context, resolveContext, actions = IMAGE_ACTIONS, expanded = false, onPrepared, presentation = "toolbar", showReasons = true, iconOnly = false, uploadForm = false, selectedIds, inactive = false, onMoreLikeThis, directFullFrame = false }: ImageActionsProps) {
  const lifecycleEnabled = context.api && gridLabelEditingEnabled();
  const hasLifecycleAction = lifecycleEnabled && actions.some(action => action === "delete" || action === "undelete");
  const showRestore = hasLifecycleAction && context.targets.length > 0 && context.targets.every(target => target.image?.softDeletedMetadata);
  const selection = selectedIds !== undefined;
  const allDeletable = hasLifecycleAction && !showRestore && context.targets.length > 0 && context.targets.every(target => target.image && !target.image.softDeletedMetadata && !target.image.__availability
    && target.overlay?.actions?.some(grant => grant.name === "delete" && grant.method === "DELETE"));
  const needsSession = hasLifecycleAction && (showRestore || (selection && !allDeletable));
  const [authority, setAuthority] = useState<{ identity: string | null; canDelete: boolean; advertised: boolean }>();
  useEffect(() => {
    if (!needsSession) return;
    let current = true;
    void Promise.all([getGridSessionIdentity(), getGridSessionPermissions(), showRestore ? serviceLink("undelete") : undefined]).then(([identity, permissions, grant]) => {
      if (current) setAuthority({ identity, canDelete: permissions?.canDelete === true, advertised: Boolean(permissions && grant) });
    });
    return () => { current = false; };
  }, [needsSession, showRestore]);
  const showDelete = allDeletable || selection && (authority?.canDelete || Boolean(authority?.identity
    && context.targets.some(target => target.image?.uploadedBy === authority.identity)));
  actions = actions.flatMap(action => action === "delete" || action === "undelete"
    ? lifecycleEnabled && (showRestore || showDelete) ? [showRestore ? "undelete" : "delete"] : [] : [action]);
  const hasLifecycle = actions.includes("delete") || actions.includes("undelete");
  const lifecycleActivity = useImageLifecycleStore(state => {
    if (!hasLifecycle || !state.active) return;
    const active = state.active;
    const action = showRestore ? "undelete" : "delete";
    return active.action === action && context.targets.some(target => active.targetIds.has(target.id)) ? action : "other";
  });
  const lifecycleUncertain = useImageLifecycleStore(state => hasLifecycle && context.targets.some(target => state.uncertain.has(target.id)));
  const lifecycleBusy = lifecycleActivity === "delete" ? "Deleting…" : lifecycleActivity === "undelete" ? "Restoring…"
    : lifecycleActivity === "other" ? "Another image action is in progress"
    : lifecycleUncertain ? "Grid has not confirmed a previous change. Reload to check the current image state." : undefined;
  const lifecycle = { lifecycleBusy, canUndelete: authority ? (image: NonNullable<ImageActionContext["targets"][number]["image"]>) =>
    authority.advertised && mayUndeleteImage(image, authority.identity, authority.canDelete) : undefined };
  const editor = useContext(MetadataEditorContext);
  const commit = useMetadataCommit(uploadForm);
  useSyncExternalStore(subscribeGridSessionChange, isGridSessionInvalidated, () => false);
  const { settings: cropSettings } = useCropSettings();
  const [archive, setArchive] = useState(() => import.meta.env.VITE_USE_MEDIA_API === "true" ? serviceLinkAvailable("archive") : null);
  const settledOpacity = useRef(new Map<ImageAction, number>());
  const [narrow, setNarrow] = useState(() => window.matchMedia?.("(max-width: 599px)").matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 599px)");
    if (!query) return;
    const change = () => setNarrow(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (import.meta.env.VITE_USE_MEDIA_API !== "true" || archive !== null) return;
    let active = true;
    void serviceLink("archive").then(link => { if (active) setArchive(Boolean(link)); });
    return () => { active = false; };
  }, [archive]);
  const fullFrameBusy = useImageActionStore(state => actions.includes("full-frame") && state.fullFrameBatches.some(batch => batch.active));
  const current = { ...context, ...lifecycle, archive, cropSettings, fullFrameBusy };
  const descriptions = new Map(actions.map(action => [action, describeImageAction(action, current)] as const));
  const targetKey = JSON.stringify(current.targets.map(target => target.id));
  const selectionToolbar = selectedIds !== undefined && presentation === "toolbar" && !expanded;
  const lastLibrary = useRef<{ key: string; icon: "add" | "remove" | "locked"; label: string } | undefined>(undefined);
  useLayoutEffect(() => {
    const library = descriptions.get("library");
    if (library && (selectionToolbar ? !library.pending : library.libraryIcon)) {
      lastLibrary.current = { key: targetKey, icon: library.libraryIcon ?? "add", label: library.label };
    }
    for (const [action, description] of descriptions) {
      if (!description.pending) settledOpacity.current.set(action, description.reason ? 0.4 : 1);
    }
  });
  const deleteReason = descriptions.get("delete")?.reason ?? descriptions.get("undelete")?.reason;
  const [armedDelete, setArmedDelete] = useDeleteConfirmation(targetKey, deleteReason);
  const fullFrame = descriptions.get("full-frame");
  const fullFrameKey = JSON.stringify([targetKey, fullFrame?.eligibleIds, fullFrame?.skipped]);
  const [armedFullFrame, setArmedFullFrame] = useDeleteConfirmation(fullFrameKey, inactive || fullFrame?.reason);
  const activate = (action: ImageAction, trigger: HTMLButtonElement) => {
    if (inactive) return;
    const latest = { ...(resolveContext?.() ?? context), ...lifecycle, archive, cropSettings, fullFrameBusy: useImageActionStore.getState().fullFrameBatches.some(batch => batch.active) };
    const description = describeImageAction(action, latest);
    if (description.reason) return;
    if (action === "share") {
      if (current.targets.length > SHARE_IMAGE_LIMIT) return;
      void shareImages(description.eligibleIds, selectedIds !== undefined);
      onPrepared?.();
      return;
    }
    const latestKey = JSON.stringify(latest.targets.map(target => target.id));
    if (action === "library" && selectionToolbar) {
      const shown = descriptions.get("library")!;
      if (shown.reason || latestKey !== targetKey || description.operation !== shown.operation
        || description.eligibleIds.length !== shown.eligibleIds.length
        || description.eligibleIds.some((id, index) => id !== shown.eligibleIds[index])) return;
    }
    if (action === "delete" || action === "undelete") {
      if (armedDelete !== latestKey) { setArmedDelete(latestKey); return; }
      const href = window.location.href;
      const entryKey = history.state?.kupuaKey;
      const originKey = history.state?._detailOriginKupuaKey;
      const started = startImageLifecycle(action, description.eligibleIds, confirmed => {
        if (window.location.href !== href || history.state?.kupuaKey !== entryKey) {
          if (latest.onLifecycleConfirmed && originKey && history.state?.kupuaKey === originKey && !new URLSearchParams(location.search).has("image")) {
            void import("@/lib/search-continuity").then(({ refreshAfterImageLifecycle }) => {
              if (history.state?.kupuaKey === originKey) refreshAfterImageLifecycle(confirmed);
            });
          }
          return;
        }
        if (selectedIds || (presentation === "floaty" && !latest.onLifecycleConfirmed)) useSelectionStore.getState().remove(confirmed);
        if (latest.onLifecycleConfirmed) { latest.onLifecycleConfirmed(confirmed, action); return; }
        if (presentation === "detail" || (!selectedIds && presentation !== "floaty" && !uploadForm && !window.location.pathname.startsWith("/upload"))) return;
        void import("@/lib/search-continuity").then(({ refreshAfterImageLifecycle }) => {
          if (window.location.href === href && history.state?.kupuaKey === entryKey) refreshAfterImageLifecycle(confirmed);
        });
      });
      if (started) { setArmedDelete(null); onPrepared?.(); }
      return;
    }
    if (action === "download") {
      void startDownload(downloadItems(latest, description.eligibleIds), description.skipped);
      onPrepared?.();
      return;
    }
    if (action === "full-frame") {
      const latestFullFrameKey = JSON.stringify([latestKey, description.eligibleIds, description.skipped]);
      if (latestFullFrameKey !== fullFrameKey) { setArmedFullFrame(null); return; }
      if (!directFullFrame && armedFullFrame !== fullFrameKey) { setArmedFullFrame(fullFrameKey); return; }
    }
    const disclosure = trigger.closest(".selection-fab, [data-image-action-options]");
    const returnFocus = disclosure?.querySelector<HTMLButtonElement>("button[aria-expanded]") ?? trigger;
    if (action === "library" && editor.getState().connected) {
      if (commit({ fieldId: "archived", action: "overwrite", value: description.operation, targetIds: description.eligibleIds, panelTargetKey: labelTargetKey(latest.targets.map(target => target.id)) }, returnFocus)) onPrepared?.();
      return;
    }
    if (useImageActionStore.getState().prepare(action, latest, returnFocus)) {
      setArmedDelete(null);
      setArmedFullFrame(null);
      onPrepared?.();
    }
  };
  const renderAction = (action: ImageAction) => {
      const description = descriptions.get(action)!;
      const shareOverLimit = action === "share" && current.targets.length > SHARE_IMAGE_LIMIT && !description.pending;
    const settlingLibrary = action === "library" && selectionToolbar && description.pending;
    const retained = settlingLibrary ? lastLibrary.current : action === "library" && !description.libraryIcon
      && description.pending && lastLibrary.current?.key === targetKey ? lastLibrary.current : undefined;
    const icon = retained?.icon ?? description.libraryIcon ?? "add";
      const confirmingDelete = (action === "delete" || action === "undelete") && armedDelete === targetKey && !description.reason;
      const lifecycleAction = action === "delete" || action === "undelete";
      const running = lifecycleAction && lifecycleActivity === action;
      const destructiveConfirmation = confirmingDelete && action === "delete";
      const confirmingFullFrame = action === "full-frame" && !directFullFrame && !inactive && armedFullFrame === fullFrameKey && !description.reason;
      const confirming = confirmingDelete || confirmingFullFrame;
      const count = description.eligibleIds.length;
      const countSuffix = count > 1 ? ` (${count})` : "";
      const fullFrameConfirmation = `Confirm full frame${countSuffix}`;
      const lifecycleCount = current.targets.length;
      const lifecycleConfirmation = action === "delete" ? selection ? `Confirm delete (${lifecycleCount})` : "Confirm delete"
        : `Confirm undelete${lifecycleCount > 1 ? ` (${lifecycleCount})` : ""}`;
      const label = confirmingFullFrame ? fullFrameConfirmation
        : confirmingDelete ? lifecycleConfirmation : retained?.label ?? description.label;
      const visibleLabel = confirming || action === "full-frame" || action === "library" || presentation !== "floaty" ? label : description.shortLabel;
      const skipSummary = confirmingFullFrame && description.skipped.length ? `${description.skipped.length} skipped` : undefined;
      const partialDownload = action === "download" && !description.reason && description.skipped.length > 0
        ? "Not all selected images are available to download" : undefined;
      const softDisabled = shareOverLimit || (action === "full-frame" || action === "library" || action === "delete" || action === "undelete") && Boolean(description.reason)
        && !description.pending;
      const tooltip = partialDownload ? partialDownload : action === "full-frame" && !directFullFrame && !confirmingFullFrame && !description.reason ? `${label}${countSuffix}` : skipSummary ? `${label}; ${skipSummary}` : label;
      const alternateLabel = action === "full-frame" && !directFullFrame ? confirmingFullFrame ? description.label : fullFrameConfirmation : undefined;
      const labelReserve = !expanded && presentation !== "floaty" ? alternateLabel : undefined;
      const stacked = (shown: string, other?: string) => other === undefined ? shown
        : <span className="inline-grid"><span className="col-start-1 row-start-1">{shown}</span><span aria-hidden="true" className="invisible col-start-1 row-start-1">{other}</span></span>;
      return <button key={action} type="button" aria-label={label} data-confirm-action={confirming ? destructiveConfirmation ? "delete" : "positive" : undefined} data-running-lifecycle={running ? action : undefined} data-share-trigger={action === "share" ? "" : undefined} disabled={!softDisabled && Boolean(description.reason)} aria-disabled={softDisabled || undefined} onClick={event => activate(action, event.currentTarget)}
        onKeyDown={event => { if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault(); }}
        aria-busy={description.pending || running || undefined}
        style={description.pending ? { opacity: settledOpacity.current.get(action) ?? 0.4, visibility: settlingLibrary && !retained ? "hidden" : undefined } : undefined}
        aria-description={description.reason ?? skipSummary ?? partialDownload}
        title={settlingLibrary ? undefined : description.reason ?? tooltip}
        className={`${actionButtonClass} ${running || confirming ? "text-white" : softDisabled ? `${shareOverLimit ? "relative " : ""}text-grid-text-muted/60` : "text-grid-text-muted"}`}>
        {running ? <ProgressGlyph className="size-4 shrink-0" size={16} /> : action !== "library" ? <ImageActionIcon action={action} /> : uploadForm && icon === "remove" ? description.reason ? <LibraryIcon variant="added" /> : <>
            <LibraryIcon variant="added" className="group-hover/action:hidden group-focus-visible/action:hidden" />
            <LibraryIcon variant="remove" className="hidden group-hover/action:block group-focus-visible/action:block" />
          </> : <LibraryIcon variant={icon} />}
        {!iconOnly && <span className={expanded ? "min-w-0 whitespace-normal wrap-anywhere" : "image-action-full"}>{action === "library" && presentation !== "floaty" ? <span className="library-toolbar-label"><span aria-hidden="true" /><span>{visibleLabel}</span></span> : stacked(visibleLabel, labelReserve)}
          {expanded && ((showReasons && presentation !== "floaty") || shareOverLimit) && description.reason && !(lifecycleAction && lifecycleActivity) && <span className="block text-xs font-normal">{description.reason}</span>}
        </span>}
        {!iconOnly && !expanded && <span className="image-action-short">{stacked(confirming || action === "full-frame" ? label : description.shortLabel, alternateLabel)}</span>}
        {partialDownload && <span data-download-warning className="shrink-0" aria-hidden="true"><OutlineWarningGlyph size={16} /></span>}
        {shareOverLimit && !expanded && <span aria-hidden="true" className="pointer-events-none absolute top-full right-0 z-50 mt-1 hidden w-52 whitespace-normal rounded border border-grid-separator bg-grid-bg p-2 text-left text-xs text-grid-text shadow-lg group-focus-visible/action:block">{description.reason}</span>}
      </button>;
  };
  const inline = narrow && !expanded ? actions.filter(action => action === "share" || action === "library") : actions;
  const overflow = narrow && !expanded ? actions.filter(action => !inline.includes(action)) : [];
  return <><div role="group" aria-label="Image actions" data-surface={!expanded && presentation !== "floaty" ? presentation === "detail" ? "detail" : "search" : undefined}
    className={presentation === "floaty" ? "image-actions image-actions-floaty" : expanded ? "image-actions image-actions-expanded flex flex-col" : "image-actions flex h-full shrink-0"}>
    {inline.flatMap(action => action === "share" && onMoreLikeThis
      ? [renderAction(action), <MoreLikeThisButton key="more-like-this" onClick={onMoreLikeThis} iconOnly={iconOnly} />]
      : [renderAction(action)])}
    {overflow.length > 0 && <ImageActionOptions context={context} resolveContext={resolveContext} actions={overflow} selectedIds={selectedIds} presentation={presentation} label="More image actions" />}
  </div>{uploadForm && actions.includes("library") && context.targets.length === 1 && <MetadataSaveFeedback fieldId="archived" targetIds={[context.targets[0].id]} />}</>;
}