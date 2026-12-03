# Legacy Growth backup encryption and recovery

Prepared 3 December 2026. This runbook covers the full-database/configuration backup job separately from the Content backup and its R2 copies. Deployment evidence must be recorded below before calling the change live.

## Coverage and boundaries

The legacy job dumps the complete `maple_studios` database and archives `maple-studios-data`, `maplestudios-site/.env.local` and `maplestudios-site/backend/.env`. Previously it published owner-readable gzip archives without encryption. The replacement preserves that coverage and publishes an atomic directory containing `mongo.archive.gz.enc`, `files.tar.gz.enc`, `manifest.json.enc` and a non-secret ciphertext receipt. It uses the existing 32-byte Content backup key, AES-256-GCM and the established `MSBKP001` format; it does not generate a replacement key. Every encrypted file is decrypted and hash-checked in private staging before publication.

The job does not prune historical archives or change their access. Existing unencrypted archives remain owner-only and require a separately approved cleanup/migration decision. Temporary plaintext is used in a mode-0700 staging directory and removed on handled failures and before publication; abrupt process termination can leave that private staging directory behind. This is not a claim that plaintext never exists on disk. No new off-server transfer is introduced. The separate Content job remains responsible for its encrypted R2 copy.

## Safe recovery procedure

1. Select an `encrypted-*.backup` directory and verify its ciphertext sizes/SHA-256 against `receipt.json` before transfer or recovery. Obtain the existing recovery key through the authorized recovery process; never paste it into logs or chat.
2. Use `decryptFile` from the pinned `operations/content/local-backup.mjs` (the same authenticated format as Content backups) to decrypt the three `.enc` files into a new mode-0700 directory. Refuse to overwrite existing files. Set output permissions to 0600. A failed authentication must abort recovery.
3. Read the decrypted manifest and verify the two plaintext hashes and lengths against it. Validate gzip integrity and inspect the tar member names before extracting. The manifest records the database name, coverage and application revision.
4. Restore first into an isolated database and private file directory. Do not restore over the production database or environment files during a verification drill. Actual production restore needs its own reviewed backup, maintenance and rollback plan.
5. Remove only the temporary recovery directory created for the drill once checks finish; preserve source archives, key and evidence.

## Test evidence

`node --test operations/content/legacy-growth-backup.test.mjs` passes four contracts: encrypted-only publication with authenticated recovery and full original coverage; command-failure cleanup; corrupted ciphertext rejection; and missing/invalid key rejection without creating a replacement. Existing historical archive preservation is asserted.

## Deployment evidence

Pending independent review and live encrypted backup verification. The intended cron schedule remains 02:15 UTC daily. No application release or service restart is required for this operations-only change.
