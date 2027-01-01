import { createMetadataEditExecution, type ItemJournalHooks, type MetadataEditItem, type MetadataEditReceipt, type MetadataEditObservation } from "./metadata-edit-execution";
import { containsAllPillValues } from "./metadata-pill-fields";
import { metadataWriteFingerprint, type AddLabelsCommand, type RemoveLabelCommand, type GridCommandResult, type MetadataCommand, type RightsCommand, type LeaseCommand, type ObserveRights } from "./grid-commands";
import { leaseChangeForImage, leaseSetKey, type LeaseChange } from "./lease-change";
import type { LabelListCommand, PhotoshootCommand, MembershipCommand, ArchiveCommand } from "./grid-commands";
import { BATCH_POLICY, type BatchPacing } from "./batch-execution";
import { attachedEnrichment } from "@/stores/enrichment-store";
import { isGridSessionInvalidated } from "./grid-api-instance";
import { CONFIRMATION_READS, MGET_CHUNK_SIZE } from "@/constants/tuning";
import type { EditItemContext } from "./edit-scheduler";
import { lockImageMetadata } from "./image-read-freshness";
import { readConfirmations } from "./confirmation-read";
import type { Image } from "@/types/image";

const { rightsScheduleMs: RIGHTS_READ_SCHEDULE_MS, rightsTickMs: RIGHTS_READ_TICK_MS, rightsReadTimeoutMs: RIGHTS_READ_TIMEOUT_MS } = CONFIRMATION_READS;

/** One instance per tab batches every action's Rights visibility reads. */
export function createRightsReadback(readImages: MetadataEditObservation["readImages"], onReadError?: MetadataEditObservation["onReadError"],
  readSingleImage?: MetadataEditObservation["readSingleImage"]): ObserveRights {
  type Waiting = { rights: string | undefined; metadata: string; grant: string | undefined; resolve: (seen: boolean) => void; start: number; deadline: number; due: number; onMatch?: Parameters<ObserveRights>[2] };
  const waiting = new Map<string, Waiting>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  function schedule() {
    if (running) return;
    clearTimeout(timer);
    if (waiting.size) timer = setTimeout(() => void check(), Math.max(0, Math.min(...[...waiting.values()].map(item => item.due)) - Date.now()));
  }
  async function check() {
    running = true;
    // One request per poll; later-due items wait for the next poll.
    const entries = [...waiting].filter(([, item]) => item.due <= Date.now()).sort(([, a], [, b]) => a.due - b.due).slice(0, MGET_CHUNK_SIZE);
    if (!entries.length) { running = false; schedule(); return; }
    const remaining = Math.max(1, Math.max(...entries.map(([, item]) => item.deadline - Date.now())));
    const ids = entries.map(([id]) => id);
    // A later save on the same image can register mid-round; this round only answers the waiters it read for.
    const round = new Map(entries);
    let halted = false;
    const match = (images: Image[]) => {
      if (halted || isGridSessionInvalidated()) return;
      for (const image of images) {
        const item = round.get(image.id);
        if (item && waiting.get(image.id) === item && Date.now() <= item.deadline && item.grant && attachedEnrichment(image)?.resource?.links.some(link => link.rel === "edits" && link.href === item.grant)
          && metadataWriteFingerprint(image.userMetadata?.usageRights) === item.rights) {
          item.onMatch?.(image.metadata); waiting.delete(image.id); item.resolve(true);
        }
      }
    };
    // A by-ID match releases its derived write without waiting for the rest of the round.
    // A session refusal stops later results in the round from releasing a derived write.
    const { images, byId } = await readConfirmations(ids, AbortSignal.timeout(remaining), { grouped: readImages, byId: readSingleImage },
      { onImages: match, onError: error => { halted ||= onReadError?.(error) === true; }, readTimeoutMs: RIGHTS_READ_TIMEOUT_MS });
    if (halted) {
      for (const item of waiting.values()) item.resolve(false);
      waiting.clear();
      running = false;
      return;
    }
    if (!byId) match(images);
    const now = Date.now();
    for (const [id, item] of entries) if (waiting.get(id) === item) {
      // A slow read skips missed steps rather than queueing them back to back.
      const next = RIGHTS_READ_SCHEDULE_MS.map(offset => item.start + offset).find(due => due > now);
      if (next === undefined || next >= item.deadline) { waiting.delete(id); item.resolve(false); }
      // Later reads share tab-wide ticks, so staggered actions join one request.
      else item.due = Math.ceil(next / RIGHTS_READ_TICK_MS) * RIGHTS_READ_TICK_MS;
    }
    running = false; schedule();
  }
  return (command, metadata, onMatch) => new Promise(resolve => {
    if (isGridSessionInvalidated()) { resolve(false); return; }
    const start = Date.now();
    waiting.set(command.imageId, { metadata, onMatch, rights: metadataWriteFingerprint(command.value.category ? command.value : {}),
      grant: command.resource.links.find(link => link.rel === "edits")?.href, resolve, start, due: start, deadline: start + BATCH_POLICY.observationWindowMs });
    schedule();
  });
}

export type MetadataIntent = (Pick<MetadataCommand, "fieldId" | "action" | "value">
  | { fieldId: "collections"; action: "add" | "remove" | "overwrite"; value: string[]; fillMissing?: true }
  | { fieldId: "photoshoot"; action: "overwrite"; value: string }
  | { fieldId: "archived"; action: "overwrite"; value: "archive" | "unarchive" }
  | { fieldId: "usageRights_category"; action: "overwrite"; value: RightsCommand["value"] }
  | { fieldId: "leases"; action: "overwrite"; value: LeaseChange }
  | { fieldId: "labels"; action: "add" | "remove" | "overwrite"; value: string | string[] }) & { targetIds: readonly string[]; removed?: string[] };
export type EditorCommand = MetadataCommand | AddLabelsCommand | RemoveLabelCommand | RightsCommand | LeaseCommand | LabelListCommand | PhotoshootCommand | MembershipCommand | ArchiveCommand;
export type MetadataReceipt = MetadataEditReceipt<MetadataIntent>;

export function matchesPhotoshoot(image: import("@/types/image").Image, title: string) {
  return !!image.userMetadata && (title ? image.userMetadata.photoshoot?.title === title : !image.userMetadata.photoshoot);
}

export type EditorCommandExecutor = (command: EditorCommand, observeRights?: ObserveRights, onDerivedDispatch?: import("./grid-commands").DerivedDispatch,
  cropDispatch?: undefined, canSend?: () => boolean) => Promise<GridCommandResult>;

/** Gives the item's permit back while Rights is indexed and takes a continuation permit for the derived write. */
function pooledRightsWait(observe: ObserveRights, item: EditItemContext): ObserveRights {
  return async (command, before, onMatch) => {
    item.release();
    const seen = await observe(command, before, onMatch).catch(() => false);
    if (seen !== true) return seen;
    return await item.reacquire() ? true : "halted";
  };
}

export function createMetadataOperation(
  execute: EditorCommandExecutor,
  observation: MetadataEditObservation,
  execution?: { pacing: BatchPacing; continueAfterLocalBlock?: boolean; dispatchConcurrency?: number; matchingPhotoshoots?: ReadonlySet<string>; onDerivedDispatch?: import("./grid-commands").DerivedDispatch; pool?: { scheduler: import("./edit-scheduler").EditScheduler; priority: import("./edit-scheduler").EditPriority; family?: string; chain?: object; unfinishedLimit?: number }; onQueued?: () => void; rightsReadback?: ObserveRights;
    journal?: ItemJournalHooks; restored?: ReadonlyMap<string, MetadataEditItem>; derivedAfter?: ReadonlyMap<string, string> },
  perImageIntents?: ReadonlyMap<string, MetadataIntent>,
) {
  const observeRights = execution?.rightsReadback ?? createRightsReadback(observation.readImages, observation.onReadError);
  return createMetadataEditExecution<MetadataIntent, EditorCommand>({
    dispatchConcurrency: execution?.dispatchConcurrency,
    valid: intent => intent.targetIds.length > 0 && intent.targetIds.every(id => /^[a-zA-Z0-9_-]+$/.test(id)),
    normalize: intent => intent.fieldId === "collections" ? { ...intent, value: [...intent.value] } : intent.fieldId === "usageRights_category" ? { ...intent, value: Object.freeze({ ...intent.value }) } : intent.fieldId === "archived" || intent.fieldId === "labels" || intent.fieldId === "leases" || intent.fieldId === "photoshoot" ? { ...intent }
      : { ...intent, value: typeof intent.value === "string" ? intent.value : Array.isArray(intent.value) ? [...intent.value] : Object.freeze({ ...intent.value }) },
    unsupported: () => false,
    authenticatedOnly: intent => intent.fieldId === "labels",
    metadataWitness: (image, input) => ["labels", "leases", "photoshoot", "collections", "archived"].includes((perImageIntents?.get(image.id) ?? input).fieldId)
      ? undefined : metadataWriteFingerprint(image.userMetadata?.metadata),
    command: (input, imageId, resource) => {
      const intent = perImageIntents?.get(imageId) ?? input;
      if (intent.fieldId === "archived") return { operation: "set-archive", imageId, value: intent.value === "archive" };
      if (intent.fieldId === "collections") return { operation: "edit-memberships", action: intent.action, pathIds: intent.value, imageId, ...(intent.fillMissing && { fillMissing: true }) };
      if (intent.fieldId === "photoshoot") return { operation: "edit-photoshoot", imageId, resource, value: intent.value, projectionMatches: execution?.matchingPhotoshoots?.has(imageId) === true };
      if (intent.fieldId === "leases") return { operation: "edit-leases", imageId, resource, value: leaseChangeForImage(intent.value, imageId) };
      if (intent.fieldId === "usageRights_category") {
        const derivedAfter = execution?.derivedAfter?.get(imageId);
        return { operation: "edit-rights", imageId, resource, value: intent.value, ...(derivedAfter && { derivedAfter }) };
      }
      if (intent.fieldId === "labels" && intent.action === "remove" && typeof intent.value === "string" && !intent.removed?.length) return { operation: "remove-label", imageId, resource, label: intent.value };
      if (intent.fieldId === "labels" && (intent.action !== "add" || intent.removed?.length)) {
        const values = Array.isArray(intent.value) ? intent.value : [intent.value];
        return { operation: "edit-label-list", imageId, resource, clear: intent.action === "overwrite" && !values.length,
          add: intent.action === "remove" ? [] : values, remove: intent.action === "remove" ? values : intent.removed ?? [] };
      }
      return intent.fieldId === "labels"
        ? { operation: "add-labels", imageId, resource, labels: Array.isArray(intent.value) ? intent.value : [intent.value] }
        : { operation: "edit-metadata", imageId, resource, fieldId: intent.fieldId, action: intent.action, value: intent.value, ...(intent.removed?.length && { removed: intent.removed }) };
    },
    matches: (image, intent, result) => {
      intent = perImageIntents?.get(image.id) ?? intent;
      if (intent.fieldId === "archived") return image.userMetadata?.archived === (intent.value === "archive");
      if (intent.fieldId === "collections") {
        const evidence = result && "expected" in result ? result.expected : undefined;
        if (!image.collections) return false;
        const actual = new Map(image.collections.map(member => [member.pathId, member]));
        if (actual.size !== image.collections.length) return false;
        const matchesDate = (path: string, date: unknown) => typeof date === "string" && Number.isFinite(Date.parse(date))
          && Date.parse(actual.get(path)?.actionData?.date ?? "") === Date.parse(date);
        if (Array.isArray(evidence?.filedCollections)) {
          return evidence.filedCollections.length > 0 && evidence.filedCollections.every(path => matchesDate(path, evidence[`filed:${path}`]));
        }
        return Array.isArray(evidence?.collections) && actual.size === evidence.collections.length
          && evidence.collections.every(path => {
            const date = evidence[`filed:${path}`];
            return actual.has(path) && (date === undefined || matchesDate(path, date));
          });
      }
      if (intent.fieldId === "photoshoot") return matchesPhotoshoot(image, intent.value);
      if (intent.fieldId === "leases") {
        const records = image.leases?.leases;
        const change = intent.value;
        return !!records && !!result && "expectedLeases" in result && result.expectedLeases === leaseSetKey(records)
          && !(change.kind === "remove" && records.some(item => item.id === change.id));
      }
      if (intent.fieldId === "usageRights_category") {
        const value = intent.value;
        if (metadataWriteFingerprint(image.userMetadata?.usageRights) !== metadataWriteFingerprint(value.category ? value : {})) return false;
        if (result?.outcome === "acknowledged" && result.metadataFromRights === "acknowledged" && "creator" in value) {
          return image.metadata.byline === value.creator && image.metadata.credit === value.publication
            && image.metadata.imageType === (value.category === "publisher-photography" ? "Photograph" : "Illustration");
        }
        return true;
      }
      if (intent.fieldId === "labels") {
        // The requested change only: concurrent edits of other labels must not stop this one being observed.
        const labels = image.userMetadata?.labels;
        const values = Array.isArray(intent.value) ? intent.value : [intent.value];
        if (!Array.isArray(labels)) return false;
        if (intent.action === "remove") return !values.some(value => labels.includes(value));
        if (intent.action === "overwrite") return !values.length && !labels.length;
        return containsAllPillValues(labels, values) && !intent.removed?.some(value => labels.includes(value));
      }
      if (!result || !("expected" in result) || !result.expected) return false;
      return Object.entries(result.expected).every(([field, expected]) => {
        const actual = image.metadata[field as keyof typeof image.metadata];
        if (field === "dateTaken" && typeof expected === "string" && typeof actual === "string") return Date.parse(actual) === Date.parse(expected);
        if (Array.isArray(expected)) return Array.isArray(actual) && expected.length === actual.length && (field === "subjects" ? expected.every((value, index) => actual[index] === value) : containsAllPillValues(actual, expected));
        return (actual ?? "") === expected;
      });
    },
  }, async (command, item) => {
    const canSend = item && (() => !item.stopRequested());
    if (command.operation === "edit-metadata") {
      const unlock = await lockImageMetadata(command.imageId);
      try { return await (canSend ? execute(command, undefined, undefined, undefined, canSend) : execute(command)); } finally { unlock(); }
    }
    if (command.operation !== "edit-rights") return canSend ? execute(command, undefined, undefined, undefined, canSend) : execute(command);
    const pooled = item ? pooledRightsWait(observeRights, item) : observeRights;
    const journal = execution?.journal;
    // The derived write holds the image's metadata lock from here until the command returns.
    let unlock: (() => void) | undefined;
    const observe: ObserveRights = async (rights, before, onMatch) => {
      journal?.rights?.(rights.imageId, before);
      const seen = await pooled(rights, before, onMatch);
      if (seen === true) {
        unlock = await lockImageMetadata(rights.imageId);
        // A derived write whose mark cannot be recorded is not sent: Rights stays acknowledged, derived not sent.
        if (journal?.derived?.(rights.imageId) === false) return false;
      }
      return seen;
    };
    try { return await execute(command, observe, execution?.onDerivedDispatch, undefined, canSend); } finally { unlock?.(); }
  }, observation, "connected", execution);
}