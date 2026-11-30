import { afterEach, describe, expect, it, vi } from "vitest";
import { describeImageAction, downloadItems, prepareImageAction, selectionImageActionContext, type ImageActionContext, type ImageActionTarget } from "./image-actions";
import { attachEnrichment, useEnrichmentStore } from "@/stores/enrichment-store";
import { _resetMetadataCache, useSelectionStore } from "@/stores/selection-store";
import { useSearchStore } from "@/stores/search-store";
import { admitLabelObservation, captureImageRead, releaseLabelObservation, resetImageFreshnessForTests, stampImageRead } from "./image-read-freshness";
import { applyLegacyCropParams } from "./crop/crop-options";

const session = vi.hoisted(() => ({ invalidated: false, editing: true }));
vi.mock("./grid-api-instance", () => ({ isGridSessionInvalidated: () => session.invalidated }));
vi.mock("./editing-preference", () => ({ get editingAllowedAtStartup() { return session.editing; } }));
afterEach(() => { session.invalidated = false; session.editing = true; });

function target(id: string): ImageActionTarget {
  return { id, image: { id, uploadTime: "", uploadedBy: "", metadata: {}, exports: [],
    source: { mimeType: "image/jpeg", dimensions: { width: 1200, height: 800 } }, userMetadata: { archived: false } },
  overlay: { valid: true, persisted: { value: false, reasons: [] }, actions: [{ name: "delete", href: `https://api.example.test/images/${id}`, method: "DELETE" }],
    resource: { uri: `https://api.example.test/images/${id}`, links: [
      { rel: "crops", href: `https://crop.example.test/crops/${id}` },
      { rel: "download", href: `https://api.example.test/images/${id}/download` },
    ] } } };
}

const context = (...targets: ImageActionTarget[]): ImageActionContext => ({ targets, api: true, archive: true });

describe("image action preparation", () => {
  it("keeps Download and Delete pending while a group withholds grants, but treats a fresh denial as settled", () => {
    const selection = useSelectionStore.getState();
    const search = useSearchStore.getState();
    const id = "handoff";
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const publish = (candidate: ImageActionTarget) => {
      stampImageRead(candidate.image!, candidate.overlay, captureImageRead(), "lean");
      attachEnrichment(candidate.image!, candidate.overlay!);
      useSearchStore.setState({ results: [candidate.image!], imagePositions: new Map([[id, 0]]), bufferOffset: 0 });
    };
    try {
      useSelectionStore.setState({ selectedIds: new Set([id]), pendingFetchIds: new Set(), isRangeWalking: false });
      publish(target(id));
      const operation = admitLabelObservation([id]);
      if (typeof operation !== "number") throw new Error("Expected admitted edit");
      for (const action of ["download", "delete"] as const) {
        expect(describeImageAction(action, selectionImageActionContext(true)).pending).toBe(true);
        expect(prepareImageAction(action, selectionImageActionContext(true))).toBeUndefined();
      }
      // Full frame acts on the last-known crop grant; the crop command rereads before sending.
      expect(prepareImageAction("full-frame", selectionImageActionContext(true))?.commands)
        .toEqual([expect.objectContaining({ imageId: id, body: { type: "full", source: `https://api.example.test/images/${id}` } })]);
      releaseLabelObservation(operation);
      const denied = target(id);
      denied.overlay!.actions = []; denied.overlay!.resource!.links = [];
      publish(denied);
      for (const action of ["download", "delete"] as const) {
        expect(describeImageAction(action, selectionImageActionContext(true)).pending).toBeUndefined();
        expect(prepareImageAction(action, selectionImageActionContext(true))).toBeUndefined();
      }
    } finally { resetImageFreshnessForTests(); useSearchStore.setState(search, true); useSelectionStore.setState(selection, true); vi.unstubAllEnvs(); }
  });
  it("blocks full-frame preparation under an incoming mandatory ratio without blocking defaults", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) });
    try {
      applyLegacyCropParams(new URLSearchParams("defaultCropType=video"));
      expect(prepareImageAction("full-frame", context(target("ready")))).toBeDefined();
      applyLegacyCropParams(new URLSearchParams("cropType=video"));
      expect(prepareImageAction("full-frame", context(target("ready")))).toBeUndefined();
      expect(describeImageAction("full-frame", context(target("ready"))).reason).toContain("requested crop ratio");
    } finally { vi.unstubAllGlobals(); }
  });

  it("only prepares a full frame when editing is allowed in API mode", () => {
    const ready = context(target("ready"));
    expect(prepareImageAction("full-frame", ready)).toBeDefined();
    expect(describeImageAction("full-frame", { ...ready, fullFrameBusy: true }).reason).toBe("Full frame crops are still saving");
    expect(prepareImageAction("full-frame", { ...ready, api: false })).toBeUndefined();
    session.editing = false;
    expect(describeImageAction("full-frame", ready).reason).toBe("Editing is disabled");
    expect(prepareImageAction("full-frame", ready)).toBeUndefined();
  });

  it("uses refreshed resident crop information while retaining off-buffer selection metadata", () => {
    const selection = useSelectionStore.getState();
    const search = useSearchStore.getState();
    const enrichment = useEnrichmentStore.getState();
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    try {
      const cached = target("selected");
      const fresh = target("selected");
      fresh.image!.exports = [{ specification: { type: "full" } }];
      stampImageRead(cached.image!, cached.overlay, 1, "lean");
      stampImageRead(fresh.image!, fresh.overlay, 2, "lean");
      attachEnrichment(cached.image!, cached.overlay!);
      attachEnrichment(fresh.image!, fresh.overlay!);
      _resetMetadataCache();
      useSelectionStore.getState().metadataCache.set("selected", cached.image!);
      useSelectionStore.setState({ selectedIds: new Set(["selected"]), pendingFetchIds: new Set(), isRangeWalking: false });
      useSearchStore.setState({ results: [fresh.image!], imagePositions: new Map([["selected", 0]]), bufferOffset: 0 });
      useEnrichmentStore.setState({ data: new Map([["selected", fresh.overlay!]]) });
      expect(describeImageAction("full-frame", selectionImageActionContext(true)).reason).toBe("Already has a full frame");
      const offscreen = target("offscreen");
      stampImageRead(offscreen.image!, offscreen.overlay, 1, "lean");
      attachEnrichment(offscreen.image!, offscreen.overlay!);
      useSelectionStore.getState().metadataCache.set("offscreen", offscreen.image!);
      useSelectionStore.setState({ selectedIds: new Set(["selected", "offscreen"]) });
      expect(prepareImageAction("full-frame", selectionImageActionContext(true))?.eligibleIds).toEqual(["offscreen"]);
    } finally {
      useSelectionStore.setState(selection, true);
      useSearchStore.setState(search, true);
      useEnrichmentStore.setState(enrichment, true);
      vi.unstubAllEnvs();
    }
  });

  it("skips existing full frames and denied images while capturing the complete selection", () => {
    const existing = target("existing");
    existing.image!.exports = [{ specification: { type: "full" } }];
    const covering = target("covering");
    covering.image!.exports = [{ specification: { type: "crop", bounds: { x: 0, y: 0, width: 1200, height: 800 } } }];
    const denied = target("denied");
    denied.overlay!.resource!.links = [];
    const invalid = target("invalid");
    invalid.overlay!.valid = false;
    const ready = target("ready");
    const targets = context(existing, covering, denied, invalid, ready);
    const prepared = prepareImageAction("full-frame", targets)!;
    expect(prepared.targetIds).toEqual(["existing", "covering", "denied", "invalid", "ready"]);
    expect(prepared.eligibleIds).toEqual(["ready"]);
    expect(prepared.skipped).toEqual([
      { id: "existing", reason: "Already has a full frame" }, { id: "covering", reason: "Already has a full frame" },
      { id: "denied", reason: "Cannot crop" },
      { id: "invalid", reason: "Cannot crop" },
    ]);
    expect(prepared.commands).toEqual([{ imageId: "ready", method: "POST", resource: "crop", body: { type: "full", source: "https://api.example.test/images/ready" } }]);
    ready.overlay!.resource!.uri = "https://changed.example.test/";
    expect(prepared.commands[0].body).toEqual({ type: "full", source: "https://api.example.test/images/ready" });
  });

  it("distinguishes unknown crop information from an image with no full frame", () => {
    const unknown = target("unknown");
    unknown.image!.exports = undefined;
    expect(prepareImageAction("full-frame", context(target("ready"), unknown))).toBeUndefined();
    expect(describeImageAction("full-frame", context(unknown)).reason).toBe("Crop information is not ready");
  });

  it("skips known unavailable full-frame targets instead of blocking ready images", () => {
    const gone = target("gone");
    gone.image!.__availability = "unavailable";
    gone.overlay = undefined;
    gone.pending = true;
    expect(prepareImageAction("full-frame", context(target("ready"), gone))).toMatchObject({
      eligibleIds: ["ready"], skipped: [{ id: "gone", reason: "Image unavailable" }],
    });
  });

  it("uses plain single-image skip wording and retains counts for batches", () => {
    const existing = target("existing");
    existing.image!.exports = [{ specification: { type: "full" } }];
    expect(describeImageAction("full-frame", context(existing)).reason).toBe("Already has a full frame");
    const second = target("second");
    second.image!.exports = [{ specification: { type: "full" } }];
    expect(describeImageAction("full-frame", context(existing, second)).reason).toBe("Already has a full frame (2)");
  });

  it("describes single-image denials without implying an underlying selection", () => {
    const denied = target("denied");
    denied.overlay!.actions = [];
    denied.overlay!.resource!.links = [];
    expect(describeImageAction("delete", context(denied)).reason).toBe("This image cannot be deleted");
    expect(describeImageAction("delete", context(target("ready"), denied)).reason).toBe("Not all selected images can be deleted");
    expect(describeImageAction("download", context(denied)).reason).toBe("This image is not available to download");
    denied.image!.__availability = "deleted";
    expect(describeImageAction("delete", context(denied)).reason).toBe("This image is unavailable or deleted");
    expect(describeImageAction("delete", context(target("ready"), denied)).reason).toBe("One or more selected images are unavailable or deleted");
  });

  it("downloads the images it can and lists the ones it can't, as Kahuna does", () => {
    const denied = target("denied");
    denied.overlay!.resource!.links = [];
    const gone = target("gone");
    gone.image!.__availability = "deleted";
    const mixed = describeImageAction("download", context(target("a"), denied, gone, target("b")));
    expect(mixed).toMatchObject({ eligibleIds: ["a", "b"], skipped: [{ id: "denied", reason: "Not available to download" }, { id: "gone", reason: "Image unavailable" }] });
    expect(mixed.reason).toBeUndefined();
    expect(describeImageAction("download", context(denied, gone)).reason).toBe("None of the selected images are available to download");
    expect(downloadItems(context(target("a"), denied, target("b")), ["a", "b"]).map(entry => [entry.id, entry.href, entry.name]))
      .toEqual([["a", "https://api.example.test/images/a/download", "a.jpg"], ["b", "https://api.example.test/images/b/download", "b.jpg"]]);
  });

  it("stops a ZIP that is too big, but never a single image", () => {
    const big = (id: string) => { const entry = target(id); entry.image!.source.size = 3 * 1024 ** 3; return entry; };
    expect(describeImageAction("download", context(big("a"), big("b"))).reason)
      .toBe("Selected images total 6 GB; the limit for one download is 500 MB");
    expect(describeImageAction("download", context(big("a"))).reason).toBeUndefined();
    vi.stubGlobal("showSaveFilePicker", () => undefined);
    expect(describeImageAction("download", context(big("a"), big("b"))).reason).toBe("Selected images total 6 GB; the limit for one download is 4 GB");
    vi.unstubAllGlobals();
  });

  it("rejects cached service authority after session invalidation but still allows Share", () => {
    session.invalidated = true;
    const current = context(target("ready"));
    expect(prepareImageAction("delete", current)).toBeUndefined();
    expect(describeImageAction("library", current).reason).toBe("Reload after signing in again");
    expect(describeImageAction("share", current)).toMatchObject({ eligibleIds: ["ready"] });
    expect(describeImageAction("share", current).reason).toBeUndefined();
  });

  it("matches Library mixed-state behaviour without changing unrelated retention reasons", () => {
    const archived = target("archived");
    archived.image!.userMetadata!.archived = true;
    archived.overlay!.persisted = { value: true, reasons: ["archived"] };
    const kept = target("kept");
    kept.overlay!.persisted = { value: true, reasons: ["usages"] };
    expect(prepareImageAction("library", context(archived, kept, target("new")))!).toMatchObject({ operation: "archive", eligibleIds: ["kept", "new"] });
    expect(prepareImageAction("library", context(archived, kept))!).toMatchObject({ operation: "unarchive", eligibleIds: ["archived"] });
    expect(describeImageAction("library", context(archived, kept)).libraryIcon).toBe("remove");
    expect(describeImageAction("library", context(kept))).toMatchObject({ label: "Kept in Library", libraryIcon: "locked", eligibleIds: [] });
    expect(describeImageAction("library", context(kept)).reason).toBe("Kept in Library because the image has been used.");
    expect(prepareImageAction("library", { ...context(archived), archive: false })).toBeUndefined();
    const unchanged = Array.from({ length: 100 }, (_, i) => ({ ...archived, id: `archived-${i}` }));
    expect(prepareImageAction("library", context(...unchanged, target("new")))?.eligibleIds).toEqual(["new"]);
  });

  it("allows sharing IDs without image metadata but not while a selection is changing", () => {
    const targets: ImageActionTarget[] = [{ id: "first" }, { id: "second" }];
    expect(describeImageAction("share", context(...targets)).reason).toBeUndefined();
    expect(prepareImageAction("share", context(...targets))).toBeUndefined();
    expect(prepareImageAction("delete", context(...targets))).toBeUndefined();
    expect(describeImageAction("share", { ...context(...targets), pending: true }).reason).toBe("Selection is still changing");
  });
});