import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
const edits = (uri = `${metadataOrigin}/metadata/fixture/labels`) => Response.json({ data: { labels: { uri, data: [] } } });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_USE_MEDIA_API", "true");
  vi.stubGlobal("localStorage", { getItem: () => "true" });
  vi.stubEnv("VITE_GRID_METADATA_ORIGIN", metadataOrigin);
  vi.stubEnv("VITE_GRID_AUTH_ORIGIN", authOrigin);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Grid command admission", () => {
  it.each([true, false])("sends soft Delete only with fresh image authority (%s)", async allowed => {
    const uri = "https://api.media.local.dev-gutools.co.uk/images/fixture";
    const transport = vi.fn(async (url: string, options?: RequestInit) => {
      expect(url).toBe("/api/images/fixture");
      if (options?.method === "DELETE") return new Response(null, { status: 202 });
      return Response.json({ uri, data: { id: "fixture" }, actions: allowed ? [{ name: "delete", href: uri, method: "DELETE" }] : [] });
    });
    vi.stubGlobal("fetch", transport);
    const { executeImageLifecycle } = await import("./grid-commands");
    expect(await executeImageLifecycle("delete", "fixture")).toMatchObject({ outcome: allowed ? "acknowledged" : "blocked" });
    expect(transport.mock.calls.filter(([, options]) => options?.method === "DELETE")).toHaveLength(allowed ? 1 : 0);
  });

  it("does not observe an older generation of the acknowledged crop", async () => {
    const receipt = { id: "0_0_1200_800", date: "2026-11-26T12:34:56.123Z" };
    const rendition = { mimeType: "image/jpeg", file: "https://assets.example.test/output.jpg",
      dimensions: { width: 1200, height: 800 } };
    const image = (date: string, assets: typeof rendition[]) => Response.json({ data: { id: "fixture", valid: true,
      exports: [{ id: receipt.id, date, assets }] }, links: [{ rel: "crops", href: "https://cropper.example.test/crops/fixture" }] });
    const transport = vi.fn()
      .mockResolvedValueOnce(image("2026-11-26T12:30:00.000Z", [rendition]))
      .mockResolvedValueOnce(image(receipt.date, []))
      .mockResolvedValueOnce(image(receipt.date, [rendition]));
    vi.stubGlobal("fetch", transport);
    const commands = await import("./grid-commands");
    const result = await commands.observeSavedCrop("fixture", receipt, [0, 0, 0]);
    expect(result?.image.exports?.[0]).toMatchObject({ ...receipt, assets: [rendition] });
    expect(transport.mock.calls.map(([url]) => url)).toEqual(Array(3).fill("/api/images/fixture"));
  });

  it.each([
    ["stored", "acknowledged", 1], ["revoked", "blocked", 0], ["already full", "unchanged", 0],
    ["outcome lost", "unknown", 1], ["rejected", "rejected", 1],
    ["oriented rectangle", "acknowledged", 1], ["outside oriented bounds", "blocked", 0],
    ["wrong ratio", "blocked", 0], ["wrong receipt", "unknown", 1], ["expired", "blocked", 0],
    ["discovery denied", "blocked", 0], ["discovery throttled", "blocked", 0], ["sending mark refused", "blocked", 0],
  ] as const)("uses fresh crop authority and never replays a POST: %s", async (scenario, outcome, posts) => {
    const cropper = "https://cropper.media.local.dev-gutools.co.uk";
    const source = "https://api.media.local.dev-gutools.co.uk/images/fixture";
    const rectangle = ["oriented rectangle", "outside oriented bounds", "wrong ratio"].some(value => value === scenario);
    const request = rectangle ? { type: "crop", source, x: 100, y: 600, width: 500,
      height: scenario === "outside oriented bounds" ? 601 : 600, aspectRatio: "5:6" } : { type: "full", source };
    const date = "2026-11-26T12:34:56.123Z";
    if (scenario === "wrong ratio") {
      const values = new Map<string, string>();
      vi.stubGlobal("sessionStorage", { getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) });
      const { applyLegacyCropParams } = await import("./crop/crop-options");
      applyLegacyCropParams(new URLSearchParams("cropType=video"));
    }
    const transport = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === "/api") return Response.json({ links: [{ rel: "cropper", href: cropper }] });
      if (url === "/api/images/fixture" && scenario === "expired") return new Response(null, { status: 401 });
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", valid: true,
        exports: scenario === "already full" ? [{ specification: { type: "full" } }] : [],
        source: { dimensions: { width: 1200, height: 800 }, ...(rectangle && { orientedDimensions: { width: 800, height: 1200 } }) } },
        links: scenario === "revoked" ? [] : [{ rel: "crops", href: `${cropper}/crops/fixture` }] });
      if (url === "/grid-local-cropper/" && scenario === "discovery throttled") return new Response(null, { status: 429 });
      if (url === "/grid-local-cropper/") return scenario === "discovery denied" ? new Response(null, { status: 403 })
        : Response.json({ links: [{ rel: "crop", href: `${cropper}/crops` }] });
      if (url !== "/grid-local-cropper/crops" || options?.method !== "POST") throw new Error("Unexpected crop request");
      expect(JSON.parse(String(options.body))).toEqual(request);
      if (scenario === "outcome lost") throw new TypeError("Connection lost after dispatch");
      if (scenario === "rejected") return Response.json({ errorKey: "invalid-crop", errorMessage: "Invalid crop" }, { status: 400 });
      return Response.json({ id: scenario === "wrong receipt" ? "other" : rectangle ? "100_600_500_600" : "0_0_1200_800", date });
    });
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    const result = await executeGridCommand({ operation: "create-crop", imageId: "fixture", request }, undefined, undefined,
      scenario === "sending mark refused" ? { onPost: () => false } : undefined);
    expect(result).toMatchObject({ outcome, ...(outcome === "acknowledged" && { crop: { id: rectangle ? "100_600_500_600" : "0_0_1200_800", date } }),
      ...(scenario === "expired" && { reason: "reload-required" }), ...(scenario === "discovery throttled" && { status: 429 }) });
    expect(transport.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(posts);
  });

  it("preserves a literal catalog label when completing the middle of a comma list", async () => {
    const { pillEntryToken, replacePillToken, parsePillEntry } = await import("./grid-mutation-policy");
    const input = "Sport, Pa, Finals, Sport";
    const token = pillEntryToken(input, 9);
    expect(token.prefix).toBe("Pa");
    const chosen = replacePillToken(input, token, "Paris, France");
    expect(parsePillEntry(chosen.value)).toEqual(["Sport", "Paris, France", "Finals"]);
    expect(pillEntryToken(chosen.value, chosen.caret).prefix).toBe("Paris, France");
  });
  it("admits only the archive flag PUT on the image's exact metadata path", async () => {
    const { isArchiveRequest } = await import("./grid-mutation-policy");
    expect(isArchiveRequest("PUT", "/metadata/fixture/archived")).toBe(true);
    for (const [method, path] of [["DELETE", "/metadata/fixture/archived"], ["PUT", "/metadata/fixture/archived?extra"], ["PUT", "/metadata/%2e%2e/archived"], ["PUT", "/metadata/fixture/archived/child"]]) expect(isArchiveRequest(method, path)).toBe(false);
  });
  it("admits collection pills and additive or empty-source batch copies", async () => {
    const { metadataIntent } = await import("../stores/metadata-editor-store");
    const targets = ["first", "second"];
    for (const action of ["add", "remove"]) expect(metadataIntent("collections", action, "desk/news", targets)).toEqual({ fieldId: "collections", action, value: ["desk/news"], targetIds: targets });
    expect(metadataIntent("collections", "add", ["desk/news"], targets)).toEqual({ fieldId: "collections", action: "add", fillMissing: true, value: ["desk/news"], targetIds: targets });
    expect(metadataIntent("collections", "overwrite", ["desk/news", "front"], targets)).toEqual({ fieldId: "collections", action: "add", fillMissing: true, value: ["desk/news", "front"], targetIds: targets });
    expect(metadataIntent("collections", "overwrite", [], targets)).toEqual({ fieldId: "collections", action: "overwrite", value: [], targetIds: targets });
  });
  it("separates collection membership routes from narrowly admitted tree writes", async () => {
    const { isCollectionMembershipRequest: admits } = await import("./grid-mutation-policy");
    const { isCollectionTreeWrite: tree } = await import("./collection-tree-policy");
    expect(tree("POST", "/collections")).toBe(true);
    for (const method of ["POST", "DELETE"]) {
      expect(tree(method, "/collections/Desk%20A/Finals%20%26%20pictures")).toBe(true);
      for (const path of ["/collections/", "/collections/a//b", "/collections/%2e%2e", "/collections/a%2Fb", "/collections/a%5Cb", "/collections/x?y", "/collections/%", "/corrected-collections"]) expect(tree(method, path)).toBe(false);
    }
    expect(tree("DELETE", "/collections")).toBe(false);
    expect(tree("PUT", "/collections/Desk")).toBe(false);
    expect(admits("GET", "/images/fixture")).toBe(true);
    expect(admits("POST", "/images/fixture")).toBe(true);
    expect(admits("DELETE", "/images/fixture/Kupua%20local/Election%20desk")).toBe(true);
    for (const [method, path] of [["POST", "/collections"], ["DELETE", "/collections/Desk"], ["DELETE", "/images/fixture"], ["DELETE", "/images/fixture/%2e%2e"], ["DELETE", "/images/fixture/a%2Fb"], ["POST", "/images/fixture?other=true"]]) expect(admits(method, path)).toBe(false);
  });
  it("blocks collection and photoshoot edits before any request when startup editing is off", async () => {
    vi.stubGlobal("localStorage", { getItem: () => "false" });
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { executeGridCommand } = await import("./grid-commands");
    for (const input of [{ operation: "edit-collection", imageId: "fixture", action: "add", path: ["Desk"] },
      { operation: "edit-photoshoot", imageId: "fixture", resource: command.resource, value: "Desk", projectionMatches: false }]) {
      expect(await executeGridCommand(input)).toEqual({ outcome: "blocked", reason: "disabled" });
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it("uses the collections grant without an edits link, and fails closed on ambiguous membership", async () => {
    const origin = "https://media-collections.local.dev-gutools.co.uk", image = "/images/fixture";
    const member = { path: ["Desk A"], pathId: "desk a" };
    const memberUri = `${origin}${image}/Desk%20A`;
    let stored = false, emptyRecord = false, removeHref = memberUri, imageReads = 0;
    const writes: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api") return Response.json({ links: [{ rel: "collections", href: origin }, { rel: "session", href: `${authOrigin}/session` }] });
      if (url === "/grid-auth/session") return session();
      if (url === "/grid-local-collections/collections") return Response.json({ data: { children: [{ data: { fullPath: member.path, data: member, children: [] } }] } });
      if (url === "/api" + image && ++imageReads) return Response.json({ data: { id: "fixture", collections: stored ? [{ data: member, actions: [{ name: "remove", method: "DELETE", href: removeHref }] }] : [] }, actions: [{ name: "add-collection", method: "POST", href: origin + image }] });
      if (url === "/grid-local-collections" + image && !init?.method) return stored ? Response.json({ data: [member] }) : Response.json({ errorKey: "not-found", errorMessage: emptyRecord ? "No collections found" : "Unknown route" }, { status: 404 });
      writes.push([init?.method, url, init?.body]); stored = init?.method === "POST";
      return stored ? Response.json({ data: { ...member, actionData: { date: "2026-11-24T12:01:00Z" } } }) : new Response(null, { status: 200 });
    });
    const { executeGridCommand } = await import("./grid-commands");
    const { useCollectionStore } = await import("@/stores/collection-store");
    await useCollectionStore.getState().loadCollections();
    const change = (action: string, path = member.path) => executeGridCommand({ operation: "edit-collection", imageId: "fixture", action, path });
    const fillMissing = () => executeGridCommand({ operation: "edit-memberships", imageId: "fixture", action: "add", pathIds: [member.pathId], fillMissing: true });
    expect((await fillMissing()).outcome).toBe("blocked");
    expect((await change("add", ["Unknown"])).outcome).toBe("blocked");
    expect((await change("add")).outcome).toBe("acknowledged");
    emptyRecord = true;
    expect(await change("add")).toEqual({ outcome: "acknowledged", expected: { filedCollections: ["desk a"], "filed:desk a": "2026-11-24T12:01:00Z" } });
    expect((await executeGridCommand({ operation: "edit-memberships", imageId: "fixture", action: "add", pathIds: [member.pathId], fillMissing: true })).outcome).toBe("unchanged");
    removeHref = `${origin}/images/other/Desk%20A`;
    expect((await change("remove")).outcome).toBe("blocked");
    removeHref = memberUri;
    const readsBefore = imageReads;
    const stopped = await executeGridCommand({ operation: "edit-collection", imageId: "fixture", action: "remove", path: member.path },
      undefined, undefined, undefined, () => imageReads === readsBefore);
    expect(stopped).toEqual({ outcome: "blocked", reason: "stopped" });
    expect((await change("remove")).outcome).toBe("acknowledged");
    const post = ["POST", "/grid-local-collections/images/fixture", JSON.stringify({ data: member.path })];
    expect(writes).toEqual([post, post, ["DELETE", "/grid-local-collections/images/fixture/Desk%20A", undefined]]);
  });

  it("sets and clears only the advertised photoshoot membership", async () => {
    const path = "/metadata/fixture/photoshoot";
    let uri = metadataOrigin + path, title = "";
    const writes: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (!init?.method) return Response.json({ data: { photoshoot: { uri, ...(title && { data: { title } }) } } });
      writes.push([url, init.method, init.body]);
      title = init.body ? JSON.parse(String(init.body)).data.title : "";
      return new Response(null, { status: 202 });
    });
    const { executeGridCommand } = await import("./grid-commands");
    const save = (value: string, projectionMatches = false) => executeGridCommand({ operation: "edit-photoshoot", imageId: command.imageId, resource: command.resource, value, projectionMatches });
    expect((await save(" Desk ")).outcome).toBe("acknowledged");
    expect((await save("Desk", true)).outcome).toBe("unchanged");
    title = "";
    expect((await save("")).outcome).toBe("acknowledged");
    uri = metadataOrigin + "/metadata/another/photoshoot";
    expect((await save("Desk")).outcome).toBe("blocked");
    uri = metadataOrigin + path;
    expect(await executeGridCommand({ operation: "edit-photoshoot", imageId: command.imageId, resource: command.resource, value: "Late", projectionMatches: false },
      undefined, undefined, undefined, () => false)).toEqual({ outcome: "blocked", reason: "stopped" });
    expect(writes).toEqual([["/grid-metadata" + path, "PUT", JSON.stringify({ data: { title: "Desk" } })], ["/grid-metadata" + path, "DELETE", undefined]]);
  });
  it("sets the explicit Library flag only with matching root and fresh image resources", async () => {
    const path = "/metadata/fixture/archived";
    let uri = metadataOrigin + path, archived = false;
    const writes: unknown[] = [];
    let loseResponse = false;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api") return Response.json({ links: [...(await root().json()).links, { rel: "archive", href: metadataOrigin + "/metadata/{id}/archived" }] });
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", userMetadata: { data: { archived: { uri, data: archived } } } } });
      writes.push([url, init?.method, init?.body]); archived = JSON.parse(String(init?.body)).data;
      if (loseResponse) throw new TypeError("Connection closed");
      return Response.json({ data: archived });
    });
    const { executeGridCommand } = await import("./grid-commands");
    const save = (value: boolean) => executeGridCommand({ operation: "set-archive", imageId: "fixture", value });
    expect((await save(true)).outcome).toBe("acknowledged");
    expect((await save(true)).outcome).toBe("acknowledged");
    uri = metadataOrigin + "/metadata/another/archived";
    expect((await save(false)).outcome).toBe("blocked");
    uri = metadataOrigin + path;
    expect((await save(false)).outcome).toBe("acknowledged");
    loseResponse = true;
    expect((await save(true)).outcome).toBe("unknown");
    expect(writes).toEqual([true, true, false, true].map(data => ["/grid-metadata" + path, "PUT", JSON.stringify({ data })]));
    vi.resetModules();
    vi.stubGlobal("fetch", async (url: string) => url === "/api" ? root() : session());
    const withoutArchive = await import("./grid-commands");
    expect(await withoutArchive.executeGridCommand({ operation: "set-archive", imageId: "fixture", value: false })).toEqual({ outcome: "blocked", reason: "unavailable" });
  });
  it("refuses label additions that cannot be addressed as members", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { executeGridCommand } = await import("./grid-commands");
    for (const input of [{ ...command, labels: ["."] }, { imageId: command.imageId, resource: command.resource,
      operation: "edit-label-list", add: [".."], remove: ["old"], clear: false }]) {
      expect(await executeGridCommand(input)).toEqual({ outcome: "blocked", reason: "invalid-command" });
    }
    expect(fetch).not.toHaveBeenCalled();
    const uri = `${metadataOrigin}/metadata/fixture/labels`;
    fetch.mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(Response.json({ data: { labels: { uri,
      data: ["desk", "."].map(data => ({ uri: `${uri}/${data}`, data })) } } }));
    expect(await executeGridCommand({ imageId: command.imageId, resource: command.resource,
      operation: "edit-label-list", add: [], remove: [], clear: true })).toEqual({ outcome: "blocked", reason: "unaddressable-label" });
    expect(fetch.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
  });
  it.each([401, 419, 403, 429, "network"])("retains label substeps after a later failure (%s)", async status => {
    const labels = `${metadataOrigin}/metadata/fixture/labels`;
    const writes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (!init?.method) return Response.json({ data: { labels: { uri: labels,
        data: ["first", "second"].map(data => ({ data, uri: `${labels}/${data}` })) } } });
      writes.push(`${init.method} ${url}`);
      if (writes.length === 1) return new Response(null, { status: 204 });
      if (status === "network") throw Error("lost response");
      return new Response(null, { status: Number(status) });
    }));
    const { executeGridCommand } = await import("./grid-commands");
    const result = await executeGridCommand({ operation: "edit-label-list", imageId: command.imageId, resource: command.resource,
      clear: false, remove: ["first", "second"], add: ["third"] });
    expect(writes).toEqual(["DELETE /grid-metadata/metadata/fixture/labels/first", "DELETE /grid-metadata/metadata/fixture/labels/second"]);
    const uncertain = status === 429 || status === "network";
    expect(result).toMatchObject({ outcome: uncertain ? "unknown" : "partial", ...(status !== "network" && { status }),
      expected: { labels: uncertain ? [] : ["second"] }, labelSteps: { acknowledged: 1, rejected: uncertain ? 0 : 1, notSent: 1, uncertain: uncertain ? 1 : 0 } });
  });
  it("posts an existing label when a batch apply also carries an already absent removal", async () => {
    const uri = `${metadataOrigin}/metadata/fixture/labels`;
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session())
      .mockResolvedValueOnce(Response.json({ data: { labels: { uri, data: [{ uri: `${uri}/news`, data: "news" }] } } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    const result = await executeGridCommand({ operation: "edit-label-list", imageId: command.imageId, resource: command.resource,
      clear: false, add: ["news"], remove: ["absent"] });
    expect(result).toEqual({ outcome: "acknowledged", expected: { labels: ["news"] } });
    expect(transport.mock.calls.filter(([, init]) => init?.method && init.method !== "GET").map(([, init]) => [init.method, JSON.parse(init.body)])).toEqual([["POST", { data: ["news"] }]]);
  });
  it.each(["network", "429"])("requires explicit syndication replacement and retains the expected leases after an uncertain POST (%s)", async failure => {
    const origin = "https://leases.example.test", path = "/leases/media/fixture";
    vi.stubEnv("VITE_HOSTED", "true");
    vi.stubGlobal("window", { __KUPUA_CONFIG__: { mediaApiUri: "https://api.example.test" } });
    const approvedId = "23a47def-4fea-44bb-b706-30bd5e145f31";
    let currentId = "399931dd-7069-40ef-b26c-30567b5341a1";
    let writes = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "https://api.example.test") return Response.json({ links: [{ rel: "leases", href: origin }, { rel: "session", href: `${authOrigin}/session` }] });
      if (url === `${authOrigin}/session`) return session();
      if (url === "https://api.example.test/images/fixture") return Response.json({ data: { id: "fixture" },
        links: [...command.resource.links, { rel: "leases", href: origin + path }], actions: [{ name: "add-lease", method: "POST", href: `${origin}/leases` }] });
      if (url === origin + path) return Response.json({ data: { leases: currentId ? [{ mediaId: "fixture", id: currentId, access: "allow-syndication" }] : [] } });
      expect(url).toBe(`${origin}/leases`); expect(init?.method).toBe("POST"); writes++;
      if (failure === "network") throw Error("lost response");
      return new Response(null, { status: 429 });
    }));
    const { executeGridCommand } = await import("./grid-commands");
    const { leaseSetKey } = await import("./lease-change");
    const edit = (approvedLeaseId?: string) => executeGridCommand({ imageId: "fixture", resource: command.resource, operation: "edit-leases", value: { kind: "add", lease: { access: "deny-syndication" }, approvedLeaseId } });
    const changed = { outcome: "blocked", reason: "syndication-lease-changed" };
    expect(await edit()).toEqual(changed);
    expect(await edit(approvedId)).toEqual(changed);
    currentId = "";
    expect(await edit(approvedId)).toEqual(changed);
    expect(writes).toBe(0);
    currentId = approvedId;
    let stopped = false;
    const stopDuringRead = () => !stopped;
    const held = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => { if (url === origin + path) stopped = true; return held(url as string, init); });
    expect(await executeGridCommand({ imageId: "fixture", resource: command.resource, operation: "edit-leases", value: { kind: "add", lease: { access: "deny-syndication" }, approvedLeaseId: approvedId } },
      undefined, undefined, undefined, stopDuringRead)).toEqual({ outcome: "blocked", reason: "stopped" });
    vi.mocked(fetch).mockImplementation(held);
    expect(writes).toBe(0);
    expect(await edit(approvedId)).toEqual({ outcome: "unknown", expectedLeases: leaseSetKey([{ access: "deny-syndication" }]), ...(failure === "429" && { status: 429 }) });
    expect(writes).toBe(1);
  });
  it("groups rights reads but releases each matching image independently", async () => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const make = (id: string) => ({ imageId: id, resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] }, operation: "edit-rights" as const, value });
    const read = vi.fn(async (ids: string[]) => ids.map(id => {
      const image = { id, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
        usageRights: value, userMetadata: { usageRights: id === "late" && ids.length === 2 ? {} : value, metadata: {} } };
      attachEnrichment(image, { resource: make(id).resource }); return image;
    }));
    const observe = createRightsReadback(read);
    vi.useFakeTimers();
    try {
      const first = observe(make("ready"), "[]"), later = vi.fn();
      const second = observe(make("late"), "[]").then(later);
      await vi.advanceTimersByTimeAsync(0);
      expect(await first).toBe(true); expect(later).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(later).toHaveBeenCalledWith(true); await second;
      expect(read.mock.calls.map(([ids]) => ids)).toEqual([["ready", "late"], ["late"]]);
    } finally { vi.useRealTimers(); }
  });

  it.each(["grouped", "by ID"])("finishes a staggered Rights tail soon after it becomes visible (%s)", async mode => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const resource = (id: string) => ({ links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] });
    // Visible from this many ms; "grant" has Rights at once but its edit grant only later; "later" starts 250 ms after the rest.
    const visibleAt: Record<string, number> = { a0: 0, a1: 0, a2: 0, a3: 0, a4: 0, a5: 400, a6: 900, a7: 1200, a8: 1300, grant: 1300, later0: 700, later1: 1100 };
    vi.useFakeTimers({ now: 100 });
    const start = Date.now();
    const read = vi.fn(async (ids: string[]) => {
      const elapsed = Date.now() - start;
      if (elapsed >= 1000 && elapsed < 1250) throw new Error("Read unavailable");
      return ids.map(id => {
        const visible = elapsed >= visibleAt[id];
        const image = { id, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
          usageRights: value, userMetadata: { usageRights: visible || id === "grant" ? value : {}, metadata: {} } };
        attachEnrichment(image, { resource: id !== "grant" || visible ? resource(id) : { links: [] } });
        return image;
      });
    });
    const matchedAt = new Map<string, number>();
    const grouped = vi.fn((ids: string[]) => read(ids));
    const single = mode === "by ID" ? async (id: string) => (await read([id]))[0] : undefined;
    try {
      const observe = createRightsReadback(grouped, undefined, single);
      const watch = (id: string) => observe({ operation: "edit-rights", imageId: id, resource: resource(id), value }, "[]")
        .then(seen => { expect(seen).toBe(true); matchedAt.set(id, Date.now() - start); });
      const first = Object.keys(visibleAt).filter(id => !id.startsWith("later")).map(watch);
      await vi.advanceTimersByTimeAsync(250);
      const later = ["later0", "later1"].map(watch);
      await vi.advanceTimersByTimeAsync(2000);
      await Promise.all([...first, ...later]);
      for (const id of ["a0", "a1", "a2", "a3", "a4"]) expect(matchedAt.get(id)).toBe(0);
      // The previous schedule left anything missing the one-second read until 3.33 s; the failed read costs one step here.
      expect(Math.max(...matchedAt.values())).toBeLessThanOrEqual(1650);
      expect(grouped).toHaveBeenCalledTimes(mode === "by ID" ? 0 : read.mock.calls.length);
      if (mode === "grouped") expect(read.mock.calls.length).toBeLessThanOrEqual(8);
      expect(read.mock.calls.flatMap(([ids]) => ids).length).toBeLessThanOrEqual(34);
    } finally { vi.useRealTimers(); }
  });

  it("confirms Rights visibility even when the metadata changed meanwhile", async () => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const command = { imageId: "rights-check", resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/rights-check` }] }, operation: "edit-rights" as const, value };
    const read = vi.fn(async () => {
      const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
        usageRights: value, userMetadata: { usageRights: value, metadata: { credit: "Edited by hand" } } };
      attachEnrichment(image, { resource: command.resource });
      return [image];
    });
    expect(await createRightsReadback(read)(command, "[]")).toBe(true);
  });

  it.each(["above one read chunk", "at the selection limit"])("bounds Rights reads %s without rereading matches", async scale => {
    const { MGET_CHUNK_SIZE, SELECTION_CAP } = await import("../constants/tuning");
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const targetCount = scale === "at the selection limit" ? SELECTION_CAP : MGET_CHUNK_SIZE + 1;
    const ids = Array.from({ length: targetCount }, (_, index) => `rights-scale-${index}`);
    const late = new Set(ids.filter((_, index) => index % 10 === 0));
    const observed = new Set<string>();
    const value = { category: "pay-to-use" } as const;
    const resource = (id: string) => ({ links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] });
    let indexed = false;
    const read = vi.fn(async (requested: string[]) => requested.map(id => {
      const image = { id, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
        usageRights: value, userMetadata: { usageRights: !late.has(id) || indexed ? value : {}, metadata: {} } };
      attachEnrichment(image, { resource: resource(id) });
      return image;
    }));
    vi.useFakeTimers();
    try {
      const observe = createRightsReadback(read);
      const all = Promise.all(ids.map(imageId => observe({ operation: "edit-rights", imageId, resource: resource(imageId), value }, "[]").then(seen => {
        if (seen) observed.add(imageId);
        return seen;
      })));
      await vi.advanceTimersByTimeAsync(100);
      expect(observed).toEqual(new Set(ids.filter(id => !late.has(id))));
      expect(read.mock.calls.flatMap(([requested]) => requested)).toEqual(ids);
      const firstPass = read.mock.calls.length;
      indexed = true;
      await vi.advanceTimersByTimeAsync(1_100);
      expect((await all).every(Boolean)).toBe(true);
      expect(new Set(read.mock.calls.slice(firstPass).flatMap(([requested]) => requested))).toEqual(late);
      expect(read.mock.calls.slice(firstPass).flatMap(([requested]) => requested)).toHaveLength(late.size);
      expect(read.mock.calls.every(([requested]) => requested.length <= MGET_CHUNK_SIZE)).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it.each(["late visibility", "permission withdrawal", "read failure", "never visible"])("preserves rights readback safeguards: %s", async scenario => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const command = { imageId: "rights-check", resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/rights-check` }] }, operation: "edit-rights" as const, value };
    vi.useFakeTimers({ now: 0 });
    const start = Date.now();
    const reads: number[] = [];
    const read = vi.fn(async () => {
      const elapsed = Date.now() - start;
      reads.push(elapsed);
      if (scenario === "read failure" && elapsed === 1000) throw new Error("Read unavailable");
      const visible = elapsed >= (scenario === "late visibility" ? 6500 : 1000) && scenario !== "never visible";
      const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
        usageRights: value, userMetadata: { usageRights: visible ? value : {}, metadata: {} } };
      attachEnrichment(image, { resource: scenario === "permission withdrawal" && elapsed === 1000 ? { links: [] } : command.resource });
      return [image];
    });
    const matched = vi.fn(), result = vi.fn();
    try {
      const done = createRightsReadback(read)(command, "[]", matched).then(result);
      await vi.advanceTimersByTimeAsync(1000);
      expect(reads).toEqual([0, 250, 500, 1000]);
      expect(result).not.toHaveBeenCalled();
      expect(matched).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(500);
      if (scenario === "late visibility" || scenario === "never visible") {
        expect(result).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(5000);
      }
      await done;
      expect(result).toHaveBeenCalledWith(scenario !== "never visible");
      expect(matched).toHaveBeenCalledTimes(Number(scenario !== "never visible"));
      expect(reads).toEqual(scenario === "late visibility" || scenario === "never visible" ? [0, 250, 500, 1000, 1500, 2000, 3000, 4500, 6500] : [0, 250, 500, 1000, 1500]);
    } finally { vi.useRealTimers(); }
  });

  it("preserves the original retry when an early rights read stalls", async () => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const command = { imageId: "rights-stalled", resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/rights-stalled` }] },
      operation: "edit-rights" as const, value };
    const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
      usageRights: value, userMetadata: { usageRights: value, metadata: {} } };
    attachEnrichment(image, { resource: command.resource });
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation(milliseconds => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), milliseconds);
      return controller.signal;
    });
    const read = vi.fn(async (_ids: string[], signal: AbortSignal) => {
      if (read.mock.calls.length === 1) return [{ ...image, userMetadata: { ...image.userMetadata, usageRights: {} } }];
      if (read.mock.calls.length === 2) return await new Promise<typeof image[]>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      return [image];
    });
    const result = vi.fn();
    try {
      const pending = createRightsReadback(read)(command, "[]").then(result);
      // The stalled read is abandoned after its timeout and the next scheduled step still reads.
      await vi.advanceTimersByTimeAsync(5000);
      expect(read).toHaveBeenCalledTimes(3);
      expect(result).toHaveBeenCalledWith(true);
      await pending;
    } finally { vi.useRealTimers(); }
  });

  it("keeps a later Rights save on the same image when an earlier round ends", async () => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const command = (id: string) => ({ imageId: id, resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] }, operation: "edit-rights" as const, value });
    vi.useFakeTimers({ now: 0 });
    try {
      let held: (() => void) | undefined;
      const single = vi.fn(async (id: string) => {
        // The other image's last scheduled read is held, keeping that round open.
        if (id === "other" && Date.now() >= 6500 && !held) await new Promise<void>(resolve => { held = resolve; });
        const visible = id === "same" && Date.now() >= 6500;
        const image = { id, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
          usageRights: value, userMetadata: { usageRights: visible ? value : {}, metadata: {} } };
        attachEnrichment(image, { resource: command(id).resource });
        return image;
      });
      const observe = createRightsReadback(vi.fn(), undefined, single);
      const first = observe(command("same"), "[]");
      void observe(command("other"), "[]");
      await vi.advanceTimersByTimeAsync(6500);
      expect(await first).toBe(true);
      const second = vi.fn();
      void observe(command("same"), "[]").then(second);
      held!();
      await vi.advanceTimersByTimeAsync(1000);
      expect(second).toHaveBeenCalledWith(true);
    } finally { vi.useRealTimers(); }
  });

  it("gives a Rights read queued behind stalled reads its own full time", async () => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const command = (id: string) => ({ imageId: id, resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] }, operation: "edit-rights" as const, value });
    vi.useFakeTimers({ now: 0 });
    vi.spyOn(AbortSignal, "timeout").mockImplementation(milliseconds => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("timeout", "TimeoutError")), milliseconds);
      return controller.signal;
    });
    try {
      const stalled = Array.from({ length: 6 }, (_, index) => `stalled-${index}`);
      // Six slow reads fill every slot on every round; only the healthy image can match.
      const single = vi.fn((id: string, signal: AbortSignal) => id !== "healthy"
        ? new Promise<undefined>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }))
        : Promise.resolve((() => {
          const image = { id, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
            usageRights: value, userMetadata: { usageRights: value, metadata: {} } };
          attachEnrichment(image, { resource: command(id).resource });
          return image;
        })()));
      const observe = createRightsReadback(vi.fn(), undefined, single);
      for (const id of stalled) void observe(command(id), "[]");
      const healthy = vi.fn();
      void observe(command("healthy"), "[]").then(healthy);
      await vi.advanceTimersByTimeAsync(3500);
      expect(healthy).toHaveBeenCalledWith(true);
    } finally { vi.useRealTimers(); }
  });

  it("does not release a by-ID Rights match after a session refusal in the same round", async () => {
    const { createRightsReadback } = await import("./metadata-operation");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const value = { category: "pay-to-use" } as const;
    const command = (id: string) => ({ imageId: id, resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/${id}` }] }, operation: "edit-rights" as const, value });
    const onReadError = vi.fn((error: unknown) => (error as { status?: number }).status === 419);
    vi.useFakeTimers();
    try {
      const single = vi.fn(async (id: string) => {
        if (id === "unavailable") throw Object.assign(new Error("Unavailable"), { status: 503 });
        if (id === "refused") throw Object.assign(new Error("Session expired"), { status: 419 });
        await new Promise(resolve => setTimeout(resolve, 50));
        const image = { id, metadata: {}, uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } },
          usageRights: value, userMetadata: { usageRights: value, metadata: {} } };
        attachEnrichment(image, { resource: command(id).resource });
        return image;
      });
      const observe = createRightsReadback(vi.fn(), onReadError, single);
      const matched = vi.fn();
      const results = Promise.all(["unavailable", "refused", "late"].map(id => observe(command(id), "[]", matched)));
      await vi.advanceTimersByTimeAsync(100);
      expect(await results).toEqual([false, false, false]);
      expect(matched).not.toHaveBeenCalled();
      expect(onReadError).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });

  it.each(["grouped", "by ID"])("halts rights readback on an authentication failure (%s)", async mode => {
    const { createRightsReadback } = await import("./metadata-operation");
    const command = { imageId: "rights-session", resource: { links: [{ rel: "edits", href: `${metadataOrigin}/metadata/rights-session` }] },
      operation: "edit-rights" as const, value: { category: "pay-to-use" as const } };
    const error = Object.assign(new Error("Session expired"), { status: 419 });
    const read = vi.fn().mockRejectedValue(error);
    const { invalidateGridSession } = await import("./grid-api-instance");
    // The shared readback outlives one action, so it follows the session latch rather than its own.
    const onReadError = vi.fn(() => { invalidateGridSession(); return true; });
    vi.useFakeTimers();
    try {
      const observe = mode === "by ID" ? createRightsReadback(vi.fn(), onReadError, read) : createRightsReadback(read, onReadError);
      const result = observe(command, "[]");
      const other = observe({ ...command, imageId: "rights-other" }, "[]");
      await vi.advanceTimersByTimeAsync(0);
      expect(onReadError).toHaveBeenCalledWith(error);
      expect(await result).toBe(false);
      expect(await other).toBe(false);
      expect(read).toHaveBeenCalledTimes(mode === "by ID" ? 2 : 1);
      const late = observe({ ...command, imageId: "rights-late" }, "[]");
      await vi.advanceTimersByTimeAsync(0);
      expect(await late).toBe(false);
      expect(read).toHaveBeenCalledTimes(mode === "by ID" ? 2 : 1);
    } finally { vi.useRealTimers(); }
  });

  it.each([200, 403, "not visible", "session expired", "readback 419", "expired before read", "halted", "continued after reload"])("keeps rights acknowledgement separate from derived metadata (%s)", async status => {
    // A reload after the Rights PUT was acknowledged continues only the derived write, from the recorded pre-write metadata.
    const continued = status === "continued after reload";
    const rightsWrite = continued ? [] : [`PUT /grid-metadata/metadata/fixture/usage-rights`];
    const path = "/metadata/fixture";
    const value = { category: "publisher-illustration", publication: "Daily", creator: "New contributor" };
    const writes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (!init?.method) return Response.json({ data: { usageRights: { uri: `${metadataOrigin}${path}/usage-rights` },
        metadata: { data: {}, actions: [{ name: "set-from-usage-rights", method: "POST", href: `${metadataOrigin}${path}/metadata/set-from-usage-rights` }] } } });
      writes.push(`${init.method} ${url}`);
      if (init.method === "PUT") {
        expect(JSON.parse(String(init.body))).toEqual({ data: value });
        if (status === "expired before read") (await import("./grid-api-instance")).invalidateGridSession();
        return Response.json({ data: value });
      }
      return Response.json({ data: { imageType: "Illustration", credit: "Daily", byline: "New contributor" } }, { status: continued ? 200 : Number(status) });
    }));
    const { executeGridCommand } = await import("./grid-commands");
    const { createRightsReadback } = await import("./metadata-operation");
    const gridSession = await import("./grid-api-instance");
    const sessionExpired = status === "session expired" || status === "readback 419" || status === "expired before read" || status === "halted";
    const readback = createRightsReadback(async () => { throw Object.assign(new Error("Session expired"), { status: 419 }); }, error => {
      expect(error).toMatchObject({ status: 419 });
      gridSession.invalidateGridSession();
      return true;
    });
    const observed = vi.fn(async (rights: Parameters<typeof readback>[0], before: string) => {
      expect(writes).toEqual(rightsWrite);
      if (continued) expect(before).toBe("recorded-before");
      if (status === "session expired") (await import("./grid-api-instance")).invalidateGridSession();
      if (status === "readback 419") return readback(rights, before);
      // The pool halted while the item waited for its continuation permit.
      if (status === "halted") return "halted" as const;
      return status !== "not visible";
    });
    const result = await executeGridCommand({ imageId: command.imageId, resource: command.resource, operation: "edit-rights", value,
      ...(continued && { derivedAfter: "recorded-before" }) }, observed, undefined, undefined, () => !continued);
    expect(observed).toHaveBeenCalledTimes(status === "expired before read" ? 0 : 1);
    expect(writes).toEqual([...rightsWrite, ...(status === "not visible" || sessionExpired ? [] : [`POST /grid-metadata${path}/metadata/set-from-usage-rights`])]);
    expect(result).toMatchObject({ outcome: "acknowledged", metadataFromRights: status === "not visible" || sessionExpired ? "not-sent" : status === 200 || continued ? "acknowledged" : "rejected",
      ...(sessionExpired && { reloadRequired: true }) });
  });

  it.each(["withdrawn", "changed"] as const)("checks %s edit authority after a held source GET", async authority => {
    const { acceptImageOverlay, captureImageRead, stampImageRead, watchQueuedLabelTargets } = await import("./image-read-freshness");
    const { executeGridCommand } = await import("./grid-commands");
    const releaseTarget = watchQueuedLabelTargets([command.imageId])!;
    const accept = (links: typeof command.resource.links) => {
      const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "",
        source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
      const overlay = { resource: { links } };
      stampImageRead(image, overlay, captureImageRead(), "lean");
      expect(acceptImageOverlay(image.id, overlay)).toBe(overlay);
      return overlay.resource;
    };
    const resource = accept(command.resource.links);
    const source = "/grid-metadata/metadata/fixture";
    let releaseSource!: (response: Response) => void;
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", originalMetadata: {} }, links: resource.links });
      if (url === source && !init?.method) return new Promise<Response>(resolve => { releaseSource = resolve; });
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal("fetch", transport);
    try {
      const pending = executeGridCommand({ operation: "edit-metadata", imageId: command.imageId, resource,
        fieldId: "metadata_credit", action: "overwrite", value: "New credit" });
      await vi.waitFor(() => expect(releaseSource).toBeTypeOf("function"));
      accept(authority === "withdrawn" ? [] : [{ rel: "edits", href: `${metadataOrigin}/metadata/replacement` }]);
      releaseSource(Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`, data: {} } } }));
      const result = await pending;
      expect(transport.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${url}`)).toEqual([
        "GET /api", "GET /grid-auth/session", "GET /api/images/fixture", `GET ${source}`,
      ]);
      expect(result).toEqual({ outcome: "blocked", reason: "unavailable" });
    } finally { releaseTarget(); }
  });

  it.each(["same", "withdrawn", "changed", "later withdrawal"] as const)("rechecks %s authority after a newer stale metadata read", async authority => {
    const { acceptImageOverlay, acceptImageRead, captureImageRead, stampImageRead, watchQueuedLabelTargets } = await import("./image-read-freshness");
    const { executeGridCommand } = await import("./grid-commands");
    const releaseTarget = watchQueuedLabelTargets([command.imageId])!;
    const read = (lastModified: string, links: typeof command.resource.links) => {
      const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "", userMetadata: { lastModified },
        source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
      const overlay = { resource: { links } };
      stampImageRead(image, overlay, captureImageRead(), "lean");
      return { image, overlay };
    };
    const current = read("2026-12-07T00:00:02Z", command.resource.links);
    expect(acceptImageRead(current.image)).toBe(current.image);
    expect(acceptImageOverlay(command.imageId, current.overlay)).toBe(current.overlay);
    const source = "/grid-metadata/metadata/fixture";
    let releaseSource!: (response: Response) => void;
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", originalMetadata: {} }, links: current.overlay.resource.links });
      if (url === source && !init?.method) return new Promise<Response>(resolve => { releaseSource = resolve; });
      return Response.json({ data: { credit: "New credit" } });
    });
    vi.stubGlobal("fetch", transport);
    try {
      const pending = executeGridCommand({ operation: "edit-metadata", imageId: command.imageId, resource: current.overlay.resource,
        fieldId: "metadata_credit", action: "overwrite", value: "New credit" });
      await vi.waitFor(() => expect(releaseSource).toBeTypeOf("function"));
      const links = authority === "withdrawn" ? [] : authority === "changed"
        ? [{ rel: "edits", href: `${metadataOrigin}/metadata/replacement` }] : command.resource.links;
      const stale = read("2026-12-07T00:00:01Z", links);
      const withheld = acceptImageOverlay(command.imageId, stale.overlay, current.overlay);
      expect(withheld.resource?.links).toEqual([]);
      expect(acceptImageOverlay(command.imageId, withheld, current.overlay).resource?.links).toEqual([]);
      if (authority === "later withdrawal") {
        const denied = read("2026-12-07T00:00:03Z", []);
        expect(acceptImageOverlay(command.imageId, denied.overlay)).toBe(denied.overlay);
        expect(acceptImageOverlay(command.imageId, withheld, denied.overlay)).toBe(denied.overlay);
      }
      releaseSource(Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`, data: {} } } }));
      expect(await pending).toMatchObject(authority === "same" ? { outcome: "acknowledged" } : { outcome: "blocked", reason: "unavailable" });
      expect(transport.mock.calls.filter(([url, init]) => url === `${source}/metadata` && init?.method === "PUT")).toHaveLength(authority === "same" ? 1 : 0);
    } finally { releaseTarget(); }
  });

  it.each(["same", "same with stale collections", "withdrawn", "withdrawn with stale collections", "older withdrawal", "missing overlay", "deleted while reading", "unavailable while reading"] as const)("respects a newer %s preflight while an upload Description waits", async authority => {
    const { executeGridCommand } = await import("./grid-commands");
    const { createEditingCoordination, createMetadataEditorStore } = await import("../stores/metadata-editor-store");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    const { acceptObservedImages, admitLabelObservation, captureImageRead, recordImageAvailability, releaseLabelObservation, stampImageRead, watchQueuedLabelTargets } = await import("./image-read-freshness");
    const olderRead = captureImageRead();
    const staleCollections = authority === "same with stale collections" || authority === "withdrawn with stale collections";
    const releaseCollection = staleCollections ? watchQueuedLabelTargets([command.imageId]) : undefined;
    if (releaseCollection) {
      const operation = admitLabelObservation([command.imageId]);
      expect(operation).toBeTypeOf("number");
      const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "", lastModified: "2026-12-07T00:00:02Z",
        collections: [{ pathId: "current" }], userMetadata: { lastModified: "2026-12-07T00:00:02Z" },
        source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
      stampImageRead(image, undefined, captureImageRead(), "lean");
      expect(acceptObservedImages([image], operation as number, undefined, () => true)).toEqual([image]);
      releaseLabelObservation(operation as number);
    }
    let laterPreflight = false;
    let photoshootStarted = false;
    let releaseSource!: (response: Response) => void;
    const observation = { readImages: async () => {
      const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "", userMetadata: { lastModified: "2026-12-07T00:00:02Z" },
        ...(staleCollections && { lastModified: "2026-12-07T00:00:02Z", collections: [{ pathId: laterPreflight ? "old" : "current" }] }),
        source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
      const overlay = { resource: { links: laterPreflight && (authority === "withdrawn" || authority === "withdrawn with stale collections" || authority === "older withdrawal") ? [] : command.resource.links } };
      const omitted = laterPreflight && authority === "missing overlay";
      if (!omitted) attachEnrichment(image, overlay);
      stampImageRead(image, omitted ? undefined : overlay, laterPreflight && authority === "older withdrawal" ? olderRead : captureImageRead(), "lean");
      if (laterPreflight && (authority === "deleted while reading" || authority === "unavailable while reading")) {
        recordImageAvailability([command.imageId], authority === "deleted while reading" ? "deleted" : "unavailable");
      }
      return [image];
    }, publishImages: vi.fn() };
    const source = "/grid-metadata/metadata/fixture";
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", originalMetadata: {} }, links: command.resource.links });
      if (url === source && !init?.method) return new Promise<Response>(resolve => { releaseSource = resolve; });
      return Response.json({ data: { description: "Filename" } });
    });
    vi.stubGlobal("fetch", transport);
    const execute: typeof executeGridCommand = async (...args) => {
      if ((args[0] as { operation?: string }).operation === "edit-photoshoot") {
        photoshootStarted = true;
        return { outcome: "blocked", reason: "stopped" };
      }
      return executeGridCommand(...args);
    };
    const editor = createMetadataEditorStore(execute, observation, createEditingCoordination({ permits: 2, reserved: 0 }));
    try {
      const description = editor.getState().submit({ fieldId: "metadata_description", action: "if-empty", value: "Filename", targetIds: [command.imageId] }, false, undefined, "upload")!;
      await vi.waitFor(() => expect(releaseSource).toBeTypeOf("function"));
      laterPreflight = true;
      const photoshoot = editor.getState().submit({ fieldId: "photoshoot", action: "overwrite", value: "New shoot", targetIds: [command.imageId] }, false, undefined, "user")!;
      const allowed = authority === "same" || authority === "same with stale collections";
      await vi.waitFor(() => expect(allowed ? photoshootStarted : editor.getState().saves.get(photoshoot)?.state === "finished").toBe(true));
      if (!allowed) expect(editor.getState().saves.get(photoshoot)?.excluded).toBe(1);
      releaseSource(Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`, data: {} } } }));
      await vi.waitFor(() => expect(editor.getState().saves.get(description)?.items[0]?.result?.outcome).toBeDefined());
      expect(transport.mock.calls.filter(([url, init]) => url === `${source}/metadata` && init?.method === "PUT")).toHaveLength(
        authority === "withdrawn" || authority === "withdrawn with stale collections" || authority === "deleted while reading" || authority === "unavailable while reading" ? 0 : 1);
    } finally { releaseSource?.(Response.json({})); editor.getState().dispose(); releaseCollection?.(); }
  });

  it.each(["same", "withdrawn"] as const)("handles %s authority when collection filtering copies a withheld overlay", async authority => {
    const { executeGridCommand } = await import("./grid-commands");
    const { acceptEnrichedImage, attachEnrichment, useEnrichmentStore } = await import("../stores/enrichment-store");
    const { acceptImageOverlay, acceptObservedImages, admitLabelObservation, captureImageRead, releaseLabelObservation, stampImageRead, watchQueuedLabelTargets } = await import("./image-read-freshness");
    const releaseTarget = watchQueuedLabelTargets([command.imageId])!;
    const operation = admitLabelObservation([command.imageId]);
    expect(operation).toBeTypeOf("number");
    const read = (lastModified: string, collections?: { pathId: string }[], links = command.resource.links) => {
      const image = { id: command.imageId, metadata: {}, uploadTime: "", uploadedBy: "", lastModified, collections, userMetadata: { lastModified },
        source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
      const overlay = { resource: { links } };
      attachEnrichment(image, overlay);
      stampImageRead(image, overlay, captureImageRead(), "lean");
      return { image, overlay };
    };
    const current = read("2026-12-07T00:00:02Z", [{ pathId: "news" }]);
    expect(acceptObservedImages([current.image], operation as number, undefined, () => true)).toEqual([current.image]);
    expect(acceptImageOverlay(command.imageId, current.overlay)).toBe(current.overlay);
    useEnrichmentStore.setState({ data: new Map([[command.imageId, current.overlay]]) });
    const source = "/grid-metadata/metadata/fixture";
    let releaseSource!: (response: Response) => void;
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", originalMetadata: {} }, links: current.overlay.resource.links });
      if (url === source && !init?.method) return new Promise<Response>(resolve => { releaseSource = resolve; });
      return Response.json({ data: { credit: "New credit" } });
    });
    vi.stubGlobal("fetch", transport);
    try {
      const pending = executeGridCommand({ operation: "edit-metadata", imageId: command.imageId, resource: current.overlay.resource,
        fieldId: "metadata_credit", action: "overwrite", value: "New credit" });
      await vi.waitFor(() => expect(releaseSource).toBeTypeOf("function"));
      const older = read("2026-12-07T00:00:01Z");
      const stale = read("2026-12-07T00:00:01Z");
      useEnrichmentStore.getState().upsertEnrichment(new Map([[command.imageId, stale.overlay]]));
      expect(useEnrichmentStore.getState().data.get(command.imageId)?.resource?.links).toEqual([]);
      expect(acceptEnrichedImage(older.image)).toBeUndefined();
      expect(useEnrichmentStore.getState().data.get(command.imageId)?.resource?.links).toEqual([]);
      if (authority === "withdrawn") {
        const denied = read("2026-12-07T00:00:03Z", [{ pathId: "news" }], []);
        expect(acceptImageOverlay(command.imageId, denied.overlay)).toBe(denied.overlay);
      }
      releaseSource(Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`, data: {} } } }));
      expect(await pending).toMatchObject(authority === "same" ? { outcome: "acknowledged" } : { outcome: "blocked", reason: "unavailable" });
      expect(transport.mock.calls.filter(([url, init]) => url === `${source}/metadata` && init?.method === "PUT")).toHaveLength(authority === "same" ? 1 : 0);
    } finally {
      releaseSource?.(Response.json({}));
      releaseLabelObservation(operation as number);
      releaseTarget();
      useEnrichmentStore.setState({ data: new Map() });
    }
  });

  it.each(["evidence", "missing-evidence", "dispose", "overwrite"] as const)("orders metadata writes while confirmation is held (%s)", async mode => {
    const withEvidence = mode !== "missing-evidence";
    const initial = { credit: "Initial credit", domainMetadata: { desk: { reference: "Keep" } } };
    let stored: Record<string, unknown> = structuredClone(initial);
    let writes = 0;
    let staleReads = 2;
    let acknowledge!: () => void;
    let releaseRead!: () => void;
    let releaseOriginal!: () => void;
    const acknowledgement = new Promise<void>(resolve => { acknowledge = resolve; });
    const heldRead = new Promise<void>(resolve => { releaseRead = resolve; });
    const heldOriginal = new Promise<void>(resolve => { releaseOriginal = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        stored = JSON.parse(String(init.body)).data;
        if (++writes === 1) await acknowledgement;
        return withEvidence ? Response.json({ data: stored }) : new Response(null, { status: 200 });
      }
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") {
        if (writes === 1 && mode === "dispose") await heldOriginal;
        return Response.json({ data: { id: "fixture", originalMetadata: {} }, links: command.resource.links });
      }
      return Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`,
        data: writes === 1 && staleReads-- > 0 ? initial : stored } } });
    }));
    const { executeGridCommand } = await import("./grid-commands");
    const { createMetadataEditorStore } = await import("../stores/metadata-editor-store");
    const { captureImageRead, stampImageRead, getMetadataWriteWitness } = await import("./image-read-freshness");
    const { attachEnrichment } = await import("../stores/enrichment-store");
    let reads = 0;
    const publishImages = vi.fn();
    const editor = createMetadataEditorStore(executeGridCommand, {
      readImages: async () => {
        const read = ++reads;
        const staleIndex = withEvidence && read === 3;
        const image = { id: "fixture", metadata: structuredClone(staleIndex ? initial : stored),
          userMetadata: { metadata: structuredClone(staleIndex ? initial : stored), lastModified: `2026-11-19T12:00:0${staleIndex ? 0 : writes}Z` },
          uploadTime: "", uploadedBy: "", source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } };
        const overlay = { resource: command.resource };
        stampImageRead(image, overlay, captureImageRead(), "lean");
        attachEnrichment(image, overlay);
        if (read === 2) await heldRead;
        return [image];
      }, publishImages,
    });
    vi.useFakeTimers();
    try {
      const first = editor.getState().submit({ fieldId: "metadata_description", action: "overwrite", value: "Saved description", targetIds: ["fixture"] })!;
      await vi.advanceTimersByTimeAsync(0);
      const second = editor.getState().submit({ fieldId: mode === "overwrite" ? "metadata_description" : "metadata_credit", action: "overwrite",
        value: mode === "overwrite" ? "New description" : "New credit", targetIds: ["fixture"] })!;
      await vi.advanceTimersByTimeAsync(0);
      expect(writes).toBe(1);
      acknowledge();
      await vi.advanceTimersByTimeAsync(500);
      if (mode === "dispose") {
        expect(writes).toBe(1);
        staleReads = Infinity;
        editor.getState().dispose();
        releaseOriginal(); releaseRead();
        await vi.advanceTimersByTimeAsync(1_000);
        expect(writes).toBe(1);
        expect(stored).toEqual({ ...initial, description: "Saved description" });
        return;
      }
      expect(writes).toBe(withEvidence ? 2 : 1);
      if (withEvidence) expect(editor.getState().saves.get(second)?.items).toMatchObject([{ observation: "observed" }]);
      releaseRead();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(writes).toBe(2);
      expect(stored).toEqual(mode === "overwrite" ? { ...initial, description: "New description" }
        : { ...initial, credit: "New credit", description: "Saved description" });
      expect(editor.getState().saves.get(first)?.items).toMatchObject([{ observation: mode === "overwrite" ? "superseded" : "observed" }]);
      expect(editor.getState().saves.get(second)?.items).toMatchObject([{ observation: "observed" }]);
      expect(publishImages.mock.calls.flatMap(([batch]) => batch).at(-1)?.metadata).toEqual(stored);
      expect(getMetadataWriteWitness("fixture")).toBeUndefined();
    } finally { acknowledge(); releaseRead(); releaseOriginal(); editor.getState().dispose(); vi.useRealTimers(); }
  });

  it("compares metadata evidence without collapsing ordered values or explicit clears", async () => {
    const { metadataWriteFingerprint: fingerprint } = await import("./grid-commands");
    expect(fingerprint({ keywords: ["b", "a"], dateTaken: "2026-11-19T12:00:00+01:00" }))
      .toBe(fingerprint({ dateTaken: "2026-11-19T11:00:00.000Z", keywords: ["a", "b"] }));
    expect(fingerprint({ subjects: ["a", "b"] })).not.toBe(fingerprint({ subjects: ["b", "a"] }));
    expect(fingerprint({ description: "", keywords: [] })).not.toBe(fingerprint({}));
    expect(fingerprint({ domainMetadata: { desk: { reference: null } } })).toBeUndefined();
  });

  it("bounds stale override reads before a successor and never replays its predecessor", async () => {
    const original = { credit: "Before", keywords: ["Zulu", "Alpha"], domainMetadata: { desk: { reference: "Keep" } } };
    let stored: Record<string, unknown> = structuredClone(original);
    let staleReads = 0;
    let reads = 0;
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        stored = JSON.parse(String(init.body)).data;
        return Response.json({ data: stored });
      }
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", originalMetadata: {} }, links: command.resource.links });
      reads++;
      const overrides = staleReads-- > 0 ? original : { ...Object.fromEntries(Object.entries(stored).reverse()), keywords: ["Alpha", "Zulu"] };
      return Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`, data: overrides } } });
    });
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    const { admitLabelObservation, recordLabelOutcome, releaseLabelObservation, watchQueuedLabelTargets } = await import("./image-read-freshness");
    const releaseTargets = watchQueuedLabelTargets(["fixture"])!;
    const edit = (fieldId: string, value: string) => executeGridCommand({ operation: "edit-metadata", imageId: "fixture",
      resource: command.resource, fieldId, action: "overwrite", value });
    const first = admitLabelObservation(["fixture"]);
    if (typeof first !== "number") throw new Error("Expected admission");
    const description = await edit("metadata_description", "Saved description");
    expect(description).toHaveProperty("metadataWitness", expect.any(String));
    if (description.outcome !== "acknowledged") throw new Error("Expected acknowledgement");
    recordLabelOutcome(first, "fixture", description.outcome, description.metadataWitness);
    releaseLabelObservation(first);
    const second = admitLabelObservation(["fixture"]);
    if (typeof second !== "number") throw new Error("Expected admission");
    vi.useFakeTimers();
    try {
      reads = 0;
      staleReads = 2;
      const pending = edit("metadata_credit", "New credit");
      await vi.advanceTimersByTimeAsync(500);
      const credit = await pending;
      expect(credit).toMatchObject({ outcome: "acknowledged" });
      expect(reads).toBe(3);
      expect(stored).toEqual({ ...original, keywords: ["Alpha", "Zulu"], credit: "New credit", description: "Saved description" });
      if (credit.outcome !== "acknowledged") throw new Error("Expected acknowledgement");
      recordLabelOutcome(second, "fixture", credit.outcome, credit.metadataWitness);
      releaseLabelObservation(second);
      admitLabelObservation(["fixture"]);
      reads = 0;
      staleReads = Infinity;
      const refused = edit("metadata_byline", "Must remain unsent");
      await vi.advanceTimersByTimeAsync(500);
      expect(await refused).toMatchObject({ outcome: "blocked", reason: "unavailable" });
      expect(reads).toBe(3);
      expect(transport.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(2);
    } finally { releaseTargets(); vi.useRealTimers(); }
  });

  it("preserves authoritative metadata across clear, location, list and conditional filename changes without replay", async () => {
    const original = { description: "Embedded", city: "London", country: "UK", keywords: ["Original", "News, features"], subjects: ["sport", "legacy"] };
    const selectedOverrides = { credit: "Selected credit", domainMetadata: { desk: { reference: "keep" } } };
    let overrides: Record<string, unknown> = { ...selectedOverrides, credit: "Keep credit" };
    let lost = false;
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        overrides = JSON.parse(String(init.body)).data;
        if (lost) throw new TypeError("Synthetic lost response");
        return new Response(null, { status: 200 });
      }
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", originalMetadata: original }, links: command.resource.links });
      return Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`, data: overrides } } });
    });
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    const edit = (fieldId: string, value: unknown, action = "overwrite") => executeGridCommand({
      operation: "edit-metadata", imageId: "fixture", resource: { ...command.resource, data: {
        userMetadata: { data: { metadata: { data: selectedOverrides } } },
      } }, fieldId, value, action,
    });
    expect((await edit("metadata_description", "")).outcome).toBe("acknowledged");
    expect(overrides).toMatchObject({ description: "", credit: "Keep credit" });
    await edit("location", { city: "Paris" });
    expect(overrides.city).toBe("Paris");
    expect(overrides).not.toHaveProperty("country");
    await edit("metadata_keywords", "News, features", "remove");
    expect(overrides.keywords).toEqual(["Original"]);
    await edit("metadata_keywords", "News, features", "add");
    await edit("metadata_keywords", "Original", "remove");
    await edit("metadata_keywords", "Original", "add");
    expect(overrides).not.toHaveProperty("keywords");
    await edit("metadata_keywords", "News, features", "remove");
    expect(overrides.keywords).toEqual(["Original"]);
    await edit("metadata_peopleInImage", "A person", "add");
    expect(overrides.peopleInImage).toEqual(["A person"]);
    await edit("metadata_subjects", ["news", "sport"], "add");
    expect(overrides.subjects).toEqual(["sport", "legacy", "news"]);
    await edit("metadata_subjects", [], "overwrite");
    expect(overrides.subjects).toEqual([]);
    const writes = () => transport.mock.calls.filter(([, init]) => init?.method === "PUT").length;
    await edit("metadata_subjects", ["sport"], "add");
    const beforeReapply = writes();
    const held = structuredClone(overrides);
    for (const [field, value] of [["metadata_keywords", ["Original"]], ["metadata_peopleInImage", ["A person"]], ["metadata_subjects", ["sport"]]] as const) {
      expect((await edit(field, value, "add")).outcome).toBe("acknowledged");
      expect(overrides).toEqual(held);
    }
    expect(writes()).toBe(beforeReapply + 3);
    expect((await edit("metadata_subjects", [], "add")).outcome).toBe("unchanged");
    expect(writes()).toBe(beforeReapply + 3);
    const beforeCaption = writes();
    await expect(edit("metadata_description", "submitted.jpg", "if-empty")).resolves.toMatchObject({ outcome: "unchanged", expected: { description: "" } });
    expect(writes()).toBe(beforeCaption);
    original.description = "";
    delete overrides.description;
    expect((await edit("metadata_description", "submitted.jpg", "if-empty")).outcome).toBe("acknowledged");
    expect(writes()).toBe(beforeCaption + 1);
    expect(overrides.description).toBe("submitted.jpg");
    const before = writes();
    expect((await edit("metadata_subjects", "not in vocabulary", "add")).outcome).toBe("blocked");
    expect((await edit("metadata_description", "duplicate.jpg", "if-empty")).outcome).toBe("unchanged");
    expect((await edit("metadata_dateTaken", "")).outcome).toBe("blocked");
    expect(writes()).toBe(before);
    lost = true;
    await expect(edit("metadata_description", "Suffix", "append")).resolves.toEqual({ outcome: "unknown", expected: { description: "submitted.jpg Suffix" } });
    expect(writes()).toBe(before + 1);
    expect(overrides.credit).toBe("Keep credit");
    expect(overrides.domainMetadata).toEqual({ desk: { reference: "keep" } });
  });

  it.each([
    ["embedded", "Embedded", undefined, false, "unchanged"],
    ["override over empty original", "", "Saved", false, "unchanged"],
    ["stored blank over empty original", "", "", false, "unchanged"],
    ["override equal to original", "Embedded", "Embedded", false, "unchanged"],
    ["deleted after preflight with edits link intact", "", undefined, true, "blocked"],
  ] as const)("does not PUT a filename description: %s", async (_case, original, stored, deleted, outcome) => {
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return new Response();
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture", originalMetadata: { description: original },
        ...(deleted && { softDeletedMetadata: { deleteTime: "2026-12-22T00:00:00Z", deletedBy: "fixture" } }),
      }, links: command.resource.links });
      return Response.json({ data: { metadata: { uri: `${metadataOrigin}/metadata/fixture/metadata`,
        data: { credit: "Keep credit", ...(stored !== undefined && { description: stored }) },
      } } });
    });
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    const result = await executeGridCommand({ operation: "edit-metadata", imageId: "fixture", resource: command.resource,
      fieldId: "metadata_description", action: "if-empty", value: "Filename" });
    expect(result).toMatchObject({ outcome, ...(outcome === "unchanged" && { expected: { description: stored ?? original } }) });
    expect(transport.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("changes one metadata field using fresh originals and overrides without replacing unrelated values", async () => {
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return new Response(null, { status: 200 });
      if (url === "/api") return root();
      if (url === "/grid-auth/session") return session();
      if (url === "/api/images/fixture") return Response.json({ data: { id: "fixture",
        originalMetadata: { byline: "Original author", credit: "Original credit" } }, links: command.resource.links });
      if (url === "/grid-metadata/metadata/fixture") return Response.json({ data: { metadata: {
        uri: `${metadataOrigin}/metadata/fixture/metadata`,
        data: { byline: "Earlier author", credit: "Fresh credit", domainMetadata: { desk: { reference: "keep" } } },
      } } });
      throw new Error(`Unexpected fixture request: ${url}`);
    });
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    await expect(executeGridCommand({ operation: "edit-metadata", imageId: "fixture", resource: command.resource,
      fieldId: "metadata_byline", action: "overwrite", value: "Original author" })).resolves.toMatchObject({ outcome: "acknowledged" });
    expect(transport).toHaveBeenLastCalledWith("/grid-metadata/metadata/fixture/metadata", expect.objectContaining({
      method: "PUT", credentials: "include", redirect: "error", keepalive: true,
      body: JSON.stringify({ data: { credit: "Fresh credit", domainMetadata: { desk: { reference: "keep" } } } }),
    }));
  });

  it("uses discovered hosted services without injected addresses or rollout flags", async () => {
    vi.stubEnv("VITE_HOSTED", "true");
    vi.stubEnv("VITE_GRID_METADATA_ORIGIN", "");
    vi.stubEnv("VITE_GRID_AUTH_ORIGIN", "");
    vi.stubGlobal("window", { __KUPUA_CONFIG__: { mediaApiUri: "https://api.example.test" } });
    const transport = vi.fn().mockResolvedValueOnce(Response.json({ links: [
      { rel: "edits", href: metadataOrigin }, { rel: "session", href: `${authOrigin}/session` },
    ] })).mockResolvedValueOnce(session())
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    await expect(executeGridCommand(command)).resolves.toEqual({ outcome: "acknowledged" });
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      "https://api.example.test", `${authOrigin}/session`,
      `${metadataOrigin}/metadata/fixture/labels`,
    ]);
  });

  it("captures one saved preference at startup and applies changes only after reload", async () => {
    let saved: string | null = "true";
    vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } });
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    const { gridLabelEditingEnabled } = await import("./grid-commands");
    const { saveEditingPreference } = await import("./editing-preference");
    expect(gridLabelEditingEnabled()).toBe(true);
    expect(saveEditingPreference(false)).toBe(true);
    expect(gridLabelEditingEnabled()).toBe(true);
    vi.resetModules();
    const reloaded = await import("./grid-commands");
    expect(reloaded.gridLabelEditingEnabled()).toBe(false);
    expect((await reloaded.executeGridCommand(command)).outcome).toBe("blocked");
    expect(transport).not.toHaveBeenCalled();
  });

  it("reports an already absent label as unchanged without sending a mutation", async () => {
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session()).mockResolvedValueOnce(edits());
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    await expect(executeGridCommand({ operation: "remove-label", imageId: command.imageId,
      resource: command.resource, label: "news" })).resolves.toEqual({ outcome: "unchanged" });
    expect(transport).toHaveBeenCalledTimes(3);
    expect(transport.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
  });

  it("removes only the exact advertised label resource and refuses absent or mismatched capabilities", async () => {
    const label = "news / + % ? #";
    const uri = `${metadataOrigin}/metadata/fixture/labels/news+%2F+%2B+%25+%3F+%23`;
    const removal = { operation: "remove-label", imageId: command.imageId, resource: command.resource, label };
    const response = (data: unknown[]) => Response.json({ data: { labels: { uri: `${metadataOrigin}/metadata/fixture/labels`, data } } });
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session())
      .mockResolvedValueOnce(response([{ uri, data: label }])).mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    await expect(executeGridCommand(removal)).resolves.toEqual({ outcome: "acknowledged" });
    expect(transport).toHaveBeenLastCalledWith(uri.replace(metadataOrigin, "/grid-metadata"), expect.objectContaining({
      method: "DELETE", credentials: "include", redirect: "error",
    }));
    expect(transport.mock.calls.at(-1)?.[1].body).toBeUndefined();
    for (const data of [[{ data: label }],
      [{ uri: uri.replace("/fixture/", "/other/"), data: label }], [{ uri: uri.replace(metadataOrigin, "https://other.example.test"), data: label }]]) {
      transport.mockResolvedValueOnce(response(data));
      await expect(executeGridCommand(removal)).resolves.toMatchObject({ outcome: "blocked" });
    }
    expect(transport.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
  });

  it("bounds discovery already started by the page without replay or late dispatch", async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    const transport = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("Timed out", "AbortError")));
    }));
    vi.stubGlobal("fetch", transport);
    const { initGridApi } = await import("./grid-api-instance");
    const initialization = initGridApi();
    const { executeGridCommand } = await import("./grid-commands");
    const pending = executeGridCommand(command);
    expect(timeout).toHaveBeenCalledWith(15_000);
    deadline.abort();
    await initialization;
    expect((await pending).outcome).toBe("blocked");
    expect((await executeGridCommand(command)).outcome).toBe("blocked");
    expect(transport).toHaveBeenCalledOnce();
  });

  it("adds labels only through the authoritative collection, with credentials and no redirects", async () => {
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session())
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    await expect(executeGridCommand(command)).resolves.toEqual({ outcome: "acknowledged" });
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      "/api", "/grid-auth/session", "/grid-metadata/metadata/fixture/labels",
    ]);
    expect(transport).toHaveBeenLastCalledWith("/grid-metadata/metadata/fixture/labels", expect.objectContaining({
      method: "POST", credentials: "include", redirect: "error", body: JSON.stringify({ data: command.labels }),
    }));
  });

  it("refuses malformed and direct-ES commands even with a saved enabled preference", async () => {
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    for (const invalid of [{ ...command, operation: "delete" }, { ...command, method: "DELETE" }, { ...command, labels: [] }]) {
      expect(await executeGridCommand(invalid)).toEqual({ outcome: "blocked", reason: "invalid-command" });
    }
    vi.stubEnv("VITE_USE_MEDIA_API", "false");
    expect(await executeGridCommand(command)).toEqual({ outcome: "blocked", reason: "disabled" });
    expect(transport).not.toHaveBeenCalled();
  });

  it("defaults off when storage is absent or inaccessible", async () => {
    const storage = vi.fn().mockReturnValue(null);
    vi.stubGlobal("localStorage", { getItem: storage });
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    expect(await executeGridCommand(command)).toEqual({ outcome: "blocked", reason: "disabled" });
    storage.mockImplementation(() => { throw new Error("Storage unavailable"); });
    const { readEditingPreference } = await import("./editing-preference");
    expect(readEditingPreference()).toBe(false);
    expect(transport).not.toHaveBeenCalled();
  });

  it("refuses unavailable directory services and mismatched local proxy targets", async () => {
    for (const links of [[], [{ rel: "edits", href: "http://metadata.example.test" }],
      [{ rel: "edits", href: metadataOrigin }, { rel: "session", href: `${authOrigin}/wrong` }]]) {
      vi.resetModules();
      const transport = vi.fn().mockResolvedValueOnce(Response.json({ links }));
      vi.stubGlobal("fetch", transport);
      const { executeGridCommand } = await import("./grid-commands");
      expect((await executeGridCommand(command)).outcome).toBe("blocked");
      expect(transport).toHaveBeenCalledOnce();
    }
    vi.resetModules();
    vi.stubEnv("VITE_GRID_METADATA_ORIGIN", "https://other.example.test");
    const transport = vi.fn().mockResolvedValueOnce(root());
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    expect(await executeGridCommand(command)).toEqual({ outcome: "blocked", reason: "invalid-command" });
    expect(transport).toHaveBeenCalledOnce();
  });

  it("never follows a foreign labels resource or replays a lost write response", async () => {
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session())
      .mockResolvedValueOnce(edits("https://other.example.test/metadata/fixture/labels"));
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    expect((await executeGridCommand({ operation: "remove-label", imageId: command.imageId, resource: command.resource, label: "news" })).outcome).toBe("blocked");
    expect(transport).toHaveBeenCalledTimes(3);
    transport.mockRejectedValueOnce(new TypeError("connection lost"));
    await expect(executeGridCommand(command)).resolves.toEqual({ outcome: "unknown" });
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it.each([
    [429, { outcome: "unknown", status: 429 }],
    [503, { outcome: "unknown" }],
    [403, { outcome: "rejected", status: 403, errorKey: "permission-denied" }],
  ])("classifies HTTP %s without replaying the submitted write", async (status, expected) => {
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session())
      .mockResolvedValueOnce(Response.json({ data: { labels: { uri: `${metadataOrigin}/metadata/fixture/labels`,
        data: [{ uri: `${metadataOrigin}/metadata/fixture/labels/news`, data: "news" }] } } }))
      .mockResolvedValueOnce(Response.json({ errorKey: "permission-denied" }, { status: status as number }));
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    await expect(executeGridCommand({ operation: "remove-label", imageId: command.imageId, resource: command.resource, label: "news" })).resolves.toEqual(expected);
    expect(transport.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it("stops pending and later submissions after expiry, even when a cached session was valid", async () => {
    let release!: (value: Response) => void;
    const transport = vi.fn().mockResolvedValueOnce(root()).mockResolvedValueOnce(session())
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { release = resolve; }))
      .mockResolvedValueOnce(Response.json({ errorKey: "authentication-expired" }, { status: 419 }));
    vi.stubGlobal("fetch", transport);
    const { executeGridCommand } = await import("./grid-commands");
    const pending = executeGridCommand({ operation: "remove-label", imageId: command.imageId, resource: command.resource, label: "news" });
    await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(3));
    expect((await executeGridCommand(command)).outcome).toBe("rejected");
    release(edits());
    expect((await pending).outcome).toBe("blocked");
    expect((await executeGridCommand(command)).outcome).toBe("blocked");
    expect(transport).toHaveBeenCalledTimes(4);
    const { getGridSessionPermissions } = await import("./grid-api-instance");
    await expect(getGridSessionPermissions()).resolves.toBeNull();
  });

});