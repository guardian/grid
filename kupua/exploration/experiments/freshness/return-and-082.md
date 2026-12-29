# Returning to Detail and checking the lease-edit block

29 December 2026. This follows the [earlier tab-return experiment](tab-return.md) and [disposable Grid check](disposable-grid.md). The hosted lease checks used Chrome against operator-confirmed disposable Grid (loopback host, Docker Elasticsearch); the served bundle's commit was not independently identified. The return, session-loss and draft probes used a separate in-memory fixture. The link follow-up used TEST read-only with operator approval. No production checks.

The table and the notes under it were observed **before the tab-return fix**. The probes now witness the new behaviour: see [After the fix](#after-the-fix).

| Question | Observed | Limits | Design implication |
| --- | --- | --- | --- |
| A. Can a later lease change block this tab after it saves or removes a lease? | In both hosted journeys below, the new lease set showed on warm reopen without reload; Description and Allow syndication then saved. | Two tabs, **same account**, one image, settled writes. Not a second-user or permission test. | Close KUP-082 as not reproduced for ordinary settled, timestamped changes. Keep the shared freshness rule unless there is evidence of a real failure. |
| B1. What signals a native return? | All three stock Chrome tab switches emitted blur, `hidden` and `visible`. On return, focus came before `visible` once and after it twice. Minimize/restore gave blur while visible → `hidden` → focus while hidden → `visible`. | Fully covering Chrome with another app and using two monitors were not measured. | Use a real hidden → visible return after a meaningful absence, not focus alone. |
| B2–B3. What does Detail request on return? | In the fixture, initial order was search-after POST → count POST → session GET → image by-ID GET. The probe waited for the open by-ID response to be published before switching away and changing the image. Through 1.2 seconds after tab return or restore, only count was observed, with no by-ID or grouped image read. Detail stayed stale. Hosted Tab A also stayed stale before warm reopen. | The return window is not a long-term trace and does not establish what triggered count. | If approved, reuse the Detail refresh for one read of the current image per qualifying return. No polling or Selection expansion. |
| B2. Does session checking run first? | With only the fixture session endpoint returning 419 and image endpoints still available, return produced only count, no session check or notice. An explicit browser 419 with a simulated prior silent sign-in failure showed the notice. On return with loss already known, session was requested before count; the notice remained. | This did not exercise a refused Detail GET. The fixture separates session and image responses. | Don't assume an automatic session preflight. Use the existing recovery path for refusals; don't add retry or reload loops. |
| B4. Does publishing a new Detail image preserve drafts? | Actual app publication showed a changed Title. Draft value, focus and text selection survived in six cases: Description, keyword, person, label, Location City and rights Creator. Nonzero scroll offsets survived in the Description text box and the panel while editing keywords. | Lease notes were unmeasured: the fixture's lease Access control could not be located. Permission and structural changes were not tested. | Preserve drafts during a refresh. Don't infer that all editors, permission changes or structural changes are safe. |
| C. Did hosted Grid exercise real full-picture expiry? | The disposable Grid returned identical optimised links on two immediate reads; its full picture used an imgproxy size variant with no visible expiry marker. On TEST, an older Kupua build opened a search result 12 seconds after its signed imgops source link expired. The full picture emitted an error, Detail stayed on the 256 px thumbnail, and no by-ID read was observed. | TEST reproduced the old bug, not the fix. One image, actual expiry rather than a fixed 30-minute wait. The signed raw source on the disposable Grid was not the link Detail used. | Verify recovery on a build containing the fix with signed imgops delivery. This can follow session 2; it isn't a gate for the tab-return change. |
| D. Does a title change reset a drawn crop? | Granting Crop opened the editor, but the attempted drag didn't change the initial frame. | No drawn-frame witness; no reset was demonstrated. | Defer a return refresh during an active crop; don't fix the crop canvas on this evidence. |
| E. Was the held-burst scroll jump a race or a real jump? | Optional under-load repeat not run. | No new evidence either way. | Keep it separate; no scroll fix follows from this investigation. |

**Verification.** The [stock Chrome return](tab-return.probe.ts) and [Detail publication](detail-publication.probe.ts) probes ran together: 7 passed, 2 skipped (32.8 s). `npm --prefix kupua test -- src/lib/session-renewal.test.ts src/lib/image-recheck.test.ts` passed 41 tests (2.25 s).

**Refused image GET: source and unit coverage, not a native expiry reproduction.** [`recheckOnReturn`](../../../src/lib/session-renewal.ts#L171) checks a session on return only in the sign-in-needed or reload state. For a credentialed image GET that gets 401 or 419, the [session wrapper](../../../src/lib/session-renewal.ts#L253) attempts renewal once and resends once if restored. Otherwise it returns the refusal without holding the GET for interactive sign-in. The [adapter](../../../src/dal/grid-api-search-adapter.ts#L185) reports it as refused, not empty, and recheck does not publish a fresh image.

**Crop risk, from source only.** [`CropEditor`](../../../src/components/crop/CropEditor.tsx) supplies the title as `alt`; [`CropCanvas`](../../../src/components/crop/CropCanvas.tsx#L368) rebuilds when `alt` changes. A frame reset is a source-supported risk, not an observed result. Defer the crop fix.

## After the fix

**Real tab switches.** The [stock Chrome probe](tab-return.probe.ts), using the fixture, saw one by-ID read after about 11 seconds away, on tab switch and on minimize/restore, and none after 2 seconds. An unsaved Description kept its text and focus, and the read followed Cancel. One read followed sign-in recovery. The fixture cannot refuse an image read.

**Real windows.** A return also counts when the window loses focus and gets it back, because a visible window beside another never turns `hidden` (compare B1). The same probe passed twice in a row with two stock Chrome windows, about 10.7 seconds away:

| Journey | By-ID reads on return |
| --- | --- |
| Side by side, app tab visible throughout | 1 |
| The same, 2 seconds away | 0 |
| App window fully covered by the other; Chrome reports `hidden` | 1 |
| Unsaved Description | 0, then 1 after Cancel; draft, focus and selection kept |
| Results panel, returning click on another result | 1 for that image, none for the previous one |

The click is sent through DevTools; the probe activates the window first if a click alone does not focus it. Uncovering the window without focusing it could not be observed. Other apps, two monitors, partial cover and waking from sleep were not measured. The tab, minimise and sign-in cases passed in the same runs.

**Disposable local Grid, hosted bundle.** This browser never really hides tabs, so visibility events were **sent by script**, with real waits. Detail Description and lease changes, Crop becoming unavailable, a quick flick, a draft, a label save, an open crop, the focused image in the results panel, and a linked image outside the results were checked. Each qualifying return made one read and showed it about 0.6 seconds later; the quick flick made none. Tracked pictures were not downloaded again. Same account.

**Publication while something is open.** The [publication probe](detail-publication.probe.ts) publishes a changed image directly; it does not leave the tab.

| Open at the time | Observed |
| --- | --- |
| New-lease form, notes typed, another lease arrives | Notes, focus, text selection, Access and Save stayed; the new lease showed. |
| Description draft, permission withdrawn | Draft, focus and selection stayed; Save was disabled. |
| New-lease form on an image with no leases, permission withdrawn | The form disappeared. Restoring permission brought back the text, without focus or selection. With an existing lease, the form stayed and Save was disabled. |
| Armed lease delete | Stayed armed and focused, in the same place. |
| Zoomed fullscreen picture | Zoom and link stayed; no picture request. |

The crop frame is skipped in this probe.

## KUP-082: same-account journeys on disposable Grid

Independent `GET /images/{id}` reads on the same image confirmed the lease projection. Times below are the returned lease timestamps, local offset `+01:00`. The second tab used the **same authenticated account**. A clean Chrome context redirected to Google; no second account was available. Grid's synthetic e2e accounts need a separate local-auth stack, not this operator's stack.

| Step | What by-ID and the UI showed |
| --- | --- |
| Timestamp check | Initially empty with no lease timestamp. Add Allow use (`05:37:46.314`), add Deny use (`05:38:13.515`), remove Allow use (`05:38:57.860`), remove the last lease (`05:39:07.095`). The resulting empty set **did** have a new timestamp. |
| A saves, then B replaces all | A added Allow use (`05:40:21.024`). B replaced the set with Deny syndication (`202`; by-ID `05:40:53.829`). A kept showing Allow use until Back to search and a warm reopen, then showed Deny. A saved Description and Allow syndication after agreeing to “Replace existing syndication leases on 1 image?”; by-ID confirmed the Description and full resulting lease set. |
| A removes its only lease, then B adds | A emptied the set (`05:41:44.853`) and left Detail open. B replaced the empty set with Allow use (`202`; by-ID `05:41:58.815`). A saw the new lease on warm reopen and saved Description and Allow syndication. By-ID confirmed the Description and both final leases (`05:42:26.329`). |

Activity showed “Activity: saving” and “Leases on 1 image / 0 of 1”, then cleared. No failure row was observed and no terminal saved row was captured; the API readbacks confirm the writes.

The earlier missing timestamp on a changed set was fixture behaviour, not the behaviour of the observed Grid writes. The [freshness rule](../../../src/lib/image-read-freshness.ts#L76) can still reject a *different* set after this app has recorded its own confirmed set if there is no comparable newer timestamp (missing, equal or older). That is a conditional code boundary, not an observed Grid failure. These checks don't establish behaviour for simultaneous or reordered events, old records, permission changes or a distinct account. No Session 3 fix is warranted without new evidence.
