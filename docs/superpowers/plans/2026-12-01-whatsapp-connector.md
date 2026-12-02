# WhatsApp Connector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Capture verified WhatsApp events, inspect them as owner and reply deliberately.
**Architecture:** Dedicated raw webhook, encrypted Mongo records and Next.js owner console. Disabled by default; live activation separately verified.
**Tech Stack:** Existing Express 5, Mongoose, Vitest, Next.js, owned shadcn components; no new dependencies.
**Spec:** docs/superpowers/specs/2026-12-01-whatsapp-connector-design.md

## Global Constraints
- Owner-only individual accounts; no legacy keys, Admins or Members.
- 3 MiB payload, 1000 updates, 4096-character reply, 24-hour window, configurable 30-day retention.
- Exact-byte HMAC, fail closed, encrypted text/identifiers, no raw payload logs.
- App 1664568892076393, messaging account 1464492421801425, phone 1495089777018666.
- Feature/outbound flags off; no production secrets or messages without activation steps.

## Review Focus
- Partial persistence and retries must not duplicate or lose messages (Task 1).
- Delivery status before send response and after retention must not regress state (Task 2).
- Concurrent sends and uncertain provider responses must not send twice (Task 2).
- BSUID-only peers and out-of-order/future timestamps must not extend reply windows (Tasks 1/2).
- Revocation while viewing and malformed/proxy requests must not leak data (Tasks 1/3).

### Task 1: Verified webhook and durable inbox
**Files:** backend/src/modules/whatsapp/{config,model,ingest,routes}.ts; backend/src/app.ts; backend/src/routes.ts; backend/src/__tests__/whatsapp.test.ts.
**Interfaces:** whatsappWebhook router at /api/v1/webhooks/whatsapp; whatsappAdmin router at /api/v1/admin/whatsapp; config() reads validated flags/settings, ingest(payload:unknown) persists scoped events; GET /status, /conversations, /conversations/:id/messages return owner-safe JSON.
- [ ] Write tests for challenge, invalid signatures, exact bytes, disabled settings, wrong scope, encryption, duplicates, malformed batches, BSUID, expiry, owner boundaries and partial DB failure.
- [ ] Run `cd backend && npm test -- src/__tests__/whatsapp.test.ts`; expected missing routes/assertion failures.
- [ ] Implement config, indexed encrypted records, idempotent ingestion and guarded read routes. Mount raw parser before generic body parsers and sanitizer; scrub webhook URL logging.
- [ ] Run targeted tests and backend build/lint; expected pass. Commit.

### Task 2: Safe replies and provider health
**Files:** backend/src/modules/whatsapp/{provider,reply}.ts; routes.ts; backend/src/__tests__/whatsapp-send.test.ts.
**Interfaces:** POST /check verifies fixed configured provider IDs; POST /conversations/:id/replies {text,idempotencyKey}; responses {item}; injectable fetch boundary only in tests via standard mocking.
- [ ] Write tests for expired/future window, revoked access, disabled sends, idempotency/concurrency, explicit rejection, timeout, provider acceptance and status ordering.
- [ ] Run targeted tests; expected missing route failures.
- [ ] Implement claim-before-send with durable unknown state, bounded provider requests, redacted errors, read-only check and metadata-only audit.
- [ ] Run targeted tests/build/lint; expected pass. Commit.

### Task 3: Proxy, owner interface and rollout
**Files:** src/app/api/webhooks/whatsapp/route.ts; src/lib/whatsapp-webhook.ts; backend/src/__tests__/whatsapp-proxy.test.ts; src/components/pages/admin/WhatsApp.tsx; src/app/admin/whatsapp/page.tsx; AdminShell.tsx; docs/platform/whatsapp-rollout.md; docs/platform/whatsapp-privacy-draft.md.
**Interfaces:** public proxy preserves exact bytes/signature with bounded stream; UI calls /api/v2/admin/whatsapp/* using useAdmin().adminFetch and displays endpoint status, conversations and explicit replies.
- [ ] Write proxy tests for byte preservation, oversized body, compressed input, upstream failure, forbidden credential forwarding; run and observe failure.
- [ ] Implement proxy and owner inbox with empty/error/loading states, pagination and send result states; fail closed for other roles.
- [ ] Draft privacy notice (not published), credential/runbook instructions, update stale setup notes.
- [ ] Run full backend suite, lint/build both apps; verify owner UI at desktop/mobile using synthetic data. Commit.

### Task 4: Review and activation
**Files:** rollout evidence and any review fixes.
- [ ] Fresh whole-branch review against the approved spec; fix material findings with regression tests.
- [ ] Confirm minimal deployment diff, backup/restore evidence and server credential setup; deploy disabled only when checks pass.
- [ ] Configure Meta callback/subscription and publication after gates; require user secure credential entry and nominated test recipient when necessary.
- [ ] Report exact delivered versus blocked state without claiming an untested live connection.
