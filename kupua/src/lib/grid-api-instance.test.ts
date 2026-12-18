import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const root = (rels: string[]) => Response.json({ links: rels.map((rel) => ({ rel, href: `https://media.example.test/${rel}` })) });

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("apiAiSearchAvailable", () => {
  it.each([
    ["the ai-search relation is advertised", () => root(["search", "ai-search"]), true],
    ["the root loads without ai-search", () => root(["search"]), false],
    ["the root is refused", () => new Response(null, { status: 403 }), false],
  ] as const)("is %s -> %s, from the root alone", async (_label, answer, expected) => {
    const fetchMock = vi.fn(async (_url: string) => answer());
    vi.stubGlobal("fetch", fetchMock);
    const { apiAiSearchAvailable } = await import("./grid-api-instance");

    await expect(apiAiSearchAvailable()).resolves.toBe(expected);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api"]);
  });

  it("waits for a root read already started by route initialization instead of reporting early absence", async () => {
    let release!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { release = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    const { apiAiSearchAvailable, initGridApi } = await import("./grid-api-instance");

    const routeInit = initGridApi();
    const availability = apiAiSearchAvailable();
    const early = await Promise.race([availability, new Promise((resolve) => setTimeout(() => resolve("pending"), 10))]);
    expect(early).toBe("pending");

    release(root(["ai-search"]));
    await routeInit;
    await expect(availability).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

describe("getGridSessionPermissions", () => {
  const sessionHref = "https://auth.example.test/session";
  const sessionRoot = () => Response.json({ links: [{ rel: "session", href: sessionHref }] });

  beforeEach(() => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    vi.stubEnv("VITE_GRID_AUTH_ORIGIN", "https://auth.example.test");
  });

  it("shares one human session read with recent-upload identity and invalidates both projections", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(sessionRoot()).mockResolvedValueOnce(Response.json({ data: { user: {
      email: "uploader@example.invalid", name: "Fixture", permissions: { canUpload: true },
    } } }));
    vi.stubGlobal("fetch", fetchMock);
    const session = await import("./grid-api-instance");
    const identity = (session as unknown as { getGridSessionIdentity: () => Promise<string | null> }).getGridSessionIdentity;
    expect(typeof identity).toBe("function");
    expect(await Promise.all([identity(), session.getGridSessionPermissions()])).toEqual(["uploader@example.invalid", { canUpload: true }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    session.invalidateGridSession();
    expect(await identity()).toBeNull();
    expect(await session.getGridSessionPermissions()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("records a loss, probes past the latch, and serves the restored session to later reads", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(sessionRoot()).mockResolvedValueOnce(Response.json({ data: { user: {
      email: "me@example.invalid", permissions: { canUpload: true },
    } } }));
    vi.stubGlobal("fetch", fetchMock);
    const session = await import("./grid-api-instance");
    const events: string[] = [];
    session.subscribeGridSessionInvalidation(() => events.push("lost"));
    session.subscribeGridSessionRestoration(() => events.push("restored"));
    session.subscribeGridSessionChange(() => events.push("changed"));
    session.invalidateGridSession(419);
    expect(session.getGridSessionLoss()).toMatchObject({ status: 419 });
    expect(await session.getGridSessionPermissions()).toBeNull();
    const probe = await session.probeGridSession();
    expect(probe).toEqual({ kind: "ok", session: { permissions: { canUpload: true }, identity: "me@example.invalid" } });
    expect(session.isGridSessionInvalidated()).toBe(true);
    if (probe.kind === "ok") session.restoreGridSession(probe.session);
    expect(session.isGridSessionInvalidated()).toBe(false);
    expect(session.getGridSessionLoss()).toBeNull();
    expect(session.getLastGridSessionLoss()).toMatchObject({ status: 419, lostAt: expect.any(Number) });
    expect(await session.getGridSessionPermissions()).toEqual({ canUpload: true });
    expect(events).toEqual(["lost", "changed", "restored", "changed"]);
  });

  it("reads the discovered session once on demand and retains only explicit permission facts", async () => {
    let release!: (response: Response) => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(sessionRoot())
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { release = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    const { getGridSessionPermissions, initGridApi } = await import("./grid-api-instance");

    await initGridApi();
    expect(fetchMock).toHaveBeenCalledOnce();
    const first = getGridSessionPermissions();
    const second = getGridSessionPermissions();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    release(Response.json({ data: { user: {
      name: "Fixture user",
      permissions: { showPaid: false, canUpload: true, unrelated: true },
    } } }));

    for (const request of [first, second]) {
      await expect(request).resolves.toEqual({ showPaid: false, canUpload: true });
    }
    await expect(getGridSessionPermissions()).resolves.toEqual({ showPaid: false, canUpload: true });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api", "/grid-auth/session"]);
    expect(fetchMock).toHaveBeenLastCalledWith("/grid-auth/session", expect.objectContaining({ credentials: "include", redirect: "error" }));
  });

  it("does not request root or session in direct-ES mode", async () => {
    vi.stubEnv("VITE_USE_MEDIA_API", "false");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { getGridSessionPermissions } = await import("./grid-api-instance");
    await expect(getGridSessionPermissions()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not send credentials to an unconfigured discovered session origin", async () => {
    vi.stubEnv("VITE_GRID_AUTH_ORIGIN", "https://other.example.test");
    const fetchMock = vi.fn().mockResolvedValueOnce(sessionRoot());
    vi.stubGlobal("fetch", fetchMock);
    const { getGridSessionPermissions } = await import("./grid-api-instance");
    await expect(getGridSessionPermissions()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("probes for sign-in through the conventional auth service when an unauthenticated root named none, but never for ordinary reads", async () => {
    vi.stubEnv("VITE_GRID_AUTH_ORIGIN", "");
    const fetchMock = vi.fn(async (url: string) => url === "/api" ? new Response(null, { status: 401 })
      : Response.json({ data: { user: { email: "me@example.invalid", permissions: {} } } }));
    vi.stubGlobal("fetch", fetchMock);
    const session = await import("./grid-api-instance");
    await expect(session.getGridSignInOrigin()).resolves.toBe("https://media-auth.local.dev-gutools.co.uk");
    await expect(session.probeGridSession(undefined, { signInOrigin: true })).resolves.toMatchObject({ kind: "ok" });
    expect(fetchMock).toHaveBeenLastCalledWith("/grid-local-auth/session", expect.objectContaining({ credentials: "include" }));
    await expect(session.probeGridSession()).resolves.toEqual({ kind: "failed" });
  });

  it("replaces an unusable discovered session link with the conventional one as a whole", async () => {
    vi.stubEnv("VITE_GRID_AUTH_ORIGIN", "");
    const fetchMock = vi.fn(async (url: string) => url === "/api" ? Response.json({ links: [{ rel: "session", href: "https://auth.example.test/session/" }] })
      : Response.json({ data: { user: { email: "me@example.invalid", permissions: {} } } }));
    vi.stubGlobal("fetch", fetchMock);
    const session = await import("./grid-api-instance");
    await expect(session.probeGridSession(undefined, { signInOrigin: true })).resolves.toMatchObject({ kind: "ok" });
    expect(fetchMock).toHaveBeenLastCalledWith("/grid-local-auth/session", expect.anything());
  });

  it.each([
    ["unavailable root", () => new Response(null, { status: 503 })],
    ["no session relation", () => root(["permissions"])],
  ] as const)("leaves permissions unknown for %s without inventing an endpoint", async (_label, response) => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response());
    vi.stubGlobal("fetch", fetchMock);
    const { getGridSessionPermissions } = await import("./grid-api-instance");
    await expect(getGridSessionPermissions()).resolves.toBeNull();
    await expect(getGridSessionPermissions()).resolves.toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api"]);
  });

  it.each([
    ["expired session", () => new Response(null, { status: 419 })],
    ["refused session", () => new Response(null, { status: 403 })],
    ["network failure", () => Promise.reject(new TypeError("offline"))],
    ["unreadable response", () => new Response("not JSON")],
    ["non-user principal", () => Response.json({ data: { "api-key": { permissions: { canUpload: true } } } })],
    ["malformed permission", () => Response.json({ data: { user: { permissions: { canDelete: "true" } } } })],
  ] as const)("returns quiet cached absence for %s", async (_label, response) => {
    const fetchMock = vi.fn().mockResolvedValueOnce(sessionRoot()).mockImplementationOnce(response);
    vi.stubGlobal("fetch", fetchMock);
    const { getGridSessionPermissions } = await import("./grid-api-instance");
    await expect(getGridSessionPermissions()).resolves.toBeNull();
    await expect(getGridSessionPermissions()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
