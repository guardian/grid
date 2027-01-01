# Image freshness: browser evidence for the implementation handoff

28 December 2026 · `mk-next-next-next` at `c368ec78f`. The checkout contained `3e4d5dc08e`, `7fd93e1a3b` and `26cb1985ae`. No product changes or real Grid writes. This is an investigation, not an implementation plan or a permanent regression suite.

## What was reproduced

| Journey | What the browser and independent read showed |
| --- | --- |
| **Syndication lease changed after selection** | Select two images with no leases, open Allow syndication, then add Deny syndication to the first image outside the page. The fresh by-ID read sees Deny. Save shows **no warning**. The command reads the image and its current leases, then sends **no write** for the conflicting image; Deny survives. Activity gives no reason beyond `Leases / Not saved on …`. |
| **Positive warning control** | Set Deny **before** loading/selecting those images. The same browser action asks `Replace existing syndication leases on 1 image?`. Dismissing leaves Deny on the first image and no lease on the second; there are no browser lease writes in the control. |
| **Opening a warm result after a metadata change** | Load `Original local-0`, then change its Description and Byline outside the page. By-ID immediately returns both changes. Open that result: the old Description remains visible, the new Byline is absent, and the browser sends no image API requests through the initial 1.2 seconds of the open Detail. Opening Edit Description starts from the old value. Saving `My description` overwrites the outside Description but preserves `Outside byline`. That is the existing same-field overwrite behavior, not a request to change conflict policy. |
| **Detail already open when a label changes** | Open Detail with `original label`, then change the fixture's label projection from outside the page. By-ID returns `outside-label`, but the old tab still shows `original label` after 1.2 seconds with no image API requests. A fresh page opening the same image shows `outside-label`. This demonstrates stale display, not a label edit conflict. |

### The batch outcome is timing-dependent

In an ungated diagnostic run, the conflicting image was blocked (`not-started`, `unavailable`), the other image stopped, **neither** was written, and Activity said `Not saved on 2`. Both authoritative lease reads were made. In the retained probe, the conflicting image's lease response is held until the clean image's write lands. Then only the clean image is written and Activity says `Not saved on 1 of 2`; the conflicting image still says `unavailable`. This deliberately proves that partial success **can** happen, not that it always does. Do not turn one ordering into an acceptance criterion. A conflict on the first image must never send a lease write for that image.

In the retained stale run, browser request order was grouped by-ID admission (`POST /api/images/mget`), single-image reads for both IDs, authoritative lease reads for both, one lease POST for the clean ID, then its by-ID readback. The grouped admission read is **after** the click has already taken the warning decision; its presence is not evidence the warning was based on fresh data.

## Re-run and interpret

These probes record behaviour from before the fixes of 29 December. Most are now expected to fail. A failure is not by itself evidence of a new defect.

| Probe | Expected now | Why |
| --- | --- | --- |
| `freshness.probe.ts`, lease | Fails | Saving a lease reads again before asking. |
| `freshness.probe.ts`, warm Detail | Fails | The open image is read again after 500 ms, so the outside change shows. |
| `freshness.probe.ts`, open label | Fails | The probe changes the label within those 500 ms. A change made later is still missed. |
| `tab-return.probe.ts` | Passes (updated) | Witnesses one read on return after a long enough absence (tabs, minimise, separate windows), none after a quick flick or while a draft is unsaved, and a returning click reading the clicked result. See [After the fix](return-and-082.md#after-the-fix). |
| `expired-links.probe.ts` A, B, D, E | Fail | A failed picture now gets a new link. |
| `expired-links.probe.ts` C | Passes | Its `sig` parameter is not a signature parameter, so the new link is still taken. |
| `detail-publication.probe.ts` | Passes; crop frame skipped | Records what a published change does to open editors, an armed lease delete and fullscreen zoom. See [After the fix](return-and-082.md#after-the-fix). |

From the repository root:

```bash
set -o pipefail; npm --prefix kupua run test:e2e -- --config exploration/experiments/freshness/playwright.config.ts --workers=1 --retries=0 freshness.probe.ts 2>&1 | tee "$TMPDIR/kupua-test-output.txt"
```

Final run: **3 passed in 11.5 s**. Look for `LEASE_EVIDENCE`, `METADATA_EVIDENCE` and `LABEL_EVIDENCE`. The [probe](freshness.probe.ts) uses the existing [in-memory mutation fixture](../../../e2e/shared/grid-mutation-plugin.ts) on an OS-assigned loopback port; it does not use Elasticsearch, the full disposable stack, TEST, or the ordinary app ports. All outside changes go through fixture HTTP endpoints, not through the browser tab's client stores. For leases and Description/Byline, these are the local fixture's write handlers. For labels, the fixture directly changes what reads return; it does not exercise label mutation transport. Fresh reads in this fixture intentionally do not simulate indexing lag. Green here means the **baseline defects were reproduced**, not that freshness has been fixed. The ordinary full suite was not run.

## Where the later fix should look

- [Lease submission](../../../src/components/LeaseEditor.tsx#L88) decides on the warning using the displayed images and includes the approved lease IDs only after confirmation. [Lease execution](../../../src/lib/grid-commands.ts#L373) reads again, compares the current syndication lease ID with the approved ID, and refuses a mismatch without sending a write. This is distinct from [KUP-077](../../docs/bug-backlog.md#kup-077): the fresh read works; the warning doesn't use it in time. It is also distinct from [KUP-070](../../docs/bug-backlog.md#kup-070), which fixed the Activity row's label, not the refusal reason.
- [Selection loading](../../../src/stores/selection-store.ts#L630) normally skips a cached image unless a lifecycle refresh or local freshness fence requires it. [The search panel](../../../src/routes/search.tsx#L499) can use selection data for metadata and a buffered Search image for Usages. The latter is source-supported here, not a reproduced Usages mismatch.
- [Full Detail](../../../src/components/ImageDetail.tsx#L318) has a by-ID path for cold opens and a handoff guard, but a normal warm open can keep rendering the buffered result. Use the established [read ordering](../../../src/lib/image-read-freshness.ts#L164) and [publication path](../../../src/lib/image-publication.ts#L147) when assessing a warm refresh; avoid introducing separate cached copies or updating only one panel. The confirmation contract is in the [mutation architecture](../../docs/00%20Architecture%20and%20philosophy/mutation-architecture.md#L115); the [save-time metadata read](../../docs/deviations.md#ordinary-metadata-saves-read-before-writing-28-december-2026) must remain.

## Recommendation and limits

1. Fix the lease warning first. Reuse the existing lease journey where feasible: fresh conflict warns before dispatch, dismissal sends nothing, and a second change after approval still refuses with a clear reason. Do not say every image failed if some saved. A failed precheck must not be read as proof that there is no conflict; the save-time guard stays authoritative. Treat any ceiling for the precheck as an operator decision, and don't silently check only a prefix of a selection.
2. Use the same by-ID image refresh for leases and editable metadata in settled Detail; no separate per-field polling. Preserve fast initial paint, ignore responses for a Detail the user already left, and prove a refresh cannot replace an in-progress draft. For keyboard traversal, measure read count and IDs during a burst and after settling rather than just asserting that a final value appears.
3. A Detail-open refresh alone **cannot** fix the already-open label case. See the [separate tab-return experiment](tab-return.md) before deciding whether to add a once-on-return refresh. This evidence does not justify periodic polling, a recheck on every selection/editor opening, or new same-field conflict rules. An editor that rechecks after the user starts typing can be worse than the original problem if it changes their draft.

The [disposable Grid follow-up](disposable-grid.md) covers rights, cost, and Delete/Download presentation after soft deletion; the [Kahuna comparison](kahuna-comparison.md) records where the old frontend differs. The [separate tab-return experiment](tab-return.md) covers returning to an open Detail. Usage differences, large-selection timing, and production incidence remain unmeasured.

## Expired picture links

The [probe](expired-links.probe.ts) uses the loopback upload fixture, which already sets `VITE_MEDIA_DELIVERY=canonical`. It verifies the app resolves the returned optimised and thumbnail links and that a separate by-ID control read returns `sig=new`. The control read is excluded from the counts below. The full JPEG is 700 × 576; the distinct thumbnail is a 64 × 48 SVG.

| Journey | Observed in headless Chromium |
| --- | --- |
| A. Expired Detail | The main image settled on the thumbnail; 0 app by-ID reads. Of 36 sampled frames, the transitions were no image, `sig=old` incomplete/width 0, `sig=old` complete/width 0, then thumbnail complete/width 64. The thumbnail load event followed the error event by 2.1 ms. No frame was sampled between those two events. |
| B. Grid fullscreen | Fullscreen opened. The main image remained `sig=old`, complete with width 0, rather than a loaded picture; 0 app by-ID reads. |
| C. New link published after full image loaded | The browser requested `sig=other` and received 200. With its response delayed 300 ms, 20 of 34 sampled frames reported the main image incomplete and width 0, between a loaded `sig=new` and a loaded `sig=other`. |
| D. Eight right-arrow steps | After settling on `local-8`, the thumbnail was loaded. There were 0 app by-ID reads, 31 `sig=old` picture responses with status 403, 0 `sig=new` or `sig=other` responses, and 0 failed picture requests. This includes prefetches. |
| E. Mobile swipe | One touch swipe moved from `local-0` to `local-1`. The main image frames transitioned from the first thumbnail to `sig=old` incomplete/width 0, then the second thumbnail. Two of 66 frames did not report a ready thumbnail. |

These are simulated 403s, not real signed URLs or expiry timing. Route handlers block non-loopback browser requests. DOM image state and animation-frame samples do not prove which pixels Chromium's compositor displayed, so they do not establish whether the mobile thumbnail stayed visually on screen or whether the republished picture visibly flashed. The counts and timings describe this run, not a performance benchmark.

The run on the earlier code finished **5 passed (16.0s)**.

```bash
set -o pipefail; npm --prefix kupua run test:e2e -- --config exploration/experiments/freshness/playwright.config.ts --workers=1 --retries=0 expired-links.probe.ts 2>&1 | tee "$TMPDIR/kupua-test-output.txt"
```
