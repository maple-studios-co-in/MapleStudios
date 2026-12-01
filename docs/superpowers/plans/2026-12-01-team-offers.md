# Team offers v1 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Generate and track staff offer letters with private signed copies and onboarding checklists; import the supplied existing intern offer.
**Architecture:** Add a dedicated authenticated offers module linked to Employee; privately store bounded PDF buffers/snapshots in Mongo. Add a Team page through the existing same-origin BFF. User receives downloadable PDFs and manually records delivery/acceptance; no email sender or public signing.
**Tech Stack:** Next15/React19, Express5, Mongoose8, Zod3, PDFKit0.20.2 with locally embedded NotoSans fonts.
**Spec:** docs/superpowers/specs/2026-12-01-team-offers-design.md

## Global Constraints
- Base45483b4; preserve live social links and unfinished security branch separation.
- Owner/Admin personal sessions only; deny member, anonymous and legacy shared-key requests.
- Issued PDF <=2MiB; signed PDF <=2MiB; private Mongo buffers, attachment-only/no-store/nosniff downloads.
- No automatic mail, signatures, login provisioning, payroll or separate NDA completion.
- No personal employee data or original letter in Git/test fixtures.
- Send free-text searches in an authenticated JSON body to keep names out of request URLs.
- Never rewrite the supplied original dates or infer signed status.

## Review Focus
- Concurrent edits/status transitions/upload must not lose evidence or silently accept stale state.
- Accepted record contains signed evidence and frozen issued terms, never current mutable company settings.
- Oversized binary body rejected at BFF and API before expensive processing; member/legacy denial before parsing.
- Long names/terms and Unicode render correctly or fail clearly, never silently clip.
- Import retry and reference collision never duplicate or overwrite an existing person/offer.

### Task 1: Backend offers and branded PDF
**Files:** backend/src/modules/team/offers.{model,schema,pdf,service,routes}.ts; backend/src/routes.ts; backend/src/__tests__/offers.test.ts; backend/assets/offers/; backend/package{,-lock}.json.
**Interfaces:** `GET /api/v1/team/offers` lists by employee, status and page. `POST /api/v1/team/offers/search` adds free-text search in a JSON body. `POST /api/v1/team/offers` creates a draft. Relative paths include `GET` or `PATCH /:id`, `POST /:id/actions` with action and revision, `GET /:id/pdf`, `PUT /:id/signed` with a PDF body and revision query parameter, `GET /:id/signed`, and `PATCH /:id/checklist`. Export typed schemas and DTO details for the UI.
- [ ] Add failing synthetic tests for lifecycle, roles, original reference/import, CAS and PDF download/privacy; capture RED.
- [ ] Implement schema/data snapshots/counters, safe binary API and generation matching spec. Pin PDFKit/types/fonts; reuse tested font-loading pattern from security branch by reference only, not cherry-picking unrelated code.
- [ ] Add fixed-template synthetic PDF generation fixtures for controller visual verification; expose generated paths, no real personal data.
- [ ] Run offers/team/document tests, backend typecheck/lint/build. Commit and record exact API interface for Task2.

### Task 2: Offers & onboarding UI and BFF
**Files:** src/components/pages/admin/team/{Offers,OfferForm,OfferDetail}.tsx (split as needed), src/components/pages/admin/team/offers-api.ts; src/app/admin/offers/page.tsx; src/components/pages/admin/AdminShell.tsx; src/app/api/v2/[...path]/route.ts; relevant BFF tests.
**Interfaces:** Consume Task 1 schemas and DTOs using `sessionFetch` and `teamRequest`. Submit offer search and list filters in JSON through `POST /api/v2/team/offers/search`. Keep browser file uploads binary and revoke object URLs after download.
- [ ] Add targeted proxy regression for authenticated same-origin signed upload limit and binary response headers; capture RED.
- [ ] Implement role-hidden navigation, accessible list/create/edit/detail/actions, PDF download, signed upload with confirmation, independent checklist, revision-error refresh and busy controls. Include internship/employment and paid/unpaid field differences; no fabricated employee data.
- [ ] BFF bounds offer upload2MiB before buffering, keeps CSRF and auth, forwards no-store/nosniff/content-disposition for documents without weakening other routes.
- [ ] Frontend lint/typecheck/build plus focused API regressions; commit. Controller runs browser synthetic QA and PDF inspection.

### Task 3: Import, operational documentation and release
**Files:** backend/src/scripts/import-employee-offer.ts; backend/src/__tests__/offer-import.test.ts; docs/platform/offers-onboarding.md.
**Interfaces:** protected JSON input path referencing local original PDF; --dry-run default, explicit --apply. Validate schema/files/reference, preserve sourceSHA, idempotent reruns, conflict refusal; no credential/account creation or mails. Actual input supplied privately by controller, never committed.
- [ ] Add failing import tests for create/retry/mismatch and unchanged existing employee; implement explicit local-file operator; test rollback-safe partial retry.
- [ ] Document API/use/status meanings, private Mongo backup inclusion, limits, export and recovery. Commit.
- [ ] Controller runs full relevant checks and independent review, staged deployment with DB snapshot, imports the supplied historical offer and verifies counters/metadata and dashboard availability. Record actual deployment/version and remaining limitations; no assumed successful adoption.
