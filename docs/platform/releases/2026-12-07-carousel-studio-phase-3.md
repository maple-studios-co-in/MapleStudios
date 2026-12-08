# Carousel studio phase 3: simpler creation, text on the image, collage cover, polish

Deployed 7 December 2026, 21:14 UTC at `21efc0bec03839e9363e53fbb4aced000923d38c`, from `feature/content-creative-agents`. Previous live revision: `ce49b30169ca29cdd7fa73a705df76960a6e5ae4`. Full release: both builds swapped, both services restarted. No dependency change and no data migration. Approved by the owner in session ("Yes, merge both", "Yes, release it").

This is phase 3 of the goal in `docs/platform/carousel-studio-goal.md`. It merges `dev/carousel-engine-bca5d3` and `dev/carousel-editor-007fc9` (merge commits `17dae12`, `3a11ce9`, `8fc2dda`). The detail is in `carousel-engine-contract.md` section 10 and in `carousel-editor-notes.md` from "Phase 3" onwards.

## Why

The owner asked for the cover collage and a polish pass, then reported two things from the live site: an image added to a slide sat in a box and the text could not be put on it, and making a carousel "through AI or any other means" was too complex. Counted on the live site, an AI carousel took about fifteen steps across five screens, and the layouts that put text on an image were below the fold of the layout list.

## Changes

- **One box to start.** "Make a carousel" on the Content page asks what the carousel is about and shows the styles. It creates the item (title from the first line, Instagram, owned by its maker where they may assign) and opens the designer. The full New content form stays.
- **One cost screen.** "Generate with AI" opens on the cost with the project's defaults; slide count, illustrations, size, quality, character, style and skills are under "More options"; a missing audience or takeaway is asked for there. One confirmation. Nothing is set aside or spent before it. The result is offered above the slides ("Use this carousel"); Results remains the history.
- **People who cannot generate** get the same box, starter slides and a short guide, with the reason, and no generate control.
- **A next step** is shown above the slides: generate or write, save, put the text on the image, export or send for review.
- **Text on the image.** Layout sections come from layout data: "Text on the image" first when the slide has a picture, "Text only", "Cover from the deck's pictures", and "Original layouts" last. A slide whose picture sits in a box offers "Put the text on the image" (one undo step). Applying a style says the layout stays and offers the style's layouts.
- **Collage cover** (`collage`): an opening slide tiled from up to four still images on the deck's other slides, worked out when drawn, nothing stored, no image generated. The same in the browser, the Canva deck file and the Figma plugin. A run that opens on one assigns it no illustration; a single image for such a cover is refused before anything is reserved.
- **Closing keyword** (`keyword`) and **soft panels** (`surface: "soft"`): available to a style that names them. No built-in style does, so built-in styles generate as before.
- **Style reference images** are chosen by thumbnail (new owner-only route `GET /api/v1/content/studio/styles/reference-images`).
- **Kept brief.** When a result is used, the audience typed for that run is saved to the item's brief if it was empty, and the takeaway is kept with the deck (`studio_brief_saved` in the history).
- **Polish.** The slide is drawn larger in the item drawer; the drawer covers the window in the designer; step labels wrap instead of truncating; tooltips and names on icon buttons; plain wording ("set aside", "slide copy", "Generate part of it"); the Canva text return keeps its place after applying; phone-width fixes.

Left out, with reasons: panel grain (cannot be made the same in the three places) and a condensed typeface (the site's condensed face is licensed for the website only; no openly licensed face was added).

## Reviews before release

Two independent read-only reviews, one per branch. No blocker in either. Engine, five findings fixed with tests: an image could be bought for a collage cover that never shows it; the repair pass could move `collage` or `keyword` onto a middle slide; `keyword` was offered to every style; a keyword that wraps passed the fit check and then drew differently in the three places; and the editor had to ship with the engine. Editor, nine findings fixed, six with tests: the result line told people to save, which makes a paid result unusable; re-check and confirm shared one button position; no way to re-check after a refused confirm; the box could open Generate where it had said AI was not offered; and smaller state and focus defects. The fixes were read by this session and covered by tests, not re-run by the reviewers.

## Verification

- Local, on the merged code at `8fc2dda`: both type-checks and lint clean; frontend 196; plugin 39; backup tooling 9; production build; dependency manifests unchanged; the plugin download byte-identical to its source. Backend 1,112 of 1,112 across 106 files at `3a11ce9` (only editor files and docs changed after it).
- Server candidate at `21efc0b`: 1,111 backend tests passed and 1 skipped across 106 files; both builds passed.
- Release: backups taken and authenticated (`pre-carousel-21efc0be`, `cms-21efc0be.enc`); routes, `healthz`, `readyz` and the live access checks passed; both services online.
- After release: `/`, `/contact`, `/terms`, `/privacy`, `/admin/content`, `/admin/content/settings`, `/admin/connections` and the plugin download returned 200 over public HTTPS; the served plugin download matches the repository file; the new route answers 401 without a sign-in; the API error log is empty; both feature flags unchanged.
- Live, as owner, Maple Studios Marketing, 1440×900. Nothing was created, saved, generated or reserved.
  - The Content page shows "Make a carousel" beside "New content". The box opened with its thirteen styles and was cancelled.
  - An approved carousel opened on Publish; in its designer "Generate with AI" showed the server's refusal beside the buttons ("Save an edited draft to reopen this approved creative before generating a replacement"), with the confirm disabled and "More options" open.
  - An in-production carousel opened straight in the designer with the next-step line and the slide at 36%. "Generate with AI" showed a real cost: 5 slides, no new illustrations, Retro Editorial, set aside $0.1777, with the brief lines and their sources, and one confirm button. Closed with "Not now".
  - The Design tab showed the sections "Text only", "Cover from the deck's pictures" (Collage cover), "Text on the image" and "Original layouts".
- The nightly Content backup of 20:45 UTC, the first with the phase 2 tooling (manifest schema 9), completed, uploaded and passed read-back verification before this release.

Not verified: any real generation or a used result on the live site; the one box creating an item; "Put the text on the image" on a live slide with a picture; the collage cover with real pictures; the collage cover, closing keyword and soft panels in Canva or Figma; the reference image picker; a person other than the owner; phone width on the live site.

Seen on the live site and not yet fixed: at 1440 pixels the designer's toolbar wraps onto a second row; the item drawer shows its slides for a moment before its own background when it opens; the cost sentence mentions "the illustrations" when none are asked for.

## State to be aware of

- Every estimate and generated-but-unapplied result from before this release is unusable.
- A Figma plugin downloaded before this release refuses decks that use `collage`, `keyword` or `surface` until it is downloaded again. Other decks are unaffected.
- Known test flake: when several full backend runs overlap on one machine, one to three unrelated tests fail with a record that was just created missing. Alone and on a quiet machine all pass, as they did on the server. The cause is not found.
- The release server has 14 GB free (94% used).

## Evidence and rollback

Receipt and checks: `/home/deploy/private/carousel-phase3-21efc0be/`. Bundle, scripts and logs: `/home/deploy/private/carousel-phase3-release/`. Previous builds: `.next-before-21efc0be` and `backend/dist-before-21efc0be`. Rolling back means stopping both services, restoring those two directories, checking out `ce49b30` and restarting. A deck saved after this release may use `collage`, `keyword` or `surface`, which the previous code does not know; roll back only before such decks exist, or accept that they will not validate.

## Follow-up release, 21:33 UTC: the way forward is always in view

Deployed at `638658bae814ec4954389f08534ad9726ba754ff` (frontend only; previous `21efc0b`; the API was not restarted). Approved by the owner in session.

The owner reported, minutes after the release above, that after choosing a style in the box there was "no next button or how to proceed". Reproduced on the live site at 1000×650: the box's button sat at the end of a scrolling form and was cut off below the thirteen styles, and it was greyed out without a reason until a topic was typed. The fixture check before release had four styles and a 900-pixel-tall window, so it did not show.

Changes (`CarouselQuickStart.tsx`, `studio/GeneratePanel.tsx`): the box's buttons are pinned under the scrolling part; the button reads "Next: check the cost" and the box says it is step 1 of 2; pressing it with an empty box says what is missing and puts the cursor there; the chosen style is named beside the buttons. In "Generate with AI", unsaved slide edits were a dead end with every button disabled; the dialog now offers "Save and check the cost", which saves and then checks the cost by itself.

Checked: locally with the fixture page at 1000×650 and 375×812 (buttons in view, the empty-box message and focus, save then cost); type-check, lint, 196 frontend tests and a production build; on the server 196 frontend tests and the build; routes and both access checks passed; on the live site as owner at 1000×650 the button is in view and enabled, with the style named beside it. Not checked on the live site: "Save and check the cost" (it needs an edit to a real item), and creating an item from the box.

Receipt: `/home/deploy/private/quickstart-fix-638658ba/`. Scripts and logs: `/home/deploy/private/quickstart-fix-release/`. Rollback: restore `.next-before-638658ba` and check out `21efc0b`.

## Follow-up release, 8 December 03:52 UTC: image requests no longer send `complexity`

Deployed at `c716bef8479beb0999ceeaae04e92f051fc568cb` (full release; previous `638658b`; both services restarted). Approved by the owner in session.

A real local run with the owner's own key on 8 December showed that `gpt-image-2.5-flare` refuses the `complexity` field Maple sent with every image request (HTTP 400, `invalid_value`, nothing charged), so carousel illustrations and character reference images failed for that model. The field is no longer sent, and a refusal now names the provider's error code and parameter. The change is `ead8147` from `dev/carousel-engine-bca5d3`, taken alone onto the release branch as `c716bef`; an independent reviewer found it sound (holds and the charge calculation untouched).

Checked: locally the backend type-check and 94 tests around image requests; on the server 1,112 backend tests passed and 1 skipped across 106 files, both builds passed; backups taken and authenticated (`pre-carousel-c716bef8`, `cms-c716bef8.enc`); routes, `healthz`, `readyz` and the live access checks passed; public pages and the plugin download return 200; the built provider no longer contains the field. Not verified: a real image generated on the live site since the release; which image model the live settings name; `gpt-image-2.5-sunburst`, which now runs on the provider's default.

Receipt: `/home/deploy/private/image-fix-c716bef8/`. Scripts and logs: `/home/deploy/private/image-fix-release/`. Rollback: restore `.next-before-c716bef8` and `backend/dist-before-c716bef8` and check out `638658b`.

