import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEditScheduler, type EditItemContext } from "./edit-scheduler";

function controlled() {
  const started: string[] = [];
  const pending = new Map<string, { finish: (result: "done" | "uncertain" | "stopped") => void; context: EditItemContext }>();
  const item = (imageId: string, key = imageId) => ({
    imageId,
    run: (context: EditItemContext) => new Promise<"done" | "uncertain" | "stopped">(finish => {
      started.push(key);
      pending.set(key, { finish, context });
    }),
  });
  return { started, pending, item };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

describe("edit scheduler", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("orders work on one image while other images proceed", async () => {
    const scheduler = createEditScheduler({ permits: 4, reserved: 1 });
    const { started, pending, item } = controlled();
    scheduler.submit({ priority: "bulk", items: [item("a", "batch-a"), item("b", "batch-b")] });
    scheduler.submit({ priority: "interactive", items: [item("a", "manual-a"), item("c", "manual-c")] });
    await flush();
    expect(started).toEqual(expect.arrayContaining(["batch-a", "batch-b", "manual-c"]));
    expect(started).not.toContain("manual-a");
    pending.get("batch-a")!.finish("done");
    await flush();
    expect(started).toContain("manual-a");
  });

  it("starts an interactive save while bulk work fills its share, and resumes continuations first", async () => {
    const scheduler = createEditScheduler({ permits: 4, reserved: 1 });
    const { started, pending, item } = controlled();
    scheduler.submit({ priority: "bulk", items: ["a", "b", "c", "d", "e"].map(id => item(id)) });
    await flush();
    expect(started).toEqual(["a", "b", "c"]);
    scheduler.submit({ priority: "interactive", items: [item("x")] });
    await flush();
    expect(started).toContain("x");

    pending.get("a")!.context.release();
    await flush();
    expect(started).toContain("d");
    const resumed = vi.fn();
    void pending.get("a")!.context.reacquire().then(resumed);
    pending.get("b")!.finish("done");
    await flush();
    expect(resumed).toHaveBeenCalledWith(true);
    expect(started).not.toContain("e");
  });

  it("keeps half the permits for bulk work when automatic follow-ups flood in", async () => {
    const scheduler = createEditScheduler({ permits: 4, reserved: 0 });
    const { started, pending, item } = controlled();
    scheduler.submit({ priority: "automatic", items: ["u1", "u2", "u3", "u4", "u5", "u6"].map(id => item(id)) });
    scheduler.submit({ priority: "bulk", items: ["r1", "r2", "r3"].map(id => item(id)) });
    await flush();
    expect(started).toEqual(["u1", "u2", "u3", "u4"]);
    pending.get("u1")!.finish("done");
    pending.get("u2")!.finish("done");
    await flush();
    expect(started.slice(4)).toEqual(["r1", "r2"]);
  });

  it("alternates between concurrent bulk actions", async () => {
    const scheduler = createEditScheduler({ permits: 4, reserved: 0 });
    const { started, pending, item } = controlled();
    scheduler.submit({ priority: "bulk", items: ["a1", "a2", "a3", "a4", "a5", "a6"].map(id => item(id)) });
    scheduler.submit({ priority: "bulk", items: ["b1", "b2"].map(id => item(id)) });
    await flush();
    pending.get("a1")!.finish("done");
    pending.get("a2")!.finish("done");
    await flush();
    expect(started.slice(4)).toEqual(["b1", "a5"]);
  });

  it("starts a dependent edit held by a restored lock when that lock expires, with no other activity", async () => {
    const scheduler = createEditScheduler({ permits: 4, reserved: 0 });
    const { started, item } = controlled();
    scheduler.lockLane("a", Date.now() + 1000, "metadata");
    scheduler.submit({ priority: "interactive", family: "metadata", dependent: true, items: [item("a", "dependent")] });
    await flush();
    expect(started).toEqual([]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(started).toEqual(["dependent"]);
  });

  it("after an uncertain write sends an overwrite at once but holds a current-value-dependent edit until the window ends", async () => {
    const scheduler = createEditScheduler({ permits: 4, reserved: 0, uncertainLockMs: 1000 });
    const { started, pending, item } = controlled();
    scheduler.submit({ priority: "bulk", items: [item("a", "first")] });
    scheduler.submit({ priority: "interactive", dependent: true, items: [item("a", "waiting-dependent")] });
    scheduler.submit({ priority: "interactive", items: [item("a", "waiting-overwrite")] });
    await flush();
    pending.get("first")!.finish("uncertain");
    await flush();
    expect(started).toEqual(["first", "waiting-overwrite"]);
    pending.get("waiting-overwrite")!.finish("done");
    scheduler.submit({ priority: "interactive", dependent: true, items: [item("a", "during-dependent")] });
    scheduler.submit({ priority: "interactive", items: [item("a", "during-overwrite")] });
    await flush();
    expect(started).toEqual(["first", "waiting-overwrite", "during-overwrite"]);
    pending.get("during-overwrite")!.finish("done");
    await vi.advanceTimersByTimeAsync(1001);
    expect(started.slice(3)).toEqual(["waiting-dependent"]);
    pending.get("waiting-dependent")!.finish("done");
    await flush();
    expect(started.slice(4)).toEqual(["during-dependent"]);
  });

  it("stops only unstarted items and halts everything unsent on session failure", async () => {
    const scheduler = createEditScheduler({ permits: 2, reserved: 0 });
    const { pending, item } = controlled();
    const batch = scheduler.submit({ priority: "bulk", items: ["a", "b", "c"].map(id => item(id)) });
    await flush();
    expect(batch.stop()).toEqual(["c"]);
    // Started items see the request and may still decline before their first send.
    expect(pending.get("a")!.context.stopRequested()).toBe(true);
    pending.get("a")!.finish("stopped");
    pending.get("b")!.finish("done");
    expect(await batch.done).toEqual(new Map([["c", "stopped"], ["a", "stopped"], ["b", "done"]]));

    const next = scheduler.submit({ priority: "bulk", items: ["d", "e", "f"].map(id => item(id)) });
    await flush();
    scheduler.halt();
    pending.get("d")!.context.release();
    expect(await pending.get("d")!.context.reacquire()).toBe(false);
    pending.get("d")!.finish("done");
    expect((await Promise.race([next.done, Promise.resolve(undefined)]))).toBeUndefined();

    scheduler.resume();
    // Work started before the halt stays halted after re-authentication.
    expect(pending.get("e")!.context.stopRequested()).toBe(true);
    expect(await pending.get("e")!.context.reacquire()).toBe(false);
    pending.get("e")!.finish("done");
    expect((await next.done).get("f")).toBe("halted");

    const after = scheduler.submit({ priority: "interactive", items: [item("g")] });
    await flush();
    pending.get("g")!.finish("done");
    expect((await after.done).get("g")).toBe("done");
  });
});
