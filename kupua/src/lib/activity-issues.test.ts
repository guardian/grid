import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_KEY, ACTIVITY_LIFETIME_MS, ACTIVITY_MAX_ENTRIES, ACTIVITY_MAX_IDS, createActivityStore } from "./activity-issues";

const issue = (id: string, extra: object = {}) => ({ id, kind: "retry", plane: "metadata", outcomeClass: "uncertain" as const, imageIds: ["a"], ...extra });

describe("activity issues", () => {
  const data = new Map<string, string>();
  let writes = 0;
  let clock = 1_000;
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { writes++; data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } } as unknown as Storage;
  const create = () => createActivityStore({ storage: () => storage, now: () => clock });
  beforeEach(() => { vi.useFakeTimers(); data.clear(); writes = 0; clock = 1_000; });
  afterEach(() => { vi.useRealTimers(); });

  it("coalesces a burst of changes into one write and keeps the per-image set current", () => {
    const store = create();
    for (let index = 0; index < 50; index++) store.getState().recordIssue(issue(`i${index}`, { imageIds: [`img${index}`] }));
    expect(writes).toBe(0);
    vi.advanceTimersByTime(300);
    expect(writes).toBe(1);
    expect(store.getState().imageIds.has("img7")).toBe(true);
    store.getState().resolveIssue("i7");
    expect(store.getState().imageIds.has("img7")).toBe(false);
    store.getState().flush();
    expect(writes).toBe(2);
  });

  it("restores a stored record, counting expired and unreadable entries as dropped", () => {
    const first = create();
    first.getState().recordIssue(issue("keep"));
    first.getState().recordIssue(issue("old", { createdAt: 0 }));
    first.getState().flush();
    const record = JSON.parse(data.get(ACTIVITY_KEY)!);
    data.set(ACTIVITY_KEY, JSON.stringify({ ...record, entries: [...record.entries, { id: 3 }] }));
    clock = ACTIVITY_LIFETIME_MS + 10;
    const second = create();
    expect(second.getState().restore().map(entry => entry.id)).toEqual(["keep"]);
    expect(second.getState().dropped).toBe(2);
    expect(second.getState().imageIds.has("a")).toBe(true);
  });

  it("merges what is stored before a write that comes ahead of the restore after a reload", () => {
    const first = create();
    first.getState().recordIssue(issue("earlier"));
    first.getState().flush();
    const second = create();
    second.getState().expectRestore();
    second.getState().recordIssue(issue("new", { imageIds: ["b"] }));
    second.getState().flush();
    expect(JSON.parse(data.get(ACTIVITY_KEY)!).entries.map((entry: { id: string }) => entry.id).sort()).toEqual(["earlier", "new"]);
    expect(second.getState().restore().map(entry => entry.id)).toEqual(["earlier"]);
    expect(second.getState().dropped).toBe(0);
  });

  it("does not bring back a stored entry that was resolved before the restore ran", () => {
    const first = create();
    first.getState().recordIssue(issue("stale"));
    first.getState().recordIssue(issue("kept"));
    first.getState().flush();
    const second = create();
    second.getState().expectRestore();
    second.getState().resolveIssue("stale");
    vi.advanceTimersByTime(300);
    expect(JSON.parse(data.get(ACTIVITY_KEY)!).entries.map((entry: { id: string }) => entry.id)).toEqual(["kept"]);
    expect(second.getState().restore().map(entry => entry.id)).toEqual(["kept"]);
  });

  it("removes the key once nothing is left to remember", () => {
    const store = create();
    store.getState().recordIssue(issue("a"));
    store.getState().flush();
    store.getState().resolveIssue("a");
    store.getState().flush();
    expect(data.has(ACTIVITY_KEY)).toBe(false);
  });

  it("keeps the true count, stores at most 500 ids, and drops an oversized payload without truncating it", () => {
    const store = create();
    const ids = Array.from({ length: ACTIVITY_MAX_IDS + 20 }, (_, index) => `x${index}`);
    store.getState().recordIssue(issue("big", { imageIds: ids, payload: { text: "y".repeat(3000) } }));
    store.getState().flush();
    const [restored] = create().getState().restore();
    expect(restored).toMatchObject({ id: "big", count: ids.length, restorable: false });
    expect(restored.imageIds).toHaveLength(ACTIVITY_MAX_IDS);
    expect(restored.payload).toBeUndefined();
  });

  it("drops the oldest entries over the bound and says how many", () => {
    const store = create();
    for (let index = 0; index < ACTIVITY_MAX_ENTRIES + 5; index++) store.getState().recordIssue(issue(`i${index}`, { createdAt: clock + index }));
    store.getState().flush();
    expect(store.getState().entries.size).toBe(ACTIVITY_MAX_ENTRIES);
    expect(store.getState().dropped).toBe(5);
    expect(store.getState().entries.has("i0")).toBe(false);
  });

  it("restores once, and retries a failed write at pagehide so a resolved issue cannot come back", () => {
    const first = create();
    first.getState().recordIssue(issue("a"));
    first.getState().flush();
    let failing = true;
    const flaky = { ...storage, getItem: storage.getItem, setItem: (k: string, v: string) => { if (failing) throw new Error("quota"); data.set(k, v); }, removeItem: (k: string) => { if (failing) throw new Error("quota"); data.delete(k); } } as unknown as Storage;
    const store = createActivityStore({ storage: () => flaky, now: () => clock });
    expect(store.getState().restore().map(entry => entry.id)).toEqual(["a"]);
    expect(store.getState().restore()).toEqual([]);
    store.getState().resolveIssue("a");
    store.getState().flush();
    expect(data.has(ACTIVITY_KEY)).toBe(true);
    failing = false;
    store.getState().flush();
    expect(data.has(ACTIVITY_KEY)).toBe(false);
  });

  it("reports unsaved when storage refuses the write and keeps the entries in the page", () => {
    const refusing = createActivityStore({ storage: () => ({ ...storage, setItem: () => { throw new Error("quota"); }, removeItem: () => {} }) as unknown as Storage, now: () => clock });
    refusing.getState().recordIssue(issue("a"));
    refusing.getState().flush();
    expect(refusing.getState()).toMatchObject({ unsaved: true });
    expect(refusing.getState().entries.has("a")).toBe(true);
  });
});
