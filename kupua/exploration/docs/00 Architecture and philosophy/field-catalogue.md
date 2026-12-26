# Field Catalogue

> Reference for fields displayed by Kahuna and Kupua, including their contexts,
> multi-image behavior and current parity. This catalogue covers display; it does
> not classify editing controls.

> **Alias fields:** Alias fields are config-driven through `grid-config.ts`. The
> seven listed here are those enabled by the default configuration; a deployment
> with different `fieldAliases` can expose a different set.
>
> All alias fields use `reconcile` / `showWhenEmpty: false` in Kupua. Unlike Kahuna,
> Kupua displays reconciled alias values in multi-image views. This is an intentional
> deviation documented in `deviations.md` §28.

## Schema

13 columns per row. Column semantics:

| Column | Values | Purpose |
|---|---|---|
| **Field id** | code-style identifier (e.g. `metadata_byline`, `usageRights_category`, `lease_summary`) | Stable key. Matches `field-registry.ts` where implemented. Invented for Kahuna-only fields using the dotted ES path or component name. |
| **Label** | human label (e.g. "Byline") | UI label as shown in Kahuna; Kupua differences noted in Notes. |
| **Category** | `editorial` / `rights` / `technical` / `location` / `chip` / `lease` / `workflow` / `identifier` / `summary` | Coarse grouping for the summary tables. |
| **ES presence** | `yes` / `partial` / `no` / `derived` | Does the field exist in Elasticsearch as Kupua queries it? `derived` = computed server-side outside ES (e.g. `cost`). |
| **ES path** | dotted path (e.g. `metadata.byline`) or `n/a` | The ES source path. |
| **Kahuna context(s)** | comma-list: `single-panel`, `multi-panel`, `info-panel`, `table`, `filter` | Where Kahuna renders it. |
| **Kahuna multi-select behaviour** | `reconcile-scalar` / `reconcile-chip-array` / `summary-only` / `show-if-all-same` / `always-suppress` / `not-applicable` / `composite-segments` | What Kahuna does in multi-select. |
| **Kupua status** | `implemented` / `partial` / `missing` / `intentionally-omitted` | Kupua's current display status. `intentionally-omitted` means Kupua does not render the field. |
| **Kupua contexts** | comma-list, same vocabulary as Kahuna contexts, or `none` | Where Kupua renders it today. |
| **Parity status** | `matches` / `kupua-improves` / `kupua-omits` / `divergent-by-design` | Summary of current behavior. |
| **multiSelectBehaviour** | `reconcile` / `chip-array` / `always-suppress` / `show-if-all-same` / `summary-only` | Kupua's current multi-image display behavior. |
| **showWhenEmpty** | `true` / `false` / `n/a` | Whether Kupua renders an empty field. |
| **Notes / rationale** | prose, ≤2 sentences | Citations to findings docs (`[findings.md §N]` or `[pills.md §N]`); `[GAP: ...]` flags incomplete parity. |

`[Confidence: H/M/L]` marks rows where the source evidence has differing confidence.

### Row construction rules

- **One row per field.** Composite fields (location) get a single parent row plus indented child-segment rows when Kahuna treats segments independently in reconciliation.
- **Lease records** get one summary row (`lease_summary`, `summary-only`) plus separate rows for any individual lease-derived properties Kahuna exposes outside the per-lease list (e.g. `cost_state` derived from leases + rights).
- **Chip-array fields** (keywords, people, labels, subjects) each get one row, `reconcile-chip-array`.
- **Cost pills** are summarised under `cost_state` (Category: `summary`, ES presence: `derived`). The five states (free / no_rights / pay / overquota / conditional) are documented in Notes rather than as separate rows.

### Scope

Some Kahuna editing details are included where they explain a display difference;
Kupua editing behavior is not classified here.

## Catalogue

Sorted by category then field id. Composite fields have a parent row followed by
indented child-segment rows.

---

### Chip fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| keywords | Keywords | chip | yes | metadata.keywords | single-panel, multi-panel | reconcile-chip-array | implemented | single-panel, table, filter | matches | chip-array | false | Editable in Kahuna multi-select; union of chips with partial/full visual (dark vs white pill). [findings.md §2.6, pills.md §2] Kupua reconciles chips in multi-image display. |
| labels | Labels | chip | yes | userMetadata.labels | single-panel, multi-panel | reconcile-chip-array | missing | none | kupua-omits | chip-array | false | Always shown in Kahuna (no `singleImage` guard); editable chip array. [pills.md §5] ES field is `userMetadata.labels` — separate namespace from `metadata.*`; Kupua has no Labels display field. |
| people | People | chip | yes | metadata.peopleInImage | single-panel, table | reconcile-chip-array | implemented | single-panel, table | matches | chip-array | false | Editable in Kahuna multi-select; same `element--partial` CSS mechanism as keywords. [pills.md §4] Kupua reconciles people chips in multi-image display. |
| subjects | Subjects | chip | yes | metadata.subjects | single-panel, multi-panel | reconcile-chip-array | implemented | single-panel, table, filter | matches | chip-array | false | Display matches; Kahuna pills are read-only. Kupua also supports [bounded membership editing](../deviations.md#bounded-subjects-editing) in Details and Upload Form. |

---

### Editorial fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| metadata_byline | By | editorial | yes | metadata.byline | single-panel, multi-panel | reconcile-scalar | implemented | single-panel, table | matches | reconcile | true | Shown in Kahuna when non-empty or `userCanEdit`; hidden from non-editors when empty. [findings.md §2.8] |
| metadata_bylineTitle | Byline title | editorial | yes | metadata.bylineTitle | single-panel | reconcile-scalar | implemented | single-panel, table | kupua-improves | reconcile | false | Kahuna shows only in the collapsible Additional Metadata section (single-image; not in `ignoredMetadata` so falls through to `ng-repeat`). Kupua promotes to main panel. |
| metadata_copyright | Copyright | editorial | yes | metadata.copyright | single-panel, multi-panel | reconcile-scalar | implemented | single-panel, table | matches | reconcile | false | Shown when non-empty or `userCanEdit`; hidden from non-editors when empty. [findings.md §2.8] |
| metadata_credit | Credit | editorial | yes | metadata.credit | single-panel, multi-panel, filter | reconcile-scalar | implemented | single-panel, table, filter | matches | reconcile | true | Always shown in Kahuna (no outer `ng-if` guard). [findings.md §2.8 "important empty fields"] |
| metadata_dateTaken | Taken on | editorial | yes | metadata.dateTaken | single-panel, multi-panel | reconcile-scalar | implemented | single-panel, table | matches | reconcile | true | Always shown in Kahuna (no outer `ng-if`). [findings.md §2.8 "important empty fields"] |
| metadata_description | Description | editorial | yes | metadata.description | single-panel, multi-panel | reconcile-scalar | implemented | single-panel, table | matches | reconcile | true | Always shown in Kahuna (no outer `ng-if`). Unique: "Add before / Add after" radio in multi-select edit. [pills.md §12] |
| metadata_source | Source | editorial | yes | metadata.source | single-panel | reconcile-scalar | implemented | single-panel, table, filter | kupua-improves | reconcile | false | Kahuna shows only in collapsible Additional Metadata section (not in `ignoredMetadata`, so falls through to `ng-repeat`). Kupua promotes to main panel. |
| metadata_specialInstructions | Special instructions | editorial | yes | metadata.specialInstructions | single-panel, multi-panel | reconcile-scalar | implemented | single-panel, table | matches | reconcile | true | Always shown in Kahuna. Also: Kahuna shows legacy `usageInstructions` alias above this field when present. [findings.md §2.8] |
| metadata_suppliersReference | Suppliers reference | editorial | yes | metadata.suppliersReference | single-panel | reconcile-scalar | implemented | single-panel, table | kupua-improves | always-suppress | n/a | Kahuna shows only in collapsible Additional Metadata section. Kupua promotes it to the main panel for single-image display and suppresses it for multi-image display because coincidental matching IDs are not useful signal. |
| metadata_title | Title | editorial | yes | metadata.title | single-panel, multi-panel | reconcile-scalar | implemented | single-panel, table | matches | reconcile | true | Always shown in Kahuna (no outer `ng-if`). [findings.md §2.8 "important empty fields"] |
| photoshoot | Photoshoot | editorial | partial | metadata.photoshoot (+ photoshoot service) | single-panel, multi-panel | reconcile-scalar | missing | none | kupua-omits | reconcile | false | Kahuna reconciles this service-backed value to a single title or "Multiple photoshoots". Kupua has no photoshoot field or service integration. |
| usageInstructions | Usage instructions | editorial | yes | metadata.usageInstructions | single-panel, multi-panel, table | always-suppress | implemented | single-panel, multi-panel, table | kupua-improves | reconcile | false | Kupua renders a supplied value and uses it as supplemental guidance alongside Special instructions. Deployment-specific BBC mapping from `usageRights` configuration is not present. |

---

### Identifier fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| identifiers_derivative | Derivative of Media IDs | identifier | yes | identifiers.derivative-of-media-ids | single-panel | always-suppress | missing | none | kupua-omits | always-suppress | n/a | [Confidence: M] Kahuna shows this in Additional Metadata → Identifiers and links to source images. Kupua has no corresponding display field. |
| identifiers_replaces | Replaces Media ID | identifier | yes | identifiers.replaces-media-id | single-panel | always-suppress | missing | none | kupua-omits | always-suppress | n/a | [Confidence: M] Kahuna shows this in Additional Metadata → Identifiers and links to the replaced image. Kupua has no corresponding display field. |
| imageId | Image ID | identifier | yes | id | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | always-suppress | n/a | Kahuna does not display the image ID in `gr-image-metadata`. Kupua shows it in panel and table for click-to-copy convenience. |
| uploadInfo_filename | Filename | identifier | yes | uploadInfo.filename | single-panel, multi-panel | show-if-all-same | implemented | single-panel, table | divergent-by-design | always-suppress | n/a | Kahuna shows a shared filename in multi-select; Kupua suppresses filenames for multi-image display because coincidental matches are not useful signal. |

---

### Lease fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| lease_summary | Leases | lease | derived | (leases API — separate per-image endpoint) | single-panel, multi-panel | summary-only | missing | none | kupua-omits | summary-only | n/a | Kahuna shows lease records and a multi-image count summary through a separate leases API. Kupua has no lease display integration. |

---

### Location fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| location | Location | location | yes | metadata.{subLocation,city,state,country} | single-panel, multi-panel | composite-segments | implemented | single-panel, table | matches | reconcile | false | Composite of 4 segments each independently reconciled. Shown when any segment has data or `userCanEdit`. [pills.md §7 D1–D4] |
| ↳ location.subLocation | Sublocation | location | yes | metadata.subLocation | single-panel, multi-panel | reconcile-scalar | implemented | single-panel | matches | reconcile | false | CQL key: "location". Each segment independently reconciled (all-same shown as link, mixed shown as "(Multiple sublocations)"). [pills.md §7 D2] |
| ↳ location.city | City | location | yes | metadata.city | single-panel, multi-panel | reconcile-scalar | implemented | single-panel | matches | reconcile | false | CQL key: "city". [pills.md §7 D2] |
| ↳ location.state | State | location | yes | metadata.state | single-panel, multi-panel | reconcile-scalar | implemented | single-panel | matches | reconcile | false | CQL key: "state". [pills.md §7 D2] |
| ↳ location.country | Country | location | yes | metadata.country | single-panel, multi-panel | reconcile-scalar | implemented | single-panel | matches | reconcile | false | CQL key: "country". [pills.md §7 D2] |

---

### Rights fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| syndication_rights | Syndication Rights (from RCS) | rights | no | n/a (external RCS service) | single-panel | always-suppress | missing | none | kupua-omits | always-suppress | n/a | Kahuna obtains this single-image value from Guardian's external RCS service. Kupua has no RCS display integration. |
| usageRights_category | Rights & Restrictions | rights | yes | usageRights.category | single-panel, multi-panel, filter | reconcile-scalar | implemented | single-panel, table, filter | matches | reconcile | false | Two Kahuna display paths: plain text or BBC-style `usage-rights-summary` React component (config-driven). [pills.md §11] Multi-select: category name or "multiple categories" string. |

---

### Summary fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cost_state | Cost state pills | summary | derived | usageRights.category + leases | info-panel | summary-only | missing | none | kupua-omits | summary-only | n/a | Kahuna derives cost states from rights and lease data and renders summary pills. Kupua has no equivalent cost-state display. |

---

### Technical fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dimensions | Dimensions | technical | yes | source.orientedDimensions ∥ source.dimensions | single-panel | reconcile-scalar | implemented | single-panel, table | matches | always-suppress | n/a | Composite W×H. Kupua reads `orientedDimensions` (post-EXIF rotation) and falls back to `dimensions` — see `widthFromImage`/`heightFromImage` in `field-registry.ts`. Multi-select: suppressed; if `show-if-all-same` is ever wanted, measure the cost of grouping floats first. |
| source_height | Height | technical | yes | source.orientedDimensions.height ∥ source.dimensions.height | single-panel | always-suppress | implemented | table | matches | always-suppress | n/a | `heightFromImage` reads `orientedDimensions` first, falls back to `dimensions`. Table column only (`detailHidden: true`); redundant with Dimensions in panel. |
| source_mimeType | File type | technical | yes | source.mimeType | single-panel, multi-panel | show-if-all-same | implemented | single-panel, table, filter | matches | show-if-all-same | false | `image/` prefix stripped for display by `formatMimeType` in `field-registry.ts`. Useful for confirming a batch is uniform (e.g. all JPEG). [findings.md §2.10] |
| source_size | File size | technical | yes | source.size | single-panel | always-suppress | implemented | single-panel, table | matches | always-suppress | n/a | Kahuna shows in single-image detail; Kupua matches (panel + `defaultHidden` table column). Multi-select suppressed: byte-for-byte matches across a curated selection are vanishingly rare. |
| source_width | Width | technical | yes | source.orientedDimensions.width ∥ source.dimensions.width | single-panel | always-suppress | implemented | table | matches | always-suppress | n/a | `widthFromImage` reads `orientedDimensions` first, falls back to `dimensions`. Table column only (`detailHidden: true`); redundant with Dimensions in panel. |

---

### Workflow fields

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| domain_metadata | Domain metadata | workflow | yes | metadata.domainMetadata | single-panel | always-suppress | missing | none | kupua-omits | always-suppress | n/a | Kahuna renders configured per-field values in a single-image section. Kupua has no field-registry entry or deployment-configured renderer for `metadata.domainMetadata`. |
| lastModified | Last modified | workflow | yes | lastModified | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | always-suppress | n/a | Not found as an explicit field in `gr-image-metadata.html`. Kupua shows in panel (defaultHidden in table). |
| metadata_imageType | Image type | workflow | yes | metadata.imageType | single-panel, multi-panel, filter | reconcile-scalar | implemented | single-panel, table, filter | matches | reconcile | false | Kahuna and Kupua gate display on configured image types; Kupua renders this field only when `gridConfig.imageTypes` is non-empty. |
| uploadTime | Uploaded | workflow | yes | uploadTime | single-panel | always-suppress | implemented | single-panel, table | matches | always-suppress | n/a | Kahuna: single-image only (`ng-if="ctrl.singleImage"`). [findings.md §2.10] Kupua matches: not shown in multi-select. |
| uploadedBy | Uploader | workflow | yes | uploadedBy | single-panel, multi-panel | show-if-all-same | implemented | single-panel, table, filter | matches | show-if-all-same | false | Kahuna: shown when `!hasMultipleValues(uploadedBy)` — effectively show-if-all-same. [findings.md §2.10] |

---

### Alias fields

Config-driven from `grid-config.ts` `fieldAliases`. Kahuna shows these in the
collapsible Additional Metadata section (single-image only). Kupua intentionally
promotes them to the main panel, reconciled in multi-select — an improvement.
See Appendix B for the alias policy decision. All alias fields are
`reconcile` / `showWhenEmpty: false` regardless of Kahuna behaviour.

| Field id | Label | Category | ES presence | ES path | Kahuna context(s) | Kahuna multi-select behaviour | Kupua status | Kupua contexts | Parity status | multiSelectBehaviour | showWhenEmpty | Notes / rationale |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| alias_bitsPerSample | Bits Per Sample | technical | yes | fileMetadata.colourModelInformation.bitsPerSample | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | reconcile | false | Kahuna suppresses all alias fields in multi-select (single-image Additional Metadata only). Kupua uniformly reconciles per alias field policy. |
| alias_colourModel | Colour Model | technical | yes | fileMetadata.colourModel | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | reconcile | false | ICC colour model (RGB/CMYK/Greyscale/LAB). Same alias policy. |
| alias_colourProfile | Colour Profile | technical | yes | fileMetadata.icc.Profile Description | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | reconcile | false | ICC profile description string. Same alias policy. |
| alias_cutout | Cutout | technical | yes | fileMetadata.colourModelInformation.hasAlpha | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | reconcile | false | Boolean: has alpha channel. Same alias policy. |
| alias_digitalSourceType | Digital Source Type | workflow | yes | fileMetadata.xmp.Iptc4xmpExt:DigitalSourceType | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | reconcile | false | IPTC CV; flags AI-generated images — "Multiple values" (mixed human/AI) is editorially significant. Same alias policy. |
| alias_editStatus | Edit Status | workflow | yes | fileMetadata.iptc.Edit Status | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | reconcile | false | XMP workflow field (ORIGINAL/NORMAL/UPDATE/CORRECTION/DELETION). Same alias policy. |
| alias_sceneCode | Scene Code | editorial | yes | fileMetadata.xmp.Iptc4xmpCore:Scene | single-panel | always-suppress | implemented | single-panel, table | kupua-improves | reconcile | false | IPTC Scene Code CV; categorises content type. Same alias policy. |

---

## Summary Tables

### By Kupua status

| Status | Count | Field ids |
|---|---|---|
| `implemented` | 38 | usageRights_category, metadata_imageType, metadata_title, metadata_description, metadata_specialInstructions, metadata_usageInstructions, metadata_byline, metadata_credit, metadata_copyright, metadata_source, metadata_suppliersReference, metadata_bylineTitle, metadata_dateTaken, location, location.subLocation, location.city, location.state, location.country, uploadTime, lastModified, uploadedBy, subjects, people, keywords, dimensions, source_width, source_height, source_size, source_mimeType, uploadInfo_filename, imageId, alias_editStatus, alias_colourProfile, alias_colourModel, alias_cutout, alias_bitsPerSample, alias_digitalSourceType, alias_sceneCode |
| `missing` | 8 | labels, photoshoot, lease_summary, cost_state, syndication_rights, domain_metadata, identifiers_derivative, identifiers_replaces |
| `partial` | 0 | — |
| `intentionally-omitted` | 0 | — |

### By parity status

| Parity | Count | Notes |
|---|---|---|
| `matches` | 24 | keywords, people, subjects, metadata_byline, metadata_copyright, metadata_credit, metadata_dateTaken, metadata_description, metadata_imageType, metadata_specialInstructions, metadata_title, location + 4 child rows, usageRights_category, dimensions, source_height, source_mimeType, source_size, source_width, uploadTime, uploadedBy |
| `kupua-improves` | 13 | metadata_source, metadata_suppliersReference, metadata_bylineTitle, lastModified, imageId, metadata_usageInstructions, all 7 alias fields |
| `kupua-omits` | 8 | labels, photoshoot, lease_summary, syndication_rights, cost_state, domain_metadata, identifiers_derivative, identifiers_replaces |
| `kupua-improves` | 15 | metadata_source, metadata_suppliersReference, metadata_bylineTitle, lastModified, imageId, metadata_usageInstructions, all 7 alias fields |
| `divergent-by-design` | 1 | uploadInfo_filename (Kahuna `show-if-all-same`; Kupua `always-suppress` — coincidental matches not useful signal) |

### By category

| Category | Total rows | Implemented | Missing |
|---|---|---|---|
| chip | 4 | 3 (keywords, people, subjects) | 1 (labels) |
| editorial | 12 | 11 | 1 (photoshoot) |
| identifier | 4 | 2 (imageId, uploadInfo_filename) | 2 (identifiers_derivative/replaces) |
| lease | 1 | 0 | 1 (lease_summary) |
| location | 5 | 5 | 0 |
| rights | 2 | 1 (usageRights_category) | 1 (syndication_rights) |
| summary | 1 | 0 | 1 (cost_state) |
| technical | 5 | 5 | 0 |
| workflow | 5 | 4 | 1 (domain_metadata) |
| alias | 7 | 7 | 0 |
| **Total** | **46** | **38** | **8** |

> Counts are by table section, not by the Category column. Alias rows remain grouped
> together even when their Category value is editorial, technical or workflow.

---

## Selection-of-one rule

**A selection of exactly one image renders the single-image metadata panel; multi-image reconciliation rules do not filter its fields.** The multi-image path applies when at least two images are selected.

Consequence:

- The multi-select rendering path (with `always-suppress` filtering, chip partial/full visuals, `summary-only` lease counts, `show-if-all-same` gating, `Multiple values` placeholders) is gated on `selectionCount >= 2`.
- At `selectionCount === 1`, the panel renders as `ImageMetadata`; at two or more, `MultiImageMetadata` applies the multi-image reconciliation rules.
- The `multiSelectBehaviour` column in this catalogue is therefore only meaningful when at least 2 images are selected. At count=1, every field with a value renders.

This rule is separate from each field's behavior when two or more images are selected.

---

## Appendix A: Files referenced

- `kupua/exploration/docs/01 Research/selections-kahuna-findings.md` — Kahuna selection state, reconciliation algorithm, performance root causes
- `kupua/exploration/docs/01 Research/selections-kahuna-pills-location-leases-findings.md` — per-field chip, location, lease, rights, description, photoshoot behaviour
- `kahuna/public/js/components/gr-image-metadata/gr-image-metadata.html` — Kahuna's metadata panel template (primary source)
- `kahuna/public/js/components/gr-image-metadata/gr-image-metadata.js` — `ignoredMetadata` list, `isUsefulMetadata()`, `identifiers`, `additionalMetadata` construction
- `kahuna/public/js/components/gr-info-panel/gr-info-panel.html` — cost state pills template
- `kupua/src/lib/field-registry.tsx` — Kupua's field definitions (source of truth for implemented fields)
- `kupua/src/lib/grid-config.ts` — alias field ES paths and display config

## Current Configuration Boundaries

- Alias definitions vary by deployment. The listed defaults use reconciliation and
  appear in Kupua's main metadata panel.
- Image type is displayed only when `gridConfig.imageTypes` is non-empty.
- `metadata.usageInstructions` is a supported field and supplemental guidance for
  Special instructions. Kupua does not map deployment-specific BBC usage-rights
  configuration to it.
- `metadata.domainMetadata` has no Kupua field-registry entry or configured display
  renderer; its presence in a data shape does not provide display support.
- `uploadedBy` and `source_mimeType` use `show-if-all-same`; filename and supplier
  reference are suppressed for multi-image display.
