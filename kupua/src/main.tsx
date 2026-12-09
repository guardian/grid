import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { router } from "./router";
import { markUserInitiatedNavigation, markPushSnapshot } from "./lib/orchestration/search";
import { synthesiseKupuaKeyIfAbsent, getCurrentKupuaKey } from "./lib/orchestration/history-key";
import { snapshotStore, PERSIST_HISTORY_SNAPSHOTS_FOR_RELOAD } from "./lib/history-snapshot";
import { buildHistorySnapshot } from "./lib/build-history-snapshot";
import { fetchQuotas } from "./lib/cost/quota-store";
import { useCollectionStore } from "./stores/collection-store";
import { loadUsageRightsCatalogue } from "./lib/usage-rights-catalogue";
import { useSearchStore } from "./stores/search-store";
import { createEditingCoordination, createMetadataEditorStore, reportUploadFollowups, resumeMetadataWork } from "./stores/metadata-editor-store";
import { MetadataEditorContext } from "./components/MetadataEditing";
import { configureUploadFollowups, resumeUploadWork } from "./stores/upload-jobs-store";
import { resumeFullFrameWork, useImageActionStore } from "./stores/image-action-store";
import { continuesRecordedWork, discardRecordedWork, takeUnreadableCount } from "./lib/work-journal";
import { recordDiscard, recordUnreadable } from "./lib/recovery-issues";
import { activityIssues } from "./lib/activity-issues";
import { setActivityEditor } from "./lib/activity-summary";
import { detailsDrafts } from "./lib/details-draft-persistence";
import { HiJoshuaProvider } from "./components/HiJoshua";
import { executeGridCommand, gridLabelEditingEnabled } from "./lib/grid-commands";
import { gridUploadsEnabled } from "./lib/upload-commands";
import { createLabelReadback } from "./lib/image-publication";
import { resumeCropSaves } from "./stores/crop-save-store";
import { checkBedrockHealth } from "./lib/bedrock-proxy-client";
import { setAiSearchAvailable } from "./lib/grid-config";
import { apiAiSearchAvailable, getGridSessionIdentity, subscribeGridSessionInvalidation, subscribeGridSessionRestoration } from "./lib/grid-api-instance";
import { startSessionRenewal } from "./lib/session-renewal";
import "./index.css";

// Populate quota map once at startup. Fire-and-forget — if the API is
// unavailable (dev without tunnel, 401) the map stays empty and images stay
// "free". See kupua/src/lib/cost/quota-store.ts.
fetchQuotas();

// Probe AI availability once at startup: media-api's ai-search capability in media-api mode (never
// Bedrock), the Bedrock proxy otherwise. Unavailable hides the AI input for this session.
(import.meta.env.VITE_USE_MEDIA_API === "true" ? apiAiSearchAvailable() : checkBedrockHealth())
  .then(setAiSearchAvailable).catch(() => {});

// Load the collection tree once at startup (counts load lazily when shown).
// Fire-and-forget — if the collections service is unavailable, the
// Collections panel section is hidden. See kupua/src/stores/collection-store.ts.
useCollectionStore.getState().loadCollections();

// Grid's configured Usage Rights categories (names, search aliases); optional.
void loadUsageRightsCatalogue();

// Disable browser's automatic scroll restoration — we manage scroll
// position ourselves via snapshot-based restoration on popstate.
// Without this, the browser's default 'auto' mode fights our restore
// by re-applying a saved scroll position one frame after we've seeked.
history.scrollRestoration = "manual";

// Ensure the current history entry has a kupuaKey before any router
// setup or navigation. On reload, the browser preserves history.state
// per entry, so an existing key from the pre-reload session survives.
// On fresh cold loads, we mint one here.
synthesiseKupuaKeyIfAbsent();

// Capture a snapshot for the current entry on pagehide (covers both
// reload and bfcache eviction). Without this, only *predecessor* entries
// have snapshots (captured on push). After reload, the mount-time
// restore path looks up the current entry's kupuaKey — this ensures
// there's something to find.
if (PERSIST_HISTORY_SNAPSHOTS_FOR_RELOAD) {
  window.addEventListener("pagehide", () => {
    const kupuaKey = getCurrentKupuaKey();
    if (kupuaKey) {
      snapshotStore.set(kupuaKey, buildHistorySnapshot());
    }
  });
}

// Expose router and navigation flag for E2E tests — lets Playwright
// navigate via router.navigate() (simulating user-initiated navigation)
// instead of raw pushState+popstate.
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__kupua_router__ = router;
  (window as unknown as Record<string, unknown>).__kupua_markUserNav__ = markUserInitiatedNavigation;
  (window as unknown as Record<string, unknown>).__kupua_markPushSnapshot__ = markPushSnapshot;
  (window as unknown as Record<string, unknown>).__kupua_getKupuaKey__ = getCurrentKupuaKey;
  (window as unknown as Record<string, unknown>).__kupua_inspectSnapshot__ = (key: string) => snapshotStore.get(key);
}

const editing = createEditingCoordination();
subscribeGridSessionInvalidation(editing.halt);
subscribeGridSessionRestoration(editing.resume);
if (import.meta.env.VITE_USE_MEDIA_API === "true") {
  startSessionRenewal();
  // Renewal restores a session only for the account that was signed in; that identity must be known before any loss.
  if (gridLabelEditingEnabled() || gridUploadsEnabled()) void getGridSessionIdentity();
}
if (gridLabelEditingEnabled()) resumeCropSaves();
const metadataEditor = gridLabelEditingEnabled()
  ? createMetadataEditorStore(executeGridCommand, createLabelReadback(useSearchStore.getState().dataSource), editing)
  : createMetadataEditorStore();
setActivityEditor(metadataEditor);
if (gridLabelEditingEnabled()) configureUploadFollowups((imageId, filename, labels, report, liveOnly) => {
  const state = metadataEditor.getState();
  const operations: { label: string; id: number | undefined; kind: "description" | "labels" }[] = [];
  if (filename !== undefined) {
    const extension = filename.lastIndexOf(".");
    const description = (extension > 0 ? filename.slice(0, extension) : filename).replaceAll("_", " ");
    operations.push({ label: "Filename description", kind: "description", id: state.submit({ fieldId: "metadata_description", action: "if-empty", value: description, targetIds: [imageId] }, false, undefined, "upload", liveOnly) });
  }
  operations.push(...labels.map(label => ({ label: `Preset label: ${label}`, kind: "labels" as const, id: state.submit({ fieldId: "labels", action: "add", value: label, targetIds: [imageId] }, false, undefined, "upload", liveOnly) })));
  reportUploadFollowups(metadataEditor, operations, report);
});
// A reload continues this tab's recorded work; back/forward navigation never restores or restarts it.
// With editing disabled nothing resumes, so the records are dropped rather than replayed by a later reload.
const reloaded = continuesRecordedWork();
// A write before the idle restore merges what is stored first, so receipts recorded below cannot replace earlier entries.
if (reloaded) activityIssues.getState().expectRestore();
// Unsent Details text comes back only after a real reload; a copied or history-restored tab drops its copy of the key.
if (reloaded) detailsDrafts.getState().expectRestore(); else detailsDrafts.getState().discardStored();
let discarded: ReturnType<typeof discardRecordedWork> | undefined;
if (!reloaded || !gridLabelEditingEnabled()) discarded = discardRecordedWork(reloaded ? "editing-disabled" : "not-a-reload");
else {
  void resumeMetadataWork(metadataEditor);
  void resumeFullFrameWork(useImageActionStore);
}
// The scans removed records they could not read; only a reload's loss is the user's, a copied tab's discard is not.
const unreadable = discarded ? discarded.unreadable : takeUnreadableCount();
if (reloaded) {
  // Recorded now, not at idle: the source records are already gone, so a second reload before idle must still find the receipts.
  for (const { record, classification } of discarded?.classified ?? []) recordDiscard(record, classification);
  recordUnreadable(unreadable);
  void resumeUploadWork();
}
// Earlier issues come back only after a real reload and off the startup path; a copied or history-restored tab restores nothing.
if (reloaded) (window.requestIdleCallback ?? ((callback: () => void) => setTimeout(callback, 200)))(() => {
  const entries = activityIssues.getState().restore();
  detailsDrafts.getState().restore();
  if (gridLabelEditingEnabled()) metadataEditor.getState().restoreActivity(entries);
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HiJoshuaProvider>
      <MetadataEditorContext value={metadataEditor}><RouterProvider router={router} /></MetadataEditorContext>
    </HiJoshuaProvider>
  </StrictMode>
);

