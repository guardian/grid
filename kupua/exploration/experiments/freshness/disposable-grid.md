# Separate verification: hosted Kupua on disposable Grid

29 December 2026. Operator-started local Grid with a disposable index, verified loopback hostname and Docker-owned Elasticsearch listener. Observed the served hosted Kupua bundle in media-api mode: search called media-api, and the API accepted both read methods below. No Vite instance, shared data, or backend changes. Bundle commit was not established from the served application. One image; no real credentials, IDs, or asset links recorded here.

## Observations

Tab A held the same Detail open throughout. Tab B opened the same image and made changes, then reloaded for lifecycle controls. Independent reads in tab B compared `GET /images/{id}` with `POST /images/mget` for the one image. Both returned 200 and agreed on the relevant fields at every sampled step.

| Step | Independent reads and fresh UI in tab B | Untouched tab A |
| --- | --- | --- |
| Start | GNM Photography (`publisher-photography`), `cost: free`, `valid: true`, no lease. Delete and Download enabled. | Same rights and enabled controls. |
| Save **Pay to use** in the rights editor | `pay-to-use`, `cost: pay`, still `valid: true`, no lease. Detail showed **Pay to use** and **Paid imagery requires a lease**. Delete and Download stayed enabled. | Still **GNM Photography**, with no paid warning. The stale cost is evidenced by the missing warning, not by reading private client state. |
| Save an **Allow use** lease in the lease editor | Both reads included the lease; `cost: pay`, `valid: true`. Detail showed **Allow use**. | Still no **Allow use**. |
| Soft-delete through the advertised local single-image action | API acknowledged 202. Both reads returned `softDeletedMetadata`. The raw image response still advertised Delete and Download links; it did not advertise a per-image Undelete action. Reloaded Detail made a by-ID read, displayed **Deleted image**, replaced Delete with enabled **Undelete**, and disabled Download with **This image is unavailable or deleted**. | Still displayed the image with both **Delete** and **Download** enabled despite the confirmed soft deletion. Neither button was used in this stale tab. |
| Restore through the local API | Restore acknowledged 202. Both reads showed the deletion marker gone. Reloaded Detail showed enabled Delete and Download again. Rights and lease edits were left on the disposable image. | Still showed **GNM Photography** and no new lease. |

Over about 208 seconds from probe start to cleanup, the old tab's recorded image API calls were 21 counts and **zero** image-by-ID or grouped reads. This is an observation window across the whole experiment, not a propagation latency measurement. Search-index lag was not measured. The delete and restore were API controls; this does not validate the hosted UI's mutation dispatch or what clicking a stale action would do. No download was attempted.

## What it changes for the implementation

- The real API's fresh responses contained the rights, cost, lease and lifecycle marker needed for the witnessed corrections. No backend change was needed to observe those fields. Do not promise that changing rights or cost alone disables Download: on this image Pay to use still returned `valid: true`, exposed download links and left Download enabled even before the lease.
- For the witnessed Delete/Download mismatch, links were **not** the signal. A soft-deleted record kept the raw links/actions; fresh Kupua used the deletion marker to render the correct controls. A warm refresh should exercise the same lifecycle and action rules as a cold by-ID open. This is not evidence for changes in user permissions, hard deletion, or server-side download enforcement.
- This confirms the benefit of refreshing the whole image, not just the lease fields. Whether to refresh an already-open tab remains a separate trigger decision; see the [native Chrome tab-return experiment](tab-return.md).
