import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useStore } from "zustand";
import { activityIssues } from "@/lib/activity-issues";
import { activityFile, confirmedOf, fullFrameCounts, liveProgressRows, projectActivity, uploadProgressText, type ActivityFile, type LiveRow, type NeedsRow, type ProgressRow } from "@/lib/activity-view";
import { useActivity, useUploadedKey, type ActivitySummary } from "@/lib/activity-summary";
import { dismissJustUploaded, hasUploadReceipt, uploadBatchFacts, uploadDuplicateLabel } from "@/lib/just-uploaded";
import { formatRecentGridDate } from "@/lib/format-grid-date";
import { Chevron } from "./Chevron";
import { uploadBatchMembership } from "@/lib/browsing-context";
import { LEASE_RECHECK_TIMEOUT_MS, SELECTION_CAP } from "@/constants/tuning";
import { recheckImages } from "@/lib/image-recheck";
import { redactUploadError } from "@/lib/upload-error";
import { pushNavigate, pushNavigateAsPopstate, scrollFocusedIntoView } from "@/lib/orchestration/search";
import { returnToBrowsing } from "@/lib/browsing-navigation";
import { DEFAULT_SEARCH } from "@/lib/home-defaults";
import { buildSearchKey } from "@/lib/image-offset-cache";
import { getCurrentKupuaKey } from "@/lib/orchestration/history-key";
import { resetToHome } from "@/lib/reset-to-home";
import { allowDetailsDeparture } from "@/lib/details-departure";
import { useSearchStore } from "@/stores/search-store";
import { isRankedSearch } from "@/lib/ai-search-params";
import { retryEntryId } from "@/stores/metadata-editor-store";
import { checkUploadAttempts, dismissUploadAttempts, stopUploadTransfer, useUploadJobsStore } from "@/stores/upload-jobs-store";
import { refuseSelectionOverflow, useSelectionStore } from "@/stores/selection-store";
import { useImageActionStore } from "@/stores/image-action-store";
import { useImageLifecycleStore } from "@/stores/image-lifecycle-store";
import { useIsCompact } from "@/hooks/useShell";
import { BottomSheet } from "./BottomSheet";
import { MetadataEditorContext, OutlineWarningGlyph } from "./MetadataEditing";
import { ProgressGlyph } from "./ProgressGlyph";
import { containPillActivation } from "./SearchPill";
import { StatusIcon, registerActivitySheet, useActivitySurface } from "./ActivitySurface";

function CloseGlyph() {
  return <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" /></svg>;
}

function CopyGlyph() {
  return <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" /></svg>;
}

function FileError({ file }: { file: ActivityFile }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const outputRef = useRef<HTMLPreElement>(null);
  const serverError = redactUploadError(file.error!);
  const text = `File: ${file.name}\nMedia ID: ${file.statusId ?? "Not available"}\n\n${JSON.stringify({ data: { status: "FAILED", errorMessage: serverError } }, null, 2)}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); }
    catch {
      if (!outputRef.current) return;
      const range = document.createRange(); range.selectNodeContents(outputRef.current);
      const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
    }
  };
  return <>
    <button type="button" className="upload-link" aria-expanded={open} onClick={() => setOpen(value => !value)}>Server response</button>
    {open && <section className="upload-error-detail" role="region" aria-label={`Upload error for ${file.name}`}>
      <div className="flex items-center gap-2"><span className="text-xs text-grid-text-muted">Server response</span>
        {copied && <span role="status" className="ml-auto text-xs">Copied</span>}
        <button type="button" className="upload-dismiss ml-auto" title="Copy error" aria-label="Copy error" onClick={() => { void copy(); }}><CopyGlyph /></button>
      </div>
      <pre ref={outputRef} tabIndex={0}>{text}</pre>
    </section>}
  </>;
}

function useRowActions() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: state => state.location.pathname });
  return {
    openBatch: (batchId: string) => pushNavigate(navigate, { to: "/upload", search: { batch: batchId }, state: { _uploadAddressed: true } }),
    openKnownImage: (imageId: string) => pushNavigate(navigate, { to: "/search", search: { ...DEFAULT_SEARCH, image: imageId },
      state: { _detailEntryImageId: imageId } }),
    openImage: (imageId: string, duplicateBatch?: string) => pushNavigate(navigate, { to: duplicateBatch || pathname === "/upload" ? "/upload" : "/search",
      search: ((previous: Record<string, unknown>) => {
        if (duplicateBatch) return { batch: duplicateBatch, image: imageId, section: "batch" };
        const batch = typeof previous.batch === "string" ? uploadBatchMembership.getState().batches.get(previous.batch) : undefined;
        return { ...previous, image: imageId, crop: undefined, cropping: undefined,
          ...(pathname === "/upload" && { section: batch?.ids.includes(imageId) ? "batch" : "other" }) };
      }) as never,
      state: { _detailEntryImageId: imageId, ...(duplicateBatch && { _uploadAddressed: true }) } }),
  };
}

const MAX_GROUP_RETRY = 10;
const FILES_PER_PAGE = 25;

function replaceSelection(ids: readonly string[], refreshLifecycle: boolean) {
  const selection = useSelectionStore.getState();
  selection.clear();
  if (refreshLifecycle) void selection.ensureMetadata([...ids], false, true);
  return selection.add([...ids]) !== false;
}

function revealAffected(ids: readonly string[]) {
  const search = useSearchStore.getState();
  const first = ids.reduce((leading, id) => (search.imagePositions.get(id) ?? Infinity) < (search.imagePositions.get(leading) ?? Infinity) ? id : leading);
  const position = search.imagePositions.get(first);
  if (position !== undefined && search.results[position - search.bufferOffset]?.id === first) {
    search.setFocusedImageId(first);
    scrollFocusedIntoView();
    return;
  }
  if (isRankedSearch(search.params)) return "not-found" as const;
  search.setFocusedImageId(first);
  return search.seekToFocused();
}

function nextFrame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
}

function useSelectAffected(compact: boolean, onOpened: () => void) {
  const navigate = useNavigate();
  const { history } = useRouter();
  const location = useRouterState({ select: state => state.location });
  return async (ids: readonly string[], refreshLifecycle: boolean, onSelected?: () => void) => {
    if (ids.length > SELECTION_CAP) { refuseSelectionOverflow(); return; }
    let entryKey = getCurrentKupuaKey();
    let arrival: Promise<void> | undefined;
    const navigateAndTrack: typeof navigate = options => (arrival = navigate(options));
    if (location.pathname !== "/search" || location.search.image) {
      entryKey = location.pathname !== "/search" ? returnToBrowsing(navigateAndTrack, "/search", { resultsOnly: true })
        : pushNavigate(navigateAndTrack, { to: "/search", search: { ...location.search, image: undefined, crop: undefined, cropping: undefined } });
      await arrival;
      await nextFrame();
      if (getCurrentKupuaKey() !== entryKey) return;
    } else {
      const allowed = allowDetailsDeparture("Discard edit");
      if (allowed !== true && (!await allowed || getCurrentKupuaKey() !== entryKey)) return;
    }
    if (!replaceSelection(ids, refreshLifecycle)) return;
    onSelected?.();
    const selected = useSelectionStore.getState().selectedIds;
    const ownsSelection = () => getCurrentKupuaKey() === entryKey && useSelectionStore.getState().selectedIds === selected;
    onOpened();
    if (useSearchStore.getState().loading) {
      const focusIntent = useSearchStore.getState()._focusIntent;
      await new Promise<void>(resolve => {
        const finish = () => { unsubscribeSearch(); unsubscribeSelection(); unsubscribeHistory?.(); resolve(); };
        const unsubscribeSearch = useSearchStore.subscribe(state => {
          if (!state.loading || state._focusIntent !== focusIntent) finish();
        });
        const unsubscribeSelection = useSelectionStore.subscribe(() => { if (!ownsSelection()) finish(); });
        const unsubscribeHistory = history?.subscribe(finish);
      });
      if (!ownsSelection() || useSearchStore.getState().loading || useSearchStore.getState().error || useSearchStore.getState()._focusIntent !== focusIntent) return;
      await nextFrame();
      if (!ownsSelection() || useSearchStore.getState().loading || useSearchStore.getState()._focusIntent !== focusIntent) return;
    }
    const reveal = revealAffected(ids);
    let focusIntent = useSearchStore.getState()._focusIntent;
    const outcome = await reveal;
    const ownsFocus = () => ownsSelection() && useSearchStore.getState()._focusIntent === focusIntent;
    if (!ownsFocus()) return;
    if (outcome === "not-found" && buildSearchKey(useSearchStore.getState().params) !== buildSearchKey(DEFAULT_SEARCH)) {
      let resetKey: string | undefined;
      const reset = resetToHome(() => (resetKey = pushNavigateAsPopstate(navigateAndTrack, { to: "/search", search: DEFAULT_SEARCH })), undefined, history, { preserveView: true });
      focusIntent = useSearchStore.getState()._focusIntent;
      await reset;
      await arrival;
      await nextFrame();
      if (!resetKey || getCurrentKupuaKey() !== resetKey) return;
      entryKey = resetKey;
      if (!ownsFocus()) return;
      const afterReset = revealAffected(ids);
      focusIntent = useSearchStore.getState()._focusIntent;
      await afterReset;
    }
    requestAnimationFrame(() => {
      if (!ownsFocus()) return;
      document.querySelector<HTMLElement>(compact ? "[data-bottom-sheet] button[aria-expanded]" : 'button[aria-label="Deselect"]')?.focus({ preventScroll: true });
    });
  };
}

function NeedsItem({ row, onDismiss, onOpened, onShowProblem }: { row: NeedsRow; onDismiss: (rows: readonly NeedsRow[]) => void; onOpened: () => void; onShowProblem: (batchId: string, attemptId: string) => void }) {
  const editor = useContext(MetadataEditorContext);
  const retries = useStore(editor, state => state.retries);
  const { openImage } = useRowActions();
  const compact = useIsCompact();
  const selectAffected = useSelectAffected(compact, onOpened);
  const [, tick] = useState(0);
  const entryIds = useMemo(() => new Set(row.entryIds), [row.entryIds]);
  const live = row.retryField === undefined ? [] : [...retries.values()].filter(need => need.safe && entryIds.has(retryEntryId(need)));
  const ready = live.filter(need => Date.now() >= need.availableAt);
  const waiting = Math.min(...live.filter(need => Date.now() < need.availableAt).map(need => need.availableAt));
  useEffect(() => {
    if (!Number.isFinite(waiting)) return;
    const timer = setTimeout(() => tick(value => value + 1), Math.max(0, waiting - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [waiting]);
  const canRetry = live.length > 0 && live.length <= MAX_GROUP_RETRY;
  // While this page holds the save, every image it still names; after a reload only the stored ids, and only when they are all of them.
  const heldIds = useMemo(() => row.entryIds.length === 1 && row.retryField === undefined ? editor.getState().issueImageIds(row.entryIds[0]) : undefined, [editor, row]);
  const selectIds = useMemo(() => [...new Set(heldIds ?? row.imageIds)], [heldIds, row]);
  const canSelect = !row.batchId && (heldIds ? heldIds.length > 0 : row.selectable);
  const changedIds = useMemo(() => (heldIds ? editor.getState().issueLeaseChangedIds(row.entryIds[0]) : row.leaseChangedIds) ?? [], [editor, heldIds, row]);
  const select = (ids: readonly string[]) => {
    const entries = activityIssues.getState().entries;
    void selectAffected(ids, row.entryIds.some(id => {
      const entry = entries.get(id);
      return entry?.plane === "image-lifecycle" && entry.outcomeClass === "not-visible";
    }), () => {
      // This page may hold the copy from before the lease changed; a failed re-read just leaves what is shown.
      // Read after the selection's own read, or that one counts as newer and this one is dropped.
      if (changedIds.length) void recheckImages(changedIds, useSearchStore.getState().dataSource, { timeoutMs: LEASE_RECHECK_TIMEOUT_MS });
    });
  };
  return <li className="activity-row" data-activity-row={row.id}>
    <div className="activity-line">
      <span className="activity-glyph"><OutlineWarningGlyph size={16} /></span>
      <span className="activity-what" title={row.what}>{row.what}</span>
      <span className="activity-state">{row.state}</span>
      {canRetry && <button type="button" className="upload-link" disabled={!ready.length} title={ready.length ? undefined : "Available shortly"}
        onClick={() => { for (const need of ready) editor.getState().retry(need.saveId, need.imageId); }}>Retry</button>}
      {canSelect && <button type="button" className="upload-link" onClick={() => select(selectIds)}>{selectIds.length === 1 ? "Select it" : "Select them"}</button>}
      {changedIds.length > 0 && changedIds.length < (heldIds ? heldIds.length : row.count) && <button type="button" className="upload-link" onClick={() => select(changedIds)}>Select changed</button>}
      {row.batchId && row.files[0] && <button type="button" className="upload-link" onClick={() => onShowProblem(row.batchId!, row.files[0].id)}>Show problem</button>}
      {row.openImage && <button type="button" className="upload-link" onClick={() => { openImage(row.openImage!); onOpened(); }}>Open</button>}
      <button type="button" className="upload-dismiss" title="Dismiss" aria-label={`Dismiss ${row.what}`} onClick={() => onDismiss([row])}><CloseGlyph /></button>
    </div>
  </li>;
}

function ProgressItem({ row }: { row: ProgressRow }) {
  const progress = uploadProgressText(row.done, row.total);
  const total = row.total.toLocaleString();
  return <li className="activity-row" data-activity-row={row.id}>
    <div className="activity-line flex-wrap">
      <ProgressGlyph className="upload-status-icon" />
      <span className="activity-what activity-upload-heading">
        <span className="activity-upload-label">{row.what}</span>
        <span className="activity-upload-count" data-max={`${total} of ${total}`} aria-hidden="true"><span>{row.done.toLocaleString()} of {total}</span></span>
      </span>
      {row.transferId && <button type="button" className="upload-link" onClick={() => stopUploadTransfer(row.transferId!)}>Stop this file</button>}
    </div>
    <div className="activity-upload-meter">
      <span className="activity-bar" role="progressbar" aria-label="Uploads confirmed" aria-valuemin={0} aria-valuemax={row.total} aria-valuenow={row.done} aria-valuetext={progress}><i style={{ width: `${row.total ? row.done / row.total * 100 : 0}%` }} /></span>
    </div>
  </li>;
}

function LiveProgressLine({ row, done }: { row: Pick<LiveRow, "id" | "what" | "total">; done: number }) {
  const text = `${done.toLocaleString()} of ${row.total.toLocaleString()} confirmed`;
  return <li className="activity-row" data-activity-row={row.id}>
    <div className="activity-line">
      <ProgressGlyph className="upload-status-icon" />
      <span className="activity-what" title={row.what}>{row.what}</span>
      <span className="activity-bar" role="progressbar" aria-label={row.what} aria-valuemin={0} aria-valuemax={row.total} aria-valuenow={done} aria-valuetext={text}>
        <i style={{ width: `${row.total ? done / row.total * 100 : 0}%` }} />
      </span>
      <span className="activity-state">{done.toLocaleString()} of {row.total.toLocaleString()}</span>
    </div>
  </li>;
}

/** Each running row reads only its own count, so a progress tick re-renders that row and nothing else. */
function SaveProgressItem({ row }: { row: LiveRow }) {
  const editor = useContext(MetadataEditorContext);
  const done = useStore(editor, state => { const save = state.saves.get(row.sourceId); return save ? confirmedOf(save) : 0; });
  return <LiveProgressLine row={row} done={done} />;
}

function FullFrameProgressItem({ row }: { row: LiveRow }) {
  const done = useImageActionStore(state => { const batch = state.fullFrameBatches.find(item => item.id === row.sourceId); return batch ? fullFrameCounts(batch).confirmed : 0; });
  return <LiveProgressLine row={row} done={done} />;
}

type Batch = ReturnType<typeof useUploadJobsStore.getState>["batches"][number];

function BatchItem({ batch, need, reveal, onOpened, onDismissed }: { batch: Batch; need?: NeedsRow; reveal?: { attemptId: string }; onOpened: () => void; onDismissed: () => void }) {
  const { openBatch, openImage, openKnownImage } = useRowActions();
  const [expanded, setExpanded] = useState(false);
  const [filePage, setFilePage] = useState(0);
  const disclosure = useRef<HTMLButtonElement>(null);
  const target = useRef<HTMLLIElement>(null);
  const handledReveal = useRef<typeof reveal>(undefined);
  const problemIds = new Set(need?.attemptIds);
  const checkIds = new Set(need?.checkIds);
  const { count, copies } = uploadBatchFacts(batch);
  const files = need ? batch.attempts.filter(attempt => uploadDuplicateLabel(attempt) || problemIds.has(attempt.id)) : copies;
  const pageCount = Math.ceil(files.length / FILES_PER_PAGE);
  const page = Math.max(0, Math.min(filePage, pageCount - 1));
  const index = reveal ? files.findIndex(attempt => attempt.id === reveal.attemptId) : -1;
  useLayoutEffect(() => {
    if (!reveal || reveal === handledReveal.current || index < 0) return;
    if (!expanded || page !== Math.floor(index / FILES_PER_PAGE)) {
      setExpanded(true);
      setFilePage(Math.floor(index / FILES_PER_PAGE));
      return;
    }
    handledReveal.current = reveal;
    target.current?.scrollIntoView?.({ block: "nearest" });
    target.current?.focus({ preventScroll: true });
  }, [expanded, index, page, reveal]);
  const label = [count ? `${count.toLocaleString()} uploaded` : "", copies.length ? `${copies.length.toLocaleString()} already in Grid` : "",
    need?.state].filter(Boolean).join(" \u00b7 ") || "No uploads confirmed";
  const title = formatRecentGridDate(batch.createdAt);
  return <li className="activity-row" data-activity-row={`uploaded:${batch.id}`}>
    <div className="activity-line activity-batch-line">
      <div className="activity-what activity-batch-summary"><div>{title}</div><div className="activity-state">{label}</div></div>
      {files.length > 0 && <button ref={disclosure} type="button" className="upload-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Hide files" : "Show files"}</button>}
      <button type="button" className="upload-link" onClick={() => { openBatch(batch.id); onOpened(); }}>Open batch</button>
      {need ? <span className="activity-dismiss-space" /> : <button type="button" className="upload-dismiss" title="Dismiss" aria-label={`Dismiss ${label}`} onClick={() => { dismissJustUploaded(batch.id); onDismissed(); }}><CloseGlyph /></button>}
    </div>
    {expanded && files.length > 0 && <div className="activity-files activity-batch-files">
      {checkIds.size > 1 && <button type="button" className="upload-link" onClick={() => checkUploadAttempts([...checkIds])}>Check {checkIds.size.toLocaleString()} uploads</button>}
      {pageCount > 1 && <label className="flex items-center gap-2">File page
        <select value={page} onChange={event => setFilePage(Number(event.target.value))}>
          {Array.from({ length: pageCount }, (_, index) => <option key={index} value={index}>{index + 1} of {pageCount}</option>)}
        </select>
      </label>}
      <ul>{files.slice(page * FILES_PER_PAGE, (page + 1) * FILES_PER_PAGE).map(attempt => {
        const file = activityFile(attempt);
        const problem = problemIds.has(attempt.id);
        const imageId = attempt.phase === "deleted-duplicate" ? attempt.statusId : attempt.phase === "complete" || attempt.phase === "restored-duplicate" ? attempt.imageId : undefined;
        const existingId = attempt.alreadyInGrid ? attempt.statusId : undefined;
        const duplicateLabel = uploadDuplicateLabel(attempt);
        return <li key={attempt.id} tabIndex={-1} ref={reveal?.attemptId === attempt.id ? target : undefined}>
          <div className="activity-file-summary">
            <span className="upload-filename" title={file.name}>{file.name}</span>
            {duplicateLabel && <div>{duplicateLabel}</div>}
            {problem && file.reason && <div>{file.reason}</div>}
            {problem && file.error && <FileError file={file} />}
          </div>
          <div className="activity-file-actions">
            {checkIds.has(attempt.id) && <button type="button" className="upload-link" onClick={() => checkUploadAttempts([attempt.id])}>Check upload</button>}
            {(imageId || existingId) && <button type="button" className="upload-link" onClick={() => {
              if (imageId) openImage(imageId, batch.id);
              else if (existingId) openKnownImage(existingId);
              onOpened();
            }}>Open image</button>}
            {problem ? <button type="button" className="upload-dismiss" title="Dismiss notice" aria-label={`Dismiss notice for ${file.name}`} onClick={() => {
              dismissUploadAttempts([file.id]);
              queueMicrotask(() => disclosure.current?.isConnected ? disclosure.current.focus() : onDismissed());
            }}><CloseGlyph /></button> : <span className="activity-dismiss-space" />}
          </div>
        </li>;
      })}</ul>
    </div>}
  </li>;
}

/** The list shared by the toolbar popover and the compact sheet. It reads the stores only while mounted, that is while open. */
export function ActivityList({ onEmpty, onDismissed, onOpened = () => {}, inlineFrameId }: { onEmpty: () => void; onDismissed: () => void;
  onOpened?: () => void; inlineFrameId?: number }) {
  const batches = useUploadJobsStore(state => state.batches);
  const entries = useStore(activityIssues, state => state.entries);
  const editor = useContext(MetadataEditorContext);
  const uploadedKey = useUploadedKey();
  const view = useMemo(() => projectActivity(batches, entries), [batches, entries]);
  const [showEarlier, setShowEarlier] = useState(false);
  const [reveal, setReveal] = useState<{ batchId: string; attemptId: string }>();
  const batchNeeds = useMemo(() => new Map(view.needs.filter(row => row.batchId).map(row => [row.batchId, row])), [view]);
  const batchRows = useMemo(() => batches.filter(batch => hasUploadReceipt(batch.id) || batchNeeds.has(batch.id) || reveal?.batchId === batch.id)
    .sort((left, right) => right.createdAt - left.createdAt), [batches, batchNeeds, reveal, uploadedKey]);
  const renderBatch = (batch: Batch) => <BatchItem key={batch.id} batch={batch} need={batchNeeds.get(batch.id)}
    reveal={reveal?.batchId === batch.id ? reveal : undefined} onOpened={onOpened} onDismissed={() => {
      if (!hasUploadReceipt(batch.id) && reveal?.batchId === batch.id) setReveal(undefined);
      onDismissed();
    }} />;
  const showProblem = (batchId: string, attemptId: string) => {
    if (batchRows.findIndex(batch => batch.id === batchId) > 2) setShowEarlier(true);
    setReveal({ batchId, attemptId });
  };
  // The identities of running saves and Full frame batches; counts are read by each row.
  const runningKey = useStore(editor, state => state.panelSaves.filter(entry => { const save = state.saves.get(entry.id); return !!save && save.state !== "finished"; }).map(entry => entry.id).join());
  const frameKey = useImageActionStore(state => state.fullFrameBatches.filter(batch => batch.active).map(batch => batch.id).join());
  const liveRows = useMemo(() => liveProgressRows(editor.getState().saves, editor.getState().panelSaves, useImageActionStore.getState().fullFrameBatches)
    .filter(row => row.source === "save" || row.sourceId !== inlineFrameId), [editor, runningKey, frameKey, inlineFrameId]);
  const dismiss = (rows: readonly NeedsRow[]) => {
    const attempts = rows.flatMap(row => row.attemptIds);
    if (attempts.length) dismissUploadAttempts(attempts);
    const ids = new Set(rows.flatMap(row => row.entryIds));
    for (const need of editor.getState().retryNeeds()) if (ids.has(retryEntryId(need))) editor.getState().dismissRetry(need.saveId, need.imageId);
    for (const id of ids) activityIssues.getState().dismissIssue(id);
    onDismissed();
  };
  const lifecycle = useImageLifecycleStore(state => state.active);
  const batchCount = batchRows.length;
  useEffect(() => { if (!view.needs.length && !view.progress.length && !liveRows.length && !batchCount && !lifecycle) onEmpty(); }, [view, liveRows, batchCount, lifecycle, onEmpty]);
  return <>
    {view.needs.length > 0 && <section className="activity-section" aria-label="Needs you">
      <h3><span>Needs you · {view.needs.length.toLocaleString()}</span><button type="button" className="upload-link" onClick={() => dismiss(view.needs)}>Dismiss all</button></h3>
      <ul className="activity-indented">{view.needs.map(row => <NeedsItem key={row.id} row={row} onDismiss={dismiss} onOpened={onOpened} onShowProblem={showProblem} />)}</ul>
    </section>}
    {(view.progress.length > 0 || liveRows.length > 0 || lifecycle) && <section className="activity-section" aria-label="In progress">
      <h3><span>In progress</span></h3>
      <ul>
        {liveRows.map(row => row.source === "save" ? <SaveProgressItem key={row.id} row={row} /> : <FullFrameProgressItem key={row.id} row={row} />)}
        {lifecycle && <LiveProgressLine row={{ id: lifecycle.id, total: lifecycle.ids.length,
          what: `${lifecycle.action === "delete" ? "Deleting" : "Restoring"} ${lifecycle.ids.length.toLocaleString()} ${lifecycle.ids.length === 1 ? "image" : "images"}` }} done={lifecycle.confirmed} />}
        {view.progress.map(row => <ProgressItem key={row.id} row={row} />)}
      </ul>
    </section>}
    {batchCount > 0 && <section className="activity-section" aria-label="Upload batches">
      <ul className="activity-batch-list">
        {[
        <li key="latest-heading"><h3>Latest batch</h3></li>,
        renderBatch(batchRows[0]),
        batchCount > 1 && <li key="earlier-heading"><h3 className="activity-earlier-heading">Earlier batches</h3></li>,
        ...batchRows.slice(1, 3).map(renderBatch),
        batchCount > 3 && <li key="history-disclosure">
          <button type="button" className="activity-history-disclosure" aria-expanded={showEarlier} onClick={() => setShowEarlier(!showEarlier)}>
            <Chevron direction={showEarlier ? "down" : "right"} />
            {showEarlier ? "Hide older batches" : `Show ${(batchCount - 3).toLocaleString()} more ${batchCount === 4 ? "batch" : "batches"}`}
          </button>
        </li>,
        ...(showEarlier ? batchRows.slice(3).map(renderBatch) : []),
        ]}
      </ul>
    </section>}
  </>;
}

export function ActivityTrigger({ kind, inlineCropImageId }: { kind: "toolbar" | "detail"; inlineCropImageId?: string }) {
  const compact = useIsCompact();
  const hosted = useActivitySurface(kind);
  const inlineFrameId = useImageActionStore(state => inlineCropImageId ? state.fullFrameBatches.find(batch =>
    batch.active && batch.receipts.length === 1 && batch.receipts[0].id === inlineCropImageId)?.id : undefined);
  const activity = useActivity(hosted && !compact, inlineFrameId);
  const href = useRouterState({ select: state => state.location.href });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [position, setPosition] = useState({ top: 44, right: 12, maxWidth: 560, maxHeight: 400 });
  useEffect(() => { setExpanded(false); }, [href]);
  useEffect(() => { if (!activity.visible) setExpanded(false); }, [activity.visible]);
  useLayoutEffect(() => {
    const anchor = triggerRef.current;
    if (!expanded || !anchor) return;
    const place = () => {
      const bounds = anchor.getBoundingClientRect();
      const visual = window.visualViewport;
      const left = visual?.offsetLeft ?? 0;
      const right = left + (visual?.width ?? innerWidth);
      const bottom = (visual?.offsetTop ?? 0) + (visual?.height ?? innerHeight);
      const maxWidth = Math.max(0, Math.min(560, right - left - 24));
      const edge = Math.min(Math.max(bounds.right, left + 12 + maxWidth), right - 12);
      const next = { top: bounds.bottom + 4, right: innerWidth - edge, maxWidth, maxHeight: Math.max(0, bottom - bounds.bottom - 16) };
      setPosition(current => current.top === next.top && current.right === next.right && current.maxWidth === next.maxWidth && current.maxHeight === next.maxHeight ? current : next);
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(anchor);
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => { observer?.disconnect(); window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place); window.visualViewport?.removeEventListener("scroll", place); };
  }, [expanded]);
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => {
      if (!triggerRef.current?.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); setExpanded(false); triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); };
  }, [expanded]);
  const onEmpty = useRef(() => setExpanded(false)).current;
  // After a dismissal: the next row, else Dismiss all, else the trigger; if the trigger has gone, the control beside it.
  const onDismissed = useRef(() => queueMicrotask(() => {
    const panel = panelRef.current?.isConnected ? panelRef.current : undefined;
    const target = panel?.querySelector<HTMLElement>("li button") ?? panel?.querySelector<HTMLElement>("h3 button")
      ?? (triggerRef.current?.isConnected ? triggerRef.current : document.querySelector<HTMLElement>(".upload-entry:not(:disabled), button[aria-label='Settings']"));
    target?.focus();
  })).current;
  if (!activity.visible || !hosted || compact) return null;
  const idle = activity.problems === 0 && !activity.running;
  return <div className="upload-activity">
    <button ref={triggerRef} type="button" className="activity-trigger" aria-label={`Activity: ${activity.label}`} title={`Activity: ${activity.label}`}
      aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {activity.running && <><ProgressGlyph className="upload-status-icon" size={16} />
        <span className="activity-mini" aria-hidden="true"><i style={{ width: `${activity.percent}%` }} /></span></>}
      {activity.problems > 0 && <OutlineWarningGlyph size={16} />}
      {idle && (activity.uploaded ? <StatusIcon status="complete" /> : <Chevron direction="down" />)}
      <span aria-live="polite" className={activity.problems > 0 ? undefined : "sr-only"}>{activity.problems > 0 ? activity.problems : activity.label}</span>
    </button>
    {expanded && createPortal(<div ref={panelRef} className="upload-activity-popup" style={position} role="region" aria-label="Activity" onKeyDown={event => {
      containPillActivation(event);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"].includes(event.key)) event.stopPropagation();
    }}>
      <ActivityList onEmpty={onEmpty} onDismissed={onDismissed} onOpened={onEmpty} inlineFrameId={inlineFrameId} />
    </div>, triggerRef.current?.closest<HTMLElement>('[role="dialog"]') ?? document.body)}
  </div>;
}

/** The compact list: the same rows, as a bottom sheet opened from the Settings menu. It owns Escape while open. */
export function ActivitySheet({ onClose }: { onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => registerActivitySheet(), []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopImmediatePropagation(); close.current();
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, []);
  const onEmpty = useRef(() => close.current()).current;
  // After a dismissal: the next row, else Dismiss all, else the sheet's own close button.
  const onDismissed = useRef(() => queueMicrotask(() => {
    const root = rootRef.current?.isConnected ? rootRef.current : undefined;
    (root?.querySelector<HTMLElement>("li button") ?? root?.querySelector<HTMLElement>("h3 button")
      ?? document.querySelector<HTMLElement>('[aria-label="Collapse Activity"]'))?.focus();
  })).current;
  return <BottomSheet label="Activity" header={<span>Activity</span>} expanded onExpandedChange={expanded => { if (!expanded) close.current(); }} onDismiss={() => close.current()}>
    <div ref={rootRef} className="activity-sheet" role="region" aria-label="Activity">
      <ActivityList onEmpty={onEmpty} onDismissed={onDismissed} onOpened={onEmpty} />
    </div>
  </BottomSheet>;
}

export function ActivityBadge({ activity }: { activity: ActivitySummary }): ReactNode {
  if (!activity.visible) return null;
  return <span className="activity-badge" aria-hidden="true">
    {activity.running && <ProgressGlyph className="activity-badge-ring" size={12} />}
    {activity.problems > 0 && <span>{activity.problems}</span>}
  </span>;
}
