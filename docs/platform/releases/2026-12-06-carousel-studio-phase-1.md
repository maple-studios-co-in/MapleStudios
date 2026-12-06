# Carousel studio phase 1: new editor and Content page, engine and styles, reel production record

Deployed 6 December 2026, 07:17 UTC at `0ea9e794eaeeb6ef03845ce2fe9d40e2bc93ed09`, from `feature/content-creative-agents`. Previous live revision: `d55336575b03997cb64039ac7863e628ff544373`. Full release: both builds swapped, both services restarted. No dependency or data migration. The release script's allowed paths were widened to include `shared/`.

This is phase 1 of the goal in `docs/platform/carousel-studio-goal.md`. It merges three side branches, each reviewed independently before release: `dev/carousel-engine-bca5d3`, `dev/carousel-editor-007fc9`, `dev/reel-production-7d7bc8`.

## Changes

- **Carousel editor.** The tabbed form is replaced by a workspace: slide rail (add, duplicate, delete, drag to reorder), a large canvas with click-to-edit heading, body and footer, an inspector (Content, Design, Image), undo and redo, keyboard shortcuts, zoom, full screen, and visual layout and style pickers. Generate, Results and Export open as dialogs. Details: `carousel-editor-notes.md`.
- **Content page.** New header with project switcher and primary action, production flow, board and list.
- **Layouts.** Twenty choices: Classic, the six earlier layouts, six new typographic ones (headline, numbered list, big number, comparison, testimonial, closing call) and seven full-bleed image layouts with text panels. All render in the browser, the Canva deck file and the Figma plugin. Older decks render as before.
- **Styles.** Thirteen built-in style packs.
- **Image request.** Size (square or portrait) and quality (low, medium, high) are options with their own budget holds; defaults are unchanged (square, low, $0.30). Up to three reference images from the same project can be sent with a style. Up to ten illustrations per run. Details and the prices read: `carousel-engine-contract.md`, `complete-carousel-generation.md`.
- **Reels.** Beats and shots, on-screen claims with sources, an asset register with licences and a credits line, CSV sound cue import, stills review rounds, a warning with a recorded override when the final MP4 is attached from Reel studio without approved stills, and a larger production package. Details: `reel-workflow.md`.
- **Plugin download** rebuilt for the new layouts.

## Reviews before release

Three independent read-only reviews. No blocker in the reel or engine branches; one narrow blocker in the editor (keyboard shortcuts and dialog buttons ignored the item-level lock during a handoff action), fixed by the editor session before release. Other findings fixed: a paid draft could be discarded for an over-long button or spec line; reference images are now limited to the run's own project; the reference call has its own checks and budget; the provider's complexity setting is pinned; claim links and dates are checked in the browser as on the server; focus and render-queue defects in the editor.

## Verification

- Local, on the merged code: type-checks and lint clean; frontend 128; plugin 34; production build; backend 1,010 of 1,011 in the full run, the one failure (`growth-access.test.ts`) passing 30 of 30 twice when run alone.
- Server candidate: backend suite 1,010 passed and 1 skipped across 99 files, both builds passed, dependency manifests identical.
- Release: backups taken and authenticated (`pre-carousel-0ea9e794`, `cms-0ea9e794.enc`); 17 web routes, `healthz`, `readyz` and the five live checks passed.
- Public HTTPS: `/`, `/terms`, `/privacy`, `/admin/content`, `/admin/connections`, `/admin/content/settings` and the plugin download returned 200; the downloaded zip is byte-identical to the committed one. Frame attachment is still switched on.
- Live, as owner:
  - The Content page loaded with the new header, production flow and board for the synthetic project and for Maple Studios Marketing.
  - On synthetic item `6b1184766a3e7a56fe8ace71` the workspace loaded: both slides in the rail, the canvas with the attached test image, the inspector. The Design section listed all twenty layouts with rendered thumbnails and thirteen styles. Applying "Side panel, right" drew the image full-bleed with the copy on a curved panel; undo returned the deck to "Saved". Nothing was saved.
  - On a Marketing carousel item the Generate dialog showed the style gallery with rendered samples; an estimate for five slides and three illustrations returned a reservation of $1.0585 with the resolved brief. Nothing was generated.
  - A reel item's Design stage showed the reel storyboard with the new plan controls and the production package button, with no error.

Not verified: any real generation (copy, images, the new size and quality holds, reference images); the new layouts sent to Canva or built in Figma from the released plugin; drag to reorder, in-place typing, keyboard shortcuts and the Export dialog by hand; phone width; the reel record's write paths (claims, register, cue import, stills rounds, final MP4) against the live site; a person other than the owner.

## State to be aware of

- The editor has no control yet for image size and quality; runs use the project defaults (square, low). Wiring that in is phase 3.
- Every estimate, preview and generated-but-unapplied result from before this release is unusable.
- Ten illustrations at high quality and portrait size would be held at about $9.80, above the $5 per-run cap, and is refused unless the cap is raised.
- People with generation access now see each style's colours, summary, favoured layouts and example copy.
- The stills warning covers only the final MP4 attached from Reel studio. Attaching an MP4 from the channel tab, and submit, approve and publish, do not check stills.
- Moving a draft to another channel leaves the reel's production record on the old channel.
- The engine session's question about adding a condensed display typeface is unanswered.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/carousel-studio-0ea9e794/`. Bundle, scripts and logs: `/home/deploy/private/carousel-studio-release/`. Previous builds: `.next-before-0ea9e794` and `backend/dist-before-0ea9e794`. Rolling back means stopping both services, restoring those two directories, checking out `d553365` and restarting. Decks saved with a new layout or the new slide fields would be refused by the previous code's stricter slide checks, so roll back only before such decks exist or accept that they cannot be opened until rolled forward again.
