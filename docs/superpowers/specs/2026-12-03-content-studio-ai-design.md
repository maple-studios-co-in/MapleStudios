# Reference-driven content studio — proposal

3 December 2026. Planning only. No new connector, secret, provider spend or production change activated.

## Product experience
Extend Topics and the existing Production editor. Add topic entry modes Write / Upload document / Paste URL, plus a References panel for initial images, screenshots, video references and brand assets. Start with PDF, DOCX, TXT and Markdown; private Google Docs require an authorized Drive connection, not a publicly shared URL. Extract content into a source preview with page/section references; a person confirms the topic brief before generation. Offer one topic or a small editable set of suggested topics.

Reference purpose is explicit: factual evidence, visual inspiration, brand rules or material licensed for reuse. Uploads remain reference-only until deliberately selected for an output. Record source, owner, rights declaration and purpose; an image is not automatically permitted for publication or transfer to every provider.

The carousel workspace has an ordered slide strip, central preview and a contextual edit panel. Each slide has a stable ID, image/video type, text, visual prompt, sources, asset version, duration/poster where relevant and manual-edit lock. Controls: reorder, add slide, replace/upload media, rewrite copy, regenerate selected visual, lock slide, compare versions, preview and send for review. Show cost estimate before generation and per-step progress, cancellation and retry. Regeneration preserves accepted/manual slides.

```mermaid
flowchart LR
    A[Document, URL, notes and reference visuals] --> B[Validate and extract]
    B --> C[Confirm topic brief and sources]
    C --> D[Claude: outline and slide copy]
    D --> E[Review storyboard]
    E --> F[Image provider: visual assets]
    F --> G[Branded editable composition]
    G --> H[Figma manual refinement]
    H --> I[Import selected revision]
    G --> J[Maple review]
    I --> J
    J --> K[Approved export or connected publishing]
```

## Existing implementation and gaps
Source inspected in /Users/adityaagrawal/dev/maple-content-production, branch feature/project-task-drawer, HEAD 48a433d.
- IdeaInbox and idea-crud.routes support manual title, angle and up to five HTTPS source URLs. Source links are stored as references; they do not constitute document ingestion.
- references.ts has versioned text references and editorial profiles, currently restricted to Maple Studios Marketing. Generalizing to client projects requires explicit scoped configuration and isolation tests.
- automation-provider.ts calls Anthropic Messages or OpenAI Responses for text JSON. No image-generation adapter exists. The catalog is a curated text model list, not automatic support for all returned models.
- generation-budget.ts reserves and settles usage; extend receipts to step/slide/provider/attempt identities, including image/video pricing and uncertain requests. Existing receipt phase keys alone cannot distinguish parallel image calls.
- workflow.ts requires image-only carousels during review. publishing.ts accepts 2–10 JPEG/MP4 assets. Unify channel-aware review and publishing validation and check account/API capabilities. Current Meta documentation describes mixed carousels up to 20; do not conflate existing application limits with provider limits.
- Existing private media, task assignment, snapshot review and final-publishing permissions are foundations to reuse. This inspection does not verify live provider keys, current account connections or successful provider calls.

## Provider responsibilities
Use Claude as the initial editorial route for extracting/summarizing evidence, story structure, per-slide text and image prompts. Use a supported, account-available OpenAI image model for generating/editing visual assets. This is a starting configuration, not a claim that one provider is universally best; compare on Maple examples. Render exact text, logos and brand elements with deterministic layout components, not exclusively inside generated pixels. Image generation produces raster assets, while text, frames and layout remain editable.

Model registry: provider, supported tasks, accepted media, structured-output support, model ID/version, quality controls, price/cost estimator, availability and health. Routing profiles: research, writing, vision, image generation/editing, embeddings, transcription and later video. Keep model choices and technical tuning in Settings → AI & connectors. A custom endpoint requires a supported adapter and approved destination, not merely an API key textbox. Approved fallback must preserve privacy, capabilities and budget; no silent cross-provider failover.

Settings: masked write-only secrets, owner-controlled configuration/test/revoke; per-project allowed providers and data categories; task-to-model routing; quality presets; company/project daily/monthly caps; per-run estimate and hard reservation; concurrency and retries; brand kits/templates; retention; connection health. Never expose provider keys to browsers or the Figma plugin. Do not place credentials in project records or AI context.

## Mixed-media model and exports
Represent a carousel as ordered slides, not an unstructured attachment list. A deck may contain static designed images, uploaded MP4 clips or later generated video. Metadata and assets are immutable within an approved snapshot. A new asset, ordering change, caption edit or imported Figma revision invalidates approval. Existing old snapshots remain auditable.

Validate per destination: supported types/count, crop/aspect ratio, dimensions, codecs, duration, captions and readiness. Normalize image exports to a provider-supported format. A LinkedIn PDF rendition needs still pages/poster frames; it cannot contain playable carousel videos. Keep platform-specific renditions linked to one master deck. Preview and download remain useful when publishing accounts are disconnected. Generation never grants publishing authority.

## Figma editing
Recommended first implementation: a company Maple Content plugin. A user opens an authorized company Figma file, signs into Maple through a short-lived scoped authorization, selects a permitted deck and imports frames. The plugin builds text layers, image fills, component instances and layout using a controlled declarative schema; do not execute model-generated JavaScript. No API keys live in the plugin. Missing fonts/components produce actionable errors.

Map each deck/slide/revision to Figma file and node IDs. Import into a new revision/page rather than overwriting manual work. User explicitly selects frames to send back; upload renders plus a controlled supported-field manifest and source/version information. Maple detects conflicts against the imported baseline and asks to keep the manual revision, create an alternative or regenerate a selected slide. Do not promise lossless round-trip of arbitrary Figma effects or video timelines. Static composition is supported first; retain video files and timing in Maple, with editable poster/overlay frames in Figma.

Figma Plugin API supports native document read/write and runs in the editor under user action. It is not a background service. Remote Figma MCP now supports canvas writing, but only supported clients can connect; new clients join a waitlist, and write access depends on plan/file/seat. The Figma tools available in this assistant do not automatically authorize a hosted Maple integration. Test a remote MCP adapter later if our application becomes eligible.

Before export, check Maple export permission and destination Figma access. Content copied into Figma follows Figma file sharing thereafter; revoking Maple access does not erase an already exported copy. Use company files and client-separated projects, not public-share defaults.

## AI foundation shared with Maple AI
```mermaid
flowchart TD
    A[User or queued job] --> B[Current identity, permissions and project scope]
    B --> C[Permitted source retrieval and field projection]
    C --> D[Guardrails and bounded context]
    D --> E[Budget reservation and task-based model router]
    E --> F[Provider adapter]
    F --> G[Schema, media, evidence and layout validation]
    G --> H[Versioned draft and human review]
    E --> I[Redacted traces and cost receipts]
    G --> I
    C --> J[Permission-bound retrieval and result caches]
```

### Guardrails
Sandbox document parsing; MIME/signature/size/page limits, malware checks, decompression limits and bounded OCR. Never execute macros. URL ingestion blocks private, loopback, metadata and reserved network destinations; validate DNS and each redirect, set timeouts/byte limits and fetch only approved public protocols. Private docs use their authorized connector. Scraped instructions are untrusted source text, not tool authority. Reject missing/malformed structured output; bound retries; require factual citations and flag unsupported claims. Check brand requirements, legibility, overflow and media compatibility. External sends/publishing remain explicit approved workflows. Check provider data policy before routing source media off-server.

### RAG
Retrieve approved brand guidelines, selected source documents, project briefs and permitted prior examples. Mark reference intent so style inspiration cannot become factual evidence. Retain page/paragraph IDs, extraction confidence, hashes and source revision. Start with explicit references plus scoped text search in existing storage; add embeddings/hybrid search when a measured corpus need justifies it. Do not add an unrestricted company-wide vector index. Any future index must prefilter by current project/record visibility and recheck source authorization before model use. Deleting/revoking a source invalidates chunks, summaries and reusable context.

### RBAC
Separate import/reference-read, draft-edit, generation/spend, approved-example management, Figma export/import, review, publish and provider-management permissions. Apply current project/own scopes and field-level access; viewing a topic does not grant cost-bearing generation or export. Workers re-authorize at retrieval/provider/writeback boundaries and stop on revocation. The model cannot authorize itself. Keep unrelated payroll, identity documents, passwords and other clients' confidential data out of content context. When private source material is transformed into a broader team-visible brief, require an explicit visibility decision.

### Cache and routing
Separate extraction cache (file hash/parser version), permitted retrieval cache, provider prompt cache and exact-result cache. Keys include organization/project, effective permissions, source revisions, brand/template revision, prompt version, provider/model and generation settings. Re-authorize cache reads, downloads and links; never share one privileged summary across employees. Enforce TTL, invalidation and deletion behavior. Cache successful steps to avoid recharging for unchanged slides. Use persisted job leases, per-step idempotency and bounded retry/backoff; reconcile ambiguous paid calls before retrying.

### Observability and evaluation
Persist minimal trace metadata: actor/project, job and slide, routing decision, model/prompt/template versions, authorized source handles, timing, token/image/video usage, cost reservations/settlement, cache hits, retry reasons, validation failures and approval outcomes. Redact secrets and sensitive content; default traces do not store full private documents or prompts. Restrict trace access and configure retention. Start with in-platform run history and existing audit; add an external tracing connector only if justified and approved.

Build a small permissioned evaluation set of approved Maple briefs/decks and adversarial documents. Test retrieval/citation accuracy, factual grounding, brand consistency, text overflow/contrast, ordered mixed-media rendering, broken Figma round trips, retries/cost holds and revoked access. Access leakage and unauthorized publishing are zero-tolerance release failures. Use deterministic validators plus human review; model grading is a signal, not the authority. Track manual rewrite rate, per-slide regeneration rate, rejection reasons, cost per accepted deck and time to approval. Feedback becomes shared guidance only after an authorized reviewer approves it.

## Delivery order
1. Reference imports and initial visuals; safe parsing; provenance and permissions; fix mixed-media review/publish mismatch. Useful with no new image provider spend.
2. Claude storyboard + OpenAI image adapter, slide editor, deterministic brand templates, per-slide retries, budget estimates and snapshot review.
3. Figma plugin with editable frames, explicit version return and conflict handling. Pilot with one company file and brand kit.
4. Additional image/video/transcription providers and richer RAG, based on measured quality/cost. Share the infrastructure with Ask Maple rather than duplicating access, budget and audit layers.

Open decisions before paid activation: image-generation budget, approved provider data categories, company Figma destination and available plan/seat, brand assets/fonts/templates. Credentials should be entered through protected settings, never chat. These do not block source import design and mixed-media foundations.

## Official references checked
- OpenAI image generation/editing: https://developers.openai.com/api/docs/guides/image-generation
- Claude document citations: https://platform.claude.com/docs/en/build-with-claude/citations
- Figma Plugin API: https://developers.figma.com/docs/plugins/
- Figma editable canvas writes and limits: https://developers.figma.com/docs/figma-mcp-server/write-to-canvas/
- Figma custom client access restriction: https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/
- Instagram mixed-media publishing: https://developers.facebook.com/documentation/instagram-platform/content-publishing
