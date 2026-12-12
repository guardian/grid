import { create } from "zustand";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { redactUploadError } from "@/lib/upload-error";
import { useLocalPersistenceStore } from "@/lib/local-batch-storage";
import { addToast } from "@/stores/toast-store";
import { ProgressGlyph } from "./ProgressGlyph";

export function StatusIcon({ status }: { status: "complete" | "active" | "error" | "paused" }) {
  if (status === "active") return <ProgressGlyph className="upload-status-icon" />;
  if (status === "paused") return <svg className="upload-status-icon" data-upload-status="paused" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3v14H7zm7 0h3v14h-3z" /></svg>;
  return <svg className="upload-status-icon" data-upload-status={status} viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d={status === "complete"
    ? "m424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Z"
    : "M480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q88 0 166.5 36T782-742L480-440v-360q-134 0-227 93t-93 227q0 134 93 227t227 93q69 0 132-28.5T720-270v110q-53 38-114 59T480-80Zm320-160v-320h80v320h-80Zm11.5 148.5Q800-103 800-120t11.5-28.5Q823-160 840-160t28.5 11.5Q880-137 880-120t-11.5 28.5Q857-80 840-80t-28.5-11.5Z"} /></svg>;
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
export function useActivitySurface(kind: "toolbar" | "detail") {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const detailOpen = useDetailHosts(state => state.count > 0);
  if (kind === "detail") return detailOpen;
  return !detailOpen && (pathname === "/search" || pathname === "/upload");
}

let openSheets = 0;
/** While the compact Activity sheet is open it claims Escape; other window-level handlers (the crop editor's) check this. */
export const activitySheetOpen = () => openSheets > 0;
export function registerActivitySheet() {
  openSheets++;
  return () => { openSheets--; };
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
