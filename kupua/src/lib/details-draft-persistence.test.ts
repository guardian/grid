import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFTS_KEY, DRAFTS_LIFETIME_MS, DRAFTS_MAX_DRAFT_BYTES, DRAFTS_MAX_IMAGES, createDetailsDraftStore, draftKey } from "./details-draft-persistence";

describe("details draft persistence", () => {
  const data = new Map<string, string>();
  let writes = 0;
  let clock = 1_000;
  let failWrites = false;
  const storage = { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { if (failWrites) throw new Error("quota"); writes++; data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); } } as unknown as Storage;
  const create = () => createDetailsDraftStore({ storage: () => storage, now: () => clock });
  const stored = () => JSON.parse(data.get(DRAFTS_KEY)!) as { v: number; drafts: { imageId: string; fieldId: string; value: string }[] };
  beforeEach(() => { vi.useFakeTimers(); data.clear(); writes = 0; clock = 1_000; failWrites = false; });
  afterEach(() => { vi.useRealTimers(); });

  it("writes once, one second after the last change, and never per keystroke", () => {
    const store = create();
    for (let index = 1; index <= 30; index++) { store.getState().put("a", "metadata_credit", "Old", "x".repeat(index)); vi.advanceTimersByTime(900); }
    expect(writes).toBe(0);
    vi.advanceTimersByTime(100);
    expect(writes).toBe(1);
    expect(stored().drafts[0].value).toBe("x".repeat(30));
  });

  it("flushes at once on blur or pagehide and removes the key when no draft is left", () => {
    const store = create();
    const revision = store.getState().put("a", "metadata_credit", "Old", "New");
    store.getState().flush();
    expect(writes).toBe(1);
    store.getState().remove("a", "metadata_credit", revision);
    store.getState().flush();
    expect(data.has(DRAFTS_KEY)).toBe(false);
  });

  it("restores only what it parsed once, and a stale revision does not clear a newer draft", () => {
    const first = create();
    const stale = first.getState().put("a", "metadata_credit", "Old", "First");
    first.getState().put("a", "metadata_credit", "Old", "Second");
    first.getState().remove("a", "metadata_credit", stale);
    first.getState().flush();
    const second = create();
    second.getState().restore();
    expect(second.getState().restored.get(draftKey("a", "metadata_credit"))).toMatchObject({ baseline: "Old", value: "Second" });
  });

  it("deletes and counts unreadable or invalid data instead of throwing", () => {
    for (const bad of ["{not json", JSON.stringify({ v: 2, drafts: [] }), JSON.stringify({ v: 1, drafts: "x" })]) {
      data.set(DRAFTS_KEY, bad);
      const store = create();
      expect(() => store.getState().restore()).not.toThrow();
      expect(data.has(DRAFTS_KEY)).toBe(false);
      expect(store.getState().invalid).toBe(1);
      expect(store.getState().restored.size).toBe(0);
    }
  });

  it("drops expired drafts and counts a malformed draft without losing the rest", () => {
    const first = create();
    first.getState().put("a", "metadata_credit", "", "keep");
    first.getState().flush();
    const record = stored();
    data.set(DRAFTS_KEY, JSON.stringify({ ...record, drafts: [...record.drafts, { imageId: 3 }] }));
    const second = create();
    second.getState().restore();
    expect([...second.getState().restored.values()].map(draft => draft.value)).toEqual(["keep"]);
    expect(second.getState().invalid).toBe(1);
    clock += DRAFTS_LIFETIME_MS;
    const third = create();
    third.getState().restore();
    expect(third.getState().restored.size).toBe(0);
  });

  it("keeps an oversized draft in memory but never stores it, and does not leave an older copy to restore", () => {
    const store = create();
    store.getState().put("a", "metadata_description", "", "short");
    store.getState().flush();
    store.getState().put("a", "metadata_description", "", "x".repeat(DRAFTS_MAX_DRAFT_BYTES));
    store.getState().flush();
    expect(data.has(DRAFTS_KEY)).toBe(false);
    expect(store.getState().unrestorable.has(draftKey("a", "metadata_description"))).toBe(true);
    store.getState().put("a", "metadata_description", "", "short again");
    store.getState().flush();
    expect(store.getState().unrestorable.size).toBe(0);
  });

  it("bounds images and total size, preferring the newest drafts and flagging the rest", () => {
    const store = create();
    for (let index = 0; index < DRAFTS_MAX_IMAGES + 2; index++) { clock++; store.getState().put(`img${index}`, "metadata_credit", "", "v"); }
    store.getState().flush();
    expect(new Set(stored().drafts.map(draft => draft.imageId)).size).toBe(DRAFTS_MAX_IMAGES);
    expect(store.getState().unrestorable.has(draftKey("img0", "metadata_credit"))).toBe(true);
    expect(store.getState().unrestorable.has(draftKey(`img${DRAFTS_MAX_IMAGES + 1}`, "metadata_credit"))).toBe(false);
    const big = create();
    for (let index = 0; index < 10; index++) { clock++; big.getState().put(`big${index}`, "metadata_description", "", "y".repeat(15_000)); }
    big.getState().flush();
    expect(data.get(DRAFTS_KEY)!.length).toBeLessThanOrEqual(128 * 1024);
    expect(big.getState().unrestorable.has(draftKey("big0", "metadata_description"))).toBe(true);
  });

  it("merges what is stored before an early write after a reload and lets an early remove stick", () => {
    const first = create();
    first.getState().put("a", "metadata_credit", "", "earlier");
    first.getState().put("b", "metadata_credit", "", "stale");
    first.getState().flush();
    const second = create();
    second.getState().expectRestore();
    second.getState().put("c", "metadata_credit", "", "fresh");
    second.getState().remove("b", "metadata_credit");
    second.getState().flush();
    expect(stored().drafts.map(draft => draft.imageId).sort()).toEqual(["a", "c"]);
    second.getState().restore();
    expect([...second.getState().restored.keys()].sort()).toEqual([draftKey("a", "metadata_credit")]);
  });

  it("restores nothing for a tab that was not reloaded and clears its copy of the key", () => {
    const first = create();
    first.getState().put("a", "metadata_credit", "", "secret");
    first.getState().flush();
    const copied = create();
    copied.getState().discardStored();
    expect(data.has(DRAFTS_KEY)).toBe(false);
    copied.getState().restore();
    expect(copied.getState().restored.size).toBe(0);
  });

  it("flags drafts as not restorable when storage refuses the write, and leaves no older copy to restore", () => {
    const store = create();
    store.getState().put("a", "metadata_credit", "", "older");
    store.getState().flush();
    expect(data.has(DRAFTS_KEY)).toBe(true);
    failWrites = true;
    store.getState().put("a", "metadata_credit", "", "value");
    store.getState().flush();
    expect(store.getState().unrestorable.has(draftKey("a", "metadata_credit"))).toBe(true);
    expect(data.has(DRAFTS_KEY)).toBe(false);
  });

  it("counts bytes, not characters, against the per-draft limit", () => {
    const store = create();
    store.getState().put("a", "metadata_description", "", "字".repeat(8_000));
    store.getState().flush();
    expect(data.has(DRAFTS_KEY)).toBe(false);
    expect(store.getState().unrestorable.has(draftKey("a", "metadata_description"))).toBe(true);
  });
});
