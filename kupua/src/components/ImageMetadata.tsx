import { uploadBatchFacts } from "@/lib/just-uploaded";
import { useUploadJobsStore } from "@/stores/upload-jobs-store";
/**
 * ImageMetadata -- shared metadata display for an image.
 *
 * Used in two contexts:
 *   1. ImageDetail sidebar (single-image view)
 *   2. Right side panel in grid/table view (shows focused image's metadata)
 *
 * Takes an Image and renders a definition list of its metadata fields.
 * No layout chrome (no <aside>, no width, no border) -- callers handle
 * their own container styling.
 *
 * Field order, layout (stacked vs inline), and visibility are all driven
 * by the field registry (DETAIL_PANEL_FIELDS). Section breaks are inserted
 * whenever the `group` changes between consecutive fields.
 *
 * Display rules replicate kahuna's layout:
 *   - Sections separated by solid #565656 dividers (kahuna's image-info__group
 *     border-bottom: 1px solid #565656) -- these are orientation landmarks
 *   - Fields with detailLayout: "stacked" render label above value
 *   - All other fields render INLINE (key 30% left, value 70% right)
 *   - Labels are bold (kahuna's .metadata-line__key { font-weight: bold })
 *   - Clickable values have a persistent underline (kahuna's
 *     .metadata-line__info a { border-bottom: 1px solid #999 })
 *   - Values are clickable search links (click = search, Shift = AND, Alt = exclude)
 *   - Empty fields are hidden (no editors in Phase 2)
 *   - Location sub-parts are individual search links
 *   - List fields (keywords, subjects, people) are rendered as search pills
 *   - Section padding ~10px (py-2.5) matches kahuna's image-info__group padding
 *
 * Primitives (ValueLink, MetadataSection, MetadataRow, MetadataBlock, FieldValue,
 * groupFieldsIntoSections, useMetadataSearch) live in metadata-primitives.tsx and
 * are shared with MultiImageMetadata.
 *
 * See kupua/exploration/docs/zz Archive/metadata-display-plan.md for the full design.
 */

import type { Image } from "@/types/image";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ImageActions } from "./ImageActions";
import { useBrowsingContext } from "@/lib/browsing-context";
import { MetadataBatchArrow } from "./MetadataEditing";
import { CostBadge } from "./CostBadge";
import { attachedEnrichment, useEnrichmentStore, type EnrichmentFields } from "@/stores/enrichment-store";
import { getImageReadSequence, hasNewerImageOperation, isActionAuthorityPending, isEditGrantRetained, isPendingFormGrant, resolveImageOverlay } from "@/lib/image-read-freshness";
import { isGridSessionInvalidated } from "@/lib/grid-api-instance";
import { DETAIL_PANEL_FIELDS, FIELDS_BY_ID, extraIdentifierFields } from "@/lib/field-registry";
import {
  useMetadataSearch,
  MetadataSection,
  MetadataRow,
  MetadataBlock,
  FieldValue,
  groupFieldsIntoSections,
  Dash,
} from "./metadata-primitives";
import { useEnrichedImage } from "@/hooks/useEnrichedImage";
import { VALIDITY_DESCRIPTIONS } from "@/lib/cost/validity-map";
import { UsageRightsEditor } from "./UsageRightsEditor";
import { LeaseEditor, RemoveLease } from "./LeaseEditor";
import { isLeaseActive } from "@/lib/syndication/calculate-syndication-status";
import type { Lease } from "@/types/image";
import { gridConfig } from "@/lib/grid-config";
import { useCategoryLabel } from "@/lib/category-labels";
import { LabelEditor } from "./LabelEditor";
import type { MetadataEditContext } from "@/lib/metadata-edit-execution";
import { MetadataFormField, MetadataTextEditor, METADATA_EDIT_CONTROLS } from "./MetadataTextEditor";
import { MetadataPillEditor, PILL_EDIT_FIELDS } from "./MetadataPillEditor";
import { collectionEligibility } from "@/lib/collection-eligibility";
import { MetadataLocationEditor, LOCATION_COMPONENTS } from "./MetadataLocationEditor";
import { findLink } from "@/dal/grid-api/argo";


const SECTIONS = groupFieldsIntoSections(DETAIL_PANEL_FIELDS);
const FORM_SECTIONS = [
  ["metadata_imageType", "metadata_title", "metadata_description", "metadata_byline", "metadata_credit", "metadata_dateTaken", "location",
    "metadata_copyright", "metadata_usageInstructions", "metadata_specialInstructions"],
  ["collections", "labels", "people", "keywords", "subjects", "photoshoot"],
  ["uploadInfo_filename", "source_mimeType"],
].map(section => section.map(id => {
  const field = FIELDS_BY_ID.get(id)!;
  if (id === "source_mimeType") return { ...field, id: "form_fileInfo", label: "File info", cqlKey: undefined,
    formatter: undefined, accessor: (image: Image) => ["source_mimeType", "dimensions", "source_size"].map(key => {
      const part = FIELDS_BY_ID.get(key)!;
      const value = part.accessor(image);
      return typeof value === "string" && part.formatter ? part.formatter(value) : value;
    }).filter(Boolean).join(", ") };
  return field.id === "metadata_byline" ? { ...field, label: "Byline" } : field;
}));

export const FORM_METADATA_FIELDS = FORM_SECTIONS.flat();

/** Human-readable labels for lease access types (Kahuna inventory row 28). */
const LEASE_ACCESS_LABELS: Record<string, string> = {
  "allow-use": "Allow use",
  "deny-use": "Deny use",
  "allow-syndication": "Allow syndication",
  "deny-syndication": "Deny syndication",
};

/** Format a lease date as relative time with sub-day precision (Kahuna parity via moment.fromNow). */
function formatLeaseRelative(iso: string | undefined, label: "start" | "end"): string | null {
  if (!iso) return label === "end" ? "Never expires" : null;
  try {
    const d = new Date(iso);
    const now = Date.now();
    const diffMs = d.getTime() - now;
    const absMs = Math.abs(diffMs);
    const isFuture = diffMs > 0;

    // Human-readable relative string
    let rel: string;
    if (absMs < 60_000) {
      rel = "a moment";
    } else if (absMs < 3_600_000) {
      const mins = Math.round(absMs / 60_000);
      rel = `${mins} minute${mins !== 1 ? "s" : ""}`;
    } else if (absMs < 86_400_000) {
      const hrs = Math.round(absMs / 3_600_000);
      rel = `${hrs} hour${hrs !== 1 ? "s" : ""}`;
    } else {
      const days = Math.round(absMs / 86_400_000);
      if (days === 1) {
        rel = isFuture ? "tomorrow" : "yesterday";
      } else {
        rel = `${days} days`;
      }
    }

    // Compose sentence
    if (label === "end") {
      if (!isFuture) return rel === "yesterday" ? "Expired yesterday" : `Expired ${rel} ago`;
      return rel === "tomorrow" ? "Expires tomorrow" : `Expires in ${rel}`;
    }
    // start
    if (isFuture) return rel === "tomorrow" ? "Starts tomorrow" : `Starts in ${rel}`;
    return rel === "yesterday" ? "Started yesterday" : `Started ${rel} ago`;
  } catch {
    return iso;
  }
}

/** Is this lease pending (start in future)? */
function isLeasePending(lease: { startDate?: string }, nowMs: number): boolean {
  if (!lease.startDate) return false;
  return new Date(lease.startDate).getTime() > nowMs;
}

/** Sort key for leases: use before syndication, deny before allow,
 *  active+pending before expired, creation date within. */
function leaseSortKey(lease: { access: string; startDate?: string; endDate?: string; createdAt?: string }, nowMs: number): string {
  // Group: use=0, syndication=1
  const group = lease.access.includes("use") ? "0" : "1";
  // Sub-group: deny=0, allow=1
  const deny = lease.access.includes("deny") ? "0" : "1";
  // State: active=0, pending=1, expired=2
  const active = isLeaseActive(lease as unknown as Lease, nowMs);
  const pending = isLeasePending(lease, nowMs);
  const state = active ? "0" : pending ? "1" : "2";
  // Creation date for stable sub-sort
  const created = lease.createdAt ?? "";
  return `${group}${deny}${state}${created}`;
}

/** Format a lease createdAt for the tooltip: "D MMM YYYY, HH:mm" (Kahuna parity). */
function formatLeaseCreatedAt(iso: string | undefined): string | null {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    const day = d.getDate();
    const month = d.toLocaleString("en-GB", { month: "short" });
    const year = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${day} ${month} ${year}, ${hh}:${mm}`;
  } catch {
    return iso;
  }
}

/**
 * Format a deletion timestamp as relative time with varying granularity.
 * Returns { relative, absolute } where absolute is used as a tooltip title.
 * Granularity: just now → minutes → hours → yesterday → days → months → years.
 */
function formatDeletedTime(iso: string): { relative: string; absolute: string } | null {
  try {
    const d = new Date(iso);
    const diffMs = Date.now() - d.getTime();
    const absolute = formatLeaseCreatedAt(iso) ?? iso;
    let relative: string;
    if (diffMs < 60_000) {
      relative = "just now";
    } else if (diffMs < 3_600_000) {
      const mins = Math.round(diffMs / 60_000);
      relative = `${mins} minute${mins !== 1 ? "s" : ""} ago`;
    } else if (diffMs < 86_400_000) {
      const hrs = Math.round(diffMs / 3_600_000);
      relative = `${hrs} hour${hrs !== 1 ? "s" : ""} ago`;
    } else if (diffMs < 2 * 86_400_000) {
      relative = "yesterday";
    } else if (diffMs < 30 * 86_400_000) {
      const days = Math.round(diffMs / 86_400_000);
      relative = `${days} days ago`;
    } else if (diffMs < 365 * 86_400_000) {
      const months = Math.round(diffMs / (30 * 86_400_000));
      relative = `${months} month${months !== 1 ? "s" : ""} ago`;
    } else {
      const years = Math.round(diffMs / (365 * 86_400_000));
      relative = `${years} year${years !== 1 ? "s" : ""} ago`;
    }
    return { relative, absolute };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// ImageMetadata — the full metadata display, driven by the field registry
// ---------------------------------------------------------------------------

interface ImageMetadataProps {
  image: Image;
  renderForm?: (metadata: ReactNode, status?: ReactNode) => ReactNode;
  openUploadImage?: (id: string) => void;
  formFields?: ReadonlySet<string>;
  seenUploadCopyright?: Set<string>;
  labelEditing?: MetadataEditContext;
  resolveLabelEditing?: () => MetadataEditContext;
  editingPending?: boolean;
  /** Server enrichment the caller fetched with this image itself; wins over the shared store. */
  overlay?: EnrichmentFields;
}

export function ImageMetadata({ image, overlay, labelEditing, resolveLabelEditing, editingPending, formFields, renderForm, openUploadImage, seenUploadCopyright }: ImageMetadataProps) {
  const { recentUploadScope } = useBrowsingContext();
  const batchKey = openUploadImage ? recentUploadScope?.batch?.key : undefined;
  const showSuppliedCopyright = !!image.metadata?.copyright && !!formFields?.has("metadata_copyright");
  useEffect(() => {
    if (showSuppliedCopyright) seenUploadCopyright?.add(image.id);
  }, [seenUploadCopyright, showSuppliedCopyright, image.id]);
  const alreadyInGrid = useUploadJobsStore(state => {
    const batch = batchKey && state.batches.find(item => `upload:${item.id}` === batchKey);
    return batch ? uploadBatchFacts(batch).ordinaryMatches.get(image.id) : undefined;
  });
  const onSearch = useMetadataSearch();
  const categoryLabel = useCategoryLabel();
  const enriched = useEnrichedImage(image, overlay);
  const canEditMetadata = Boolean(enriched?.resource && findLink(enriched.resource, "edits"));
  const refreshing = labelEditing?.pending || labelEditing?.targets.get(image.id)?.pending;
  const editDataReady = canEditMetadata && !refreshing && !enriched?.metadataStale;
  const attached = !canEditMetadata && !enriched?.metadataStale ? attachedEnrichment(image) : undefined;
  const prior = overlay ?? useEnrichmentStore.getState().data.get(image.id) ?? attached;
  // Only this tab's own operation withholds the grant: fields stay usable unless they have pending work of their own.
  const retainedGrant = !canEditMetadata && !refreshing && !enriched?.metadataStale && !image.__availability && !isGridSessionInvalidated()
    && isEditGrantRetained(image, enriched?.resource, prior);
  const grantSource = editDataReady ? enriched : retainedGrant ? prior : undefined;
  const leaseGrant = (name: string) => !!grantSource?.actions?.some(action => action.name === name);
  const fenced = !canEditMetadata && !enriched?.metadataStale && !isGridSessionInvalidated() && isPendingFormGrant(image, enriched?.resource, prior);
  const pendingForm = formFields && attached && !isGridSessionInvalidated() && isPendingFormGrant(image, enriched?.resource, attached) ? attached : undefined;
  const pendingFormPresentation = !!formFields && !isGridSessionInvalidated() && isActionAuthorityPending(image,
    resolveImageOverlay(image, overlay, useEnrichmentStore.getState().data.get(image.id), attachedEnrichment(image)));
  const collectionFenced = !formFields && !!prior && !enriched?.metadataStale && !isGridSessionInvalidated() && hasNewerImageOperation(image.id, getImageReadSequence(prior)) && enriched?.resource === resolveImageOverlay(image)?.resource;
  const [lastReady, setLastReady] = useState<{ id: string; add: boolean; remove: boolean }>();
  const holding = !formFields && lastReady?.id === image.id && (fenced || canEditMetadata && !!refreshing && !enriched?.metadataStale);
  const add = leaseGrant("add-lease"), remove = leaseGrant("delete-leases");
  if (!formFields && editDataReady) {
    if (lastReady?.id !== image.id || lastReady.add !== add || lastReady.remove !== remove) setLastReady({ id: image.id, add, remove });
  } else if (!holding && lastReady) setLastReady(undefined);
  const showAdd = add || holding && lastReady.add && (!canEditMetadata || !!enriched?.actions?.some(action => action.name === "add-lease"));
  const showRemove = remove || holding && lastReady.remove && (!canEditMetadata || !!enriched?.actions?.some(action => action.name === "delete-leases"));

  // All cost/validity fields come from deriveImage (ES baseline + API overlay)
  const cost = pendingForm?.cost ?? enriched?.cost ?? "pay";
  const invalidReasons = pendingForm?.invalidReasons ?? enriched?.invalidReasons ?? {};
  const isValid = pendingForm?.valid ?? enriched?.valid ?? true;

  // Usage rights — from enrichment overlay (API-authoritative) or ES baseline
  const usageRights = enriched?.usageRights ?? image.usageRights;
  const restrictions = usageRights?.restrictions;
  const category = usageRights?.category;

  // Lease data — prefer enrichment summary (always available from mirror-search),
  // fall back to raw ES leases (only available once SOURCE_INCLUDES is fixed).
  const leasesSummary = enriched?.leasesSummary;
  const allLeases = image.leases?.leases ?? [];
  const nowMs = Date.now();
  const currentLeaseCount = leasesSummary?.currentCount ?? allLeases.filter((l) => isLeaseActive(l, nowMs)).length;
  const inactiveLeaseCount = leasesSummary?.inactiveCount ?? allLeases.filter((l) => !isLeaseActive(l, nowMs)).length;
  const hasLeases = currentLeaseCount + inactiveLeaseCount > 0;

  // Validity banner colour (Kahuna's three-state system):
  // - red: invalid (strong warning — deleted, not overridden, or cost=pay)
  // - amber: warning (invalid reasons exist but overridden / leased)
  // - teal: leased override (has active allow-use lease)
  const hasInvalidReasons = Object.keys(invalidReasons).length > 0;
  const hasActiveAllowLease = leasesSummary?.hasActiveAllowLease
    ?? allLeases.some((l) => l.access === "allow-use" && isLeaseActive(l, nowMs));
  const isOverridden = hasInvalidReasons && isValid;
  const isStrongWarning = !isOverridden || cost === "pay";
  const showValidityBanner = hasInvalidReasons || !isValid;

  // Deny-syndication warning (row 21 in detail inventory, rule #5).
  // Uses date-based isLeaseActive — does not trust the ES `active` snapshot.
  const hasActiveDenySyndicationLease = allLeases.some(
    (l) => l.access === "deny-syndication" && isLeaseActive(l, nowMs)
  );
  const showDenySyndicationBanner = gridConfig.showDenySyndicationWarning && hasActiveDenySyndicationLease;

  // Syndication rights display (row 48 in detail inventory).
  const syndicationRights = image.syndicationRights;
  const hasSyndicationRightsInfo = syndicationRights != null;
  const hasRightsAcquired = hasSyndicationRightsInfo && (syndicationRights.rights?.some((r) => r.acquired === true) ?? false);

  // Soft deletion state — field only present when softDeletedMetadata is in SOURCE_INCLUDES
  // and the image has been soft-deleted. Deletion trumps all other invalidity reasons.
  const isDeleted = !!image.softDeletedMetadata;
  const deletedReupload = Boolean(openUploadImage && isDeleted && recentUploadScope?.batch?.deletedDuplicateIds?.has(image.id));
  const wasReaped = image.softDeletedMetadata?.deletedBy === "reaper";
  const deletedByDisplay = wasReaped ? "Reaped automatically" : (image.softDeletedMetadata?.deletedBy ?? "");
  const deleteTimeDisplay = image.softDeletedMetadata?.deleteTime
    ? formatDeletedTime(image.softDeletedMetadata.deleteTime)
    : null;

  const reasons = formFields ? Object.entries(invalidReasons).sort(([left], [right]) => left.localeCompare(right)) : Object.entries(invalidReasons);
  const reasonText = reasons.map(([key, desc]) => desc || VALIDITY_DESCRIPTIONS[key] || key);
  if (showDenySyndicationBanner) reasonText.push(gridConfig.denySyndicationTextHeader);
  const metadata = (
    <dl className="wrap-anywhere" data-retained-reading={holding || collectionFenced || undefined}>
      {/* Deleted image banner — shown when the image has been soft-deleted.
          Trumps all other invalidity reasons; validity and restrictions banners are
          suppressed when this is shown. Shows who deleted it and when (relative
          time with absolute date on hover). */}
      {isDeleted && !deletedReupload && (
        <div className={`-mx-3 -mt-3 px-3 py-2 text-xs text-white text-center bg-[red] ${restrictions ? "mb-px" : "mb-2"}`}>
          <strong>Deleted image</strong>
          <ul className="mt-1 list-none">
            <li className="break-all">
              by {deletedByDisplay}
              {deleteTimeDisplay && (
                <> · <span title={deleteTimeDisplay.absolute}>{deleteTimeDisplay.relative}</span></>
              )}
            </li>
          </ul>
        </div>
      )}

      {/* Validity banner — full-width colored banner at the very top.
          Three visual states: red (can't use), amber (warnings), teal (leased override).
          Only shown when there are actual invalid reasons — free images get no banner.
          Negative margins break out of parent aside padding to span full width.
          Suppressed for deleted images — deletion banner takes precedence. */}
      {!openUploadImage && showValidityBanner && !isDeleted && (
        <div
          className={`-mx-3 -mt-3 px-3 py-2 text-xs text-white text-center ${
            isStrongWarning
              ? "bg-[red]"
              : hasActiveAllowLease
                ? "bg-[teal]"
                : "bg-[orange]"
          } ${restrictions ? "mb-px" : "mb-2"}`}
        >
          <strong>
            {isOverridden
              ? "This image can be used, but has warnings:"
              : "This image can\u2019t be used"}
          </strong>
          <ul className="mt-1 list-none">
            {reasons.map(([key, desc]) => (
              <li key={key}>
                {desc || VALIDITY_DESCRIPTIONS[key] || key}
              </li>
            ))}
            {showDenySyndicationBanner && (
              <li>{gridConfig.denySyndicationTextHeader}</li>
            )}
          </ul>
        </div>
      )}

      {/* Restrictions banner — orange, shows the actual restriction text.
          Can appear alongside the validity banner and the deleted banner simultaneously.
          Restrictions are an independent fact — not suppressed by deletion (Kahuna parity). */}
      {restrictions && !openUploadImage && (
        <div className={`-mx-3 px-3 py-2 text-xs text-white text-center bg-[orange] mb-2 ${(isDeleted || showValidityBanner) ? "" : "-mt-3"}`}>
          <strong>Restricted use:</strong> {restrictions}
        </div>
      )}

      {/* Deny-syndication warning — amber standalone banner (only when no validity issues).
          When validity issues exist, the deny-syndication message is appended as a <li>
          inside the validity banner instead (Kahuna behaviour). */}
      {!openUploadImage && showDenySyndicationBanner && !showValidityBanner && !isDeleted && (
        <div className={`-mx-3 px-3 py-2 text-xs text-white text-center bg-[orange] mb-2 ${(!restrictions) ? "-mt-3" : ""}`}>
          <strong>This image can be used, but has warnings:</strong>
          <ul className="mt-1 list-none">
            <li>{gridConfig.denySyndicationTextHeader}</li>
          </ul>
        </div>
      )}

      {/* Rights section — FIRST section, matching Kahuna's gr-image-metadata internal order:
          Rights & restrictions → Leases → then regular metadata fields. */}
      <MetadataSection rights>
        {/* Usage rights category — stacked layout (label above, value below) like Kahuna */}
        <div className="py-0.75 leading-snug">
          <dt className="text-xs font-bold text-grid-text-dim">Rights &amp; restrictions</dt>
          <dd className="text-xs text-grid-text mt-0.5">
            <UsageRightsEditor key={image.id} ids={labelEditing?.targetIds ?? [image.id]} rights={[usageRights ?? {}]} form={Boolean(formFields)} allowed={editDataReady || retainedGrant || holding} inactive={editingPending}>{categoryLabel(category)}</UsageRightsEditor>
          </dd>
        </div>
      </MetadataSection>

      {/* Leases section — own section with heading, matching Kahuna layout.
          Counts come from enrichment (always available); individual cards only
          render when raw ES lease data is present (after SOURCE_INCLUDES fix). */}
      {(hasLeases || formFields || showAdd) && (
        <MetadataSection>
          <LeaseEditor key={image.id} ids={labelEditing?.targetIds ?? [image.id]} images={[image]} allowed={showAdd} form={!!formFields} canReplace={leaseGrant("replace-leases")} canClear={remove}>
          {allLeases.length > 0 ? (
            <ul className="lease-cards space-y-1 list-none">
              {[...allLeases].sort((a, b) => leaseSortKey(a, nowMs).localeCompare(leaseSortKey(b, nowMs))).map((lease) => {
                const active = isLeaseActive(lease, nowMs);
                const pending = isLeasePending(lease, nowMs);
                const endRel = formatLeaseRelative(lease.endDate, "end");
                // Show start only for pending leases (active/expired: start is noise)
                const startRel = pending ? formatLeaseRelative(lease.startDate, "start") : null;
                const isAllow = lease.access.includes("allow");
                const createdAtFormatted = formatLeaseCreatedAt(lease.createdAt);
                // Tooltip: absolute date for the relevant temporal event + leased-by + leased-at
                const tooltipLines: string[] = [];
                if (pending && lease.startDate) {
                  tooltipLines.push(`starts at: ${formatLeaseCreatedAt(lease.startDate)}`);
                } else if (!active && lease.endDate) {
                  // expired
                  tooltipLines.push(`expired at: ${formatLeaseCreatedAt(lease.endDate)}`);
                } else if (active && lease.endDate) {
                  tooltipLines.push(`expires at: ${formatLeaseCreatedAt(lease.endDate)}`);
                }
                if (lease.leasedBy) tooltipLines.push(`leased by: ${lease.leasedBy}`);
                if (createdAtFormatted) tooltipLines.push(`leased at: ${createdAtFormatted}`);
                const tooltip = tooltipLines.length > 0 ? tooltipLines.join("\n") : undefined;
                return (
                  <li
                    key={lease.id}
                    className={`text-2xs bg-[#565656] rounded-sm ${
                      active ? "" : pending ? "" : "opacity-50"
                    }`}
                    title={tooltip}
                  >
                    <div className={`border-t-[5px] rounded-t-sm p-1.5 ${
                      isAllow ? "border-[teal]" : "border-[red]"
                    }`}>
                      {showRemove && <RemoveLease lease={lease} imageId={image.id} form={!!formFields} disabled={!remove} />}
                      <div className="font-medium">{LEASE_ACCESS_LABELS[lease.access] ?? lease.access}{pending ? " (pending)" : ""}</div>
                      {startRel && <p className="italic my-0.5">{startRel}</p>}
                      {endRel && <p className="italic my-0.5">{endRel}</p>}
                      {lease.notes && <div className="mt-0.5">{lease.notes}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : hasLeases ? (
            <span className="text-xs text-grid-text">
              {currentLeaseCount} current{inactiveLeaseCount > 0 ? ` · ${inactiveLeaseCount} inactive` : ""}
            </span>
          ) : null}
          </LeaseEditor>
        </MetadataSection>
      )}

      {/* Regular metadata fields from field registry */}
      {(formFields ? FORM_SECTIONS : SECTIONS).map((section, sIdx) => (
        <MetadataSection key={sIdx} additional={!formFields && section[0]?.detailGroup === "extended"}>
          {(section[0]?.detailGroup === "extended" ? [...section, ...extraIdentifierFields(image)] : section).map((field) => {
            if (field.visibleWhen?.() === false) return null;
            if (formFields && !formFields.has(field.id)) return null;

            const raw = field.accessor(image);
            const collectionGrants = field.id === "collections" ? collectionEligibility([image], () => import.meta.env.VITE_USE_MEDIA_API === "true" ? retainedGrant ? prior : enriched : undefined) : undefined;
            const pillEditable = collectionGrants ? collectionGrants.editable && !image.__availability && !enriched?.metadataStale : canEditMetadata;
            const pillRetained = retainedGrant && (!collectionGrants || collectionGrants.editable);
            if (!formFields && field.id === "labels" && import.meta.env.VITE_USE_MEDIA_API === "true") {
              return <LabelEditor key={field.id} onSearch={onSearch} resolveContext={resolveLabelEditing} displayedImageId={image.id}
                context={labelEditing ?? { targetIds: [image.id], targets: new Map() }}
                values={Array.isArray(raw) ? raw.map(value => ({ value: String(value), count: 1 })) : []} />;
            }
            const hasValue = Array.isArray(raw) ? raw.length > 0 : raw != null && raw !== "";
            const Layout = field.detailLayout === "stacked" ? MetadataBlock : MetadataRow;
            const readOnly = (hasValue || field.showWhenEmpty || formFields && field.id === "labels")
              && !(field.id === "metadata_specialInstructions" && !hasValue && image.metadata?.usageInstructions)
              ? <Layout key={field.id} label={field.label}>
                {hasValue ? <FieldValue field={field} image={image} onSearch={onSearch} /> : <span className="text-grid-text-dim">Unknown</span>}
              </Layout> : null;

            if (formFields) {
              if (field.id === "metadata_copyright" && !hasValue && !seenUploadCopyright?.has(image.id)) return null;
              if (field.id === "location") return <div key={field.id} data-measured-field={field.id} className="metadata-form-field" role="group" aria-label="Location">
                <div className="text-xs text-grid-text-dim">Location</div>
                <div className="metadata-form-location">
                  {["subLocation", "state", "city", "country"].map(key => {
                    const component = LOCATION_COMPONENTS.find(component => component.key === key)!;
                    return <MetadataFormField key={component.key} imageId={image.id} field={FIELDS_BY_ID.get(component.fieldId)!}
                      value={image.metadata?.[component.key] ?? ""}
                      editable={(canEditMetadata || retainedGrant) && !enriched?.metadataStale && !image.__availability} />;
                  })}
                </div>
              </div>;
              if (field.isList) return <div key={field.id} data-measured-field={field.id} className="form-batch-list">
                <MetadataPillEditor form field={field} targetIds={[image.id]} onSearch={onSearch}
                  editable={(field.id === "labels" ? !image.__availability : pillEditable && !enriched?.metadataStale && !image.__availability) || pillRetained} retainPresentation={pendingFormPresentation} collectionGrants={collectionGrants} readOnly={readOnly}
                  values={Array.isArray(raw) ? raw.map(value => ({ value: String(value), count: 1 })) : []}
                  collectionPaths={field.id === "collections" ? new Map(image.collections?.flatMap(collection => collection.pathId ? [[collection.pathId, collection.path ?? collection.pathId.split("/")] as const] : [])) : undefined} />
                <MetadataBatchArrow imageId={image.id} fieldId={field.id} label={field.label} value={Array.isArray(raw) ? raw.map(String) : []}
                  hideWhenDisabled={!readOnly} disabled={field.id === "labels" ? !!image.__availability : !pillEditable || !!enriched?.metadataStale || !!image.__availability} />
              </div>;
              const control = METADATA_EDIT_CONTROLS.get(field.id);
              if (control) {
                return <MetadataFormField key={field.id} imageId={image.id} field={field} value={typeof raw === "string" ? raw : ""}
                  editable={(canEditMetadata || retainedGrant) && !enriched?.metadataStale && !image.__availability}
                  retainPresentation={pendingFormPresentation} editorialGuidance
                  required={field.id === "metadata_description" || field.id === "metadata_credit"} />;
              }
              return readOnly ? <div key={field.id} data-measured-field={field.id}>{readOnly}</div> : null;
            }

            if (field.id === "location" && import.meta.env.VITE_USE_MEDIA_API === "true") {
              return <MetadataLocationEditor key={`location:${image.id}`} targetIds={[image.id]}
                editable={canEditMetadata || holding || retainedGrant} retainReading={holding} readOnly={readOnly}
                available={editDataReady || retainedGrant}
                fields={LOCATION_COMPONENTS.map(component => ({ ...component, value: image.metadata?.[component.key] ?? "", mixed: false }))}>
                {hasValue ? <FieldValue field={field} image={image} onSearch={onSearch} /> : <Dash />}
              </MetadataLocationEditor>;
            }
            if (PILL_EDIT_FIELDS.has(field.id) && import.meta.env.VITE_USE_MEDIA_API === "true") {
              return <MetadataPillEditor key={`${field.id}:${image.id}`} field={field} targetIds={[image.id]} onSearch={onSearch}
                editable={pillEditable || !collectionGrants && holding || pillRetained} readOnly={readOnly} collectionGrants={collectionGrants} collectionPending={!!collectionGrants && collectionFenced} retainReading={!image.__availability}
                available={collectionGrants ? pillEditable && !refreshing && !fenced || pillRetained : editDataReady || pillRetained}
                values={Array.isArray(raw) ? raw.map(value => ({ value: String(value), count: 1 })) : []}
                collectionPaths={field.id === "collections" ? new Map(image.collections?.flatMap(collection => collection.pathId ? [[collection.pathId, collection.path ?? collection.pathId.split("/")] as const] : [])) : undefined} />;
            }
            if (METADATA_EDIT_CONTROLS.has(field.id) && import.meta.env.VITE_USE_MEDIA_API === "true") {
              return <MetadataTextEditor key={`${field.id}:${image.id}`} field={field} targetIds={[image.id]} value={typeof raw === "string" ? raw : ""}
                editable={canEditMetadata || holding || retainedGrant} retainHint={holding} readOnly={readOnly}
                furtherInstructions={field.id === "metadata_specialInstructions" && Boolean(image.metadata?.usageInstructions)}
                available={editDataReady || retainedGrant}>
                {hasValue ? <FieldValue field={field} image={image} onSearch={onSearch} /> : <Dash />}
              </MetadataTextEditor>;
            }

            return readOnly;
          })}
        </MetadataSection>
      ))}

      {/* Syndication Rights section (row 48 in detail inventory) — bottom of panel.
          `isInferred` and `published` are available on the type but not rendered in v1
          (matches Kahuna; data layer is ready for a future iteration without schema changes). */}
      {!formFields && <MetadataSection>
        <div className="text-xs font-bold text-grid-text-dim pb-1">Syndication rights</div>
        <p className="text-xs text-grid-text">
          {!hasSyndicationRightsInfo ? (
            "No information available."
          ) : hasRightsAcquired ? (
            "Syndication rights have been acquired for this image."
          ) : (
            <>Syndication rights have <strong>not</strong> been acquired for this image.</>
          )}
        </p>
      </MetadataSection>}
    </dl>
  );
  if (editingPending) return <fieldset disabled className="contents">{metadata}</fieldset>;
  if (!renderForm) return metadata;
  if (!openUploadImage) return renderForm(metadata);
  const displayCost = restrictions ? "conditional" : cost;
  const costLabel = { free: "Free to use", pay: "Pay to use", overquota: "Quota exceeded for this supplier", conditional: "Restricted use" }[displayCost];
  const unusable = !isDeleted && !isValid;
  const statusLabel = unusable ? "Unusable" : "View image";
  const lifecycleContext = { api: true, archive: null,
    targets: [{ id: image.id, image, overlay: enriched && { resource: enriched.resource, actions: enriched.actions }, pending: !!enriched?.metadataStale }] };
  const deletionAttribution = `Deleted on ${deleteTimeDisplay?.absolute.replace(", ", " ") ?? image.softDeletedMetadata?.deleteTime}\nby ${deletedByDisplay}.`;
  const originalUpload = alreadyInGrid === true ? image : alreadyInGrid;
  const uploadAttribution = originalUpload && `Originally uploaded on ${formatLeaseCreatedAt(originalUpload.uploadTime) ?? originalUpload.uploadTime}\nby ${originalUpload.uploadedBy}.`;
  return renderForm(<>{metadata}<div className="upload-lifecycle-control flex justify-end"><ImageActions actions={["delete"]} expanded uploadForm context={lifecycleContext} /></div></>,
  <>
  <div role="group" aria-label="Image status" className="upload-image-status" onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
    {restrictions ? <UploadRestrictions key={image.id} wording={restrictions} label={costLabel} /> : <CostBadge variant={displayCost} size="md" tooltip={costLabel} className={displayCost === "free" ? "upload-status-positive" : undefined}><span>{costLabel}</span></CostBadge>}
    <button type="button" className={unusable ? undefined : "upload-status-positive"} data-invalid={unusable || undefined} onClick={() => openUploadImage(image.id)} title={isDeleted ? "Deleted image" : reasonText.join("\n") || "View image"}>
      {statusLabel} {unusable ? <svg aria-hidden="true" width="16" height="16" viewBox="0 -960 960 960" fill="white"><path d="M478-240q21 0 35.5-14.5T528-290q0-21-14.5-35.5T478-340q-21 0-35.5 14.5T428-290q0 21 14.5 35.5T478-240Zm-36-154h74q0-33 7.5-52t42.5-52q26-26 41-49.5t15-56.5q0-56-41-86t-97-30q-57 0-92.5 30T342-618l66 26q5-18 22.5-39t53.5-21q32 0 48 17.5t16 38.5q0 20-12 37t-30 32q-44 39-54 59t-10 74Zm38 314q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Z" /></svg>
        : <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M4 1v10l6-5z" /></svg>}
    </button>
    {!isDeleted && <ImageActions actions={["library"]} expanded iconOnly uploadForm context={{ api: true, archive: null, targets: [{ id: image.id, image,
      overlay: enriched && { resource: enriched.resource, actions: enriched.actions, persisted: enriched.persisted, valid: enriched.valid }, pending: !!enriched?.metadataStale }] }} />}
  </div>
  {!isDeleted && uploadAttribution && <div tabIndex={0} title={uploadAttribution}
    className="group relative mt-2 rounded border border-grid-success bg-[#173c23] px-2 py-1 text-sm text-[#e0f6e3]">
    Already in Grid
    <span aria-hidden="true" className="pointer-events-none absolute left-0 top-full z-20 hidden w-max max-w-56 whitespace-pre-line wrap-anywhere rounded bg-grid-bg p-2 text-grid-text shadow-lg group-focus-visible:block">{uploadAttribution}</span>
  </div>}
  {deletedReupload && <div tabIndex={0} title={deletionAttribution} className="upload-deleted-notice group relative mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-grid-warning bg-[#563107] px-2 py-1 text-sm text-[#fff0d6]"
    onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
    <span className="min-w-0 wrap-anywhere">Already in Grid, but previously deleted.</span>
    <span aria-hidden="true" className="pointer-events-none absolute left-0 top-full z-20 hidden w-max max-w-56 whitespace-pre-line rounded bg-grid-bg p-2 text-grid-text shadow-lg group-focus-visible:block">{deletionAttribution}</span>
    <div className="upload-lifecycle-control ml-auto">
      <ImageActions actions={["undelete"]} expanded uploadForm showReasons={false} context={lifecycleContext} />
    </div>
  </div>}
  </>);
}

function UploadRestrictions({ wording, label }: { wording: string; label: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const text = `Restrictions: ${wording}`;
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!trigger.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation(); event.preventDefault(); setOpen(false); trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", escape, true); };
  }, [open]);
  return <><button ref={trigger} type="button" className="upload-restrictions-toggle" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>
    <CostBadge variant="conditional" size="md" tooltip={text}><span>{label}</span></CostBadge>
  </button>{open && <div ref={panel} id={id} className="upload-restrictions-text">{text}</div>}</>;
}

