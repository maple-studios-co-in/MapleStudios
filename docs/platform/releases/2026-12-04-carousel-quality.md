# Carousel second pass and the $0.30 illustration hold

Deployed 4 December 2026, 18:10 UTC at `a07a55181df4307f77192ec422252832de7e44f1`, from `feature/content-creative-agents`. Previous live revision: `eb6bedade40af8b1193a2b6527ce34e9e4df905a`. Full release: the API and web builds were both swapped and both services restarted. No dependency or data migration.

## Changes

- **Brief resolved from project settings.** Audience and call to action are filled from the request, then the item, then the project's saved editorial settings, then an assumption. Someone without permission to read generation settings sees that a value is set in the project settings, not what it says.
- **One question before spend.** A one-word topic with no brief and no topic angle is refused, with nothing reserved, until a takeaway or a fuller brief is supplied. The estimate is marked not ready and shows the question.
- **Brief and skills are confirmed in the estimate.** The resolved brief is editable beside the cost, with **Update estimate** when a line changes. Under **Writing skills** the requester keeps automatic selection or ticks specific skills, or none.
- **Structure as data.** Each slot carries a role and task, illustration slots are marked, and each layout states how many characters it holds.
- **Self-check and one repair.** The draft is checked; if the check finds a problem, one repair request is sent inside the same reservation (about $0.05 on the current model). It is skipped when the remaining hold cannot cover it. A failed or ambiguous repair stops the run; nothing is retried.
- **Closing slide check** for a real next step.
- **No fixed brand name** in the carousel, illustration and storyboard prompts; the name comes from the project's creative settings. Generation is still limited to the Maple Studios Marketing project.
- **Illustration hold lowered from $2 to $0.30 per image.** Three or more illustrations used to exceed the $5 per-run cap before anything was sent. The derivation is in `backend/src/modules/content/studio-settings.ts` and `docs/platform/content-studio.md`. It is a chosen bound, not a quoted price; the charge recorded is always the provider's reported usage.

Behaviour: `docs/platform/complete-carousel-generation.md`.

## Verification

- Local: type-check clean on both sides; frontend 53 tests; backend 948 tests with no failures on the second of two full runs. Earlier full runs had one-off failures in files this release does not touch (`business-documents.test.ts` once; `templates.test.ts` and one other once; all "expected 404 to be 201"). Each passes when run alone, and the server run below had none.
- Server candidate, with no production environment file: backend suite 947 passed and 1 skipped across 96 files, backend build and frontend build passed. Dependency manifests were asserted identical to the previous revision.
- Release: preflight found no pending content work and no open reservations. With web and API stopped, an encrypted CMS backup and an encrypted database and media backup were taken and authenticated (`pre-carousel-a07a5518`, `cms-a07a5518.enc`). Writes were paused, both builds swapped, the revision checked out, services restarted and the pause cleared.
- After restart: 17 web routes and API `healthz` and `readyz` returned 200. The existing live checks passed with zero writes and zero provider calls: content access, creative connections, sales scope across eight accounts with seven denied, proposals and enquiry context.
- Public HTTPS: `/`, `/terms`, `/privacy`, `/admin/content`, `/admin/settings` and `/admin/connections` returned 200.
- Live, as owner:
  - Creative settings → Models & budget shows "Conservative reservation: $0.30 per image". Saved caps were read and not changed: $5 per run, $10 per day, $10 per month.
  - On a real carousel item in Maple Studios Marketing, an estimate for five slides and five illustrations returned a reservation of $1.6447, including up to $0.0527 for one repair pass. Before this release the same request was refused for exceeding the per-run cap.
  - The estimate showed the resolved brief: audience and next step "from the project settings", takeaway not set, goal assumed, platform and one factual source from the item. The Writing skills picker was shown with automatic selection on and reported no approved skills.
  - Nothing was generated and nothing was saved on the item.

Not verified: real generated output. No generation was run, so the copy, the repair pass, how often it fires and what an illustration actually costs have only been exercised with a stand-in provider. Editing a brief line and **Update estimate**, the explicit skill choice, the one-word-topic refusal and the masked view for a person without generation-settings access were not clicked through live; they are covered by tests only.

## State to be aware of

- Previews generated before this release can no longer be applied, because the request fingerprint now includes the project settings and the structure. The item used for the live check had no earlier generation requests.
- The six imported copywriting skills are still proposed. Together they are about 28,400 bytes against the 24,000-byte bound, so one would be shortened if all six were active; the suggestion on the table is to leave `carousel-self-check` inactive.
- The closing-slide check is a word list, so it can miss an unusual call to action or pass a weak one.
- `feature/figma-carousel-production` (four commits) is not reviewed, not merged and not in this release.
- The local branch is ahead of GitHub until the owner pushes.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/carousel-quality-a07a5518/`. Bundle, scripts and logs: `/home/deploy/private/carousel-quality-release/`. Previous builds are retained as `.next-before-a07a5518` and `backend/dist-before-a07a5518`. Rolling back means stopping both services, restoring those two directories, checking out `eb6beda` and restarting. The previous code ignores the confirmed-brief and repair fields stored on newer runs; the hold per illustration would return to $2.
