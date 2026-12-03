# Workspace terms, creative-connection privacy and phone fixes

Deployed 3 December 2026, 19:05 UTC (4 December IST) at `1d5afeaadaf6c7702720197d490bd5c0975bb567`, from `feature/content-creative-agents`. Previous live revision: `804f6612a429f13d726e7d4133f909eb3664bcd0`. Frontend-only: the API build, its dependencies and the database were not touched and the API was not restarted.

## Changes

- New public page `/terms` (Workspace terms, version 1.0, effective 4 December 2026).
- `/privacy` names the operating entity and notice address, adds a Canva and Figma connections section, lists Resend for platform email and Anthropic as the current AI provider, and explains disconnecting a creative account.
- `/data-deletion` covers Canva and Figma connection requests.
- Shared policy facts (operator, address, contact, version, dates) live in `src/lib/legal.ts`.
- Content: the Brief → Publish stepper keeps the current stage in view when it scrolls sideways on phones.
- Admin header: Menu, View site and Sign out are 40px tall below the desktop breakpoint.
- Design handoff panel: shows the signed-in person's Figma connection state and disables the Figma check when that account is known to be disconnected.
- The checkout also brings the server's working copy of `operations/content/local-backup.mjs` to the `72693b3` version (a lazy import of `media.mjs`), which the nightly Content R2 job at 20:45 UTC runs from this directory.

## Policy defaults the owner should confirm

The owner asked for the pages after the decision prompts went unanswered, so the text uses defaults: operator and address from the production Company & templates record (sole proprietorship trading as Maple Studios); `admin@maplestudios.ai` as contact; invited adults (18+) only; notice-based acceptance with no click-through; current retention behaviour with no fixed purge periods; no governing-law, liability or deadline clauses.

## Verification

- Local: typecheck, lint on changed files, 48 frontend helper tests, 12 reviewer/permission backend tests and 9 operations backup tests passed. The full backend suite was not re-run because no backend runtime file changed since `804f661`.
- Server candidate: frontend tests, operations tests and the production frontend build passed in the verification checkout with no environment file. The release script asserted that runtime backend code, `public/`, `shared/` and every dependency manifest were identical to the previous revision.
- Swap: web stopped, build swapped, revision checked out, web restarted. `/terms`, `/privacy` and `/data-deletion` returned 200 with the expected new text; `/`, `/contact`, six admin routes and the Figma plugin download returned 200; API `healthz` passed. The existing access and creative-connection live checks passed with zero provider calls and zero content writes.
- Public HTTPS: `/terms`, `/privacy`, `/data-deletion`, `/` and `/admin/connections` returned 200 and the pages show the new operator, date and Canva/Figma text.

Not verified: the three admin UI changes were not visually checked in the live build after release, and the first nightly R2 backup run with the updated script has not yet been observed.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/policy-pages-1d5afeaa/`. Bundle, scripts and build logs: `/home/deploy/private/policy-pages-release/`. The previous build is retained as `.next-before-1d5afeaa`; rolling back means stopping web, restoring that directory as `.next`, checking out `804f661` and restarting web. No backup was taken for this release because no data or API code changed.

## Vendor listings after this release

Canva Draft: Terms and Privacy URLs now point at the live pages and the three Privacy and data management answers are saved; required actions are down to 7 (walkthrough video, reviewer login, the Security requirements confirmations, developer details and two owner attestations). Neither app was submitted.
