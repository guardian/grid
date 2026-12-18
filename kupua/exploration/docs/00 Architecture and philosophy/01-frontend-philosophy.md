# Kupua — Frontend Philosophy

This guide describes the UX principles and current boundaries of Kupua's design.

---

## The Core Idea: One Ordered List, Many Densities

Kupua presents a single ordered list of images. Every view — table, thumbnail grid, single-image — is a **different density** of the same list. There is no "search page" and "image page" — there is one page with a density knob.

The density spectrum, from most-metadata to most-image:

| Density | What you see | What it's for |
|---|---|---|
| **Table (compact)** | Small rows, truncated fields, maximum rows on screen | Scanning metadata quickly, triage |
| **Table (comfortable)** | Taller rows, full Description visible, more breathing room | Reading metadata, quality checking descriptions |
| **Thumbnail grid (N per row)** | Image thumbnails in a grid, N across | Visual scanning, "I know it when I see it" |
| **Thumbnail grid (fewer per row)** | Larger thumbnails, 3→2 per row | Closer inspection, comparing a few candidates |
| **Single image (with panel)** | One image fills the main area, metadata panel beside it | Detailed review, editing metadata |
| **Single image (clean)** | Just the image, no chrome | Presentation, visual inspection |
| **Zoomed image** | Pan/zoom within one image | Checking sharpness, reading text in image |

The design aim is to retain the user's context between densities, without exposing intermediate internal states. Placement rules and their deliberate relaxations vary by transition; see the [position guide](02-focus-and-position-preservation.md).

### Context is Sacred — The "Never Lost" Principle

> **Deep dive:** The full focus model, phantom focus, position-preservation engine, and
> relaxation model are in `02-focus-and-position-preservation.md`. This section is the
> summary; that document is the spec.

Focus, selection, editing and viewport placement are distinct kinds of context:

- **Focus** survives density changes. If image #47 is focused in the table, it stays focused in the grid, and vice versa.
- **Selection** survives density changes. If 5 images are selected in the table, switching to grid shows 5 selected images.
- **Edit state** has its own ownership and lifetime; see the [mutation guide](mutation-architecture.md).
- **Scroll position / "place in the list"** follows transition-specific preservation rules.
- **Search context** identifies the query, filters and sort behind the results.

The user should **never** feel lost. Every transition should feel like zooming in or out on the same material, not like navigating to a different place.

#### What happens when the focused item leaves the result set?

Search and filter changes have different continuity rules from density changes.
The [position guide](02-focus-and-position-preservation.md) describes focus and
placement; the [selection guide](05-selections.md#4-persistence--survival-matrix-and-hydration)
describes when selection is cleared or retained.

### Density is not View Mode

The progression from table to grid to single image is a **continuum**, with distinct control stops. Grid, Table and Justified have buttons. Grid selection is idempotent;
clicking active Table or Justified returns to Grid. The spectrum above expresses design intent; current preservation rules and
deliberate relaxations belong in the [position guide](02-focus-and-position-preservation.md).

---

## Interaction Principles

### 1. Click means Search, Edit is a Deliberate Mode

Supported metadata values are search links, including in the table. Editing uses
separate metadata controls; table cells are not direct text editors. The
[component reference](component-detail.md#metadata-field-owners) describes the editors.

### 2. Click-to-Search is Rich

Metadata links support search and, where applicable, Shift and Alt gestures to
refine or exclude values. These gestures share the current search context.

### 3. Selection is Not Focus

Kupua has two distinct concepts for "which image am I looking at":

- **Focus** (single): Which image has the highlight? Used for keyboard navigation and visual tracking.

- **Selection** (multi, session-local): Which images are checked for supported batch operations? Selection includes tickbox and range gestures; Cmd/Ctrl is reserved, not a toggle.

**Selection is orthogonal to focus.** It survives density and sort changes. By default a new search clears the selection, rather than pruning only images that no longer match. See the [selection guide](05-selections.md).

**Selection is not in the URL** (matching kahuna — only `ids=` from the Share button represents a selection-like concept in the URL, and that's a different thing).

### 4. The Metadata Panel is Shared

Metadata presentation adapts to context:

- **On the search/grid page:** Shows common metadata for selected images. When one image is focused (but not selected), shows that image's metadata. Editing affects all selected images.
- **On the single-image view:** Shows that image's metadata. Editing affects that one image.
- **When multiple images are selected:** Shows shared values, flags differences ("Multiple values"), offers batch-edit via pencil icon.

The panel is always available — it doesn't require a separate page or route change. It slides in from the side or is always visible depending on screen width.

### 5. The Table is a Power Tool

The table supports scanning, sorting and filtering metadata at speed.

Density is a per-tab preference, independent of search history.

### 6. Actions Follow Context

Actions use context and authority to determine availability. Selection edits capture
specific targets on admission; detail edits target the open image. See the
[mutation guide](mutation-architecture.md) for ownership and recovery.

---

## Discovery: Beyond Search

Filters expose aggregation buckets in the current search context and turn choices
into search clauses. The [facet reference](component-detail.md#facet-filters-componentsfacetfilterstsx)
describes available buckets and disclosure limits. Maps, trending views and other
richer discovery interfaces are not part of this interface.

---

## Summary

The density continuum organizes browsing; search, selection and editing retain
distinct roles within that shared context.













