# Private resumable video uploads

MP4 uploads accept up to 250 MiB. Images and PDF files retain their 25 MiB limit. The logical workspace quota is separate from the per-file and in-flight staging limits; the R2-primary release targets a 500 GiB library. Initialization reserves the declared file exactly once and reports remaining capacity. With primary mode enabled, completed assets retain a private R2 original and an independently encrypted R2 recovery object; temporary GridFS bytes are removed after durable recording. Earlier assets without the primary marker retain their GridFS recovery contract. No browser credentials, public URL, or R2 IP restriction changes are required.

Under `/api/v1/content/projects/:projectId/items/:id/uploads`:

- `POST` `{eventId,mime:"video/mp4",size,sha256}` starts or replays an identical request. SHA-256 covers the whole file. Response contains `upload` and `remainingBytes`.
- `GET /:uploadId` returns creator-bound status and received chunk hashes. The resume window is 24 hours; completed receipts remain available.
- `PUT /:uploadId/chunks/:index` sends `application/octet-stream`, `X-Chunk-SHA256`, and an exact 8 MiB chunk (last chunk may be shorter). Repeating identical bytes is idempotent. A conflicting chunk requires cancellation and a new session.
- `POST /:uploadId/complete` `{}` claims finalization and returns 202. Poll status; `complete` includes the normal asset descriptor. A failed attempt returns to `open` with an actionable `error`. A lost process can be retried after `retryAfter` with a fresh fenced attempt and distinct storage identity.
- `DELETE /:uploadId` `{}` cancels uncommitted work and returns its quota. Final publication or completed work returns 409; clients check status to reconcile uncertain results.

Every request and final publication checks the current account, project, item, ownership/contributors, and both content read/upload grants. Chunks and sessions are never accepted as review assets. Finalization streams one bounded chunk at a time, checks individual and whole-file hashes plus MP4 signature/size, uses bounded GridFS staging, verifies the private R2 original and independent encrypted recovery object, records the asset, then removes its temporary GridFS bytes in primary mode. Cancellation and replacement fence older attempts. Remote writes stay on the server under the existing R2 IP-bound credential.

Backup schema 3 authenticates resumable sessions/chunks, asset metadata and explicit R2 original/recovery references. Daily database backups do not read the growing R2 library. Full recovery verification accepts only session-backed quota reservations, validates staged chunk hashes, verifies legacy GridFS media, and authenticates both R2 copies for primary assets. Schema 1/2 backups retain their original verification contracts. A paused upload therefore remains recoverable without being treated as published media.

If a process stops during the final publication acknowledgement, a subsequent authorized status request finishes the same asset idempotently. If authorization has been revoked or recovery cannot finish, stop **all** application/worker writers and use the existing offline `media.mjs reconcile-offline DATABASE` procedure. This retains already-recorded assets, cancels incomplete sessions, deletes staging chunks and reconciles quota. Cancelled attempt identities remain available for the normal expiry worker to remove their private R2 temporary originals. Never clear upload claims or quota manually while a writer may still be running.

## Historical dual-copy integration evidence

On 1 December 2026 at 17:10 UTC, `operations/content/verify-large-upload.mjs` completed an isolated 200 MiB synthetic MP4 protocol drill using a separate temporary MongoDB instance (256 MiB WiredTiger cache), a dedicated prefix in the real private R2 bucket, and the unchanged IP-restricted credential. The production database was not used.

- 209,715,200 bytes uploaded as 25 chunks; first two chunks survived encrypted backup and restore with the full quota reservation intact.
- Final R2 object, GridFS copy, and authenticated HTTP download matched SHA-256 `22d41760bf99e27906e4b8ff50896c91969f8068de49289da955e8a4a39ab9bc`.
- The completed encrypted backup was uploaded to R2, retrieved, decrypted and restored. Verification found one asset, matching bytes and quota, no outstanding reservation, and zero staging chunks.
- All exact drill R2 objects, temporary databases and archives were removed. The private evidence receipt is `/home/deploy/private/maple-upload-drill-20261201-v4/evidence.json`.

The drill is explicit operator tooling requiring backend development dependencies and MongoDB dump/restore tools; it is not run by the production scheduler. Run it with a bounded Node heap and a new private output directory. Its own temporary database and unique R2 prefix prevent modification of production records or backup pointers.
