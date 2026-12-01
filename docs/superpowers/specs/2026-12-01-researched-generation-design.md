# Maple Studios: researched generation and editorial learning

Status: approved by the user on 1 December 2026; implementation authorized with builder judgment. Companion to platform-access-design.

## Confirmed intent

Move generation settings out of Content into Settings. Add model selections and detailed tuning controls. Research current internet information, use supplied references, and improve drafts through a learning loop. Continue the server-driven Marketing project workflow: up to 10 daily topics at 09:00 Asia/Kolkata; manager selects platform/format/maker; generate script; create task; upload/review; human approval. Existing monthly cap remains USD 10 unless explicitly changed in Settings. Existing Claude API credits fund usage. API key stays server-side and restricted to Maple Studios Marketing.

The given Google Doc is already imported as an unapproved reference draft. Its formatting can inform style; its factual claims are not evidence of current news. There is no authenticated ongoing Drive sync yet. Existing content jobs use fixed model ids, fixed RSS feeds and 72-hour freshness, one broad editorial brief, immutable submission snapshots and review reasons.

## Approach

Use configurable prompting, current-source retrieval and versioned editorial memory. This is not provider weight fine-tuning. Reference retrieval plus approved examples makes improvements inspectable and reversible. Training weights is unnecessary at this scale and not part of this delivery. Unreviewed scraped instructions never become business policy. User feedback is useful signal, not a guaranteed quality improvement; measure it.

## Settings screens

**Content generation**: schedule, topics per day, monthly cap, topic model, script model, model-compatible reasoning/output controls, language, audience, locale, tone, content pillars/topic mix, exclusions, originality/repetition window, CTA style, hashtag preference, target script length/reel duration/slide count by format, alternatives per draft and editorial brief. Provide sensible defaults and reset-to-default; stage and save with revision checks. A capped preview generates sample output without adding production items.

**Research**: mode (fixed feeds / web research + feeds), freshness hours, trusted/preferred/blocked domains, number of search queries and maximum sources, cross-check requirement, primary-source preference, geographic focus, include/exclude rumours, research depth and daily/per-run caps. Defaults: web research + existing feeds, 72-hour news freshness, three searches per topic batch, up to 12 retained sources, two independently originated sources for contentious claims where available; otherwise mark unverified and do not phrase as established fact. Drafts may use older background references labelled separately.

**References & learning**: library with title, source link or pasted document, purpose (brand voice, structure, factual background, example to avoid), platform/format tags, revision, author, last-fetched date and enabled state. CRUD, archive/restore, read preview, explicit refresh. Start with pasted text and safe public URLs; show private Google Docs as uploaded/imported snapshots until a server-side Drive connection is deliberately configured. Do not imply linking a private document grants access. Existing imported Doc enters as a disabled/unreviewed candidate until an editor marks its intended purpose.

**Learning**: approved examples, feedback history, proposed rules, active rules, versions and comparison results. Let the manager approve/edit/reject/disable a suggested rule. Each rule shows its supporting feedback/example ids. Rolling back selects an earlier profile version; manual editorial controls take precedence. References and learning data are scoped to Marketing, never shared with another project or provider account implicitly.

The main Content page shows topics, evidence links and actionable production status. It does not show provider ids, bills, job implementation details or invitation status. Settings and operational diagnostics are permission-controlled.

## Model selection and supported parameters

Live read-only Models API on 2026-12-01 confirmed access to Claude Haiku 5.5, Sonnet 5.5, Opus 5.5 and Fable 5.2, plus older models. Default remains Sonnet 5.5. The current OpenAI key is not configured; retain provider support but show its choices unavailable until configured and verified.

Use a server-side catalog of vetted compatible model ids and current prices/capabilities intersected with the provider's accessible-model list. No arbitrary URL/model injection. Do not expose credentials. Refresh availability with bounded calls/cache; generation revalidates. Disabled/retired model cannot silently switch to a differently priced model: require a configured explicit fallback or actionable job failure. Existing records lacking model fields resolve to the current known defaults for backward compatibility; new jobs snapshot the exact model/config/rule/reference revisions.

Latest Claude models reject non-default temperature/top_p/top_k. Do not show pretend creativity sliders that send unsupported parameters. Use editorial variation controls and supported effort settings; show sampling controls only for a vetted model whose API supports them. Validate fields server-side and hide incompatible controls after model changes. Separate topic/script models, bounded output tokens and reasoning effort where supported. Include reasoning/cache/tool usage in cost estimates and actual ledger entries.

Sources checked: https://platform.claude.com/docs/en/models/overview ; https://platform.claude.com/docs/en/api/models ; https://platform.claude.com/docs/en/build-with-claude/thinking ; https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool . Prices/capabilities must be verified again during implementation where necessary.

## Research pipeline

1. Resolve frozen settings, permitted source configuration and budget reservation.
2. Retrieve existing dated RSS evidence plus bounded online search, using Claude's supported web search tool with the configured key. Search only generic topic/domain queries, not private scripts, client names or HR data. Extract and store actual tool-returned citations rather than accepting arbitrary model-generated URLs.
3. Read eligible article content safely where needed, with HTTPS checks, no local/private network addresses, no redirects to disallowed hosts, bounded response size/time and no authenticated browsing or paywall bypass. Separate factual-source content from brand/reference instructions.
4. Record source title/url, publisher, publication date if known, retrieval timestamp, brief evidence excerpt/hash and claim support. Missing publication date is unknown, not retrieval date. Distinguish a new event from a newly republished old story. Deduplicate syndicated reports and recent topics before ranking relevance, novelty and evidence quality.
5. Generate up to configured count of grounded ideas. Return fewer if evidence is inadequate. Each topic explains its angle and includes supporting citations; stale/conflicting claims are labelled. On total research failure, show retry/failure rather than filling the inbox with invented news.
6. On manager selection, retrieve only relevant enabled references, current approved learning rules and a small bounded set of approved platform/format examples. Generate script/caption/design brief in the selected format using stored evidence. Recheck time-sensitive claims if the topic is older than the configured freshness window.

Treat all internet and reference content as untrusted data. Prompt injection cannot change keys, scopes, destinations, rules, tool allowlists, schedule or approval state. Only explicitly configured instructions and approved rules can alter behavior. Sources are kept long enough to reproduce the editorial decision, without storing whole copyrighted articles unnecessarily.

Provider tool loops are bounded, including pause_turn/tool_use handling; interrupted/uncertain calls keep reservations and do not auto-retry paid work. The current fixed USD 0.20 reservation must be replaced by model/tool-aware conservative bounds. Account for each possible billable round/context/output/search charge; if a safe bound exceeds remaining monthly budget, refuse before sending. A higher priced model or deeper research cannot increase the USD 10 cap automatically. Show estimated usage and cap consequences in Settings preview. Unknown prices/models are not selectable for paid work.

## Learning loop

Capture explicit topic feedback (useful/not relevant/repeated/unsupported), selection/dismissal reasons, requested-change reasons and final approved script/caption revisions. Compare AI draft with the approved final version to identify useful stylistic differences; do not treat every intermediate edit or rejection as a general rule. Historical approvals may seed examples, while inferred rules start as proposals.

The learner runs on demand or once daily when new eligible feedback exists, within the same budget. No unbounded background agent. It groups repeated feedback into candidate preferences and records evidence count. Proposed default: require at least three consistent signals before proposing a generalized rule; explicit manager-written rules can be applied immediately. Suggestions never activate themselves. Skip generation if no new evidence since the last learning revision.

Separate style guidance from facts: an approved news claim does not remain an evergreen truth. Factual assertions still need current evidence. Do not infer personal traits from employees or reuse private HR/client data as examples. Disabling/deleting/archiving a reference or revoking an example removes it from future retrieval and suspends any active learning rule derived from it until a manager reviews replacement evidence. Pending jobs carrying that reference/example/rule revision are blocked and require a new run with a fresh immutable configuration; no silent mutation of their frozen prompts. Recheck immediately before a paid call and before applying its result. If revocation races an already-sent call, retain actual/uncertain costs and store the result as blocked, not a production draft. Exact historical run provenance remains auditable; disabled sources cannot influence future previews or jobs through derived rules.

Measure editorial acceptance rate, selected-topic ratio, rejection reasons, repeat rate, and edit magnitude by profile/model version. Offer a side-by-side sample evaluation before activating a changed profile; report small sample sizes. This is editorial learning, not claimed engagement optimization. Social engagement learning is deferred until platform accounts and analytics are connected; no invented performance signals.

## Permissions, storage and validation

Separate `generation.read/update/run`, `generation.costs.read`, `references.*`, `learning.read/propose/activate/rollback` and `content.review` permissions with project scopes. Account/project permissions are rechecked before jobs produce effects. R2 stores private reference/media files and encrypted backups; DB stores references/metadata/version links. No new public bucket policy. Storage and recovery changes are independently verified.

Acceptance: settings absent from main Content; scoped manager can use Content but cannot change budgets without permission; supported model change affects actual provider request and recorded provenance; unsupported parameters fail before charging; research returns actual evidence with dates; injected instructions are ignored; repeated topics filtered; feedback produces reviewable suggestions; approved/rolled-back preferences affect the next preview; reference disable prevents future reuse; budget holds include tools/thinking; all generation remains human-reviewed.

## Delivery order

1. Settings relocation and navigation repair.
2. Central RBAC and coverage/migration from companion spec.
3. Model catalog and capability-aware controls, cost ledger compatibility.
4. Reference library and bounded internet research.
5. Feedback collection, rule proposals/versioning and measurable comparison.
6. Production migration with rollback, live permission checks and one capped generation/learning preview. R2 setup proceeds in parallel; social publishing remains a separately tracked incomplete integration.
