import { create } from "zustand";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { uploadPending, uploadAttention, unconfirmedTransfer, checkUploadAttempt, dismissUploadAttempt, stopUploadChecks, stopUploadTransfer, useUploadJobsStore, type UploadAttempt, type UploadBatch, type UploadFollowup } from "@/stores/upload-jobs-store";
import { redactUploadError, uploadFailureLabel } from "@/lib/upload-error";
import { useLocalPersistenceStore } from "@/lib/local-batch-storage";
import { pushNavigate } from "@/lib/orchestration/search";
import { addToast } from "@/stores/toast-store";
import { Chevron } from "./Chevron";
import { containPillActivation } from "./SearchPill";
import { getCurrentKupuaKey } from "@/lib/orchestration/history-key";
import { formatRecentGridDate } from "@/lib/format-grid-date";
import { ProgressGlyph } from "./ProgressGlyph";
import { NOT_SAVED } from "@/lib/outcome-wording";

export function StatusIcon({ status }: { status: "complete" | "active" | "error" | "paused" }) {
  if (status === "active") return <ProgressGlyph className="upload-status-icon" />;
  if (status === "paused") return <svg className="upload-status-icon" data-upload-status="paused" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3v14H7zm7 0h3v14h-3z" /></svg>;
  return <svg className="upload-status-icon" data-upload-status={status} viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d={status === "complete"
    ? "m424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Z"
    : "M480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q88 0 166.5 36T782-742L480-440v-360q-134 0-227 93t-93 227q0 134 93 227t227 93q69 0 132-28.5T720-270v110q-53 38-114 59T480-80Zm320-160v-320h80v320h-80Zm11.5 148.5Q800-103 800-120t11.5-28.5Q823-160 840-160t28.5 11.5Q880-137 880-120t-11.5 28.5Q857-80 840-80t-28.5-11.5Z"} /></svg>;
}

function ToolIcon({ copy = false }: { copy?: boolean }) {
  return <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={copy
    ? "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"
    : "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"} /></svg>;
}

const followupKinds = { description: "Description", labels: "Labels" } as const;
function followupLabel(rows: readonly UploadFollowup[]) {
  const tally = new Map<string, { saved: number; confirmed: number }>();
  for (const row of rows) {
    const name = row.kind ? followupKinds[row.kind] : "Metadata";
    const counts = tally.get(name) ?? tally.set(name, { saved: 0, confirmed: 0 }).get(name)!;
    counts[row.summary.startsWith(NOT_SAVED) ? "saved" : "confirmed"] += row.count ?? 1;
  }
  return [...tally].map(([name, { saved, confirmed }]) => saved && confirmed ? `${name}: ${saved} not saved, ${confirmed} not confirmed`
    : `${name} ${saved ? "not saved" : "not confirmed"}`).join(" · ");
}

function ActivityRow({ attempt, batch, showBatch, onDismiss }: {
  attempt: UploadAttempt; batch: UploadBatch; showBatch: boolean; onDismiss: (id: string) => void;
}) {
  const navigate = useNavigate();
  const location = useRouterState({ select: state => state.location });
  const [details, setDetails] = useState(false);
  const [copied, setCopied] = useState(false);
  const outputRef = useRef<HTMLPreElement>(null);
  const active = uploadPending(attempt);
  const failed = uploadAttention(attempt);
  const followupIssues = attempt.phase === "complete" ? attempt.followups?.filter(result => result.attention) : undefined;
  const hasFollowupIssues = Boolean(followupIssues?.length);
  const uncertainTransfer = unconfirmedTransfer(attempt);
  const label = hasFollowupIssues ? followupLabel(followupIssues!) : failed && !uncertainTransfer ? uploadFailureLabel(attempt) : null;
  const paused = attempt.phase === "paused";
  const recheckable = Boolean(attempt.statusId && (paused || attempt.phase === "uncertain" || attempt.phase === "interrupted"));
  const canStopChecks = attempt.statusId && attempt.submission && (attempt.phase === "processing" || attempt.phase === "visibility");
  const serverError = attempt.serverError ? redactUploadError(attempt.serverError) : undefined;
  const batchDate = formatRecentGridDate(batch.createdAt);
  const batchLabel = location.pathname === "/upload" && location.search.batch === batch.id ? "Current batch"
    : batchDate.charAt(0).toUpperCase() + batchDate.slice(1);
  const errorText = serverError ? `File: ${attempt.name}\nMedia ID: ${attempt.statusId ?? "Not available"}\n\n${JSON.stringify({ data: { status: "FAILED", errorMessage: serverError } }, null, 2)}` : "";
  const openImage = async () => {
    if (location.pathname !== "/upload" || location.search.image || location.search.batch !== batch.id) {
      let pending = Promise.resolve();
      const key = pushNavigate((options: Parameters<typeof navigate>[0]) => { pending = Promise.resolve(navigate(options)); }, {
        to: "/upload", search: { batch: batch.id }, state: { _uploadAddressed: true },
      });
      await pending;
      if (getCurrentKupuaKey() !== key) return;
    }
    pushNavigate(navigate, { to: "/upload", search: { batch: batch.id, image: attempt.imageId, section: "batch" },
      state: { _detailEntryImageId: attempt.imageId, _uploadAddressed: true } });
  };
  const copyError = async () => {
    try { await navigator.clipboard.writeText(errorText); setCopied(true); }
    catch {
      if (!outputRef.current) return;
      const range = document.createRange(); range.selectNodeContents(outputRef.current);
      const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
    }
  };
  return <li className="upload-activity-row" data-upload-attempt={attempt.id}>
    <div className="upload-row-line">
      <StatusIcon status={failed ? "error" : active ? "active" : paused ? "paused" : "complete"} />
      {attempt.phase === "complete" && attempt.imageId
        ? <button type="button" className="upload-filename upload-link" title={attempt.name} onClick={openImage}>{attempt.name}</button>
        : <span className="upload-filename" title={attempt.name}>{attempt.name}</span>}
      {serverError || hasFollowupIssues ? <button type="button" className="upload-link upload-row-action" aria-expanded={details} onClick={() => setDetails(value => !value)}>{label}</button>
        : label && <span className="upload-row-label">{label}</span>}
      {paused && <span className="upload-row-label">Checks stopped</span>}
      {(recheckable || canStopChecks) && <button type="button" className="upload-link upload-row-action"
        title={canStopChecks ? "Grid may still finish. Automatic metadata won’t start while checks are stopped." : undefined}
        onClick={() => canStopChecks ? stopUploadChecks(attempt.id) : checkUploadAttempt(attempt.id)}>{canStopChecks ? "Stop checking" : "Check again"}</button>}
      {attempt.phase === "transferring" && <button type="button" className="upload-link upload-row-action" aria-label={`Stop transfer for ${attempt.name}`} onClick={() => stopUploadTransfer(attempt.id)}>Stop transfer</button>}
      {showBatch && <span className="upload-row-batch">{batchLabel}</span>}
      {failed && <button type="button" className="upload-dismiss" title="Dismiss" aria-label={`Dismiss notice for ${attempt.name}`} onClick={() => onDismiss(attempt.id)}><ToolIcon /></button>}
    </div>
    {paused && <p className="text-xs text-grid-text-muted">Grid may still finish. Automatic metadata won’t start until you check again.</p>}
    {details && hasFollowupIssues && attempt.followups?.filter(result => result.attention || result.pending).map((result, index) => <p key={index} className="text-xs text-grid-text-muted wrap-anywhere">{result.label}: {result.pending ? "Saving…" : result.summary}</p>)}
    {details && serverError && <section className="upload-error-detail" role="region" aria-label={`Upload error for ${attempt.name}`}>
      <div className="flex items-center gap-2"><span className="text-xs text-grid-text-muted">Server response</span>
        {copied && <span role="status" className="ml-auto text-xs">Copied</span>}
        <button type="button" className="upload-dismiss ml-auto" title="Copy error" aria-label="Copy error" onClick={() => { void copyError(); }}><ToolIcon copy /></button>
      </div>
      <pre ref={outputRef} tabIndex={0}>{errorText}</pre>
    </section>}
  </li>;
}

const useDetailHosts = create<{ count: number }>(() => ({ count: 0 }));

/** Called by the mounted image detail so list toolbars step aside and exactly one surface hosts upload activity. */
export function useRegisterDetailHost() {
  useLayoutEffect(() => {
    useDetailHosts.setState(state => ({ count: state.count + 1 }));
    return () => useDetailHosts.setState(state => ({ count: state.count - 1 }));
  }, []);
}

/** Whether a mount of this kind is the one visible surface: the detail/crop toolbar when detail is rendered, otherwise the list toolbar. */
export function useActivitySurface(kind: "toolbar" | "split" | "detail") {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const detailOpen = useDetailHosts(state => state.count > 0);
  if (kind === "detail") return detailOpen;
  return !detailOpen && (kind === "split" ? pathname === "/search" : pathname === "/search" || pathname === "/upload");
}

export function UploadProgress({ toolbar = false, split = false, renderBatchControls }: {
  toolbar?: boolean; split?: boolean; detail?: boolean; renderBatchControls?: (batch: UploadBatch) => ReactNode;
}) {
  const batches = useUploadJobsStore(state => state.batches);
  const activityIds = useUploadJobsStore(state => state.activityAttemptIds);
  const location = useRouterState({ select: state => state.location });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [position, setPosition] = useState({ top: 44, right: 12, maxWidth: 560, maxHeight: 400 });
  const hosted = useActivitySurface(toolbar ? "toolbar" : split ? "split" : "detail");
  const entries = batches.flatMap(batch => batch.attempts.filter(attempt => activityIds.has(attempt.id) && !attempt.notificationDismissed).map(attempt => ({ attempt, batch })));
  const priority = (attempt: UploadAttempt) => uploadAttention(attempt) ? 0 : uploadPending(attempt) ? 1 : 2;
  entries.sort((left, right) => priority(left.attempt) - priority(right.attempt));
  const errors = entries.filter(entry => uploadAttention(entry.attempt)).length;
  const running = entries.filter(entry => uploadPending(entry.attempt)).length;
  const paused = entries.filter(entry => entry.attempt.phase === "paused").length;
  const status = errors ? "error" : running ? "active" : paused ? "paused" : "complete";
  const count = errors || running || paused || entries.length;
  const statusLabel = paused ? [errors && `${errors} need attention`, running && `${running} in progress`, `${paused} paused`].filter(Boolean).join(", ")
    : errors ? `${errors} need attention` : running ? `${running} in progress` : `${count} completed`;
  const showBatch = new Set(entries.map(entry => entry.batch.id)).size > 1;
  useEffect(() => { setExpanded(false); }, [location.href]);
  useEffect(() => { if (!entries.length) setExpanded(false); }, [entries.length]);
  useLayoutEffect(() => {
    if (!expanded) return;
    const anchor = split ? triggerRef.current?.closest<HTMLElement>(".upload-primary") : triggerRef.current;
    if (!anchor) return;
    const place = () => {
      const bounds = anchor.getBoundingClientRect();
      const visual = window.visualViewport;
      const left = visual?.offsetLeft ?? 0;
      const right = left + (visual?.width ?? innerWidth);
      const bottom = (visual?.offsetTop ?? 0) + (visual?.height ?? innerHeight);
      const maxWidth = Math.max(0, Math.min(560, right - left - 24));
      const edge = Math.min(Math.max(bounds.right, left + 12 + maxWidth), right - 12);
      const next = { top: bounds.bottom + 4, right: innerWidth - edge,
        maxWidth, maxHeight: Math.max(0, bottom - bounds.bottom - 16) };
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
  }, [expanded, split]);
  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: PointerEvent) => {
      if (!triggerRef.current?.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); setExpanded(false); triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape, true); };
  }, [expanded]);
  if (!entries.length || !hosted) return null;
  const dismiss = (id: string) => {
    dismissUploadAttempt(id);
    queueMicrotask(() => { (triggerRef.current ?? document.querySelector<HTMLButtonElement>(".upload-entry:not(:disabled)"))?.focus(); });
  };
  return <div className={`upload-activity${split ? " upload-activity-split" : ""}`}>
    <button ref={triggerRef} type="button" className="upload-activity-trigger" aria-label={`Upload activity: ${statusLabel}`}
      aria-expanded={expanded} title={`Upload activity: ${statusLabel}`} onClick={() => setExpanded(value => !value)}>
      <Chevron direction={expanded ? "up" : "down"} /><StatusIcon status={status} /><span aria-live="polite">{count}</span>
    </button>
    {expanded && createPortal(<div ref={panelRef} className="upload-activity-popup" style={position} role="region" aria-label="Upload activity" onKeyDown={event => {
      containPillActivation(event);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"].includes(event.key)) event.stopPropagation();
    }}>
      {renderBatchControls?.(entries.find(entry => entry.batch.id === (location.search as { batch?: string }).batch)?.batch ?? entries[0].batch)}
      <ul>{entries.map(entry => <ActivityRow key={entry.attempt.id} {...entry} showBatch={showBatch} onDismiss={dismiss} />)}</ul>
    </div>, triggerRef.current?.closest<HTMLElement>('[role="dialog"]') ?? document.body)}
  </div>;
}

export function UploadNotices() {
  const seen = useRef(new Map<string, string>());
  const warned = useRef(false);
  useEffect(() => {
    const report = () => {
      const state = useLocalPersistenceStore.getState();
      const issues = new Map<string, string>(Object.entries(state.batchIssues).map(([id, message]) => [`batch:${id}`, message]));
      if (state.descriptorIssue) issues.set("descriptor", state.descriptorIssue);
      if (state.historyIssue) issues.set("history", state.historyIssue);
      for (const [key, message] of issues) {
        if (seen.current.get(key) === message) continue;
        console.error("[Upload storage]", { filename: null, mediaId: null, message: redactUploadError(message) });
        if (key === "descriptor") addToast({ category: "warning", message: "Requested upload list unavailable" });
      }
      if (Object.keys(state.batchIssues).length && !warned.current) addToast({ category: "warning", message: "Upload list couldn’t be saved; it may not survive reload" });
      warned.current = Object.keys(state.batchIssues).length > 0;
      seen.current = issues;
    };
    report();
    return useLocalPersistenceStore.subscribe(report);
  }, []);
  return null;
}