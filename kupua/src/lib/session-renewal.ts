/**
 * Restores a lost Grid session without replacing the page. Every credentialed request Grid refuses as
 * unauthenticated gets one quiet hidden-frame renewal and, if that restores the same account, one resend
 * (the refused request was not processed). Only when renewal fails does the session count as lost: then a
 * centred notice offers a sign-in popup. Success is only ever a fresh authenticated /session read, never the
 * readability of a frame. The mechanism sits on fetch, so every current and future Grid operation is covered.
 */

import { create } from "zustand";
import { mediaApiUrl } from "@/dal/grid-api/proxy-target";
import { isGridApiReadViaPost } from "@/dal/grid-api/read-via-post";
import {
  adoptGridSession, getGridSignInOrigin, getLastGridSessionIdentity, probeGridSession, renewGridSession, restoreGridSession,
  setGridNativeFetch, setGridSessionRenewer, type GridSession,
} from "@/lib/grid-api-instance";

export type RenewalPhase = "idle" | "renewing" | "needs-signin" | "signing-in" | "reload";

interface RenewalState { phase: RenewalPhase; loginUrl?: string; popupBlocked: boolean; held: number }

export const SILENT_TIMEOUT_MS = 7_000;
// Only spares a burst of refused requests from each waiting out a hopeless hidden frame; a later refusal tries again.
export const SILENT_FAILURE_TTL_MS = 5 * 60_000;
export const SILENT_FAILURE_KEY = "kupua-silent-reauth-failed";
const SILENT_POLL_MS = 500;
const QUICK_REPEAT_MS = 30_000;
const POLL_MS = 1_000;
export const RECHECK_MIN_INTERVAL_MS = 5_000;
export const HOLD_MS = 10 * 60_000;

export const useSessionRenewalStore = create<RenewalState>()(() => ({ phase: "idle", popupBlocked: false, held: 0 }));
/** Advances with every phase change, so a slow read started under an earlier phase cannot apply its result later. */
let generation = 0;
const set = (state: Partial<RenewalState>) => {
  if (state.phase !== undefined && state.phase !== useSessionRenewalStore.getState().phase) generation++;
  useSessionRenewalStore.setState(state);
};

let lastRenewedAt = -Infinity;
const held = new Set<(resend: boolean) => void>();

/** A change waits for the user's sign-in instead of failing, so nothing they did is lost; resolves true when it may be sent. A cancelled request is released at once. */
function holdUntilSignedIn(signal?: AbortSignal | null): Promise<boolean> {
  return new Promise(resolve => {
    const timer = setTimeout(() => release(false), HOLD_MS);
    // A request's own time limit may run out while it waits; an explicit cancel (Stop) must not be sent later.
    const onAbort = () => { if ((signal?.reason as { name?: string } | undefined)?.name !== "TimeoutError") release(false); };
    const release = (resend: boolean) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      held.delete(release);
      set({ held: held.size });
      resolve(resend);
    };
    signal?.addEventListener("abort", onAbort);
    held.add(release);
    set({ held: held.size });
  });
}

function releaseHeld(resend: boolean): void {
  for (const release of [...held]) release(resend);
}
let popup: Window | null = null;
let pollTimer: ReturnType<typeof setInterval> | undefined;
let reloadPage: () => void = () => window.location.reload();

export function setSessionRenewalReload(reload: () => void): void { reloadPage = reload; }

function silentSuppressed(): boolean {
  if (Date.now() - lastRenewedAt < QUICK_REPEAT_MS) return true;
  try {
    const failedAt = Number(localStorage.getItem(SILENT_FAILURE_KEY));
    return Number.isFinite(failedAt) && failedAt > 0 && Date.now() - failedAt < SILENT_FAILURE_TTL_MS;
  } catch { return false; }
}

function rememberSilentFailure(): void {
  try { localStorage.setItem(SILENT_FAILURE_KEY, String(Date.now())); } catch { /* storage unavailable: try again next time */ }
}

function forgetSilentFailure(): void {
  try { localStorage.removeItem(SILENT_FAILURE_KEY); } catch { /* storage unavailable */ }
}

async function loginUrl(): Promise<string | undefined> {
  const origin = await getGridSignInOrigin();
  return origin ? `${origin}/login?redirectUri=${encodeURIComponent(`${window.location.origin}/ok`)}` : undefined;
}

type Check = { kind: "same"; session: GridSession } | { kind: "different" } | { kind: "none" };

/**
 * One fresh authenticated read, compared with the account that was signed in before the loss. Only two known,
 * equal identities count as the same account: an unknown identity is never treated as a match.
 */
async function checkSession(signal?: AbortSignal): Promise<Check> {
  const probe = await probeGridSession(signal, { signInOrigin: true });
  if (probe.kind !== "ok") return { kind: "none" };
  const before = getLastGridSessionIdentity();
  if (before && probe.session.identity && probe.session.identity === before) return { kind: "same", session: probe.session };
  return { kind: "different" };
}

/** Loads the login URL in a hidden frame and polls for the renewed session until the time limit; a frame load event can precede the final redirect. */
async function hiddenFrameRenewal(url: string): Promise<Check> {
  const frame = document.createElement("iframe");
  frame.title = "Session renewal";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
  frame.src = url;
  document.body.appendChild(frame);
  const deadline = Date.now() + SILENT_TIMEOUT_MS;
  try {
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, SILENT_POLL_MS));
      const check = await checkSession(AbortSignal.timeout(Math.max(500, deadline - Date.now())));
      if (check.kind !== "none") return check;
    }
    return { kind: "none" };
  } finally { frame.remove(); }
}

/** True when the same account is signed in again with nothing shown to the user; "unrelated" when the session is still valid, so the refusal came from something else. */
async function renewQuietly(): Promise<boolean | "unrelated"> {
  const current = await checkSession(AbortSignal.timeout(5_000));
  if (current.kind === "same") return "unrelated";
  if (current.kind === "different") { set({ phase: "reload", loginUrl: undefined }); return false; }
  set({ phase: "renewing", popupBlocked: false });
  let url: string | undefined;
  try {
    url = await loginUrl();
    if (url && !silentSuppressed()) {
      const outcome = await hiddenFrameRenewal(url);
      if (outcome.kind === "same") {
        forgetSilentFailure();
        lastRenewedAt = Date.now();
        adoptGridSession(outcome.session);
        set({ phase: "idle" });
        return true;
      }
      if (outcome.kind === "different") { set({ phase: "reload", loginUrl: undefined }); return false; }
      rememberSilentFailure();
    }
  } catch { /* fall through to the sign-in notice */ }
  set({ phase: "needs-signin", loginUrl: url });
  return false;
}

function stopPolling(): void {
  clearInterval(pollTimer);
  pollTimer = undefined;
  if (popup && !popup.closed) popup.close();
  popup = null;
}

/** A fresh read confirmed the same account again, however it got there: clear the notice, restore the session and send what was held. */
function restoreVerified(session: GridSession): void {
  forgetSilentFailure();
  lastRenewedAt = Date.now();
  set({ phase: "idle", loginUrl: undefined, popupBlocked: false });
  restoreGridSession(session);
  releaseHeld(true);
}

let rechecking = false;
let lastRecheckAt = -Infinity;

/** While the notice shows, the user may have signed in elsewhere (another tab, a visit to Grid): look again when they come back, without any UI. */
async function recheckOnReturn(): Promise<void> {
  const { phase } = useSessionRenewalStore.getState();
  if ((phase !== "needs-signin" && phase !== "reload") || rechecking || Date.now() - lastRecheckAt < RECHECK_MIN_INTERVAL_MS) return;
  rechecking = true;
  lastRecheckAt = Date.now();
  const started = generation;
  try {
    const check = await checkSession(AbortSignal.timeout(5_000));
    if (generation !== started) return;
    if (check.kind === "same") restoreVerified(check.session);
    else if (check.kind === "different" && phase === "needs-signin") {
      set({ phase: "reload", loginUrl: undefined });
      releaseHeld(false);
    }
  } finally { rechecking = false; }
}

/** Must run from a click: the popup is only allowed with a user gesture. */
export function startInteractiveSignIn(): void {
  const { loginUrl: url } = useSessionRenewalStore.getState();
  if (!url) return;
  popup = window.open(url, "kupua-signin", "popup,width=520,height=720");
  if (!popup) { set({ popupBlocked: true }); return; }
  set({ phase: "signing-in", popupBlocked: false });
  let checking = false;
  pollTimer = setInterval(() => {
    if (checking) return;
    checking = true;
    void (async () => {
      const check = await checkSession();
      if (check.kind === "same") {
        stopPolling();
        restoreVerified(check.session);
      } else if (check.kind === "different") {
        stopPolling();
        set({ phase: "reload", loginUrl: undefined });
        releaseHeld(false);
      } else if (popup?.closed) {
        stopPolling();
        set({ phase: "needs-signin" });
      }
    })().finally(() => { checking = false; });
  }, POLL_MS);
}

export function reloadForAccountChange(): void { reloadPage(); }

const refusedAsUnauthenticated = (status: number) => status === 401 || status === 419;
const RESEND_TIMEOUT_MS = 15_000;

function isChange(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method === "GET" || method === "HEAD") return false;
  try {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    // The media-api's POST reads carry the query in the body; they are not changes.
    return !isGridApiReadViaPost(method, pathname.replace(/^\/api(?=\/)/, ""));
  } catch { return true; }
}

/** The caller's own deadline may have run out while the request waited; an explicit cancel never resends. */
function resendSignal(original?: AbortSignal | null): AbortSignal | undefined {
  if (!original?.aborted) return original ?? AbortSignal.timeout(RESEND_TIMEOUT_MS);
  return (original.reason as { name?: string } | undefined)?.name === "TimeoutError" ? AbortSignal.timeout(RESEND_TIMEOUT_MS) : undefined;
}

/** Every Grid request is sent with credentials included; storage uploads and image loads are not. */
function isGridRequest(input: RequestInfo | URL, init?: RequestInit): boolean {
  return (init?.credentials ?? (input instanceof Request ? input.credentials : undefined)) === "include";
}

/** Renewal needs the discovered auth address, so the discovery read itself must never wait for renewal. */
function isDiscoveryRoot(input: RequestInfo | URL): boolean {
  try {
    const resolve = (value: string) => new URL(value, window.location.href).href;
    return resolve(input instanceof Request ? input.url : String(input)) === resolve(mediaApiUrl(""));
  } catch { return false; }
}

/** Wraps fetch so a refusal as unauthenticated is renewed once and the refused request sent once more; a refused change waits for sign-in. */
let uninstall: (() => void) | undefined;

export function startSessionRenewal(): () => void {
  if (uninstall) return uninstall;
  const native = globalThis.fetch.bind(globalThis);
  const wrapped: typeof fetch = async (input, init) => {
    const replay = input instanceof Request ? input.clone() : undefined;
    const response = await native(input, init);
    if (!refusedAsUnauthenticated(response.status) || !isGridRequest(input, init) || isDiscoveryRoot(input)) return response;
    const resend = async (signal: AbortSignal | undefined) => signal === undefined && (init?.signal ?? (input instanceof Request ? input.signal : undefined))
      ? response : replay ? native(new Request(replay, { signal })) : native(input, { ...init, signal });
    const original = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (await renewGridSession(response.status)) return resend(resendSignal(original));
    const { phase } = useSessionRenewalStore.getState();
    if (!isChange(input, init) || (phase !== "needs-signin" && phase !== "signing-in") || !(await holdUntilSignedIn(original))) return response;
    return resend(resendSignal(original));
  };
  setGridNativeFetch(native);
  setGridSessionRenewer(renewQuietly);
  globalThis.fetch = wrapped;
  const onReturn = () => { if (document.visibilityState !== "hidden") void recheckOnReturn(); };
  document.addEventListener("visibilitychange", onReturn);
  window.addEventListener("focus", onReturn);
  uninstall = () => {
    document.removeEventListener("visibilitychange", onReturn);
    window.removeEventListener("focus", onReturn);
    if (globalThis.fetch === wrapped) globalThis.fetch = native;
    setGridNativeFetch(undefined);
    setGridSessionRenewer(undefined);
    uninstall = undefined;
  };
  return uninstall;
}
