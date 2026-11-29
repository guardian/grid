// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { continuesRecordedWork, forgetRecordedWork, openJournal, readJournals, resumeJournal } from "./work-journal";
import { createItemJournal, restoreJournalItems } from "./metadata-edit-execution";

const held = new Set<string>();
function fakeLocks() {
  vi.stubGlobal("navigator", { locks: { request: (name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: (lock: object | null) => Promise<void>) => {
    if (held.has(name)) {
      if (options.ifAvailable) return callback(null);
      return new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
    }
    held.add(name);
    return callback({}).finally(() => held.delete(name));
  } } });
}

afterEach(() => { sessionStorage.clear(); held.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("records each item before its write, holds the work for this tab and forgets it when done", async () => {
  fakeLocks();
  const journal = openJournal("metadata", { field: "title" }, ["A", "B"]);
  journal.set("A", { s: "sending", at: 5 });
  expect(readJournals("metadata")).toEqual([{ id: journal.id, kind: "metadata", createdAt: expect.any(Number), payload: { field: "title" },
    items: { A: { s: "sending", at: 5 }, B: { s: "unsent" } } }]);
  expect(readJournals("full-frame")).toEqual([]);
  await Promise.resolve();
  // A duplicated tab copies sessionStorage but cannot claim work this tab still owns.
  const [copy] = readJournals("metadata");
  await expect(resumeJournal(copy, 10)).resolves.toBeUndefined();
  expect(readJournals("metadata")).toEqual([]);
  journal.close();
  await vi.waitFor(() => expect(held.size).toBe(0));
});

it("claims released work after a reload and drops the record when storage refuses a write", async () => {
  fakeLocks();
  sessionStorage.setItem("kupua:workJournal:old", JSON.stringify({ id: "old", kind: "metadata", createdAt: 1, payload: null, items: { A: { s: "unsent" } } }));
  sessionStorage.setItem("kupua:workJournal:bad", "{");
  const [stored] = readJournals("metadata");
  expect(sessionStorage.getItem("kupua:workJournal:bad")).toBeNull();
  const resumed = await resumeJournal(stored, 10);
  expect(resumed?.id).toBe("old");
  expect(held.has("kupua-work:old")).toBe(true);
  const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota", "QuotaExceededError"); });
  // Without a record a reload cannot resume (and so cannot resend) this work.
  resumed!.set("A", { s: "sending", at: 2 });
  setItem.mockRestore();
  expect(sessionStorage.getItem("kupua:workJournal:old")).toBeNull();
  resumed!.set("A", { s: "acked" });
  expect(sessionStorage.getItem("kupua:workJournal:old")).toBeNull();
});

it("never leaves a record that reads as unsent after a failed write, also while the page unloads", () => {
  fakeLocks();
  const journal = openJournal("metadata", null, ["A"]);
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: false }));
  const spies: Array<{ mockRestore: () => void }> = [];
  try {
    const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota", "QuotaExceededError"); });
    spies.push(quota);
    // The old record is dropped, so a reload cannot resume (and so cannot resend) this work; sending may go on.
    expect(journal.set("A", { s: "sending", at: 1 })).toBe(true);
    quota.mockRestore();
    expect(readJournals("metadata")).toEqual([]);
    // If the stale record cannot be removed either, the caller must not send.
    const stuck = openJournal("metadata", null, ["B"]);
    spies.push(vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota", "QuotaExceededError"); }));
    spies.push(vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("blocked"); }));
    expect(stuck.set("B", { s: "sending", at: 2 })).toBe(false);
    expect(stuck.set("B", { s: "derived", at: 3 })).toBe(false);
  } finally {
    for (const spy of spies) spy.mockRestore();
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  }
});

it("keeps the record as it was when the page unloads, except for writes still being sent", async () => {
  fakeLocks();
  const journal = openJournal("metadata", null, ["A", "B"]);
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
  journal.set("A", { s: "acked" });
  // A real unload aborts in-flight reads; their "not sent" endings must not stop the next page continuing them.
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: false }));
  journal.set("B", { s: "done", final: { state: "not-started" } });
  journal.set("A", { s: "sending", at: 1 });
  journal.close();
  expect(readJournals("metadata")[0].items).toEqual({ A: { s: "sending", at: 1 }, B: { s: "unsent" } });
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
});

it("continues recorded work only after a reload, never in a duplicated or history-restored tab", () => {
  for (const [type, continues] of [["reload", true], ["back_forward", false], ["navigate", false]] as const) {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as PerformanceNavigationTiming]);
    expect(continuesRecordedWork()).toBe(continues);
  }
  sessionStorage.setItem("kupua:workJournal:copy", "{}");
  sessionStorage.setItem("kupua-selection", "{}");
  forgetRecordedWork();
  expect(Object.keys(sessionStorage)).toEqual(["kupua-selection"]);
  vi.restoreAllMocks();
});

it("keeps a pending re-assert across later item states until it is sent, then forgets it", () => {
  fakeLocks();
  const items = createItemJournal(openJournal("metadata", null, ["A"]));
  const edit = { fieldId: "metadata_byline", action: "overwrite", value: "Mine", targetIds: ["A"] };
  items.reasserts([["A", { metadata_byline: edit }]]);
  items.hooks.rights?.("A", "before");
  const [record] = readJournals("metadata");
  expect(restoreJournalItems(record, ["A"])).toMatchObject({ derivedAfter: new Map([["A", "before"]]), reasserts: new Map([["A", { metadata_byline: edit }]]) });
  items.reasserts([["A", undefined]]);
  expect(restoreJournalItems(readJournals("metadata")[0], ["A"]).reasserts.size).toBe(0);
  items.close();
});

it("does not resume work when the browser cannot prove this tab owns it", async () => {
  vi.stubGlobal("navigator", {});
  sessionStorage.setItem("kupua:workJournal:old", JSON.stringify({ id: "old", kind: "metadata", createdAt: 1, payload: null, items: {} }));
  await expect(resumeJournal(readJournals("metadata")[0], 10)).resolves.toBeUndefined();
});
