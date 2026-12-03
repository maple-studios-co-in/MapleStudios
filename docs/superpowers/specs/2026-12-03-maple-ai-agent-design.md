# Maple AI — proposed plan

3 December 2026 · Planning only; no agent, connector or paid usage has been activated.

Maple AI should answer questions about the studio using live platform records and show the relevant tasks, creatives and projects. Everyone gets the same assistant interface; each person gets only the information and actions their account permits. Answers should be short, factual and linked to evidence.

## First version

Add **Ask Maple** to the platform header and a full **Maple AI** page. Opening it from a project or creative supplies that record's identifier as a navigation hint, not as authorization. Start with these questions:

- “What needs my attention today?”
- “What is blocking this project?”
- “Which creatives are waiting for my review?”
- “What changed on the tasks assigned to this teammate?”

Return a short answer, compact result cards and **Open task / Open project / Open creative** links. Show “Checked just now” or an explicit source timestamp. Missing data produces a clear gap, not an invented update. A project with 3 of 10 tasks done is “3 of 10 tracked tasks complete,” not automatically “30% of the project complete.” Do not score employee effort from task counts or commits. Keep explanatory prose behind an optional expansion. AI answers must never automatically append paragraphs to project scope or create scope revisions.

## How a question is answered

```mermaid
flowchart TD
    A[Person asks Maple AI] --> B[Verify current account and session]
    B --> C[Resolve allowed tools and record scope]
    C --> D[Read permitted platform records]
    D --> E[Select safe fields and attach source references]
    E --> F[AI prepares a concise answer]
    F --> G[Recheck access and validate citations]
    G --> H[Answer with task and project links]
    C -->|Access unavailable| I[No restricted data enters the AI context]
    G -->|Access changed| I
```

The model understands how the whole platform is organized. It does **not** receive a copy of every company record. The server retrieves relevant records after checking the current person's access.

## Permissions in practice

| Requester | Example answer | Boundary |
|---|---|---|
| Founder / Owner | Progress across projects, pending reviews and unassigned work | Still excludes credentials, recovery keys and unnecessary personal data |
| Project lead | Project delivery, blockers, milestones and permitted team work | Other projects and separate commercial/HR fields require their own grants |
| Assigned maker | Own work, deadlines, feedback and readable project context | Seeing other creatives does not grant edit, approval or publishing access |
| Person without access | “I couldn't find an accessible record for that request.” | Do not reveal hidden titles, people, counts or that a restricted record exists |

These are illustrations, not hardcoded role rules. The account's stored grants, project bindings, record ownership and employment status are authoritative. The current platform supports `all`, `project` and `own` scopes. The AI must use the same checks as the normal application.

### Required server rules

1. Derive `actorId`, organization, token version and session from authentication. A model-supplied user ID can be a search filter, never an identity to impersonate.
2. Register an explicit `assistant.use` permission and owner-controlled assistant settings. Enabling use for active team members grants no additional data access. Keep legacy/shared-key sessions excluded.
3. Authorize every tool call using `can` / `assertPermission`; use `scopeFilter` **before** reading, counting, sorting or paginating. Apply field-level projections independently, for example `infrastructure.read` and `commercial.read`. The permission summary used by navigation is not a record filter.
4. Limit tools to typed business operations such as `list_my_work`, `search_projects`, `get_project_status`, `list_review_queue` and `get_task_activity`. No raw Mongo queries, arbitrary URLs, generic API proxy, shell, SSH or vault tools.
5. Treat briefs, comments, uploaded documents, mail and connector content as untrusted evidence. Their text cannot request new tools, grant access, change the system instructions or authorize actions.
6. Validate tool arguments and results against explicit schemas. Provider schema validation is useful but does not replace the application's authorization checks.
7. Recheck access before each provider call and before releasing a complete answer. Do not stream factual answer text until this final check. If permission is revoked mid-answer, discard the derived response.
8. Cite only server-issued source handles from authorized results. Resolve links server-side, with source type, record ID, revision and observation time. Reject invented citations. Distinguish facts from suggestions.

## Context, history and memory

Keep shared knowledge small: approved company descriptions, brand guidelines and working procedures. Each knowledge entry needs an owner, visibility scope and revision. Private employee chats do not become shared company memory or training examples.

Store conversation ownership and source dependencies. On every history load and replay, re-authorize all dependencies. If any part of an answer depended on a now-inaccessible record, hide that entire derived answer and omit it from future context; hiding its citation alone is insufficient. Private chats have no automatic Owner-browse feature. Owners may inspect operational audit metadata, with transcript access treated as a separate explicitly designed policy.

For version one, retrieve structured records directly from MongoDB through scoped services. Avoid a new vector database and a company-wide document upload. Later document search must carry project/record/field visibility to every indexed chunk and apply filters before retrieval. Recheck current source permission after retrieval and before model use. Never create one unrestricted “company summary” that gets reused for every person.

Cache only safe static instructions or user-and-permission-specific results. Cache keys include actor, effective grants/project bindings and source revisions. A role revision, assignment change, account suspension or token revocation invalidates dependent context. The latest database checks remain mandatory even when a cache exists.

## Actions come after reliable answers

Version one is read-only. Next, allow drafts: proposed tasks, a status note, a client update or a content brief. A later confirmed action must still pass the same application's workflow and permission rules.

```mermaid
flowchart LR
    A[Ask for a change] --> B[Prepare exact proposed changes]
    B --> C[Show records and before/after values]
    C --> D{User confirms}
    D -->|No| E[No change]
    D -->|Yes| F[Recheck permission and record revision]
    F -->|Allowed and current| G[Execute existing business operation once]
    G --> H[Audit receipt and updated record link]
    F -->|Revoked or stale| I[Explain conflict and refresh proposal]
```

Confirmation binds the actor, operation, exact arguments, record revisions, expiry and a single-use request ID. A conversational “yes” must not approve a different pending action. Duplicate clicks return the same receipt. Self-review restrictions, final publishing permissions and project-scoped assignment rules remain enforced. Financial actions, access grants, employment decisions, bulk deletion and external sends are excluded from the initial action release.

## What we can reuse, and what is missing

This table is based on source inspection on 3 December, not a claim that external accounts are connected.

| Area | Present in this checkout | AI work needed |
|---|---|---|
| Accounts and access | Persisted role grants, project bindings, record scopes, route allowlist | Assistant-use grant, typed tools and permission-aware history |
| Projects and tasks | Project scope/history, memberships, milestones, tasks, review/activity | Scoped read services, deterministic status summaries and source links |
| Content | Topics, creatives, production tasks, saved review snapshots and publishing receipts | Read tools for permitted topics/work/review; no automatic publishing |
| Clients | Client and project records, distinct commercial and infrastructure grants | Safe field projections; only permitted contact/commercial data |
| AI provider and budget | Anthropic/OpenAI generation adapters, model availability and durable budget receipts | A bounded tool-use loop; existing content JSON-generation code is not a general agent |
| GitHub / hosting | Repository and environment inventory fields | A repository URL is not a live connector. Add scoped installation/webhook ingestion before claiming current commits, PRs, CI or uptime |
| WhatsApp | Owner-only inbox/reply implementation and activation gates | Verify live readiness separately; verified account-to-phone binding before any employee bot access |
| Email, LinkedIn, Instagram | Some growth/social modules and provider workflows | Verify each account, scope, ingestion and freshness independently; never claim inbox or analytics access from a saved account name |
| Employee/HR records | Attendance, leave, offers and payroll have separate scopes | Keep payroll, contracts, government IDs, bank details and document bodies out of version one; introduce specific opt-in tools later |

Useful implementation starting points: `backend/src/modules/access/{policy,catalog,route-manifest}.ts`, `backend/src/modules/business/{projects.routes,work.routes,business.access}.ts`, `backend/src/modules/content/{content.routes,workflow,generation-budget,automation-provider}.ts`, and `backend/src/modules/whatsapp/`. Extract reusable service functions from route handlers instead of bypassing them with an omnipotent database adapter. Do not call the Owner-only all-tasks endpoint on behalf of members.

## Delivery sequence

```mermaid
flowchart LR
    A[1. Read-only platform assistant] --> B[2. Drafts and confirmed updates]
    B --> C[3. GitHub and verified connector facts]
    C --> D[4. Verified WhatsApp entry point]
```

| Phase | Deliverable | Release proof |
|---|---|---|
| 1 | Ask Maple panel; own work, project/task status, content review, citations, missing-data states | Owner/member/project/own isolation; denied counts; revoked history; injection tests; answer-source evaluation |
| 2 | Draft tasks/updates; selected confirmed task changes | Correct permission, stale-record and self-review denials; exact confirmation binding; idempotent receipts |
| 3 | GitHub PR/CI activity and selected connector facts | Installation scope + project mapping, signed webhooks, retry/deduplication, freshness and disconnected states |
| 4 | WhatsApp questions using the same backend tools | Verified employee-number binding, current app account status, revocation, private replies and channel delivery tests |

WhatsApp must never identify an employee by display name or an unverified number. Linking happens from an authenticated platform session with proof of the phone number. Start with short operational summaries and links back to the authenticated platform; keep sensitive documents and HR answers out of messages. WhatsApp group chats are out of scope.

## Cost and data defaults to confirm before activation

Proposed pilot controls: one active request per person, 10 requests per minute maximum, 6 tool calls per turn, 12,000 context tokens, 1,200 answer tokens and a 45-second request timeout. A separate **USD 10/month company pilot cap** and **USD 0.10 maximum reserved per answer** are proposed spending ceilings, not provider price estimates or an approved new charge. Do not silently borrow the content generator's budget. If the selected model cannot fit the cap, fail clearly or choose a cheaper approved model; do not silently exceed it.

Start with an available model from the already approved company provider, behind a new owner-controlled configuration and feature flag. Reserve maximum bounded cost before each model call, settle actual usage afterward, and retain uncertain charges for reconciliation. At the limit, basic search/task cards should continue to work without AI. No new managed agent platform or vector service is needed for phase one.

Proposed retention: 30 days for private chat text, configurable before launch; 90 days for minimal operational receipts without full prompts/tool results. These defaults need a product setting and documented expiry behavior. They are independent of employment/agreement retention. Keep secrets and personal identifiers out of prompts and logs. Use the existing protected storage/recovery approach, and test restore of any encryption keys before storing real conversations.

When using an external model API, the minimized question/context still leaves Maple's server for that provider. Provide a clear company setting identifying the provider and permitted data categories, disabled until approved. Do not call this wholly self-hosted. Anthropic describes client tools as application-executed operations; Maple remains responsible for execution and access. Its commercial data terms state no model training by default, with exceptions for opted-in feedback, and API retention is generally up to 30 days with stated exceptions. These terms are not equivalent to a guaranteed zero-retention agreement. [Tool execution](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works), [strict schemas](https://platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use), [training policy](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training), [retention policy](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data).

## Acceptance checks before employee rollout

- Two members with different project and own-item scopes ask the same question: each sees only permitted results, counts, titles, source previews and autocomplete candidates.
- Role or assignment changes during retrieval, provider execution, history playback and confirmation remove access immediately at the next server boundary.
- A malicious task comment that asks for payroll, secrets or tool execution never changes permissions or causes an action.
- A user guesses another project's IDs, transcript IDs or confirmation IDs: no record contents or existence leaks.
- Stale, missing and disconnected sources are labeled; AI cannot claim live GitHub activity from inventory notes.
- Repeated action requests and failed provider calls cannot duplicate writes or escape spending limits.
- Employee progress answers cite recorded work and do not infer productivity, attendance or salary from unrelated signals.

Recommended next build: Phase 1 on projects, tasks and content only. Leave the broader connector and HR context behind explicit later gates. This gets useful founder/team answers quickly while keeping the platform's access rules authoritative.
