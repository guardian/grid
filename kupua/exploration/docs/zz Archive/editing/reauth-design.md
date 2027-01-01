# Re-authentication in hosted and Vite Kupua

Status: DONE and archived 30 November 2026. The authoritative description is [00 Architecture and philosophy/reauth.md](../../00%20Architecture%20and%20philosophy/reauth.md); this file is the working design and test script kept for reference only. Supersedes the "restore" gap in [kahuna-vs-kupua-reauth-research.md](../kahuna-vs-kupua-reauth-research.md). Activity doc section 16 and slice 6 of [editing-activity-ui-and-journal.md](../editing-activity-ui-and-journal.md) must be updated to match when the Activity wiring lands.

## What the user sees

| Situation | Behaviour |
|---|---|
| Grid refuses a request as unauthenticated and a quiet sign-in works (about a second in Chrome) | Nothing. The refused request is sent once more automatically, so an edit or deletion simply completes. Drafts, selection and page are untouched. |
| Quiet sign-in fails (or was found to fail within the last 24 hours) | Red notice in the middle of the screen with **Sign in**. A refused change (anything but GET/HEAD) is **held**, not failed: the notice says "Sign in and your change will be sent", the pill or field stays pending. |
| User clicks Sign in | A popup opens on the auth service; when a fresh authenticated `/session` read succeeds (checked every second) the popup closes, the notice disappears and every held change is sent once. With a live Google session the popup is visible for about a second. Closing the popup without signing in brings the button back. A blocked popup adds "Allow pop-ups for this site". |
| A different account signs in | Not restored. Held changes get their original refusal; the notice asks for a reload. |
| A refused read (search, image detail, and the media-api POST routes that only read) after a failed quiet renewal | Fails as it did before (error state); never held. |
| Stop or any cancel of a held request | The request is released at once with its refusal and is never sent later; only the request's own time limit running out is replaced by a fresh one. |
| A change held for ten minutes without sign-in | Answered with its original refusal. |

The explicit Sign in click is the consent to send held changes, so this is not a silent resend of work the user has stopped caring about.

## Mechanics

- **One generic mechanism, on fetch.** `startSessionRenewal()` ([session-renewal.ts](../../../src/lib/session-renewal.ts), called from `main.tsx` in media-api mode) wraps `fetch`. Any request sent with `credentials: "include"` (every Grid call: reads, edits, crops, collections, leases, uploads' Grid steps, and any future operation such as deletions) that comes back 401 or 419 is renewed and resent once. Storage uploads and image loads are not credentialed and are untouched. No per-operation code is involved, so new mutation types are covered automatically. A 401 or 419 means the server refused the request at the auth layer; it was not processed, so resending it cannot duplicate it.
- **Loss is announced late.** [grid-api-instance.ts](../../../src/lib/grid-api-instance.ts) keeps the session-loss latch. With the renewer installed, `invalidateGridSession()` and `renewGridSession()` first run one shared quiet attempt; only when it fails does the latch close (halt handlers, fenced editors, "Reload page" wording). During the attempt nothing changes on screen, so editors and drafts do not flicker. Without a renewer (unit tests, direct-ES) the latch closes immediately, as before.
- **Quiet attempt:** a first fresh `/session` read; if the session is still valid the refusal came from another service (for example TEST collections without a TEST login) and nothing else happens. Otherwise a hidden iframe loads `<auth>/login?redirectUri=<this origin>/ok` and `/session` is polled every 500 ms for up to 7 seconds. Success is only ever a fresh authenticated read of the same account, never the readability of the frame (the Kahuna heuristic). A failure is remembered in localStorage (`kupua-silent-reauth-failed`, 24 h) so later losses skip the wait; a second refusal within 30 seconds of a renewal also skips it.
- **Interactive attempt:** `window.open` from the click, polling `/session` every second; success calls `restoreGridSession`, which clears the loss and notifies. Three subscriptions exist: loss only (`subscribeGridSessionInvalidation`: halt handlers), restoration only (`subscribeGridSessionRestoration`: scheduler resume, refetch of upload permission, identity, root-collection access) and either (`subscribeGridSessionChange`: components that read `isGridSessionInvalidated`).
- **Account check:** two known, equal identities count as the same account; an unknown identity on either side is never treated as a match (the identity is read once at startup in media-api mode so it is known before any loss). Anything else asks for a reload and held changes get their original refusal.
- **UI:** [SessionNotice.tsx](../../../src/components/SessionNotice.tsx), the red toast style, centred, never auto-dismissing.
- **Hosted vs Vite:** the return page is `<this origin>/ok`: Kahuna's own route when hosted (no backend change). In Vite the return address goes to the Vite origin; whether real auth accepts it is unverified.
- The session probe uses the unwrapped fetch so it never triggers renewal itself.

## Known limits

Accepted after a cold review (30 November 2026, GPT-6.2 Sol). Fixed from that review: discovery-root deadlock, unknown identity treated as a match, Stop while held, POST reads held, renewal bounded by one deadline, quiet renewal refreshing cached permissions, dismissible actionable notice, notice with no login address now offers Reload, double install guard.

- **Replay after a human delay can clobber a newer edit from another tab.** A held metadata PUT carries the full replacement built before the loss; if another tab changed the same image meanwhile, the resend overwrites it. Rare (two tabs, same image, during an outage); the sign-in click is the user's consent. Real fix belongs to the Activity work: rebuild the command from current state at resend.
- **A held Rights PUT whose scheduler permit was fenced by the loss** can succeed after sign-in while its derived Byline/Credit write is reported not sent. Honest but unhelpful; the fix belongs in the scheduler continuation (resume the acknowledged Rights operation through its derived-only path).
- **Reload while a change is held** loses the hold; the journal then classifies the item as possibly landed although the server provably refused it. Persisting a proven-refused state belongs to the Activity record (O8).
- **Multi-step label edits** share one command deadline; if a step is held past it, later steps see the expired signal and the edit is reported partial.
- A change started after the session is already lost is refused on the client before sending (old "Reload page" wording); that is Activity-owned (per-operation records and the review-and-resubmit path).
- Quiet failures are remembered for 24 hours and a successful popup does not clear the mark (clearing it would make Firefox wait seven seconds on every loss). Another tab renewing between the refusal and our first probe is treated as unrelated (no resend). A refusal from a secondary service (for example TEST collections) triggers one extra probe. The popup keeps its opener to allow close detection. A `Request` object sent with overriding `init` fields is replayed from the original `Request`. None of these were judged worth the complexity yet.
- Queued work that never started when the session was lost is still settled as unsent when the latch closes (existing behaviour).
## Out of scope

Backend or Scala changes, the Activity UI, replay of uncertain writes (sent, no answer), and Kahuna inside Composer (Kupua is never served in an iframe).

## Findings to discuss with engineering (not done)

1. Kahuna's startup catch lacks parentheses: `error && error.status === 401 || error.status === 419`; a nullish rejection throws.
2. Kahuna's iframe success check accepts any readable page; checking an authenticated `/session` read would remove false successes and failures. Kupua polls `/session` instead of trusting the frame's load event, which can fire before the final redirect (observed in Firefox).
3. Kahuna retries every `419` request after renewal, writes included (safe for a refused request, but unpaced across many callers).
4. Kahuna's banner link navigates the current frame; inside an iframed Kahuna (Composer) the frame would navigate to a Google login page, which refuses framing.
5. Silent renewal runs Google's cross-site login inside a subframe; Firefox tracking protection plausibly interferes (unverified). PR #2480 (SameSite on the auth Play session cookie) was merged but its author still saw a five-second hang then an interactive redirect.
6. A lifetime or refresh endpoint in auth would remove the need for the iframe for both apps.

## Firefox check script (operator)

Prerequisite: a hosted build of this branch served by your Grid, `/kupua/on`, editing enabled in Settings > Hello, Joshua. Use a sacrificial image on TEST. Nothing below sends a successful write unless a sign-in succeeds.

1. Open Kupua in Firefox, open the developer tools (F12) > Network, tick "Persist Logs".
2. Developer tools > Storage > Cookies: delete the Panda cookie for the Grid domain (usually `gutoolsAuth-assym`; tell me the name you see if different).
3. In Details add a label to the sacrificial image and press Enter (do not reload).
4. Note: (a) did the red notice appear, and after about how many seconds (expected: within about 8 seconds, or never if the quiet renewal worked); (b) did the label stay pending; (c) any redirect to Google.
5. If the notice shows, click **Sign in**: note whether a popup opened and closed by itself, whether the notice vanished, and whether the label was saved without retyping.
6. Network log, filter `login` and `session`: copy the requests with status codes (strip query strings and cookie values).
7. Repeat steps 2 to 4 within 24 hours: the notice should appear at once (quiet attempt skipped). To retest the quiet attempt delete localStorage key `kupua-silent-reauth-failed`.
8. Report any Console message about blocked cookies, blocked frames or tracking protection.
