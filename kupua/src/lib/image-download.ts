import { makeZip } from "client-zip";
import type { Image } from "@/types/image";
import { DOWNLOAD_CONCURRENCY, DOWNLOAD_ZIP_IN_MEMORY_LIMIT_BYTES, DOWNLOAD_ZIP_STREAMED_LIMIT_BYTES } from "@/constants/tuning";
import { LOCAL_MEDIA_API_BASE_URL, LOCAL_MEDIA_API_ORIGIN, mediaApiUrl } from "@/dal/grid-api/proxy-target";
import { apiGetImage } from "@/dal/grid-api-search-adapter";
import { gridConfig } from "./grid-config";
import { getGridSessionIdentity } from "./grid-api-instance";
import { hasNewerImageCopy, publishImages, tagStandalonePublication } from "./image-publication";
import { addToast, useToastStore } from "@/stores/toast-store";
import { useSelectionStore } from "@/stores/selection-store";

export interface DownloadItem { id: string; href: string; name: string; bytes: number }
type Skipped = readonly { id: string; reason: string }[];
type Failure = { id: string; reason: string };

export interface ZipSink {
  /** Consumes the whole ZIP. */
  write(stream: ReadableStream<Uint8Array>): Promise<void>;
  /** Throws away whatever was written so far. */
  abort(): Promise<void>;
}

const MB = 1024 ** 2;
const GB = 1024 ** 3;

/** Kahuna's name for an image inside a ZIP; the server's Content-Disposition gives a single download the same one. */
export function zipEntryName(image: Image): string {
  const extension = image.source.mimeType === "image/png" ? "png" : image.source.mimeType === "image/tiff" ? "tif" : "jpg";
  // An upload's filename is user data: keep path separators out of the archive entry.
  const filename = image.uploadInfo?.filename?.replace(/[\\/]+/g, "_");
  return filename ? `${filename.replace(/\.[a-zA-Z]{3,4}$/, "")} (${image.id}).${extension}` : `${image.id}.${extension}`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= GB) return `${Number((bytes / GB).toFixed(1))} GB`;
  return `${Math.max(1, Math.round(bytes / MB))} MB`;
}

const canStreamToFile = () => typeof (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker === "function";

/** Total image size one ZIP may hold: bounded by memory unless the browser can stream it to a file. */
export function downloadZipLimit(): number {
  return canStreamToFile() ? DOWNLOAD_ZIP_STREAMED_LIMIT_BYTES : DOWNLOAD_ZIP_IN_MEMORY_LIMIT_BYTES;
}

/** The download link as a URL this page may send credentials to, or undefined for any other address. */
export function resolveDownloadUrl(href: string): string | undefined {
  let url: URL;
  try { url = new URL(href, window.location.origin); } catch { return undefined; }
  const base = mediaApiUrl("");
  const local = base === LOCAL_MEDIA_API_BASE_URL;
  const origin = local ? LOCAL_MEDIA_API_ORIGIN : new URL(base).origin;
  if (url.origin === origin) return `${local ? base : origin}${url.pathname}${url.search}`;
  return local && url.origin === window.location.origin && url.pathname.startsWith(`${LOCAL_MEDIA_API_BASE_URL}/`) ? `${url.pathname}${url.search}` : undefined;
}

function triggerBrowserDownload(url: string, { filename, newTab }: { filename?: string; newTab?: boolean } = {}) {
  const link = document.createElement("a");
  link.href = url;
  if (filename !== undefined) link.download = filename;
  // A reply that is not an attachment (e.g. the image vanished) must not replace this page.
  if (newTab) link.target = "_blank";
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

const isDismissal = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
class NothingToZip extends Error {}
const failureReason = (error: unknown) => error instanceof TypeError ? "Network error" : error instanceof Error ? error.message : "Unknown error";

interface BuildDeps {
  fetchItem: (item: DownloadItem, signal: AbortSignal) => Promise<Response>;
  openSink: (name: string) => Promise<ZipSink>;
  concurrency?: number;
}

/** Year-first, zero-padded local time, so sorting by name in Finder is chronological; no colons, which Finder shows as slashes. */
export function zipFilename(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `grid-images-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}-${p(now.getMinutes())}-${p(now.getSeconds())}.zip`;
}

/** Streams the images into one stored (uncompressed) ZIP; an image that cannot be fetched is left out and reported. */
export async function buildZip(items: readonly DownloadItem[], deps: BuildDeps, zipName = zipFilename()) {
  const saved: string[] = [];
  const failed: Failure[] = [];
  let sink: ZipSink;
  try { sink = await deps.openSink(zipName); }
  catch (error) {
    if (isDismissal(error)) return { cancelled: true as const, saved, failed };
    throw error;
  }
  const controller = new AbortController();
  const concurrency = deps.concurrency ?? DOWNLOAD_CONCURRENCY;
  type Outcome = { item: DownloadItem; response?: Response; reason?: string };
  const fetchOne = async (item: DownloadItem): Promise<Outcome> => {
    try {
      const response = await deps.fetchItem(item, controller.signal);
      if (response.ok) return { item, response };
      void response.body?.cancel().catch(() => {});
      return { item, reason: `HTTP ${response.status}` };
    } catch (error) { return { item, reason: failureReason(error) }; }
  };
  async function* entries() {
    // One body is being written while the others wait, so prefetch one fewer than the limit.
    const ahead = Math.max(1, concurrency - 1);
    const pending: Promise<Outcome>[] = [];
    let next = 0;
    const launch = () => { while (pending.length < ahead && next < items.length) pending.push(fetchOne(items[next++])); };
    launch();
    while (pending.length) {
      const { item, response, reason } = await pending.shift()!;
      launch();
      if (!response) { failed.push({ id: item.id, reason: reason! }); continue; }
      saved.push(item.id);
      yield { input: response, name: item.name, lastModified: new Date() };
    }
    // Failing here discards the file instead of committing an empty ZIP.
    if (!saved.length) throw new NothingToZip();
  }
  try { await sink.write(makeZip(entries())); }
  catch (error) {
    controller.abort();
    await sink.abort().catch(() => {});
    if (error instanceof NothingToZip) return { saved, failed };
    throw error;
  }
  controller.abort();
  return { saved, failed };
}

type FilePickerWindow = { showSaveFilePicker(options: unknown): Promise<{ createWritable(): Promise<WritableStream<Uint8Array> & { abort(): Promise<void> }> }> };

/** Streams to a file the user picks (Chromium): memory stays flat. Must be called straight from the click. */
async function openFileSink(name: string): Promise<ZipSink> {
  const handle = await (window as unknown as FilePickerWindow).showSaveFilePicker({
    suggestedName: name, types: [{ description: "ZIP archive", accept: { "application/zip": [".zip"] } }] });
  const writable = await handle.createWritable();
  return { write: stream => stream.pipeTo(writable), abort: () => writable.abort() };
}

/** Holds the finished ZIP in memory, then hands it to the browser's normal download. */
async function openMemorySink(name: string): Promise<ZipSink> {
  return {
    async write(stream) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      const reader = stream.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        // Sizes the server didn't report can't be checked up front, so stop here rather than exhaust memory.
        if (total > DOWNLOAD_ZIP_IN_MEMORY_LIMIT_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error(`the ZIP grew beyond ${formatBytes(DOWNLOAD_ZIP_IN_MEMORY_LIMIT_BYTES)}, the most this browser can build`);
        }
        chunks.push(value);
      }
      const url = URL.createObjectURL(new Blob(chunks as BlobPart[], { type: "application/zip" }));
      triggerBrowserDownload(url, { filename: name });
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    async abort() {},
  };
}

const openSink = (name: string) => canStreamToFile() ? openFileSink(name) : openMemorySink(name);

const fetchDownload = (item: DownloadItem, signal: AbortSignal) => {
  const url = resolveDownloadUrl(item.href);
  if (!url) throw new Error("Unsupported download address");
  return fetch(url, { credentials: "include", redirect: "error", signal });
};

/** After a download the server records a usage; show it once it is visible, as Kahuna does. */
export async function refreshUsageAfterDownload(imageId: string) {
  if (!gridConfig["image.record.download"] || import.meta.env.VITE_USE_MEDIA_API !== "true") return;
  // Taken before the identity lookup: the server may record the usage while we wait for it.
  const since = Date.now();
  const me = await getGridSessionIdentity();
  if (!me) return;
  for (const wait of [1000, 2000, 4000, 8000]) {
    await new Promise(resolve => setTimeout(resolve, wait));
    try {
      const result = await apiGetImage(imageId, AbortSignal.timeout(5000));
      if (result?.image.usages?.some(usage => usage.platform === "download" && usage.downloadUsageMetadata?.downloadedBy === me
        && Date.parse(usage.dateAdded ?? "") > since)) {
        if (!hasNewerImageCopy(result.image)) publishImages([tagStandalonePublication(result)!]);
        return;
      }
    } catch { /* The usage list is a courtesy refresh; the download itself is unaffected. */ }
  }
}

export interface StartDownloadDeps {
  openSink: (name: string) => Promise<ZipSink>;
  fetchItem: (item: DownloadItem, signal: AbortSignal) => Promise<Response>;
  navigate: (url: string) => void;
  refreshUsage: (imageId: string) => void;
}

const defaultDeps: StartDownloadDeps = { openSink, fetchItem: fetchDownload, navigate: url => triggerBrowserDownload(url, { newTab: true }), refreshUsage: id => { void refreshUsageAfterDownload(id); } };

let zipRunning = false;

/**
 * One image downloads directly, so the server names the file; several become one ZIP.
 * Call from the click handler: the save dialog needs the user's activation.
 */
export async function startDownload(items: readonly DownloadItem[], skipped: Skipped, deps: StartDownloadDeps = defaultDeps): Promise<void> {
  if (!items.length) return;
  if (items.length === 1) {
    const url = resolveDownloadUrl(items[0].href);
    if (!url) { addToast({ category: "error", message: "This image's download address is not supported." }); return; }
    deps.refreshUsage(items[0].id);
    deps.navigate(url);
    reportLeftOut(skipped.map(entry => entry.id), [], items.length + skipped.length);
    return;
  }
  if (zipRunning) { addToast({ category: "information", message: "A ZIP download is already in progress." }); return; }
  zipRunning = true;
  try { await downloadAsZip(items, skipped, deps); } finally { zipRunning = false; }
}

async function downloadAsZip(items: readonly DownloadItem[], skipped: Skipped, deps: StartDownloadDeps): Promise<void> {
  const total = items.length + skipped.length;
  let outcome: Awaited<ReturnType<typeof buildZip>>;
  const progress = addToast({ category: "information", message: `Downloading ${items.length} images as a ZIP…`, lifespan: "session" });
  try { outcome = await buildZip(items, { fetchItem: deps.fetchItem, openSink: deps.openSink }); }
  catch (error) {
    useToastStore.getState().dismiss(progress);
    addToast({ category: "error", message: `Download failed and no ZIP was saved: ${error instanceof Error ? error.message : "unknown error"}`, lifespan: "session" });
    return;
  }
  useToastStore.getState().dismiss(progress);
  if (outcome.cancelled) { addToast({ category: "information", message: "Download cancelled; no ZIP was saved." }); return; }
  if (!outcome.saved.length) { addToast({ category: "error", message: `None of the ${total} images could be downloaded.`, lifespan: "session" }); return; }
  reportLeftOut(skipped.map(entry => entry.id), outcome.failed.map(entry => entry.id), total);
}

/** Names how many images were not downloaded and offers to select exactly those. */
function reportLeftOut(skippedIds: readonly string[], failedIds: readonly string[], total: number) {
  const left = [...skippedIds, ...failedIds];
  if (!left.length) return;
  const reasons = [skippedIds.length && `${skippedIds.length} not available to download`, failedIds.length && `${failedIds.length} failed`].filter(Boolean).join(", ");
  addToast({ category: "warning", message: `${left.length} of ${total} images weren't downloaded (${reasons}).`, lifespan: "session",
    action: { label: `Select the ${left.length}`, run: () => { const selection = useSelectionStore.getState(); selection.clear(); selection.add(left); } } });
}
