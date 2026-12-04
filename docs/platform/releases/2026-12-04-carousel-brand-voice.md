# Carousel brand voice and brief gap-filling

Deployed 4 December 2026, 08:20 UTC at `591b60583c028313f7b644b5e892bbb321b5b4cc`, from `feature/content-creative-agents`. Previous live revision: `0b37e8d6351dd5ab7eb7555cb0d73aaa93ee8c79`. Full release: the API and web builds were both swapped and both services restarted. No dependency or data migration.

## Changes

- Carousel generation now receives the project's approved copywriting skills under the Script assistant's rules (owner-activated only, learning-read permission, up to six, bounded size). The estimate names the skills used; their text is never returned to the browser.
- The estimate resolves the brief before any spend and shows it: audience, takeaway, goal, call to action, platform and proof, each marked as set by the requester, taken from the item, assumed, or not set, with a plain list of gaps.
- A new optional section, "Tell the generator more", accepts audience, takeaway, goal and next step. Editing one requires a fresh estimate.
- The generator's fixed instructions describe carousel structure and state that facts are never assumed; with no source it writes without statistics, named results or quotations.
- Results carry reviewer notes (takeaway, assumptions, proof wanted per slide, decisions) and extra warnings from a free deterministic check: unsourced figures, repeated ideas, headings over 60 characters, a closing slide with no next step.
- The prompt takes the brand name from the project's creative settings. Generation is still limited to the Maple Studios Marketing project.

See `docs/platform/complete-carousel-generation.md` for behaviour and `docs/platform/copywriting-skills/` for the skills.

## Verification

- Local: typecheck and lint clean; 48 frontend helper tests; full backend suite 94 files, 908 tests passed, including 12 new tests in `carousel-brand-voice.test.ts`.
- Server candidate, with no production environment file: backend suite 907 passed and 1 skipped, backend build and frontend build passed. Dependency manifests were asserted identical to the previous revision.
- Release: preflight found no pending content work. With web and API stopped, an encrypted CMS backup and an encrypted database and media backup were taken and authenticated (`pre-carousel-591b6058`, `cms-591b6058.enc`). Writes were paused, both builds swapped, the revision checked out, services restarted and the pause cleared.
- After restart: 17 web routes and API `healthz` and `readyz` returned 200. The existing live checks passed with zero writes and zero provider calls: content access, creative connections (now reporting six skills in the library), sales scope across eight accounts with seven denied, proposals, and enquiry context.
- Public HTTPS: `/`, `/terms`, `/privacy`, `/admin/content`, `/admin/connections` and a walkthrough video returned 200.
- Live, as owner, on a real carousel item: the estimate returned the resolved brief (audience and takeaway not set, goal and call to action assumed, platform from the item, one factual source), no active skills, and a reservation of about $0.087 for five slides without illustrations. Supplying an audience changed the brief and the estimate token. The new section and panel were seen in the Carousel studio screen.

Not verified: real generated output. No generation was run, so the quality of copy, the reviewer notes and the new warnings have only been exercised with a stand-in provider. An approved item correctly refused an estimate.

## State to be aware of

- The six imported skills are still **proposed**. Until an owner activates them, the estimate reports that no writing skills are active and carousels are guided only by the style profile and brand settings.
- Activating skills increases the reservation because their text is part of the request.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/carousel-voice-591b6058/`. Bundle, scripts and logs: `/home/deploy/private/carousel-voice-release/`. Previous builds are retained as `.next-before-591b6058` and `backend/dist-before-591b6058`. Rolling back means stopping both services, restoring those two directories, checking out `0b37e8d` and restarting; job records written by the new code only add optional fields that the previous code ignores.
