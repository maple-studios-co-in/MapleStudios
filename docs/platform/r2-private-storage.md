# Private content storage and backup on Cloudflare R2

Verified 1 December 2026. The private `maple-studios-marketing` bucket and its
Object Read & Write credential are configured. The credential is limited to
that bucket and server IPv4 `147.79.68.35`; its private environment file is
`/home/deploy/private/maple-r2.env` (mode 600). The client pins IPv4 because the
server's IPv6 egress does not match the approved credential restriction.

A real asset PUT/GET passed. Encrypted backup retrieval, decryption and isolated
Mongo restoration passed with an approved media object and matching inventory,
review links and SHA-256. Evidence is stored privately in
`/home/deploy/private/r2-recovery-drill-20261201-aMKpO9/recovery-verification.json`.
The backup decryption key also has a private off-server copy on the owner's
computer, outside the R2 bucket. Production activation remains part of the
coordinated access/generation release; preparation alone does not change uploads.

## Access and object layout

Use the user-created bucket in admin@maplestudios.ai's Cloudflare account. Keep
public development access and public custom domains disabled for this bucket.
Use a dedicated Object Read & Write credential restricted to that bucket. Never
commit credentials, return them through APIs, or include them in client bundles.

Server-only configuration:

- `CONTENT_R2_ENDPOINT`: the bucket's Cloudflare S3 endpoint (HTTPS)
- `CONTENT_R2_BUCKET`: the verified existing bucket name
- `CONTENT_R2_ACCESS_KEY_ID` and `CONTENT_R2_SECRET_ACCESS_KEY`
- `CONTENT_R2_PREFIX=maple-studios`
- `CONTENT_MEDIA_STORAGE=r2` after the live asset drill
- `CONTENT_R2_STORAGE_VERIFIED=true` after that drill

New creative assets use immutable keys under
`maple-studios/assets/<project>/<item>/<asset>`. Uploads retain the validated
GridFS copy while also writing the private R2 object. Metadata records both
locations. Downloads still pass through the authenticated project asset endpoint;
R2 is never exposed as a public URL. The proxy stages each R2 read in a private temporary file and verifies the
complete length and SHA-256 before sending any response bytes. On the Linux server, the verified file is unlinked after its private read
descriptor opens; the OS releases its bytes on close or process exit. Failure
paths remove temporary files before returning an error. Existing uploads continue to use GridFS. Setting storage back to GridFS
is a reversible rollback because the local recovery copy is retained.

An R2 failure does not silently acknowledge an upload. Incomplete local records
and quota reservations are cleaned. An uncertain remote PUT can leave an
unreferenced private object; do not blindly delete existing objects. Reconcile
such objects separately using inventory evidence.

## Encrypted backup transfer

`operations/content/backup-r2.sh` first creates the existing encrypted local
backup, then runs `r2-backup.mjs upload LOCAL_LATEST_JSON RECEIPT_PATH`.
Only files with the encrypted backup header are accepted. Archive and manifest
are uploaded separately and retrieved to verify their exact bytes. A per-backup
receipt and latest pointer appear only after the pair passes read-back checks.
Partial transfers never replace the previous verified pointer. Backup objects
are private under `maple-studios/backups/<timestamp>-<uuid>/`.

`r2-backup.mjs retrieve RECEIPT_PATH NEW_DIRECTORY` downloads a particular
receipt's pair, checks the configured bucket/endpoint, matches pair identities,
verifies file sizes and SHA-256, and writes into a new private directory. It
refuses to reuse an existing output directory.

The local seven-copy retention remains in place. This initial integration does
not delete remote backups or apply a bucket-wide lifecycle policy to user data.
Retention can be set for the backup prefix separately after inventory/recovery
requirements are agreed.

## Recovery and activation gates

1. Confirm the bucket name, account and disabled public access.
2. Install only the scoped server credentials using a private environment file.
3. Run a known synthetic asset PUT/GET verification with the real S3 endpoint.
4. Upload an encrypted backup containing known approved media, then retrieve it
   from R2, decrypt it, restore into an isolated MongoDB, and compare media hashes,
   review records and inventory digests using `operations/content/media.mjs`.
5. Securely escrow `/home/deploy/private/content-local-backup.key` outside the
   production host. Do not put that decryption key in the same R2 bucket or chat.
   An off-server archive alone cannot recover after both the host and key are lost.
6. Only then mark off-server recovery verified, activate R2 uploads, and replace
   the existing nightly local-only command with `backup-r2.sh`, preserving cron
   timing, locking, existing backups and unrelated jobs.

No existing files or buckets are destructively migrated. A retained GridFS copy
means server disk usage does not decrease during this first transition.

References: [Cloudflare JavaScript SDK example](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/),
[S3 API compatibility](https://developers.cloudflare.com/r2/api/s3/api/).
