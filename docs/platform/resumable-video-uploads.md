# Private resumable video uploads

MP4 uploads accept up to 250 MiB. Images and PDF files retain their 25 MiB limit. The workspace quota is separate and unchanged (1 GiB unless explicitly configured); initialization reserves the whole declared file exactly once and reports remaining capacity. Completed assets retain both the private R2 original and the GridFS recovery copy. No browser credentials, public URL, or R2 IP restriction changes are required.

Under `/api/v1/content/projects/:projectId/items/:id/uploads`:

- `POST` `{eventId,mime:"video/mp4",size,sha256}` starts or replays an identical request. SHA-256 covers the whole file. Response contains `upload` and `remainingBytes`.
- `GET /:uploadId` returns creator-bound status and received chunk hashes. The resume window is 24 hours; completed receipts remain available.
- `PUT /:uploadId/chunks/:index` sends `application/octet-stream`, `X-Chunk-SHA256`, and an exact 8 MiB chunk (last chunk may be shorter). Repeating identical bytes is idempotent. A conflicting chunk requires cancellation and a new session.
- `POST /:uploadId/complete` `{}` claims finalization and returns 202. Poll status; `complete` includes the normal asset descriptor. A failed attempt returns to `open` with an actionable `error`. A lost process can be retried after `retryAfter` with a fresh fenced attempt and distinct storage identity.
- `DELETE /:uploadId` `{}` cancels uncommitted work and returns its quota. Final publication or completed work returns 409; clients check status to reconcile uncertain results.

Every request and final publication checks the current account, project, item, ownership/contributors, and both content read/upload grants. Chunks and sessions are never accepted as review assets. Finalization streams one bounded chunk at a time, checks individual and whole-file hashes plus MP4 signature/size, writes GridFS and private R2, then inserts the asset metadata. Cancellation and replacement fence older attempts. Remote writes stay on the server under the existing R2 IP-bound credential.

Backup schema 2 authenticates resumable sessions and chunk records as well as published media metadata. Verification accepts only session-backed quota reservations, validates staged chunk hashes, and verifies final GridFS media as before. Schema 1 backups remain verifiable if they contain no resumable-upload collections. A paused upload therefore remains recoverable without being treated as published media.

If a process stops during the final publication acknowledgement, a subsequent authorized status request finishes the same asset idempotently. If authorization has been revoked or recovery cannot finish, stop **all** application/worker writers and use the existing offline `media.mjs reconcile-offline DATABASE` procedure. This retains already-recorded assets, cancels incomplete sessions, deletes staging chunks and reconciles quota. Cancelled attempt identities remain available for the normal expiry worker to remove their private R2 temporary originals. Never clear upload claims or quota manually while a writer may still be running.
