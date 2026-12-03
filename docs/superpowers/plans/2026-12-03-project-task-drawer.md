# Project task drawer implementation plan

**Goal:** Open tasks in a responsive side drawer and refine Projects using the confirmed light Maple theme.
**Architecture:** Keep TaskBoard API calls and permission checks; replace its Dialog with Sheet. Reuse a small ProjectStatus component in list, detail and board; scope theme tokens to maple-projects.
**Tech stack:** Next.js, React, Tailwind, Radix, existing shadcn-style controls.
**Spec:** ../specs/2026-12-03-project-task-drawer-design.md

## Tasks
- [x] Replace centred task dialog, group fields and pin actions. Add dirty-close protection and return focus.
- [x] Apply scoped rose tokens and shared status treatment; collapse secondary milestone/history controls.
- [ ] Run targeted lint, TypeScript and frontend production build. No backend change or new mirrored unit tests needed.
- [ ] Review desktop/mobile drawer, task deep links, cancel/discard, new-task defaults and preserved record capabilities.
- [ ] Commit and deploy verified frontend build with retained rollback; verify production health.

## Review focus
1. New task payload must include unchanged default priority and milestone fields after adding an initial dirty baseline.
2. Escape/outside click cannot discard text silently or close during save.
3. Limited accounts retain disabled edit/review controls; visual labels do not grant permissions.
4. Long titles and small screens retain reachable footer actions and scrolling.
5. Modal selectors and focus restoration work with the existing Radix select portals.
