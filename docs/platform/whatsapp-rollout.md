# WhatsApp connector rollout

## Current boundary

The connector was developed on `feature/whatsapp-connector` and integrated into the current content-production release on 2 December 2026. Installation leaves ingestion and sending disabled unless explicitly configured. The current integration registers every endpoint in the centralized access inventory, keeps admin operations restricted to active individual owners, and does not add delegated WhatsApp permissions. The raw webhook has its own public signature-verification boundary before body parsing.

The following production and Meta observations are historical, from 1 December; recheck each activation gate against the current release. Production was read-only checked on 1 December 2026 at `b75af64`; the API and Mongo readiness probe passed. No Meta credentials were present in the server environment files checked. The original feature branch includes the earlier agency workspace commit as ancestry. The integrated release must use the current production deployment and migration process; do not deploy the original feature branch wholesale.

Meta app `1664568892076393`, messaging account `1464492421801425`, API phone ID `1495089777018666`, company number +91 92110 79534. Meta shows the phone Registered, webhook subscription off, app Unpublished. Publication is blocked on a Privacy Policy URL. The business remains unverified. No billing method has been added.

## Server configuration

Store these only in the protected backend environment, never Git or browser bundles:

```
WHATSAPP_ENABLED=false
WHATSAPP_SEND_ENABLED=false
WHATSAPP_PUBLISHED=false
WHATSAPP_BUSINESS_ACCOUNT_ID=1464492421801425
WHATSAPP_PHONE_NUMBER_ID=1495089777018666
WHATSAPP_API_VERSION=v27.0
WHATSAPP_RETENTION_DAYS=30
```

Separately supply `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (random, at least 32 characters), and `WHATSAPP_ACCESS_TOKEN`. The existing `APP_ENCRYPTION_KEY` encrypts message text and identifiers; recovery must preserve it independently. No secret values are recorded in this runbook. Use a company system user with access only to this app and the intended WhatsApp/messaging assets; verify currently required API permissions in Meta's official guide. Do not generate a personal short-lived test token for production.

## Release gates

1. Capture a current production database backup and verify an isolated restore. Prove encrypted off-server recovery including the encryption key before storing real message content. Record artifact identity, operator and recovery evidence without secrets.
2. Select a reviewed release base. The proposed minimal release should not silently activate project/content flags. If releasing the agency workspaces together, follow their existing migration and backup runbooks.
3. Install dependencies from lockfiles and build both apps before switching services. Preserve existing rollback builds. Create WhatsApp collection indexes before activation (`createIndexes` on the three WhatsApp models, rather than blindly dropping unrelated production indexes). Unique event indexes are mandatory for deduplication; TTL indexes implement expiry.
4. Ensure nginx/CDN/application access logs omit query strings for `/api/webhooks/whatsapp`, including verification token parameters, and do not log bodies. Set an appropriate route body limit (3 MiB) and upstream timeout. Validate the GET query is absent from all log sinks with synthetic credentials before live verification. Application logging strips the webhook query, but reverse-proxy config is an independent operator check.
5. Restart disabled; verify public website/admin/API readiness and disabled webhook returns 503. Configure `MAPLE_PUBLIC_ORIGIN=https://maplestudios.ai` for cookie-origin checks. Use a local preview's own origin for testing; never loosen production same-origin validation.
6. Install credentials via secure interactive input on the server. Avoid command-line arguments, shell history, copied secrets in chat, debug logs and local recovery files. Restart API with updated environment; check configuration-presence booleans without printing values.
7. Turn on ingestion only after storage/index/recovery gates. Set Meta callback to `https://maplestudios.ai/api/webhooks/whatsapp`. User enters the same verify token directly into Meta. Verify and save, subscribe to `messages`, and enable the intended messaging-account subscription. Obtain action-time confirmation for new security grants through the browser.
8. Publish a reviewed privacy notice and working data-deletion request process. Update Meta's URL fields, confirm current publishing requirements and publish the app with the required user approval. Set `WHATSAPP_PUBLISHED=true` only after live Meta status is observed; this is an operator assertion, not automatic detection.
9. Sign in as an individual owner at `/admin/whatsapp`; run Check with Meta (read-only). The check validates that the configured phone belongs to the configured account and expires after 24 hours or credential rotation. It sends no message.
10. Ask the user to nominate a test sender and send one inbound text. Verify one retained encrypted row and its owner inbox display. Approve one reply to the same person, enable `WHATSAPP_SEND_ENABLED`, and verify acceptance then delivery. Do not label a provider-accepted message as delivered.

## Operation

Only individual owners can read conversations or reply. Other roles and legacy keys are rejected by the backend. Conversation and message lists are paginated; only unexpired rows are exposed. Media is represented by a type marker and is not fetched. Message replies are limited to 4096 characters and the 24-hour service window.

Replies have durable idempotency keys. A network timeout, HTTP 408, provider-marked transient error, or process interruption leaves `unknown`; do not compose another identical send until reconciling with Meta. Retrying the unchanged browser draft after a client network error checks the same intent. API send failures expose only bounded provider error codes. Replies accepted by Meta are reconciled with delivery receipts, including receipts arriving before the HTTP result.

Live rows expire after the configured retention period measured from event time; retention changes apply to new writes. TTL deletion is asynchronous, so read queries exclude expired records immediately. Backup retention is separate and must be documented in the published policy. Reply rows retain actor identity and outcome; message content is not included in application logs.

## Rollback

Disable `WHATSAPP_SEND_ENABLED` first, then ingestion if needed. Preserve stored events and keys. Do not blindly resend `unknown` intents or delete the message collection. Revert only the reviewed release while retaining data-compatible authorization. Meta retries failed webhook delivery for up to seven days; historical webhook replay beyond that is unavailable.

## Validation record

Baseline: 255 backend tests passed before changes. New tests cover raw-byte signatures, rejected/oversized payloads, scope checks, encrypted storage, owner authorization, expiry, BSUID-only users, partial storage retries, duplicate and concurrent replies, provider rejection/timeouts, early receipts, proxy bytes and credential filtering. Final suite/build/browser results are recorded when complete; local checks do not prove live Meta delivery.

Official sources: [webhook setup](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint), [access tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens), [text messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/text-messages).

Local validation completed 1 December: 270 tests across 26 backend test files passed; frontend production build, frontend lint, backend lint and backend build passed. Browser verification used an isolated ephemeral database with synthetic messages: owner sign-in, inbox selection, text/media-marker display, disabled activation controls, mobile back navigation and no document overflow at a 390px viewport. No live Meta token or message was used. An initial full-suite proxy assertion found test-environment origin leakage from an older test; the new test now sets its own explicit upstream origin and the full suite passes.

## Integration validation — 2 December 2026

The integrated source includes the existing uncommitted fixes for interrupted send persistence, delivery receipt projection, encrypted phone aliases, and hidden/idle inbox session revalidation. The first integration run reproduced inaccessible endpoints and navigation; after wiring the owner-only gate and navigation, all 23 focused tests across WhatsApp, proxy, session, navigation, and route inventory passed locally on Node 22.21.1. Combined release checks and live provider status are recorded separately by the release operator. No provider credentials or outbound messages were used for these local tests.

## Index and recovery checks

From the backend directory, with its protected environment loaded and the backend built:

```sh
node dist/scripts/whatsapp-readiness.js
node dist/scripts/whatsapp-readiness.js --create-indexes
node dist/scripts/whatsapp-readiness.js --check-ciphertext
```

The first command is read-only and exits 2 when required indexes are missing. The second creates only missing WhatsApp indexes; it does not synchronize/drop existing indexes. The last decrypts existing WhatsApp message fields and reports only a checked-row count; run it against the isolated restored database for recovery verification. A zero checked count does not prove key recovery. All commands print only configuration-presence booleans, activation flags, collection counts and index status; none calls Meta.

The existing `operations/content/backup-r2.sh` captures the full Mongo database and transfers an encrypted archive/manifest with remote read-back verification. Its consistency gate and manifest hashes cover content records, not WhatsApp. Keep ingestion disabled for the initial backup/restore drill. Retrieve and decrypt the off-server archive, restore into an isolated database with no writers, verify application-key custody independently, and exercise a synthetic encrypted WhatsApp fixture plus required indexes. Local unit tests do not establish recovery of production backups or custody of either encryption key. Once ingestion is live, an offline consistent recovery checkpoint must stop WhatsApp writers as well as content writers.

The dispatch guard also rechecks the owner's stored role, setup/suspension state and token version after persisting an intent and immediately before contacting Meta. A revoked intent becomes cancelled and is never sent or automatically retried. Four regression cases reproduced the race before the guard was added and passed afterward.

Final local connector verification on 2 December: 31 tests across seven files passed (WhatsApp ingestion, sending, proxy, idle-session handling, owner navigation, actual request-log redaction, and centralized route inventory). Backend build/lint and frontend typecheck/lint passed; frontend production build passed before the final cancelled-reply notice refinement. The readiness CLI passed an isolated Mongo exercise proving read-only checks create no collections, additive indexes satisfy the schema, and one synthetic ciphertext row decrypts without disclosure.

A concurrent full-suite run was not a release pass: it overlapped test-first work. Separately rerunning `r2-primary.test.ts` reproduced four failures because this Mac had less than 2 GiB free, triggering the existing staging-disk protection. Final combined tests/build must run against the settled release on a host with sufficient space. This integration changed no storage safety semantics and deleted no files.
