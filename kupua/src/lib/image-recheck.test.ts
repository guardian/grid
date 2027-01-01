import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImageByIdResult, ImageDataSource } from "@/dal/types";
import type { Image, Lease } from "@/types/image";
import { recheckImages } from "./image-recheck";
import { ownStandalonePublication, publishImages, recordFailedPictureLink, resetFailedPictureLinksForTests, tagStandalonePublication } from "./image-publication";
import { acceptObservedImages, admitLabelObservation, captureImageRead, getImageReadSequence, isIndexedImageRead, recordLabelOutcome, releaseLabelObservation, resetImageFreshnessForTests, resolveImageOverlay, stampImageRead } from "./image-read-freshness";
import { attachedEnrichment, attachEnrichment, useEnrichmentStore } from "@/stores/enrichment-store";
import { _resetMetadataCache, useSelectionStore } from "@/stores/selection-store";
import { useSearchStore } from "@/stores/search-store";

const search = useSearchStore.getState();
const selection = useSelectionStore.getState();
let release: (() => void) | undefined;
afterEach(() => {
  release?.();
  release = undefined;
  resetFailedPictureLinksForTests();
  resetImageFreshnessForTests();
  useSearchStore.setState(search, true);
  useSelectionStore.setState(selection, true);
  // After the restore, which brings the first cache back.
  _resetMetadataCache();
});

const lease: Lease = { id: "00000000-0000-4000-8000-000000000001", access: "deny-syndication" };
const image = (id: string, leases: Image["leases"] = { leases: [] }): Image => ({ id, uploadTime: "", uploadedBy: "", metadata: {},
  source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } }, userMetadata: { lastModified: "2026-12-01T00:00:00Z" }, leases });
const overlay = (id: string) => ({ actions: [{ name: "add-lease", method: "POST" as const, href: "https://leases.example.test/leases" }],
  resource: { links: [{ rel: "edits", href: `https://metadata.example.test/metadata/${id}` }] } });
const options = { timeoutMs: 5000 };

describe("signed picture links", () => {
  const signed = (signature: string, path = "a/b/first", rotation = 0) => `https://imgops.example.test/${path}?AWSAccessKeyId=k-${signature}&Expires=${signature}`
    + `&Signature=${signature}&x-amz-security-token=t-${signature}{&w,h,q}&r=${rotation}`;
  const thumb = (signature: string) => `https://thumbs.example.test/first?X-Amz-Date=${signature}&X-Amz-Signature=${signature}`;
  const linked = (signature: string, links: Image["__mediaLinks"] = { optimised: signed(signature) }) => ({ ...image("first"), __mediaLinks: links,
    thumbnail: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 }, secureUrl: thumb(signature) } }) as Image;
  const show = (held: Image) => useSearchStore.setState({ results: [held], bufferOffset: 0, imagePositions: new Map([[held.id, 0]]) });
  const shown = () => useSearchStore.getState().results[0]!;

  it("keeps the held links when only the signature differs, with what belongs to the new body", () => {
    show({ ...linked("old"), __aiScore: 7 });
    const next = { ...linked("new"), metadata: { title: "Changed" } };
    const issued = captureImageRead();
    stampImageRead(next, undefined, issued, "full");

    publishImages([{ image: next, enrichment: overlay("first") }]);

    expect(shown()).toMatchObject({ metadata: { title: "Changed" }, __aiScore: 7,
      __mediaLinks: { optimised: signed("old") }, thumbnail: { secureUrl: thumb("old") } });
    expect(getImageReadSequence(shown())).toBe(issued);
    expect(attachedEnrichment(shown())?.resource?.links[0].rel).toBe("edits");
  });

  it.each([
    ["path", { optimised: signed("new", "c/d/first") }],
    ["rotation", { optimised: signed("new", "a/b/first", 90) }],
    ["added link", { optimised: signed("new"), optimisedPng: signed("new", "png/first") }],
    ["removed link", {}],
  ])("takes every new link for a different %s", (_difference, links) => {
    show(linked("old"));
    publishImages([{ image: linked("new", links) }]);
    expect(shown()).toMatchObject({ __mediaLinks: links, thumbnail: { secureUrl: thumb("new") } });
  });

  it("takes the new links once the held picture has failed", () => {
    show(linked("old"));
    publishImages([{ image: linked("new") }]);
    expect(shown().__mediaLinks?.optimised).toBe(signed("old"));
    recordFailedPictureLink(shown());
    publishImages([{ image: linked("new") }]);
    expect(shown()).toMatchObject({ __mediaLinks: { optimised: signed("new") }, thumbnail: { secureUrl: thumb("new") } });
  });

  it("keeps the held thumbnail when the failed picture has no other address to take", () => {
    const fixed = { optimised: "https://imgproxy.example.test/insecure/rs:fit:{w}:{h}/source" };
    show(linked("old", fixed));
    recordFailedPictureLink(shown());
    publishImages([{ image: linked("new", fixed) }]);
    expect(shown().thumbnail?.secureUrl).toBe(thumb("old"));
  });

  it.each([false, true])("keeps standalone ownership and enrichment on the body it replaces to keep links (also in results: %s)", resident => {
    if (resident) show(linked("resident"));
    let copy = linked("old");
    const publish = vi.fn((next: Image) => { copy = next; });
    release = ownStandalonePublication({ imageId: "first", isCurrent: () => true, current: () => copy,
      publish, read: async () => undefined, unavailable: () => {} });
    const result = tagStandalonePublication({ image: linked("new"), enrichment: overlay("first") })!;

    publishImages([result]);

    expect(copy).not.toBe(result.image);
    expect(copy.__mediaLinks?.optimised).toBe(signed("old"));
    expect(attachedEnrichment(copy)?.resource?.links[0].rel).toBe("edits");
    publishImages([{ image: copy }]);
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])("publishes to standalone Detail against its own held links (also in results: %s)", async resident => {
    let copy = linked("standalone");
    if (resident) show({ ...linked("resident"), __aiScore: 7 });
    release = ownStandalonePublication({ imageId: "first", isCurrent: () => true, current: () => copy,
      publish: next => { copy = next; }, read: async () => undefined, unavailable: () => {} });
    const next = { ...linked("new"), metadata: { title: "Changed" } };

    await recheckImages(["first"], { getById: async () => ({ image: next }), getByIds: vi.fn() }, options);

    expect(copy).toMatchObject({ metadata: { title: "Changed" }, __mediaLinks: { optimised: signed("standalone") } });
    if (resident) expect(shown().__mediaLinks?.optimised).toBe(signed("resident"));
  });
});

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

  it("keeps a result's permissions when its copy outranks a read of another user's lease removal", async () => {
    const shown = image("result", { leases: [lease], lastModified: "2026-12-02T00:00:00Z" });
    const operation = admitLabelObservation([shown.id]) as number;
    const granted = overlay(shown.id);
    stampImageRead(shown, granted, captureImageRead(), "full");
    useEnrichmentStore.getState().upsertEnrichment(new Map([[shown.id, granted]]));
    useSearchStore.setState({ results: [shown], bufferOffset: 0, imagePositions: new Map([[shown.id, 0]]) });
    expect(acceptObservedImages([shown], operation, () => true)).toEqual([shown]);
    recordLabelOutcome(operation, shown.id, "acknowledged");
    releaseLabelObservation(operation);
    const permissions = () => {
      const held = useSearchStore.getState().results[0]!;
      const resolved = resolveImageOverlay(held, useEnrichmentStore.getState().data.get(held.id));
      return [resolved?.actions?.map(action => action.name), resolved?.resource?.links.map(link => link.rel)];
    };
    expect(permissions()).toEqual([["add-lease"], ["edits"]]);

    await recheckImages([shown.id], { getById: async () => ({ image: image("result"), enrichment: overlay("result") }),
      getByIds: vi.fn() }, options);

    expect(useSearchStore.getState().results[0]).toBe(shown);
    expect(permissions()).toEqual([["add-lease"], ["edits"]]);
  });

  it.each(["2026-12-02T00:00:00Z", undefined])("leaves a Search copy that landed during the read, and its actions (read modified: %s)", async lastModified => {
    const edited = { ...image("result"), lastModified: "2026-12-01T00:00:00Z" };
    const operation = admitLabelObservation([edited.id]) as number;
    const granted = overlay(edited.id);
    stampImageRead(edited, granted, captureImageRead(), "full");
    useEnrichmentStore.getState().upsertEnrichment(new Map([[edited.id, granted]]));
    const show = (held: Image) => useSearchStore.setState({ results: [held], bufferOffset: 0, imagePositions: new Map([[held.id, 0]]) });
    show(edited);
    expect(acceptObservedImages([edited], operation)).toEqual([edited]);
    recordLabelOutcome(operation, edited.id, "acknowledged");
    releaseLabelObservation(operation);
    const changedElsewhere = { ...edited, userMetadata: { lastModified: "2026-12-02T00:00:00Z" }, lastModified };
    const lagging = { ...edited };
    const getById: ImageDataSource["getById"] = async () => {
      // A Search hit brings its own permissions, which then count as the latest.
      const own = overlay("result");
      stampImageRead(lagging, own, captureImageRead(), "lean");
      attachEnrichment(lagging, own);
      useEnrichmentStore.getState().upsertEnrichment(new Map([[lagging.id, own]]));
      show(lagging);
      return { image: changedElsewhere, enrichment: overlay("result") };
    };

    await recheckImages([edited.id], { getById, getByIds: vi.fn() }, options);

    const held = useSearchStore.getState().results[0]!;
    expect(held).toBe(lagging);
    const resolved = resolveImageOverlay(held, useEnrichmentStore.getState().data.get(held.id), attachedEnrichment(held));
    expect(resolved?.actions?.map(action => action.name)).toEqual(["add-lease"]);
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

  it.each([
    ["only the selection read it since", false, false],
    ["only the selection read it since, with a fence", false, true],
    ["Search brought a newer copy too", true, false],
  ])("passes the selection's copy to the results when %s", async (_case, searchToo, fenced) => {
    const held = image("first");
    const show = (copy: Image) => useSearchStore.setState({ results: [copy], bufferOffset: 0, imagePositions: new Map([["first", 0]]) });
    show(held);
    if (fenced) admitLabelObservation([held.id]);
    useSelectionStore.setState({ selectedIds: new Set(["first"]) });
    useSelectionStore.getState().metadataCache.set("first", held);
    const hit = image("first");
    // Search brings its own permissions.
    const found = { ...overlay("first"), actions: [{ name: "delete-lease", method: "DELETE" as const, href: "https://leases.example.test/leases" }] };
    const selected = image("first", { leases: [lease] });
    const getById: ImageDataSource["getById"] = async () => {
      if (searchToo) {
        stampImageRead(hit, found, captureImageRead(), "lean");
        attachEnrichment(hit, found);
        useEnrichmentStore.getState().upsertEnrichment(new Map([["first", found]]));
        show(hit);
      }
      const own = overlay("first");
      stampImageRead(selected, own, captureImageRead(), "lean");
      attachEnrichment(selected, own);
      useSelectionStore.getState().metadataCache.set("first", selected);
      return { image: image("first"), enrichment: overlay("first") };
    };

    await recheckImages(["first"], { getById, getByIds: vi.fn() }, options);

    const shown = useSearchStore.getState().results[0]!;
    if (searchToo) {
      expect(shown).toBe(hit);
      const resolved = resolveImageOverlay(shown, useEnrichmentStore.getState().data.get("first"), attachedEnrichment(shown));
      expect(resolved?.actions?.map(action => action.name)).toEqual(["delete-lease"]);
      expect(useEnrichmentStore.getState().data.get("first")?.actions?.map(action => action.name)).toEqual(["delete-lease"]);
    } else {
      expect(shown.leases?.leases).toEqual([lease]);
      expect(attachedEnrichment(shown)?.actions?.map(action => action.name)).toEqual(["add-lease"]);
    }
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
