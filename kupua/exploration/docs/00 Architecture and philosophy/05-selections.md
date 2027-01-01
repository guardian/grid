# Selections — Architecture

> Reference for multi-image selection, its persistence, presentation and limits.
> See also the [component reference](component-detail.md#selection-system) and
> [mutation architecture](mutation-architecture.md).

---

## 1. Goals (and explicit non-goals)

Selection identifies specific images independently of focus. It survives sort,
reload in the same tab, detail and density changes, but the default policy clears
it on a new search or Home. The Details panel reconciles shared metadata and
supports edits to captured selected targets. Range selection is bounded by the
configured selection cap and does not commit a truncated range. Cmd/Ctrl-A
does not select the entire result set.

## 2. Selection Mode — modal, but not load-bearing modal

Kupua enters Selection Mode the moment `selectionCount > 0` and exits the moment it returns to 0. There is no explicit "Select" toggle button in the toolbar. Mode entry is implicit from the first tickbox click (desktop) or first long-press (touch).

In selection mode, clicking an image body toggles selection rather than opening it.
Focus is retained separately and its ring is suppressed while selection is active.

## 3. State shape

`selection-store.ts` is a Zustand store separate from `search-store.ts`.

The store holds selected IDs, a range anchor, a bounded metadata cache, pending
fetch IDs and a reconciled field view. It exposes selection, metadata acquisition,
hydration and publication actions. The [store](../../../src/stores/selection-store.ts)
and [reconciler](../../../src/lib/reconcile.ts) define their current types.

**Storage choices and why:**
- `Set<string>` for `selectedIds`: O(1) membership, O(1) toggle, well-suited to persist as `Array.from(set)`. Avoids `Immutable.OrderedSet` (Kahuna's choice) — we don't need insertion-order preservation; the anchor is explicit.
- IDs only, no payloads in the set. Payloads live in the `metadataCache` LRU and the regular search-store buffer — the set is the source of truth for *what is selected*, never *what the data looks like*.
- `Map<string, Image>` LRU for metadata: cap 5000. Most reconciliation work happens against the in-buffer items + cache; only a tail of items needs network fetch.
- `metadataRevision`: runtime invalidation for mutable-cache readers. Fetch/hydration completion advances it once per batch that inserts a new key or replaces an image object. Empty/failed batches and identical references do not advance it. `useSelectionMetadataRevision()` is consumed by the panel-local resolver, which supplies matching inputs to the metadata, cost, lease and usage summaries. The LRU stays mutable; the parent search page does not subscribe to its revision. Reconciliation completion remains a separate notification.
- `pendingFetchIds`: prevents thundering-herd when reconciliation is requested twice in quick succession (e.g. add 500 items via shift-click then user pans the details panel).

**Cohesion rules:**
- `setAnchor(id)` MUST call `ensureMetadata([id])`. Range-select's server-walk path needs the anchor's sort values; without this, every server-walk eats an extra round trip.
- `add(ids[])` MUST call `ensureMetadata(ids)`. Reconciliation cannot run on uncached items; we want range-add to surface the metadata fetch as part of the action, not as a downstream surprise.
- `add(ids[])` and `remove(ids[])` form unique deltas against the evolving selection Set before reconciliation or metadata work. Repeated targets in a range batch affect counts once. Selection membership is published atomically; persistence remains debounced.

### Completed Panel Presentation

Selection membership is immediate, but an already-populated Details/Usages panel
keeps its completed presentation while selected metadata is fetching or reconciled
fields are pending/dirty. That presentation includes the single/multi-image mode,
reconciled view, image references and matching totals, so old fields cannot be mixed
with a new selection denominator or cost/lease/usage cohort. `aria-busy` indicates
the pending replacement without blanking the displayed data.

The existing route-local resolver owns this state in the mounted panel consumers,
not the parent search page or selection store. Metadata summaries remain cache-based;
single-image and usage resolution remain buffer-first with cache fallback. Image
reference arrays are memoized from those inputs; neither payloads nor the LRU are
cloned. Full reconciliation stays on its existing idle path.

With no completed presentation yet, initial available-data/absence rendering remains
unchanged. A resolved single-image transition can display immediately without waiting
for multi-field reconciliation. Clear/navigation discards the previous selection's
display, and a late response cannot resurrect it. Failed metadata fetches settle
through the existing absent-data reconciliation rather than holding old content busy
forever. This display state is runtime-only and is never persisted.

<a id="4-persistence"></a>

## 4. Persistence — survival matrix and hydration

Wired via `zustand/middleware` `persist`, matching the established pattern (`column-store`, `panel-store`, `ui-prefs-store`).

- `partialize`: persist only `selectedIds` and `anchorId`. The metadata cache is rebuilt on demand; `metadataRevision`, `pendingFetchIds` and `reconciledView` are runtime-only.
- Storage: `sessionStorage`. Survives reload within a tab. Does not leak across tabs (matches selection mental model — selection is "what I'm working on right now").

### Survival matrix (default behaviour: `SELECTIONS_PERSIST_ACROSS_NAVIGATION = false`)

| Surface | Survives? | Mechanism |
|---|---|---|
| Sort change (`orderBy`) | YES | `useUrlSearchSync` detects sort-only via `isSortOnly`; clear hook skips. |
| Page reload | YES | persist middleware. Hydration repopulates `metadataCache` via `getByIds`. |
| Image detail open/close | YES | `image` is a `URL_DISPLAY_KEY`; no search fires. |
| Density toggle (grid↔table, column count) | YES | Session-persisted UI preference outside URL/history; no navigation, selection clear or density-only search. |
| Tier-mode change (buffer↔two-tier↔seek) | YES | Internal state; no URL change, no search. |
| Home logo | NO | `resetToHome()` calls `selection.clear()`. |
| Any new search (query, filter, date range, saved search, URL paste) | NO | `useUrlSearchSync` clear hook (gated on flag). |
| New-images ticker click | NO | `StatusBar` ticker `onClick` calls `clear()` before `reSearch()`. |
| Browser back / forward | NO | Same `useUrlSearchSync` clear hook (covers `isPopstate`). |
| Login/logout / forced session change | NO | sessionStorage is per-tab; new context starts clean. |
| Bulk metadata-action completion | YES | Captured targets and selection membership are independent. |

**Items disappearing from results mid-session** (background ingestion deletes a selected image): the ID stays in `selectedIds`. Reconciliation tolerates missing items in the cache. Hydration drop only fires on cold start.

### Position preservation on sort changes

Selections surviving a sort change is necessary but not sufficient — without position preservation, the user's viewport resets to the top and they lose their place.

The active selection anchor wins whether or not an older explicit focus remains in
the store. `captureSearchContinuity` chooses it with its placement and a retain-focus
treatment in `useScrollEffects`' pre-passive layout capture. `useUrlSearchSync`
consumes that record rather than choosing again. The existing resolver locates it in
the new order and publishes the resolved target with its operation owner; selection
does not become explicit focus.

User-initiated AI sorting consumes that same pre-passive capture. Its in-memory
action replaces placement ownership without cancelling pending AI discovery;
completion retains selection and older focus while adopting the latest same-query
target/placement. Query/filter changes and AI entry/exit still clear selection under
the existing navigation rule. History remains a separate compatibility boundary.

**Key properties:**
- Priority chain on sort change: active `selectionAnchorId` before older `focusedImageId`.
- `focusedImageId` is unchanged, including when focus and selection anchor are equal.
  Clearing selection restores any older focus's ordinary
  role; a selection created without focus does not gain a surprise focus ring.
- Both cases use the same preservation pipeline, not a second selection scroll engine.
- Gated by `isSortOnly` / `sortOnly` — only fires on sort changes, independently of the persistence flag (see below).

**Files:** `lib/search-continuity.ts`, `useUrlSearchSync.ts`, `search-store.ts`,
`useScrollEffects.ts` (capture and owned placement).

### Position preservation on grid layout changes

Panel opening, closing or resizing, and browser-width changes can change the grid's
column count. `ImageGrid.captureAnchor` reads current selection state at the resize
boundary and tries the active selection anchor, then explicit focus, then the usable
viewport anchor. Unresolvable identities fall through to the next candidate.

The existing grid capture/restore math handles placement in both global and
buffer-local coordinates. No new subscription, renderer-wide selection lookup,
search or focus mutation is introduced. Selecting another image updates the anchor
used by the next resize. Clearing selection by itself leaves the viewport stationary.

### Flag: `SELECTIONS_PERSIST_ACROSS_NAVIGATION`

Lives in `constants/tuning.ts` and defaults to `false`. When enabled, it changes
the navigation clear policy; Home and the ticker have explicit clear paths.
There is no UI for configuring the flag or displaying selection drift.

**Relationship to position preservation:** The flag controls whether selection *survives* a navigation — it has no effect on position preservation logic. For search navigation, preservation via the selection anchor fires **only on sort-only changes** regardless of flag state. With flag=true and a non-sort change (query, filter), the selection survives but position is handled by the viewport-anchor mechanism (existing phantom-focus path), not by the selection anchor. This is deliberate: on a query change the anchor image may not exist in the new results, making it an unreliable position target. Sort changes merely reorder the same result set, so the anchor is always findable. Grid layout reflow is separate from search navigation and uses the selection anchor independently of this flag.

### Metadata publication

`publishSelectedMetadata(images)` accepts image bodies for selected or already-cached
IDs without changing membership, anchor or persistence. A changed batch advances one
metadata revision and requests the existing coalesced reconciliation only when a
currently selected body changes. It does not hydrate the selection or acquire metadata.
Resident buffer replacement alone is not selected-cache publication, and this action
does not itself order competing read completions. Grouped image publication and accepted
ordinary touched-ID reads invoke it explicitly through the existing owners. Read acceptance
applies the document-lifetime metadata floor before updating the cache; an older resident
body cannot displace a newer retained selected body. No permanent buffer-scanning subscriber
or post-write hydration is involved. See [state management](state-management.md).

### Hydration on mount

Explicit lifecycle publication retains selected IDs, their anchor and captured operation
targets, replacing cached content with unavailable/deleted bodies. Unavailable target
counts are separate from unresolved reads and missing capabilities; an operation blocks
its complete target set rather than executing an eligible subset. Resident ranges skip
terminal interiors with explicit feedback and retain any existing selection of those
IDs. Unavailable endpoints refuse the range without changing selection. Touch admission
and drag selection follow the same unavailable-target rule. Lifecycle facts protect
selected IDs from later hydration omissions; ordinary cold-hydration rules below remain.

- `useSelectionStore.getState().hydrate()` called once from the `/search` route's mount effect. (The persist middleware repopulates `selectedIds` synchronously before mount; `hydrate()` is what kicks the metadata fetch so the multi-image panel renders reconciled values rather than dashes.)
- `hydrate()` calls `getByIds(selectedIds)`. Successful omissions are dropped only while the captured selected Set and anchor still own the selection. Clear or newer membership/anchor intent prevents the old response from repairing membership, changing the retained cursor anchor or consuming toast deduplication. For touched IDs, captured read issuance additionally prevents an old omission from undoing newer canonical publication; fresh cold-hydration omission behavior remains.
- Ordinary late metadata may still populate the same mutable LRU, publish a changed-batch revision and request coalesced reconciliation of current selection. Touched-ID body acceptance additionally checks issuance and the metadata floor, independently accepting current negative authority. An obsolete completion leaves an empty cleared view untouched. Display/reconciliation `generationCounter` changes are not selection intent; this is not a global last-started-read-wins policy.
- If hydration removes the current anchor, `electFallbackAnchor` chooses the last remaining ID in insertion order, or null when empty; retained cursor ownership follows that same ID. Surviving and unset anchors are preserved, and failed metadata retrieval does not change selection membership or the anchor.
- A one-time **information toast** — *"N items from your previous selection are no longer available."* — fires when drift is detected. Deduped via a module-level flag, reset on `clear()`.
- **Cap:** `VITE_SELECTION_CAP` sets the maximum distinct membership. If a restored set exceeds a lowered cap, retain all IDs and ask the user to reduce or clear it. Hydration resumes once membership fits; restoration does not silently discard images.

**Why sessionStorage not localStorage:** selections are tab-local work-in-progress, not preferences.

**Why not URL:** physically impossible above ~50 items (URL length); also conceptually wrong (URL is for shareable state, selection is private working state).

## 5. Click semantics — one pure function, three rules

All click handlers in `ImageGrid` and `ImageTable` delegate to a single pure function:

```ts
type ClickKind = "tick" | "image-body";
type Modifier = "none" | "shift" | "meta-or-ctrl";

interface ClickContext {
  targetId: string;
  kind: ClickKind;
  modifier: Modifier;
  inSelectionMode: boolean;        // = selectedIds.size > 0
  anchorId: string | null;
  // For range-resolution. May be undefined when target/anchor is out-of-buffer.
  // Anchor undefined → effect carries null in anchorGlobalIndex; hook resolves
  // via positionMap or via a searchAfter({ ids: anchorId }) fallback.
  targetGlobalIndex: number | undefined;
  anchorGlobalIndex: number | undefined;
  // Optional sort cursors, sourced by the caller from metadataCache /
  // results buffer when available. Hook resolves nulls itself.
  targetSortValues: SortValues | null;
  anchorSortValues: SortValues | null;
}

type ClickEffect =
  | { op: "open-detail"; id: string }
  | { op: "set-focus"; id: string | null }
  | { op: "toggle"; id: string }
  | { op: "set-anchor"; id: string }
  | {
      op: "add-range";
      anchorId: string;
      anchorGlobalIndex: number | null;       // null = evicted / unknown
      anchorSortValues: SortValues | null;    // null = caller didn't have it; hook resolves
      targetId: string;
      targetGlobalIndex: number;              // always available — user just clicked it
      targetSortValues: SortValues;           // always available from the clicked image
    };

function interpretClick(ctx: ClickContext): ClickEffect[];
```

**Range effects** carry endpoint IDs, nullable global indices and optional sort
cursors so the range hook can choose the in-buffer or server-walk path.

**Rule table** (this is the contract — change it deliberately, with new tests):

| Mode | Target | Modifier | Effects |
|---|---|---|---|
| Not in Selection Mode | image body | none | `set-focus(id)` then (in click-to-open mode) `open-detail(id)` — current behaviour, untouched |
| Not in Selection Mode | tick | any | `set-anchor(id)`, `toggle(id)` — enters Selection Mode |
| In Selection Mode | image body | none | `toggle(id)` (does NOT open detail, does NOT change focus) |
| In Selection Mode | image body | shift | If `anchorId` set: `add-range{polarity}` — anchor unchanged, polarity = anchor currently selected ? add : remove. If no anchor: `set-anchor(id)`, `toggle(id)` |
| In Selection Mode | tick | none | Same as image-body none |
| In Selection Mode | tick | shift | Same as image-body shift |
| Any | any | meta/ctrl | Reserved — currently no-op. |

**Anchor rule:** non-shift selection click sets the anchor. Shift-click operates relative to the anchor without moving it. The user re-anchors by non-shift-clicking elsewhere.

**Polarity rule:** the anchor's current selection state determines whether the range adds or removes. The anchor is set by a non-shift click which also toggles it — so if the anchor is selected, the user was in an adding gesture → range adds. If the anchor is unselected, the user was in a removing gesture → range removes. Mixed ranges (some items already in the right state) are no-ops on those items.

**Why this shape is easy to refine:** the entire interaction policy lives in one pure function with a small fixed input/output contract. Rule changes are: (a) edit the table, (b) edit the function, (c) update tests. UI components stay untouched.

## 6. Range selection — never silently drop

Kahuna's bug was that range expansion was bounded by *loaded-and-rendered images*. We won't repeat it. Two paths:

**In-buffer fast path.** When both anchor and target are inside the current windowed buffer (`bufferOffset ≤ idx < bufferOffset + results.length`), resolve the range from `results[]` directly. No network, microsecond cost. This is the common case at <1k results and the typical case for adjacent shift-clicks.

Both captured endpoint identities must match their current displayed slots before
this fast path commits. It follows displayed order even while global ranks are
uncertain; it does not perform a membership read merely to select resident images.

**Server-walk path.** When either end is outside the buffer (or both are), `getIdRange(params, fromCursor, toCursor, signal?)` walks `search_after` between two cursors with `_source: false`. It returns the ID list with a `truncated: boolean` flag.

Ordering uncertainty or a conflicting resident hint requires one current-query
search for both endpoint identities and tuples; mget/cache presence is not membership
evidence. Verification and walking share the query scope and upload cutoff. Missing
endpoints or required-read failure leave selection unchanged. The range owner covers
verification, walking and commit, allowing one ordering reacquisition while newer
range, selection, query or anchor intent takes precedence.

**Unknown endpoint order:** an empty first result permits exactly one swapped attempt.
`walked` counts examined hits, including overshoot and cap lookahead, so positive progress
does not rule out a wrong initial guess. The existing full-tuple comparator owns order,
including ties and nulls; the hook does not reconstruct it. Correct-direction successful
walks add no retry/read. Both attempts share the same cancellation and publication owner.

- **Hard cap:** a walk defaults to the selection cap; `VITE_RANGE_HARD_CAP` can override its read bound. A truncated walk is not committed. A complete walk that would overflow the distinct selection is also refused without applying a partial range.
- **Soft cap:** at 2,000 IDs the action proceeds without prompting, but an informational toast announces the size. Numbers come from the position-map delta when available; otherwise from the post-fetch result.
- **Cancellation and ownership:** a server walk owns its result, failure feedback and busy/timing finalization. A newer range (including synchronous in-buffer or unavailable-anchor takeover), clear, actual add/remove/toggle or anchor change, query/order change, or unmount aborts it and releases busy state. Invalidating a walk never clears selected IDs itself; sort/detail/density survival remains as in section 4.
- The hook's single request-local cancel/cleanup ref replaces the old range-only generation/controller pair. Selection and search subscriptions exist only during a pending walk and are removed before its own commit. Membership Set identity and anchor changes invalidate; the existing search key is compared only when params identity changes. No-op membership, metadata-only notifications and display/pagination/buffer updates preserve ownership. No extra read, retry, eager scan or persisted field is added.

Long-press captures the old-anchor range with `reanchorToTarget`, leaving the hook
responsible for endpoint chaining. The hook moves the anchor before capturing walk
ownership and retains that endpoint after its current commit, even when removal
would otherwise elect a fallback. Resident and fetched ranges share that commit.
Shift-click does not request chaining. External anchor/membership changes and newer
gestures still cancel pending publication; an obsolete gesture never resumes or merges
with its successor. A committed long-press on the already-selected endpoint also
retires pending work, without another range read or membership change. Ordinary
no-op store notifications still preserve ownership. Neither range path changes focus.

**On position-map availability:** in two-tier mode (1k–65k) we have a position map and can compute exact range size *before* the network call — useful for the soft-cap toast wording. In seek mode (>65k) we only know the count post-fetch; the toast fires then. In normal mode (<1k) we're always in-buffer fast path.

## 7. Reconciliation — lazy, incremental, bounded

The naive approach (Kahuna's) is O(N² × F) per toggle. We need O(F) per toggle for typical add/remove operations, and we need range adds of thousands of items to NOT block the main thread.

**Algorithm:**

The reconciled view is a `Map<fieldId, FieldReconciliation>`. For each field, the reconciliation state holds:
- `kind: "all-same" | "all-empty" | "mixed" | "pending"`
- For "all-same": the agreed value and cohort count. "all-empty" also retains its cohort count, distinguishing zero-member initialization from selected images whose values are empty.
- For "mixed": three numbers — `valueCount` (items with non-empty value), `emptyCount` (items with empty value), and a small `sampleValues` array (cap 3, for tooltip "e.g. Reuters, AP, Getty").
- For "pending": the field's reconciled value isn't computed yet (range add not yet processed, or metadata still loading). The panel renders a per-field placeholder (subtle dash) in the value slot, label intact — NO panel-wide "Loading reconciled view…" overlay.

**Incremental update on `toggle(id)`:** synchronous, O(F).

1. If image's metadata is in the cache, compute the per-field delta immediately:
  - On add: a populated value starts "all-same" only from an "all-empty" count of zero. A nonzero empty cohort becomes "mixed" with one populated member and its previous empty count retained. If currently "all-same" and the new value differs → "mixed". If currently "mixed" → bump counts.
  - On remove: scalar deltas stay synchronous where possible; dirty fields request a full recompute on the next idle callback.
2. If metadata is not cached, mark fields pending and call `ensureMetadata`. Metadata completion requests a full recompute rather than an incremental scheduled delta.

**Batch add:** unique all-cached deltas are folded synchronously. If any changed ID is
uncached, fields become pending until metadata completion requests full reconciliation.
The Details panel retains field labels and uses per-field placeholders, not a panel-wide
loading state.

**Private full reconciliation:** `requestFullReconcile()` coalesces pending requests into
one `requestIdleCallback` (or `setTimeout 0` fallback). It scans the current cached selected
images once, publishes the full view and clears `isReconciling` together. Empty selections,
including hydration that drops every ID, publish the canonical empty view. No ID queue or
incremental scheduling API is involved. `clear()` invalidates the request identity, so an
already-queued callback cannot consume newer work or replace the cleared view.

This defers full-scan work but does not split it across frames or guarantee a
frame-blocking bound. Pending fields use placeholders without a panel-wide overlay.

**Cost envelope:** cached single-image deltas are O(F), cached batch deltas are O(changed IDs
times F), and full recomputation remains O(selected cached images times F). Coalescing
removes redundant scheduling/ID-queue construction, not the full scan's cost. Large-selection
timing remains measurement-gated; the obsolete chunk-size setting has been removed.

**Buffer images are metadata-complete.** `SOURCE_INCLUDES` in `es-config.ts` covers all three field tiers — Tier 1 (grid density), Tier 2 (table density), Tier 3 (detail panel) — including every field the reconciler reads: keywords, location sub-fields, mimeType, colour model, usageRights.category, and all fileMetadata sub-fields. Images in the search `results[]` buffer therefore carry complete panel metadata. The `ensureMetadata` / `getByIds` path is only *strictly necessary* for:
- Images rehydrated from sessionStorage (buffer is gone after reload).
- Images range-selected via server-walk that fell outside the buffer window.
- Images that have since scrolled out and been evicted from the buffer.

`ensureMetadata` deduplicates pending fetches. Cached metadata can represent only
part of a selection; a reconciled view does not imply every selected image loaded.

**Server cost and validity for cached images (media-api mode).** `getByIds` (`POST /images/mget`) attaches server enrichment to returned images. The Cost Summary and single-selection panel use the current search's overlay first, then this attachment, then local rules. The attachment is evicted with the image and has no separate expiry. Direct-ES reads attach nothing.

**Memoisation key:** the `reconciledView` is invalidated by a generation counter bumped on any selectedIds mutation AND on each chunk completion during lazy recompute. No structural diffing.

## 8. What gets reconciled, what doesn't

Mirroring Kahuna's structural rule — fields that don't make sense across multiple images are simply not rendered in multi-select.

**Selection-of-one renders the single-image panel.** A selection of exactly one image uses `ImageMetadata`; multi-image reconciliation and filtering apply to two or more. With no selection, the panel presents the focused image when available.

The field registry classifies multi-select presentation using `multiSelectBehaviour`.

- `reconcile` (default for editable text fields): runs full reconciliation, shows value or "Multiple values".
- `chip-array`: per-chip partial/full visual via the shared chip component (keywords, people, labels, subjects). Reconciliation groups by chip value across the selection and emits `{ chips: [{ value, count }], total }`.
- `always-suppress`: never shown in multi-select (id, fileName, suppliersReference, dimensions, uploadTime, identifiers).
- `show-if-all-same`: shown only when all selected items agree (uploadedBy, source_mimeType — "12 selected items, all JPEG" is useful; "Multiple file types" is less so). Otherwise hidden.
- `summary-only`: rendered as a count-summary line, no per-record reconciliation. Used for leases.

The authoritative per-field assignment lives in [`field-catalogue.md`](field-catalogue.md).

**Important empty fields.** Fields marked `showWhenEmpty` remain visible when their values are empty.

**Array fields (keywords, people, labels, subjects).** Reconciliation groups chips by
value and distinguishes values present on some selected images from values present
on all. Editable fields offer the applicable add and remove actions.

**Chip disclosure (KUP-035).** Each multi-image chip field initially mounts at most
20 values, frequency-descending with stable ties. `Show more…` mounts the complete
field; `Show fewer` removes the remainder and scroll-anchors its header (subject to
the panel's physical scroll limit). Complete lists of 20 or fewer have no control.
The shared `FieldDisclosure` owns the labels, styling, expanded/controlled-region
accessibility and focus/anchor behaviour, not fetching or expansion state. Deferred
collapse focus recovery yields to another focused control; a removed disclosure
button falls back to its header only when focus has fallen to the document body. Details'
per-field expansion lasts for the `MultiImageMetadata` component lifetime and
survives pending, empty and refreshed reconciled views; it is not persisted.
Expansion/collapse issues no requests. Reconciliation, counts, partial/full styling
and plain/Shift/Alt searches still use the complete selection. Filters deliberately
keeps its existing 10 initial buckets and bounded 100-bucket expansion, loading and
stale-result ownership. Single-image presentation and section layout are unchanged.
This bounds default pill rendering, not reconciliation work; intentional expansion
can still mount thousands of pills and stall. There are no batches or virtualisation.

**Composite-scalar fields (location).** Location is rendered as four independent rows —
`subLocation`, `city`, `state`, `country` — each reconciled independently. A selection can be
"all-same" on country but "mixed" on city, and the panel shows that. Kupua mirrors this:
location is registered as four scalar entries (or one synthetic `location-segments` group with
per-segment `FieldReconciliation`), not as a composite path. Editing in Kahuna saves all four
in one batch but display is fully per-segment.

**Lease and cost summaries.** Lease summaries count images, not interchangeable
lease records; individual leases are not reconciled across images. Cost and validity
use server enrichment when available. See [syndication and leases](07-syndication-and-leases.md).

## 9. Drift handling — selection vs search results

The default navigation policy clears selection on a new search. Selected IDs can
still become unavailable while retained; lifecycle publication and cold hydration
handle those cases as described in §4. There is no in-view drift count or
"Show only selected" control.

## 10. Touch / mobile

Per UX call: GPhotos-style.

- **Long-press** (default 500ms; tunable in `constants/tuning.ts`) on any cell enters Selection Mode and toggles that cell.
- **Second long-press** selects a range from the previous anchor using its existing selected/unselected add/remove polarity, then retains the new endpoint for chaining. A newer gesture cancels a pending range rather than accumulating unfinished gestures.
- **Drag after long-press** selects the range origin→finger live (loaded images, tracked by global position); dragging back releases what the drag added, starting on a selected image erases, and edges auto-scroll. On release, any never-loaded part of the range goes through the same range walk, whose polarity follows the origin's selected state.
- **Tap** in Selection Mode toggles, same as desktop click.
- **No tickbox visible until Selection Mode is active**, then visible on every cell (no hover concept on touch).
- **Long-press a tick to exit Selection Mode?** No. Only the toolbar Clear button exits.
- **No swipe gestures on cells** — those are reserved for image detail (carousel/dismiss).

`useLongPress.ts` accepts touch-pointer events, not slow mouse presses, and cancels
before its threshold on movement or scrolling. Grid and table share
`handleLongPressStart` and the route-mounted range hook. Coarse-pointer profiles
use Click-to-Open and the selection FAB; touch events on hybrid devices still work.

## 11. Toolbar — "Selection Status Bar"

The selection bar shows the selected count and Deselect. Shared actions are
available through the selection controls, including `SelectionFab` on the compact
shell. Progress and issues belong to Activity, not the selection bar. See the
[component reference](component-detail.md#selection-ui) and [mutation guide](mutation-architecture.md).

## 12. Details panel — branching

With no selection, the panel shows focused-image metadata when available. One
selected image uses `ImageMetadata`; two or more use `MultiImageMetadata` and the
reconciled view. The latter presents shared, empty, mixed, chip and summary values
according to field classification, with editing controls where supported.

The focused image, if any, is **suspended** in multi-select mode — its single-image metadata is not shown. Rationale: the panel is one surface; we shouldn't double up. (Alternative considered: split panel with both views. Rejected as visually noisy and confusing.)

When the user clears selection, the panel reverts to focused-image metadata.

**Focus during Selection Mode — visually gone, retained in memory.** When `selectionCount > 0`:
- The focus *ring* on cells is suppressed (`isFocused` derived state evaluates to false in Selection Mode for visual purposes).
- `focusedImageId` in the store is **not cleared** — if it was set before entering selection mode, it persists for history snapshots and will become visible again on exit.
- **However**, `focusedImageId` is commonly `null` in Selection Mode because selection clicks (`toggle`) do not set focus. The user enters selection mode by ticking (no focus set), selects more items, then changes sort — at that point `focusedImageId` is null and the **selection anchor** provides position preservation instead (see §4, "Position preservation on sort changes").
- Arrow keys move per-row in Selection Mode (existing keyboard navigation behaviour kicks in when no visible focus exists — this Just Works).
- Space toggles the cell at the current arrow-keyboard position. Shift+arrow extends selection from anchor to the new arrow position.
- On exit from Selection Mode (count drops to 0), `focusedImageId` (if still set) becomes visible again — user finds focus exactly where they left it.

<a id="13-phase-3-extension-points--what-were-explicitly-leaving-room-for"></a>

## 13. Editing boundary

Selection edits capture specific recipient IDs; changing selection does not retarget
an admitted operation. Cached metadata can become stale after external edits, and
client-side ordering does not make writes atomic across clients. A cached image is not
re-read just because it is selected. With Detail closed, a return to Kupua reads a single
selected image again, not several ([component detail](component-detail.md#image-detail-componentsimagedetailtsx)).
See the [mutation guide](mutation-architecture.md) for admission, authority and recovery.

## 14. Deviations from Grid/kahuna

Current deviations are recorded in [deviations](../deviations.md).

## 15. Selections vs Operations — separate problems

Selection actions operate on captured, materialized image IDs within the configured
selection limit. Kupua does not provide an action on an entire search query.
