# Deviations

> This file documents intentional differences between kupua and Grid/kahuna,
> and places where the code departs from library conventions or idiomatic
> patterns.  Its purpose is to stop future maintainers (human or agent)
> from "fixing" things that are intentional, and to make the trade-offs
> visible for review.
>
> **Update this file when a new deviation is introduced.**

---

## Local Vite Metadata Proxy

Vite normally closes the upstream connection after each proxied request. Bulk edits
exposed intermittent hostname lookup failures, so `/grid-local-metadata` reuses
HTTPS connections and keeps at most five idle sockets. This trades a small idle
pool for fewer lookups; it does not cap active requests or retry failed writes.
Hosted Kupua does not use this route.

## From Grid / Kahuna

**Personal search filters:** Kahuna's My uploads checkbox sets the separate
`uploadedBy` URL parameter. Kupua's toggle adds an ordinary `uploader:` CQL
clause so it is visible, removable and can combine with other personal filters.
Existing `uploadedBy` links still work. The full address stays in the query;
only the chip's presentation can use `me`, when it matches the viewer's API
session. In the desktop editor, the full value is shown only while editing
that chip's value, so focusing the search box does not shift the chip controls.
Typing `me` in a personal field expands to that address when editing
the search; opening an existing URL does not reinterpret it. The controls
are not offered in direct-to-ES mode.

**Soft delete and restore:** Both Upload Form sections target one image, as Kahuna does.
Search keeps Delete visible but inactive with a tooltip if any selection member is ineligible;
Kahuna hides it. Without general delete permission, Kupua shows that inactive action only if
the selection contains at least one of the signed-in user's own uploads. Detail and Upload
hide Delete for ineligible images, as Kahuna does. Kupua uses paced writes and grouped projection checks, not burst dispatch
and per-image polling. Verification of one group can overlap the next group's writes,
bounded to two groups and the existing write cap. A lost session fences both phases.
This reduces idle time between groups without treating an acknowledgement or a
missing/failed lookup as deletion. A confirmed change
closes gaps through the current list's search placement; failures stay selected and Activity
keeps unresolved outcomes. Undelete is a separate confirmed action, not Activity Undo.

**Re-upload of a deleted image:** Kupua includes the exact Grid image in its submitted batch,
including in a batch containing only deleted re-uploads. Both Form Undelete buttons use the
usual restore authority. The orange notice uses Grid's deletion date and actor. Only affected
batches are limited to ascending or descending submitted filename while a recorded member is
deleted; ordinary search and My other uploads retain their existing scope. A confirmed duplicate
alone is not an Activity warning and does not run filename or preset-label follow-ups.

**Thumbnail Pop out:** Unlike Kahuna Form, Kupua offers Pop out on invalid images so users can inspect them in a separate tab. Crop still requires the existing crop eligibility checks.

**Search label and collection previews:** show a bounded prefix rather than mounting a complete clipped list. Reserve room for both families in Grid and a label Plus even on empty editable images. Hover titles describe visible values only; duplicate collection leaf names keep canonical paths. Table pill clicks search without transferring the click to the row. Literal values containing a double quote remain readable but are not converted to an ambiguous CQL search. Image-only densities and touch result editing remain excluded.

**Inline Library badges:** Search extends the thumbnail action to Table's Badges column on fine, hover-capable pointers. Coarse-pointer results remain informational to preserve touch selection and avoid small edit targets. Unlike Kahuna's read-only selection branch, retained-status badges keep their reason tooltips.

**Download:** Kahuna silently builds a ZIP of everything it can, all requests at once, in memory, and an unreadable image can leave a large ZIP short. Kupua keeps Kahuna's eligibility (the advertised `download` link) and file names, and differs in these ways. It fetches three images at a time and builds the ZIP as a Blob in every browser (so Chrome registers a normal download), with a 500 MiB limit. A selection over the limit disables the button with the total and limit, which Kahuna does not. Images left out for lack of a link or a failure are counted in a toast with a button that selects them, where Kahuna only shows a warning icon beforehand. Path separators in an uploaded filename are replaced inside a ZIP entry name so an entry cannot nest. One image opens in its own tab, as Kahuna's link does; a second ZIP cannot start while one is running. The usage refresh after a single download reads four times over 15 seconds, not Kahuna's longer retry loop. The optimised-rendition download (`downloadOptimised`) is not built: Kahuna's UI never calls it.\n\n**Library:** Kupua requires the root archive permission for both Add and Remove; Kahuna's Remove template does not check it. This can withhold a button Kahuna shows rather than offering an action without the advertised grant. Kupua observes explicit flags with bounded grouped image reads, not a singleton poll per write. A write can therefore finish acknowledged but not confirmed.

### Collection name safeguards

- **Creation:** preserve display spelling, trim outer whitespace, reject empty names and unaddressable path segments, and compare the proposed name with *all immediate siblings* case-insensitively, including structural rows. The same name in a different parent is fine. Kahuna delegates creation to Grid; Grid can replace the record at the lowercase key, changing its date and spelling. With children, the old spelling can still appear as a separate structural branch. Rejecting a known collision is cheap; it does not guarantee uniqueness across editors. Do not silently rename, case-fold the displayed name, or merge the two branches. See [GRID-030](bug-backlog.md#grid-030).

The [local browser trial](00%20Architecture%20and%20philosophy/06-collections.md#local-browser-trial-24-november-2026) separates service observations from actual Kupua behavior.

**Creation versus existing names:** trim only a newly entered segment, not an existing parent or an advertised action. Preserve internal spaces. Rejecting a new sibling that looks identical to an existing outer-spaced name is a UI guard, not a new identity rule for Grid.


**Spring-open Collections:** Kahuna highlights a collection row during drag-over. Kupua also opens a collapsed Collections header or branch after a 600 ms same-tab image drag dwell, so a nested destination need not be prepared before starting the drag. Only a drop on a collection adds membership. Opened branches stay open until manually collapsed; this favours predictable movement into children over automatically restoring the old tree shape. Pills and buttons remain the non-drag alternative.

**Photoshoot batch editing:** Kahuna broadcasts the title to mounted Upload editors, including the source. Kupua captures the other known batch images, trims outer whitespace, and requires a second click for a batch clear. The 100-target limit and serial writes trade batch speed for bounded client pressure on Grid's shoot-wide rights recalculation; they do not bound the number of indirectly affected images.

**Upload Photoshoot drafts:** Kupua outlines a changed title before submission and allows Enter to commit it in place. Blur and suggestion selection still commit as in Kahuna. The outline signals a pending edit without writing partial titles or introducing a separate Save control.

### Empty Collections in Details

Kahuna renders its Collections section for a single image only. Kupua supports settled selections as well: in Details and Form, existing memberships remain readable, and an empty row is offered only when Grid advertises `add-collection` (POST) for every intended recipient. The metadata `edits` link is neither required nor sufficient. Filling a partial membership checks the missing images; removal checks the nested `remove` (DELETE) action on every affected membership. Withdrawing either action withdraws its corresponding preparation control or disables it, without hiding readable data. Direct-ES supplies no grants. Keywords, in contrast, use metadata write authority: empty read-only Keywords stay hidden and populated values remain searchable.

### Bounded Subjects editing

Kahuna displays Subjects as searchable, noneditable pills. Kupua also lets authorized editors change membership in Grid's 19-value Subjects vocabulary in Details, selections and Upload Form. This is an intentional editorial capability, not free-text taxonomy creation. Partial pills keep the shared apply-to-all and remove actions; an unchecked choice on a single image is not a deletion instruction for its peers. Upload arrows merge allowed values and observed explicit removals into the other captured batch images, with confirmation for a genuinely empty source. Existing noncanonical values are readable and removable, never offered or copied as additions. The control edits membership, not ordering; writes retain existing order and readback verifies it. Uses the existing metadata-editor override and permission contract, including its cross-client concurrency limits.

### Bounded Label Dispatch Trial

The local Label trial allows eight concurrent commands through Kupua's existing
queue rather than adopting Kahuna's wider dispatch. Each retains its owning
link read, and confirmation, throttle backoff and no-replay rules are unchanged.
The separate ordinary-metadata policy uses five commands for a single captured
multi-image action, independent of field. Individual saves, grouped individual
saves and upload label follow-ups retain three. Full original and owning override
reads and same-image write evidence are unchanged. No shared capacity claim follows.

The ordinary metadata pump can give the next individual Form draft a turn
between settled groups. This is bounded interleaving, not increased concurrency
or priority over an admitted shared waiter. A safely witnessed acknowledgement
can let the group after it dispatch before individual visibility; an unwitnessed
or unresolved result cannot use that early release. A draft on a future bulk
recipient waits its turn. See R35 in the [Upload workplan](zz%20Archive/editing/2026-12-consolidation/gradually-growing-teeth.upload-workplan.md).

### Captured Metadata Propagation And Session Budget

U5 arrows capture canonical members of the open upper batch, including offscreen
members, rather than broadcasting to mounted editors. The source has its own save;
pending arrivals and lower uploads do not inherit an arrow. Receipts retain the captured
operation through later membership changes. Ordinary metadata reads fresh originals
and overrides and changes only intended fields, retaining unrelated/domain overrides.
The existing cross-client GET/PUT race remains accepted, not solved by client ordering.

Metadata groups share the existing queue and speed controls with Labels. Groups are
bounded at 100; complete actions reserve against a 10,000-distinct-image session
freshness budget before dispatch. This permits larger captured actions without removing
stale-read fences, at the cost of a visible session-capacity refusal before further new
identities can be edited. This is a client memory bound, not a measured backend rate or
a universal batch-size rule. Local tuning is a separate exercise.

### Temporary Taken on Clear Restriction

Kupua disables Taken on clearing until Grid can distinguish an explicit clear from
removing a date override. The current backend can otherwise reveal the embedded date
again. Keep valid setting/replacement and precision behavior, but disable the Clear
button, ignore whole-date keyboard/native-calendar clears and refuse empty prepared
date intents. This deliberately narrows the earlier preparation UI without inventing
a sentinel date or pretending the canonical value is blank. [GRID-025](bug-backlog.md#grid-025)
owns the source evidence, operator decision and backend/deployment condition for
re-enabling the capability. Text/list clearing is unchanged.

### Local Upload Browsing Context

Kupua's media-api-only Upload browsing boundary resolves short local batch references
to explicit canonical image sets rather than adopting the departing library
query or treating recent uploads as a batch. Search selection stays dormant and
is not repurposed as batch membership. Search/Upload return recalls context and
represented position using one engine; it does not copy Kahuna's blanket in-app
leave warning. The trade-off is budgeted tab-session descriptors and explicit
unavailable links after their loss, not durable batch history. Reload restores
known members/outcomes, never transfers, bytes or authority. U1's boundary witnesses use
fixtures; U3 now supplies route-independent jobs and representative local and
deployed TEST ingestion witnesses, not durable transfer recovery or form saves. The
[Upload workplan](zz%20Archive/editing/2026-12-consolidation/gradually-growing-teeth.upload-workplan.md)
owns those capabilities, the interruption policy and scope-specific acceptance limits.

The legacy direct-ES mode deliberately gains no Upload parity. It displays an
explicit unavailable state without querying batch membership or falling back to
library results; ordinary search is left alone pending separately selected retirement.
API browser witnesses reuse the existing isolated API fixture and real client mapper.

### Virtualized Upload Forms

Kupua's image-and-fields presentation is a genuine, initially Upload-only density
over the shared bounded browsing window, rather than Kahuna's instantiated job-editor
list. Pending attempts remain activity, not fake image rows. Sparse per-image/field
drafts survive cell/density/route disposal in memory, with a reload warning rather
than durable draft storage. Explicit image entry keeps text selection and editing
separate from thumbnail activation; one neighbouring form on either side of the
focused loaded item preserves native Tab order without rendering the intervening list.

Upload has its own session density preference and defaults to Form; Search retains
its existing choices. Passive membership maintenance preserves placement without
navigation feedback and waits for an in-flight browse read before admitting its
latest revision. The trade-off is bounded arrival-display latency, not delayed job
membership or uploads. U2 fields retain Not sent drafts; efficient saves, propagation
and the remaining command families still belong to U5-U7, not disconnected parity.

Form has its own field recipe rather than inheriting Details' arrangement. It retains
Title, Taken on, Location and People alongside the Upload editorial fields,
includes bounded Subjects editing, and condenses file facts into one row.
Date and Location use persistent direct-entry
draft controls, not Details' pencil/commit interaction. The native Form date calendar
shows whole seconds and follows Details' original-fraction retention/reset policy;
unlike the Details editor it does not expose manual fraction entry. This keeps routine
Upload entry direct and compact, at the cost of distinct presentation and native date
typing behaviour. It does not implement saves or change Details.

### Recent Uploads in the Shared Browser

Kahuna shows a newest-50 recent-upload preview and links to all uploads in Search.
Kupua's My recent uploads opens one retained submission above all other uploader-scoped
images, with normal bounded pages rather than a separate 50-image mini-list or a
new product cap. The open batch alone is excluded from the lower query, including
counts, ranks and traversal; other retained batches are not excluded. This keeps
densities, traversal and history in one engine. Upload URLs use local references,
not identity; the explicit View all your uploads Search link deliberately uses the
user's email in `uploadedBy`, matching Kahuna. The trade-off is that the lower section is a
current library query, not a fixed historical snapshot or a record of submissions;
duplicates keep the server's existing uploader identity. Local batches remain the
explicit per-submission working sets. Missing identity never becomes an all-users query.
Fresh entry chooses newest/Form/top; history and inspection return preserve their
actual batch/section/place. Earlier batches exposes every retained batch without a
new history service. This is not server persistence, Upload selection, a Search
selection handoff or U5's saves/arrows.

### Settled Upload Receipt History

Kahuna's job-editor list also serves as visible activity history. Kupua deliberately
separates retained batches/receipts from a temporary activity round. The latter has
one priority icon, attention-first disclosure and individual error acknowledgement;
an all-success indicator survives navigation and opening a batch, but does not return after reload.
The latest batch has its own heading, with earlier batches listed below and excess
history collapsed. Upload issue shortcuts reveal the batch's file list instead of
duplicating it; unrelated edit and download notices retain their own grouping.
Batch browsing keeps submitted-filename order independently of notification order.
The trade-off is less historical status in the indicator in exchange for keeping it
about current work; retained batch navigation remains available.

Queued-update rejection is retained in descriptors and deduplicated console diagnostics,
not a separate receipt-history UI or a failure label overriding verified image
availability. Processing-error details remain explicitly expandable/copyable after
redaction. No queued receipt is retroactively acknowledged, and acknowledgement of
an error does not cancel/retry an upload or delete a batch. Transport, bounded
observation and attempt/canonical identity stay unchanged. [GRID-024](bug-backlog.md#grid-024)
owns the deferred backend defect; there is no automatic replay.

Signed uploads coalesce byte-identical files within one submission after hashing.
Kupua keeps the first filename in transfer order instead of Kahuna's last selected
filename. This avoids a second transfer without hashing the full batch up front,
at the cost of not retaining a separate receipt for the later filename. A different
batch and the direct loader path retain their existing behavior.

Across submissions, Kupua labels an ordinary signed re-upload only if its authenticated exact-ID read has already verified the existing image when storage transfer starts. The label is informational: it does not skip the transfer, suppress follow-ups, or change permissions or warnings. On slower reads the label may be absent; Kupua accepts that uncertainty instead of delaying uploads. Deleted re-uploads retain their distinct lifecycle handling. See the [upload API contract](../../src/dal/grid-api/README.md#upload-transport-and-jobs) for evidence and retention rules.

### Laptop Satellite Transport

Hosted Kupua uses advertised service origins directly. Laptop API-mode Vite instead
maps exact local metadata/auth origins to fixed proxies and exact allowlisted TEST
origins to direct credentialed browser requests. This preserves TEST cookie scope
without copying credentials or inferring a satellite environment from the API's location.
Other deployments can supply explicit custom proxy targets. The trade-off is a Guardian
destination allowlist and, for direct TEST calls, ordinary login and service CORS policy.
Command/resource validation and server authorization remain; proxy method/path guards
apply to proxied traffic. TLS and redirect refusal remain, and direct-ES registers no
satellite proxies. The [runtime guide](00%20Architecture%20and%20philosophy/09-deployed-via-Kahuna.md#local-test-and-hosted-service-transport)
owns the mode matrix and authentication requirements.

### Retained Unavailable Slots

Kahuna removes confirmed deletions from every result list. Kupua removes them locally
only when the mounted view proves the complete set fits without scrolling. Scrollable
lists keep explicit unavailable/deleted slots and their dimensions to avoid moving
survivors, especially in Justified packing. Media/actions are withheld and traversal
skips those slots; selected IDs and operation targets remain. Uncertain filter membership
does not trigger a query rerun. The trade-off is visible terminal slots until deliberate
reacquisition, rather than immediate compaction. Lifecycle evidence is synthetic only;
neither successful omission nor singleton 404 is deletion evidence.

### Default-Off Label Actions (4 November 2026; connected scope 7 November)

Kahuna's label controls write immediately. Kupua uses the familiar searchable value,
remove and partial-value apply-to-all controls, but default-off gestures only prepare
immutable intent and explicitly say the data was not sent. Opt-in API-mode editing
uses one saved startup preference, changed through Hi, Joshua > Apply and reload.
The common policy permits 100 label targets per execution group, no fixed start
spacing, and two retained execution/waiting/confirmation slots, without
per-operation or bulk rollout flags. Guarded metadata's earlier execution release
is described below; Labels still owns its slot through confirmation.
Comma-separated execution remains refused. Current labels are
never optimistically changed. Unlike Kahuna, Kupua can select the affected images
from partial or uncertain edits, including unsent members after an automatic stop.
This is inspection, not retry. Overlapping edits share one progress slot; editors
do not need a history panel or Stop button. Uncancelled input and pending work
survive SPA navigation in memory, not reloads. Escape or Close explicitly cancels the
unsent entry only; Enter prepares comma-separated additions. Direct-ES remains read-only.

The trade-off is deliberately bounded editing rather than Kahuna's full workflow. Missing or pending
capabilities block the complete target set rather than choosing an eligible subset.
Acknowledgement is not observation. Connected and simulated execution use the same
canonical observation and publication owners below. Pending/unknown attempts cannot
replay; a new explicit intent may follow rejection, pre-dispatch refusal or acknowledged,
observed success. Receipts remain in session history. Shared activation remains separately scoped.

Entry suggestions reuse Kupua's shared label provider rather than Kahuna's legacy
label-search endpoint. They use an explicitly library-wide DAL aggregation; query chips
retain the current search scope. The [U6c enhancement](zz%20Archive/better-suggestions-aggregation-endpoint-enhancement.md)
matches typed prefixes before popularity limiting in API mode. Temporary direct ES
retains local shortlist filtering rather than duplicating the backend matcher.

The joined editing controls follow Kahuna's tooltip vocabulary and full/partial
colours. Full labels invert the hovered segment to white with dark blue text/icons;
partial labels invert to dark blue with white text/icons, rather than Kahuna's faint
white-on-white feedback. Hover is restricted to fine hover-capable pointers. Field
Add is a boxed plus on desktop and a dashed touch circle in the heading, with pills
below rather than sharing the control row. Remove, apply-to-all, boxed Plus
and confirmation icons use shared inline SVGs, matching Kupua's existing approach
without an icon-library dependency. Expanded Step 7 uses 36px coarse-pointer
editable-pill actions through one sizing token, with inset separators and stronger
hover restricted to fine hover-capable pointers. Other controls retain their own
sizing. Mobile presentation is integrated; new metadata/membership save operations
remain disconnected, not a claim of complete desktop/mobile editing parity.

The [selected editing UI](zz%20Archive/editing/gradually-growing-teeth.editing-ui-decisions.md#4-mobile-editing-always-inline-pills)
uses always-inline 36px pill actions, without a field-task entry or pill editing
mode. The smaller targets preserve reading density at the cost of less touch
margin than the previous 44px actions. The synthetic studies were retired after
app integration; browser emulation is not real-phone usability approval. New app
text/membership controls prepare Not sent intent while Labels retains its executor.

### Ordinary Metadata Preparation (11 November 2026)

New ordinary metadata controls prepare explicit Not sent intent rather than invoking
Kahuna's saves. Existing Title retains Kupua's multiline editor to preserve its
reviewed keyboard behavior, at the cost of more space than Kahuna's text input.
Location prepares changed components only; untouched mixed components are not empty
overrides, and each mixed component has a separate clear action. Date entry uses
app-controlled numeric groups with a separate native whole-second calendar rather
than relying on inconsistent native segmented typing. Original fractions survive
unchanged/reverted input; other date/time changes zero them unless explicitly edited.
Mixed dates activate the groups or clear directly. The existing conversion preserves
the initial instant's local UTC offset when disambiguating a repeated hour, instead
of blindly accepting JavaScript's earlier-fold choice. No backend timezone, conflict
or save guarantee follows. The [UI register](zz%20Archive/editing/2026-12-consolidation/gradually-growing-teeth.kupua-edits-steps.md#ordinary-metadata-ui-coverage)
owns field/control coverage and the unavailable domain-schema boundary.

### The Open Image Is Shown First and Read Again (29 December 2026)

Kahuna's image page reads the image each time it opens. Kupua opens from results at once,
then reads the image by ID after 500 ms of it staying open. Stepping through images reads
nothing. An expired picture link is renewed in place. A refreshed image keeps its held
links while only their signature differs, unless that picture failed and a different link arrives. The trade-off: details can be old for a moment,
and an edit started in that moment starts from the old value. A return to Kupua after a while
away reads the shown image once more, but Kupua only looked at, without being clicked into, is
not re-read ([KUP-080](bug-backlog.md#kup-080)).

### Ordinary Metadata Saves Read Before Writing (28 December 2026)

This explains existing behaviour in one place. It covers title, description, special
instructions, byline, credit, copyright, date taken, image type, keywords, people,
subjects and location.

**In short:** Kupua's way is safer than Kahuna's and slightly slower. The merging it
does belongs in the backend, but Grid's API leaves every client to do it today.

**What differs.** Grid has no "change just the title" request. Its
[save endpoint](../../../metadata-editor/app/controllers/EditsController.scala#L155)
replaces all of an image's saved metadata edits at once, so a client must send the
whole set. Both clients therefore do the backend's job; they start from different places:

- **Kahuna** takes the combined `metadata` from the image
  [already held in the page](../../../kahuna/public/js/edits/service.js#L254), however
  old, [compares it with the original](../../../kahuna/public/js/edits/metadataDiff.js#L4)
  and treats the differences as the edits. If a colleague has fixed Credit since that
  copy was loaded, your Description edit can silently undo the fix.
- **Kupua** [reads the saved edits themselves](../../src/lib/grid-commands.ts#L563)
  just before saving, changes the one you touched and sends the result. It uses the
  original only for the current value of a field nobody has edited, and to drop an
  edit that merely repeats the original.

Kupua is not safer because it calculates better than Grid. It is safer because it
starts from the database. The combined `metadata` is a search-index copy that can lag
behind, so even a freshly fetched one could miss an edit saved a moment ago. The risky
gap shrinks from "since the page loaded this image" to the moment between read and write.

**What it costs.** Three reads before one save: a pre-check (shared by a batch), the
original metadata, then the saved edits. In [one local comparison](zz%20Archive/editing/2026-12-consolidation/editing-performance-evidence.md#settled-singleton-description-13-december)
Kupua sent its save after 153 ms and Kahuna after 4 ms; Grid acknowledged them at
212 ms and 140 ms. That is a single local pair, not a TEST or production figure.

**The fingerprint is something else.** Grid's reply to a save contains the edits it
stored. If another edit to the same image is active or queued, Kupua remembers a
summary of them and checks that its next read matches. If not, it tries again, up to
three reads in total, then declines to save rather than overwrite your own previous
edit. It exists because metadata-editor's database read is not guaranteed current. The
price is that a colleague's genuine change in that moment can also stop the save. See
[Guarded Metadata Succession](#guarded-metadata-succession-19-november-2026).

**What it cannot fix.** Two near-simultaneous saves can still lose one
([GRID-020](bug-backlog.md#grid-020), reproduced locally). Nor can Kupua stop a stale
Kahuna tab from overwriting edits made in Kupua.

**Not every edit needs this.** Explicitly adding labels reads no current labels, because
Grid can add one safely by itself. That is the model to copy. Leases, label removal and
some collection changes have their own reads; the
[write contracts](00%20Architecture%20and%20philosophy/mutation-architecture.md#write-contracts-and-conflicts)
list them.

**What would be better.** Suggestions for Grid, not authorized work:

| Backend change | Fingerprint check | Client merging | People overwriting each other |
| --- | --- | --- | --- |
| Make metadata-editor's read always current | Could go | Stays | Still possible |
| Accept single-field saves: "set this field", "add this keyword" | Could go | Could go | Fixed for different fields, once every client uses it |

Single-field saves are the destination: both faster and more correct. Grid would need to
distinguish setting a field, blanking it and returning it to the original, and resolve
"add" and "append" against the original when a field has no saved edit. The always-current
read is a smaller step at some extra database read cost.

**Until then:** keep the re-read. Dropping it would save tens of milliseconds locally and
bring back silent data loss. For single-image saves the first two reads could probably be
combined, saving roughly 20-25 ms in that local trace; measure on TEST before trying.

### Guarded Metadata Succession (19 November 2026)

Unlike Kahuna's replacement built from an editor's held metadata, Kupua uses
authoritative originals/overrides and, within an active or queued save chain,
validated acknowledgement content as comparison evidence for the next owning read.
Only a matching read can supply the next replacement base. Evidence has the existing
reservation lifetime, is absent from receipt history, and is never a display cache
or a substitute write body. Missing evidence keeps confirmation ordering; a mismatch
can leave a successor unsent rather than risk losing an acknowledged field.

This allows bounded overlap of confirmation and guarded execution without copying
Kahuna's unbounded bursts or treating acknowledgement as visibility. The trade-off
is extra bounded source reads and conservative refusal on disagreement, including
legitimate independent metadata changes. Later independent saves after reservation
release and cross-client GET/PUT races remain outside this guarantee. No backend
change is required or authorized; the [command contract](../../src/dal/grid-api/README.md#u5-ordinary-metadata)
owns the exact limits and fallback behavior.

### Last Explicit Edit Wins: Ordering and Supersede (29 November 2026)

Kahuna fires every edit at once, sends the whole metadata object from the form's
copy and relies on polling; two edits to one image can race and lose a field.
Kupua orders writes per image and write family (metadata map, leases, collections,
photoshoot, labels; Library unordered), re-reads before each send, and lets a later
explicit overwrite replace an earlier edit of the same image field that has not been
sent (reported as superseded; a sent write is never cancelled). A manual edit on an
image whose lane holds queued bulk work promotes that work (both the metadata and
the Byline/Credit/Image type lanes of that image). After an uncertain write no
later edit is held, whatever its kind: it rereads and is sent at once. The uncertain
write is never resent, so a late-landing old write can wipe a later change; that is
only reported (the read-back finds the change missing and the field shows "Not
confirmed"). Amended 29 November 2026 (review D1): this replaces a 30 s hold of
edits computed from the current value, which delayed the common case and did not
protect overwrites. Photoshoot
and Library batches go image by image, like Kahuna. The trade-off is bookkeeping
cost per submit and a rare unreported-until-read-back wipe; the
[supersede plan](zz%20Archive/editing/editing-supersede-plan.md) owns the decisions and limits.

### Explicit Retry for an unconfirmed edit (29 November 2026)

Kahuna has no retry: a failed or unconfirmed edit is simply gone and the user
retypes it. Kupua records, per image and field, each write that was sent but not
confirmed (uncertain, or acknowledged and not visible at the read-back) and offers a
Retry next to the existing "Not confirmed" note and in the selection panel's issue
list. Retry is a new explicit edit through the normal path (fresh reread and merge),
never a resend of the original request, and is enabled 30 s after the uncertain
send. Append, prepend and lease additions are not offered a Retry because a write
that did land would be duplicated. Needs live for the session only. The trade-off is
one more control in an already small note and a recorded need per unconfirmed item;
Retry is not offered by the pill editors yet.

Label edits follow Grid's own rule (signed-in session only, atomic add and remove)
but, unlike Kahuna, are ordered per image and label. Explicit adds are sent without
reading current labels, even if the label is already present. Removals, clears and mixed
edits read the current labels first; Kahuna does not.

While a publisher-category Rights change is pending, Kupua sends a manual Byline, Credit, Copyright or Image type edit at once, then re-sets that edit once after the derived write instead of making either wait; Kahuna lets the form's copy and the derived write race. The cost is one extra write per such edit and a brief window in which the derived value is visible.

### Bounded Label Readback (6 November 2026)

Unlike Kahuna's per-image polling after writes, Kupua uses grouped mget reads and at
most one current standalone full follow-up. Simulated observation retains its
three-attempt, ten-second budget; connected work separates a 120-second dispatch
period from up to ten seconds of final observation, under a 130-second hard observation
cap. Connected observation now checks remaining targets at least 500ms apart per
group until verified or the deadline, permitting at most 21 reads including the
early read per group. This replaces the stretched three-attempt schedule: more bounded read
traffic, but no extra multi-second pause after data becomes visible. It does not raise
write concurrency or add idle polling. Reads remain serial within each group; at
most two groups share the 200-target observation budget. Exact returned labels establish
observation, not a count query or a boolean fixture assertion.
Synthetic multi-image addition can consume the 200-ID budget; connected groups use
at most 100 targets each within the shared bound. One early read
can publish verified items while dispatch is still queued; remaining attempts wait for
dispatch to settle. The single-label simulated executor refuses multi-label input;
connected Details submits a comma-separated addition as one array per image and
requires all requested labels on readback. Disconnected preparation is unchanged.
Removal shares the same target policy and uses exact label absence in returned authoritative
data, rather than equality with the whole write-response label list. Unrelated labels
may change concurrently without blocking this postcondition. Missing data is not absence;
matching state establishes neither causation nor a known command outcome.

Touched-ID issuance fences and metadata floors survive query replacement, with a
10,000-ID document-lifetime admission bound and no canonical body cache. Current
permission withdrawal is independent of metadata age; captured grants are checked
again at admission. Grouped same-slot publication preserves browsing geometry and
selection membership. The trade-off is bounded prototype observation and explicit
uncertainty, not production write capacity, cross-tab freshness or exact rank repair.
Editing remains disconnected unless explicitly enabled. The [A3 checkpoint](zz%20Archive/editing/gradually-growing-teeth.step-4-publication-plan.md#a3-checkpoint)
owns the simulated foundation; [Step 5](zz%20Archive/editing/2026-12-consolidation/gradually-growing-teeth.kupua-edits-steps.md#step-5-give-one-label-operation-real-teeth)
owns the connected scope and selected local-topology evidence.

Step 6 deliberately does not copy Kahuna's independent 30-task batches. One common
queue composes writes with observation; throttling delays only unsent work, never replays
possibly accepted commands, and the deadline stops remaining unsent items truthfully.
All outcomes in an admitted connected batch remain inspectable. This trades throughput
for bounded prototype work. One shared policy keeps concurrency, pace, queue and lifetime
bounds together; the [batch contract](../../src/dal/grid-api/README.md#step-6-bounded-label-execution)
owns the precise limits. These controls do not protect shared infrastructure from other
clients or substitute for server authorization/capacity decisions.

Ready independent single-image metadata saves now share bounded execution/readback
groups rather than holding this queue separately through each visibility wait.
Unlike Kahuna's per-image polling, one group checks its captured images together;
per-image values, outcomes and Stop ownership remain separate. Same-image successors
stay ordered, and local failures do not cancel unrelated saves. This removes repeated
serial waits without raising the common pressure limits or adding another scheduler.
Large-action yielding remains separate work.

### Stable Display Coordinates During Simulated Editing

Like Kahuna, Kupua retains the current neighbourhood through filter/sort drift.
Exact identity and range actions resolve current facts separately; ordinary cursor
continuation does not pay for rank or count repair. Discovered rows can extend
display space without changing the admitted count or tier. Empty frontiers retain
physical space with directional status rather than loading skeletons. PIT-less
responses still do not provide exact enumeration or deletion evidence.

Justified preserves natural terminal rows through append and density remounts.
Later arrivals can start a new row instead of filling and resizing the previous
one. The retained partitions are buffer-bounded, but indexed layout descriptors
grow with display extent.

Touched-ID facts retain exact comparison metadata so identical equal-version reads
can re-enter after body eviction without admitting conflicting projections. The
1,000-ID cap is not a byte limit: storage and serialization depend on metadata size.
[State ownership](00%20Architecture%20and%20philosophy/state-management.md) and
[scroll architecture](00%20Architecture%20and%20philosophy/03-scroll-architecture.md)
describe these lifetimes and presentation rules. Enabled one-image editing reuses them.

### Default-Off Commands and Explicit Reload (4 November 2026)

Kupua's command transport accepts only named, implemented label addition/removal operations,
with startup wiring only under API mode and one temporary saved editing preference.
The preference requires reload, not live switching, queue cancellation or cross-tab
admission synchronization. It is intended to disappear once editing is established;
server permissions and capabilities remain. Service addresses use the existing media-api
directory once per page, not Kahuna mutation/address injection. This temporary gate is additional to server
authentication/authorization and can later be removed without generalizing the
transport. It does not change Kahuna's editing flows or repair backend policy gaps.

Unlike Fetch's redirect-following default, discovery and command/session requests
refuse redirects. Observed 401/419 invalidates the page-scoped session snapshot and
blocks later submissions until reload; account changes require reload too. No login
automation, background renewal, identity cache or mutation replay is introduced.
The trade-off is explicit recovery rather than silent continuation; an already
dispatched write may have an unknown outcome and cannot be undone by stopping.

### Crop Editor Inside Image Detail (31 October 2026)

Kahuna crops on a separate `/images/:id/crop` page; Kupua opens the editor over the image
detail with `cropping=true`, keeping the search context mounted. The legacy path redirects
there, and Kahuna's crop-type URL params are stored under `kupua.crop.*` sessionStorage keys,
not Kahuna's. The editor uses Cropper.js v2 (Kahuna uses v1).
Trade-off: a deep-linked editor has no detail entry below it, so Cancel replaces the URL
instead of going back.

Saved-crop choices also replace rather than push history: reload/share retains the rendition,
but browsing exports does not add Back-button stops or change search position. A mandatory
ratio suppresses full-frame shortcuts, including preparation, rather than copying Kahuna's
shortcut escape from ratio constraints. The ordinary editor still permits a compatible
full-image frame with the requested ratio tag; server friendly-ratio inference is not copied.
Known-invalid full-frame batch targets are skipped and counted in the confirmation's
description. Kahuna attempts them, receives server rejection and logs failures to the console.
The trade-off is explicit omission rather than doomed work, not permission to export an
image rejected by the server.

Kupua also skips known existing full frames in a mixed batch (operator decision,
26 November 2026). Kahuna disables the batch only when every target already has one;
otherwise it submits the whole selection. Kupua avoids regenerating stored assets and
appending duplicate export records, but the skipped crop keeps its previous creator and
save time. An intentional save in the manual editor is separate and may repeat the bounds.
This decision governs creation only, not delivery of existing crops to an embedding parent.

Kahuna sends every full-frame POST at once and reports only through its toast. Kupua runs
at most 50 targets, two POSTs at a time, through its own crop queue: crops never wait
behind, or hold up, metadata and label edits. It confirms each
saved export through a batched read, then reports progress and unsaved or unconfirmed
images in the selection status bar. An uncertain POST is never retried, and its image is
locked against further crop saves for two minutes. Trade-off: large selections are slower
and need more readback requests, but each result is accounted for and server load stays bounded.

**Crop save lifecycle (27 November 2026).** Kahuna leaves the frame editable while a crop
saves, and its in-page promise is lost when the page is left or reloaded. Kupua owns each
manual save in a per-image record ([crop-save-store](../../src/stores/crop-save-store.ts)),
not in the editor:

- **One write per image.** A manual save or full-frame batch target must claim the image
  first. A second claim is refused, never queued. An `unknown` POST outcome keeps the claim
  for two minutes, because cropper may still be writing; that lock survives reload, for
  batch targets as well as manual saves. Claims
  are per tab: two tabs are not coordinated, and Grid does not enforce exclusion either.
- **Locked while saving.** The canvas vetoes user selection changes; view projection still
  applies. Ratio and coordinate controls are disabled and the departure guard is off,
  because the record holds the frame. A remounted editor reads its frame from the record
  instead of the single-image draft.
- **Landing.** The editor open for that image, if any, registers a handler. After readback
  confirms the acknowledged ID, date and a usable rendition, the save publishes the image
  (including to a standalone Detail, unless a later read of the image is already shown)
  and the handler returns to Detail with the crop
  selected. With no editor open, the publication alone updates Detail and search. A
  full-frame batch claim disables Crop with a reason but does not lock the editor's frame.
- **Reload.** Manual saves persist in `sessionStorage` (`kupua.crop.saving`) with the
  expected bounds ID (`x_y_width_height`), the newest date of any earlier export with that ID,
  and the receipt once acknowledged. After reload, the tab only reads `GET /images/:id`.
  Because Grid appends repeat saves, it lands the exact receipt, or else an export with that
  ID newer than every pre-save copy, with a usable rendition. Landing waits up to ten
  seconds for a restored editor to mount. A 401/419 invalidates the session and stops
  waiting. After `CROP_SAVE_TIMEOUT_MS` from submission, it reports "Could not confirm whether the
  crop was saved" and releases the image. Nothing is resent. Persistence is per tab, like
  frame drafts.
- **Ten-minute limit.** Cropper replies only after generating every rendition, so large
  sources can take minutes; Kahuna waits indefinitely. Kupua waits up to
  `CROP_SAVE_TIMEOUT_MS` (ten minutes, in [tuning](../../src/constants/tuning.ts)) for the
  POST, then reports the save as unconfirmed and applies the uncertain lock
  (`CROP_UNCERTAIN_LOCK_MS`). The same limit bounds reload recovery.

Trade-off: the operator cannot prepare a second frame for the same image until the first
save settles. In exchange, no locked frame is silently discarded and a reload does not
invite a duplicate save ([GRID-022](bug-backlog.md#grid-022)). A request lost before reaching
cropper is reported only after that limit.

**Full-frame presentation.** The selection-toolbar button uses `aria-disabled`, not
`disabled`, when no target is eligible or a batch is running. It keeps hover feedback and
focus like Share with URL, and counted reasons appear in the native tooltip. The
confirmation is not red (Kahuna's is not a warning either) and reserves the wider label's
width, so the status bar does not shift. Kahuna has no fit logic for its crop toolbar; Kupua
measures overflow and shortens labels only when the row would otherwise wrap.

On phones, the rights notice sits in the crop footer because the toolbar shares the
installed app's camera cutout; the mask becomes an icon toggle there. Desktop and
fullscreen keep Kahuna's placement left of Crop. Short labels ("Restricted", "Over quota")
appear only when the toolbar or footer would overflow.

Legacy custom-ratio dimensions must be complete positive safe integers; malformed numeric
prefixes are rejected rather than silently truncated as in Kahuna. Explicitly requested hidden
presets remain selectable instead of leaving the editor with a hidden/unavailable choice.
Cropper's native image gesture controls stay disabled; controlled resize and fullscreen pan/zoom
temporarily enable transforms for projection. Selection coordinates remain precise and are
rounded only at the original-pixel request boundary.
Desktop fullscreen also offers momentary Alt inversion of the selected Hand/frame mode,
with matching Hand feedback. Releasing Alt restores the chosen mode; resize handles and
the frame grip retain their direct editing actions.

### Compact Phone Shell (31 October 2026)

Search status wording now follows a measured content budget rather than fixed viewport
breakpoints: retain matches where it fits and shorten optional action/control/badge text
before clipping. The trade-off is a small local layout measurement on size/content changes,
not continuous polling or another state framework. Essential controls and numeric content
remain, with the existing horizontally scrolling summary as the insufficient-space fallback.
Image-detail label rules remain independent.

When the primary pointer is coarse and either viewport dimension is at most 639px, Kupua
uses a phone shell: panels become sheets,
the right panel appears only as a selection card, image metadata moves into a peek card, the
search field shows free text with field terms as editable chips in a Refine sheet, and a
floating action button carries selection actions. Fresh phones default to Justified; a saved
per-tab choice or locked Home view takes precedence. Landscape uses the same phone model.
Kahuna has no phone layout. A narrow desktop window keeps the desktop shell; only the
free-to-use/date/sort controls collapse behind a filters dropdown below 760px. Trade-off: two
chrome paths to maintain, sharing one engine. Desktop touch keeps desktop click preferences
and feature controls; touch capability admits shared finger gestures without choosing the UI.
Installed/PWA presentation is not a third model. See the [design](zz%20Archive/compact-shell-design.md).

Selection and image-detail cards are nonmodal: users can keep operating the page and
selection while inspecting metadata. The joined blue action floaty dismisses on outside
input without consuming the tap, rather than stacking a blocking menu over the card.
The trade-off is changing selection during inspection; actions capture current explicit
targets and pending information cannot grant eligibility. New action controls remain
disconnected; the [editing decisions](zz%20Archive/editing/gradually-growing-teeth.editing-ui-decisions.md#search-and-detail-actions)
own presentation and the plan owns later activation.

Graphic thumbnails also offer a dedicated hold-to-reveal eye control instead of requiring
hover or a global blur-preference change. Release, cancellation, scroll and blur conceal the
thumbnail. The trade-off is an extra explicit control that does not compete with selection.
Native hold suppression is isolated to the eye control as an experiment; OS vibration
suppression remains device-dependent rather than an application guarantee.

### Results Zoom and Locked Home View

Grid and Justified zoom through six width-aware levels (pinch, `+`/`-`/`0`, Settings menu);
offset 0 is Kahuna-comparable classic geometry. "Lock this view" persists a density and zoom as
the Home default in localStorage. Kahuna has fixed thumbnail sizes. Trade-off: grid thumbnails
upscale at large levels and look soft until a larger rendition exists.

Justified uses row/slot correspondence rather than faithful image-identity travel. Temporary
cover crops and per-photo fades favour local visual continuity; photographs can briefly appear
in multiple slots. DOM work is capped at 320 tiles per capture, 320 tracks and an 18MP viewport.
Only existing thumbnails are used. The trade-off is retained image memory and per-tile styling;
these bounds are not a hardware frame-rate guarantee.

Justified owns local two-finger contacts through repacking, leaves one-finger scrolling native
and permits one committed step per contact sequence. Progress is independent of layout density;
readiness can hold the source pose, but never delays release. Grid uses its simpler scaled preview.
Phone-shell native pinches deliberately override selection/focus anchoring for their lifetime:
the image nearest the starting midpoint keeps its vertical thumbnail point, clamped to physical
scroll bounds rather than whole-cell visibility or a sticky result edge. Its Justified animation
uses one identity track instead of slot crossfading. Horizontal repacking can still move it;
desktop, menu and keyboard zoom keep existing anchor and animation policies. This trades exact
two-dimensional pinning for predictable vertical placement without focus/selection changes.
See [results zoom](00%20Architecture%20and%20philosophy/component-detail.md#results-zoom-libresults-zoomts-storeszoom-storets).

### Scoped Backward Metadata Lookahead (25 October 2026)

Kupua's seek-mode buffer admission deliberately uses layout-specific prediction:
fixed Grid and Table mirror the existing 400ms forward predictor for upward motion,
with a 50-image base and one 200-image page cap. Justified and unspecified callers
retain threshold 50; indexed backward admission is unchanged. This extends Kupua's
custom window policy, not native lazy-image admission or a shared loading scheduler.

Earlier metadata can reduce buffer-edge blocking, but a short stop may spend one
extra read and publication can bring rendering/native image work forward. No universal
zero-wall, stable-element or first-decode completion guarantee follows. Justified's
measured late-readiness cost keeps it outside the selected scope. Page size, buffer
capacity, compensation, thumbnail eager bands and retention are unchanged. See
the [owning policy and evidence](scroll-horizons-thumbs-and-blocking.md#recommendation).

### Release Detached Pending List Thumbnails (22 October 2026)

Grid/Justified and Table explicitly remove a native thumbnail's `src` after genuine unmount
when it is still incomplete. Kahuna's native preview does not explicitly release
that demand, and browser DOM removal alone can leave the transfer running. A captured
element and passive cleanup keep connected Strict Mode replay and completed sources
untouched; no mounted-image sweeper, shared request broker or admission change is added.
Table adopted the same guard on 25 October. Its effect follows URL changes because the
image mounts conditionally; it still leaves a connected image/source replacement untouched.

This can free browser delivery capacity but requires re-admission on a quick return.
Other native consumers may keep the resource alive; browser-cache retention and upstream
cancellation are not guaranteed. Local proxy work can continue and duplicate uncached
reacquisition. Signed canonical URLs can expire before a revisit. Preserve server-provided
URLs and the deployment plan's initial reload recovery; do not add proxy-specific client
logic. The [owning assessment](scroll-horizons-thumbs-and-blocking.md#post-cleanup-campaign)
records mixed performance evidence, not an overall speedup or a detail-image policy.
The [Table qualification](scroll-horizons-thumbs-and-blocking.md#table-ownership-qualification-25-october-2026)
retains its bounded benefit and measured reversal re-request cost.

### Collapsed Multi-Image Chip Fields (8 October 2026)

Unlike Kahuna's complete multi-image chip list, Kupua initially mounts at most 20
frequency-ordered pills per field. Show more… reveals the complete reconciled field;
Show fewer unmounts the remainder with scroll/focus anchoring. Counts and partial/full
meaning still use the whole selection. This reduces default high-cardinality rendering
without changing reconciliation or adding requests, batches or virtualisation;
intentional large expansion can still stall. Filters shares the control but retains
its ten default/100 expanded bounded aggregation experience. Single-image rendering
is unchanged. See the [current contract](00%20Architecture%20and%20philosophy/05-selections.md#8-what-gets-reconciled-what-doesnt).

### Independent Per-Tab Density And Destination History (3 October 2026)

Grid/table density is a per-tab `sessionStorage` preference outside the URL and
browser history. Toggling creates no Back step; navigation/history retains current
density, reload reads it before mounting, and a fresh independent tab defaults grid.
Home resets grid after owned data unless newer density intent wins. This deliberately
trades shareable/historical layout for stable browsing and Forward preservation;
no legacy density-link migration or cross-tab sync is provided.

Kupua's represented destination snapshot restores target/focus/NONE in the current
layout, without adopting departing neighbours. Missing anchors use top/no focus.
Marked detail origin metadata preserves the laid-out list for ordinary close while
unrelated native entries restore their own snapshot. This retains the overlay's
position continuity rather than emulating Kahuna's route teardown. Snapshots still
represent one anchor, not independent bookmark and viewport; broader layout policy
and stronger storage/seek guarantees are not part of this deviation. See the
[completed unit](zz%20Archive/not-yet-another-audit-ledger.md#history-and-density-unit).

### Cumulative Poll Accounting (20 September 2026)

Kupua's fixed browse boundary requires baseline-plus-latest cumulative ticker accounting,
not the running-total additive merge copied from Kahuna's polling pattern. Otherwise an
unchanged interval is counted again on every poll. The boundary, request schedule and browse
membership remain unchanged; a failed baseline remains absent rather than presenting arrivals
as the whole count. This costs one retained baseline map per poll lifetime and local response
sequencing, without extra reads. It does not guarantee immutable metadata or alter Kahuna.
See [the current ticker contract](00%20Architecture%20and%20philosophy/ticker-system-reference.md).

### Usage Rights categories: server first, direct-ES lags (30 October 2026)

Like Kahuna, Kupua reads category names and search aliases from metadata-editor. Search
aliases are offered only when media-api executes queries; direct-ES understands stored
values only and does not expand Grid's replacement categories' legacy values. Direct-ES
and laptop modes use a local fallback (labels, cost snapshot, photographer/illustrator
groups) that needs manual refresh when Grid changes categories. Kupua also gives
`publisher-photographer` the photographer border, which Kahuna's hardcoded list lacks.
Table cells adopt server names on their next render rather than when the list arrives.

`category:` typeahead in media-api mode matches Kahuna: Grid's list as search values
(`searchAlias` or value, kebab only, no names), not only values with hits. Kupua adds
scoped counts: each category's own hits plus the stored values it replaces. That needs
metadata-editor's additive `legacyCategories` field (proposed Grid change, separate
commit, pending engineer review). Without it, counts are omitted rather than undercount
replacement categories such as `gnm-photographer`. Direct-ES and no-catalogue modes list
stored values with hits, kebab only.

The media-api category list keeps Grid's config order (as Kahuna), unlike Kupua's usual
most-frequent-first aggregation suggestions. Deliberate for now; revisit once counts arrive.

### Collection counts follow the free-to-use checkbox (30 October 2026)

Kahuna shows no collection counts. Kupua's subtree badges count the whole library
in the current "Free to use only" scope rather than the user's default, so the numbers
match what the checkbox shows. To limit whole-index aggregations, counts load only when
Collections is shown or hover-prefetched and are cached per scope for the tab session.
Trade-off: counts can be as stale as the tab session; the tree itself still refreshes per load.

### Ticker display order (30 October 2026)

Kahuna renders ticker badges in media-api's response order. Kupua renders configured
tickers first (org-owned, then agency picks, after the separate "N new" badge), then any
server-only tickers in response order, so the familiar order cannot shift if response or
configuration order changes. Returned clause/colour win over configured ones. Tickers whose
clause is not `is:<value>` are skipped rather than shown as dead badges, and server-only
tickers do not become new Filters/typeahead `is:` options. Trade-off: a deliberately
reordered server list is not reflected for configured tickers.

### 1. `nonFree` default follows `showPaid` only when hosted

In production kahuna, the `nonFree` default depends on the user's
`showPaid` permission (fetched from `mediaApi.getSession()`).  Most users
default to free-only; users with the `showPaid` permission see everything.

Hosted Kupua (served by Kahuna) receives the permission in its page config
and matches this for initial and Home searches (`false` → free-only).
Laptop modes have no session, so the default stays `nonFree=true` (show all
images, checkbox unchecked), as does a hosted page without the value.
When the user checks "Free to use only", `nonFree` is removed from the URL
and the free-to-use category filter is applied.

### 2. ~~Route path is `/` not `/search`~~ — RESOLVED

Kupua now serves the search page at `/search`, matching kahuna's URL schema.
The image detail view is an overlay within the search route (at
`/search?image=:imageId`), not a separate route.  `/images/:imageId`
redirects to `/search?image=:imageId&nonFree=true` for backward compat.
The root path `/` redirects to `/search?nonFree=true`.

### 3. Free-to-use filter is client-side category list

Kahuna delegates the free-to-use filter to the Grid media-api, which
evaluates it server-side using `SearchFilters.scala`.  Kupua talks
directly to Elasticsearch, so the filter is a hard-coded `terms` query on
`usageRights.category` in `es-adapter.ts`.  The category list was copied
from `SearchFilters.scala`'s `freeToUseCategories`.

If the canonical list changes in Grid, kupua's copy will drift.  This
would go away if kupua switches to the Grid API data source, but direct ES
access is an intentional architectural choice for read-only work.

### 4. Sort aliases live in the ES adapter, not in a shared config

Kahuna's sort aliases (e.g. `taken` → `metadata.dateTaken`) are defined in
the Scala API.  Kupua duplicates them in `buildSortClause` inside
`es-adapter.ts`.  Same drift risk as §3; same mitigation — keep the alias
map small and review if discrepancies appear.

### 5. `track_total_hits: true` on every search

Kahuna / the Grid API does not always request exact totals from ES (the
default ES 8.x cap is 10,000).  Kupua sets `track_total_hits: true` on
every search so the result count in the UI is always accurate.  This has a
minor performance cost on very large result sets.  No issues observed so
far against real ES clusters (~9M docs), but should be revisited if
query latency becomes a problem on expensive queries.

### 6. No `logoClick` custom event

Kahuna dispatches a `window.CustomEvent("logoClick")` when the logo is
clicked.  Several components (`gr-permissions-filter`, `gr-sort-control`,
`gr-my-uploads`) listen for this to reset their own state.  Kupua doesn't
need this — the logo is a `<Link>` that navigates to `/search?nonFree=true`,
and the URL-sync cycle resets all state automatically.

### 7. Fonts are self-hosted copies, not fetched at runtime

Kahuna serves Open Sans from its own Play Framework asset pipeline
(`/assets/stylesheets/fonts/…`).  Kupua copies the same woff2 files into
`public/fonts/` and references them with absolute-path `@font-face` `src`
URLs.  The font files are byte-identical to kahuna's — they are the same
modified builds, not vanilla Google Fonts downloads.

### 8. CQL typeahead uses DAL aggregations instead of Kahuna's suggestion endpoints

Kahuna's CQL typeahead resolvers call the Grid media-api's
`/suggest/metadata/{field}` and `/edits/labels` endpoints. Kupua instead uses
`ImageDataSource.getAggregations()` through `typeahead-fields.ts`: media-api
aggregations in API/hosted mode, or guarded ES aggregations in explicit laptop
direct mode. Keyword paths include `metadata.credit`, `metadata.keywords` and
`exports.author`. This is application-owned suggestion policy, not a workaround
removed by @guardian/cql 1.8.7; API failures never switch to direct ES.

### 9. Date filter UI improvements over kahuna

Kupua's date filter adds several improvements over kahuna's `gu-date-range`:
- Quick-range presets (Today, Yesterday, Last 7/30 days, Past year)
- Blue dot indicator when a non-default range is active
- Combined button label showing the active range and date type
- ESC to close dropdown

These are intentional enhancements, not parity deviations.

### 10. ~~Single "Dimensions" column replaces separate Width/Height~~ — REVERSED

Kupua initially merged Width and Height into a single "Dimensions" column
sorted by a Painless script (`w × h`). This was reversed because the
script sort was unusably slow for deep seeks — Strategy B (iterative
`search_after` with 10k chunks) took ~60s through SSH tunnels to reach
positions beyond 100k. The script sort prevented use of percentile
estimation (which only works on plain field values).

Kupua now has three columns: **Dimensions** (display-only, shows oriented
`w × h`), **Width** (sortable, `source.dimensions.width`), and **Height**
(sortable, `source.dimensions.height`). Both Width and Height are plain
integer fields that use the fast percentile estimation path (~200ms for any
depth). Users can sort by Width or Height as independent semantic sorts. Generic
compound sorting is intentionally unsupported; each choice retains automatic
upload-time and ID fallback ordering.

The entire script sort infrastructure was removed: `scriptSorts` map,
`isScript` flag in `parseSortField`, Strategy B iterative skip loop in
seek, script handling in `reverseSortClause`, `countBefore`, and
`searchAfter`. ~120 lines deleted.

**Migration impact:** No longer a concern — Width/Height are plain field
sorts that work with `fieldSort()` in media-api's `sorts.scala`.

### 11. Direct-ES CQL free-text search uses simpler `cross_fields` strategy

Kahuna's Scala `QueryBuilder` constructs free-text queries with
field-specific boosting, `minimum_should_match`, and other tuning.
Kupua's `parseCql()` uses a straightforward `multi_match` with
`type: "cross_fields"` and `operator: "and"` across the same field set.

Search results may rank differently for the same query.  This is
acceptable for read-only work and can be revisited if ranking parity
with kahuna becomes a priority.

### 12. End key scrolls to bottom of loaded results (not last item in index)

Kahuna's `scrollEnd` computes `rows - currentRowTop` to jump to the last
loaded row.  Kupua does the same — End scrolls to the bottom of
the scroll container, which also triggers `loadMore()` via the infinite
scroll handler.

When windowed scroll + `search_after` pagination is implemented, End will
need to issue a direct ES query for the **last page** of results — a seek
rather than a scroll.  The data window will be replaced with the last N
items, and the scrubber thumb will jump to 100%.  This is analogous to
Google Photos' "seeking" mode and is tracked in the scrollbar design notes
in `migration-plan.md`.

### 13. Typeahead value suggestions via terms aggregation for keyword fields

Kahuna's CQL typeahead has resolvers for some keyword fields (`credit`,
`source`, `supplier`, `category`, `label`, `uploader`) via the Grid API's
`/suggest/metadata/…` endpoints, plus completion suggesters for `credit`
and `photoshoot`.

Kupua replaces all of these with **terms aggregations** on the
corresponding keyword fields through the selected DAL adapter. This is simpler
(one strategy instead of two) and shows a bounded popularity-ranked shortlist
immediately when the user types `:` — completion suggesters require at least one
character. It does not enumerate every value. @guardian/cql 1.8.7 does not replace
this application-owned aggregation policy.

Additional keyword fields that kahuna left without resolvers (`croppedBy`,
`keyword`) now also have terms-aggregation resolvers.  `filename` is
registered as a field but has no resolver (filenames are nearly always
unique, so aggregation is pointless).

Text-analysed fields (`by`, `city`, `copyright`, `country`, `description`,
`illustrator`, `location`, `person`, `specialInstructions`, `state`,
`suppliersReference`, `title`) have no value suggestions — same as kahuna.
A better approach (e.g. keyword sub-fields or completion suggesters added
to the ES mapping) will be explored later.

### 14. Sort scrolls to top (violates "Never Lost" principle)

Sorting resets scroll position to the top of the table, matching every
major data table (Gmail, Sheets, Finder, Explorer) but deviating from
kupua's own "Never Lost" principle (`frontend-philosophy.md`).

Horizontal scroll (`scrollLeft`) is preserved on sort-only changes —
the user may have scrolled right to reach the column header they clicked.

**Why:** `search()` returns only the first page (~50 rows at offset 0).
Preserving scroll position at row N while only rows 0–49 have data causes
an infinite gap-detection → loadRange → placeholder pulsing loop
(performance-analysis.md finding #2).

**Sort-around-focus: attempted and reverted.** We built ~340 lines across
6 files to find the focused image's new position via ES `_count` and scroll
there. Hit three walls: (1) `max_result_window` caps `from/size` at 100k —
most unfiltered sorts land well beyond; (2) equal sort values — `_count`
returns position of the *value* not the *image*; (3) growing complexity for
diminishing returns. See performance-analysis.md findings #2, #4, #5 for full analysis.

**Real fix:** `search_after` + windowed scroll (scrubber). With cursor-based
pagination there's no depth cap. Until then, scroll-to-top is correct.

### 15. Alt+key modifier for keyboard shortcuts in editable fields

Kahuna's panel shortcuts (`L`, `M`) only work when focus is NOT in the
search box. This makes them unreliable — users think shortcuts are broken
half the time.

Kupua uses a universal pattern: bare key when focus is not in an editable
field, `Alt+key` when it is. Both combos work when not editing. This
means `[`/`]` (panels) always have a way to fire regardless of focus state.
`f` (fullscreen) uses the same system and is registered in both contexts:
in image detail view it toggles the detail container's fullscreen (via
`useFullscreen`), and in grid/table view it activates `FullscreenPreview`
— a lightweight true-fullscreen peek via the Fullscreen API. The shortcut
stack ensures only one handler is active: when ImageDetail mounts, its `f`
registration pushes on top and FullscreenPreview's becomes dormant. When
no image is focused in grid/table, `f` is a no-op (no ambiguity).

`Alt` was chosen over `Cmd`/`Ctrl` because:
- `Cmd+F` is browser Find — sacred, never intercept
- `Cmd+[`/`Cmd+]` are browser Back/Forward
- `Alt+letter` on macOS types dead characters (`ƒ`, `"`, `'`) — irrelevant
  in a CQL search field for an image DAM
- `Alt` has no browser or OS conflicts on any platform

**Trade-off:** macOS users can't type `"` (curly quote via Option+[) or `ƒ`
(Option+f) while the search box is focused. Zero practical impact — CQL
uses straight quotes and nobody searches for typographic symbols.

Centralised in `lib/keyboard-shortcuts.ts` with a single `document`
capture-phase listener. Components register via `useKeyboardShortcut` hook.

### 16. Direct ES access bypasses media-api — migration surface

**Current scope:** the analysis below is historical migration input, not the active
architecture. Hosted/API mode now uses media-api exclusively, including query parsing
and aggregations; explicit laptop direct-ES mode retains its local CQL translator and
safeguards. The historical dual-path recommendation is superseded. A CQL editor release
does not authorize removing that mode or changing the server grammar.

Kupua talks to Elasticsearch directly for all read operations, bypassing
Grid's `media-api` entirely. Kahuna never touches ES — it calls
`media-api` (Scala/Play), which handles CQL parsing (`querysyntax/`),
query building (`QueryBuilder.scala`), filter construction
(`SearchFilters.scala`), sort aliases (`sorts.scala`), and response
shaping (`ImageResponse.scala`) — ~2,200 lines of Scala.

Kupua replicates this logic in ~1,760 lines of TypeScript across 5 files:

| Kupua file | Grid equivalent |
|---|---|
| `es-adapter.ts` (1020 lines) | `ElasticSearch.scala` + `sorts.scala` + `SearchFilters.scala` |
| `cql.ts` (477 lines) | `querysyntax/` + `QueryBuilder.scala` + `MatchFields.scala` |
| `field-registry.ts` (644 lines) | `ImageResponse.scala` (field extraction) + `sorts.scala` (sort keys) |
| `types.ts` (321 lines) | `ElasticSearchModel.scala` (param types) |
| `es-config.ts` (91 lines) | Config / safeguards (no Grid equivalent) |

**When kupua connects to media-api (Phase 3+, required for writes):**

The likely architecture is **dual-path** — direct ES for reads (fast,
flexible, supports custom aggregations), media-api for
writes (metadata editing, crops, leases, collections). This means the
ES read path stays as-is and writes go through a new
`GridApiDataSource` adapter.

If a single-path architecture is chosen instead (all traffic via
media-api), the following kupua-specific features need migration:

1. ~~**`_script:dimensions` sort**~~ — **Resolved.** Dimensions script sort
   removed; Width and Height are plain integer field sorts that work
   natively with media-api's `fieldSort()`. See §10.
2. **Typeahead via terms aggregations** — kupua runs terms aggs directly
   on ES for CQL value suggestions. media-api has
   `/suggest/metadata/{field}` but only for a subset of fields. See §13.
3. **CQL parsing** — kupua uses `@guardian/cql` (TypeScript); media-api
   uses its own Scala `querysyntax/Parser`. In the API path, the CQL
   string passes through verbatim to media-api which parses it
   server-side, so `cql.ts` is unused. But any kupua-specific CQL
   extensions (if added) would need to be upstreamed.
4. **Custom filters** — `es-adapter.ts` builds filter clauses
   (free-to-use, date ranges, hasCrops, etc.) that mirror media-api's
   `SearchFilters.scala`. In the API path these map to HTTP query params
   (`free`, `since`, `until`, `hasExports`, etc.) — straightforward
   1:1 mapping, ~100 lines.
5. **Response shape** — direct ES returns raw `_source` documents
   (kupua's `Image` type). media-api wraps them in HATEOAS JSON with
   links, actions, cost calculation, signed URLs. A `GridApiDataSource`
   would need to unwrap this or kupua's components would need to
   consume the richer shape.

**Recommendation:** Dual-path (ES for reads, API for writes) avoids all
of the above. The only new code is the write adapter. This is already
the plan in `migration-plan.md` Phase 3.

### 17. Agency-pick image border colour

Kahuna image borders are driven by `usageRights.category` CSS classes only.
There is no separate border colour for agency-pick images — those are
distinguished by the ticker badge in the StatusBar, not by a cell border.

Kupua adds an agency-pick border colour (`gridConfig.agencyPicksColour`,
currently `#7d006880`) rendered by `getImageBorderColour()` in
`lib/image-borders.ts`.  The function checks the category-based rule first
(GNM-owned takes priority — the two sets don't overlap in practice), then
falls through to `isAgencyPick()` which scans `metadata.description`,
`metadata.keywords`, and `metadata.title` for any value in
`gridConfig.agencyPicksIngredients`.

Note: `isAgencyPick()` compares case-insensitively because the ES standard
analyser lowercases all text at index time, so stored keyword values may
differ in case from the config values.

**Trade-off:** scanning up to three string fields on every image in the
visible buffer on every render.  Fields are short (~100 chars), config is
small (17 values), and JS string operations are fast — no measured impact.
If the grid grows to display many hundreds of images simultaneously, profile
before changing the approach.

### 18. `Is` section in Filters panel and `is:` typeahead document counts

Kahuna: the left Filters panel has no `Is` section.  The `is:` typeahead
shows a static list of values with no document counts.

Kupua: FacetFilters has a dedicated `Is` section that lists all valid
`is:` values (from `buildIsOptions()`, config-gated) with document counts
and active/excluded state.  Entries backed by a ticker show the ticker
count.  `gnm-owned-photo`/`gnm-owned-illustration` are summed from the
category terms agg.  `deleted`/`under-quota` come from a dedicated
`getFilterAggregations` request batched with the main agg fetch.
Zero-count entries are hidden unless active or excluded.

The `is:` typeahead resolver follows the same logic: ticker counts from
store, photo/illustration from category buckets, deleted/under-quota from
the panel cache or a direct `getFilterAggregations` call when cold.

These are intentional enhancements — do not remove the `Is` section to
achieve parity with Kahuna.

### 19. Prefetch pipeline — fire-and-forget replaces debounced abort

**What:** Kupua's `ImageDetail.tsx` (Era 3, commit `85673c0d4`) used
`fetch()` + `AbortController` with a 400ms debounce for prefetching
nearby images. Kupua now uses fire-and-forget `new Image().src` (Era 2
approach), direction-aware (4 ahead + 1 behind, PhotoSwipe model),
`fetchPriority="high"` on the main `<img>`, and a T=150ms throttle gate
that suppresses prefetch batches during held-key rapid traversal.

**Why:** The 400ms debounce killed the rolling pipeline at any browsing
speed faster than ~500ms/image. At 200ms/step (fast flick), prefetches
never fired — landing image was 500ms cold imgproxy latency. Experiment
data confirmed: landing dropped from 400-540ms to 0ms across 7/8 speed
tiers after the fix. The throttle gate (T=150ms) reduces imgproxy
contention at held-arrow-key speeds (<150ms/step) without ever firing at
normal browsing speeds (≥200ms/step).

**Trade-off:** Abandoned requests are never cancelled (unlike Era 3).
In-flight prefetches for images the user has already passed consume
imgproxy processing time and browser connections. At normal speeds this
is negligible (browser deduplicates same-URL requests). At extreme rapid
speeds the throttle gate halves the request volume. The net effect is
dramatically better: 0ms landing at moderate/fast speeds vs 400-540ms.

Full experiment data: `exploration/docs/zz Archive/traversal-perf-investigation.md`.

### 20. Mobile autofocus suppression for the search input

**What:** In the compact phone model, Kupua does not autofocus the CQL search input.
Desktop touch retains desktop autofocus behavior. Three sites share the model check:

- `CqlSearchInput.tsx`: skips the `autofocus` attribute when mounting the
  custom element on mobile.
- `lib/orchestration/search.ts`: `resetScrollAndFocusSearch` skips the
  post-navigate `cqlInput.focus()` call on mobile.
- `lib/reset-to-home.ts`: same skip after the home reset.

**Why:** Autofocus on mobile pops the on-screen keyboard, which obscures
roughly half the viewport. Users navigating image results don't want the
keyboard up by default — they tap the search bar explicitly when they
want to type. Kahuna doesn't have this issue because it isn't designed
for mobile use.

### 21. Collections — chip format uses `collection:pathId` not `~pathId`

**What:** When a collection chip is clicked in the detail panel (or via
`useMetadataSearch()`), it emits `collection:pathId` into the CQL query
(e.g. `collection:sport/football`). The design spec originally proposed
`~pathId` (using the `~` CQL shorthand). The tree click handler in
`CollectionTree.tsx` also emits `collection:pathId`.

**Why:** Consistency. The `~` shorthand in the CQL parser is a syntactic
alias for `collection:`. Both forms are equivalent to the ES adapter.
Using `collection:` everywhere means tree clicks and chip clicks produce
identical query strings — easier to reason about and simpler to test.

**Trade-off:** Users who type `~` manually in the search box will still
see it transformed to `collection:` (the CQL chip editor renders the
canonical form). This is intentional and matches how `#` becomes `label:`.

### 20. Collections auto-sort is atomic and bidirectional (Kahuna departure)

**What:** When a `collection:` chip appears anywhere in the CQL query,
kupua auto-switches the sort to `-dateAddedToCollection` and remembers the
previous sort. When the chip disappears (clear query, click a metadata
value that replaces it, etc.), it reverts to the previous sort — unless
the user manually changed the sort while viewing a collection, in which
case the manual choice is respected.

**Implementation:** Inside `useUpdateSearchParams()` in `useUrlSearchSync.ts`.
Before `navigate()` fires, the callback inspects prev/next query strings for
`collection:` presence via `/(?:^|\s)collection:/` regex. Sort change is merged
into the same `navigate()` call as the query change → single URL update →
single `search()` call. Module-scope `_preSortBeforeCollection` holds the
pre-collection sort for revert.

**Kahuna difference:** Kahuna auto-sorts only on tree clicks and only when
the current sort is the default (`-uploadTime`). It does not auto-revert
when the collection filter is removed. Kupua's approach is strictly more
useful: it fires regardless of how the chip arrives (tree, pill, typing),
and the auto-revert prevents users from being stranded on a sort order
that only makes sense in collection context.

**Back-navigation guard:** If `orderBy` is already `-dateAddedToCollection`
when the chip appears (e.g. navigating back to a URL that has both), the
current sort is NOT captured as the revert target. Leaving
`_preSortBeforeCollection` as-is means revert falls back to default sort.

**Why atomic (not reactive):** The previous approach used a `useEffect` in
`search.tsx` that fired after the URL change. This caused two sequential
`search()` calls (one with the old sort, one with the new), creating a race
condition with phantom focus. The atomic approach eliminates the race by
construction — zero throwaway ES queries.

### 19. ~~Caret restoration across tab/window switch~~ — RESOLVED (@guardian/cql 1.8.7)

Upstream [guardian/cql#135](https://github.com/guardian/cql/pull/135) removes the
blur-time selection reset ([guardian/cql#122](https://github.com/guardian/cql/issues/122))
and hides selected-chip styling while unfocused instead. Kupua now relies on that
selection ownership rather than wrapping every ProseMirror transaction, caching
selections or restoring them through window/visibility listeners and scheduled work.
Returning to the window must not reclaim focus from another control.

The mobile Backspace/Delete refocus guard remains: removing a focused chip's DOM
node can dismiss the virtual keyboard, a different problem not fixed by preserving
selection on blur.

### 20. Two-phase position map fetch to avoid ES sort sentinels

**What:** `fetchPositionIndex` in `es-adapter.ts` fetches the position map
in two phases — docs WITH the primary sort field, then docs WITHOUT it —
instead of one contiguous `search_after` walk. Null-zone docs get synthetic
`[null, uploadTime, id]` sort values injected at storage time.

**Why:** ES uses `Long.MAX_VALUE` / `Long.MIN_VALUE` internally for missing
sort fields. These sentinels cannot survive a round-trip through `search_after`:
float64 rounding makes MAX exceed Long range (400), MIN triggers a sign-strip
overflow (400), and `null` causes an NPE (500). This is an unpatched ES/OpenSearch
bug — see [#17120](https://github.com/opensearch-project/OpenSearch/issues/17120).
Splitting into two phases means each phase only sees clean sort values with no
sentinels, and the injected `null` lets `detectNullZoneCursor` handle seeks correctly.

Additionally, `sanitizeSortValues()` converts sentinel-magnitude values to `null`
on ALL search return paths (`_doSearch`, `searchAfter`, PIT fallback), not just the
position map. This ensures `endCursor`/`startCursor` in the store never contain
sentinels, so extends and seeks through the null zone work correctly.

**Trade-off:** Two queries instead of one for position map fetch. The second query
(null-zone docs) is typically fast — most images have the primary field populated.
Total fetch time increases by one round-trip (~200ms) but the fetch is already
background and non-blocking.

### 21. ~~Single-lane enrichment via `?ids=` at 300ms debounce~~ — REMOVED (10 May 2026)

`useEnrichment` was deleted on 10 May 2026 after the inventory audit (A/B/C)
showed the background loop was doing almost no useful work once SOURCE_INCLUDES
is widened. The three genuinely API-only deltas — `cost: "overquota"`,
`isPotentiallyGraphic`, download URLs — are now TS-replicated or fired on user
intent. See §24 and §25. The 200 lines of connection-starvation gymnastics
(single-lane sequential chunking, Zustand subscribe abort, setTimeout yield)
are gone. See changelog entry "Session A: Drop background enrichment" for full rationale.

The adapter scaffolding (`enrichByIds`, `getImageDetail`, `enrichment-store.ts`,
service-discovery, write-guard, Argo helpers) is KEPT for intent-driven single-image
and selection-action paths.

### 22. ~~ES-baseline validity map omits `over_quota`~~ — RESOLVED (10 May 2026)

`over_quota` is now included in `buildValidityMap()` via `quota-store.ts`.
See §24. The API enrichment dependency is no longer needed for overquota detection.

### 23. `field-registry.ts` renamed to `field-registry.tsx`

**What:** `src/lib/field-registry.ts` was renamed to `.tsx` in Cluster 1.

**Why:** The `cost` field definition includes a `cellRenderer` that returns JSX
(`<CostBadgeFromCost ... />`). Oxc (the Vite transformer) rejects JSX in `.ts` files.

**Trade-off:** Minor — the file now requires React imports and the bundler treats it
as a React module. All 14 importers use the `@/lib/field-registry` path alias, which
resolves the extension transparently.

### 24. TS overquota via `quota-store.ts` — departs from "let API overwrite" rule

**What:** `over_quota` cost and validity checks are computed client-side at startup
via `quota-store.ts`, which fetches `/api/usage/quotas` once on mount and provides
a synchronous `isSupplierOverQuota(supplier)` read. This is wired into both
`calculate-cost.ts` (cost = `"overquota"` for exceeded suppliers) and
`buildValidityMap()` (adds `over_quota` check). There is no background refresh.

**Why:** Background enrichment (`useEnrichment`) was deleted on 10 May 2026 (§21).
The quota data is refreshed server-side every 10 minutes by media-api's
`BaseStore.scheduleUpdates`; one boot-time client fetch captures a recent enough
snapshot for a session. A one-hour `setInterval` refresh (deferred) would handle
long-lived sessions.

**Departures from prior design:**
- `inventory-A-from-docs.md` classified "Cost: overquota badge" as
  `Impossible-without-server` (quota lives in S3, refreshed server-side). That
  classification assumed the only path was live API enrichment per image.
  The `GET /api/usage/quotas` endpoint (Argo EntityResponse wrapping
  `StoreAccess`) provides the entire quota state in a single call, making
  a boot-time fetch practical.
- Quota state is session-static (no reactive update if a quota exceeds mid-session).
  This is intentional: media-api itself refreshes every 10 minutes from S3, and
  a mid-session quota flip would only affect newly loaded images anyway.

**Trade-off:** In standalone/Playwright mode (no `/api` proxy), the quota fetch
returns null and all suppliers are treated as under-quota. Cost badges show
"free" or "pay" instead of "overquota". This is the correct graceful-absence
behaviour per the directive. In TEST/CODE/PROD the endpoint is available and
the quota map is populated within milliseconds of app startup.

### 25. `isImagePotentiallyGraphic` is a TS heuristic, not the server field

**What:** `src/lib/graphic-image-blur.ts` computes potentially-graphic status from:
1. Phrase scan on `metadata.description/title/specialInstructions/keywords` (9 phrases).
2. SMOUT substring in `specialInstructions` (case-sensitive); `SMOUT` keyword
   (case-insensitive via `toUpperCase()`).
3. XMP `pur:adultContentWarning` flag from `fileMetadata.xmp`.

**Why:** Grid's `isPotentiallyGraphic` is a Painless script field injected at
query time on search hits — it is NOT stored in `_source` and is absent from
single-image GET responses. `SOURCE_INCLUDES` whitelisting cannot bring it in.
Kupua's TS heuristic mirrors kahuna's phrase list and detection logic exactly,
providing equivalent coverage via the data that IS available in `_source`.

**Departures from kahuna:**
- Kahuna also checks `image.data.isPotentiallyGraphic` (the server Painless
  field). Kupua skips this and relies solely on the TS heuristic.
- Kahuna's `shouldBlurGraphicImages` is a cookie-derived user preference.
  Kupua hardcodes `defaultShouldBlurGraphicImages = true` per the Cluster 1
  "hardcode-defaults rule". The `shouldBlur` parameter exists for future
  toggle support without logic changes.
- Render wiring (blur overlay on grid cells) is not yet implemented. Function
  is ready for Cluster 1 row 5 wiring.

**Trade-off:** The TS heuristic may false-positive (metadata containing a phrase
without the image being graphic) or false-negative (graphic image without matching
metadata/XMP). Kahuna has the same false-negative risk — the server field relies
on the same keyword scan. The XMP flag path reduces false-negatives for images
with the proper metadata flag set at ingest time.

### 26. Direct-ES `is:deleted` searches lack per-user uploader scoping

**What:** Direct-ES requests have no current-user permission context, so deleted searches
are not restricted to the current uploader. API mode constructs no direct-ES datasource;
this limitation belongs to the separately selected direct mode.

**Server behavior:** Main's ordinary/AI GET and the additional POST reads share parsed
deleted-intent admission, including compound, case-insensitive and
quoted forms, and apply the existing permission/uploader rule before both hits and totals.
Ordinary users are scoped to images they uploaded, not images they personally deleted.

**Trade-off:** Transitional direct-ES development remains an accepted prototype mode,
not a production authorization guarantee. Eventual API-only deployment must cover the
authenticated operations; direct-mode query alignment does not provide permission parity.

### 27. `auth.async(parse.json)` body-parser combinator in `MediaApi.scala`

**What:** The `POST /images/search-after` endpoint uses `auth.async(parse.json)` to
parse the request body as JSON. All other read actions in `MediaApi.scala` use
`auth.async` (no body parser) and access the body manually via
`request.body.asJson`.

**Why:** `POST /images/search-after` is the first read endpoint in media-api to
accept a request body. The standard Play body-parser combinator is cleaner here
than the manual `asJson` pattern: it returns a `400 Bad Request` automatically if
the `Content-Type` is not `application/json`, rather than silently returning `None`.

**Trade-off:** Establishes a new convention in a file that didn't have one before.
Future body-carrying read endpoints should use the same `auth.async(parse.json)`
pattern for consistency. `03 Ce n'est pas une pipe dream/media-api-work/media-api-90-conventions.md` should be updated if more
body-carrying endpoints are added.

### 28. Local media-api mode spoofs `Origin` through the Vite proxy

**What:** `vite.config.ts` overrides the `Origin` header to
`media.local.dev-gutools.co.uk` for all requests proxied to local media-api (port
9001). This is specific to the relative `/api` transport. Kupua's local origin is
not in local media-api's default `corsAllowedDomains` list, so unmodified proxied
requests were rejected with CORS 403s.

**Why:** Adding kupua's origin to `corsAllowedDomains` requires a config change
that would need to be replicated across dev/TEST/CODE/PROD. Spoofing the Origin in
the Vite proxy (which is dev-only by construction) is simpler and doesn't touch
media-api config.

**Scope:** Dev only — `vite.config.ts` is never shipped. The spoof applies only
to the local `/api` proxy. Temporary `--use-deployed-media-api` mode bypasses it:
TEST CORS admits the Kupua local origin and the browser supplies the TEST-domain
cookie directly. No CODE/PROD routing conclusion follows.

**Trade-off:** Could mask CORS configuration issues in dev if media-api's allowed
domains list changes. If kupua gains its own nginx config, the Origin spoof should
be removed and kupua's domain added to `corsAllowedDomains` properly.

---

### Permission assumptions — consolidated reference

Kupua has no auth context (direct-to-ES, no current-user identity). All permission
gates are hardcoded to assume the most permissive state matching the real-world
audience (authenticated Guardian editorial staff). The table below documents each
assumption for when permissions are wired up.

| Location | Permission / check | Assumed | Kahuna reality | Migration note |
|---|---|---|---|---|
| `es-adapter.ts` `buildQuery()` | `canViewDeletedImages` (`is:deleted` results) | **ON** — all users see all deleted images | OFF unless `DeleteImagePermission` or `uploadedBy == self` | Add `uploadedBy` filter from current-user identity, or delegate to `/api` proxy |
| `validity-map.ts` `hasWritePermission` | `has_write_permission` (overrides paid_image, no_rights, over_quota, current_deny_lease, conditional_paid) | **ON** — all checks show as warnings not blockers | ON only for `EditMetadata` users | Replace `const hasWritePermission = true` with `currentUser.hasPermission("EditMetadata")` — full `shouldOverride` logic is already in place |
| `validity-map.ts` `tass_agency_image` | N/A — always `shouldOverride: true` in Scala too | Matches Scala — not a Kupua deviation | Same | No change needed |
| `validity-map.ts` `paid_image` | Whether pay-image warning is shown | **ON** — wired to `calculateCost() === "pay"` | Same in Kahuna | No change needed once write-perm is wired (warning not blocker) |
| `grid-config.ts` `showDenySyndicationWarning` | Whether deny-syndication banner shows | **ON** | Operator config flag | Read from runtime config endpoint |
| `grid-config.ts` `syndicationStartDate` | Syndication review queue cutoff | **null** (TEST/CODE behaviour) | PROD has a date cutoff | Read from runtime config endpoint |

---

## From library defaults / conventions

### DOM-Measured Density Windows

The dev-only form stand-in gives TanStack Virtual at most the loaded image window
plus two estimated unloaded spans, rather than one virtual row per indexed result.
Natural cell heights and internal-field points come from one measurement owner;
TanStack and browser automatic size compensation are disabled in favor of the
shared pre-paint scroll owner. Initial DOM reads and correction are synchronous;
only observation reattachment is deferred after an observer delivery.

This keeps correction work proportional to the window. The trade-off is approximate
unloaded extent and a distinction between virtual span indices and logical image
positions: reporting and spatial navigation must use item geometry. A focused
loaded editor is included in the virtual range through compensation renders.
Tall-form interior placement is retained separately from thumbnail visibility
clamping; ordinary density and history policies are unchanged. See the
[U2-proto decision](zz%20Archive/editing/2026-12-consolidation/gradually-growing-teeth.upload-workplan.md#prototype-decision-record-13-november-2026).

### Registry-Rendered Table Body Cells (25 October 2026)

Table headers and the bounded row model still use TanStack, but body cells render
through the field registry rather than receiving native Cell/Row contexts via
`flexRender`. New model objects otherwise invalidate retained-row memoization
despite unchanged image data. Memoized rows/content instead take stable image,
column definitions, enrichment and interaction inputs; placement remains separate.

The trade-off is that future custom body columns must have an explicit registry
renderer or thumbnail path, rather than assuming arbitrary ColumnDef cell contexts
will work automatically. Keep same-count column swaps, metadata replacement,
enrichment and modifier interactions covered; do not ignore model-reference changes
with a blanket comparator. There is no whole-buffer model or per-image output cache.
Reusable locale formatters retain the page's initial locale/timezone defaults;
reload after changing OS/browser locale or timezone during a session.

### Stable Fixed-Grid Rows at Window Boundaries (21 October 2026)

Kupua deliberately does not pack the first item of every fetched window into column
zero. Fixed Grid keeps row membership tied to global result positions and rebases
only the bounded vertical origin. This is an application-owned mapping over TanStack
Virtual, not a requirement that the library or datasource return aligned pages.

The trade-off is up to `columns - 1` empty leading positions at a temporary buffer
boundary. They are layout space, not placeholder records or selectable items. In
return, prepend/eviction at unchanged width and ordering preserves every surviving
visible image's box instead of filling the row and later shuffling its contents.
The true result start has no leading gap. Resize still deliberately reflows around
its existing anchor, and Justified retains separate packing semantics.

Complete pages and exact-capacity eviction replace column-dependent trimming; no
larger buffer, extra rank query, new key strategy or loading scheduler is introduced.
This uses existing position estimates and does not promise universal paint continuity
or faster delivery. See the [fixed-row window policy](00%20Architecture%20and%20philosophy/03-scroll-architecture.md#fixed-row-window-policy).

### Explicit Two-Row Thumbnail Lookahead (18 October 2026)

[ImageGrid](../../src/components/ImageGrid.tsx) explicitly requests eager loading for the
virtualizer's visible rows and the next two mounted rows below, shared by Grid and Justified.
It does not leave those lower overscan rows to the browser's lazy-loading distance heuristic.
Above-range and remaining overscan stay lazy; five-row mounting, no-range fallback and
thumbnail-only context updates remain unchanged. The band is spatial even during upward
scrolling, with no direction state, scheduler, decoding hint or additional data admission.

This favors ordinary forward readiness at the cost of earlier media work. Bounded screening
improved Grid and early Justified exposure, but not late Justified exposure; Grid reversal
frame p95 increased by 2.4-2.9ms, and drained-refresh latency showed an approximately 62ms
median paired increase with unresolved causality. These are retained trade-offs, not a claim
of universal improvement. Browser-managed lazy images may still prefetch outside the band;
changing loading does not cancel prior work. See the [decision and evidence](scroll-horizons-thumbs-and-blocking.md#current-decision).

### Balanced Technical Justified-Block Endings (15 October 2026)

The Immich engine may leave an incomplete final row. That is appropriate at a true
result end, but Kupua's independent 48-image blocks are implementation boundaries,
not semantic groups. Their gaps misleadingly suggest a break in the results.

For non-final blocks only, [the packing adapter](../../src/lib/justified-layout.ts)
repartitions at most the engine's final three rows when the last row is underfilled.
It chooses ordered full-width rows within 50–150% of the existing target height,
minimising item-weighted squared deviation from that target. If the three-row band
is infeasible, it tries shorter suffix bands: a very wide preceding panorama must
not block a feasible ordinary tail repair. Earlier rows, aspect ratios, spacing and
true-final blocks retain engine output. If no band has a feasible partition, it
retains engine output rather than cropping, hiding images or raising the height cap.

Trade-off: a bounded quadratic search during layout publication/resize and potentially
shorter or taller trailing rows, without cross-block dependencies, additional reads,
retained dimensions or a second placement owner. This is not a guarantee that every
engine-cap gap disappears; ordinary ratios have exhibited 4-17px interior underfills at
320px. These are not technical seams or missing thumbnails. Floating tolerances allow
rounding, not changed aspect ratios; no hiding results or raising caps to manufacture
universally filled rows. Cross-block overlap would change neighbouring invalidation and
eviction responsibilities and needs a concrete failing discriminator. Narrower-first
balancing, semantic grouping and discrete sizing remain separate decisions. See the
[geometry contract](00%20Architecture%20and%20philosophy/component-detail.md#justified-density-componentsjustifiedgridtsx-libwindowed-justified-layoutts)
and [cost model](00%20Architecture%20and%20philosophy/03-scroll-architecture.md#bounded-justified-geometry-costs).

> **Browser & CSS workarounds index** — fights with browsers, the web
> platform, and CSS that required overrides, hacks, or non-obvious
> patterns.  Each item lives in context with the feature it supports;
> this index exists for discoverability.
>
> | Workaround | Where | Why |
> |---|---|---|
> | `contain: strict` on scroll containers | `index.css` `.hide-scrollbar` / `.hide-scrollbar-y` | Firefox recalculates layout for the entire page on every virtualizer repositioning without it |
> | `scrollbar-width: none` + `::-webkit-scrollbar { display: none }` | `index.css` | No CSS way to hide only the vertical scrollbar cross-browser; hide both, add a proxy `<div>` for horizontal — see §19 (Grid/Kahuna), §9 below |
> | Horizontal scrollbar proxy `<div>` with bidirectional `scrollLeft` sync | `ImageTable.tsx` | The only cross-browser way to show h-scroll while hiding v-scroll (Chrome 121+ `scrollbar-width` kills the `::-webkit-scrollbar` pseudo-element axis model) |
> | `opacity-0 + pointer-events-none` instead of `display: none` for hidden search UI | `search.tsx` | `display: none` resets `scrollTop` to 0; opacity keeps scroll position intact |
> | Synthetic `scroll` event after programmatic `scrollTop = 0` | `scroll-reset.ts`, `ImageTable.tsx` | Programmatic `scrollTop` changes on hidden (`opacity-0`) containers don't always fire native scroll events; virtualizer needs the event |
> | Synthetic `mousemove` / `mouseup` with scroll-adjusted `clientX` during column resize drag | `ImageTable.tsx` resize handle | TanStack Table's `getResizeHandler()` has no scroll awareness; cursor stays still in viewport space while container scrolls — see §8 below |
> | Capture-phase `mouseup` blocker after resize drag with scroll | `ImageTable.tsx` resize handle | Real browser `mouseup` carries unadjusted `clientX`; must be blocked so only the synthetic (adjusted) event reaches TanStack — see §8 below |
> | `inline-block` / `inline-flex` layout instead of JS-computed widths | `ImageTable.tsx` table root + header | Browser rounds each cell's pixel width independently at non-100% zoom; JS sum diverges from rendered total — see §9 below |
> | CSS custom properties (`--col-<id>`) via `dangerouslySetInnerHTML` `<style>` tag | `ImageTable.tsx` | Avoids 300+ `getSize()` calls per render; browser applies widths via CSS — see §10 below |
> | Single-value CSS padding in CQL theme (not shorthand) | `CqlSearchInput.tsx` | Multi-value shorthand (e.g. `"2px 6px"`) breaks `calc()` inside the `@guardian/cql` shadow DOM |
> | Capture-phase `document` listener for Home/End keys | `useListNavigation.ts` | Intercepts Home/End before ProseMirror changes the CQL selection — see §7 below |
> | `customElements.define()` one-shot guard with module-level flag | `CqlSearchInput.tsx` | Browser API is one-shot — cannot re-register an element name — see §6 below |
> | `requestAnimationFrame` for post-seek focus | `ImageTable.tsx` scroll-reset | Ensures the CQL input focus happens after the browser has flushed layout from the `scrollTop` change |
> | `useLayoutEffect` for backward/forward extend scroll compensation | `ImageTable.tsx` | Must adjust `scrollTop` before paint to prevent one-frame content shift; `useEffect` would flicker — see §23 (Grid/Kahuna) |
> | `setPointerCapture` on resize handles and Scrubber thumb | `ImageTable.tsx`, `Scrubber.tsx` | Without capture, pointer events stop when cursor leaves the element during drag (especially fast drags that exit the window) |

### 1. Custom `parseSearch` / `stringifySearch` bypassing TanStack Router's built-in helpers

**What:** `router.ts` defines `plainParseSearch` and `plainStringifySearch`
using `URLSearchParams` directly, instead of using TanStack Router's
`parseSearchWith` / `stringifySearchWith` helpers.

**Why:** Two interacting problems in the built-in pipeline:

1. `parseSearchWith` delegates to `qss.decode`, whose `toValue` function
   converts `"true"` → `boolean true` and `"123"` → `number 123`.  Our
   Zod schema declares every param as `z.string().optional()`, so
   non-string values silently hit `.catch(undefined)` and are lost.  This
   made the `nonFree` checkbox permanently stuck.

2. The default `stringifySearchWith` uses `JSON.stringify`, wrapping string
   values in quotes: `"true"` → `'"true"'` → URL-encoded as
   `%22true%22`.  Grid URLs use bare `key=value` pairs.

**Trade-off:** We lose automatic type coercion (numbers, booleans, nested
objects in search params).  This is fine because all our search params are
plain strings per the Zod schema.  If a future param needs a non-string
type, the custom serialiser will need updating.

### 2. One-time default injection in `useUrlSearchSync`

**What:** The sync hook checks on first mount whether the URL has zero
search params.  If so, it navigates to `/search?nonFree=true` (a `replace`
navigation) before proceeding with the normal sync cycle.

**Why:** The user wanted the default landing URL to explicitly show
`nonFree=true`, but TanStack Router's Zod validation can't add defaults
to the *URL bar* (only to the parsed object).  Using `z.default("true")`
would make it impossible to represent the "free only" state (absent
`nonFree`) because Zod would always fill it back in.

**Trade-off:** A `useRef` flag (`hasAppliedDefaults`) prevents re-injection
after user interaction, but it means the default-injection logic is a
special case in the sync hook rather than declarative config.  The
`DEFAULT_SEARCH` constant is the single place to change if defaults evolve.

### 3. ~~`useSearch({ from: "/" })` hard-coded route path~~ — RESOLVED

All `useSearch` calls now use `from: "/search"` and `Link` components use
`to: "/search"`, matching the search route introduced in Grid/Kahuna §2.
The mechanical find-and-replace predicted by this deviation has been done.

### 4. All search params are `z.string().optional().catch(undefined)`

**What:** The Zod schema types every URL param as `string | undefined`,
even params like `nonFree` that are logically boolean.

**Why:** URL search params are inherently strings.  Using `z.boolean()`
or `z.coerce.boolean()` would fight with our custom plain-string parser
(which deliberately keeps everything as strings — see §1 above).  Keeping
them as strings avoids a second layer of coercion and makes the
parse→validate→use pipeline trivial.

**Trade-off:** Comparisons in business logic use string equality
(`params.nonFree === "true"`) rather than truthiness checks.  This is
slightly less ergonomic but completely explicit.

### 5. Store default `nonFree: "true"` is only cosmetic

**What:** The Zustand store's initial `params` includes
`nonFree: "true"`, but this value is immediately overwritten by the
URL-sync hook on mount.

**Why:** It exists so that if the store is ever read before the first sync
cycle completes (e.g. during SSR or a race), the default matches the
intended "show all" behaviour.  In practice it is always overwritten.

**Trade-off:** The store default and the `DEFAULT_SEARCH` constant in the
sync hook must stay in agreement.  There is no single source of truth for
"what is the default state" — it's split between the store initialiser and
the hook.

### 6. `<cql-input>` registered once with mounted-owner forwarding

**What:** `CqlSearchInput.tsx` calls `createCqlInput(typeahead, …)` and
`customElements.define("cql-input", …)` once, guarded by a module-level
`let registered` flag. The registered typeahead forwards to the currently
mounted `LazyTypeahead`, rather than retaining the first wrapper's owner.
Element teardown disables that owner before removal; programmatic value
sync temporarily disables suggestion admission. The element effect follows
the memoized typeahead when its datasource identity changes.

**Why:** `customElements.define()` is a one-shot browser API — you cannot
re-register an element name.  The `@guardian/cql` library bakes the
typeahead configuration into the class at creation time. Keeping the first
wrapper's owner alive across Clear/Home allows obsolete option work; forwarding
retains stable registration while giving each mounted editor a real lifetime.

**Trade-off:** The module-level forwarder assumes one active search editor,
not an arbitrary multi-editor registry. Runtime datasource switching is still
not a supported user workflow. No tag proliferation or re-registration is needed;
the small bridge and disable guards are Kupua-owned library integration.

### 7. Two-phase keyboard handling for Home/End vs arrows

**What:** `useListNavigation.ts` registers two `document` keydown listeners:
a **bubble-phase** handler for arrows and PageUp/PageDown, and a
**capture-phase** handler for Home/End.

**Why:** The CQL search input uses `@guardian/cql`'s `<cql-input>` Web
Component, which contains a ProseMirror editor inside shadow DOM.
ArrowUp/Down, PageUp/Down and Home/End are all listed in `keysToPropagate`
in `CqlSearchInput.tsx`. Home/End still require capture-phase interception:
waiting for the bubble phase would let ProseMirror move the editor's cursor
before list navigation handled the key. The 1.8.7 blur fix does not change
this navigation policy.

Using capture phase on `document` lets us intercept Home/End *before*
the event reaches the shadow DOM.  `preventDefault()` then stops
ProseMirror from also handling the key.

This matches kahuna's behaviour, where angular-hotkeys fires at the
`document` level before the `gr-chips` contenteditable processes the
event.  In kahuna, Home/End do NOT have `allowIn: ['INPUT']`, but
`gr-chips` isn't a native `<input>`, so angular-hotkeys doesn't
suppress them.

**Trade-off:** Home/End *never* move the cursor inside the search box.
Users must use mouse clicks or arrow keys to navigate within their
query text.  This is the same trade-off kahuna makes.

### 8. Column resize with auto-scroll via synthetic mouse events

**What:** When dragging a column resize handle to the edge of the scroll
container, the table auto-scrolls and the column keeps resizing.  This is
implemented by dispatching synthetic `mousemove` events on `document`
with a scroll-adjusted `clientX`.  On release, a synthetic `mouseup` with
the adjusted position is dispatched first, and the real browser `mouseup`
(with unadjusted `clientX`) is blocked via a capture-phase listener.

**Why:** TanStack Table's `getResizeHandler()` listens for `mousemove`
and `mouseup` on `document` and computes the column width delta from
`clientX - startOffset`.  It has no concept of scroll.  When the
container scrolls during a drag, `clientX` stays constant (the cursor
hasn't moved in viewport space), so TanStack stops resizing.  Synthesizing
events with `clientX + scrollDelta` makes TanStack see the cursor
"moving" by the scroll amount.

**Trade-off:** We're reaching around TanStack Table's public API by
dispatching synthetic DOM events.  This is fragile — if TanStack changes
its internal event handling (e.g. switches from `mousemove` to
`pointermove`), the synthetic events would stop working.  An alternative
would be to bypass `getResizeHandler()` entirely and call
`table.setColumnSizing()` directly, but that would duplicate the resize
delta math.

### 9. Horizontal scroll uses inline-block/inline-flex, not JS-computed widths

**What:** The table's scroll layout uses `inline-block` (wrapper) and
`inline-flex` (header) so the browser determines the scrollable width
from the rendered content.  No JS-computed width (e.g. `getTotalSize()`)
is used.

**Why:** At non-100% browser zoom, the browser rounds each cell's pixel
width independently.  A JS-computed sum (e.g. `getTotalSize()`) can
differ from the actual rendered total by several pixels, causing the last
column to be clipped.  By letting the browser determine the width from
the actual rendered cells, the scroll range is always correct at any zoom.

A 32px trailing spacer after the last header cell ensures the last
column's resize handle is accessible and content isn't flush against the
table edge.

**Trade-off:** The wrapper's width depends on in-flow content only (the
header).  Absolutely positioned rows don't contribute to it — they use
`left: 0; right: 0` to stretch to the wrapper width.  If a row somehow
had wider content than the header (shouldn't happen since they share
column definitions), it would be clipped.

### 10. CSS-variable column widths instead of per-cell `getSize()` calls

**What:** Column widths are set via CSS custom properties (`--col-<id>`)
injected in a `<style>` tag on `[data-table-root]`, instead of calling
`header.getSize()` / `cell.column.getSize()` inline on each cell.

**Why:** With 16 visible columns and ~30 visible rows (plus overscan),
the per-cell approach calls `getSize()` 300+ times per render.  Each call
walks TanStack Table's state tree.  The CSS-variable approach calls
`buildColumnSizeVars()` once per render to build a CSS string, and the
browser applies the variable values to all cells via CSS — no JS per cell.
This is the pattern used in TanStack's official "performant
column-resizing" example.

**Trade-off:** Column widths are no longer directly readable from the
DOM's `style.width` (they show `var(--col-…)` instead of a pixel value).
DevTools' Computed panel still shows the resolved pixel value.  The
`<style>` tag uses `dangerouslySetInnerHTML` — safe here because the
content is fully controlled (column IDs + pixel numbers, no user input).

### 11. Memoised table body freezes during resize drag

**What:** The virtualised body is extracted into a `React.memo` component
(`TableBody`).  During a column resize drag (while
`columnSizingInfo.isResizingColumn` is truthy), the `rows` and
`virtualItems` arrays are cached in refs and not updated, keeping the
memo's props reference-stable and preventing body re-renders.

**Why:** TanStack Table updates `columnSizingInfo` on every `mousemove`
during a resize drag, which re-renders the parent component.  Without
memoisation, every frame would re-render hundreds of row/cell elements.
Since column widths are driven by CSS variables (§10 above), the body
cells pick up new widths from CSS without React touching them.  This
matches the pattern in TanStack's official performant example but avoids
the bug in that example (#6121) where the memo comparison function
incorrectly referenced stale state.

**Trade-off:** If new data arrives (e.g. `loadMore()`) during a resize
drag, the body won't show the new rows until the drag ends and
`isResizingColumn` becomes falsy.  In practice, users don't scroll to
the bottom while dragging a column resize handle, so this is invisible.

### 12. `LazyTypeahead` — decoupled key/value resolution in CQL typeahead

**What:** `lazy-typeahead.ts` defines `LazyTypeahead`, a subclass of
`@guardian/cql`'s `Typeahead` that overrides `getSuggestions()` to
decouple key suggestions from value resolution.  Used in
`CqlSearchInput.tsx` as a drop-in replacement.

**Why:** CQL's built-in `Typeahead.suggestCqlField()` fires key
suggestions and value resolvers in parallel via `Promise.all`.  This
means typing `+by` (no colon yet) immediately fires the `by` field's
value resolver — an ES aggregation query — even though the user is still
choosing a field name.  If the resolver is slow, fails, or hits an
unaggregatable field, the *entire* popover stalls in a "pending" state
(animated gradient) because `Promise.all` blocks on the slowest promise.
Key suggestions (instant, synchronous field-name matching) are ready
immediately but can't render until the value promise resolves.

`LazyTypeahead.suggestField()` separates key and value resolution:
- Key suggestions are always returned immediately (synchronous filter).
- Value resolvers are only fired when the parser has produced a
  `CqlField` node (i.e. the user has typed `:` or started a chip).
  When `CqlField.value` is undefined (colon typed, nothing after it),
  the resolver fires with `""` — matching the original Typeahead's
  behaviour of showing all values on `:`.

This matches Grid/kahuna's sequential UX: pick a field, *then* see value
suggestions — without the popover stalling.

Suggestion publication and bucket-read ownership are separate. A successor
subscribes before its predecessor is cancelled, so equivalent pending reads
survive prefix edits; only last-consumer departure aborts their transport.
Successful own-chip-excluded buckets are also reused across prefixes, with
up to 32 scope/request entries per builder. Fields/sizes and all defined
search parameters participate in identity. This deliberately replaces the
library's unconditional per-pass work replacement with local bounded reuse,
without a global cache manager or weaker stale-result guards. The trade-off
is bounded retained bucket memory and explicit consumer bookkeeping.

**Trade-off:** We duplicate ~80 lines of suggestion-assembly logic that
already exists in the parent class's private methods (`suggestCqlField`,
`suggestFieldKey`, `suggestFieldValue`), plus inline a small AST-walking
utility (`getCqlFieldsFromBinary`) and infer the `TypeaheadSuggestion`
type from the parent's return type — both because `@guardian/cql` doesn't
expose them via its package entry point.  We also stash a second copy of
the fields array (`_fields`, `_fieldOptions`) because the parent's are
private.  If `@guardian/cql` changes its AST shape or suggestion types,
our override may break.

**Upstream status:** @guardian/cql 1.8.7 still waits for value resolution before
publishing a field's key suggestions. Fixing that belongs in the library, but
would not alone make `LazyTypeahead` removable: hidden keys, arbitrary dotted-field
fallback, live-AST scope and mounted-owner/read-publication lifetimes also need to
be preserved. No replacement of these behaviours ships in 1.8.7.

### 13. Click-to-search flips polarity instead of adding duplicates

**What:** When the user shift-clicks a table cell to add `+key:value` and
then alt-clicks the same value, kupua flips the existing chip's polarity
to `-key:value` instead of appending a second chip.  Conversely, alt-click
then shift-click on the same value flips it back.  If the chip already has
the desired polarity, the click is a no-op.

Kahuna's click-to-search (in its AngularJS `gr-chips` directive) simply
appends a new chip each time, which can produce nonsensical queries like
`+credit:Getty -credit:Getty`.

**How:** `src/lib/cql-query-edit.ts` exports `findFieldTerm()` and
`upsertFieldTerm()`.  `findFieldTerm` uses `@guardian/cql`'s parser to
walk the CQL AST and structurally match a field term by key + value
(case-insensitive), returning token positions (`start`/`end`) and polarity.
`upsertFieldTerm` uses this to either append (not present), no-op (same
polarity), or splice-replace (opposite polarity) — using exact character
offsets from the AST tokens, not string `.includes()`.

**~~CQL editor remount workaround~~ — RESOLVED (@guardian/cql 1.8.6):**
Previously, when `handleCellClick` updated the query externally (bypassing
the CQL editor), the `<cql-input>` web component's `attributeChangedCallback`
didn't reliably re-render chips when only polarity changed — its vendored
ProseMirror diff (`findDiffStartForContent` / `findDiffEndForContent`)
compared child nodes by content only, ignoring the `POLARITY` node
attribute.  The workaround forced a full remount of `<CqlSearchInput>` via
a generation-counter `key` bump inside `cancelSearchDebounce()`.

[PR #121](https://github.com/guardian/cql/pull/121) fixed this upstream by
introducing `sameContentMarkup`, a targeted comparison that restores
sensitivity to semantic attribute changes (`POLARITY`) while still skipping
transient ones (`IS_SELECTED`, `IS_READ_ONLY` — the #52 fix). Released in
1.8.6. Kupua bumped `@guardian/cql` to `^1.8.6` and removed the
generation-bump from `cancelSearchDebounce()` — cell/metadata clicks now
rely on plain `setAttribute("value", ...)`, no remount.

The generation-counter mechanism itself (`_cqlInputGeneration`,
`getCqlInputGeneration()`) is **not** deleted — it's kept for a separate,
unrelated need and renamed-in-spirit to `resetCqlInputComponents()`: Home
logo / Clear-button resets still force a remount to wipe partial/ghost
chip state that lives only in ProseMirror's internal document (e.g. an
in-progress `colourModel:` chip with no value typed yet) and isn't cleared
by `setAttribute("value", "")` alone. That is a different bug, not
addressed by PR #121, so the remount stays for those two call sites only.

`cancelSearchDebounce()` still clears any pending debounce timer from the
CQL editor's `queryChange` → `handleQueryChange` flow, and records the
externally-set query in `_externalQuery`.  The debounce callback checks
this at fire time and skips if its captured `queryStr` differs from
`_externalQuery` — a belt-and-suspenders guard against stale timers
reverting the URL.  This part is unrelated to the remount and still applies
to every external-update caller.


### 14a. CQL quoting workaround removed from the search input (1.8.8)

**What changed:** In 1.8.7, the editor's `queryChange` could report `"hello:world"`
as `hello:world`, turning a plain phrase into a field chip on the next parse.
[Upstream PR #138](https://github.com/guardian/cql/pull/138) fixed this in 1.8.8.
`CqlSearchInput.tsx` now uses `detail.queryStr` directly.

**What remains:** `LazyTypeahead` still uses `cql-ast-serialize.ts` to get text
for the exact live suggestion pass, before a query change has necessarily been
reported. Neither 1.8.8 nor 2.0.0 gives `getSuggestions` that text or exports the
AST serializer. Using the last committed query instead can change which images
contribute suggestions. This is separate from the fixed search-input bug.

**Other CQL integration:** Neither release changes the suggestion provider
contract behind entries 6, 12 and 14 in this section. Caret restoration remains upstream
(1.8.7); incomplete-chip filtering and the compact chip-deletion focus guard
still belong to Kupua. CQL 1.8.8 also stops wrapping text inside the input and
chips. Kupua now uses the nested CQL 2.0.0 theme to retain its placeholder and
chip styling, with no change to suggestion scope.


### 14. Typeahead resolver removes its own field using AST source spans (missing CQL context)

**What:** When the user edits a chip value (e.g. clears `credit:John Smith`
to re-pick a different credit), the typeahead resolver needs aggregations
that exclude the chip's own filter — otherwise the results are
self-referential (only "John Smith" is returned). CQL's resolver API is
`(value: string) => Suggestion[]` — it provides no context about which
chip is being edited or what the query looks like without it.

**Integration:** `stripFieldFromQuery()` and `queryContainsField()` in
`typeahead-fields.ts` delegate to parser-based `removeAllFieldTerms()`. AST token
spans remove every expression for the requested field while preserving quoted
literals, unrelated fields and incomplete input. Resolvers use the live AST query
rather than the lagging committed search; the resulting own-field-excluded scope
also keys bounded bucket reuse.

**Why local code remains:** CQL's resolver signature still provides only text and
an optional abort signal in 1.8.7, not the query scope or chip identity. Its
ProseMirror state could supply structured context, but that API is not shipped.
Removing only the current chip would also differ from Kupua's current all-terms-for-
this-field policy; any upstream replacement must preserve that intended scope.

**Potential upstream fix:** Add structured scope without replacing the existing
optional `AbortSignal` argument; an additional context argument could include the
field name and query with that field's terms excluded. Only retire
`stripFieldFromQuery` and `queryContainsField` once the shipped API preserves the
same scope and cancellation contracts. No such context is present in 1.8.7.

**Broader pattern — CQL treats consumers as text-in/text-out:**

| Problem | Kupua workaround | Upstream fix | Status |
|---|---|---|---|
| Polarity change not re-rendering | ~~Remount component (§13)~~ | Fix internal diff (`sameContentMarkup`) | **Fixed in 1.8.6** ([#121](https://github.com/guardian/cql/pull/121)) |
| Resolver gets self-referential aggs | Remove own-field AST spans from live query (this §) | Resolver receives equivalent structured scope | Not shipped in 1.8.7 |
| Quoted phrase with `:`/`(`/`)`/`"` loses quotes on serialise, mis-parsed as a chip next read | Reimplement AST→string serialiser (§14a) | One-line fix: use `shouldQuoteFieldValue` not `hasWhitespace` for `CqlStr` in `interpreter.ts` | Planned, not filed |
| `+`/`-` not triggering on mobile | None | `handleTextInput` fallback | **Fixed in 1.8.5** ([guardian/cql#125](https://github.com/guardian/cql/pull/125)) |
| Popover dead space below suggestions | None | Upstream popover hit-testing fix | **Fixed in 1.8.6** ([guardian/cql#126](https://github.com/guardian/cql/pull/126)) |
| Blur resets caret to position 0 | ~~Dispatch wrapper, blur snapshot and scheduled restore (§19 above)~~ | Preserve selection; scope selected-chip styling to focused editor | **Fixed in 1.8.7** ([guardian/cql#135](https://github.com/guardian/cql/pull/135)); local repair removed |
| Constructor type requires unsafe cast; field descriptions require empty strings | ~~Constructor double cast and dummy description~~ | `CustomElementConstructor` return type and optional description | **Fixed in 1.8.7** ([guardian/cql#135](https://github.com/guardian/cql/pull/135)); wrapper uses upstream types/defaults |
| Eager `Promise.all` stalls popover | `LazyTypeahead` override (§12 lib) | Decouple key/value resolution in `suggestCqlField` | Not filed |
| Mobile keyboard dismiss on chip delete | `focusout` + `recentKeyAction` refocus | Shift focus to stable node before chip removal | Not filed |
| `setAttribute` clobbers in-progress chip | `selfCausedChangeRef` guard | Smarter internal reconciliation (ignore attr if matches effective state) | Not filed |
| No `::part` / theme key for internal elements | Style injection into `shadowRoot` | Expose CSS parts or extend theme schema | Not filed |
| Home/End must navigate results before the editor handles them | Capture-phase `document` listener (§7 lib) | Already propagated by wrapper; capture preserves ordering | Application navigation policy; unchanged by 1.8.7 |
| Multi-value padding breaks `calc()` in shadow DOM | Single-value padding only | Use `padding-*` longhand internally | Not filed |
| Stale debounce after remount | `setExternalQuery` latch | — (was a consequence of §13's remount) | Still needed for the Home/Clear remount case (§13); the polarity-flip remount it originally guarded is gone |
| No API to extract a chip's value or reconstruct the query without a specific chip | Parse AST and splice source spans (typeahead `stripFieldFromQuery`) | Expose structured field-value/query-exclusion helpers | Not shipped in 1.8.7 |

Three consumers exist (kahuna, kupua, CQL demo page). Exposing minimal
structured context is not speculative API surface.

**Concrete consequence — DateFilter cannot support "Last used" via chips:**
The DateFilter panel reflects its three active date fields via dedicated URL params
(`since`/`until`, `takenSince`/`takenUntil`, `modifiedSince`/`modifiedUntil`),
which round-trip cleanly. Adding "Last used" as a fourth option could write
`usages@>added:...` / `usages@<added:...` chips into `params.query` — but
DateFilter would then need to read those chips back to show active state.
Without upstream field-value/query-exclusion helpers, DateFilter would need local
parsing and synchronization (AST/source-span helpers now exist; regex is not the
only option). The release does not add that integration. Decision (2026-06-08):
use dedicated params (`usagesAddedSince`/`usagesAddedUntil`) if/when this is built;
for now the `usages@>added` / `usages@<added` CQL chips already work and cover
the need without DateFilter integration.

### 17. No migration-aware dual-index search

During a Grid index migration (`ThrallMigrationClient`), the `media-api`
queries both the current index AND the migration index simultaneously,
with a filter excluding already-migrated docs from the current index.
This ensures users see each image exactly once — either from the old
index (not yet migrated) or the new index (already migrated).

Kupua queries ES directly via the `images` alias (which resolves to the
current index only). During migration, kupua does NOT query the migration
index. This means:

- Images already migrated to the new index may show slightly stale data
  (the current index copy hasn't been updated — the migration writes to
  the new index, not updates the current one).
- After migration completion (alias swap), kupua's PIT still references
  the old physical index until the next PIT refresh (≤10 minutes) or
  re-search.

**Why this is acceptable:** Migrations are rare (~a few times per year),
take hours, and the data difference between old and new index for any
given image is minimal (migration re-indexes the same data with a new
mapping, not new content). After the alias swap, the PIT refresh timer
handles the transition within 10 minutes. This is no worse than kahuna
for users who were mid-scroll during migration.

**When this goes away:** Phase 3 (`GridApiDataSource`) would inherit
media-api's migration-aware dual-index search automatically.

See `search-after-plan.md` → "PIT and Grid's index migration" for the
full analysis.

### 18. Tiebreaker sort uses `id` field, not `_id` meta field

The Elasticsearch documentation recommends `_id` as the tiebreaker for
`search_after` pagination. However, ES 8.x disables fielddata on `_id`
by default (`indices.id_field_data.enabled = false`). Sorting by `_id`
fails with "Fielddata access on the _id field is disallowed."

Grid's mapping includes a top-level `id` field (type `keyword`) that
contains the same value as `_id`. We use `{ id: "asc" }` as the
tiebreaker instead. This is functionally identical — `id` is unique per
document and keyword-typed (efficient for sorting) — but departs from
the standard ES `search_after` examples.

**Why not enable fielddata?** It's a cluster-level setting that affects
all indices. Changing it on shared clusters (TEST/PROD) is unnecessary
risk for zero benefit, since the `id` keyword field works perfectly.

**Trade-off:** None meaningful. The `id` field is always present in Grid
documents and always equals `_id`.

### 19. Native scrollbar hidden — Scrubber is the sole scroll control

The search-after-plan.md (line ~990-999) explicitly says to keep the
native scrollbar visible alongside the custom Scrubber in Phase 2, with
hiding deferred to Phase 6. We departed from this during implementation.

**Why:** The dual-scrollbar UX was actively confusing:
- After a deep seek, the native scrollbar sits at the top of a 200-item
  buffer. Users can't scroll "up" because the buffer starts there. The
  two scrollbars represent different ranges (200 items vs 1.3M) with no
  visual distinction.
- When the Scrubber hid for small result sets (total ≤ 0), the
  content area shifted horizontally by 12px (the Scrubber's width).
- After seeking to position 0, the native scrollbar might not be at top,
  requiring the user to manually scroll a second control.

**What we did:** Applied `.hide-scrollbar` (CSS `scrollbar-width: none` +
`::-webkit-scrollbar { display: none }`) to the table/grid scroll
containers. The Scrubber is always rendered — when total ≤ 0, it shows a
disabled empty track (opacity 0.15) to prevent layout shifts. When
total > 0, it operates in two modes:
- **Scroll mode** (total ≤ buffer): directly scrolls the content
  container via `scrollTop` manipulation. No seek.
- **Seek mode** (total > buffer): triggers `seek()` to reposition the
  windowed buffer.

Wheel/trackpad scrolling still works normally (the container is
`overflow: auto` — only the visual scrollbar is hidden). The virtualizer
functions as before.

**Trade-off:** We lose the native scrollbar's momentum/inertia physics
on the Scrubber itself. But wheel/trackpad scrolling retains native
physics (the browser handles it). Only click-to-position and drag are
custom — and those don't need momentum.

### 20. Scrubber drag is purely linear seeking, not fine-grained browsing

`scrubber-nonlinear-research.md` analysed two approaches for making drag
handle both fine browsing and fast seeking:

- **Approach A (position mapping, k=2 power curve):** Thumb stays under
  cursor. Dealbreaker: thumb snaps back on release because non-linear Y ≠
  linear(position/total).
- **Approach B (velocity-based delta accumulation):** No snap-back, but
  position races ahead of visual scroll (in-buffer browsing fails) OR
  can't reach distant positions (low gain).

After implementing and testing both, **we reverted to simple linear drag
with deferred seek.** The scrubber is a seeking tool: drag = teleport to
any position (thumb follows cursor linearly, one seek on pointer up).
Fine-grained browsing uses wheel/trackpad (native scroll physics, always
worked). This matches every real-world scrubber — Google Photos, Lightroom,
YouTube, Spotify — all use linear drag for seeking.

**Key improvement over the original linear drag:** No seeks fire during
drag. Only the thumb and tooltip move. One single seek on pointer up.
This eliminates the cascading seeks that caused "forever flashing."

**Trade-off:** 1px of drag ≈ 1,600 items on TEST, ≈ 11,000 on PROD.
You can't fine-browse via drag. But wheel/trackpad covers that.

### 21. Backward extend uses reverse `search_after`, not `from/size`

Kahuna's `gu-lazy-table` loads backward pages via `from/size` with a
computed offset. Kupua originally did the same, but `from/size` is
capped at `max_result_window` (101k on PROD, 10k local). After a deep
seek (e.g. scrubber drag to position 500k), backward scrolling silently
failed.

Kupua now uses **reverse `search_after`**: flip every sort field's
direction (asc↔desc), use `startCursor` as the `search_after` anchor,
fetch the page, then reverse the returned hits. This has no depth limit.

`reverseSortClause()` is exported from `es-adapter.ts`. The `searchAfter()`
DAL method accepts a `reverse: boolean` parameter. The reversal happens
inside the adapter — callers see hits in the correct (forward) order.

**Trade-off:** Reverse `search_after` requires `startCursor` to be valid.
After eviction (forward extend evicts from start, invalidating
`startCursor`), backward extend is blocked until the next seek or search
provides a fresh cursor. This is the same behaviour as forward extend
when `endCursor` is invalidated — consistent.

### 22. Sort-around-focus uses direct searchAfter, not generic seek

Kahuna doesn't have sort-around-focus — re-sorting always resets to the
top. Kupua implements the "Never Lost" pattern: on sort-only changes,
the initial search shows results immediately at position 0, then an
async background process finds the focused image's new position and
navigates to it.

The async flow is: fetch image by ID → get sort values via
`searchAfter({ids: imageId})` → `countBefore()` → if in buffer, focus;
if outside, **directly populate the buffer** using the image's exact sort
values as `searchAfter` cursors (forward + backward pages centered on the
image). This guarantees the image is in the resulting buffer.

The previous approach used generic `seek(offset)`, which for deep positions
(>10k) employed percentile estimation + `search_after`. Percentile
estimation is imprecise — the image could land outside the resulting
buffer. The new approach bypasses estimation entirely by using the
image's own sort values as cursors.

Status indicator ("Finding image…" / "Seeking…") appears in the
StatusBar. If anything fails (image not in results, network error,
abort), gracefully degrades to staying at the top.

**Trade-off:** There's a brief moment where the user sees results at
position 0 before the view jumps to the focused image's new position.
This is by design — showing stale data while computing is better than
blocking. Google Photos does the same (shows results, then animates to
the anchor). The alternative (blocking until position is found) would
freeze the UI for 100-300ms.

### 23. Backward extend scroll compensation via useLayoutEffect

When `extendBackward` prepends items to the buffer, the virtualizer count
grows but `scrollTop` doesn't change. The visible content shifts down —
the user suddenly sees different images. Without compensation, this
triggers another `extendBackward` (the shifted viewport still shows
near-start indices), creating a cascade of backward extends that causes
"flashing random pages."

Kupua tracks `_lastPrependCount` and `_prependGeneration` in the store.
Both ImageTable and ImageGrid watch these via `useLayoutEffect` and adjust
`scrollTop` by `prependCount * ROW_HEIGHT` (table) or
`ceil(prependCount / columns) * ROW_HEIGHT` (grid) before paint.

Kahuna's `gu-lazy-table` doesn't have this problem because it uses
`from/size` pagination where the virtualizer row count is always
`total` (not buffer length) — prepending data doesn't change the count.

**Trade-off:** `useLayoutEffect` blocks paint, adding a tiny synchronous
delay. In practice this is <1ms (a single scrollTop write). The
alternative (`useEffect`, after paint) would show one frame of content
shift — a visible flicker.

### 24. Scrubber sort label interpolates dates for out-of-buffer positions

During a scrubber drag, the thumb position maps to a global position that
may be far outside the loaded buffer. Kupua's `interpolateSortLabel()`
linearly extrapolates date values from the first and last buffer entries:

```
msPerPosition = (lastDate - firstDate) / (bufferLength - 1)
estimatedDate = firstDate + msPerPosition * (globalPosition - bufferOffset)
```

For keyword sorts, the nearest buffer edge value is shown (no
interpolation possible for text).

This differs from both kahuna (which doesn't have a scrubber) and from
the original kupua implementation (which clamped to buffer bounds,
showing a static date).

**Trade-off:** The extrapolated date is approximate — it assumes uniform
distribution of the sort field across the result set. In practice, upload
dates cluster around business hours and events, so the estimate may be
off by hours or days at the extremes. This is acceptable for scrubber
orientation (the user needs "am I in 2024 or 2020?", not "which hour?").
The position counter ("650,000 of 1,300,000") remains exact.

### 24a. Special multi-valued date ticks use approximate evidence coordinates

Last used and Added to collection sort each image by its maximum date, but the
current Elasticsearch mapping stores only arrays of usage or collection dates.
Kupua therefore computes the populated/null boundary from an exact root-parent
existence count while retaining the child/object date histogram as explicitly
approximate scrubber evidence.

Histogram positions are projected into the exact populated span for ticks and
`Approx.` labels. They are never used as exact deep-seek or position-map
anchors. This differs from ordinary scalar-date scrubber distributions, where
each document contributes once and bucket positions are ranks.

**Trade-off:** The null boundary and position counter are exact, but a populated
special-date tick or label can differ from the selected maximum-date rank. Exact
fine-grained coordinates require materialized root latest-date fields; the
current-schema exact filter-bank alternative was rejected on PROD performance.



### 25. Bounded hybrid availability and non-PIT expiry recovery

Direct ES retains its existing PIT recovery heuristic. Media-api recovery instead requires
HTTP 410 with `search-after-pit-expired`, then makes one further API attempt without the PIT.
It never infers expiry from an arbitrary 404. Fetch/body transport failures and unstructured
502/504 responses without `Retry-After` may make one additional call to the existing ES adapter.
Authentication, validation, throttling, 503, structured refusals, malformed JSON and unexpected
errors do not activate that fallback. There is no chained retry or automatic mode switch.

**Why:** Preserve existing hybrid prototype availability without routing around deliberate
server refusals. Explicit null PIT results clear active state and cannot be resurrected by
late page/coordinate commits; cancellation protects replacement searches. The initial page
still runs outside its parallel-opened PIT.

**Trade-off:** A successful non-PIT retry reads current index state, not the expired snapshot.
Other writers can change neighbours or positions. This is an accepted availability compromise,
not a promise of invisible drift, stronger snapshots, migration support or API-only readiness.

### 26. Sort-around-focus uses ratio preservation, not centre alignment

When the user changes sort order with a focused image, kupua's
sort-around-focus finds the image at its new position and scrolls to it.
TanStack Virtual's `scrollToIndex(idx, { align: "center" })` would be
the obvious choice — but it always places the item dead-centre,
regardless of where it was before the sort.

Kupua instead captures the focused item's **viewport ratio** (0 = top,
1 = bottom) before the sort change, and restores it after the image is
found at its new position. This is the same "Never Lost" ratio
preservation used for density switches.

**Implementation:** `sort-focus.ts` (same module-level bridge pattern as
`density-focus.ts`). The scroll-reset `useLayoutEffect` captures the
ratio at the sort-only skip point; the `sortAroundFocusGeneration`
effect consumes it. Falls back to `align: "start"` if no ratio was saved.

**Trade-off:** Centre alignment is predictable; ratio preservation can
place the item near the edge of the viewport if it was near the edge
before the sort. Edge clamping ensures the item is always visible.

### 27. Explicit focus mode — click-to-select with double-click-to-open

Kahuna uses single-click to open image detail (what kupua calls "phantom"
mode). There is no concept of a focused image in the grid — clicking
always navigates to detail.

Kupua adds a second interaction model: **explicit focus mode**. In this mode, single-click sets a visible focus ring on an image
without navigating. Double-click opens detail. Arrow keys move focus between
images. `Enter` and `f` operate on the focused image (open detail / fullscreen
preview). This enables keyboard-driven browsing and gives the position engine
an anchor for sort-around-focus, density-switch preservation, and
return-from-detail scroll restoration.

A `focusMode` preference (`"explicit"` or `"phantom"`) is stored in
`ui-prefs-store.ts` and exposed via a three-dot settings menu in the search
bar. On `pointer: coarse` devices (touch screens, iPads), the effective mode
is always phantom regardless of the stored preference — the settings menu
disables the explicit option with a "(touch device)" label. This matches
kahuna's behaviour on mobile, where double-tap to open would be friction.

**Trade-off:** Explicit mode changes the meaning of click for desktop users
who are used to kahuna's click-to-open. The three-dot menu lets them switch
back to phantom (kahuna-like) behaviour. The default was chosen as explicit
because the focus infrastructure (ring, keyboard nav, sort-around-focus)
provides significant value on desktop that kahuna lacks.

**Click-to-Open layout anchoring:** Kupua can remember an image identity after detail,
fullscreen or history even without a visible focus ring. Density switching, panel/width
reflow and thumbnail zoom use that hidden focus only while its source row is at least
partially visible below any sticky header; otherwise they use the ordinary viewport-centre
fallback (reflow/zoom still prefer an active selection). Explicit focus remains an offscreen
bookmark. This deliberately favours the current browsing neighbourhood over an invisible
bookmark, while preserving remembered identity for other transitions. Eligibility can change
at the viewport boundary; partial visibility counts. The [focus/position guide](00%20Architecture%20and%20philosophy/02-focus-and-position-preservation.md)
owns the policy, implemented by `isFocusEligibleForLayoutAnchor` in `src/lib/grid-scroll-anchor.ts`.

### 28. Additional Metadata aliases are available in multi-select

**What:** Both apps show configured Additional Metadata aliases in a collapsible
Additional Metadata section. Kahuna limits that section to a single image; Kupua
also reconciles configured alias values across a selection. Only aliases configured
for Additional Metadata are included, and empty alias fields remain hidden. Other
Additional Metadata fields follow their own per-field selection policies; see §29
for Suppliers reference.

**Why:** Reconciling alias values lets editors see shared and differing values across
a selection without requiring them to open each image individually.

**Trade-off:** The selection panel can show more rows than Kahuna. See the
[field registry](../../src/lib/field-registry.tsx) and
[field catalogue](<00 Architecture and philosophy/field-catalogue.md>) for the
current policies.

### 29. Selection multi-select diverges from Kahuna for `uploadInfo_filename` and `metadata_suppliersReference`

**What:** Kahuna shows `uploadInfo_filename` in multi-select when all
selected images share the same filename (`show-if-all-same` semantics).
Kupua suppresses both `uploadInfo_filename` and `metadata_suppliersReference`
unconditionally in multi-select (`multiSelectBehaviour: "always-suppress"`).

**Why:** Both are de-facto unique identifiers per image. Coincidental
matches across a selection are supplier error or noise, not editorially
useful signal. Showing them invites the user to read meaning into
matches that aren't meaningful.

**Trade-off:** A power user who deliberately curates a selection of
identically-named images won't see the filename in the panel. Acceptable
edge case; reversible if dogfooding asks for it.

---

### DPR-aware image sizing uses a two-tier step function, not raw `devicePixelRatio`

**What:** `detectDpr()` in `image-urls.ts` returns 1 for DPR ≤1.3 and 1.5 for
DPR >1.3. This multiplier is applied to the CSS pixel dimensions when requesting
images from imgproxy. Kahuna uses `screen.width × screen.height` directly (but
only in Firefox — Chrome/Safari/Edge get no DPR scaling at all).

**Why:** Full 2× DPR means 4× pixel count → ~2× file size → ~2× imgproxy
processing time. This would push the prefetch contention cliff from the rapid
tier (80ms/step) into moderate (500ms/step), undoing the prefetch pipeline's work.
1.5× is visually indistinguishable from 2× for photographic content. Kupua's
approach is actually more DPR-aware than kahuna for most browsers (where kahuna
sends no DPR scaling at all).

**Trade-off:** Images on 2× Retina are 0.75× physical pixels (1800/2400) instead
of 1:1. For a DAM management tool this is acceptable — text overlaid on images
would look soft, but kupua doesn't overlay text on images.

---

### Single output format for all source types (no JPEG fallback)

**What:** Kupua serves all images in AVIF (imgproxy default q63, speed 8)
regardless of the source format. PNGs and TIFFs with transparency are handled
by AVIF's native alpha channel support — no special-casing.

Kahuna detects the source format and serves PNG for transparent images and JPEG
for everything else (via the eelpie imgops fork / nginx).

**Why:** AVIF (and WebP, JXL) supports alpha channels natively. JPEG doesn't.
Kahuna's format-switching logic exists because it uses JPEG as the primary format,
which can't represent transparency. AVIF was chosen over WebP (9-15% smaller at
DPR 1.5×, embeds sRGB ICC profile for correct colour on all monitors/browsers)
and JXL (Chrome's JXL decoder is immature — 2-4× worse jank, client-side decode
too slow for rapid image traversal; revisit when jxl-rs lands in stable Chrome).
See `image-optimisation-research.md` for full format comparison data.

**Trade-off:** None meaningful. The only downside is if we ever needed JPEG output
for compatibility (e.g. downloading images for external use) — but that's a
different feature (export/download) not a display concern.

### Mobile DPR cap 2× (vs 1.5× desktop)

**What:** `detectDpr()` in `image-urls.ts` now uses a 3-tier step function:
standard displays → 1×, desktop HiDPI → 1.5×, mobile HiDPI → 2×. Mobile
detection uses `pointer: coarse` (same heuristic as `ui-prefs-store.ts`).

Kahuna uses full `screen.width × screen.height` (but only for Firefox).

**Why:** Phones support pinch-zoom up to 5× via `usePinchZoom`. At 1.5× DPR cap,
zooming past ~1.5× shows visible blur. 2× gives ~1.3× zoom headroom before
hitting native resolution. File size impact is moderate because phone screens
are small (e.g. iPhone 15: 393×852 CSS → ~786×1704 px, ~400KB AVIF vs ~226KB
at 1.5×).

**Trade-off:** ~1.8× larger files per image on mobile. Mitigated by prefetch
pipeline (next 4 images preloaded). On slow connections (3G), initial load
is noticeably slower; on 4G+, the difference is ~200ms per image.

---

## Selections (Phase S1)

### `all-same` / `all-empty` FieldReconciliation carry a `count` field

**What:** The architecture doc §3 typedef for `FieldReconciliation` does not
include a `count` field on `all-same` or `all-empty`. The implementation in
`src/lib/reconcile.ts` adds `count: number` to both variants.

**Why:** Incremental `reconcileAdd` needs to know how many images are in the
`all-same` bucket to compute the correct `valueCount` when a new distinct
value transitions the field to `mixed`. Without `count`, the resulting
`valueCount` would be wrong (off by however many images had the agreed value).
Removing it would require `mixed` to store a full histogram instead of just
top-3 samples, which costs more memory and defeats the purpose of incremental
reconciliation.

**Trade-off:** Marginally larger reconciliation state (~4 bytes per field per
view). No user-visible impact.



---

## Selections (Phase S5) -- Touch gestures

### Drag-select (Google Photos style) after long-press

**What:** After a long-press commits, dragging selects the range origin→finger; dragging back
releases what this drag added, and starting on a selected image erases. Near-edge dragging
auto-scrolls. Kahuna has no touch range gesture.

**How:** `touch-action` is decided at `pointerdown`, so pointer events are cancelled once the
browser starts scrolling. `useLongPress` therefore uses touch events: after commit it attaches a
non-passive `touchmove` on the touch target (which survives virtualization detaching it) and
calls `preventDefault`, so the page stops scrolling only for that gesture. Scrolling outside a
committed drag is unaffected.

**Trade-off:** Relies on touch events rather than Pointer Events, and on the target node staying
alive while detached. Ranges through never-loaded results are completed on release by the range
walk, so live feedback covers only loaded images.

---

## Selections (Phase S6) -- Persistence policy

### Selections clear on most navigation, gated by a flag (default off)

**What:** The original architecture (§1 of `05-selections.md`) framed selection
as "persists across sort, search, and reload" -- shopping-cart semantics. S6
flipped the default: selections now clear on any new search (query, filter,
saved-search, URL paste, ticker click, browser back/forward) and on the Home
logo. They survive sort, reload, image detail open/close, density toggle, and
tier-mode change. The full survival matrix is in §4 of the architecture doc.

The behaviour is gated by `SELECTIONS_PERSIST_ACROSS_NAVIGATION` in
`constants/tuning.ts` (default `false`). Flipping to `true` restores the
original "survives everything" behaviour as a one-line escape hatch.

**Why:** Dogfooding through S4/S5 with the original "survives everything"
behaviour clarified two things: (1) the shopping-cart mental model is the
right fit for a future **Clipboard** component (a durable cart in My Places,
separate from the active selection), not for the selection set itself; (2)
the drift UI required to communicate cross-search persistence (`12 selected
· 8 in view`) is non-trivial UX work that pays off only under the cart model.
Until Clipboard ships and genuinely needs durable persistence, defaulting to
clear-on-navigation matches user expectations from every other DAM tool and
leaves selection ephemeral.

The drift counter, `inViewCount` selector, and "Show only selected" filter
(§9 of the architecture doc) are deferred until either the flag is flipped
or Clipboard arrives. The architecture doc retains the design so the
implementation is straightforward when needed.

**Trade-off:** Users who want long-running selections across multiple searches
lose that workflow in v1. Mitigation: the flag flip is one line in
`tuning.ts`; the underlying machinery (persist middleware, hydrate, metadata
cache, reconciliation across out-of-view items) all still works. When
Clipboard ships the flag becomes obsolete and is removed.

**What:** Grid cells have `draggable="true"` on fine-pointer (desktop) devices only.
The `IS_COARSE_POINTER` constant (computed once at module load from
`window.matchMedia("(pointer: coarse)").matches`) gates the attribute.
On coarse-pointer (touch) devices the attribute is absent.

**Why:** On Android Chrome, `draggable="true"` causes the browser to intercept a
long-press as an HTML5 drag gesture, firing `pointercancel` on our `useLongPress`
hook and killing the selection-mode entry gesture. There is no API to have both
`draggable` and long-press on the same element on mobile without a native app's
gesture disambiguation layer. Google Photos solves this in a native app. Kupua
is a web app.

**Trade-off:** Users on touch devices cannot drag individual cells to collection
panels (there are no collection drop targets in Kupua's mobile layout yet anyway).
Desktop drag-to-collection works as expected.

---

### `draggable` is desktop-only (fine pointer); suppressed on coarse pointer

**What:** Grid cells have `draggable="true"` on fine-pointer (desktop) devices only.
The `IS_COARSE_POINTER` constant (computed once at module load from
`window.matchMedia("(pointer: coarse)").matches`) gates the attribute.
On coarse-pointer (touch) devices the attribute is absent.

**Why:** On Android Chrome, `draggable="true"` causes the browser to intercept a
long-press as an HTML5 drag gesture, firing `pointercancel` on our `useLongPress`
hook and killing the selection-mode entry gesture. There is no API to have both
`draggable` and long-press on the same element on mobile without a native app's
gesture disambiguation layer. Google Photos solves this in a native app. Kupua
is a web app.

**Trade-off:** Users on touch devices cannot drag individual cells to collection
panels (there are no collection drop targets in Kupua's mobile layout yet anyway).
Desktop drag-to-collection works as expected.

---

### Two parallel data adapters (ElasticsearchDataSource + GridApiDataSource)

**Historical rationale, not current routing:** API migration is now owned by the
[build plan](03%20Ce%20n'est%20pas%20une%20pipe%20dream/api-build/api-build-00-plan.md).
The unused legacy reader/allocation was retired on 8 October 2026; the live selected
DAL is ApiDataSource or direct ES. Shared HATEOAS helpers/types/errors remain reserved.
See the [current adapter reference](00%20Architecture%20and%20philosophy/component-detail.md#grid-api-adapter-dalgrid-api-dalgrid-api-search-adapterts).
The original hybrid rationale below is retained as history, not a requirement to
restore that class or a grant to implement writes/delivery.

**What (at the time):** Kupua has two coexisting data adapters:
- `dal/es-adapter.ts` — all search-shape flows (scroll, `search_after`, PIT, aggregations, position maps, scrubber, range selection)
- `dal/grid-api/grid-api-adapter.ts` — media-api HATEOAS surface (image detail, Phase B+ satellite reads, Phase C+ writes)

**Why:** media-api has 9 hard capability gaps against kupua's pagination architecture (`search_after`, PIT, composite aggs, percentile aggs, `_source` shaping, `countBefore`, `getIdRange`, reverse sort, two-phase null-zone seek). Migrating search to media-api would require Scala changes equivalent to reimplementing kupua's entire scroll system — months of work with no user benefit. The hybrid is permanent, not a transitional scaffold.

**Merge direction (permanent rule):** ES baseline → API overwrite. ES-sourced fields are the standalone-mode floor (kupua works without Grid). API enrichment overwrites server-computed fields (`cost`, `valid`, `persisted`, `actions`, etc.) when reachable. Never the inverse.

**Trade-off:** Two adapters to maintain. The decision matrix is documented in `dal/grid-api/README.md` and `integration-workplan-bread-and-butter.md §"Architectural rule"`.

Reference: `integration-workplan-bread-and-butter.md`, `enrichment-strategy.md`.

---

### syndicationStatus display matches Kahuna's `Image.scala`, not `SyndicationFilter.scala`

**What:** Kupua computes `syndicationStatus` client-side for display (badges, info panel) using
the simpler `Image.scala#syndicationStatus` logic — existence-based allow-syndication lease
check, no `syndicationRights.published <= now` gate, no `syndicatableCategory` (photographer
category) gate. The ES search filter (`?syndicationStatus=review`) DOES apply those gates,
mirroring `SyndicationFilter.scala`.

**Why this is a "deviation worth recording" even though we match Kahuna:** Kahuna has the same
display/filter mismatch and it is arguably a bug — an image can show a "queued" or "review"
badge during normal browsing but be absent from the equivalent filter results. We considered
"fixing" this in kupua by applying the stricter filter logic to display too. We chose not to:

- An aggregation against PROD (9.8M docs, 16 May 2026) found **2 docs** with
  `syndicationRights.published > now`. The "fix" would cost a per-render date compare on every
  image in the grid hot path to handle a case that essentially does not occur.
- The `syndicatableCategory` gate would suppress "review" badges on non-photographer images
  with rights data. Same near-zero benefit, same render cost, plus surprising UX (badge
  disappears for images that clearly have syndication rights).
- Matching Kahuna means editors retrained on kupua see identical badge behaviour. Zero
  retraining surface; any divergence here would be confusing without being useful.

A future agent looking at the display code may notice it doesn't match the filter and try to
"correct" it. Don't. The asymmetry is intentional and matches Kahuna.

**The one place we DO depart from Kahuna's display:** date-based `isLeaseActive()` (see
07-syndication-and-leases.md §4.1). That fixes a genuine staleness bug — expired
deny-syndication leases remain in the ES array and Kahuna shows them as "blocked" forever.
We compute active from `startDate`/`endDate` instead. Negligible perf cost (sub-ms per page),
real correctness win.

Reference: `00 Architecture and philosophy/07-syndication-and-leases.md` §3.2.1, §4.1, §6.

---

### `syndicationStatus=review` filter uses date-range (not Painless) for expired deny-syndication

**What:** The "review" search filter (`?syndicationStatus=review`) must exclude images that
have an *active* deny-syndication lease. In `SyndicationFilter.scala`, when
`useRuntimeFieldsToFixSyndicationReviewQueueQuery` is enabled, an additional Painless runtime
field (`hasActiveDenySyndicationLease`) is computed at query time to walk the lease array and
check `endDate > now` on each entry — correctly handling de-correlated lease data in the
non-nested `leases.leases` array.

Kupua uses a date-range filter on `leases.leases.endDate` instead: the `must_not` clause is
`hasDenyLease AND (endDate absent OR endDate >= now)`.

**Why:** Painless scripts require server-side configuration and cannot be deployed from a
pure frontend. The date-range approach has a theoretical de-correlation flaw for images with
multiple leases of different types: ES flattens non-nested arrays so `access` and `endDate`
values from different leases are indexed separately, meaning the query can check the wrong
lease's dates. In practice this is not a problem: `MediaLeaseController.scala:57-67` enforces
at most one `deny-syndication` lease per image (new leases replace existing ones). The
de-correlation scenario requires two simultaneous deny-syndication leases, which cannot occur.

Reference: `SyndicationFilter.scala`, `07-syndication-and-leases.md` §4.2, §5.

---

### `syndicationStartDate` is null (no PROD cutoff) in the current config

**What:** The "review" filter in media-api also gates by `uploadTime >= syndicationStartDate`
when running in PROD (via `MediaApiConfig.syndication.start`). Kupua exposes this as
`gridConfig.syndicationStartDate` in `src/lib/grid-config.ts`, currently set to `null` (no
cutoff). `buildSyndicationStatusFilter("review")` accepts the start date as a parameter,
defaulting to `gridConfig.syndicationStartDate`, so the PROD behaviour can be restored by
setting the property.

**Why null now:** The `syndication.start` config value is a runtime secret stored in AWS SSM
— it is not in the public repo. Setting it to `null` means the filter returns the same result
as the Scala code's `case _ => rightsAcquiredNoLeaseFilter` (non-PROD path). For TEST
verification this is correct: TEST is not PROD, so no date gate is expected.

**To enable for PROD:** Set `syndicationStartDate` in `grid-config.ts` to the ISO date string
from the `syndication.start` SSM parameter. Do NOT commit the actual value to the public repo.
When runtime config is added to kupua (future phase), this should move there.

Reference: `MediaApiConfig.scala`, `SyndicationFilter.scala`, `07-syndication-and-leases.md` §4.2.

---

### Lease panel display — sorting, pending state, and multi-image summary

**What (single image):** Kupua sorts leases in a deliberate order instead of showing them in
raw ES insertion order. Sort priority: use before syndication → deny before allow → active
then pending then expired → creation date within each sub-group. Pending leases (start date
in the future) are shown at full opacity with "(pending)" appended to the label and "Starts
in X" displayed. Expired leases are dimmed. Kahuna shows all leases in insertion order with
no sorting, no pending/expired distinction beyond a binary "active" flag, and groups them
only as "active" (full opacity) or "inactive" (dimmed).

**What (single image — date precision):** Kupua uses sub-day precision for relative dates:
"Starts in 3 hours", "Expires in 45 minutes", matching `moment.fromNow()` granularity.
Kahuna uses `moment.fromNow()` directly; kupua reimplements without moment.js dependency.

**What (single image — tooltips):** Kupua tooltips include the relevant temporal event as
an absolute date ("expires at: 18 May 2026, 18:12") in addition to Kahuna's "leased by" /
"leased at" lines. This gives users the exact timestamp behind the relative wording.

**What (single image — start date suppression):** For active leases, the past start date is
not shown (noise — the user only cares about expiry). Kahuna shows "Started X ago" for all
leases with a start date regardless of state.

**What (multi image):** Kupua shows per-type active and pending counts with ALL/SOME
indicators (●/◐), coloured left borders matching single-image cards, and "All images" (bold)
vs "N of M" display. Order mirrors single-image sort. Expired leases collapse to a single
footnote ("X images with expired leases"). Kahuna shows only "{n} current leases + {m}
inactive leases" for multi-image — no per-type breakdown, no pending distinction, no ALL/SOME
signal. This is functionally useless for editors deciding whether to bulk-add leases.

**What (multi image — twitch prevention):** Total for ALL/SOME comparison is derived from
images actually in the metadata cache (not `selectedIds.size`), so adding a new image to the
selection doesn't briefly flash "49 of 50" before the new image's metadata loads.

**Why:** Leases are action-critical information — editors need to know at a glance what
restrictions exist before adding/removing them. Insertion order provides no useful signal.
The pending/active/expired trichotomy reflects genuine user-facing difference: "affects me
now" vs "coming soon, don't duplicate" vs "historical record". Kahuna's flat "inactive"
conflates pending (actionable) with expired (ignorable).

**Trade-off:** Sort is computed on every render (`[...leases].sort(...)`) — negligible for
typical lease counts (1–5 per image). Multi-image iterates the full metadata cache on each
render — acceptable for up to 5k images (Set iteration + date comparisons, no allocations
beyond the counter objects).

Reference: `ImageMetadata.tsx` (single), `MultiImageMetadata.tsx` (multi),
`kahuna/public/js/leases/leases.{html,js}`.

---

### Leases panel — date-based active detection, not ES snapshot (SY-5)

**What:** Kupua determines whether a lease is currently active from `startDate` and `endDate`
via `isLeaseActive()` rather than trusting the `active` field stored in the ES document.
This applies to: the active/pending/expired three-state sort in the panel, the active-count
fallback (`leasesSummary` absent), the validity banner `shouldOverride` signal in
`validity-map.ts`, and the deny-syndication warning in `ImageMetadata.tsx`.

**Why:** The `active` field is set by thrall at index time and can become stale. An expired
`allow-use` lease still shows `active: "true"` until the image is re-indexed. Trusting it
means the validity banner stays teal ("leased override") and the cost `shouldOverride` flag
stays true long after the lease has actually expired — editors see an incorrect "this image
is leased" state with no way to detect the discrepancy. Date-based computation costs one
integer comparison per lease (negligible) and is always correct regardless of thrall lag.

This is the same fix applied to `calculateSyndicationStatus` in SY-2 (deny-syndication
banner) and to the validity map in the SY-5 follow-up review. All three call sites now use
`isLeaseActive()`. See `07-syndication-and-leases.md` §3.2.1 for the staleness mechanics.

**Trade-off:** Sub-ms per render; no meaningful cost. The `active` field is still carried
through the ES `Lease` type and still appears on the wire — we just don't act on it.
A future agent may notice the field and try to "simplify" back to `active === "true"` checks.
Don't — the date-based path is both cheaper and more correct.

Reference: `calculate-syndication-status.ts` (`isLeaseActive`), `validity-map.ts`,
`ImageMetadata.tsx`, `07-syndication-and-leases.md` §3.2.1, §4.1.

### Custom horizontal swipe gesture in fullscreen (Chrome workaround)

**What:** `usePinchZoom` implements custom two-finger horizontal swipe detection
that calls `history.back()` / `history.forward()` when in fullscreen and not
zoomed in. This replaces the browser's native swipe-to-navigate gesture, which
Chrome disables when the Fullscreen API is active.

**Why:** Chrome completely blocks its native swipe-to-navigate gesture when a
page uses the Fullscreen API. The wheel events ARE
delivered to the page — Chrome just refuses to interpret them as navigation.
Diagnostic testing confirmed this: disabling ALL wheel handlers still didn't
restore the gesture. Firefox is unaffected because it uses OS-level gesture
detection that operates regardless of Fullscreen API state. There is no CSS or
JS workaround to re-enable Chrome's native gesture in fullscreen mode.

**Implementation:** Accumulates `deltaX` over a 300ms sliding window. Fires
navigation when `|cumX| > 200px` and horizontal-dominant (`|cumX| > |cumY| × 2`).
Swipe state resets on zoom transition (so swiping works immediately after
pinch-to-unzoom) and ignores pure-vertical inertia events (`deltaX !== 0` guard).

**Trade-off:** The existing image-level recognizer also runs on Firefox, where custom
and native navigation can overlap; duplicate Back calls are not generally harmless
when several history entries exist.
The custom gesture fires even if the user has disabled
OS/browser swipe navigation in system preferences — this is arguably a feature
(consistent behaviour regardless of OS settings) but may surprise users who
deliberately disabled swipe navigation.

Reference: `usePinchZoom.ts` (`onWheel` handler, swipe state variables).

### Chrome scroll-latch on grid — no deviation, options rejected

**Context:** Chromium has a long-standing cross-axis scroll-latch bug
([upstream issue 40717572](https://issues.chromium.org/issues/40717572),
open P2, no proposal in flight). A horizontal-leaning wheel gesture over our
image grid escapes the grid and latches the viewport; subsequent vertical
delta in the same gesture is delivered to the viewport (which has nothing to
scroll) and the grid appears frozen until the user starts a new gesture. Full
mechanism with Chromium source citations is in
`exploration/docs/zz Archive/chromium-scroll-latch-issue/`.

**Current state:** the grid scroll container uses the conventional
`overflow-y: auto; overflow-x: hidden; overscroll-y-contain` — no deviation
from library defaults. The latch bug is unfixed; we accept it.

**Options considered and rejected (so this isn't re-tried blindly):**

1. **`overscroll-behavior: contain`** on the container — tried in
   `a4fa028e6`, reverted. Did kill the latch but also disables horizontal
   swipe history navigation (documented MDN behaviour). Net regression.
2. **`overflow-x: clip`** instead of `hidden` — tried in `8d021c4d2`,
   reverted. No effect on the latch: `SingleAxisScrollContainers` is a Blink
   runtime feature that is off by default in shipping Chromium, so
   mixed-axis `overflow-x: clip` is rewritten to `hidden` before populating
   cc scroll-node flags (see `style_resolver_test.cc:727`). Even with the
   feature on, zero horizontal scroll range still kills `CanConsumeDelta`
   for the x axis, so the chain walk escapes either way. The earlier
   ImageDetail success (`6ab3d72f2`) that motivated this swap remains
   unexplained by current evidence.
3. **1px horizontal scroll range hack** — would force the grid to win
   `CanConsumeDelta`. Visibly twitches by 1px on every horizontal-leaning
   gesture (i.e. on every gesture that currently triggers the bug). Ugly.
   Didn't pursue.
4. **`overscroll-behavior-x: contain` only** — tested empirically
   28 May 2026 on a throwaway branch. Fixes the latch but breaks horizontal
   swipe history navigation over the grid (history nav still works over
   app chrome, just not when the cursor is over the grid). Same trade-off
   as full `contain`, just narrower in scope. Rejected.
5. **JS wheel interception** — the VS Code-style fix
   ([`scrollableElement.ts` `scrollPredominantAxis`](https://github.com/microsoft/vscode/blob/main/src/vs/base/browser/ui/scrollbar/scrollableElement.ts),
   [PR #70047](https://github.com/microsoft/vscode/pull/70047), shipped
   Feb 2020, default on). Non-passive `wheel` listener zeroes the
   smaller-magnitude axis and `preventDefault`s, so cc never runs
   `FindNodeToLatch`. Six years in production in VS Code. Trade-off:
   moves grid scroll from compositor thread to main thread (jank risk
   if main thread is busy). Only known viable fix; not yet prototyped
   in kupua.

Reference: `ImageGrid.tsx` (scroll container className), commit
`a4fa028e6`-amends lineage.

### 31. Parsed default hiding and direct-mode grammar limits

API mode forwards original q and lets media-api's parser add deleted/replaced
defaults. Direct mode parses once, derives intent from actual fields before grouping,
and adds only unmentioned defaults. Deleted intent is case-insensitive; replaced status
retains the server's case-sensitive check. Negative usage clauses independently exclude
images, while positive usage clauses retain same-record correlation.

**Intentional retained difference:** direct mode uses the editor's `@guardian/cql`
grammar, which treats single quotes literally. Main's parser accepts them as quoting.
The operator defers a parser compatibility rewrite; KUP-011 in the backlog owns that
residual. This is not a claim of malformed-input or whole-grammar parity.

**Trade-off:** no second parser or raw-string quote repair is introduced. Main-search
defaults are separate from predicate-only ticker parsing, and default exclusions retain
their existing Elasticsearch cost shape.

### 32. `searchAfter` strips dropped fields before `Image` validation (media-api)

**What:** The kupua-facing `searchAfter` endpoint in `ElasticSearch.scala` omits the
heavy `fileMetadata` / `embedding` / `originalMetadata` fields from the `_source`
projection (`searchAfterDropFields`) but adds back the specific alias leaf paths from
`config.fieldAliasConfigs` (e.g. `fileMetadata.icc.Profile Description`). The returned
source therefore contains a *partial* `fileMetadata` object, which `Image`'s reader
cannot parse — its `iptc`/`exif`/`exifSub`/`xmp` sub-maps are required, not nullable, so
`readNullable[FileMetadata]` fails on a present-but-incomplete object and every hit
returns `JsError` (empty grid). A search-after-only resolver, `resolveSearchAfterHit`,
strips every dropped top-level field from a copy of the source before `validate[Image]`
(absent → `FileMetadata()` default, which the reader tolerates), while keeping the FULL
source in the `SourceWrapper` so `ImageResponse.extractAliasFieldValues` can still read
the alias leaves from the raw JSON.

**Why:** It decouples the two concerns the partial object conflates — what `Image` needs
to parse (no partial `fileMetadata`) vs. what alias extraction needs (the raw leaves).
The alternative (reinstating the whole `fileMetadata` blob whenever an alias touches it)
more than doubled per-scroll latency by pulling the full EXIF/XMP/ICC/IPTC payload on
every page.

**Scope / production safety:** Confined to `searchAfter`. The shared `resolveHit` /
`mapImageFrom` used by production `imageSearch` and the other search paths are
deliberately left untouched — `resolveSearchAfterHit` is a separate method so the strip
cannot leak into production. No `common-lib` change. The same payload-slimming pattern
*could* be applied to the production search path (it still fetches the full `_source`)
but is intentionally not attempted: that path has many more consumers (kahuna, public
API, `?include=fileMetadata` callers) and the risk/benefit doesn't justify it.

**Trade-off:** `instance.fileMetadata` is the empty default for search-after results.
The only reachable reader of the parsed field is `fileMetadataEntity`, gated on
`?include=fileMetadata`, which kupua never sends on this endpoint. A tiny per-hit JSON
transform replaces carrying the full `fileMetadata` blob on every scroll page.

Reference: `media-api/app/lib/elasticsearch/ElasticSearch.scala` (`resolveSearchAfterHit`,
`searchAfter` projection), `phase-3-d3-searchafter-fileMetadata-aliases-companion-workplan.md`.

### 33. `seekToEnd` and null-zone stripping run in opposite order in media-api vs kupua TS (benign)

**What:** Both `searchAfter` implementations apply two transforms to the head of the sort
clause — `seekToEnd` (sets `missing: "_first"` on the primary sort field) and null-zone
handling (strips the primary field when the cursor's leading value is null). They apply
them in opposite order:
- **kupua TS** (`es-adapter.ts` `_searchAfterImpl`): strips the primary field first
  (null-zone), then applies `missing: "_first"` to the new clause head (`uploadTime`).
- **media-api Scala** (`ElasticSearch.searchAfter`): applies `missing: "_first"` to the
  primary field first, then strips the primary field.

**Why it doesn't matter (today):** `missing: "_first"` only affects a field that can
actually be absent. In the null zone the only absent field is the primary (stripped in
both), and the surviving tiebreakers (`uploadTime`, `id`) are never null. So the modifier
lands on something it cannot affect in both implementations — identical query, identical
results. The divergence is in *how* they reach a no-op, not in observable behaviour.

**Not a deliberate design choice** — it's an artefact of where each codebase runs null-zone
detection (TS detects at the top of the method; Scala strips after the `seekToEnd` step).
Neither order is "more correct" given the no-op.

**Why not fixed:** the `seekToEnd` + null-zone code is the most intricate logic in the
method; reordering it to align would touch high-risk code for zero current benefit. It only
stops being a no-op if a future sort uses a *secondary* field that can be null AND
`seekToEnd` AND a null-zone cursor co-occur — a three-way combination that does not exist
and is not planned. If kupua's direct-ES path is ever retired, the divergence disappears
entirely (only the Scala remains). Guarded by the `seekToEnd + null-zone` integration test
in `ElasticSearchTest.scala`.

Reference: `media-api/app/lib/elasticsearch/ElasticSearch.scala` (`searchAfter`),
`kupua/src/dal/es-adapter.ts` (`_searchAfterImpl`).

### 34. POST and legacy GET retain different omitted-query contracts

**What:** `SearchParamsBody` reuses main's `Parser.runResult` for parsed defaults and
structured malformed-query rejection. There is no longer a POST-only composition
algorithm. POST absent q is parsed as empty; legacy GET omitted q retains its existing
distinct behavior. Kupua sends explicit empty q when its query is absent, including AI.

**Trade-off:** shared parsing does not mean identical omitted-input contracts. Existing
GET callers keep their behavior; query-default alignment does not broaden request-field
validation or replace server authorization.

### 35. Media-api AI search sends its text as a separate `aiQuery` (U9-A/B, 27 September 2026)

**What:** In API mode Kupua calls `GET /images?useAISearch=true` with the AI text in a separate
`aiQuery` parameter. Every `q` condition, including bare words and phrases, is a hard filter;
`similar:` in `q` is refused (422) and treated as quiet empty absence. Kahuna sends one `q` whose
free text becomes the ranking text. Without `aiQuery`, media-api behaves exactly as before.

**Why:** Kupua already keeps AI text and CQL filters in separate inputs and URL parameters.
Folding the filter text into the ranking would change Kupua's existing AI semantics; the
additive parameter preserves both apps.

**Trade-off:** the same visible words rank differently in Kahuna and Kupua text AI. Kupua's
separate More Like This action uses Kahuna's existing `similar:` request without `aiQuery`.
If users add bare text, Kupua shows empty results and explains the limitation instead of
sending a request that Kahuna would surface as a 422. Unlike U9-C, this does not make bare
text a hard filter or add a per-image availability signal. See the
[AI workplan](ai-search-catching-up-workplan.md) sections 3, 5 and 12.

### 36. Deployed TEST measurement calls media-api directly (U8/M2a, 29 September 2026)

**What:** `--use-deployed-media-api` selects one allowlisted absolute TEST media-api origin and
sends credentialed browser reads there. Every other mode remains pinned to relative `/api`.
Local `/s3` and `/imgproxy` delivery is retained.

**Why:** Browser cookie scope prevents a local-origin Vite proxy request from carrying the
TEST-domain Panda credential, while TEST CORS permits a direct request from Kupua's local origin.
The direct path was required to measure the deployed API before U7.

**Trade-off:** Direct requests bypass Vite's Grid API write guard. Kupua implements reads only,
but trusted TEST CORS plus server permissions is not a transport-enforced read-only boundary.
This is an operator-only TEST measurement mode, not the permanent ingress architecture and not
authorization for CODE/PROD use.

