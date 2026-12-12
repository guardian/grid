/**
 * Session-scoped Grid service discovery shared by search-route initialization
 * and API-mode AI capability detection. A failed root read leaves links unavailable
 * until reload; this module does not fetch image detail or runtime configuration.
 */

import { ServiceDiscovery } from "@/dal/grid-api/service-discovery";
import { z } from "zod";
import { DEPLOYED_TEST_MEDIA_API_BASE_URL, gridServiceOrigin, gridServiceUrl } from "@/dal/grid-api/proxy-target";
import { isHostedBuild } from "@/lib/hosted-config";
import { serviceOrigin } from "@/lib/grid-mutation-policy";

const discovery = new ServiceDiscovery();
const sessionPermissionsSchema = z.object({
  showPaid: z.boolean().optional(),
  canUpload: z.boolean().optional(),
  canDelete: z.boolean().optional(),
});
const sessionSchema = z.object({ data: z.object({ user: z.object({ permissions: sessionPermissionsSchema, email: z.unknown().optional() }) }) });

export type GridSessionPermissions = z.infer<typeof sessionPermissionsSchema>;

export interface GridSession { permissions: GridSessionPermissions; identity: string | null }
export interface GridSessionLoss { lostAt: number; status?: number }

let sessionRead: Promise<GridSession | null> | undefined;
let sessionInvalidated = false;
let sessionLoss: GridSessionLoss | null = null;
/** The latest loss this page saw; unlike `sessionLoss` it survives restoration, for the cause of work that ended after it. */
let lastSessionLoss: GridSessionLoss | null = null;
/** The identity of the last session read that succeeded, kept across a loss to recognise a different account. */
let lastIdentity: string | null | undefined;
const sessionInvalidationListeners = new Set<() => void>();
const sessionRestorationListeners = new Set<() => void>();
const sessionChangeListeners = new Set<() => void>();

export function invalidateGridSession(status?: number): void {
  if (sessionInvalidated) return;
  if (renewer) { void renewGridSession(status); return; }
  latchSessionLoss(status);
}

function latchSessionLoss(status?: number): void {
  if (sessionInvalidated) return;
  sessionInvalidated = true;
  sessionLoss = lastSessionLoss = { lostAt: Date.now(), status };
  sessionRead = Promise.resolve(null);
  for (const listener of [...sessionInvalidationListeners]) listener();
  for (const listener of [...sessionChangeListeners]) listener();
}

let renewer: (() => Promise<boolean | "unrelated">) | undefined;
let renewal: Promise<boolean> | undefined;
let nativeFetch: typeof fetch | undefined;

/** Installed by session renewal: true when the same account is signed in again with nothing shown to the user; "unrelated" when the session is still valid. */
export function setGridSessionRenewer(next: (() => Promise<boolean | "unrelated">) | undefined): void {
  renewer = next;
}

/** The unwrapped fetch, so the session probe never triggers renewal itself. */
export function setGridNativeFetch(next: typeof fetch | undefined): void {
  nativeFetch = next;
}

/**
 * Called when Grid refused a request as unauthenticated. One shared quiet attempt; only when it fails does the
 * session count as lost (listeners run, work is fenced). Resolves true when the caller may send the request again:
 * a 401/419 means the refused request was not processed.
 */
export function renewGridSession(status?: number): Promise<boolean> {
  if (sessionInvalidated) return Promise.resolve(false);
  if (!renewer) { latchSessionLoss(status); return Promise.resolve(false); }
  return renewal ??= renewer().catch(() => false).then(restored => {
    renewal = undefined;
    if (restored === false) latchSessionLoss(status);
    return restored === true;
  });
}

/** Notified once per loss; never on restoration. */
export function subscribeGridSessionInvalidation(listener: () => void): () => void {
  sessionInvalidationListeners.add(listener);
  return () => { sessionInvalidationListeners.delete(listener); };
}

/** Notified when a lost session is verified again by an authenticated read. */
export function subscribeGridSessionRestoration(listener: () => void): () => void {
  sessionRestorationListeners.add(listener);
  return () => { sessionRestorationListeners.delete(listener); };
}

/** Notified on loss and on restoration; for readers of `isGridSessionInvalidated`. */
export function subscribeGridSessionChange(listener: () => void): () => void {
  sessionChangeListeners.add(listener);
  return () => { sessionChangeListeners.delete(listener); };
}

export function getGridSessionLoss(): GridSessionLoss | null {
  return sessionLoss;
}

export function getLastGridSessionLoss(): GridSessionLoss | null {
  return lastSessionLoss;
}

export function resetGridSessionForTests(): void {
  sessionInvalidated = false;
  sessionLoss = lastSessionLoss = null;
  lastIdentity = undefined;
}

export function getLastGridSessionIdentity(): string | null | undefined {
  return lastIdentity;
}

/** A quiet renewal verified the session without a loss being announced: refresh the cached read and tell restoration listeners. */
export function adoptGridSession(session: GridSession): void {
  if (sessionInvalidated) return;
  lastIdentity = session.identity;
  sessionRead = Promise.resolve(session);
  for (const listener of [...sessionRestorationListeners]) listener();
}

/** Leaves a lost session lost until the caller restores it; a no-op unless the session was lost. */
export function restoreGridSession(session: GridSession): void {
  if (!sessionInvalidated) return;
  sessionInvalidated = false;
  sessionLoss = null;
  lastIdentity = session.identity;
  sessionRead = Promise.resolve(session);
  for (const listener of [...sessionRestorationListeners]) listener();
  for (const listener of [...sessionChangeListeners]) listener();
}

export function isGridSessionInvalidated(): boolean {
  return sessionInvalidated;
}

/**
 * Initialise the Grid API service discovery.
 * Safe to call multiple times — every caller awaits the same root read.
 */
export async function initGridApi(signal?: AbortSignal): Promise<void> {
  await discovery.init(signal);
}

/**
 * Whether media-api advertises text AI search (the root `ai-search` relation). Waits for the
 * shared root read; a failed root reads as unavailable for the session.
 */
export async function apiAiSearchAvailable(): Promise<boolean> {
  return (await discovery.init()) && discovery.getLink("ai-search") !== undefined;
}

/** A media-api root relation's href, waiting for the shared root read; undefined when absent. */
export async function serviceLink(rel: string): Promise<string | undefined> {
  return (await discovery.init()) ? discovery.getLink(rel) : undefined;
}

export function serviceLinkAvailable(rel: string): boolean | null {
  return discovery.linkAvailable(rel);
}

export async function getGridServiceOrigin(service: "metadata" | "auth" | "loader" | "leases" | "collections"): Promise<string | undefined> {
  return gridServiceOrigin(await serviceLink(service === "metadata" ? "edits" : service === "auth" ? "session" : service), service === "auth" ? "/session" : "/");
}

/**
 * The auth service for signing in again. The discovery root itself needs a session, so with no cookie it fails and
 * names nothing; laptop builds then use the configured or conventional auth address. Hosted Kupua has no such guess.
 */
function fallbackAuthOrigin(): string | undefined {
  if (isHostedBuild()) return undefined;
  const configured = serviceOrigin(import.meta.env.VITE_GRID_AUTH_ORIGIN, true);
  if (configured) return configured;
  return `https://media-auth.${import.meta.env.VITE_MEDIA_API_BASE_URL === DEPLOYED_TEST_MEDIA_API_BASE_URL ? "test" : "local"}.dev-gutools.co.uk`;
}

export async function getGridSignInOrigin(): Promise<string | undefined> {
  return (await getGridServiceOrigin("auth")) ?? fallbackAuthOrigin();
}

export function getGridSessionPermissions(): Promise<GridSessionPermissions | null> {
  if (import.meta.env.VITE_USE_MEDIA_API !== "true" || sessionInvalidated) return Promise.resolve(null);
  return (sessionRead ??= readSession()).then(session => sessionInvalidated ? null : session?.permissions ?? null);
}

export function getGridSessionIdentity(): Promise<string | null> {
  if (import.meta.env.VITE_USE_MEDIA_API !== "true" || sessionInvalidated) return Promise.resolve(null);
  return (sessionRead ??= readSession()).then(session => sessionInvalidated ? null : session?.identity ?? null);
}

export type GridSessionProbe = { kind: "ok"; session: GridSession } | { kind: "refused"; status: number } | { kind: "failed" };

/** One authenticated session read that ignores the loss latch and never changes it. */
export async function probeGridSession(signal?: AbortSignal, options: { signInOrigin?: boolean } = {}): Promise<GridSessionProbe> {
  try {
    const discovered = await getGridServiceOrigin("auth");
    // The origin and the exact session URL come from the same source: a discovered link that fails validation is replaced as a whole.
    const origin = discovered ?? (options.signInOrigin ? fallbackAuthOrigin() : undefined);
    const href = discovered ? await serviceLink("session") : origin ? `${origin}/session` : undefined;
    const url = gridServiceUrl("auth", href, "/session", origin);
    if (!url) return { kind: "failed" };
    const timeout = AbortSignal.timeout(15_000);
    const response = await (nativeFetch ?? fetch)(url, { credentials: "include", redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (response.status === 401 || response.status === 419) return { kind: "refused", status: response.status };
    if (!response.ok) return { kind: "failed" };
    const session = sessionSchema.safeParse(await response.json());
    if (!session.success) return { kind: "failed" };
    const identity = z.email().safeParse(session.data.data.user.email);
    return { kind: "ok", session: { permissions: session.data.data.user.permissions, identity: identity.success ? identity.data : null } };
  } catch {
    return { kind: "failed" };
  }
}

async function readSession(): Promise<GridSession | null> {
  const probe = await probeGridSession();
  if (probe.kind === "refused") invalidateGridSession(probe.status);
  if (probe.kind !== "ok" || sessionInvalidated) return null;
  lastIdentity = probe.session.identity;
  return probe.session;
}
