# Editing Stress B1: Overlap

**Date:** 28 November 2026  
**Status:** Incomplete. No valid overlap or Stop witness; do not treat as a pass.

## Scope and Environment

The intended script was a 100-image Rights batch, a single-image Description on
one captured target, label edits inside and outside the batch, a collection and
lease edit, then Stop. A photoshoot repeat was also not reached. The run used
the local Kupua stack and a local test cohort. Kahuna was open but was not used
in this bug hunt. No image IDs, payloads, emails or signed URLs are retained.

Before the first run, the local metadata-editor logs contained 100 Rights PUTs
and 100 derived POSTs from earlier setup. The browser recorder was installed
on the Kupua page, passed a harmless same-origin HEAD control, and blocked zero
non-local mutations. It captured request method, in-memory route and image
identity, start/response times, status and request-body digest. The recorder was
restored before closeout.

## Attempts

Three Rights batches were submitted through the Rights editor, each targeting
the same 100-image selection with a distinct test value. None included an
overlapping Description or Stop action:

| Attempt | Rights PUTs / derived POSTs | Save to first PUT | Save to last Rights start | Save to last derived response | Peak Rights / derived |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 100 / 100 | 0.661s | 5.082s | 8.110s | Not captured |
| B | 100 / 100 | 0.720s | 6.280s | 10.243s | 20 / 20 |
| C | 100 / 100 | 0.470s | 6.443s | 9.645s | 20 / 20 |

All captured Rights and derived responses were HTTP 200. Attempts B and C each
had 100 distinct targets per write stage and no duplicate mutation key within
the attempt. Their digest coverage included the Rights request bodies and the
empty derived POST bodies. Attempt A used the earlier recorder version, which
did not hash the derived requests, so it is only a timing and status
observation.

The Description driver waited for the first Rights acknowledgement, narrowed
the selected set to one captured target and attempted to open its Description
editor. In B, the panel had not resolved to a single-image form; in C, the
Description control was absent after the selection change. Neither attempt sent
a Description write. No Stop control was activated; both batches ran to
completion. The separate label, collection and lease actions were not run.

## Server Witness and Readback

After the three attempts, local metadata-editor logs contained 400 Rights PUTs
and 400 derived POSTs in total: the 100/100 pre-run baseline plus 300/300 from
these attempts. All 400 entries in each route were 2xx. The browser ledger
showed zero blocked non-local mutations. It also saw POSTs to local media-api
image-read routes; these are reads, not metadata mutations, and two ended with
browser status 0. No new label or collection writes were recorded. The single
lease log entry predates this session and is not evidence for B1.

An independent local media-api readback fetched all 100 images with bounded
concurrency 8. All 100 responses were HTTP 200; Rights and derived-field
predicates matched for 100/100. The 100 reads took 554ms. A separate read of the
single Description target matched its pre-run value. Other unrelated metadata
was not compared, and the media-api readback is not a shared-service capacity
measurement. A direct metadata-editor proxy GET returned 403 and was excluded;
no write was associated with it.

## Findings and Limits

**S1:** None observed. The intended same-image ordering, duplicate-under-overlap
and Stop properties were not exercised, so this is not evidence that they
hold.

**S2:** None observed. The intended label, collection, lease and photoshoot
paths were not exercised.

**S3:** No product defect is inferred. The browser-controlled selection change
did not produce the single-image Details control quickly enough for this short
local batch. This is a driver/readiness failure, not a finding about the
editing queue. No suspected code cause is recorded.

The cohort was not reset between these bug-hunt attempts; the test Rights value
left by the final attempt remains on the local cohort. These timings are
instrumented local request intervals, not a Kahuna comparison or application
completion-signal benchmark. The existing matched Rights evidence in
[the evidence ledger](editing-performance-evidence.md) was not repeated, in
accordance with Section 11's instruction to reuse adequate baselines.

B2-B5 and P2-P5 were not run in this session. No product source or test files
were changed.

## Separate 40-Image Metadata Overlap (29 November)

On the operator-confirmed local throwaway Grid, a 40-image Description overwrite
was submitted through the browser, then a Title overwrite on the same selection
was submitted after the first Description PUT started and while its save was
unfinished. Both saves finished with 40 observed and none excluded. The browser
recorded 80 metadata PUTs, all HTTP 200; an independent media-api readback found
both values on all 40 images. The two local service logs had no WARN, ERROR or
FATAL entries in the time-matched trial window. This demonstrates overlapping
submissions, not simultaneous writes or the Rights/Description B1 scenario.

An earlier setup on a different 40-image set was invalid: the browser's protective
filter omitted the local proxy prefix and blocked all 40 PUTs before dispatch;
the app recorded those outcomes as unknown. No Title was submitted in that setup.
The filter and observer were removed after the valid trial. Both selections were
prepared through the selection store, not a physical range-selection gesture.