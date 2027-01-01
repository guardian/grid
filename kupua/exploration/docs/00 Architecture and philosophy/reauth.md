# Re-authentication

How Kupua recovers from an expired Grid session without replacing the page. Applies to hosted Kupua and to Vite in media-api mode; direct-ES mode has no Grid session and installs nothing.

## Behaviour

| Situation | What happens |
|---|---|
| A Grid request is refused as unauthenticated and a quiet sign-in succeeds (about a second) | Nothing is shown. The refused request is sent once more, so an edit, crop or deletion completes. Page, drafts and selection are untouched. |
| Quiet sign-in fails, or failed within the last 5 minutes | A centred red notice offers **Sign in**. A refused change (anything that is not a read) is held, not failed: the notice says it will be sent after sign-in and the pill or field stays pending. |
| The user clicks Sign in | A popup opens on the auth service. When a fresh authenticated `/session` read succeeds (polled every second) the popup closes, the notice disappears and every held change is sent once. Closing the popup without signing in brings the button back. A blocked popup adds an "Allow pop-ups" hint. |
| The user returns to the tab (visibility or focus) while the notice shows, for example after signing in in another tab or visiting Grid | One quiet `/session` read, at most every 5 s. The same account: the notice disappears, the session is restored and held changes are sent once, with no click. A different account: held changes receive their refusal and the notice offers **Reload**. Nothing known: the notice stays. A **Reload** notice also clears if the original account is verified again. No background polling. |
| A different or unconfirmable account signs in | The session is not restored. Held changes receive their original refusal and the notice offers **Reload**. |
| No auth address is known (hosted only; see below) | The notice offers **Reload** instead of Sign in. |
| A refused read (search, image detail, the media-api POST routes that only read) after a failed quiet renewal | Fails as it always did (error state). Reads are never held. |
| A held request is cancelled (for example Stop) | It is released at once with its refusal and is never sent later. Only the request's own time limit expiring is replaced by a fresh one. |
| A change held for ten minutes without sign-in | Released with its original refusal. |

Held changes are sent automatically once a fresh `/session` read verifies the same account, whether the user signed in through Kupua's popup or elsewhere (another tab, a visit to Grid) and then returned. A read started under an earlier notice phase is discarded if the phase has changed since, so a late result cannot override a newer outcome such as a different account.

## Mechanism

Files: [session-renewal.ts](../../src/lib/session-renewal.ts), [grid-api-instance.ts](../../src/lib/grid-api-instance.ts), [SessionNotice.tsx](../../src/components/SessionNotice.tsx), installed from [main.tsx](../../src/main.tsx).

**One generic layer on `fetch`.** `startSessionRenewal()` wraps `globalThis.fetch` once. A request sent with `credentials: "include"` (every Grid call: reads, edits, crops, collections, leases, the Grid steps of uploads, and any future operation) that returns 401 or 419 is renewed and, on success, sent once more. Storage uploads and image loads are not credentialed and pass through. No per-operation code exists, so new operations are covered automatically. A 401 or 419 is a refusal at the auth layer before the action runs, so resending that request does not duplicate an effect. The media-api discovery root request is exempt, because renewal itself needs the discovered auth address.

**The loss latch closes late.** `grid-api-instance.ts` owns the latch behind `isGridSessionInvalidated()`. With a renewer installed, `invalidateGridSession()` and `renewGridSession()` run one shared quiet attempt first; the latch closes (halt handlers run, editors and controls fence, "reload" wording applies) only when that attempt fails. Until then nothing on screen changes. Without a renewer the latch closes immediately. The loss is recorded as `{ lostAt, status }` (`getGridSessionLoss`).

**Quiet attempt** (`renewQuietly`):
1. One fresh `/session` read (5 s limit). The same known account means the session is still valid and the refusal came from something else (for example a service in another environment): no frame, no resend, no latch.
2. Otherwise, unless a failure was recorded in the last 5 minutes (localStorage `kupua-silent-reauth-failed`; it only spares a burst of refused requests from each waiting 7 s, and any verified same-account restoration clears it) or a renewal finished in the last 30 seconds, a hidden iframe loads `<auth>/login?redirectUri=<this origin>/ok` and `/session` is polled every 500 ms until a 7 s deadline. Each probe is bounded by the time remaining.
3. Success is only a fresh authenticated `/session` read of the same account; never the readability or load event of the frame. On success the cached session is refreshed (`adoptGridSession`) and restoration listeners run.
4. Failure records the time and moves to `needs-signin`; the latch then closes.

**Auth address.** The media-api root needs a session, so with no cookie it is refused, discovery fails (not retried until reload) and names no `session` link. Hosted Kupua is served by Kahuna after authentication, so this is unlikely there and, if it happens, the notice offers Reload. Laptop builds fall back (`getGridSignInOrigin`) to `VITE_GRID_AUTH_ORIGIN` or the conventional `media-auth.<local|test>.dev-gutools.co.uk`, used only for renewal probes and the sign-in URL, so Sign in is offered instead of Reload. Discovery is not re-run after sign-in: if the root had failed, reload still restores search links.

**Interactive attempt** (`startInteractiveSignIn`): runs from the click (popups require a user gesture), opens `<auth>/login?redirectUri=<this origin>/ok` and polls `/session` every second. A same-account success calls `restoreGridSession`, which clears the loss and notifies, then releases held changes for resending. A closed popup returns to `needs-signin`. Every verified same-account restoration (popup, quiet renewal, return-to-tab check) clears the failure memory.

**Account check.** Two known, equal identities count as the same account. An unknown identity on either side is never a match. The identity is read once at startup when editing or uploads are enabled, so it is known before any loss.

**Held changes.** A refused request that is a change (not GET/HEAD, and not one of the media-api POST routes in `read-via-post.ts`) waits while the phase is `needs-signin` or `signing-in`. The caller's cancel signal releases it; an expired time limit does not. On release for resend the request is sent with the caller's signal if still live, otherwise a fresh 15 s signal.

Work halted before sending on session loss (queued edits not yet sent) is not resent automatically; the user re-applies it.

**Phases** (`useSessionRenewalStore`): `idle`, `renewing`, `needs-signin`, `signing-in`, `reload`. Actionable states (`needs-signin`, `reload`) cannot be dismissed.

**Image re-reads.** The by-ID re-reads of shown images ([component detail](component-detail.md#image-detail-componentsimagedetailtsx)) do not start outside `idle`; one pending when the phase leaves `idle` is dropped and redone afterwards. A refused re-read leaves the shown image as it was.

## Subscriptions

| Subscription | Fires | Consumers |
|---|---|---|
| `subscribeGridSessionInvalidation` | Once per loss | Scheduler halt, metadata editor journal settling, upload permission and identity clearing, root-collection access |
| `subscribeGridSessionRestoration` | When the session is verified again (interactive restore or quiet adoption) | Scheduler resume, refetch of upload permission, recent-upload identity, root-collection access |
| `subscribeGridSessionChange` | Both | Components reading `isGridSessionInvalidated` through `useSyncExternalStore`: crop editor, image detail, image actions, Library |

Halted work that never started stays unsent and is never replayed.

## Invariants

- Success is a fresh authenticated `/session` read of the known, same account.
- A change is sent at most once after a refusal, and never after a cancel.
- Reads are never held.
- The session probe uses the unwrapped `fetch`, so it never triggers renewal.
- A second `startSessionRenewal()` call is a no-op (no stacked wrappers).
- Direct-ES mode installs nothing; no code path here selects or falls back to ES.
- Nothing is persisted except the quiet-failure timestamp; no cookies, tokens or request bodies are stored.

## Known limits

- A held metadata PUT carries the replacement built before the loss; if another tab changed the same image meanwhile, the resend overwrites it.
- A held Rights PUT whose scheduler permit was fenced by the loss can succeed after sign-in while its derived write is reported not sent.
- A reload while a change is held loses the hold; the work journal then classifies the item as possibly landed although the server refused it.
- Multi-step label edits share one command deadline; a step held past it leaves later steps with an expired signal and the edit is reported partial.
- A change started after the latch has closed is refused on the client before it is sent, with the existing "Reload page" wording.
- Another tab renewing between a refusal and the first probe is treated as unrelated (no resend). A refusal from a service in another environment costs one extra probe. The popup keeps its opener so closing can be detected. A `Request` sent with overriding `init` fields is replayed from the original `Request`.
- The return address is the current origin plus `/ok`: Kahuna's own route when hosted. For Vite, whether the auth service accepts the Vite origin as a return address is not verified.

The [mutation architecture](mutation-architecture.md#3-what-is-remembered-and-where)
owns per-operation session/recovery records; the
[visual ledger](../mutation-ui-visual-ledger.md) owns unresolved presentation
questions.

## Tests

- [session-renewal.test.ts](../../src/lib/session-renewal.test.ts): quiet renewal, unrelated refusals, remembered failure and its short expiry, the return-to-tab check, unknown and different accounts, the fetch wrapper (resend, no resend without credentials, discovery root, held changes, cancel, POST reads), and the popup paths.
- [grid-api-instance.test.ts](../../src/lib/grid-api-instance.test.ts): loss record, probe past the latch, restore, subscriptions.
- E2E (`grid-mutations.spec.ts`): the hosted expiry journey (refused change held, a different account releases it with its refusal, later work blocked) and the upload identity-loss journey (loss announced after the quiet window).
