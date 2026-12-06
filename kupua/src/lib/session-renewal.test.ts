/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  last: "me@example.invalid" as string | null | undefined,
  probe: vi.fn(),
  restore: vi.fn(),
  renewer: undefined as undefined | (() => Promise<boolean | "unrelated">),
  lost: false,
}));

vi.mock("@/lib/grid-api-instance", () => ({
  getGridSignInOrigin: async () => "https://auth.example.test",
  getLastGridSessionIdentity: () => session.last,
  adoptGridSession: () => {},
  probeGridSession: session.probe,
  restoreGridSession: session.restore,
  setGridNativeFetch: () => {},
  setGridSessionRenewer: (renewer: typeof session.renewer) => { session.renewer = renewer; },
  renewGridSession: async () => {
    const result = await session.renewer!();
    if (result === false) session.lost = true;
    return result === true;
  },
}));

const ok = (identity: string | null) => ({ kind: "ok", session: { permissions: {}, identity } });
const refused = { kind: "refused", status: 401 };
const original = globalThis.fetch;

const uninstallers: (() => void)[] = [];

async function load() {
  vi.resetModules();
  const real = await import("./session-renewal");
  const mod = { ...real, startSessionRenewal: () => { const stop = real.startSessionRenewal(); uninstallers.push(stop); return stop; } };
  mod.useSessionRenewalStore.setState({ phase: "idle", loginUrl: undefined, popupBlocked: false });
  return mod;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  session.last = "me@example.invalid";
  session.lost = false;
  session.probe.mockReset();
  session.restore.mockReset();
});
afterEach(() => {
  uninstallers.splice(0).forEach(stop => stop());
  globalThis.fetch = original;
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("quiet renewal", () => {
  it("renews without showing anything when the hidden frame leads to a fresh read for the same account", async () => {
    const { useSessionRenewalStore, SILENT_FAILURE_KEY, startSessionRenewal } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValueOnce(refused).mockResolvedValueOnce(refused).mockResolvedValue(ok("me@example.invalid"));
    const renewing = session.renewer!();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector("iframe")!.src).toBe(`https://auth.example.test/login?redirectUri=${encodeURIComponent(`${window.location.origin}/ok`)}`);
    await vi.advanceTimersByTimeAsync(500);
    expect(useSessionRenewalStore.getState().phase).toBe("renewing");
    await vi.advanceTimersByTimeAsync(500);
    await expect(renewing).resolves.toBe(true);
    expect(useSessionRenewalStore.getState().phase).toBe("idle");
    expect(document.querySelector("iframe")).toBeNull();
    expect(localStorage.getItem(SILENT_FAILURE_KEY)).toBeNull();
  });

  it("treats a refusal as unrelated when the session is still valid, without a frame", async () => {
    const { startSessionRenewal } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(ok("me@example.invalid"));
    await expect(session.renewer!()).resolves.toBe("unrelated");
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("asks for sign-in when the silent attempt fails, and skips the silent attempt next time", async () => {
    const { useSessionRenewalStore, SILENT_TIMEOUT_MS, SILENT_FAILURE_KEY, startSessionRenewal } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(refused);
    const first = session.renewer!();
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS + 500);
    await expect(first).resolves.toBe(false);
    expect(useSessionRenewalStore.getState().phase).toBe("needs-signin");
    expect(localStorage.getItem(SILENT_FAILURE_KEY)).not.toBeNull();
    useSessionRenewalStore.setState({ phase: "idle" });
    await expect(session.renewer!()).resolves.toBe(false);
    expect(document.querySelector("iframe")).toBeNull();
    expect(useSessionRenewalStore.getState().phase).toBe("needs-signin");
  });

  it("tries the hidden frame again once the short failure memory has passed", async () => {
    const { startSessionRenewal, SILENT_TIMEOUT_MS, SILENT_FAILURE_TTL_MS } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(refused);
    const first = session.renewer!();
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS + 500);
    await first;
    await vi.advanceTimersByTimeAsync(SILENT_FAILURE_TTL_MS);
    const second = session.renewer!();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector("iframe")).not.toBeNull();
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS + 500);
    await second;
  });

  it("never treats an unknown earlier identity as the same account", async () => {
    session.last = undefined;
    const { useSessionRenewalStore, startSessionRenewal } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(ok("me@example.invalid"));
    await expect(session.renewer!()).resolves.toBe(false);
    expect(useSessionRenewalStore.getState().phase).toBe("reload");
  });

  it("asks for a reload instead of restoring a different account", async () => {
    const { useSessionRenewalStore, startSessionRenewal } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(ok("someone.else@example.invalid"));
    await expect(session.renewer!()).resolves.toBe(false);
    expect(useSessionRenewalStore.getState().phase).toBe("reload");
    expect(session.restore).not.toHaveBeenCalled();
  });
});

describe("fetch wrapper", () => {
  const stubFetch = (...statuses: number[]) => {
    const calls: { url: string; body: unknown }[] = [];
    const queue = [...statuses];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: init?.body });
      return new Response("{}", { status: queue.shift() ?? 200 });
    }) as typeof fetch;
    return calls;
  };

  it("sends a credentialed request refused as expired once more after a quiet renewal, whatever its method", async () => {
    const calls = stubFetch(419, 200);
    const { startSessionRenewal } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(refused);
    session.probe.mockResolvedValueOnce(refused).mockResolvedValueOnce(refused).mockResolvedValue(ok("me@example.invalid"));
    const sent = fetch("https://meta.example.test/metadata/x/labels", { method: "DELETE", credentials: "include", body: "{\"a\":1}" });
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await sent).status).toBe(200);
    expect(calls).toEqual([{ url: "https://meta.example.test/metadata/x/labels", body: "{\"a\":1}" }, { url: "https://meta.example.test/metadata/x/labels", body: "{\"a\":1}" }]);
  });

  it("returns the refusal when renewal fails, and never resends twice", async () => {
    const calls = stubFetch(401, 401);
    const { startSessionRenewal, SILENT_TIMEOUT_MS } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(refused);
    const sent = fetch("https://api.example.test/images/x", { credentials: "include" });
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS + 500);
    expect((await sent).status).toBe(401);
    expect(calls).toHaveLength(1);
    expect(session.lost).toBe(true);
  });

  it("holds a refused change until the user signs in, then sends it once; a refused read is not held", async () => {
    const calls = stubFetch(419, 419, 200);
    const { startSessionRenewal, startInteractiveSignIn, SILENT_TIMEOUT_MS, useSessionRenewalStore } = await load();
    startSessionRenewal();
    localStorage.setItem("kupua-silent-reauth-failed", String(Date.now()));
    session.probe.mockResolvedValue(refused);
    const read = await fetch("https://api.example.test/images/x", { credentials: "include" });
    expect(read.status).toBe(419);
    const change = fetch("https://meta.example.test/metadata/x/labels", { method: "POST", credentials: "include", body: "{}" });
    let settled = false;
    void change.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS);
    expect(useSessionRenewalStore.getState()).toMatchObject({ phase: "needs-signin", held: 1 });
    expect(settled).toBe(false);
    vi.spyOn(window, "open").mockReturnValue({ closed: false, close: vi.fn() } as unknown as Window);
    startInteractiveSignIn();
    session.probe.mockResolvedValue(ok("me@example.invalid"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await change).status).toBe(200);
    expect(calls.filter(call => call.url.includes("metadata"))).toHaveLength(2);
    expect(useSessionRenewalStore.getState().held).toBe(0);
  });

  it("does not send a held change that was cancelled (Stop) before sign-in", async () => {
    const calls = stubFetch(419);
    const { startSessionRenewal, startInteractiveSignIn, SILENT_TIMEOUT_MS } = await load();
    startSessionRenewal();
    localStorage.setItem("kupua-silent-reauth-failed", String(Date.now()));
    session.probe.mockResolvedValue(refused);
    const stop = new AbortController();
    const change = fetch("https://loader.example.test/images", { method: "POST", credentials: "include", body: "file", signal: stop.signal });
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS);
    stop.abort();
    expect((await change).status).toBe(419);
    vi.spyOn(window, "open").mockReturnValue({ closed: false, close: vi.fn() } as unknown as Window);
    startInteractiveSignIn();
    session.probe.mockResolvedValue(ok("me@example.invalid"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(calls).toHaveLength(1);
  });

  it("never holds a POST that only reads", async () => {
    stubFetch(419);
    const { startSessionRenewal } = await load();
    startSessionRenewal();
    localStorage.setItem("kupua-silent-reauth-failed", String(Date.now()));
    session.probe.mockResolvedValue(refused);
    const read = await fetch("https://api.example.test/images/search-after", { method: "POST", credentials: "include", body: "{}" });
    expect(read.status).toBe(419);
  });

  it("answers a held change with its refusal when a different account signs in", async () => {
    stubFetch(419);
    const { startSessionRenewal, startInteractiveSignIn, SILENT_TIMEOUT_MS } = await load();
    startSessionRenewal();
    localStorage.setItem("kupua-silent-reauth-failed", String(Date.now()));
    session.probe.mockResolvedValue(refused);
    const change = fetch("https://meta.example.test/metadata/x/labels", { method: "DELETE", credentials: "include" });
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS);
    vi.spyOn(window, "open").mockReturnValue({ closed: false, close: vi.fn() } as unknown as Window);
    startInteractiveSignIn();
    session.probe.mockResolvedValue(ok("someone.else@example.invalid"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await change).status).toBe(419);
  });

  it("does not wait for renewal on the discovery root, which renewal itself depends on", async () => {
    const calls = stubFetch(401);
    const { startSessionRenewal } = await load();
    startSessionRenewal();
    expect((await fetch("/api", { credentials: "include" })).status).toBe(401);
    expect(calls).toHaveLength(1);
    expect(session.probe).not.toHaveBeenCalled();
  });

  it("leaves requests without credentials alone", async () => {
    const calls = stubFetch(401);
    const { startSessionRenewal } = await load();
    startSessionRenewal();
    expect((await fetch("https://storage.example.test/upload", { method: "PUT" })).status).toBe(401);
    expect(calls).toHaveLength(1);
    expect(session.probe).not.toHaveBeenCalled();
  });
});

describe("sign-in popup", () => {
  async function needSignIn() {
    const mod = await load();
    mod.startSessionRenewal();
    localStorage.setItem("kupua-silent-reauth-failed", String(Date.now()));
    session.probe.mockResolvedValue(refused);
    await session.renewer!();
    return mod;
  }

  it("restores after a sign-in popup and closes it, trusting only a fresh read", async () => {
    const { useSessionRenewalStore, startInteractiveSignIn } = await needSignIn();
    const popup = { closed: false, close: vi.fn(() => { popup.closed = true; }) };
    const open = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    startInteractiveSignIn();
    expect(open).toHaveBeenCalledWith(expect.stringContaining("https://auth.example.test/login?redirectUri="), "kupua-signin", expect.any(String));
    expect(useSessionRenewalStore.getState().phase).toBe("signing-in");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(session.restore).not.toHaveBeenCalled();
    session.probe.mockResolvedValue(ok("me@example.invalid"));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(session.restore).toHaveBeenCalledOnce();
    expect(popup.close).toHaveBeenCalled();
    expect(useSessionRenewalStore.getState().phase).toBe("idle");
    expect(localStorage.getItem("kupua-silent-reauth-failed")).toBeNull();
  });

  it("offers sign-in again when the popup is closed without signing in", async () => {
    const { useSessionRenewalStore, startInteractiveSignIn } = await needSignIn();
    const popup = { closed: false, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    startInteractiveSignIn();
    popup.closed = true;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useSessionRenewalStore.getState().phase).toBe("needs-signin");
  });

  it("never restores a different account from the popup; it asks for a reload", async () => {
    const { useSessionRenewalStore, startInteractiveSignIn } = await needSignIn();
    vi.spyOn(window, "open").mockReturnValue({ closed: false, close: vi.fn() } as unknown as Window);
    startInteractiveSignIn();
    session.probe.mockResolvedValue(ok("someone.else@example.invalid"));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(session.restore).not.toHaveBeenCalled();
    expect(useSessionRenewalStore.getState().phase).toBe("reload");
  });

  it("reports a blocked popup without leaving the needs-sign-in state", async () => {
    const { useSessionRenewalStore, startInteractiveSignIn } = await needSignIn();
    vi.spyOn(window, "open").mockReturnValue(null);
    startInteractiveSignIn();
    expect(useSessionRenewalStore.getState()).toMatchObject({ phase: "needs-signin", popupBlocked: true });
  });
});

describe("return to the tab while the notice shows", () => {
  async function needSignIn() {
    const mod = await load();
    mod.startSessionRenewal();
    session.probe.mockResolvedValue(refused);
    const renewing = session.renewer!();
    await vi.advanceTimersByTimeAsync(mod.SILENT_TIMEOUT_MS + 500);
    await renewing;
    return mod;
  }
  const returnToTab = async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
  };

  it("restores quietly when the same account is signed in elsewhere, and sends held changes", async () => {
    const calls = (globalThis.fetch = vi.fn(async () => new Response(null, { status: 419 })) as unknown as typeof fetch, globalThis.fetch as unknown as ReturnType<typeof vi.fn>);
    const { startSessionRenewal, SILENT_TIMEOUT_MS, SILENT_FAILURE_KEY, useSessionRenewalStore } = await load();
    startSessionRenewal();
    session.probe.mockResolvedValue(refused);
    const change = fetch("https://meta.example.test/metadata/x/labels", { method: "POST", credentials: "include", body: "{}" });
    await vi.advanceTimersByTimeAsync(SILENT_TIMEOUT_MS + 500);
    expect(useSessionRenewalStore.getState()).toMatchObject({ phase: "needs-signin", held: 1 });
    await returnToTab();
    expect(useSessionRenewalStore.getState().phase).toBe("needs-signin");
    await vi.advanceTimersByTimeAsync(5_000);
    session.probe.mockResolvedValue(ok("me@example.invalid"));
    await returnToTab();
    expect(useSessionRenewalStore.getState()).toMatchObject({ phase: "idle", held: 0 });
    expect(session.restore).toHaveBeenCalledOnce();
    expect(localStorage.getItem(SILENT_FAILURE_KEY)).toBeNull();
    await change;
    expect(calls).toHaveBeenCalledTimes(2);
  });

  it("is throttled, so focus and visibility together make one read", async () => {
    await needSignIn();
    await vi.advanceTimersByTimeAsync(5_000);
    session.probe.mockClear();
    await returnToTab();
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.probe).toHaveBeenCalledTimes(1);
  });

  it("asks for a reload, and refuses held changes, when a different account is signed in", async () => {
    const { useSessionRenewalStore } = await needSignIn();
    await vi.advanceTimersByTimeAsync(5_000);
    session.probe.mockResolvedValue(ok("someone.else@example.invalid"));
    await returnToTab();
    expect(useSessionRenewalStore.getState().phase).toBe("reload");
    expect(session.restore).not.toHaveBeenCalled();
  });

  it("discards a slow return-to-tab read that resolves after the popup found a different account", async () => {
    const { useSessionRenewalStore, startInteractiveSignIn } = await needSignIn();
    await vi.advanceTimersByTimeAsync(5_000);
    let late!: (value: unknown) => void;
    session.probe.mockReturnValueOnce(new Promise(resolve => { late = resolve; }));
    await returnToTab();
    vi.spyOn(window, "open").mockReturnValue({ closed: false, close: vi.fn() } as unknown as Window);
    startInteractiveSignIn();
    session.probe.mockResolvedValue(ok("someone.else@example.invalid"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useSessionRenewalStore.getState().phase).toBe("reload");
    late(ok("me@example.invalid"));
    await vi.advanceTimersByTimeAsync(0);
    expect(useSessionRenewalStore.getState().phase).toBe("reload");
    expect(session.restore).not.toHaveBeenCalled();
  });

  it("does nothing when no notice is showing", async () => {
    const { startSessionRenewal } = await load();
    startSessionRenewal();
    await returnToTab();
    expect(session.probe).not.toHaveBeenCalled();
  });
});
