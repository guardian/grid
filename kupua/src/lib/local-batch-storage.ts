import { z } from "zod";
import { create } from "zustand";
import type { UploadAttempt, UploadBatch, UploadFollowup } from "@/stores/upload-jobs-store";
import { NOT_CONFIRMED, NOT_SAVED } from "./outcome-wording";

export const BATCH_STORAGE_PREFIX = "kupua:uploadBatch:v2:";
export const BATCH_STORAGE_BUDGET = 2 * 1024 * 1024;
export const HISTORY_STORAGE_BUDGET = 1024 * 1024;
const OUT_OF_SPACE = "Local descriptor budget exhausted";

export const useLocalPersistenceStore = create<{
  batchIssues: Readonly<Record<string, string>>;
  descriptorIssue: string | null;
  historyIssue: string | null;
}>(() => ({ batchIssues: {}, descriptorIssue: null, historyIssue: null }));

const imageId = z.string().regex(/^[a-f0-9]{40}$/);
const attemptSchema = z.object({
  id: z.string().min(1), name: z.string(), size: z.number().int().nonnegative(),
  phase: z.enum(["waiting", "preparing", "transferring", "processing", "visibility", "complete", "deleted-duplicate", "restored-duplicate", "failed", "blocked", "uncertain", "interrupted"]),
  processingComplete: z.boolean().optional(), notificationDismissed: z.boolean().optional(),
  knownRestoredDuplicate: z.literal(true).optional(),
  alreadyInGrid: z.literal(true).optional(),
  recoveredByVisibility: z.literal(true).optional(),
  presets: z.array(z.string()).readonly().optional(), metadataNeedsAttention: z.literal(true).optional(),
  followupNeeds: z.array(z.object({
    kind: z.enum(["description", "labels"]), outcome: z.enum(["not-sent", "unconfirmed", "interrupted"]), count: z.number().int().positive().optional(),
    cause: z.enum(["editing-off", "session-lost"]).optional(), lostAt: z.number().optional(),
  })).max(2).readonly().optional(),
  serverError: z.string().optional(),
});

// A true ID refers to this attempt's status ID; absence still means unknown.
const idRef = z.union([z.literal(true), imageId]).optional();
const storedAttempt = z.tuple([
  attemptSchema.shape.id, attemptSchema.shape.name, attemptSchema.shape.size, attemptSchema.shape.phase,
  attemptSchema.omit({ id: true, name: true, size: true, phase: true }).extend({
    s: imageId.optional(), i: idRef, m: z.number().int().nonnegative().optional(),
    earlyCaption: z.unknown().optional(),
    r: z.object({
      o: z.enum(["accepted", "blocked", "failed", "uncertain"]), t: z.enum(["preparation", "transfer", "queued"]), i: idRef,
      q: z.enum(["acknowledged", "blocked", "rejected", "uncertain"]).optional(),
      f: z.enum(["server", "failed", "size", "session"]).optional(), l: z.number().optional(), b: z.number().optional(), h: z.number().optional(),
      u: z.literal(true).optional(),
    }).optional(),
  }),
]);

const descriptorSchema = z.object({
  version: z.literal(2),
  id: z.string().regex(/^local-[a-zA-Z0-9-]+$/),
  createdAt: z.number().int().nonnegative(),
  revision: z.number().int().positive(),
  messages: z.array(z.string()),
  attempts: z.array(storedAttempt),
});
const restoreSchema = descriptorSchema.refine(({ attempts, messages }) => attempts.every(([, , , , { s, i, m, r }]) =>
  (s !== undefined || (i !== true && r?.i !== true)) && (m === undefined || m < messages.length)),
"An upload attempt references missing recovery data.");

type StoredAttempt = z.input<typeof storedAttempt>;
type Descriptor = z.output<typeof descriptorSchema>;
const interruptedPhases = new Set(["waiting", "preparing", "transferring", "processing", "visibility"]);
const legacyCaption = z.object({ receipt: z.object({ pending: z.boolean(), attention: z.boolean(), notSent: z.literal(true).optional() }) });
const encodeIdRef = (statusId: string | undefined, id: string | undefined) => id !== undefined && id === statusId ? true : id;

function encodeBatch(batch: UploadBatch, revision: number): z.input<typeof descriptorSchema> {
  const messages = new Map<string, number>();
  const attempts = batch.attempts.map((attempt): StoredAttempt => {
    const { id, name, size, phase, statusId, imageId, message, submission, followups, interrupted } = attempt;
    const details: StoredAttempt[4] = {};
    if (statusId !== undefined) details.s = statusId;
    if (imageId !== undefined) details.i = encodeIdRef(statusId, imageId);
    if (message !== undefined) {
      let messageIndex = messages.get(message);
      if (messageIndex === undefined) {
        messageIndex = messages.size;
        messages.set(message, messageIndex);
      }
      details.m = messageIndex;
    }
    if (attempt.processingComplete !== undefined) details.processingComplete = attempt.processingComplete;
    if (attempt.knownRestoredDuplicate) details.knownRestoredDuplicate = true;
    if (attempt.alreadyInGrid) details.alreadyInGrid = true;
    if (attempt.recoveredByVisibility) details.recoveredByVisibility = true;
    if (attempt.notificationDismissed !== undefined) details.notificationDismissed = attempt.notificationDismissed;
    if (attempt.presets !== undefined) details.presets = attempt.presets;
    if (attempt.followupNeeds !== undefined) details.followupNeeds = attempt.followupNeeds;
    if (attempt.serverError !== undefined) details.serverError = attempt.serverError;
    if (followups?.some(item => item.attention || item.pending)) details.metadataNeedsAttention = true;
    if (submission) {
      const receipt: NonNullable<StoredAttempt[4]["r"]> = { o: submission.outcome, t: submission.stage };
      if (submission.imageId !== undefined) receipt.i = encodeIdRef(statusId, submission.imageId);
      if (submission.queued !== undefined) receipt.q = submission.queued;
      if (submission.failureKind !== undefined) receipt.f = submission.failureKind;
      if (submission.lostAt !== undefined) receipt.l = submission.lostAt;
      if (submission.maxFileBytes !== undefined) receipt.b = submission.maxFileBytes;
      if (submission.httpStatus !== undefined) receipt.h = submission.httpStatus;
      if (submission.duplicateLookupUnavailable) receipt.u = true;
      details.r = receipt;
    }
    return [id, name, size, interrupted || interruptedPhases.has(phase) ? "interrupted" : phase, details];
  });
  return { version: 2, id: batch.id, createdAt: batch.createdAt, revision, attempts, messages: [...messages.keys()] };
}

function restoredFollowups(needs: UploadAttempt["followupNeeds"]): UploadFollowup[] {
  const rows = needs?.map(need => ({ label: need.kind === "labels" ? "Preset labels" : "Description", kind: need.kind, pending: false, attention: true,
    summary: `${need.outcome === "not-sent" ? NOT_SAVED : NOT_CONFIRMED}. Open it to check.`,
    ...(need.outcome === "not-sent" && { notSent: true as const }), ...(need.count && { count: need.count }) }));
  return rows?.length ? rows : [{ label: "Metadata", summary: `${NOT_CONFIRMED}. Open it to check.`, pending: false, attention: true }];
}

function restoreBatch({ id, createdAt, revision, attempts, messages }: Descriptor): UploadBatch & { revision: number } {
  return { id, createdAt, revision, restored: true, attempts: attempts.map(([id, name, size, phase, extra]) => {
    const { s: statusId, i, m, r, metadataNeedsAttention, earlyCaption, ...details } = extra;
    const resolve = (ref: z.output<typeof idRef>) => ref === true ? statusId : ref;
    const interrupted = phase === "interrupted" || interruptedPhases.has(phase);
    let followupNeeds = details.followupNeeds;
    if (earlyCaption !== undefined) {
      // Import retired receipts into the ordinary recovery state; never restore a caption intent.
      const receipt = legacyCaption.safeParse(earlyCaption).data?.receipt;
      const remaining = (followupNeeds ?? []).filter(need => need.kind !== "description");
      if (!receipt || receipt.pending || receipt.notSent || receipt.attention) {
        remaining.push({ kind: "description", outcome: receipt?.notSent && !receipt.pending ? "not-sent" : "unconfirmed" });
      }
      followupNeeds = remaining.length ? remaining : undefined;
    }
    return { id, name, size, ...details, phase: interrupted ? "interrupted" : phase,
      ...(earlyCaption !== undefined && { presets: details.presets?.length ? details.presets : undefined, followupNeeds }),
      statusId, imageId: resolve(i), message: interrupted
        ? "This page was interrupted. Nothing was resumed or resubmitted. Check status explicitly when an identity is known."
        : m === undefined ? undefined : messages[m],
      submission: r && { outcome: r.o, stage: r.t, imageId: resolve(r.i), queued: r.q, failureKind: r.f,
        lostAt: r.l, maxFileBytes: r.b, httpStatus: r.h, ...(r.u && { duplicateLookupUnavailable: r.u }) },
      ...((earlyCaption === undefined ? metadataNeedsAttention : followupNeeds?.length) && { followups: restoredFollowups(followupNeeds) }),
    };
  }) };
}

export function loadUploadBatches(): Array<UploadBatch & { revision: number }> {
  const batches: Array<UploadBatch & { revision: number }> = [];
  try {
    for (let index = 0; index < sessionStorage.length; index++) {
      const key = sessionStorage.key(index);
      if (!key?.startsWith(BATCH_STORAGE_PREFIX)) continue;
      let value: unknown;
      try { value = JSON.parse(sessionStorage.getItem(key) ?? "null"); } catch { value = null; }
      const parsed = restoreSchema.safeParse(value);
      if (!parsed.success || key !== BATCH_STORAGE_PREFIX + parsed.data.id) {
        useLocalPersistenceStore.setState({ descriptorIssue: "Some retained local batches are unavailable because their records could not be read." });
        continue;
      }
      batches.push(restoreBatch(parsed.data));
    }
  } catch {
    useLocalPersistenceStore.setState({ descriptorIssue: "Local batch storage is unavailable. New work remains in this page but may not survive reload." });
  }
  return batches.sort((first, second) => first.createdAt - second.createdAt);
}

function writeDescriptor(key: string, raw: string): boolean {
  try {
    sessionStorage.setItem(key, raw);
    return true;
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== "QuotaExceededError") throw error;
    return false;
  }
}

/** Returns the IDs of stored batches removed while making room. */
export function saveUploadBatch(batch: UploadBatch, revision: number, getEvictableIds?: () => readonly string[]): ReadonlySet<string> | undefined {
  let evicted: Set<string> | undefined;
  try {
    const descriptor = descriptorSchema.parse(encodeBatch(batch, revision));
    const key = BATCH_STORAGE_PREFIX + batch.id;
    const raw = JSON.stringify(descriptor);
    let bytes = 2 * (key.length + raw.length);
    if (bytes > BATCH_STORAGE_BUDGET) throw new Error(OUT_OF_SPACE);
    for (let index = 0; index < sessionStorage.length; index++) {
      const previous = sessionStorage.key(index);
      if (previous?.startsWith(BATCH_STORAGE_PREFIX) && previous !== key) {
        bytes += 2 * (previous.length + (sessionStorage.getItem(previous)?.length ?? 0));
      }
    }
    if (bytes > BATCH_STORAGE_BUDGET || !writeDescriptor(key, raw)) {
      const candidates = getEvictableIds?.().flatMap(id => {
        const otherKey = BATCH_STORAGE_PREFIX + id;
        const value = sessionStorage.getItem(otherKey);
        return value === null ? [] : [{ id, key: otherKey, bytes: 2 * (otherKey.length + value.length) }];
      }) ?? [];
      // Protected descriptors can make eviction pointless even if this descriptor fits on its own.
      const reclaimable = candidates.reduce((total, candidate) => total + candidate.bytes, 0);
      if (bytes - reclaimable > BATCH_STORAGE_BUDGET) throw new Error(OUT_OF_SPACE);
      let saved = false;
      for (const candidate of candidates) {
        sessionStorage.removeItem(candidate.key);
        (evicted ??= new Set()).add(candidate.id);
        bytes -= candidate.bytes;
        if (bytes <= BATCH_STORAGE_BUDGET && writeDescriptor(key, raw)) {
          saved = true;
          break;
        }
      }
      if (!saved) throw new Error(OUT_OF_SPACE);
    }
    useLocalPersistenceStore.setState(state => ({ batchIssues: Object.fromEntries(
      Object.entries(state.batchIssues).filter(([id]) => id !== batch.id)),
    }));
  } catch {
    const historyLoss = evicted?.size ? " Some older finished batches were removed to try to free space." : "";
    useLocalPersistenceStore.setState(state => ({ batchIssues: { ...state.batchIssues,
      [batch.id]: `This batch has changes that could not be retained. Keep this page open; reload may lose those changes.${historyLoss}`,
    } }));
  }
  return evicted;
}