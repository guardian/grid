import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiGetByIds } from "@/dal/grid-api-search-adapter";
import type { ImageData } from "@/dal/grid-api/types";
import { attachEnrichment, attachedEnrichment } from "@/stores/enrichment-store";
import { readConfirmations } from "@/lib/confirmation-read";
import { createEditScheduler } from "@/lib/edit-scheduler";
import type { GridCommandResult } from "@/lib/grid-commands";
import { resetImageFreshnessForTests } from "@/lib/image-read-freshness";
import { createEditingCoordination, createMetadataEditorStore } from "@/stores/metadata-editor-store";
import type { Image } from "@/types/image";

function makeCanonicalImage(overrides: Partial<ImageData> = {}): ImageData {
  const id = overrides.id ?? "abc123";
  return {
    id,
    uploadTime: "2024-01-15T10:00:00Z",
    uploadedBy: "fixture-uploader",
    uploadInfo: { filename: "fixture.jpg" },
    identifiers: {},
    source: {
      file: "https://example.com/fixture.jpg",
      secureUrl: "https://example.com/preview.jpg",
      mimeType: "image/jpeg",
      dimensions: { width: 800, height: 600 },
    },
    metadata: { credit: "Effective credit", description: "Effective description" },
    originalMetadata: { credit: "Original credit" },
    usageRights: { category: "staff-photographer" },
    originalUsageRights: {},
    exports: [],
    usages: { uri: `/usages/media/${id}`, data: [] },
    leases: { uri: `/leases/media/${id}`, data: { leases: [] } },
    collections: [],
    userMetadata: {
      uri: `/metadata/${id}`,
      data: {
        archived: { uri: `/metadata/${id}/archived`, data: false },
        labels: {
          uri: `/metadata/${id}/labels`,
          data: [
            { uri: `/metadata/${id}/labels/Priority`, data: "Priority" },
            { uri: `/metadata/${id}/labels/Photo%20desk`, data: "Photo desk" },
          ],
        },
        metadata: {
          uri: `/metadata/${id}/metadata`,
          data: { description: "User edit", keywords: [] },
        },
        usageRights: {
          uri: `/metadata/${id}/usage-rights`,
          data: { category: "agency", restrictions: "" },
        },
        photoshoot: {
          uri: `/metadata/${id}/photoshoot`,
          data: { title: "Synthetic shoot" },
        },
        lastModified: "2026-09-17T10:00:00Z",
      },
    },
    cost: "free",
    valid: true,
    invalidReasons: {},
    persisted: { value: false, reasons: [] },
    syndicationStatus: "unsuitable",
    fromIndex: "fixture-index",
    embedding: null,
    ...overrides,
  };
}

const resource = { links: [{ rel: "edits", href: "https://metadata.example.test/metadata/first" }] };
const observedImage = (imageId = "first", label = "news"): Image => ({
  id: imageId, uploadTime: "2026-11-01T00:00:00Z", uploadedBy: "fixture",
  source: { mimeType: "image/jpeg", dimensions: { width: 400, height: 300 } },
  metadata: {}, userMetadata: { labels: [label], lastModified: "2026-11-06T00:00:00Z" },
});

describe("Label startup strategies", () => {
  beforeEach(() => { resetImageFreshnessForTests(); vi.stubEnv("VITE_USE_MEDIA_API", "true"); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it.each(["complete", "last unavailable", "read failed", "stopped", "membership changed"] as const)("compares ten-target label startup read strategies with %s", async scenario => {
    vi.useFakeTimers();
    const ids = Array.from({ length: 10 }, (_, index) => `startup-${index}`);
    const last = ids.at(-1);
    const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
    const run = async (strategy: "grouped" | "by-id" | "overlap" | "unchecked overlap" | "cached selection") => {
      resetImageFreshnessForTests();
      const owningReads = new Map<string, Promise<{ present: boolean; revision: number }>>();
      const membership = new Set([ids[0]]);
      let revision = 0, discarded = 0, stopped = false;
      const readOwning = async (id: string) => {
        const snapshot = { present: membership.has(id), revision };
        await delay(40);
        return snapshot;
      };
      const sent: string[] = [];
      let admittedImages = false;
      let preflightDone = false;
      let firstWriteMs: number | undefined;
      let imageReads = 0;
      const start = Date.now();
      const image = (id: string) => observedImage(id, membership.has(id) ? "news" : "prior");
      const selection = ids.map(image);
      const readImages = async (requested: string[], signal: AbortSignal) => {
        if (admittedImages) return requested.map(image);
        admittedImages = true;
        if (strategy === "cached selection") {
          preflightDone = true;
          return selection.filter(entry => requested.includes(entry.id));
        }
        const readers = {
          grouped: async (targets: string[]) => {
            imageReads++;
            await delay(100);
            if (scenario === "read failed") throw new Error("fixture read failure");
            return targets.filter(id => scenario !== "last unavailable" || id !== last).map(image);
          },
          byId: async (id: string) => {
            imageReads++;
            await delay(30);
            if (id === last && scenario === "read failed") throw new Error("fixture read failure");
            return id === last && scenario === "last unavailable" ? undefined : image(id);
          },
        };
        const result = await readConfirmations(requested, signal, readers, { byId: strategy !== "grouped",
          onImages: strategy.endsWith("overlap") ? images => {
            if (!stopped) for (const entry of images) owningReads.set(entry.id, readOwning(entry.id));
          } : undefined });
        if (result.errors.length) throw result.errors[0];
        preflightDone = true;
        return result.images;
      };
      const execute = async (command: { imageId: string }): Promise<GridCommandResult> => {
        let snapshot = await (owningReads.get(command.imageId) ?? readOwning(command.imageId));
        if (strategy === "overlap" && snapshot.revision !== revision) {
          discarded++;
          snapshot = await readOwning(command.imageId);
        }
        expect(preflightDone).toBe(true);
        if (snapshot.present) return { outcome: "unchanged" };
        firstWriteMs ??= Date.now() - start;
        sent.push(command.imageId);
        membership.add(command.imageId);
        return { outcome: "acknowledged" };
      };
      const editor = createMetadataEditorStore(execute, { readImages, publishImages: vi.fn() }, createEditingCoordination());
      try {
        const id = editor.getState().submit({ fieldId: "labels", action: "add", value: ["news"], targetIds: ids })!;
        if (scenario === "stopped" || scenario === "membership changed") {
          await vi.advanceTimersByTimeAsync(40);
          if (scenario === "stopped") { stopped = true; editor.getState().stop(id); }
          else { membership.delete(ids[0]); revision++; }
        }
        await vi.runAllTimersAsync();
        const receipt = editor.getState().saves.get(id);
        return { sent, firstWriteMs, imageReads, earlyOwningReads: owningReads.size, discarded, present: membership.size,
          receipt: { state: receipt?.state, skipped: receipt?.excluded,
            items: receipt?.items.map(item => [item.imageId, item.state, item.result?.outcome]) } };
      } finally { editor.getState().dispose(); }
    };
    try {
      const grouped = await run("grouped"), byId = await run("by-id"), overlap = await run("overlap");
      for (const candidate of [byId, overlap]) {
        expect(candidate.sent.sort()).toEqual([...grouped.sent].sort());
        expect(candidate.receipt).toEqual(grouped.receipt);
        expect(candidate.imageReads).toBe(10);
      }
      expect(grouped.imageReads).toBe(1);
      expect(overlap.earlyOwningReads).toBe(scenario === "stopped" ? 6 : scenario === "complete" || scenario === "membership changed" ? 10 : 9);
      if (scenario === "complete") {
        expect(grouped.sent.sort()).toEqual(ids.slice(1).sort());
        expect(grouped.present).toBe(10);
        expect(overlap.firstWriteMs!).toBeLessThan(byId.firstWriteMs!);
      } else if (scenario === "membership changed") {
        expect(grouped.sent.sort()).toEqual([...ids].sort());
        expect(overlap.discarded).toBeGreaterThan(0);
        const unchecked = await run("unchecked overlap");
        expect(unchecked.sent).not.toContain(ids[0]);
        expect(unchecked.present).toBe(9);
      } else {
        expect(grouped.sent).toEqual([]);
        if (scenario === "last unavailable") {
          const cached = await run("cached selection");
          expect(cached.imageReads).toBe(0);
          expect(cached.sent).toContain(last);
        }
      }
    } finally { vi.useRealTimers(); }
  });

  it.each([
    { size: 10, missingPosition: 0, expectedWrites: 9 },
    { size: 101, missingPosition: 100, expectedWrites: 0 },
    { size: 101, missingPosition: 101, expectedWrites: 99 },
  ])("compares reduced label preflight at $size targets with missing position $missingPosition", async ({ size, missingPosition, expectedWrites }) => {
    vi.useFakeTimers();
    const ids = Array.from({ length: size }, (_, index) => `reduced-${index + 1}`);
    const run = async (reduced: boolean) => {
      resetImageFreshnessForTests();
      const checked = new Set<string>();
      const present = new Set([ids[0]]);
      const writes: string[] = [];
      const groups: number[] = [];
      const fullImage = (id: string) => observedImage(id, present.has(id) ? "news" : "prior");
      const publishImages = vi.fn<(images: Image[]) => void>();
      const readImages = async (requested: string[]) => {
        const preflight = requested.some(id => !checked.has(id));
        if (preflight) {
          groups.push(requested.length);
          requested.forEach(id => checked.add(id));
        }
        return requested.filter(id => id !== ids[missingPosition - 1]).map(id => {
          const full = fullImage(id);
          const { metadata, userMetadata, usageRights, lastModified, leases, collections, softDeletedMetadata } = full;
          const image = reduced && preflight
            ? { id, metadata, userMetadata, usageRights, lastModified, leases, collections, softDeletedMetadata } as Image
            : full;
          attachEnrichment(image, { resource });
          return image;
        });
      };
      const execute = async (command: { imageId: string }): Promise<GridCommandResult> => {
        if (present.has(command.imageId)) return { outcome: "unchanged" };
        writes.push(command.imageId);
        present.add(command.imageId);
        return { outcome: "acknowledged" };
      };
      const editor = createMetadataEditorStore(execute, { readImages, publishImages }, createEditingCoordination());
      try {
        const id = editor.getState().submit({ fieldId: "labels", action: "add", value: ["news"], targetIds: ids })!;
        await vi.runAllTimersAsync();
        const receipt = editor.getState().saves.get(id);
        expect(receipt?.state).toBe("finished");
        const published = publishImages.mock.calls.flatMap(([images]) => images);
        if (expectedWrites) expect(published.length).toBeGreaterThan(0);
        expect(published.every(image => !!image.source)).toBe(true);
        return { writes: writes.sort(), groups, excluded: receipt?.excluded, settled: receipt?.settled,
          items: receipt?.items.map(item => [item.imageId, item.state, item.result?.outcome]) };
      } finally { editor.getState().dispose(); }
    };
    try {
      const baseline = await run(false);
      expect(await run(true)).toEqual(baseline);
      expect(baseline.writes).toEqual(ids.slice(1, expectedWrites + 1).sort());
      expect(baseline.groups).toEqual(size === 10 ? [10] : missingPosition === 100 ? [100] : [100, 1]);
    } finally { vi.useRealTimers(); }
  });
});

it("distinguishes a permit held by an owning read from a write in flight", async () => {
  const scheduler = createEditScheduler({ permits: 2, reserved: 1 });
  const read = Promise.withResolvers<void>();
  const write = Promise.withResolvers<void>();
  const firstStarted = vi.fn();
  const firstWrite = vi.fn();
  const secondStarted = vi.fn();
  const action = scheduler.submit({ priority: "bulk", items: [
    { imageId: "first", async run() {
      firstStarted();
      await read.promise;
      firstWrite();
      await write.promise;
      return "done";
    } },
    { imageId: "second", async run() { secondStarted(); return "done"; } },
  ] });
  try {
    await Promise.resolve();
    expect(firstStarted).toHaveBeenCalledOnce();
    expect(firstWrite).not.toHaveBeenCalled();
    expect(secondStarted).not.toHaveBeenCalled();
    read.resolve();
    await Promise.resolve();
    expect(firstWrite).toHaveBeenCalledOnce();
    expect(secondStarted).not.toHaveBeenCalled();
  } finally {
    read.resolve();
    write.resolve();
    await action.done;
  }
  expect(secondStarted).toHaveBeenCalledOnce();
});

describe("Prerequisite reads outside write permits", () => {
  it("overlaps bounded reads with writes without letting a same-image successor pass", async () => {
    vi.useFakeTimers();
    try {
      const run = async (split: boolean) => {
        const scheduler = createEditScheduler({ permits: 2, reserved: 1 });
        const events: string[] = [];
        let reads = 0, writes = 0, peakReads = 0, peakWrites = 0;
        const started = Date.now();
        const membership = new Set<string>();
        const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
        const action = scheduler.submit({ priority: "bulk", family: "labels", concurrency: 2,
          items: ["first", "other", "first"].map((imageId, index) => ({ imageId, async run(context) {
            // This control has two admitted commands and at most two prerequisite reads.
            if (split) context.release();
            peakReads = Math.max(peakReads, ++reads);
            await pause(40);
            reads--;
            const present = membership.has(imageId);
            events.push(`read:${index}:${present}`);
            if (split && !await context.reacquire()) return "stopped" as const;
            if (context.stopRequested()) return "stopped" as const;
            if (present) return "done" as const;
            peakWrites = Math.max(peakWrites, ++writes);
            await pause(80);
            writes--;
            membership.add(imageId);
            events.push(`ack:${index}`);
            return "done" as const;
          } })),
        });
        await vi.runAllTimersAsync();
        await action.done;
        return { duration: Date.now() - started, events, peakReads, peakWrites };
      };
      const baseline = await run(false), candidate = await run(true);
      expect(candidate.duration).toBeLessThan(baseline.duration);
      expect(candidate.peakReads).toBe(2);
      expect(candidate.peakWrites).toBe(baseline.peakWrites);
      for (const arm of [baseline, candidate]) {
        expect(arm.events.filter(event => event.startsWith("ack:")).sort()).toEqual(["ack:0", "ack:1"]);
        expect(arm.events.indexOf("read:2:true")).toBeGreaterThan(arm.events.indexOf("ack:0"));
      }
    } finally { vi.useRealTimers(); }
  });

  it.each(["stop", "session halt", "newer evidence"] as const)("does not send after %s while awaiting a write permit", async invalidation => {
    const scheduler = createEditScheduler({ permits: 2, reserved: 1 });
    const read = Promise.withResolvers<void>();
    const occupy = Promise.withResolvers<void>();
    const queued = Promise.withResolvers<void>();
    const sent = vi.fn();
    let revision = 0;
    const action = scheduler.submit({ priority: "bulk", items: [
      { imageId: "target", async run(context) {
        context.release();
        await read.promise;
        const observed = revision;
        const permit = context.reacquire();
        queued.resolve();
        if (!await permit || context.stopRequested() || observed !== revision) return "stopped";
        sent();
        return "done";
      } },
      { imageId: "occupier", async run() { await occupy.promise; return "done"; } },
    ] });
    try {
      read.resolve();
      await queued.promise;
      expect(sent).not.toHaveBeenCalled();
      if (invalidation === "stop") action.stop(["target"]);
      else if (invalidation === "session halt") scheduler.halt();
      else revision++;
    } finally {
      occupy.resolve();
      await action.done;
    }
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("Owning snapshot across a write-permit wait", () => {
  it("can suppress a needed add if an already-read membership snapshot is reused", async () => {
    vi.resetModules();
    const metadataOrigin = "https://metadata.example.test";
    const authOrigin = "https://auth.example.test";
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    vi.stubEnv("VITE_GRID_METADATA_ORIGIN", metadataOrigin);
    vi.stubEnv("VITE_GRID_AUTH_ORIGIN", authOrigin);
    vi.stubGlobal("localStorage", { getItem: () => "true" });
    const source = "/grid-metadata/metadata/fixture";
    const captured = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let present = true, hold = true;
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return Response.json({ links: [{ rel: "edits", href: metadataOrigin }, { rel: "session", href: `${authOrigin}/session` }] });
      if (url === "/grid-auth/session") return Response.json({ data: { user: { permissions: {} } } });
      if (url === source) {
        const snapshot = present;
        if (hold) { captured.resolve(); await release.promise; }
        return Response.json({ data: { labels: { uri: `${metadataOrigin}/metadata/fixture/labels`,
          data: snapshot ? [{ uri: `${metadataOrigin}/metadata/fixture/labels/news`, data: "news" }] : [] } } });
      }
      if (url === `${source}/labels` && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ data: ["news"] });
        present = true;
        return Response.json({});
      }
      throw new Error("Unexpected fixture request");
    });
    vi.stubGlobal("fetch", transport);
    try {
      const { executeGridCommand } = await import("@/lib/grid-commands");
      const command = { operation: "add-labels", imageId: "fixture", resource: { links: [] }, labels: ["news"] };
      const pending = executeGridCommand(command);
      await Promise.race([captured.promise, pending.then(result => { throw new Error(`No owning read: ${result.outcome}`); })]);
      present = false;
      release.resolve();
      expect(await pending).toMatchObject({ outcome: "unchanged" });
      expect(present).toBe(false);
      hold = false;
      expect(await executeGridCommand(command)).toMatchObject({ outcome: "acknowledged" });
      expect(present).toBe(true);
      expect(transport.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    } finally {
      release.resolve();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

describe("Search Description preflight evidence", () => {
  const metadataOrigin = "https://metadata.example.test";
  const authOrigin = "https://auth.example.test";
  const command = {
    operation: "add-labels",
    imageId: "fixture",
    resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/fixture` }] },
    labels: ["fixture label"],
  };
  const root = () => Response.json({ links: [{ rel: "edits", href: metadataOrigin }, { rel: "session", href: `${authOrigin}/session` }] });
  const session = () => Response.json({ data: { user: { permissions: {} } } });
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    vi.stubGlobal("localStorage", { getItem: () => "true" });
    vi.stubEnv("VITE_GRID_METADATA_ORIGIN", metadataOrigin);
    vi.stubEnv("VITE_GRID_AUTH_ORIGIN", authOrigin);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it.each([
    ["full", "allowed"], ["reduced", "allowed"],
    ["full", "withdrawn"], ["reduced", "withdrawn"],
  ] as const)("preserves Search Description behavior with %s preflight and %s grant", async (shape, grant) => {
    const { executeGridCommand } = await import("@/lib/grid-commands");
    const { createEditingCoordination, createMetadataEditorStore } = await import("@/stores/metadata-editor-store");
    const { attachEnrichment } = await import("@/stores/enrichment-store");
    const { acceptImageRead, captureImageRead, stampImageRead, watchQueuedLabelTargets } = await import("@/lib/image-read-freshness");
    const imageId = command.imageId;
    const source = "/grid-metadata/metadata/fixture";
    const selected = { description: "Old caption", credit: "Old credit" };
    const owningBefore = { ...selected, credit: "Newer credit" };
    let owning = owningBefore;
    let written = false;
    const display = { uploadTime: "", uploadedBy: "fixture",
      source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
    const imageFrom = (metadata: typeof selected, lastModified: string) => ({
      id: imageId, metadata, userMetadata: { metadata, lastModified }, ...display,
    });
    const releaseTarget = watchQueuedLabelTargets([imageId])!;
    const selectedImage = imageFrom(selected, "2026-12-07T00:00:01Z");
    const selectedOverlay = { resource: command.resource };
    attachEnrichment(selectedImage, selectedOverlay);
    stampImageRead(selectedImage, selectedOverlay, captureImageRead(), "lean");
    expect(acceptImageRead(selectedImage)).toBe(selectedImage);

    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: imageId, originalMetadata: {} }, links: command.resource.links });
      if (url === source && !init?.method) {
        return Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`, data: owning } } });
      }
      if (url === `${source}/metadata` && init?.method === "PUT") {
        owning = JSON.parse(String(init.body)).data;
        written = true;
        return Response.json({ data: owning });
      }
      throw new Error("Unexpected fixture request");
    });
    vi.stubGlobal("fetch", transport);
    const publishImages = vi.fn();
    const editor = createMetadataEditorStore(executeGridCommand, { readImages: async () => {
      const full = imageFrom(owning, written ? "2026-12-07T00:00:03Z" : "2026-12-07T00:00:02Z");
      const image = shape === "reduced" && !written
        ? { id: full.id, metadata: full.metadata, userMetadata: full.userMetadata } as typeof full
        : full;
      const overlay = { resource: { links: grant === "allowed" ? command.resource.links : [] } };
      attachEnrichment(image, overlay);
      stampImageRead(image, overlay, captureImageRead(), "lean");
      return [image];
    }, publishImages }, createEditingCoordination());
    try {
      const id = editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "New caption", targetIds: [imageId] })!;
      await vi.waitFor(() => expect(editor.getState().saves.get(id)?.state).toBe("finished"));
      const receipt = editor.getState().saves.get(id);
      const puts = transport.mock.calls.filter(([, init]) => init?.method === "PUT");
      if (grant === "withdrawn") {
        expect(puts).toEqual([]);
        expect(receipt?.excluded).toBe(1);
        expect(owning).toEqual(owningBefore);
      } else {
        expect(puts).toHaveLength(1);
        expect(owning).toEqual({ description: "New caption", credit: "Newer credit" });
        expect(receipt?.items[0]).toMatchObject({ imageId, observation: "observed", result: { outcome: "acknowledged" } });
        expect(publishImages).toHaveBeenCalledWith([expect.objectContaining(display)]);
      }
    } finally { editor.getState().dispose(); releaseTarget(); }
  });
});

describe("Mapped edit evidence", () => {
  afterEach(() => vi.unstubAllGlobals());

  const optimised = "https://imgops.example.test/a/abc123?sig=1{&w,h,q}&r=0";
  const optimisedPng = "https://imgops.example.test/png/abc123?sig=2{&w,h,q}&r=0";
  const links = [
    { rel: "optimised", href: optimised },
    { rel: "optimisedPng", href: optimisedPng },
    { rel: "usages", href: "https://usages.example.test/usages/media/abc123" },
  ];
  const respond = (body: unknown) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }));

  it("distinguishes trimming display fields from substituting raw edit evidence", async () => {
    const baseline = makeCanonicalImage();
    const normalizedRights = { category: "publisher-photography", legacyCategory: "staff-photographer", creator: "Fixture" };
    const data = { ...baseline, usageRights: normalizedRights };
    const evidence = { id: data.id, metadata: data.metadata, userMetadata: data.userMetadata, usageRights: data.usageRights };
    const edit = { rel: "edits", href: "https://metadata.example.test/metadata/abc123" };
    const read = async (body: unknown, advertisedLinks = [edit]) => {
      respond({ data: [{ data: body, links: advertisedLinks }] });
      const [image] = await apiGetByIds([data.id]);
      return { projection: JSON.stringify([image.metadata, image.userMetadata, image.usageRights]),
        edits: attachedEnrichment(image)?.resource?.links };
    };

    const full = await read(data, [edit, ...links]);
    expect(full.edits).toEqual([edit]);
    expect(await read(evidence)).toEqual(full);
    expect((await read({ ...evidence, usageRights: baseline.usageRights })).projection).not.toBe(full.projection);
    expect((await read({ ...evidence, usageRights: { creator: "Fixture", ...normalizedRights } })).projection).not.toBe(full.projection);
    const missingEdits = { ...evidence, userMetadata: undefined };
    expect(await read(missingEdits, [])).toEqual(await read({ ...data, userMetadata: undefined }, links));
    expect((await read(missingEdits, [])).projection).not.toBe(full.projection);
    expect(await read(evidence, [])).toEqual({ projection: full.projection, edits: [] });
  });
});
