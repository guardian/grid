import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const id = "a".repeat(40);
const loaderOrigin = "https://loader.example.test";
const authOrigin = "https://auth.example.test";
const file = Object.assign(new Blob(["fixture bytes"]), { name: "same name.jpg", lastModified: 0 }) as File;
const root = () => Response.json({ links: [{ rel: "loader", href: loaderOrigin }, { rel: "session", href: `${authOrigin}/session` }] });
const loader = () => Response.json({ links: [
  { rel: "prepare", href: `${loaderOrigin}/prepare` }, { rel: "uploadStatus", href: `${loaderOrigin}/uploadStatus/{id}` },
  { rel: "load", href: `${loaderOrigin}/images{?uploadedBy,identifiers,uploadTime,filename}` },
] });
const session = () => Response.json({ data: { user: { permissions: { canUpload: true } } } });
const digest = createHash("sha1").update("fixture bytes").digest("hex");
const storageTarget = new URL("https://kupua-fixture.s3.eu-west-1.amazonaws.com/synthetic/same.jpg");
storageTarget.search = new URLSearchParams({ "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Signature": "synthetic-not-a-signature",
  "X-Amz-Credential": "synthetic-not-a-credential", "X-Amz-Date": "20261114T000000Z", "X-Amz-Expires": "3600" }).toString();
const signedConfig = () => vi.stubGlobal("window", { __KUPUA_CONFIG__: { gridConfig: { upload: { transport: "signed" } } } });
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_USE_MEDIA_API", "true");
  vi.stubEnv("VITE_GRID_LOADER_ORIGIN", loaderOrigin);
  vi.stubEnv("VITE_GRID_AUTH_ORIGIN", authOrigin);
  vi.stubGlobal("localStorage", { getItem: () => "true" });
  vi.stubGlobal("window", { __KUPUA_CONFIG__: { gridConfig: { upload: { transport: "direct" } } } });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Grid upload transport", () => {
  it("retains failed processing detail while redacting signed URLs and credentials", async () => {
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(Response.json({ data: { status: "FAILED", errorMessage:
        `com.drew.imaging.ImageProcessingException: Invalid image at ${storageTarget.href}\nAuthorization: Bearer synthetic-secret\n${JSON.stringify({ Authorization: "Bearer synthetic-quoted-auth", token: "synthetic-quoted-token with spaces", "X-Amz-Credential": "synthetic-quoted-amz" }, null, 2)}` } }));
    vi.stubGlobal("fetch", transport);
    const { observeGridUpload } = await import("./upload-commands");
    const result = await observeGridUpload(id, new AbortController().signal);
    expect(result).toMatchObject({ outcome: "failed", errorMessage: expect.stringContaining("ImageProcessingException") });
    expect(JSON.stringify(result)).not.toMatch(/X-Amz|synthetic-secret|synthetic-quoted|amazonaws/);
  });

  it("bounds a stalled visibility count so other upload observations can continue", async () => {
    const deadline = new AbortController();
    const owner = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    const transport = vi.fn().mockResolvedValueOnce(Response.json({ data: { id } }))
      .mockImplementationOnce((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new DOMException("Synthetic deadline", "AbortError")), { once: true });
      }));
    vi.stubGlobal("fetch", transport);
    const { observeUploadedImage } = await import("./upload-commands");
    const pending = observeUploadedImage(id, owner.signal);
    try {
      await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(2));
      deadline.abort();
      expect(transport.mock.calls[1][1].signal.aborted).toBe(true);
      expect(await pending).toEqual({ outcome: "unavailable" });
    } finally { owner.abort(); await pending; }
  });

  it("keeps a readable image pending until indexed search visibility is confirmed, with uploads disabled", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    const described = () => Response.json({ data: { id, metadata: { description: "Embedded caption" } } });
    const transport = vi.fn().mockResolvedValueOnce(described())
      .mockResolvedValueOnce(Response.json({ total: 0 }))
      .mockResolvedValueOnce(described()).mockResolvedValueOnce(Response.json({ total: 1 }));
    vi.stubGlobal("fetch", transport);
    const { observeUploadedImage } = await import("./upload-commands");
    const signal = new AbortController().signal;
    expect(await observeUploadedImage(id, signal)).toEqual({ outcome: "missing" });
    expect(await observeUploadedImage(id, signal)).toEqual({ outcome: "visible", hasDescription: true });
    expect(transport.mock.calls.map(([url]) => url)).toEqual([`/api/images/${id}`, "/api/images/count", `/api/images/${id}`, "/api/images/count"]);
    expect(JSON.parse(transport.mock.calls[1][1].body)).toEqual({ q: "", ids: [id] });
  });

  it("recognizes a deleted duplicate without waiting for search visibility", async () => {
    const transport = vi.fn().mockResolvedValueOnce(Response.json({ data: { id,
      softDeletedMetadata: { deletedBy: "fixture-uploader", deleteTime: "2026-12-11T12:00:00Z" } } }));
    vi.stubGlobal("fetch", transport);
    const { observeUploadedImage } = await import("./upload-commands");
    expect(await observeUploadedImage(id, new AbortController().signal)).toEqual({ outcome: "deleted-duplicate" });
    expect(transport.mock.calls.map(([url]) => url)).toEqual([`/api/images/${id}`]);
  });

  it.each(["", 42])("keeps the guarded description path for empty or unvalidated descriptions (%s)", async description => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ data: { id, metadata: { description } } }))
      .mockResolvedValueOnce(Response.json({ total: 1 })));
    const { observeUploadedImage } = await import("./upload-commands");
    expect(await observeUploadedImage(id, new AbortController().signal)).toEqual({ outcome: "visible" });
  });

  it("uses discovered hosted targets directly without enabling metadata editing", async () => {
    vi.stubEnv("VITE_HOSTED", "true");
    vi.stubGlobal("window", { __KUPUA_CONFIG__: { mediaApiUri: "https://api.example.test", gridConfig: { upload: { transport: "direct" } } } });
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "kupua-allow-uploads" ? "true" : null });
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(Response.json({ uri: `${loaderOrigin}/uploadStatus/${id}` }, { status: 202 }));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "accepted" });
    expect(transport.mock.calls.map(([url]) => url)).toEqual(["https://api.example.test", `${authOrigin}/session`, `${loaderOrigin}/`, `${loaderOrigin}/images?filename=same+name.jpg`]);
  });

  it("refuses direct ES and missing topology, and admits the configured size boundary without a MIME filter", async () => {
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(Response.json({ uri: `${loaderOrigin}/uploadStatus/${id}` }, { status: 202 }));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    vi.stubEnv("VITE_USE_MEDIA_API", "false");
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "blocked" });
    expect(transport).not.toHaveBeenCalled();
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    vi.stubGlobal("window", { __KUPUA_CONFIG__: { gridConfig: {} } });
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "blocked" });
    vi.stubGlobal("window", { __KUPUA_CONFIG__: { gridConfig: { upload: { transport: "direct", maxFileBytes: file.size - 1 } } } });
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "failed", stage: "preparation" });
    expect(transport.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    vi.stubGlobal("window", { __KUPUA_CONFIG__: { gridConfig: { upload: { transport: "direct", maxFileBytes: file.size } } } });
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "accepted" });
  });

  it.each(["s3", "localstack"])("prepares SHA-1 identity and sends an abortable cookie-free %s PUT with separate QUEUED acknowledgement", async storage => {
    signedConfig();
    const target = storage === "s3" ? storageTarget.href : storageTarget.href.replace(storageTarget.origin, "https://localstack.media.local.dev-gutools.co.uk");
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ [digest]: target }))
      .mockResolvedValueOnce(new Response(null, { status: 200 })).mockResolvedValueOnce(Response.json({ data: { status: "QUEUED" } }));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    const progress = vi.fn();
    const signal = new AbortController().signal;
    const hashes = new Set<string>();
    const isRepeatedHash = (hash: string) => {
      const repeated = hashes.has(hash);
      hashes.add(hash);
      return repeated;
    };
    const result = await submitGridUpload(file, progress, signal, undefined, isRepeatedHash);
    expect(result).toEqual({ outcome: "accepted", stage: "queued", imageId: digest, queued: "acknowledged" });
    expect(transport.mock.calls[4]).toEqual(["/grid-loader/prepare", expect.objectContaining({
      method: "POST", credentials: "include", redirect: "error", body: JSON.stringify({ [digest]: file.name }),
    })]);
    expect(transport.mock.calls[5]).toEqual([target, expect.objectContaining({
      method: "PUT", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", body: file, headers: { "x-amz-meta-media-id": digest },
    })]);
    expect(transport.mock.calls[5][1].signal).toBe(signal);
    expect(transport.mock.calls[6]).toEqual([`/grid-loader/uploadStatus/${digest}`, expect.objectContaining({ method: "POST", body: '{"status":"QUEUED"}' })]);
    expect(JSON.stringify({ result, progress: progress.mock.calls })).not.toContain("X-Amz");
    const renamed = Object.assign(new Blob([file]), { name: "second filename.jpg" }) as File;
    await submitGridUpload(renamed, vi.fn(), signal, undefined, isRepeatedHash);
    expect(transport).toHaveBeenCalledTimes(7);
  });

  it.each(["early", "held", "wrong ID", "deleted", "failed read"])("uses only an exact ordinary match available at PUT dispatch (%s)", async timing => {
    signedConfig();
    const alreadyInGrid = { uploadTime: "2026-12-01T12:00:00Z", uploadedBy: "original-uploader" };
    const match = () => Response.json({ data: { id: timing === "wrong ID" ? id : digest, ...alreadyInGrid,
      ...(timing === "deleted" && { softDeletedMetadata: { deleteTime: alreadyInGrid.uploadTime, deletedBy: "reaper" } }),
    } });
    let releaseLookup!: (response: Response) => void;
    let releasePut!: (response: Response) => void;
    const lookup = vi.fn((_url: string, _init?: RequestInit) => timing === "held"
      ? new Promise<Response>(resolve => { releaseLookup = resolve; })
      : timing === "failed read" ? Promise.reject(new TypeError("fixture offline")) : Promise.resolve(match()));
    const put = vi.fn(() => new Promise<Response>(resolve => { releasePut = resolve; }));
    const bootstrap = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader());
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (url === `/api/images/${digest}`) return lookup(url, init);
      if (url === "/grid-loader/prepare") return Promise.resolve(Response.json({ [digest]: storageTarget.href }));
      if (url === storageTarget.href) return put();
      if (url === `/grid-loader/uploadStatus/${digest}`) return Promise.resolve(new Response());
      return bootstrap();
    }));
    const { submitGridUpload } = await import("./upload-commands");
    const progress = vi.fn();
    const pending = submitGridUpload(file, progress, new AbortController().signal);
    await vi.waitFor(() => expect(put).toHaveBeenCalledOnce());
    expect(progress).toHaveBeenCalledWith("transfer", digest, timing === "early" ? alreadyInGrid : undefined);
    if (timing === "held") releaseLookup(match());
    releasePut(new Response());
    const result = await pending;
    expect(lookup).toHaveBeenCalledExactlyOnceWith(`/api/images/${digest}`, expect.objectContaining({ credentials: "include" }));
    expect(result).toMatchObject({ outcome: "accepted", queued: "acknowledged" });
    expect(Object.hasOwn(result, "duplicateLookupUnavailable")).toBe(timing !== "early");
    expect(progress.mock.calls.filter(([stage]) => stage === "transfer")).toHaveLength(1);
  });

  it.each([
    [404, 404, "missing"], [404, 200, "existing"], [200, 404, "existing"],
    [503, 404, "missing"], [404, 503, "missing"], [404, "invalid", "unknown"], ["reading", 404, "unknown"],
  ] as const)("combines the signed lookup (%s) and recovery baseline (%s) before dispatch", async (first, baseline, expected) => {
    signedConfig();
    const existing = { uploadTime: "2026-12-01T12:00:00Z", uploadedBy: "original-uploader" };
    const read = (status: number | "invalid" | "reading") => status === "reading" ? new Response(new ReadableStream())
      : status === 200 ? Response.json({ data: { id: digest, ...existing } })
      : status === "invalid" ? Response.json({}) : new Response(null, { status });
    const recovery = { shouldCheck: () => true, dispatched: vi.fn(), settled: vi.fn() };
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(read(first))
      .mockResolvedValueOnce(Response.json({ [digest]: storageTarget.href }))
      .mockResolvedValueOnce(read(baseline))
      .mockResolvedValueOnce(new Response(null, { status: 200 })).mockImplementationOnce(async () => {
        expect(recovery.settled).toHaveBeenCalledTimes(1);
        return Response.json({ data: { status: "QUEUED" } });
      });
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    const progress = vi.fn();
    const result = await submitGridUpload(file, progress, new AbortController().signal, recovery);
    expect(result).toMatchObject({ outcome: "accepted", queued: "acknowledged" });
    expect(progress).toHaveBeenCalledWith("transfer", digest, expected === "existing" ? existing : undefined);
    expect(!!result.duplicateLookupUnavailable).toBe(expected === "unknown");
    expect(transport.mock.calls[5][0]).toBe(`/api/images/${digest}`);
    expect(recovery.dispatched.mock.calls).toEqual(baseline === 404 && expected === "missing" ? [[digest]] : []);
  });

  it.each([
    ["prepare", 503, "uncertain", "preparation", undefined, 0, 0],
    ["put", 403, "failed", "transfer", undefined, 1, 0],
    ["put", 503, "uncertain", "transfer", undefined, 1, 0],
    ["queued", 400, "accepted", "queued", "rejected", 1, 1],
  ] as const)("keeps %s HTTP %s distinct without replay", async (failing, status, outcome, stage, queued, puts, queuedWrites) => {
    signedConfig();
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(failing === "prepare" ? new Response(null, { status }) : Response.json({ [digest]: storageTarget.href }))
      .mockResolvedValueOnce(new Response(null, { status: failing === "put" ? status : 200 }))
      .mockResolvedValueOnce(new Response(null, { status: failing === "queued" ? status : 200 }));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome, stage, ...(queued ? { queued } : {}) });
    expect(transport.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(puts);
    expect(transport.mock.calls.filter(([url, init]) => String(url).includes("uploadStatus") && init?.method === "POST")).toHaveLength(queuedWrites);
  });

  it("rechecks session invalidation after prepare and never dispatches or replays the signed PUT", async () => {
    signedConfig();
    let release!: (response: Response) => void;
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    const pending = submitGridUpload(file, vi.fn(), new AbortController().signal);
    await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(5));
    (await import("./grid-api-instance")).invalidateGridSession();
    release(Response.json({ [digest]: storageTarget.href }));
    expect(await pending).toMatchObject({ outcome: "blocked", stage: "transfer" });
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "blocked" });
    expect(transport).toHaveBeenCalledTimes(5);
  });

  it("rejects foreign storage capabilities without sending bytes or exposing their contents", async () => {
    signedConfig();
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ [digest]: "https://foreign.example.test/secret-fixture-value" }));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    const result = await submitGridUpload(file, vi.fn(), new AbortController().signal);
    expect(result).toMatchObject({ outcome: "failed", stage: "preparation" });
    expect(JSON.stringify(result)).not.toContain("secret-fixture-value");
    expect(transport.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
  });

  it("retains a lost direct-load acknowledgement as uncertain without replaying bytes", async () => {
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockRejectedValueOnce(new TypeError("synthetic-lost-response"));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "uncertain", stage: "transfer" });
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it("blocks every mutation without upload opt-in, even when editing is enabled", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "kupua-allow-editing" ? "true" : null });
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    expect(await submitGridUpload(file, vi.fn(), new AbortController().signal)).toMatchObject({ outcome: "blocked" });
    expect(transport).not.toHaveBeenCalled();
  });

  it("loads octet-stream with the encoded filename independently of editing admission", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "kupua-allow-uploads" ? "true" : null });
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(loader())
      .mockResolvedValueOnce(Response.json({ uri: `${loaderOrigin}/uploadStatus/${id}` }, { status: 202 }));
    vi.stubGlobal("fetch", transport);
    const { submitGridUpload } = await import("./upload-commands");
    const signal = new AbortController().signal;
    expect(await submitGridUpload(file, vi.fn(), signal)).toMatchObject({ outcome: "accepted", imageId: id });
    expect(transport).toHaveBeenLastCalledWith("/grid-loader/images?filename=same+name.jpg", expect.objectContaining({
      method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" }, credentials: "include", redirect: "error",
    }));
    expect(transport.mock.calls[3][1].signal).toBe(signal);
  });
});