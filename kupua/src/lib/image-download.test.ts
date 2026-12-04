// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/stores/toast-store";
import { useSelectionStore } from "@/stores/selection-store";
import { activityIssues } from "./activity-issues";
import type { Image } from "@/types/image";
import { apiGetImage } from "@/dal/grid-api-search-adapter";
import { gridConfig } from "./grid-config";
import { publishImages } from "./image-publication";
import { buildZip, formatBytes, openSink, refreshUsageAfterDownload, resolveDownloadUrl, startDownload, zipEntryName, zipFilename, type DownloadItem, type ZipSink } from "./image-download";

describe("zipFilename", () => {
  it("sorts by name in time order, across digit-width boundaries", () => {
    const names = [new Date(2026, 10, 30, 14, 5, 9), new Date(2026, 9, 1, 9, 0, 0), new Date(2026, 10, 30, 9, 59, 59)].map(d => zipFilename(d));
    expect(names[0]).toBe("grid-images-2026-11-30 14-05-09.zip");
    expect([...names].sort()).toEqual([names[1], names[2], names[0]]);
  });
});

vi.mock("@/dal/grid-api-search-adapter", async importOriginal => ({ ...await importOriginal<typeof import("@/dal/grid-api-search-adapter")>(), apiGetImage: vi.fn() }));
vi.mock("./grid-api-instance", async importOriginal => ({ ...await importOriginal<typeof import("./grid-api-instance")>(), getGridSessionIdentity: async () => "me@example.test" }));
vi.mock("@/constants/tuning", async importOriginal => ({ ...await importOriginal<typeof import("@/constants/tuning")>(), DOWNLOAD_ZIP_LIMIT_BYTES: 100 }));
vi.mock("./image-publication", () => ({ hasNewerImageCopy: () => false, publishImages: vi.fn(), tagStandalonePublication: (result: unknown) => result }));

const image = (id: string, mimeType: string, filename?: string) => ({ id, source: { mimeType }, uploadInfo: filename ? { filename } : {} }) as unknown as Image;

const item = (id: string, bytes = 3): DownloadItem => ({ id, href: `https://api.media.local.dev-gutools.co.uk/images/${id}/download`, name: `${id} name.jpg`, bytes });

function memorySink() {
  const sink = { chunks: [] as Uint8Array[], aborted: false, text: () => Buffer.concat(sink.chunks).toString("latin1"),
    async write(stream: ReadableStream<Uint8Array>) { const reader = stream.getReader(); for (;;) { const { done, value } = await reader.read(); if (done) return; sink.chunks.push(value); } },
    async abort() { sink.aborted = true; } };
  return sink satisfies ZipSink;
}

afterEach(() => { activityIssues.setState({ entries: new Map(), imageIds: new Set() }); useToastStore.getState()._clearAll(); useSelectionStore.setState({ selectedIds: new Set() }); vi.unstubAllGlobals(); });

describe("zipEntryName", () => {
  it("names files like Kahuna: basename (id).ext, with its extension rules", () => {
    expect(zipEntryName(image("abc", "image/png", "Sunset.png"))).toBe("Sunset (abc).png");
    expect(zipEntryName(image("abc", "image/tiff", "scan.tiff"))).toBe("scan (abc).tif");
    expect(zipEntryName(image("abc", "image/jpeg", "holiday.JPEG"))).toBe("holiday (abc).jpg");
    expect(zipEntryName(image("abc", "image/gif", "no-dot"))).toBe("no-dot (abc).jpg");
    expect(zipEntryName(image("abc", "image/jpeg"))).toBe("abc.jpg");
    expect(zipEntryName(image("abc", "image/jpeg", "../../etc/evil\\name.png"))).toBe(".._.._etc_evil_name (abc).jpg");
  });
});

describe("download sizes", () => {
  it("formats bytes for the limit message", () => {
    expect(formatBytes(650 * 1024 ** 2)).toBe("650 MB");
    expect(formatBytes(2.3 * 1024 ** 3)).toBe("2.3 GB");
  });
});

describe("resolveDownloadUrl", () => {
  it("goes through the local proxy for the media-api origin and refuses anything else", () => {
    expect(resolveDownloadUrl("https://api.media.local.dev-gutools.co.uk/images/x/download")).toBe("/api/images/x/download");
    expect(resolveDownloadUrl("https://evil.example.test/images/x/download")).toBeUndefined();
    expect(resolveDownloadUrl("not a url")).toBeUndefined();
    expect(resolveDownloadUrl(`${window.location.origin}/api/images/x/download`)).toBe("/api/images/x/download");
    expect(resolveDownloadUrl("https://api.media.local.dev-gutools.co.uk.evil.example/images/x/download")).toBeUndefined();
  });
});

describe("buildZip", () => {
  const respond = (body: string, status = 200) => new Response(body, { status });

  it("stores every readable image under its name and reports the ones that failed, without stopping", async () => {
    const sink = memorySink();
    const fetchItem = vi.fn(async (entry: DownloadItem) =>
      entry.id === "denied" ? respond("no", 403) : entry.id === "down" ? Promise.reject(new TypeError("offline")) : respond(`bytes-of-${entry.id}`));
    const result = await buildZip([item("a"), item("denied"), item("down"), item("b")], { fetchItem, openSink: async () => sink, concurrency: 2 });
    expect(result).toEqual({ saved: ["a", "b"], failed: [{ id: "denied", reason: "HTTP 403" }, { id: "down", reason: "Network error" }] });
    expect(sink.text()).toContain("a name.jpg");
    expect(sink.text()).toContain("bytes-of-b");
    expect(sink.text()).not.toContain("denied name.jpg");
  });

  it("keeps the configured number of images in flight, counting the one being written", async () => {
    let open = 0, peak = 0;
    const fetchItem = async () => { peak = Math.max(peak, ++open); await new Promise(resolve => setTimeout(resolve, 5)); open--; return respond("x"); };
    await buildZip(["1", "2", "3", "4", "5", "6"].map(id => item(id)), { fetchItem, openSink: async () => memorySink(), concurrency: 3 });
    expect(peak).toBe(2);
  });

  it("cancels the body of an image the server refused", async () => {
    const cancel = vi.fn();
    const refused = new Response(new ReadableStream({ cancel }), { status: 403 });
    await buildZip([item("a"), item("b")], { fetchItem: async entry => entry.id === "a" ? refused : respond("ok"), openSink: async () => memorySink() });
    expect(cancel).toHaveBeenCalled();
  });

  it("commits nothing when no image could be fetched", async () => {
    const sink = memorySink();
    const result = await buildZip([item("a"), item("b")], { fetchItem: async () => respond("no", 403), openSink: async () => sink });
    expect(result.saved).toEqual([]);
    expect(sink.aborted).toBe(true);
  });

  it("discards the file when a body fails after some of it was written", async () => {
    const sink = memorySink();
    let sent = false;
    const broken = new Response(new ReadableStream({ pull(controller) { if (sent) controller.error(new Error("connection reset")); else { sent = true; controller.enqueue(new TextEncoder().encode("partial")); } } }));
    await expect(buildZip([item("a")], { fetchItem: async () => broken, openSink: async () => sink })).rejects.toThrow("connection reset");
    expect(sink.aborted).toBe(true);
  });
});

describe("openSink", () => {
  it("refuses a ZIP that outgrows the limit and saves nothing", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL });
    let signal: AbortSignal | undefined;
    try {
      await expect(buildZip([item("a")], { fetchItem: async (_entry, s) => { signal = s; return new Response("x".repeat(500)); }, openSink }))
        .rejects.toThrow("grew beyond");
      expect(signal!.aborted).toBe(true);
      expect(createObjectURL).not.toHaveBeenCalled();
    } finally { delete (URL as { createObjectURL?: unknown }).createObjectURL; }
  });
});

describe("refreshUsageAfterDownload", () => {
  it("shows the new download usage once it is visible, ignoring anyone else's", async () => {
    vi.useFakeTimers();
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    (gridConfig as Record<string, unknown>)["image.record.download"] = true;
    const usage = (by: string, dateAdded: string) => ({ platform: "download", dateAdded, downloadUsageMetadata: { downloadedBy: by } });
    const later = new Date(Date.now() + 60_000).toISOString();
    vi.mocked(apiGetImage)
      .mockResolvedValueOnce({ image: { id: "x", usages: [] } } as never)
      .mockResolvedValueOnce({ image: { id: "x", usages: [usage("other@example.test", later)] } } as never)
      .mockResolvedValueOnce({ image: { id: "x", usages: [usage("me@example.test", later)] } } as never);
    try {
      const done = refreshUsageAfterDownload("x");
      await vi.advanceTimersByTimeAsync(20_000);
      await done;
      expect(apiGetImage).toHaveBeenCalledTimes(3);
      expect(publishImages).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); vi.unstubAllEnvs(); (gridConfig as Record<string, unknown>)["image.record.download"] = false; vi.mocked(apiGetImage).mockReset(); }
  });
});

describe("startDownload", () => {
  const toasts = () => useToastStore.getState().queue;
  const deps = (over: Partial<Parameters<typeof startDownload>[2]> = {}) => ({
    openSink: async () => memorySink(), fetchItem: async (entry: DownloadItem) => new Response(`bytes-of-${entry.id}`),
    navigate: vi.fn(), refreshUsage: vi.fn(), ...over });

  it("downloads a single image without a ZIP, so the server names it", async () => {
    const d = deps();
    await startDownload([item("only")], [], d);
    expect(d.navigate).toHaveBeenCalledExactlyOnceWith("/api/images/only/download");
    expect(d.refreshUsage).toHaveBeenCalledExactlyOnceWith("only");
    expect(toasts()).toHaveLength(0);
  });

  it("still reports the skipped ones when only one image of a mixed selection can be downloaded", async () => {
    const d = deps();
    await startDownload([item("only")], [{ id: "x", reason: "n" }, { id: "y", reason: "n" }], d);
    expect(d.navigate).toHaveBeenCalledOnce();
    const [toast] = toasts();
    expect(toast.message).toBe("2 of 3 images weren't downloaded (2 not available to download).");
    toast.action!.run();
    expect([...useSelectionStore.getState().selectedIds].sort()).toEqual(["x", "y"]);
  });

  it("opens a single image's download in its own tab, so a failed reply cannot replace the app", async () => {
    const clicked: HTMLAnchorElement[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this); });
    try {
      await startDownload([item("only")], []);
      expect(clicked).toHaveLength(1);
      expect([clicked[0].getAttribute("href"), clicked[0].target]).toEqual(["/api/images/only/download", "_blank"]);
    } finally { click.mockRestore(); }
  });

  it("refuses a second ZIP while one is still being built", async () => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const first = startDownload([item("a"), item("b")], [], deps({ openSink: async () => { await held; return memorySink(); } }));
    await startDownload([item("c"), item("d")], [], deps());
    expect(toasts().some(toast => toast.message === "A ZIP download is already in progress.")).toBe(true);
    release();
    await first;
  });

  it("says nothing when every image was saved", async () => {
    await startDownload([item("a"), item("b")], [], deps());
    expect(toasts()).toHaveLength(0);
    expect(activityIssues.getState().entries.size).toBe(0);
  });

  it("warns with the number left out and offers to select exactly those images", async () => {
    await startDownload([item("a"), item("down"), item("b")], [{ id: "skipped", reason: "x" }],
      deps({ fetchItem: async entry => entry.id === "down" ? Promise.reject(new TypeError("offline")) : new Response("ok") }));
    const [toast] = toasts();
    expect(toast).toMatchObject({ category: "warning", message: "2 of 4 images weren't downloaded (1 not available to download, 1 failed).", lifespan: "session" });
    toast.action!.run();
    expect([...useSelectionStore.getState().selectedIds].sort()).toEqual(["down", "skipped"]);
    expect([...activityIssues.getState().entries.values()]).toMatchObject([{ plane: "download", kind: "left-out", outcomeClass: "partial", imageIds: ["skipped", "down"] }]);
  });

  it("explains when a transfer breaks", async () => {
    const broken = new Response(new ReadableStream({ pull(controller) { controller.error(new Error("connection reset")); } }));
    await startDownload([item("a"), item("b")], [], deps({ fetchItem: async () => broken }));
    expect(toasts().at(-1)).toMatchObject({ category: "error", message: "Download failed and no ZIP was saved: connection reset" });
    expect([...activityIssues.getState().entries.values()]).toMatchObject([{ kind: "zip-failed", outcomeClass: "failed", imageIds: ["a", "b"] }]);
  });

  it("reports when nothing could be downloaded", async () => {
    await startDownload([item("a"), item("b")], [], deps({ fetchItem: async () => new Response("no", { status: 403 }) }));
    expect(toasts().at(-1)).toMatchObject({ category: "error", message: "None of the 2 images could be downloaded." });
  });
});
