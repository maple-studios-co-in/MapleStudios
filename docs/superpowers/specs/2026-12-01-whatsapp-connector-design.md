# WhatsApp connection for Maple Studios

Date: 1 December 2026. Status: approved by the user; implementation in progress.

## Intent and existing authorization

Connect the company-owned Meta app to Maple's platform so incoming WhatsApp messages and delivery receipts are captured reliably, the owner can inspect connection health and send a deliberate reply, and later work can add the requested employee-progress assistant. The user approved creating the Meta app and proceeding with webhook, credentials, account connection, publication and end-to-end validation. This document makes the application changes concrete. It does not authorize an outbound message to an unspecified recipient.

Known setup, observed in Meta on 1 December:

- App: Maple Studios Platform, ID `1664568892076393`.
- Business portfolio: Maple Studios, ID `1681842440066289`.
- Messaging account: `1464492421801425`.
- Intended phone: +91 92110 79534; WhatsApp Manager reported Connected.
- App is unpublished; callback URL and verification token are unset.
- Business verification is incomplete; no payment method has been added.
- API phone-number ID `1495089777018666`, verified from the app's production-setup screen, where the number is Registered. The business-presence asset ID is not interchangeable with it. Messaging-account webhook subscription is currently off.
- The Publish screen identifies a missing Privacy Policy URL and disables Publish. No existing privacy-policy page was found in this checkout. A draft policy/data-deletion page must describe actual message collection, owner access, Meta processing, retention/backups and a working contact/request process. Review its claims before publication; do not invent an existing policy URL or claim a deletion process is automated.

Local platform branch is `feature/agency-workspaces`, commit `597423f`. Production is `b75af64`. Production API readiness and Mongo connectivity passed a read-only check. The project/content release has separate migration and backup gates; adding this connector must not silently enable those workspaces.

## Approach

Use Meta Cloud API directly with the existing Express, MongoDB, Next.js admin proxy and owned shadcn-style components. This follows the existing company-owned app setup and the user's low-cost requirement. A paid messaging provider adds a separate subscription and access boundary without addressing the missing backend. A standalone automation server adds hosting/credential management and splits authorization away from the dashboard. Neither is proposed for this release.

## Proposed first release

1. A public HTTPS webhook with challenge verification and raw-body HMAC validation.
2. Durable, idempotent capture of text messages, unsupported-message markers and delivery statuses.
3. An owner-only WhatsApp page with a connection checklist, recent activity, conversation selection and manual text replies during the customer-service window.
4. Server-side credential configuration, a read-only provider check, clear test/production status and a deployment runbook.

This release does not automatically answer messages, disclose employee information, create marketing campaigns, download inbound media, or connect other companies' accounts. The founder's employee-progress assistant needs its own sender-to-account authorization and reporting design after this connection works. A connected Meta phone is not evidence of a working application integration.

## Backend and public endpoint

- Public URL: `https://maplestudios.ai/api/webhooks/whatsapp`; explicit Next.js route forwards to a dedicated Express webhook route. Do not use the general authenticated `/api/v2` proxy for provider traffic.
- GET checks `hub.mode=subscribe`, a bounded scalar challenge and a constant-time comparison of the verification token. Return the exact challenge with a plain-text content type. Invalid values fail closed; never echo or log the token.
- POST forwards exact bytes and `X-Hub-Signature-256`, validates HMAC-SHA256 with the app secret before parsing or trusting content, rejects compressed requests and applies a 3 MiB body limit at both proxy and backend. Avoid logging query strings, payloads, signature headers or provider credentials in application, PM2 and reverse-proxy logs.
- Route-specific ingestion limits keep webhook traffic independent of the site's existing 120/minute public limiter. Bound parser depth/arrays and per-request work, but accept Meta's documented batches up to 1,000 updates within its payload limit. DB errors return a retryable non-200; malformed input returns 4xx.
- Only the configured messaging account and phone ID are ingested. Valid events for other accounts/phones are acknowledged and ignored; never treat them as company activity. Reject malformed envelopes rather than silently counting them as successful events.
- Persist normalized individual events before returning 200. Unique indexes on account + phone + message/event identity deduplicate retries. Partial persistence is safe on redelivery. Preserve out-of-order delivery events without allowing an older status to overwrite a newer status; read supersedes delivered and sent. Failure details use bounded provider codes, not raw error payloads.
- Support business-scoped user IDs as well as phone numbers: Meta can omit phone identifiers when users adopt usernames. Prefer BSUID for identity, retain an available phone alias, and avoid cross-account or speculative identity merging. Never use display names as identities.
- Unsupported inbound media produces a type marker without downloading files or fetching user-supplied URLs.

## Storage and retention

Proposed default: retain conversation content and identifiers for 30 days, configurable by server environment before activation. A TTL index expires messages/events; API queries exclude expired records immediately, independent of TTL sweep delay. This is a proposed operational default, not a legal-retention determination. Retention changes affect new writes unless a separately reviewed migration updates old records.

Encrypt stored message text and peer identifiers with the existing AES-256-GCM helper. Use an account-scoped HMAC key for indexed conversation lookup. Encrypt any stored API credentials; prefer protected server environment configuration for this single-company connector. Do not store complete raw webhook payloads. Restrict read models to required metadata, message text and state. Backup copies follow the configured encrypted backup lifecycle; live TTL cannot erase already-created backups. Verify recovery of encrypted content and required keys before production capture is enabled.

## Access and UI

First version is restricted to active, individually authenticated Owners. Legacy shared-key authentication, Admins and Members cannot access messages, credentials or send actions. This is an implementation proposal chosen to prevent the first connector from widening client-message access; role delegation can follow explicitly.

The WhatsApp admin page uses the existing reusable components and responsive layout. It shows separate checks for server configuration, webhook verification, last accepted event, provider credential check, account/phone identity and pending publication/testing. Never show a green 'Connected' badge based solely on env vars or a successful challenge. Show timestamps and distinguish 'Not checked', 'Configured', 'Verified' and 'Receiving events'.

The conversation view escapes message text, renders no inbound HTML and has no remote previews. It supports refresh, pagination, empty/error states and an explicit send button. No secrets are returned to the browser, including partially masked secret values. Settings show presence booleans and non-secret account IDs only. Cookie mutations enforce the existing same-origin checks; backend rechecks the owner role for every request, including token revocation.

## Outbound replies

Manual text replies only, addressed to a conversation established by a valid inbound event. Server verifies an unexpired 24-hour customer-service window from the last authentic inbound event, text length of at most 4096 characters, the configured phone/account and the active owner. No arbitrary recipient input, templates, broadcasts or background agent replies. Sending remains separately disabled until credentials and publication are verified and the user identifies an end-to-end test recipient.

Create a durable outbound intent with an idempotency key before calling Meta. A duplicate UI request reuses its result. Only one sender can claim an intent. If the HTTP result is uncertain (timeout or process interruption), mark it unknown and do not blindly retry; this avoids duplicate external messages. Provider acceptance and delivery are distinct statuses. Pin supported Graph API v27.0 (current official text-message documentation) in configuration and use the official API host only, with timeouts and redacted errors. Use `to` for phone recipients or `recipient` for BSUID recipients, never both, with `preview_url: false`.

Audit only actor, action, local message ID, timestamp and result; omit text and recipient from logs. No message is sent as part of health checking.

## Configuration and deployment

New feature and outbound switches default off. Dedicated WhatsApp app secret and verification token avoid changing legacy social integration credentials. Required identifiers, API version and access token are server-side settings; validate them without printing values. Never put secrets in source control, command arguments, chat, screenshots or frontend bundles. Credential creation and new Meta access grants are completed through the appropriate user-approved flow.

Build the connector in `feature/whatsapp-connector`, preserving the existing agency branch. Deploy only the reviewed connector and its necessary dependencies; do not automatically migrate/enable the agency workspaces. Determine the minimum release base explicitly, review its full diff against production and use a reversible release directory/build with health checks. Preserve existing rollback copies.

Activation sequence:

1. Finish design, implementation, tests and review; verify a current database backup and isolated restore.
2. Deploy disabled; verify existing website/API health and new routes fail closed.
3. Install secrets securely and verify account/phone association with a read-only Graph request.
4. Enable webhook verification; configure callback in Meta, subscribe to `messages`, and bind the app to the intended messaging account. Confirm the exact grants before saving them.
5. Confirm privacy-policy/data-deletion information and remaining Meta publishing requirements; publish only after the endpoint and owner access are verified.
6. User sends an inbound test from an explicitly nominated account; verify one stored message, repeat-delivery deduplication and the dashboard view. Obtain authorization for one reply to that same test recipient and verify delivery status.
7. Mark production receiving/sending status from evidence, not assumptions.

Rollback disables sending and ingestion, preserves captured records and keeps credentials private. Meta events can be retried for up to seven days; do not claim indefinite replay or a historical inbox import.

## Verification

Backend integration tests: valid/invalid challenges; signatures over exact bytes; missing secrets; unsupported encodings; size limits; malformed batches; wrong account/phone; text and BSUID-only senders; duplicates and partial DB failure; out-of-order statuses; content encryption; retention; revoked sessions and owner/admin/member/legacy boundaries; reply-window enforcement; idempotent outbound intents; provider failure and ambiguous timeout.

Proxy tests verify byte preservation, signature forwarding, bounded streaming and refusal to forward cookies/authorization to webhook handlers. Frontend lint/typecheck/build and browser tests verify loading/error/empty states, conversation selection and explicit replies at desktop and 390px widths using synthetic local records only. Provider credentials and production delivery require a separate live check.

## Sources checked 1 December 2026

- https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview/
- https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint
- https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/text-messages
- https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens
- Live Meta app production-setup screen: unpublished apps receive only dashboard test webhooks.

## Design review

A fresh builder review found no material unanswered planning questions. Provider credentials, recovery evidence and a nominated test recipient remain explicit activation gates.
