import { create } from "zustand";
import { labelTargetKey } from "@/lib/target-key";

interface LabelDraft {
  readonly targetIds: readonly string[];
  readonly value: string;
}

/** Unsent label input per target set; survives remounts of the editor. */
export const useLabelDrafts = create<{
  drafts: ReadonlyMap<string, LabelDraft>;
  setDraft: (targetIds: readonly string[], value: string) => void;
}>((set, get) => ({
  drafts: new Map(),
  setDraft(targetIds, value) {
    const key = labelTargetKey(targetIds);
    const drafts = new Map(get().drafts);
    if (value) drafts.set(key, { targetIds: Object.freeze([...targetIds]), value });
    else drafts.delete(key);
    set({ drafts });
  },
}));
