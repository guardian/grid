import { createMetadataEditExecution, type ItemJournalHooks, type MetadataEditItem, type MetadataEditReceipt, type MetadataEditObservation } from "./metadata-edit-execution";
import { containsAllPillValues } from "./metadata-pill-fields";
import { metadataWriteFingerprint, type AddLabelsCommand, type RemoveLabelCommand, type GridCommandResult, type MetadataCommand, type RightsCommand, type LeaseCommand, type ObserveRights } from "./grid-commands";
import { leaseChangeForImage, leaseSetKey, type LeaseChange } from "./lease-change";
import type { LabelListCommand, PhotoshootCommand, MembershipCommand, ArchiveCommand } from "./grid-commands";
import { BATCH_POLICY, type BatchPacing } from "./batch-execution";
import { attachedEnrichment } from "@/stores/enrichment-store";
import { isGridSessionInvalidated } from "./grid-api-instance";
import { MGET_CHUNK_SIZE } from "@/constants/tuning";
import type { EditItemContext } from "./edit-scheduler";
import { lockImageMetadata } from "./image-read-freshness";

const RIGHTS_EARLY_READ_MS = 1000;

/** One instance per tab batches every action's Rights visibility reads. */
export function createRightsReadback(readImages: MetadataEditObservation["readImages"], onReadError?: MetadataEditObservation["onReadError"]): ObserveRights {
  type Waiting = { rights: string | undefined; metadata: string; grant: string | undefined; resolve: (seen: boolean) => void; attempts: number; deadline: number; due: number; laterDue?: number; onMatch?: Parameters<ObserveRights>[2] };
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
    // Each item checks its own deadline, so the poll may wait for the latest one.
    const remaining = Math.max(1, Math.max(...entries.map(([, item]) => (item.laterDue ?? item.deadline) - Date.now())));
    try {
      const images = await readImages(entries.map(([id]) => id), AbortSignal.timeout(remaining));
      const byId = new Map(images.map(image => [image.id, image]));
      for (const [id, item] of entries) {
        const image = byId.get(id);
        if (Date.now() <= item.deadline && image && item.grant && attachedEnrichment(image)?.resource?.links.some(link => link.rel === "edits" && link.href === item.grant)
          && metadataWriteFingerprint(image.userMetadata?.usageRights) === item.rights) {
          item.onMatch?.(image.metadata); waiting.delete(id); item.resolve(true);
        }
      }
    } catch (error) {
      if (onReadError?.(error)) {
        for (const item of waiting.values()) item.resolve(false);
        waiting.clear();
        running = false;
        return;
      }
    }
    for (const [id, item] of entries) if (waiting.has(id)) {
      if (item.laterDue !== undefined && Date.now() < item.deadline) {
        item.due = Math.max(Date.now(), item.laterDue);
        item.laterDue = undefined;
        continue;
      }
      if (++item.attempts >= BATCH_POLICY.observationAttempts || Date.now() >= item.deadline) {
        waiting.delete(id); item.resolve(false);
      } else {
        const now = Date.now();
        const due = now + Math.max(BATCH_POLICY.observationIntervalMs, Math.floor((item.deadline - now) / (BATCH_POLICY.observationAttempts - item.attempts + 1)));
        if (item.attempts === 1 && due > now + RIGHTS_EARLY_READ_MS) {
          item.laterDue = due;
          item.due = now + RIGHTS_EARLY_READ_MS;
        } else item.due = due;
      }
    }
    running = false; schedule();
  }
  return (command, metadata, onMatch) => new Promise(resolve => {
    if (isGridSessionInvalidated()) { resolve(false); return; }
    waiting.set(command.imageId, { metadata, onMatch, rights: metadataWriteFingerprint(command.value.category ? command.value : {}),
      grant: command.resource.links.find(link => link.rel === "edits")?.href, resolve, attempts: 0, due: Date.now(), deadline: Date.now() + BATCH_POLICY.observationWindowMs });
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
        const expected = result && "expected" in result && result.expected?.collections;
        if (!Array.isArray(expected) || image.collections?.length !== expected.length) return false;
        const actual = new Map(image.collections.map(member => [member.pathId, member]));
        return actual.size === expected.length && expected.every(path => {
          const member = actual.get(path);
          if (!member) return false;
          const date = result && "expected" in result && result.expected?.[`filed:${path}`];
          return date === undefined || typeof date === "string" && Number.isFinite(Date.parse(date)) && Date.parse(member.actionData?.date ?? "") === Date.parse(date);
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