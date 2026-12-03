# Personal creative connections — 3 December 2026

Deployed application commit `b05d71f10d76e09ac40b8357fcd0d5aca76af4ea` from `feature/content-creative-agents`; previous application `1534ddb`.

Every active individual can access `/admin/connections`, independently of generation settings grants. Canva and Figma authorizations are private to that Maple user. Owner developer app configuration and existing content permissions remain separate. Figma supports transient linked-file metadata reads; editing remains in Figma/plugin. Provider apps are not yet configured or authorized, so real provider pilots remain pending.

Validation: 56/56 targeted tests passed across connector, personal Figma, admin navigation, route inventory/coverage, content API and proxy access suites. Frontend/backend type checks and scoped lint passed. Both production builds passed in the isolated VPS candidate. An independent review caught stale Figma metadata after link replacement; the final implementation clears details and rejects late responses after scope/link changes.

Encrypted backup authenticated and gzip decoded successfully before release: `pre-carousel-b05d71f1.archive.gz.backup`. The initial release attempt stopped before service changes because the separate authentication receipt had not yet been generated. Verification then completed and the guarded release succeeded. Backup verification is local, not an offsite restore claim.

Live checks passed for owner and ordinary-member personal connection endpoints, hidden company credentials, unauthenticated denial, existing scoped content reads, web and API readiness. Release pause cleared, dependencies unchanged, previous builds retained. Evidence: `/home/deploy/private/content-studio-b05d71f1/`.

No provider account authorization, paid provider calls, publishing or company content edits were performed. Browser inspection of this follow-up was not performed because the Canva sign-in handoff remains pending. Live health/API checks and production builds were performed.

The editor supplied `https://claude.ai/artifact/Ww8obgDXUmhWZpsaBF9Q38`; retrieval failed. No workflow contents were inferred. User was asked for pasted steps or prompts so implementation can be based on the actual workflow.
