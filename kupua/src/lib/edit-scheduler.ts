import { BATCH_POLICY, EDIT_RESERVED_PERMITS, EDIT_WRITE_PERMITS } from "@/constants/tuning";

export type EditPriority = "interactive" | "automatic" | "bulk";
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
  /** Items run in submission order only against other items of the same image and family. */
  family?: string;
  /** Actions sharing a chain start their items in submission order: a later one waits until earlier ones have no waiting items. */
  chain?: object;
  /** Computed from the image's current value (append, add, remove, partial Location): held while an earlier write on the lane is uncertain. */
  dependent?: boolean;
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
  waiting: number;
  unsettled: number;
  results: Map<string, EditItemResult>;
  finish: (results: ReadonlyMap<string, EditItemResult>) => void;
}

interface Lane { entries: Entry[]; lockedUntil: number; promotions?: number }

const laneKey = (imageId: string, family?: string) => family ? `${family}\0${imageId}` : imageId;
const laneOf = (entry: { action: { spec: EditAction }; item: EditItem }) => laneKey(entry.item.imageId, entry.action.spec.family);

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
  /** Waiting entries that run ahead of their priority class because an interactive edit is queued behind them on the same lane. */
  const promoted = new Set<Entry>();
  let sequence = 0;
  let halted = false;
  let haltEpoch = 0;
  let nextStart = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let roundRobin = 0;
  const total = () => inUse.interactive + inUse.automatic + inUse.bulk;

  function settle(entry: Entry, result: EditItemResult) {
    if (entry.state === "settled") return;
    if (entry.state === "waiting") entry.action.waiting--;
    entry.state = "settled";
    promoted.delete(entry);
    const lane = lanes.get(laneOf(entry))!;
    lane.entries.splice(lane.entries.indexOf(entry), 1);
    if (result === "uncertain") {
      lane.lockedUntil = Date.now() + uncertainLockMs;
      wake(laneOf(entry), lane.lockedUntil);
    }
    if (!lane.entries.length && lane.lockedUntil <= Date.now() && !lane.promotions) lanes.delete(laneOf(entry));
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

  const held = (entry: Entry, lane: Lane) => !!entry.action.spec.dependent && lane.lockedUntil > Date.now();

  /** Re-evaluates the pool when a lane's uncertainty window ends, and drops a lane that is then empty. */
  function wake(key: string, until: number) {
    setTimeout(() => {
      const lane = lanes.get(key);
      if (lane && !lane.entries.length && lane.lockedUntil <= Date.now() && !lane.promotions) lanes.delete(key);
      pump();
    }, Math.max(0, until - Date.now()) + 1);
  }

  /** An entry may start when everything ahead of it on its lane is a held dependent edit; a running or startable item ahead keeps order. */
  function isLaneTurn(entry: Entry): boolean {
    const lane = lanes.get(laneOf(entry));
    if (!lane || held(entry, lane)) return false;
    for (const earlier of lane.entries) {
      if (earlier === entry) return true;
      if (earlier.state !== "waiting" || !held(earlier, lane)) return false;
    }
    return false;
  }

  function ready(action: ActionState): Entry | undefined {
    // Items release permits while waiting for indexing, so cap how many one action has started.
    if (action.running >= (action.spec.concurrency ?? permits * 2)) return;
    if (action.spec.chain && actions.some(other => other !== action && other.spec.chain === action.spec.chain && other.sequence < action.sequence && other.waiting > 0)) return;
    while (action.cursor < action.entries.length && action.entries[action.cursor].state !== "waiting") action.cursor++;
    let scanned = 0;
    for (let index = action.cursor; index < action.entries.length && scanned < permits * 2; index++) {
      const entry = action.entries[index];
      if (entry.state !== "waiting") continue;
      const lane = lanes.get(laneOf(entry));
      // Held edits do not count against the scan window, so they cannot hide startable work behind them.
      if (lane && held(entry, lane)) continue;
      scanned++;
      if (isLaneTurn(entry)) return entry;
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

  function firstPromoted(): Entry | undefined {
    for (const entry of promoted) {
      if (isLaneTurn(entry) && entry.action.running < (entry.action.spec.concurrency ?? permits * 2)) return entry;
    }
  }

  function choose(): { entry: Entry; grant?: (granted: boolean) => void } | undefined {
    const shared = () => inUse.automatic + inUse.bulk < permits - reserved;
    const interactive = first("interactive") ?? firstPromoted();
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
    entry.action.waiting--;
    promoted.delete(entry);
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
      const action: ActionState = { sequence: ++sequence, spec, entries: [], cursor: 0, running: 0, waiting: spec.items.length, unsettled: spec.items.length, results: new Map(), finish };
      action.entries = spec.items.map(item => ({ action, item, state: "waiting", held: false, stopRequested: false, haltEpoch: 0 }));
      if (!action.entries.length) { finish(action.results); return { done, stop: () => [] }; }
      actions.push(action);
      for (const entry of action.entries) {
        const lane = lanes.get(laneOf(entry)) ?? { entries: [], lockedUntil: 0 };
        lanes.set(laneOf(entry), lane);
        lane.entries.push(entry);
        if (lane.promotions) promoted.add(entry);
        if (halted) settle(entry, "halted");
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
    /** An interactive edit is queued for this image and family: earlier waiting work on the lane runs ahead of its priority class. */
    promote(imageId: string, family?: string) {
      const key = laneKey(imageId, family);
      const lane = lanes.get(key) ?? { entries: [], lockedUntil: 0 };
      lane.promotions = (lane.promotions ?? 0) + 1;
      lanes.set(key, lane);
      for (const entry of lane.entries) if (entry.state === "waiting") promoted.add(entry);
      pump();
    },
    /** The interactive edit that promoted this lane has finished or was stopped. */
    unpromote(imageId: string, family?: string) {
      const key = laneKey(imageId, family);
      const lane = lanes.get(key);
      if (!lane?.promotions) return;
      if (--lane.promotions) return;
      for (const entry of lane.entries) promoted.delete(entry);
      if (!lane.entries.length && lane.lockedUntil <= Date.now()) lanes.delete(key);
    },
    isLaneLocked: (imageId: string, family?: string) => (lanes.get(laneKey(imageId, family))?.lockedUntil ?? 0) > Date.now(),
    /** A write recorded before a reload may still land: later writes to that image and family are not sent until then. */
    lockLane(imageId: string, until: number, family?: string) {
      if (until <= Date.now()) return;
      const lane = lanes.get(laneKey(imageId, family)) ?? { entries: [], lockedUntil: 0 };
      lane.lockedUntil = Math.max(lane.lockedUntil, until);
      lanes.set(laneKey(imageId, family), lane);
      wake(laneKey(imageId, family), lane.lockedUntil);
    },
  };
}

export type EditScheduler = ReturnType<typeof createEditScheduler>;

/** Write families whose operations on one image must run in submission order; other families (archive) are unordered. */
export type EditFamily = "metadata" | "leases" | "collections" | "photoshoot" | "labels";

export interface EditReservation {
  ready: Promise<void>; immediate: boolean; isOpen: () => boolean;
  /** Releases the given images, or all of them: later saves on those images and this family may start. */
  release: (imageIds?: readonly string[]) => void;
  /** Admits later saves that reread their source for the given images (default all); saves relying on captured grants keep waiting. */
  releaseFresh: (imageIds?: readonly string[]) => void;
}

export const ALL_LABELS_KEY = "\u0000*";

/** Orders saves per (image, family) in submission order; one image's turn can open before the rest of its action finishes. Saves that name `keys` (labels) wait only for earlier saves sharing a key; ALL_LABELS_KEY overlaps every key. */
export function createEditGate() {
  interface Held { slots: Map<string, Slot>; blocked: number; open: () => void }
  interface Slot { key: string; entry: Held; chain: Slot[]; fresh: boolean; released: boolean; freshReleased: boolean; blockers: Set<Slot>; keys?: ReadonlySet<string> }
  const chains = new Map<string, Slot[]>();
  const overlaps = (left?: ReadonlySet<string>, right?: ReadonlySet<string>) => !left || !right || left.has(ALL_LABELS_KEY) || right.has(ALL_LABELS_KEY) || [...left].some(key => right.has(key));
  const unblock = (later: Slot, earlier: Slot) => {
    if (later.blockers.delete(earlier) && !later.blockers.size && --later.entry.blocked === 0) later.entry.open();
  };
  return {
    reserve(ids: readonly string[], family: EditFamily | undefined, fresh = false, keys?: readonly string[]): EditReservation {
      let open!: () => void;
      const ready = new Promise<void>(resolve => { open = resolve; });
      const entry: Held = { slots: new Map(), blocked: 0, open };
      const keySet = keys && new Set(keys);
      for (const imageId of family ? new Set(ids) : []) {
        const key = `${family}\0${imageId}`;
        let chain = chains.get(key);
        if (!chain) chains.set(key, chain = []);
        const slot: Slot = { key, entry, chain, fresh, released: false, freshReleased: false, blockers: new Set(), keys: keySet };
        for (const earlier of chain) if (overlaps(keySet, earlier.keys) && !(fresh && earlier.freshReleased)) slot.blockers.add(earlier);
        if (slot.blockers.size) entry.blocked++;
        chain.push(slot);
        entry.slots.set(imageId, slot);
      }
      const immediate = !entry.blocked;
      if (immediate) open();
      const select = (imageIds?: readonly string[]) => imageIds ? imageIds.flatMap(id => entry.slots.get(id) ?? []) : [...entry.slots.values()];
      return {
        ready,
        immediate,
        isOpen: () => !entry.blocked,
        release(imageIds) {
          for (const slot of select(imageIds)) {
            if (slot.released) continue;
            slot.released = true;
            if (slot.blockers.size) { slot.blockers.clear(); entry.blocked--; }
            slot.chain.splice(slot.chain.indexOf(slot), 1);
            if (!slot.chain.length) chains.delete(slot.key);
            for (const later of slot.chain) unblock(later, slot);
          }
          if (!entry.blocked) entry.open();
        },
        releaseFresh(imageIds) {
          for (const slot of select(imageIds)) {
            if (slot.released || slot.freshReleased) continue;
            slot.freshReleased = true;
            for (const later of slot.chain) if (later.fresh) unblock(later, slot);
          }
        },
      };
    },
  };
}

export type EditGate = ReturnType<typeof createEditGate>;
