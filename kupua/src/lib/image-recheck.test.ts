import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImageByIdResult, ImageDataSource } from "@/dal/types";
import type { Image, Lease } from "@/types/image";
import { recheckImages } from "./image-recheck";
import { ownStandalonePublication } from "./image-publication";
import { acceptObservedImages, admitLabelObservation, captureImageRead, isIndexedImageRead, recordLabelOutcome, releaseLabelObservation, resetImageFreshnessForTests, resolveImageOverlay, stampImageRead } from "./image-read-freshness";
import { attachedEnrichment, attachEnrichment } from "@/stores/enrichment-store";
import { _resetMetadataCache, useSelectionStore } from "@/stores/selection-store";
import { useSearchStore } from "@/stores/search-store";

const search = useSearchStore.getState();
const selection = useSelectionStore.getState();
let release: (() => void) | undefined;
afterEach(() => {
  release?.();
  release = undefined;
  resetImageFreshnessForTests();
  _resetMetadataCache();
  useSearchStore.setState(search, true);
  useSelectionStore.setState(selection, true);
});

const lease: Lease = { id: "00000000-0000-4000-8000-000000000001", access: "deny-syndication" };
const image = (id: string, leases: Image["leases"] = { leases: [] }): Image => ({ id, uploadTime: "", uploadedBy: "", metadata: {},
  source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } }, userMetadata: { lastModified: "2026-12-01T00:00:00Z" }, leases });
const overlay = (id: string) => ({ actions: [{ name: "add-lease", method: "POST" as const, href: "https://leases.example.test/leases" }],
  resource: { links: [{ rel: "edits", href: `https://metadata.example.test/metadata/${id}` }] } });
const options = { timeoutMs: 5000 };

describe("recheckImages", () => {
  it("keeps standalone Detail's permissions when its copy outranks a read of another user's lease removal", async () => {
    let shown = image("standalone", { leases: [lease], lastModified: "2026-12-02T00:00:00Z" });
    const operation = admitLabelObservation([shown.id]) as number;
    const granted = overlay(shown.id);
    stampImageRead(shown, granted, captureImageRead(), "full");
    attachEnrichment(shown, granted);
    expect(acceptObservedImages([shown], operation, () => true)).toEqual([shown]);
    recordLabelOutcome(operation, shown.id, "acknowledged");
    releaseLabelObservation(operation);
    release = ownStandalonePublication({ imageId: shown.id, isCurrent: () => true, current: () => shown,
      publish: next => { shown = next; }, read: async () => undefined, unavailable: () => {} });
    const permissions = () => {
      const resolved = resolveImageOverlay(shown, attachedEnrichment(shown));
      return [resolved?.actions?.map(action => action.name), resolved?.resource?.links.map(link => link.rel)];
    };
    expect(permissions()).toEqual([["add-lease"], ["edits"]]);

    const fresh = await recheckImages([shown.id], { getById: async () => ({ image: image("standalone"), enrichment: overlay("standalone") }),
      getByIds: vi.fn() }, options);

    expect(fresh?.get("standalone")?.leases?.leases).toEqual([]);
    expect(permissions()).toEqual([["add-lease"], ["edits"]]);
  });

  it("publishes a grouped read to results and selection as an indexed read", async () => {
    const held = [image("first"), image("second")];
    useSearchStore.setState({ results: held, bufferOffset: 0, imagePositions: new Map([["first", 0], ["second", 1]]) });
    useSelectionStore.setState({ selectedIds: new Set(["first", "second"]) });
    for (const copy of held) useSelectionStore.getState().metadataCache.set(copy.id, copy);
    const read = [image("first", { leases: [lease] }), image("second")];

    await recheckImages(["first", "second"], { getById: vi.fn(), getByIds: async () => read }, options);

    expect(useSearchStore.getState().results).toEqual(read);
    expect(useSelectionStore.getState().metadataCache.get("first")).toBe(read[0]);
    expect(isIndexedImageRead(useSearchStore.getState().results[0]!)).toBe(true);
  });

  it("leaves a newer copy in place and still returns what it read", async () => {
    const newer = image("first", { leases: [lease] });
    const read = image("first");
    useSelectionStore.setState({ selectedIds: new Set(["first"]) });
    const getById: ImageDataSource["getById"] = async () => {
      stampImageRead(newer, undefined, captureImageRead(), "full");
      useSelectionStore.getState().metadataCache.set("first", newer);
      return { image: read };
    };

    const fresh = await recheckImages(["first"], { getById, getByIds: vi.fn() }, options);

    expect(fresh?.get("first")).toBe(read);
    expect(useSelectionStore.getState().metadataCache.get("first")).toBe(newer);
  });

  it("publishes nothing and returns undefined once aborted or timed out", async () => {
    const held = image("first");
    useSelectionStore.setState({ selectedIds: new Set(["first"]) });
    useSelectionStore.getState().metadataCache.set("first", held);
    // Answers only after giving up, as a source that had already received its response would.
    const late: ImageDataSource["getById"] = (_id, signal) => new Promise<ImageByIdResult>(resolve =>
      signal!.addEventListener("abort", () => resolve({ image: image("first", { leases: [lease] }) })));
    const source = { getById: late, getByIds: vi.fn() };
    const controller = new AbortController();
    const aborted = recheckImages(["first"], source, { ...options, signal: controller.signal });
    controller.abort();

    expect(await aborted).toBeUndefined();
    expect(await recheckImages(["first"], source, { timeoutMs: 5 })).toBeUndefined();
    expect(useSelectionStore.getState().metadataCache.get("first")).toBe(held);
  });
});
