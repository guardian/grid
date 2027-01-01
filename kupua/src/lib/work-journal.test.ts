// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { classify, continuesRecordedWork, discardRecordedWork, inspectRecordedWork, openJournal, readJournals, resumeJournal, takeUnreadableCount } from "./work-journal";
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
  journal.set("A", { s: "sending" });
  expect(readJournals("metadata")).toEqual([{ id: journal.id, kind: "metadata", createdAt: expect.any(Number), payload: { field: "title" },
    items: { A: { s: "sending" }, B: { s: "unsent" } }, ids: ["A", "B"], checkpointAt: expect.any(Number) }]);
  expect(Object.keys(sessionStorage).sort()).toEqual([`kupua:workJournal:${journal.id}:h`, `kupua:workJournal:${journal.id}:s`]);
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
  const previous = openJournal("metadata", null, ["A"]);
  sessionStorage.setItem("kupua:workJournal:bad", "{");
  sessionStorage.setItem("kupua:workJournal:bad2", JSON.stringify({ id: "bad2", kind: "metadata", createdAt: 1, payload: null, items: { A: { s: "unsent" } } }));
  held.clear();
  takeUnreadableCount();
  const [stored] = readJournals("metadata");
  // Unreadable and old-format records are discarded, never migrated, and counted so the loss can be reported.
  expect(takeUnreadableCount()).toBe(2);
  expect(sessionStorage.getItem("kupua:workJournal:bad")).toBeNull();
  expect(sessionStorage.getItem("kupua:workJournal:bad2")).toBeNull();
  const resumed = await resumeJournal(stored, 10);
  expect(resumed?.id).toBe(previous.id);
  expect(held.has(`kupua-work:${previous.id}`)).toBe(true);
  const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota", "QuotaExceededError"); });
  // Without a record a reload cannot resume (and so cannot resend) this work.
  resumed!.set("A", { s: "sending" });
  setItem.mockRestore();
  expect(Object.keys(sessionStorage)).toEqual([]);
  resumed!.set("A", { s: "acked", result: { outcome: "acknowledged" } });
  expect(Object.keys(sessionStorage)).toEqual([]);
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

it("when the page unloads keeps marks and genuine acknowledgements, but not the not-sent endings aborted reads produce", async () => {
  fakeLocks();
  const journal = openJournal("metadata", null, ["A", "B", "C"]);
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
  journal.set("A", { s: "sending" });
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: false }));
  try {
    journal.set("A", { s: "acked", result: { outcome: "acknowledged" } });
    journal.set("B", { s: "done", final: { state: "not-started" } });
    journal.set("C", { s: "done", final: { state: "stopped" } });
    journal.set("C", { s: "sending" });
    journal.close();
    expect(readJournals("metadata")[0].items).toEqual({ A: { s: "acked", result: { outcome: "acknowledged" } }, B: { s: "unsent" }, C: { s: "sending" } });
  } finally { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); }
});

it("continues recorded work only after a reload, never in a duplicated or history-restored tab", () => {
  for (const [type, continues] of [["reload", true], ["back_forward", false], ["navigate", false]] as const) {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as PerformanceNavigationTiming]);
    expect(continuesRecordedWork()).toBe(continues);
  }
  sessionStorage.setItem("kupua:workJournal:copy", "{}");
  sessionStorage.setItem("kupua-selection", "{}");
  const sent = openJournal("metadata", null, ["A", "B", "C", "D"]);
  sent.set("A", { s: "sending" });
  sent.set("B", { s: "done", final: { imageId: "B", state: "unchanged", observation: "observed", result: { outcome: "unchanged" } } });
  sent.set("C", { s: "done", final: { imageId: "C", state: "stopped" } });
  const discarded = discardRecordedWork("not-a-reload");
  expect(Object.keys(sessionStorage)).toEqual(["kupua-selection"]);
  // What was dropped is classified first: sent without an answer, finished, never sent, and not recorded at all.
  expect(discarded.unreadable).toBe(1);
  expect(discarded.classified).toHaveLength(1);
  expect(discarded.classified[0].classification).toEqual({ counts: { safe: 1, notApplied: 2, mayHaveLanded: 1, unknown: 0 },
    ids: { safe: ["B"], notApplied: ["C", "D"], mayHaveLanded: ["A"], unknown: [] } });
  expect(inspectRecordedWork()).toEqual([]);
  vi.restoreAllMocks();
});

it("classifies an item whose recorded state is missing as unknown, not as sent", () => {
  const journal = openJournal("metadata", null, ["A", "B"]);
  journal.set("A", { s: "sending" });
  sessionStorage.setItem(`kupua:workJournal:${journal.id}:s`, `${Date.now().toString(36)}|s`);
  expect(classify(inspectRecordedWork("metadata")[0]).counts).toEqual({ safe: 0, notApplied: 0, mayHaveLanded: 1, unknown: 1 });
});

it("keeps a pending re-assert across later item states until it is sent, then forgets it", () => {
  fakeLocks();
  const items = createItemJournal(openJournal("metadata", null, ["A"]));
  const edit = { fieldId: "metadata_byline", action: "overwrite", value: "Mine", targetIds: ["A"] };
  items.reasserts([["A", { metadata_byline: edit }]]);
  items.hooks.rights?.("A", "before");
  const [record] = readJournals("metadata");
  expect(restoreJournalItems(record, ["A"]).derivedAfter.get("A")).toMatch(/^[0-9a-z]{16}$/);
  expect(restoreJournalItems(record, ["A"]).reasserts).toEqual(new Map([["A", { metadata_byline: edit }]]));
  items.reasserts([["A", undefined]]);
  expect(restoreJournalItems(readJournals("metadata")[0], ["A"]).reasserts.size).toBe(0);
  items.close();
});

it("does not resume work when the browser cannot prove this tab owns it", async () => {
  vi.stubGlobal("navigator", {});
  openJournal("metadata", null, ["A"]);
  await expect(resumeJournal(readJournals("metadata")[0], 10)).resolves.toBeUndefined();
  expect(Object.keys(sessionStorage)).toEqual([]);
});

const stored = (id: string) => (suffix: string) => `kupua:workJournal:${id}:${suffix}`;

it("restores every state it can reproduce faithfully and anything else as unknown, never as unsent", () => {
  fakeLocks();
  const ids = ["A", "B", "C", "D", "E", "F", "G"];
  const journal = openJournal("metadata", { intent: { targetIds: ids } }, ids);
  const ended = (state: string, observation: string | undefined, result?: object, extra?: object) => ({ s: "done" as const, final: { imageId: "", state, observation, result, ...extra } });
  const items = {
    A: ended("accepted-awaiting-visibility", "observed", { outcome: "acknowledged", metadataFromRights: "unknown", status: 500, expected: { credit: "x" } }, { reloadRequired: true }),
    B: ended("rejected", "deadline", { outcome: "rejected", status: 409, errorKey: "conflict" }),
    C: ended("partial", "unavailable", { outcome: "partial", expected: { labels: ["a"] }, labelSteps: { acknowledged: 1, rejected: 0, notSent: 1, uncertain: 0 } }),
    D: ended("not-started", undefined, { outcome: "blocked", reason: "reload-required" }),
    E: ended("stopped", "superseded"),
    F: { s: "acked" as const, result: { outcome: "acknowledged", expected: { labels: ["a", "b"] } } },
    G: { s: "rights" as const, before: "{\"a\":1}" },
  };
  journal.setMany(Object.entries(items).map(([id, item]) => [id, { ...item, ...("final" in item && { final: { ...item.final, imageId: id } }) }]));
  const [restored] = readJournals("metadata");
  expect(restored.items.A).toEqual({ s: "done", final: { imageId: "A", state: "accepted-awaiting-visibility", observation: "observed", result: { outcome: "acknowledged", metadataFromRights: "unknown", status: 500 }, reloadRequired: true } });
  expect(restored.items.B).toMatchObject({ final: { state: "rejected", observation: "deadline", result: { outcome: "rejected", status: 409, errorKey: "conflict" } } });
  expect(restored.items.C).toMatchObject({ final: { state: "partial", result: { expected: { labels: ["a"] }, labelSteps: { notSent: 1 } } } });
  expect(restored.items.D).toMatchObject({ final: { state: "not-started", result: { outcome: "blocked", reason: "reload-required" } } });
  expect(restored.items.E).toMatchObject({ final: { state: "stopped", observation: "superseded" } });
  expect(restored.items.F).toEqual(items.F);
  expect(restored.items.G).toEqual({ s: "rights", before: expect.stringMatching(/^[0-9a-z]{16}$/) });

  const key = stored(journal.id);
  const pageKey = key("d0");
  // Lost detail: a character that needs it reads as unknown; the ones that do not keep their meaning.
  sessionStorage.removeItem(pageKey);
  expect(Object.values(readJournals("metadata")[0].items).map(item => item.s)).toEqual(["sending", "sending", "sending", "sending", "done", "sending", "derived"]);
  // A short or missing state string: everything not recorded reads as unknown, nothing as unsent.
  sessionStorage.setItem(key("s"), `${Date.now().toString(36)}|us`);
  expect(Object.values(readJournals("metadata")[0].items).map(item => item.s)).toEqual(["unsent", "sending", ...Array(5).fill("sending")]);
  sessionStorage.removeItem(key("s"));
  expect(Object.values(readJournals("metadata")[0].items).map(item => item.s)).toEqual(Array(7).fill("sending"));
  sessionStorage.setItem(key("s"), "not a state");
  expect(Object.values(readJournals("metadata")[0].items).map(item => item.s)).toEqual(Array(7).fill("sending"));
});

it("reports a record it cannot start, removes the header first and sweeps leftovers at restore", () => {
  fakeLocks();
  const abandoned = vi.fn();
  const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota", "QuotaExceededError"); });
  const unrecorded = openJournal("metadata", null, ["A", "B"], { onAbandon: abandoned });
  quota.mockRestore();
  expect(abandoned).toHaveBeenCalledOnce();
  expect(abandoned).toHaveBeenCalledWith({ id: unrecorded.id, kind: "metadata", count: 2, lastCheckpointAt: expect.any(Number) });
  expect(unrecorded.set("A", { s: "sending" })).toBe(true);
  expect(Object.keys(sessionStorage)).toEqual([]);

  // The reported checkpoint is the last write that succeeded, not the one that failed.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1_000_000);
  const later = vi.fn();
  const running = openJournal("metadata", null, ["A"], { onAbandon: later });
  vi.setSystemTime(2_000_000);
  running.set("A", { s: "sending" });
  vi.setSystemTime(3_000_000);
  const refuse = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota", "QuotaExceededError"); });
  running.set("A", { s: "acked", result: { outcome: "acknowledged" } });
  refuse.mockRestore();
  expect(later).toHaveBeenCalledWith(expect.objectContaining({ lastCheckpointAt: 2_000_000 }));
  running.close();
  vi.useRealTimers();

  const journal = openJournal("metadata", null, ["A"]);
  journal.set("A", { s: "rights", before: "x" });
  const order: string[] = [];
  const original = Storage.prototype.removeItem;
  const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key: string) { order.push(key.split(":").at(-1)!); original.call(this, key); });
  journal.close();
  remove.mockRestore();
  expect(order[0]).toBe("h");
  // A header-less set is never resumed, and its leftovers are swept.
  sessionStorage.setItem(`kupua:workJournal:${journal.id}:s`, "x|u");
  sessionStorage.setItem(`kupua:workJournal:${journal.id}:d0`, "{}");
  expect(readJournals("metadata")).toEqual([]);
  expect(Object.keys(sessionStorage)).toEqual([]);
});

it("restores a blocked item that settled with an observation, and never resumes a Full frame record it cannot rewrite or remove", async () => {
  fakeLocks();
  const journal = openJournal("metadata", { intent: { targetIds: ["A", "B"] } }, ["A", "B"]);
  journal.set("A", { s: "done", final: { imageId: "A", state: "not-started", observation: "unavailable", result: { outcome: "blocked", reason: "unavailable" } } });
  journal.set("B", { s: "done", final: { imageId: "B", state: "stopped", observation: "deadline" } });
  expect(readJournals("metadata")[0].items).toMatchObject({ A: { s: "done", final: { state: "not-started", observation: "unavailable", result: { reason: "unavailable" } } }, B: { s: "done", final: { state: "stopped", observation: "deadline" } } });
  journal.close();

  sessionStorage.setItem("kupua:workJournal:ff", JSON.stringify({ id: "ff", kind: "full-frame", createdAt: 1, payload: { commands: [{ imageId: "A" }] }, items: { A: { s: "unsent" } } }));
  const resumedRecord = readJournals("full-frame")[0];
  const refuse = () => { throw new DOMException("Quota", "QuotaExceededError"); };
  // Storage refuses the initial rewrite and the removal too: the stored record still reads as unsent.
  const spies = [vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse), vi.spyOn(Storage.prototype, "removeItem").mockImplementation(refuse)];
  try {
    const resumed = await resumeJournal(resumedRecord, 10);
    expect(resumed!.set("A", { s: "sending", at: 1 })).toBe(false);
  } finally { spies.forEach(spy => spy.mockRestore()); }
});
