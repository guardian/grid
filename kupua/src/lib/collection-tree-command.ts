import { gridServiceUrl, gridServiceOrigin, mediaApiUrl } from "@/dal/grid-api/proxy-target";
import { fetchCollectionTree, useCollectionStore, type CollectionNode } from "@/stores/collection-store";
import { editingAllowedAtStartup } from "./editing-preference";
import { getGridServiceOrigin, getGridSessionPermissions, invalidateGridSession, isGridSessionInvalidated, serviceLink } from "./grid-api-instance";
import { collectionNameError, isCollectionTreeWrite } from "./collection-tree-policy";
import { reconcileCollectionCreate, recordCollectionIssue } from "./operation-issues";
import { NOT_CONFIRMED, NOT_SAVED, NO_PERMISSION, SESSION_EXPIRED } from "./outcome-wording";

const UNCERTAIN = `${NOT_CONFIRMED}. Check Browse before trying again.`;

const enabled = () => import.meta.env.VITE_USE_MEDIA_API === "true" && editingAllowedAtStartup && !isGridSessionInvalidated();
const options = () => ({ credentials: "include", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) }) as const;
const segment = (value: string) => encodeURIComponent(value).replace(/[!'()~]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

export async function hasRootCollectionAccess(imageId?: string): Promise<boolean> {
  if (!enabled() || !imageId || !/^[a-f\d]{40}$/i.test(imageId)) return false;
  try {
    const usage = gridServiceOrigin(await serviceLink("usage"));
    if (!usage || !await getGridSessionPermissions()) return false;
    const res = await fetch(mediaApiUrl(`/images/${imageId}`), options());
    if (res.status === 401 || res.status === 419) invalidateGridSession();
    if (!res.ok || !enabled()) return false;
    const body = await res.json();
    return body?.data?.id === imageId && Array.isArray(body.actions) && body.actions.some((a: { name: string; method: string; href: string }) => a?.name === "delete-usages" && a.method === "DELETE" && a.href === `${usage}/usages/media/${imageId}`);
  } catch { return false; }
}

function locate(tree: CollectionNode, path: readonly string[]) {
  let node = tree;
  for (const bit of path) {
    const matches = node.data.children.filter(child => child.data.basename.toLowerCase() === bit.toLowerCase());
    if (matches.length !== 1 || matches[0].data.basename !== bit) return;
    node = matches[0];
  }
  if (path.length && (!node.data.data || JSON.stringify(node.data.fullPath) !== JSON.stringify(path) || node.data.data.pathId !== path.join("/").toLowerCase())) return;
  return node;
}

export function canRemoveTreeNode(tree: CollectionNode, node: CollectionNode) {
  return !!node.data.data && locate(tree, node.data.fullPath) === node && !node.data.children.length && node.actions.some(action => (action as { name?: string })?.name === "remove" && (action as { method?: string })?.method === "DELETE");
}

/** `lagging`: Grid acknowledged the change, so it is saved; Browse simply has not shown it yet and is refreshed quietly. */
type Receipt = { observed: boolean; message: string; lagging?: true };
let busy = false;
// Tree reads are numbered when they start, and one older than a tree already shown is dropped, so a slow read can never roll Browse back.
let readsStarted = 0, readsShown = 0;
const REREAD_DELAYS_MS = [3_000, 7_000];

async function readTree(origin: string): Promise<CollectionNode | null> {
  const mine = ++readsStarted;
  const tree = await fetchCollectionTree(origin, true);
  if (!tree || mine < readsShown || origin !== useCollectionStore.getState().countServiceUri) return null;
  readsShown = mine;
  useCollectionStore.setState({ tree, status: "ready" });
  return tree;
}
export async function changeCollectionTree(path: readonly string[], name: string | null, adminImage?: string): Promise<Receipt> {
  const fail = (message: string) => ({ observed: false, message });
  if (!enabled() || busy) return fail("Collection editing is unavailable.");
  busy = true;
  let sent = false, acknowledged = false, sentAt = 0;
  let status: number | undefined;
  const issue = (outcome: "rejected" | "uncertain" | "not-visible") =>
    recordCollectionIssue({ operation: name === null ? "delete" : "create", path: name === null ? path : [...path, name.trim()], outcome, sentAt, status });
  /** Acknowledged is saved. Browse is refreshed a couple more times, quietly, in case the index was behind. */
  let shown = (_tree: CollectionNode) => false;
  const keepRefreshing = (origin: string): Receipt => {
    void (async () => {
      for (const delay of REREAD_DELAYS_MS) {
        await new Promise(resolve => setTimeout(resolve, delay));
        if (isGridSessionInvalidated()) return;
        const tree = await readTree(origin).catch(() => null);
        if (tree && shown(tree)) return;
      }
    })();
    return { observed: false, lagging: true, message: "" };
  };
  try {
    const deleting = name === null, privileged = deleting ? path.length === 1 : !path.length;
    const origin = await getGridServiceOrigin("collections");
    if (!origin || origin !== useCollectionStore.getState().countServiceUri) return fail(NOT_SAVED);
    if (!await getGridSessionPermissions() || privileged && !await hasRootCollectionAccess(adminImage)) return fail(NO_PERMISSION);
    const before = await fetchCollectionTree(origin, true);
    const target = before && locate(before, path);
    if (!target || deleting && !canRemoveTreeNode(before!, target)) return fail(NOT_SAVED);
    const error = name !== null && collectionNameError(name, target.data.children);
    if (error) return fail(error);
    const method = deleting ? "DELETE" : "POST", expectedPath = "/collections" + path.map(bit => "/" + segment(bit)).join("");
    const action = target.actions.find(item => (item as { name?: string })?.name === (deleting ? "remove" : "add-child") && (item as { method?: string })?.method === method) as { href?: string } | undefined;
    const url = gridServiceUrl("collections", action?.href, expectedPath, origin);
    if (!url || !isCollectionTreeWrite(method, expectedPath) || !enabled()) return fail(NOT_SAVED);
    sent = true;
    sentAt = Date.now();
    const res = await fetch(url, { ...options(), method, ...(name !== null && { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: name.trim() }) }) });
    if (res.status === 401 || res.status === 419) invalidateGridSession();
    status = res.status;
    if (!res.ok) {
      const refused = [400,401,403,404,409,419,422].includes(res.status);
      issue(refused ? "rejected" : "uncertain");
      return fail(!refused ? UNCERTAIN : res.status === 401 || res.status === 419 ? SESSION_EXPIRED : res.status === 403 ? NO_PERMISSION : NOT_SAVED);
    }
    acknowledged = true;
    const actualPath = name === null ? path : [...path, name.trim()];
    if (!deleting) reconcileCollectionCreate(actualPath, sentAt);
    shown = tree => {
      const parent = locate(tree, actualPath.slice(0, -1));
      return deleting ? !!parent && !parent.data.children.some(child => child.data.basename.toLowerCase() === actualPath.at(-1)?.toLowerCase()) : !!locate(tree, actualPath);
    };
    const after = await readTree(origin);
    if (after && shown(after)) return { observed: true, message: `${deleting ? "Deleted" : "Created"} ${actualPath.join(" / ")}.` };
    return keepRefreshing(origin);
  } catch {
    if (acknowledged) return keepRefreshing(origin);
    if (sent) issue("uncertain");
    return fail(sent ? UNCERTAIN : NOT_SAVED);
  }
  finally { busy = false; }
}