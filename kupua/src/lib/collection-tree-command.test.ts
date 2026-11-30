import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CollectionNode } from "@/stores/collection-store";
import { activityIssues } from "./activity-issues";
import { recordCollectionIssue } from "./operation-issues";

const origin = "https://collections.example.test";
const mocks = vi.hoisted(() => ({ fetchTree: vi.fn() }));
vi.mock("@/dal/grid-api/proxy-target", () => ({ gridServiceUrl: (_service: string, href: string) => href, gridServiceOrigin: () => undefined, mediaApiUrl: (path: string) => path }));
vi.mock("@/stores/collection-store", () => ({ fetchCollectionTree: mocks.fetchTree, useCollectionStore: { getState: () => ({ countServiceUri: origin }), setState: vi.fn() } }));
vi.mock("./editing-preference", () => ({ editingAllowedAtStartup: true }));
vi.mock("./grid-api-instance", () => ({ getGridServiceOrigin: async () => origin, getGridSessionPermissions: async () => true, invalidateGridSession: vi.fn(), isGridSessionInvalidated: () => false, serviceLink: vi.fn() }));

const node = (path: string[], children: CollectionNode[] = [], actions: object[] = []) => ({ uri: "", links: [], actions,
  data: { basename: path.at(-1) ?? "", fullPath: path, children, ...(path.length && { data: { path, pathId: path.join("/").toLowerCase() } }) } }) as unknown as CollectionNode;
const desk = node(["Desk"], [], [{ name: "add-child", method: "POST", href: `${origin}/collections/Desk` }]);
const tree = (children: CollectionNode[]) => node([], children);
const issues = () => [...activityIssues.getState().entries.values()];

beforeEach(() => { vi.stubEnv("VITE_USE_MEDIA_API", "true"); activityIssues.setState({ entries: new Map(), imageIds: new Set() }); mocks.fetchTree.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("remembers a refused, lost or unconfirmed collection change, and nothing for one that is confirmed", async () => {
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

  activityIssues.setState({ entries: new Map() });
  mocks.fetchTree.mockResolvedValueOnce(before).mockResolvedValueOnce(tree([desk]));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
  await create();
  expect(issues()).toMatchObject([{ outcomeClass: "not-visible" }]);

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
