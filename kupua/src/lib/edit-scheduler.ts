import { BATCH_POLICY, EDIT_RESERVED_PERMITS, EDIT_WRITE_PERMITS } from "@/constants/tuning";

export type EditPriority = "interactive" | "automatic" | "bulk";
/** Photoshoot can change other images' rights, so it is ordered against Rights actions across images. */
export type EditOrdering = "rights" | "photoshoot";
export type EditItemResult = "done" | "uncertain" | "stopped" | "lane-uncertain" | "halted";

export interface EditItemContext {
  /** Gives the write permit back while waiting on something other than a write, e.g. indexing. */
  release: () => void;
  /** Takes a permit again ahead of new items; false once the scheduler has halted. */
  reacquire: () => Promise<boolean>;
  backoff: (ms: number) => void;
  /** True once the action was stopped after this item started; an item that has not sent yet should return "stopped". */
  stopRequested: () => boolean;
}

export interface EditItem {
  imageId: string;
  /** Called holding a write permit and the image's lane; "uncertain" means a write may or may not have landed. */
  run: (context: EditItemContext) => Promise<"done" | "uncertain" | "stopped">;
}

export interface EditAction {
  priority: EditPriority;
  ordering?: EditOrdering;
  items: readonly EditItem[];
  concurrency?: number;
  onSettled?: (imageId: string, result: EditItemResult) => void;
}

interface Entry {
  action: ActionState;
  item: EditItem;
  state: "waiting" | "running" | "settled";
  held: boolean;
  stopRequested: boolean;
  haltEpoch: number;
}

interface ActionState {
  sequence: number;
  spec: EditAction;
  entries: Entry[];
  cursor: number;
  running: number;
  unsettled: number;
  results: Map<string, EditItemResult>;
  finish: (results: ReadonlyMap<string, EditItemResult>) => void;
}

interface Lane { entries: Entry[]; lockedUntil: number }

export const EDIT_SCHEDULER_DEFAULTS = Object.freeze({
  permits: EDIT_WRITE_PERMITS,
  reserved: EDIT_RESERVED_PERMITS,
  uncertainLockMs: BATCH_POLICY.commandTimeoutMs * 2,
});

export function createEditScheduler(options: Partial<{ permits: number; reserved: number; uncertainLockMs: number }> = {}) {
  const { permits, reserved, uncertainLockMs } = { ...EDIT_SCHEDULER_DEFAULTS, ...options };
  const actions: ActionState[] = [];
  const lanes = new Map<string, Lane>();
  const inUse: Record<EditPriority, number> = { interactive: 0, automatic: 0, bulk: 0 };
  const continuations: { entry: Entry; grant: (granted: boolean) => void }[] = [];
  let sequence = 0;
  let halted = false;
  let haltEpoch = 0;
  let nextStart = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let roundRobin = 0;
  const total = () => inUse.interactive + inUse.automatic + inUse.bulk;

  function settle(entry: Entry, result: EditItemResult) {
    if (entry.state === "settled") return;
    entry.state = "settled";
    const lane = lanes.get(entry.item.imageId)!;
    lane.entries.splice(lane.entries.indexOf(entry), 1);
    if (result === "uncertain") {
      lane.lockedUntil = Date.now() + uncertainLockMs;
      for (const waiting of [...lane.entries]) settle(waiting, "lane-uncertain");
    }
    if (!lane.entries.length && lane.lockedUntil <= Date.now()) lanes.delete(entry.item.imageId);
    const action = entry.action;
    action.results.set(entry.item.imageId, result);
    action.spec.onSettled?.(entry.item.imageId, result);
    if (--action.unsettled === 0) {
      actions.splice(actions.indexOf(action), 1);
      action.finish(action.results);
    }
  }

  function take(entry: Entry) {
    entry.held = true;
    inUse[entry.action.spec.priority]++;
  }

  function give(entry: Entry) {
    if (!entry.held) return;
    entry.held = false;
    inUse[entry.action.spec.priority]--;
  }

  function orderingReady(action: ActionState) {
    const { ordering } = action.spec;
    if (!ordering) return true;
    return !actions.some(other => other.sequence < action.sequence
      && (other.spec.ordering === "photoshoot" || ordering === "photoshoot" && other.spec.ordering === "rights"));
  }

  function ready(action: ActionState): Entry | undefined {
    // Items release permits while waiting for indexing, so cap how many one action has started.
    if (action.running >= (action.spec.concurrency ?? permits * 2) || !orderingReady(action)) return;
    while (action.cursor < action.entries.length && action.entries[action.cursor].state !== "waiting") action.cursor++;
    let scanned = 0;
    for (let index = action.cursor; index < action.entries.length && scanned < permits * 2; index++) {
      const entry = action.entries[index];
      if (entry.state !== "waiting") continue;
      scanned++;
      if (lanes.get(entry.item.imageId)!.entries[0] === entry) return entry;
    }
  }

  function first(priority: EditPriority): Entry | undefined {
    const candidates = actions.filter(action => action.spec.priority === priority);
    if (priority !== "bulk") {
      for (const action of candidates) { const entry = ready(action); if (entry) return entry; }
      return;
    }
    for (let offset = 0; offset < candidates.length; offset++) {
      const index = (roundRobin + offset) % candidates.length;
      const entry = ready(candidates[index]);
      if (entry) { roundRobin = index + 1; return entry; }
    }
  }

  function choose(): { entry: Entry; grant?: (granted: boolean) => void } | undefined {
    const shared = () => inUse.automatic + inUse.bulk < permits - reserved;
    const interactive = first("interactive");
    if (interactive) return { entry: interactive };
    const index = continuations.findIndex(({ entry }) => entry.action.spec.priority === "interactive" || shared());
    if (index >= 0) return continuations.splice(index, 1)[0];
    if (!shared()) return;
    if (inUse.bulk < Math.floor(permits / 2)) { const bulk = first("bulk"); if (bulk) return { entry: bulk }; }
    const automatic = first("automatic") ?? first("bulk");
    return automatic && { entry: automatic };
  }

  function start(entry: Entry) {
    entry.state = "running";
    entry.haltEpoch = haltEpoch;
    entry.action.running++;
    take(entry);
    const context: EditItemContext = {
      release() { give(entry); pump(); },
      reacquire() {
        // Work started before a halt never continues, even after resume().
        if (halted || entry.haltEpoch !== haltEpoch) return Promise.resolve(false);
        if (entry.held) return Promise.resolve(true);
        return new Promise(grant => { continuations.push({ entry, grant }); pump(); });
      },
      backoff(ms) { nextStart = Math.max(nextStart, Date.now() + ms); },
      stopRequested: () => entry.stopRequested || entry.haltEpoch !== haltEpoch,
    };
    void Promise.resolve().then(() => entry.item.run(context)).catch(() => "uncertain" as const).then(result => {
      give(entry);
      entry.action.running--;
      settle(entry, result);
      pump();
    });
  }

  function pump() {
    clearTimeout(timer);
    if (halted) return;
    const delay = nextStart - Date.now();
    if (delay > 0) { timer = setTimeout(pump, delay); return; }
    while (total() < permits) {
      const next = choose();
      if (!next) break;
      if (next.grant) { take(next.entry); next.grant(true); } else start(next.entry);
    }
  }

  return {
    submit(spec: EditAction): { done: Promise<ReadonlyMap<string, EditItemResult>>; stop: (imageIds?: readonly string[]) => string[] } {
      let finish!: ActionState["finish"];
      const done = new Promise<ReadonlyMap<string, EditItemResult>>(resolve => { finish = resolve; });
      const action: ActionState = { sequence: ++sequence, spec, entries: [], cursor: 0, running: 0, unsettled: spec.items.length, results: new Map(), finish };
      action.entries = spec.items.map(item => ({ action, item, state: "waiting", held: false, stopRequested: false, haltEpoch: 0 }));
      if (!action.entries.length) { finish(action.results); return { done, stop: () => [] }; }
      actions.push(action);
      for (const entry of action.entries) {
        const lane = lanes.get(entry.item.imageId) ?? { entries: [], lockedUntil: 0 };
        lanes.set(entry.item.imageId, lane);
        lane.entries.push(entry);
        if (halted) settle(entry, "halted");
        else if (lane.lockedUntil > Date.now()) settle(entry, "lane-uncertain");
      }
      pump();
      return {
        done,
        stop(imageIds) {
          const only = imageIds && new Set(imageIds);
          const covered = action.entries.filter(entry => !only || only.has(entry.item.imageId));
          for (const entry of covered) if (entry.state === "running") entry.stopRequested = true;
          const stopped = covered.filter(entry => entry.state === "waiting");
          for (const entry of stopped) settle(entry, "stopped");
          pump();
          return stopped.map(entry => entry.item.imageId);
        },
      };
    },
    halt() {
      if (halted) return;
      halted = true;
      haltEpoch++;
      clearTimeout(timer);
      for (const { grant } of continuations.splice(0)) grant(false);
      for (const action of [...actions]) for (const entry of action.entries) if (entry.state === "waiting") settle(entry, "halted");
    },
    /** After re-authentication: new work may run; halted work stays unsent and is never replayed. */
    resume() {
      if (!halted) return;
      halted = false;
      pump();
    },
    isLaneLocked: (imageId: string) => (lanes.get(imageId)?.lockedUntil ?? 0) > Date.now(),
    /** A write recorded before a reload may still land: later writes to that image are not sent until then. */
    lockLane(imageId: string, until: number) {
      if (until <= Date.now()) return;
      const lane = lanes.get(imageId) ?? { entries: [], lockedUntil: 0 };
      lane.lockedUntil = Math.max(lane.lockedUntil, until);
      lanes.set(imageId, lane);
    },
    inUse: () => ({ ...inUse }),
  };
}

export type EditScheduler = ReturnType<typeof createEditScheduler>;

export interface EditReservation {
  ready: Promise<void>; immediate: boolean; isOpen: () => boolean; release: () => void;
  /** Admits later saves that reread their source; saves relying on captured grants keep waiting. */
  releaseFresh: () => void;
}

/** Admits whole actions in submission order wherever they touch the same image, or Rights/photoshoot ordering applies. */
export function createEditGate() {
  type Held = { ids: ReadonlySet<string>; ordering?: EditOrdering; fresh: boolean; freshReleased: boolean; blockers: Set<Held>; open: () => void; released: boolean };
  const held: Held[] = [];
  const conflicts = (earlier: Held, later: Held) => {
    if (earlier.ordering === "photoshoot" && later.ordering || later.ordering === "photoshoot" && earlier.ordering) return true;
    const [small, large] = earlier.ids.size < later.ids.size ? [earlier.ids, later.ids] : [later.ids, earlier.ids];
    for (const id of small) if (large.has(id)) return true;
    return false;
  };
  return {
    reserve(ids: readonly string[], ordering?: EditOrdering, fresh = false): EditReservation {
      let open!: () => void;
      const ready = new Promise<void>(resolve => { open = resolve; });
      const entry: Held = { ids: new Set(ids), ordering, fresh, freshReleased: false, blockers: new Set(), open, released: false };
      for (const earlier of held) if (!(fresh && earlier.freshReleased) && conflicts(earlier, entry)) entry.blockers.add(earlier);
      held.push(entry);
      if (!entry.blockers.size) open();
      return {
        ready,
        immediate: !entry.blockers.size,
        isOpen: () => entry.released || !entry.blockers.size,
        release() {
          if (entry.released) return;
          entry.released = true;
          entry.open();
          held.splice(held.indexOf(entry), 1);
          for (const later of held) if (later.blockers.delete(entry) && !later.blockers.size) later.open();
        },
        releaseFresh() {
          if (entry.released || entry.freshReleased) return;
          entry.freshReleased = true;
          for (const later of held) if (later.fresh && later.blockers.delete(entry) && !later.blockers.size) later.open();
        },
      };
    },
  };
}

export type EditGate = ReturnType<typeof createEditGate>;
