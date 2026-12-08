# Private content storage and backup on Cloudflare R2

The private `maple-studios-marketing` bucket uses an Object Read & Write credential
restricted to that bucket and server IPv4 `147.79.68.35`. Credentials stay in
`/home/deploy/private/maple-r2.env` (mode 600); the SDK pins IPv4. Public development
access and public custom domains remain disabled. No browser credential or
presigned upload URL is used.

## Storage modes and configuration

Server-only configuration includes `CONTENT_R2_ENDPOINT`, `CONTENT_R2_BUCKET`,
`CONTENT_R2_ACCESS_KEY_ID`, `CONTENT_R2_SECRET_ACCESS_KEY`,
`CONTENT_R2_PREFIX=maple-studios`, `CONTENT_MEDIA_STORAGE=r2`, and
`CONTENT_R2_STORAGE_VERIFIED=true` after the live storage drill.

With `CONTENT_R2_PRIMARY=true`, newly completed assets record `storage:'r2'`.
They have an original under `maple-studios/assets/<project>/<item>/<asset>` and
an independently encrypted recovery object under
`maple-studios/backups/media/<project>/<item>/<asset>.enc`. The recovery envelope
uses AES-256-GCM, the `MSBKP001` format, and the **existing** 32-byte key selected by
`CONTENT_BACKUP_KEY_FILE=/home/deploy/private/content-local-backup.key`.
The key also needs its existing private off-server escrow; never put it in the
R2 bucket or a chat.

Completion verifies the file and encrypted remote copy before recording the
asset, then removes its temporary GridFS copy. Local capacity is used for bounded
staging and verification rather than the entire media library. Logical library
quota and in-flight staging limits are separate operator settings. R2 operation
or storage charges are not API-generation spending.

Assets created without the `storage:'r2'` marker retain their GridFS recovery
contract. Existing records are not silently migrated. Turning off R2-primary
only changes future writes; it does **not** make primary assets readable from
GridFS. Existing primary records still require private R2 access and their
recovery key. Rollback must preserve this reader and recovery capability.

Downloads continue through the authenticated project asset endpoint. Each R2
read is privately staged and fully checked for size and SHA-256 before response
bytes are sent. The verified file is unlinked after its private descriptor opens
and freed on close. Authorization is checked again after retrieval.

## Daily encrypted database backups

`operations/content/backup-r2.sh` creates the encrypted database archive and
manifest and then uploads and reads back that pair. Backup schema 3 authenticates
asset metadata, upload sessions/chunks, and an explicit digest of R2 original
and recovery references. Ordinary backups validate those references without
reading the entire R2 media library while the database write gate is held.
Legacy GridFS files remain part of the database dump.

Backup archive objects live under `maple-studios/backups/<timestamp>-<uuid>/`;
per-asset encrypted recovery objects live under `backups/media/`. These are
different retention scopes. Local database archives retain seven daily copies.
No bucket-wide lifecycle deletion, remote backup deletion, or existing-object
migration is part of this change. In particular, do not expire a per-asset
recovery object while any current or retained database backup references it.

An older finished video of a reel is not an exception to this. When it is
dropped from its reel it is archived: both of its remote objects stay, its
record stays, and only its share of the content quota is given back. See
"Older renders in remote storage are archived" in `reel-workflow.md` for the
rule, its cost in remote storage and what deleting such objects would need.

Schema 1 and 2 backups remain verifiable for their original storage contracts.
They cannot claim recovery coverage for new R2-primary records.

## Full verification and individual recovery

After restoring a database backup to an isolated database, run the existing
`media.mjs verify MANIFEST SOURCE_DATABASE MEDIA_ITEM_ID` (or `verify-planning`
without the known reviewed item). Schema3 verification checks the metadata
inventory **before** remote access, then verifies every R2 original hash and
fully authenticates/decrypts its independent recovery copy. Legacy assets still
receive complete GridFS hash checks. This explicit full drill is separate from
the daily metadata backup and can read a large library; files are processed
sequentially with bounded memory and temporary disk.

For a single asset, configure the intended database, private R2 credentials and
existing backup key, then use:

```
node operations/content/r2-media-recovery.mjs verify ASSET_ID
node operations/content/r2-media-recovery.mjs restore ASSET_ID
```

Restore decrypts and authenticates just that asset into a private temporary file,
checks its original digest, puts a missing original using a no-overwrite request,
and verifies the restored object. A valid existing original is left unchanged.
A proven corrupt existing original requires the explicit `--replace-corrupt`
flag; network or authorization failures never trigger replacement. The helper
never deletes any remote original or encrypted recovery object and removes its
local temporary file on every exit path.

If a completed primary upload left GridFS bytes after a process interruption,
stop all writers and run `media.mjs reconcile-offline DATABASE`. It verifies both
remote copies before removing the exact leftover local file/chunks, in bounded
batches. R2 asset mappings are retained even when the asset is not yet attached
to a review. Unknown remote objects are reconciled separately from inventory
evidence, never blindly deleted.

## Prior evidence and activation

The initial private PUT/GET and encrypted database restore drill passed on
1 December 2026; its private receipt is
`/home/deploy/private/r2-recovery-drill-20261201-aMKpO9/recovery-verification.json`.
The later 200 MiB dual-copy drill is recorded in `resumable-video-uploads.md`.
Those historical checks do not substitute for the R2-primary drill: activate
primary mode only after testing a primary upload with no retained GridFS bytes,
a schema 3 backup restore, and individual original recovery from the encrypted
copy, while retaining the existing key escrow and all earlier backups.
