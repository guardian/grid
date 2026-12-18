import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CollectionNode } from "@/stores/collection-store";
import { activityIssues, createActivityStore } from "./activity-issues";
import { reconcileCollectionCreate, recordCollectionIssue } from "./operation-issues";

const origin = "https://collections.example.test";
const mocks = vi.hoisted(() => ({ fetchTree: vi.fn(), setState: vi.fn(), loss: null as { lostAt: number; status?: number } | null }));
vi.mock("@/dal/grid-api/proxy-target", () => ({ gridServiceUrl: (_service: string, href: string) => href, gridServiceOrigin: () => undefined, mediaApiUrl: (path: string) => path }));
vi.mock("@/stores/collection-store", () => ({ fetchCollectionTree: mocks.fetchTree, useCollectionStore: { getState: () => ({ countServiceUri: origin }), setState: mocks.setState } }));
vi.mock("./editing-preference", () => ({ editingAllowedAtStartup: true }));
vi.mock("./grid-api-instance", () => ({ getGridServiceOrigin: async () => origin, getGridSessionPermissions: async () => true, invalidateGridSession: vi.fn(), isGridSessionInvalidated: () => false, getLastGridSessionLoss: () => mocks.loss, serviceLink: vi.fn() }));

const node = (path: string[], children: CollectionNode[] = [], actions: object[] = []) => ({ uri: "", links: [], actions,
  data: { basename: path.at(-1) ?? "", fullPath: path, children, ...(path.length && { data: { path, pathId: path.join("/").toLowerCase() } }) } }) as unknown as CollectionNode;
const desk = node(["Desk"], [], [{ name: "add-child", method: "POST", href: `${origin}/collections/Desk` }]);
const tree = (children: CollectionNode[]) => node([], children);
const issues = () => [...activityIssues.getState().entries.values()];

beforeEach(() => { vi.stubEnv("VITE_USE_MEDIA_API", "true"); mocks.loss = null; activityIssues.setState({ entries: new Map(), imageIds: new Set() }); mocks.fetchTree.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("remembers a refused or lost collection change, and nothing for one that is acknowledged, shown or not", async () => {
  const { changeCollectionTree } = await import("./collection-tree-command");
  const create = () => changeCollectionTree(["Desk"], "Pictures");
  const before = tree([desk]);

  mocks.fetchTree.mockResolvedValueOnce(before);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
  await create();
  expect(issues()).toMatchObject([{ kind: "collection", plane: "collection", outcomeClass: "rejected", imageIds: [], count: 1, payload: { operation: "create", depth: 2, path: ["Desk", "Pictures"] } }]);
  expect(issues()[0].sentAt).toBeTypeOf("number");

  activityIssues.setState({ entries: new Map() });
  mocks.fetchTree.mockResolvedValueOnce(before);
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("connection to private-host dropped"); }));
  await create();
  expect(issues()).toMatchObject([{ outcomeClass: "uncertain" }]);
  expect(JSON.stringify(issues())).not.toContain("private-host");

  vi.useFakeTimers();
  const now = Date.now();
  recordCollectionIssue({ operation: "create", path: ["Desk", "Pictures"], outcome: "rejected", sentAt: now - 100 });
  recordCollectionIssue({ operation: "create", path: ["Desk", "Other"], outcome: "rejected", sentAt: now - 99 });
  recordCollectionIssue({ operation: "delete", path: ["Desk", "Pictures"], outcome: "rejected", sentAt: now - 98 });
  const retained = issues().filter(entry => entry.sentAt !== now - 100);
  mocks.fetchTree.mockResolvedValueOnce(before).mockResolvedValue(tree([desk]));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
  // Acknowledged is saved: Browse not showing it yet is refreshed quietly and is never a problem.
  expect(await create()).toMatchObject({ observed: false, lagging: true });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(issues()).toEqual(retained);
  vi.useRealTimers();

  activityIssues.setState({ entries: new Map() });
  mocks.fetchTree.mockResolvedValueOnce(before).mockResolvedValueOnce(tree([node(["Desk"], [node(["Desk", "Pictures"])], desk.actions as object[])]));
  expect((await create()).observed).toBe(true);
  expect(issues()).toEqual([]);
});

it("keeps a collection path only when every segment is short and printable", () => {
  recordCollectionIssue({ operation: "delete", path: ["Desk", "x".repeat(101)], outcome: "uncertain", sentAt: 1 });
  recordCollectionIssue({ operation: "delete", path: ["Desk", "bad\u0000name"], outcome: "uncertain", sentAt: 2 });
  expect(issues().map(entry => entry.payload)).toEqual([{ operation: "delete", depth: 2 }, { operation: "delete", depth: 2 }]);
});

it("reconciles an earlier rejected create before scheduled reload restoration", () => {
  let stored: string | null = null;
  const storage = (): Storage => ({ length: stored === null ? 0 : 1, key: () => null,
    getItem: () => stored, setItem: (_key, value) => { stored = value; },
    clear: () => { stored = null; }, removeItem: () => { stored = null; } });
  const original = createActivityStore({ storage });
  const path = ["Desk", "Pictures"];
  recordCollectionIssue({ operation: "create", path, outcome: "rejected", sentAt: 1 }, original);
  recordCollectionIssue({ operation: "create", path, outcome: "rejected", sentAt: 2 }, original);
  recordCollectionIssue({ operation: "create", path: ["Desk", "PICTURES"], outcome: "rejected", sentAt: 3 }, original);
  original.getState().flush();
  const reloaded = createActivityStore({ storage });
  reloaded.getState().expectRestore();
  reconcileCollectionCreate(path, 2, reloaded);
  reloaded.getState().restore();
  expect([...reloaded.getState().entries.values()].map(entry => entry.sentAt)).toEqual([2, 3]);
  reloaded.getState().flush();
});

it("records the session loss as the cause only for a change refused as unauthenticated or lost after the loss", async () => {
  const { changeCollectionTree } = await import("./collection-tree-command");
  const before = tree([desk]);
  const run = async (respond: () => Response | Promise<Response>, loss: typeof mocks.loss) => {
    activityIssues.setState({ entries: new Map(), imageIds: new Set() });
    mocks.fetchTree.mockResolvedValueOnce(before);
    mocks.loss = loss;
    vi.stubGlobal("fetch", vi.fn(async () => respond()));
    await changeCollectionTree(["Desk"], "Pictures");
    return issues()[0];
  };
  const later = Date.now() + 60_000;
  expect(await run(() => new Response(null, { status: 419 }), { lostAt: later, status: 419 })).toMatchObject({ outcomeClass: "rejected", cause: "session-lost", lostAt: later });
  expect(await run(() => { throw new Error("dropped"); }, { lostAt: later })).toMatchObject({ outcomeClass: "uncertain", cause: "session-lost", lostAt: later });
  expect(await run(() => new Response(null, { status: 403 }), { lostAt: later })).not.toHaveProperty("cause");
  expect(await run(() => { throw new Error("dropped"); }, { lostAt: 1 })).not.toHaveProperty("cause");
  expect(await run(() => { throw new Error("dropped"); }, null)).not.toHaveProperty("cause");
});

it("never publishes a tree read that started before one already shown", async () => {
  vi.useFakeTimers();
  try {
    const { changeCollectionTree } = await import("./collection-tree-command");
    const older = tree([desk]);
    const newer = tree([node(["Desk"], [node(["Desk", "Pictures"])], desk.actions as object[])]);
    let release!: (value: CollectionNode) => void;
    mocks.setState.mockClear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    // First change: its quiet re-read (after 3 s) is slow. Second change: its read returns first.
    mocks.fetchTree.mockResolvedValueOnce(older).mockResolvedValueOnce(older)
      .mockReturnValueOnce(new Promise(resolve => { release = resolve; }))
      .mockResolvedValueOnce(older).mockResolvedValueOnce(newer);
    expect(await changeCollectionTree(["Desk"], "Pictures")).toMatchObject({ lagging: true });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await changeCollectionTree(["Desk"], "Pictures")).toMatchObject({ observed: true });
    release(older);
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.setState.mock.calls.map(([state]) => state.tree).filter(published => published === older).length).toBe(1);
    expect(mocks.setState.mock.calls.at(-1)?.[0].tree).toBe(newer);
  } finally { vi.useRealTimers(); }
});
