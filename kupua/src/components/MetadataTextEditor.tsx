import { memo, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { FieldDefinition } from "@/lib/field-registry";
import { MetadataBlock, MetadataRow } from "./metadata-primitives";
import { PillActionButton } from "./SearchPill";
import { MetadataSuggestionInput } from "./MetadataSuggestionInput";
import { DetailsTargetCount, useDetailsDraft } from "./DetailsDrafts";
import { MetadataDateInput } from "./MetadataDateInput";
import { gridConfig } from "@/lib/grid-config";
import { useMetadataDrafts } from "@/stores/metadata-drafts-store";
import { detailsDrafts, draftKey, useStoredDetailsDraft } from "@/lib/details-draft-persistence";
import { useStore } from "zustand";
import { editIssue } from "@/lib/edit-issue";
import { saveOutcome } from "@/stores/metadata-editor-store";
import { NO_PERMISSION, SESSION_EXPIRED } from "@/lib/outcome-wording";
import { MetadataBatchArrow, MetadataEditorContext, FieldSignal, useSubmittedField, useRetryAction, useDerivedFieldState, panelSaveAdmitted, panelSaveSucceeded, useMetadataCommit, usePendingPanelIntent, type FieldSaveState } from "./MetadataEditing";
import { labelTargetKey } from "@/lib/target-key";

export type MetadataLocationChange = Partial<Record<"subLocation" | "city" | "state" | "country", string>>;

export interface MetadataEditIntent {
  fieldId: string;
  targetIds: readonly string[];
  action: "overwrite" | "prepend" | "append" | "add" | "remove";
  value: string | MetadataLocationChange;
}

function MetadataPencil() {
  return <svg width="16" height="16" className="inline-block align-text-bottom" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z" /></svg>;
}

export function MetadataEditHint({ label, mixed = false, furtherInstructions = false, children, onClick, disabled }: {
  label: string; mixed?: boolean; furtherInstructions?: boolean; children?: ReactNode; onClick: () => void; disabled?: boolean;
}) {
  return <button type="button" disabled={disabled} onClick={onClick} aria-label={`${mixed ? "Edit all" : "Add"} ${label}`}
    className={`text-left text-grid-text-dim cursor-pointer${mixed ? " italic" : ""}`}>
    {mixed ? <>{children} (click <MetadataPencil /> to edit <strong>all</strong>)</>
      : furtherInstructions ? <>Click <MetadataPencil /> to add further instructions</>
      : <>Unknown (click <MetadataPencil /> to add)</>}
  </button>;
}

export function MetadataEditButton({ label, editing, disabled, onClick, ref }: {
  label: string; editing: boolean; disabled: boolean; onClick: () => void; ref?: React.Ref<HTMLButtonElement>;
}) {
  return <span className={editing ? "invisible" : ""} aria-hidden={editing || undefined}>
    <button ref={ref} type="button" disabled={disabled || editing} aria-label={`Edit ${label}`} title={`Edit ${label}`}
      className="metadata-edit-tool metadata-pencil" onClick={onClick}>
      <MetadataPencil />
    </button>
  </span>;
}

export const METADATA_EDIT_CONTROLS: ReadonlyMap<string, "text" | "textarea" | "datetime-local" | "image-type"> = new Map([
  ["metadata_title", "textarea"], ["metadata_description", "textarea"], ["metadata_specialInstructions", "textarea"],
  ["metadata_byline", "text"], ["metadata_credit", "text"], ["metadata_copyright", "text"],
  ["metadata_dateTaken", "datetime-local"], ["metadata_imageType", "image-type"], ["photoshoot", "text"],
]);

const MIXED_VALUE_NAMES: ReadonlyMap<string, string> = new Map([
  ["metadata_title", "titles"], ["metadata_description", "descriptions"],
  ["metadata_specialInstructions", "special instructions"], ["metadata_byline", "bylines"],
  ["metadata_credit", "credits"], ["metadata_copyright", "copyrights"],
  ["metadata_dateTaken", "dates"], ["metadata_imageType", "image types"], ["photoshoot", "photoshoots"],
]);

function dateTimeDraft(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, -1) : "";
}

export function MetadataTextInput({ field, value, onChange, placeholder, autoFocus = true, natural = false,
  required = false, readOnly = false, textareaRef, describedBy }: {
  field: FieldDefinition; value: string; onChange: (value: string, chosen?: boolean) => void; placeholder?: string;
  autoFocus?: boolean; natural?: boolean; required?: boolean; readOnly?: boolean;
  textareaRef?: React.Ref<HTMLTextAreaElement>; describedBy?: string;
}) {
  return METADATA_EDIT_CONTROLS.get(field.id) === "textarea"
    ? <textarea ref={textareaRef} autoFocus={autoFocus} aria-label={field.label} aria-describedby={describedBy} rows={natural ? 1 : 4}
      value={value} placeholder={placeholder} required={required} readOnly={readOnly}
      style={natural ? { fieldSizing: "content" } : undefined} onChange={event => onChange(event.target.value)} />
    : METADATA_EDIT_CONTROLS.get(field.id) === "image-type"
    ? <select aria-label={field.label} value={value} disabled={readOnly} onChange={event => onChange(event.target.value)}>
      <option value="">{natural ? "───  choose type  ───" : "Unknown"}</option>
      {value && !gridConfig.imageTypes.includes(value) && <option value={value}>{value}</option>}
      {gridConfig.imageTypes.map(value => <option key={value} value={value}>{value}</option>)}
    </select>
    : METADATA_EDIT_CONTROLS.get(field.id) === "datetime-local"
    ? <input type="datetime-local" step="1" aria-label={field.label} value={value.slice(0, 19)} autoFocus={autoFocus}
      readOnly={readOnly} onChange={event => {
        const input = event.currentTarget;
        const next = input.value.slice(0, 19);
        if (input.validity.valid && next) onChange(next.length === 16 ? `${next}:00` : next);
      }} />
    : <MetadataSuggestionInput label={field.label} fieldKey={field.cqlKey ?? field.id} value={value}
      placeholder={placeholder} autoFocus={autoFocus} required={required} readOnly={readOnly} describedBy={describedBy} onChange={onChange} />;
}

const photoshootNotice = "Changing a photoshoot can change syndication rights on other images.";

export const MetadataFormField = memo(function MetadataFormField({ imageId, field, value, editable, required = false, editorialGuidance = false }: {
  imageId: string; field: FieldDefinition; value: string; editable: boolean; required?: boolean; editorialGuidance?: boolean;
}) {
  const editor = useContext(MetadataEditorContext);
  const composing = useRef(false);
  const photoshoot = field.id === "photoshoot";
  const draft = useMetadataDrafts(state => state.drafts.get(imageId)?.get(field.id));
  const baseline = field.id === "metadata_dateTaken" ? dateTimeDraft(value) : value;
  const derived = useDerivedFieldState([imageId], field.id);
  const owner = useStore(editor, state => state.derivedOwners.get(JSON.stringify([imageId, field.id])));
  const save = useStore(editor, state => state.latestSingle(imageId, field.id));
  const [dismissed, dismiss] = useState<number>();
  const fromRights = !draft && derived && owner !== undefined;
  const reload = !!save?.items[0] && editIssue(imageId, field.label, save.items[0]).reload;
  const current = save && (reload || (draft ? save.draftRevision === draft.revision : save.draftRevision === undefined) && (!fromRights || save.id > owner)) ? save : undefined;
  const id = current?.id ?? (fromRights ? owner : undefined);
  const item = current?.items[0];
  const issue = item && editIssue(imageId, field.label, item);
  const state: FieldSaveState | undefined = id === undefined || id === dismissed && !reload ? undefined : current ? current.state !== "finished" ? "Saving…" : panelSaveSucceeded(current) ? undefined : item?.state === "partial" ? "Not fully saved" : issue?.notSaved || (current.message && saveOutcome(current) === "not-saved") ? "Not saved" : "Not confirmed" : derived;
  const fieldRef = useRef<HTMLDivElement>(null);
  const retryField = useRetryAction(current?.id, imageId);
  const detail = current ? current.message ?? (issue?.reload && state === "Not saved" ? SESSION_EXPIRED : item?.result?.outcome === "rejected" && item.result.status === 403 ? NO_PERMISSION : undefined) : `${field.label} update from Rights.`;
  const displayed = draft?.value ?? baseline;
  const placeholder = photoshoot ? "Name of a set of images, eg for syndication SL-07/18-heatwave (initials-MM/YY-title)"
    : !editorialGuidance ? undefined : field.id === "metadata_description"
    ? "Give some context about the image including who, what, where, when and why"
    : field.id === "metadata_byline" ? "Author’s name ONLY, leave empty if unknown"
    : field.id === "metadata_credit" ? "Source, agency or institution which owns the image" : undefined;
  const hintId = useId();
  const showGuidance = editorialGuidance && field.id === "metadata_description";
  const shortHint = "Add context: who, what, where and when.";
  const caption = displayed.trim();
  const guidance = !caption && required ? "Description is required." : caption.length < 30 || caption.split(/\s+/).length < 5 ? shortHint : "";
  useEffect(() => {
    if (!editable || !draft?.saveDeferred) return;
    editor.getState().flush(imageId, field.id, draft.revision);
  }, [editable, draft, editor, imageId, field.id]);
  return <div ref={fieldRef} data-measured-field={field.id} data-metadata-field="" data-suggestion-width="" className="metadata-form-field"
    onCompositionStart={() => { composing.current = true; editor.getState().pause(imageId, field.id); }}
    onCompositionEnd={() => { composing.current = false; if (editable) editor.getState().schedule(imageId, field.id); }}
    onKeyDown={event => {
      if (!photoshoot || !(event.target instanceof HTMLInputElement) || event.defaultPrevented || event.nativeEvent.isComposing || composing.current) return;
      if (event.key === "Escape" && draft && current?.draftRevision !== draft.revision) {
        event.preventDefault();
        event.stopPropagation();
        useMetadataDrafts.getState().clearDraft(imageId, field.id, draft.revision);
        return;
      }
      if (!editable || event.key !== "Enter" || event.shiftKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      editor.getState().flush(imageId, field.id);
    }}
    onBlur={event => {
      const leftField = !event.currentTarget.contains(event.relatedTarget);
      const photoshootInput = photoshoot && event.target.matches("input");
      if (composing.current || !(leftField || photoshootInput)) return;
      if (editable) editor.getState().flush(imageId, field.id);
      else if (photoshootInput && draft) useMetadataDrafts.getState().setSaveDeferred(imageId, field.id, draft.revision, true);
    }}>
    <div className="flex items-baseline justify-between gap-2 text-xs text-grid-text-dim">
      <span title={photoshoot ? photoshootNotice : undefined}>{field.label}{required && <span className="text-grid-error"> *</span>}</span>
    </div>
    <div className="metadata-form-input" data-tool-slot={editor.getState().connected || undefined} data-field-state={state} data-photoshoot-draft={photoshoot && !!draft || undefined}>
    <MetadataTextInput field={field} value={displayed} placeholder={placeholder} describedBy={photoshoot || showGuidance && guidance ? hintId : undefined} autoFocus={false} natural required={required} readOnly={!editable}
      onChange={(next, chosen) => {
      if (!editable) return;
        const nextValue = field.id !== "metadata_dateTaken" || !next ? next
          : next === baseline.slice(0, 19) ? baseline : `${next}.000`;
        const pending = editor.getState().hasPendingField(imageId, field.id);
        const dateInstant = field.id === "metadata_dateTaken" && nextValue
          ? nextValue === baseline ? value : dateTimeIntent(nextValue, baseline ? new Date(value).getTimezoneOffset() : null)
          : undefined;
        useMetadataDrafts.getState().setDraft(imageId, field.id, baseline, nextValue, pending, dateInstant);
        if (!composing.current && editable) {
          if (chosen && photoshoot) editor.getState().flush(imageId, field.id);
          else editor.getState().schedule(imageId, field.id);
        }
      }} />
    <MetadataBatchArrow imageId={imageId} fieldId={field.id} label={field.label} value={draft?.dateInstant ?? draft?.value ?? value} disabled={!editable || composing.current}
      source={state && id !== undefined ? { id, state, detail, retry: state === "Not confirmed" ? retryField : undefined, dismiss: reload ? undefined : () => { dismiss(id); fieldRef.current?.querySelector<HTMLElement>("input,textarea,select")?.focus(); } } : undefined} />
    </div>
    {showGuidance && <p className="grid text-xs"><span aria-hidden="true" className="invisible col-start-1 row-start-1">{shortHint}</span><span id={hintId} className="col-start-1 row-start-1 text-grid-warning">{guidance}</span></p>}
    {photoshoot && <p id={hintId} className="sr-only">{photoshootNotice}</p>}
  </div>;
});

function dateTimeIntent(value: string, originalOffset: number | null): string {
  const date = new Date(value);
  if (originalOffset === null) return date.toISOString();
  const alternate = new Date(date.getTime() + (originalOffset - date.getTimezoneOffset()) * 60_000);
  return dateTimeDraft(alternate.toISOString()) === dateTimeDraft(date.toISOString()) ? alternate.toISOString() : date.toISOString();
}

export function MetadataTextEditor({ field, targetIds, selectionKey, retainHint, reconciling, value, mixed = false, children, onPrepare, available: dataAvailable = true, furtherInstructions = false, editable: granted = true, readOnly }: {
  reconciling?: boolean;
  selectionKey?: string;
  retainHint?: boolean;
  field: FieldDefinition;
  targetIds: readonly string[];
  value: string;
  mixed?: boolean;
  children: ReactNode;
  onPrepare?: (intent: MetadataEditIntent) => void;
  available?: boolean;
  furtherInstructions?: boolean;
  editable?: boolean;
  readOnly?: ReactNode;
}) {
  const commit = useMetadataCommit();
  const pending = usePendingPanelIntent(selectionKey ?? labelTargetKey(targetIds), field.id, reconciling);
  const derived = useDerivedFieldState(targetIds, field.id);
  const editable = granted;
  const settled = dataAvailable && granted && !pending;
  const available = dataAvailable && granted;
  type Mode = "overwrite" | "prepend" | "append";
  const { restored, update } = useDetailsDraft<{ initial: string; initialMixed: boolean; drafts: Record<Mode, string>;
    mode: Mode; overwriteEdited: boolean; inputValid: boolean; dateParts?: import("./MetadataDateInput").DateParts; typeTouched: boolean; originalOffset: number | null; fromReload: boolean; persistedImage?: string }>(field.id);
  const [editing, setEditing] = useState(Boolean(restored));
  const savedDraft = useRef<{ imageId: string; revision: number | undefined }>(undefined);
  const submitted = useSubmittedField(() => {
    setEditing(false);
    const held = savedDraft.current;
    if (held) detailsDrafts.getState().remove(held.imageId, field.id, held.revision);
  });
  const [initial, setInitial] = useState(restored?.initial ?? "");
  const [initialMixed, setInitialMixed] = useState(restored?.initialMixed ?? mixed);
  const [drafts, setDrafts] = useState(restored?.drafts ?? { overwrite: "", prepend: "", append: "" });
  const [mode, setMode] = useState<Mode>(restored?.mode ?? "overwrite");
  const editRef = useRef<HTMLButtonElement>(null);
  const focusAfterCancel = useRef(false);
  useLayoutEffect(() => {
    if (!editing && focusAfterCancel.current) { focusAfterCancel.current = false; editRef.current?.focus(); }
  }, [editing]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [inputValid, setInputValid] = useState(restored?.inputValid ?? true);
  const [typeTouched, setTypeTouched] = useState(restored?.typeTouched ?? false);
  const [originalOffset, setOriginalOffset] = useState<number | null>(restored?.originalOffset ?? null);
  const [dateParts, setDateParts] = useState(restored?.dateParts);
  const [overwriteEdited, setOverwriteEdited] = useState(restored?.overwriteEdited ?? false);
  const [needsBaseline, setNeedsBaseline] = useState(Boolean(restored));
  // A draft brought back after a reload must not take focus: focus starts the suggestion lookup, which would send the text unasked.
  const [fromReload, setFromReload] = useState(restored?.fromReload ?? false);
  // The image whose text sits in storage: a remounted editor may now target other images but must still clear that draft.
  const [persistedImage, setPersistedImage] = useState(restored?.persistedImage);
  if (needsBaseline && settled) {
    const next = mixed ? "" : field.id === "metadata_dateTaken" ? dateTimeDraft(value) : value;
    if (!overwriteEdited && !dateParts) setDrafts({ ...drafts, overwrite: next });
    setInitial(next);
    setInitialMixed(mixed);
    setNeedsBaseline(false);
  }
  useLayoutEffect(() => {
    update(field.label, editing && !submitted.locked && (overwriteEdited || drafts.prepend.trim() !== "" || drafts.append.trim() !== "" || !inputValid)
      ? { initial, initialMixed, drafts, mode, overwriteEdited, inputValid, dateParts, typeTouched, originalOffset, fromReload, persistedImage } : undefined,
    forgetDraft);
  });
  const validationId = useId();
  useLayoutEffect(() => {
    const input = textareaRef.current;
    if (editing && input) input.setSelectionRange(input.value.length, input.value.length);
  }, [editing]);
  const control = METADATA_EDIT_CONTROLS.get(field.id) ?? "text";
  // Only a single image's overwrite text is persisted; batch edits, Date Taken parts and the add-before/after modes are not.
  const persistId = targetIds.length === 1 && !onPrepare && control !== "datetime-local" ? targetIds[0] : undefined;
  const storedDraft = useStoredDetailsDraft(persistId, field.id);
  const forgetDraft = () => {
    const owner = persistedImage ?? persistId;
    if (owner !== undefined) detailsDrafts.getState().remove(owner, field.id);
  };
  const changedSince = useStore(detailsDrafts, state => persistId !== undefined && state.changedSince.has(draftKey(persistId, field.id)));
  // A restored draft only refills its field; the user still has to commit it.
  useEffect(() => {
    if (persistId === undefined || !storedDraft || editing || !settled) return;
    const store = detailsDrafts.getState();
    store.take(persistId, field.id);
    const current = mixed ? "" : value;
    const same = (text: string) => field.id === "photoshoot" ? text.trim() : text;
    if (same(storedDraft.value) === same(current)) { store.remove(persistId, field.id); return; }
    if (storedDraft.baseline !== current) store.markChanged(persistId, field.id);
    setInitial(storedDraft.baseline);
    setInitialMixed(false);
    setDrafts({ overwrite: storedDraft.value, prepend: "", append: "" });
    setMode("overwrite");
    setOverwriteEdited(true);
    setInputValid(true);
    setTypeTouched(control === "image-type");
    setOriginalOffset(null);
    setDateParts(undefined);
    setFromReload(true);
    setPersistedImage(persistId);
    setEditing(true);
  }, [persistId, storedDraft, editing, settled, mixed, value, field.id, control]);
  const multiline = control === "textarea";
  const description = field.id === "metadata_description" && (targetIds.length > 1 || mode !== "overwrite" || drafts.prepend !== "" || drafts.append !== "");
  const draft = drafts[mode];
  const editingMixed = editing ? initialMixed : mixed;
  const mixedPlaceholder = editingMixed && mode === "overwrite" ? `Multiple ${MIXED_VALUE_NAMES.get(field.id) ?? field.label.toLowerCase()}` : undefined;
  const normalizedDraft = field.id === "photoshoot" ? draft.trim() : draft;
  const normalizedInitial = field.id === "photoshoot" ? initial.trim() : initial;
  const validDraft = inputValid && (control !== "datetime-local" || draft !== "");
  let changed: boolean;
  if (mode !== "overwrite") {
    changed = draft.trim().length > 0;
  } else if (editingMixed) {
    changed = control !== "image-type" || typeTouched;
  } else {
    changed = normalizedDraft !== normalizedInitial;
  }
  const beginEditing = () => {
    const baseline = mixed ? "" : control === "datetime-local" ? dateTimeDraft(value) : value;
    const offset = control === "datetime-local" && value ? new Date(value).getTimezoneOffset() : NaN;
    setOriginalOffset(Number.isFinite(offset) ? offset : null);
    setDateParts(undefined);
    setOverwriteEdited(false);
    setInitial(baseline);
    setInitialMixed(mixed);
    setDrafts({ overwrite: baseline, prepend: "", append: "" });
    setMode("overwrite");
    setInputValid(true);
    setTypeTouched(false);
    setFromReload(false);
    setEditing(true);
  };
  const cancelEditing = () => {
    focusAfterCancel.current = true;
    submitted.track(undefined);
    forgetDraft();
    setEditing(false);
  };
  const updateDraft = (value: string) => {
    submitted.track(undefined);
    setFromReload(false);
    if (mode === "overwrite") {
      const edited = editingMixed || (field.id === "photoshoot" ? value.trim() : value) !== normalizedInitial;
      setOverwriteEdited(edited);
      if (persistId !== undefined) {
        if (edited) { detailsDrafts.getState().put(persistId, field.id, initial, value); setPersistedImage(persistId); }
        else detailsDrafts.getState().remove(persistId, field.id);
      }
    }
    setDrafts(current => ({ ...current, [mode]: value }));
  };
  const changeMode = (nextMode: typeof mode) => {
    setMode(nextMode);
  };
  const prepare = () => {
    if (!available || submitted.locked || !targetIds.length || !changed) return;
    if (!validDraft || !formRef.current?.checkValidity()) return;
    const prepared = control === "datetime-local" && draft ? dateTimeIntent(draft, originalOffset) : normalizedDraft;
    const intent: MetadataEditIntent = { fieldId: field.id, targetIds: [...targetIds], action: mode, value: prepared };
    const save = onPrepare ? (onPrepare(intent), undefined) : commit(intent, editRef.current, "details-scalar");
    if (save) {
      submitted.track(save.id);
      if (persistId !== undefined) savedDraft.current = { imageId: persistId, revision: detailsDrafts.getState().revisionOf(persistId, field.id) };
    }
    else panelSaveAdmitted(save, `Not saved: ${field.label} change prepared for ${intent.targetIds.length} ${intent.targetIds.length === 1 ? "image" : "images"}.`);
  };
  const stacked = field.detailLayout === "stacked" || editing && control === "datetime-local";
  const Layout = stacked ? MetadataBlock : MetadataRow;
  const signal = editing ? submitted.state : pending ? "Saving…" : derived;
  if (!editable && !editing && !pending) return readOnly ?? null;
  return <Layout label={field.label} {...(stacked ? {} : { fill: true })} action={
    signal ? <FieldSignal label={field.label} state={signal} retry={submitted.retry} summary={editing ? submitted.summary : undefined} detail={submitted.reload && signal === "Not saved" ? SESSION_EXPIRED : !editing && derived && !pending ? `${field.label} update from Rights.` : undefined} onDismiss={editing && !submitted.reload ? () => { submitted.track(undefined); requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("input,textarea,select")?.focus()); } : undefined} /> : <MetadataEditButton ref={editRef} label={field.label} editing={editing} disabled={!available} onClick={beginEditing} />
  }>
    {!editing && signal ? <div className="metadata-saving" data-field-state={signal}><div aria-busy={signal === "Saving…"}>{pending?.action === "overwrite" && typeof pending.value === "string" ? <span className="whitespace-pre-wrap">{pending.value || "Unknown"}</span> : children}</div></div> : !editing ?
      (available || retainHint) && (mixed || !value) ? <MetadataEditHint label={field.label} mixed={mixed} disabled={!available}
      furtherInstructions={furtherInstructions} onClick={beginEditing}>{children}</MetadataEditHint>
      : children : <fieldset disabled={submitted.locked} className="min-w-0"><form ref={formRef} data-field-state={submitted.state} data-changed-since={changedSince || undefined} className={`metadata-edit-form${multiline ? "" : " metadata-scalar-edit-form"}`} onSubmit={event => { event.preventDefault(); prepare(); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) detailsDrafts.getState().flush(); }} onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancelEditing(); }
      else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); event.stopPropagation(); prepare(); }
      else if (event.key === "Enter") event.stopPropagation();
    }}>
      {multiline ? <MetadataTextInput field={field} textareaRef={textareaRef} value={draft} placeholder={mixedPlaceholder} onChange={updateDraft} autoFocus={!fromReload} />
        : control === "datetime-local" ? <MetadataDateInput initialValue={initial} restoredParts={dateParts} mixed={editingMixed} validationId={validationId}
          onChange={(value, valid, parts) => { updateDraft(value); setInputValid(valid); setDateParts(parts); }} />
        : control === "image-type" ? <select autoFocus={!fromReload} aria-label={field.label} data-mixed={editingMixed && !typeTouched || undefined}
          value={editingMixed && !typeTouched ? "mixed" : draft === "" ? "clear" : String(gridConfig.imageTypes.indexOf(draft))}
          onChange={event => {
            const next = event.target.value === "clear" ? "" : gridConfig.imageTypes[Number(event.target.value)];
            if (next === undefined) return;
            updateDraft(next);
            setTypeTouched(true);
          }}>
          {editingMixed && !typeTouched && <option value="mixed" disabled>{mixedPlaceholder}</option>}
          <option value="clear">Unknown</option>
          {initial && !gridConfig.imageTypes.includes(initial) && <option value="-1" disabled>{initial}</option>}
          {gridConfig.imageTypes.map((value, index) => <option key={value} value={index}>{value}</option>)}
        </select> : <MetadataTextInput field={field} value={draft} placeholder={mixedPlaceholder} onChange={updateDraft} autoFocus={!fromReload} />}
      {!inputValid && <p id={validationId} role="alert" className="mt-1 text-xs text-grid-error">Enter a valid date and time.</p>}
      {field.id === "photoshoot" && <p className="text-xs text-grid-text-dim">{photoshootNotice}</p>}
      <div className="metadata-edit-footer">
        {control === "datetime-local" && <button type="button" className="metadata-edit-tool" aria-label="Clear Taken on"
          title="Date clearing is unavailable until Grid supports it" disabled>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" /></svg>
        </button>}
        {description && <fieldset className="metadata-edit-modes" aria-label="Description change">
          {([['overwrite', 'Overwrite'], ['prepend', 'Add before'], ['append', 'Add after']] as const).map(([key, label]) =>
            !editingMixed ? key === "overwrite" ? null : <button type="button" key={key} aria-pressed={mode === key}
              className="grid-segment" data-selected={mode === key}
              onClick={() => changeMode(mode === key ? "overwrite" : key)}>{label}</button> : <label key={key}>
              <input type="radio" name="description-change" checked={mode === key}
                onChange={() => changeMode(key)} /><span className="grid-segment" data-selected={mode === key}>{label}</span>
            </label>)}
        </fieldset>}
        <div className="ml-auto flex shrink-0 gap-1">
          {(overwriteEdited || drafts.prepend || drafts.append) && <DetailsTargetCount count={targetIds.length} />}
          <PillActionButton action="cancel" label={`Cancel ${field.label}`} onClick={cancelEditing} />
          <PillActionButton action="confirm" label={`Commit ${field.label}`} disabled={!available || !changed || !targetIds.length || !validDraft} onClick={() => prepare()} />
        </div>
      </div>
    </form></fieldset>}
  </Layout>;
}