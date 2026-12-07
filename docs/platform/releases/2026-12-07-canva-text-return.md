# Bringing text edited in Canva back into Maple, with Terms 1.3

Released on 7 December 2026 from `feature/content-creative-agents` in two parts, then switched on. Approved by the owner in session: the feature ("make it live"), and the wording for Terms 1.3 and the privacy notice.

| Part | Revision | Time (UTC) | Kind |
| --- | --- | --- | --- |
| Feature, switched off | `b03ed844a4326f0ecceb6747a6824878a80e5a69` | 14:38 | Full release: both builds swapped, both services restarted. Previous `86b2629`. |
| Terms 1.3 and privacy wording | `ce49b30169ca29cdd7fa73a705df76960a6e5ae4` | 14:42 | Frontend only. Previous `b03ed84`. |
| Switch on | `CANVA_EDITABLE_RETURN_ENABLED=true` in the API environment, API restarted | 14:43 | The previous environment file is kept beside it as `.env.before-canva-return-20261207`. |

No dependency change and no data migration.

## What it does

For a design made with **Send saved deck to Canva**, a person can choose **Read text from Canva** in the handoff panel. Maple asks Canva for a PowerPoint export of the linked design with that person's own Canva connection, reads the text boxes, and lists what changed against the saved slides. Nothing is saved until the person applies it. Only text comes back; images, colours, fonts, moved boxes, new text boxes, and added, removed or reordered pages are refused or left in Canva. Details, mapping rules and limits: `canva-editable-return.md`.

## Reviews before release

Two passes by an independent read-only reviewer. No blocker in either. The first found the mapping too lenient (an added box merged into an edited field, swapped pages with similar copy accepted, a second return from the same design refused wrongly) and several smaller reader defects; all were fixed with tests. The second found that the new page-order rule refused ordinary edits when another slide was short or empty, and one remaining case of an added box being merged; both were fixed with tests (`b03ed84`). The second round of fixes was read by this session and covered by tests, not re-run by the reviewer.

## Verification

- Local, on the merged code at `71b0f7b`: type-checks and lint clean; frontend 161; plugin 34; backup tooling 9; backend 1,087 of 1,087 across 104 files; production build. At `b03ed84`: backend type-check clean; the three Canva test files and the route manifest test, 44 tests.
- Server candidate for `b03ed84`: 1,092 backend tests passed and 1 skipped across 104 files; both builds passed. Release: backups taken and authenticated (`pre-carousel-b03ed844`, `cms-b03ed844.enc`); routes, `healthz`, `readyz` and the five live checks passed.
- Server candidate for `ce49b30`: 161 frontend tests and the production build. Release: the new Terms and privacy text found on the served pages; routes and both access checks passed. Public HTTPS shows "Version 1.3 · Effective 7 December 2026".
- After the switch: `readyz` and `healthz` 200, all three services online.

## Live test, as owner, on the synthetic item

Item `6b12989262317601168d1e95` ("Canva deck send review — synthetic carousel") in the synthetic review project, linked to design `DAHcwheuWFw` in the company Canva account. No AI generation, no publication, no client data.

1. **Formats, before the switch.** The read-only route returned `pptx: "all_pages"` for the design, from Canva's API.
2. **Unedited read.** "The text in Canva matches the saved slides. There is nothing to bring back." No changes, no notes.
3. **Two edits made in Canva** (slide 1 heading "check" to "test"; slide 2 body "editable" to "changed"). Read: exactly those two changes, with old and new text. Applied: the notice appeared, the deck went to revision 3, both slides showed the new text and were marked protected from AI.
4. **Second return from the same design** (slide 1 body "integration" to "connection"). Read: one change only, the new one. Applied: revision 4.
5. **Refusals, nothing changed each time.** A text box added in Canva: "Slide 1: the text box “Limited offer ends Friday” in Canva is not where any of this slide's text was sent and does not match any of it…". A page added in Canva: "The Canva design has 3 pages but the deck that was sent has 2 slides: page 2 looks new…". Both additions were then removed in Canva.
6. **End state.** A final read reports no changes. The saved deck holds the three applied edits and no stray text. The API log shows no unforeseen reader error.

Steps 2 to 4 were run through the panel; step 5 and the final read called the same routes from the signed-in page.

Not verified live: a deleted heading and a deck edited in Maple after sending (both covered by tests only); any layout other than Classic; lists, comparison columns, spec lines, buttons, multi-paragraph bodies, non-Latin text and slides with images; a deck sent after today's release; a person other than the owner; a Canva account other than the company's.

## State to be aware of

- The feature is on for everyone who can update a content item and has their own Canva connection.
- Terms are at version 1.3, effective 7 December 2026. Account holders have not been told by email about versions 1.1, 1.2 or 1.3.
- The Canva listing's long description and scope rationale on the developer portal have not been updated with the approved sentence yet.
- The synthetic design `DAHcwheuWFw` and the synthetic item now carry the three test edits.
- The release server has 4.6 GB free. The release scripts refuse to run under 4 GB, so the next release will probably be refused until old builds are removed, which needs the owner's approval.

## Evidence and rollback

Receipts: `/home/deploy/private/canva-return-b03ed844/` and `/home/deploy/private/terms-1-3-ce49b301/`. Scripts and logs: `/home/deploy/private/canva-return-release/` and `/home/deploy/private/terms-1-3-release/`.

To switch the feature off without a release: remove the `CANVA_EDITABLE_RETURN_ENABLED` line from the API environment (or restore `.env.before-canva-return-20261207`) and restart the API. The routes then answer 404 and the panel hides the action. Text already applied stays in the saved slides. If it is switched off for good, the Terms and privacy wording should be taken back in a frontend release.
