# Goal: a carousel studio that produces designer-level slides

Set by the owner on 6 December 2026. Work continues until every item under "Done means" is true in production.

## The goal

From a topic or brief, Maple produces a carousel whose slides look like the reference set the owner shared on 6 December (ten 1080×1350 slides: full-bleed image, text on a clear panel, one art direction across the deck), inside an editor that feels like a design tool, with a library of styles to choose from and reusable generated characters. The Content page may be redesigned around this.

Reference points: the shared reference carousel, and aicarousels.com as studied on 4 December (one-box start, many layouts and themes, a direct-manipulation editor, AI images in set styles, illustrated characters). Take the standard of quality and ease from them. Do not copy their names, artwork, wording or look.

## Done means

1. **Renderer and layouts.** Full-bleed image layouts with text panels, plus list, number, comparison and quote layouts, all drawn by Maple so text stays real, editable text. The same deck renders the same in the browser, the Canva deck file and the Figma plugin, or is clearly refused there.
2. **Image generation.** Size and quality are an explicit, costed choice. A style's reference images, and a character's, can be passed to the image model so a deck looks like one set. Budget holds, caps and refusal before spend keep working.
3. **Style library.** At least twelve built-in styles, each a complete pack: palette, type, panel shapes, image art direction and example slides. A project picks a default and can save its own.
4. **Characters.** A project can create a character (an invented figure, never a real person), approve its reference images, and use it in slides so it stays recognisable across a deck.
5. **Editor.** A slide rail, a large canvas with click-to-edit text, an inspector for content, design and image, drag to reorder, undo, keyboard shortcuts, and a visual style and layout picker.
6. **Content page.** Modern, fast to scan and consistent with the editor; every existing function, permission and review step still works.
7. **Proof.** Tests pass, each piece is released, and one real generated deck has been reviewed by the owner.

## Rules that do not change

Role-based access, opt-outs and per-user credentials are preserved. No secrets in output. No paid generation runs as tests; real generations are run by the owner. Nothing is pushed or deployed without the owner's go-ahead. No real client or employee data in fixtures. Generation stays limited to the Maple Studios Marketing project until the owner widens it.

## Work split

Work runs in parallel sessions that never edit the same files. Each works on its own branch; this session reviews, merges and releases.

| Stream | Owns | Phase |
| --- | --- | --- |
| **Engine and styles** | `shared/carousel-layout.*`, `carousel-renderer.ts`, `backend/src/modules/content/studio*.ts`, `carousel-deck-pdf.ts`, `integrations/maple-content-figma/`, style settings screens, their tests | 1 |
| **Editor and Content page** | `src/components/pages/admin/content/` except `carousel-renderer.ts` and the reel files | 1 |
| **Characters** | a new backend module and its own screen; uses the engine's reference-image call | 2, after the engine is merged |
| **Wiring and polish** | connect new engine options to the new editor; cover collage; owner's first real deck | 3 |

The engine stream records the fields it adds in `docs/platform/carousel-engine-contract.md`. The editor reads layouts and styles from data, not from hard-coded lists, so new ones appear once both are merged.

## Status

| Date | What |
| --- | --- |
| 6 December 2026 | Goal set. Phase 1 sessions started. |
| 6 December 2026 | Phase 1 branches: `dev/carousel-engine-bca5d3`, `dev/carousel-editor-007fc9`. Both running. |
| 6 December 2026 | Phase 1 reviewed, merged and released as `0ea9e79` (07:17 UTC): new editor and Content page, twenty layouts, thirteen styles, costed image options, reference images, reel production record. See `releases/2026-12-06-carousel-studio-phase-1.md`. Done-means items 1, 3, 5 and 6 are released but not yet proven by a real deck; item 2 is released without an editor control; item 4 (characters) and item 7 (proof) are open. |
| 7 December 2026 | Phase 2 reviewed, merged and released as `b6771ba` (11:16 UTC): characters, image size and quality in the editor, in-place spec line and button, first-run state, phone tap targets, backup tooling for characters. See `releases/2026-12-07-carousel-studio-phase-2.md`. Done-means items 1 to 6 are now released; none is proven by a real generation. Open: a cover collage, remaining polish, and item 7, the owner's first real deck. |
| 8 December 2026 | Phase 3 built, reviewed independently, fixed and merged into `feature/content-creative-agents` (not released): a collage cover made from the deck's other pictures, a closing keyword slide and a soft panel gradient (both only for a style that opts in), a thumbnail picker for a style's reference images, and the audience and takeaway of a used run kept on the item. After the owner reported that making a carousel was too complex and that text could not be put on an image, the editor gained one box to start a carousel, one cost screen with one confirmation, the result offered in place, layout sections led by "Text on the image" with a one-click offer, a larger canvas in the item drawer and a polish pass. Left out: panel grain (cannot be made the same in the browser, the Canva file and Figma) and a condensed typeface (the site's is licensed for the website only). See `carousel-engine-contract.md` section 10 and `carousel-editor-notes.md`. Open: release of phase 3, and item 7, the owner's first real deck. |
| 7 December 2026, 21:14 UTC | Phase 3 released as `21efc0b`. See `releases/2026-12-07-carousel-studio-phase-3.md`. Checked live as owner: the one box, a real cost on the new screen ($0.1777 set aside for five slides without illustrations, not confirmed), the refusal on an approved item, and the new layout sections including the collage cover. Open: item 7, the owner's first real deck. Next, asked for by the owner: generated stills for reels (started on `dev/carousel-engine-bca5d3`), then Higgsfield's developer API inside Maple for clips from stills. Local paid test runs are now allowed on the Mac only, with the owner's own keys and a $25 cap. |
| 8 December 2026 | Queued by the owner, to start only when the video build is done ("Hold until video done"): revamp the editor again to follow the editor of aicarousels.com closely ("lets follow the exact editor look"). Agreed scope: match its layout, proportions, density and the way slides, panels and pickers behave; Maple's own artwork, icons, wording and brand styling stay, so nothing of theirs is copied as an asset. This narrows the earlier rule under "The goal" from "do not copy their look" to "do not copy their assets". Steps: study their editor screen by screen and write down the differences, the editor session rebuilds on its own branch, independent review, screenshots for the owner, release on the owner's word. |
| 8 December 2026, 09:23 UTC | Video in Maple released switched off as `a29e4e8`: reel stills, clips on a person's own Gemini key, assembly, music, two templates and a product library. See `releases/2026-12-08-video-in-maple-switched-off.md`. The video build is done as far as code goes; switching it on waits for the owner's approval of Terms and privacy wording and a retention rule for renders. The queued editor revamp can start. |
| 8 December 2026 | The editor revamp is built, reviewed by an independent reader, fixed, merged as `80189eb` and released on 9 December at 00:41 UTC as `7eaeb35` (`releases/2026-12-09-editor-revamp-and-archived-renders.md`): a dark full-window editor with one top bar, a filmstrip of slides, a floating bar that follows the selection, a thumbnail row, a right panel in three levels (carousel, slide, element) and a large layout chooser. Maple's own artwork, icons and wording throughout. It added functions the brief did not ask for, all local and undoable (colours, type and footer for every slide, "use this look on every slide", a capitals switch, swap of background and text, preview, overview grid, layout favourites, chooser search, a light and dark switch); they are kept. The reel and video screens are not yet in the new shell. Detail: `carousel-editor-notes.md`. |
| 14 December 2026 | The owner reported trouble making an image and asked that it "run automatically according to the original context". Built, reviewed by an independent reader and fixed, not released: a carousel asks for illustrations by itself (about half the slides), one picture for a slide needs no approval step and no typed direction and is decided from the post and the slide's words, and a first carousel or one illustration goes onto the slides when ready. See "Pictures made automatically" in `carousel-editor-notes.md` and section 16 of `carousel-engine-contract.md`. Open: release, and item 7. |
| 14 December 2026 | The owner saw the first automatic decks: "Why the illustrations are coming in between in the center we dont want it like this. We want more realistic image generation, real images." Built, reviewed and fixed, not released: a slide with a picture always puts its text on the picture (the boxed layouts are no longer given to one; long copy is moved, shortened or cut to its leading sentences before a picture is ever boxed), and a project whose image treatment is photographic gets photographs whatever its style's art direction says. See `carousel-engine-contract.md` section 17. Open: release; the live project's image treatment must be set to Photographic by the owner; item 7. |
| 15 December 2026 | Both 14 December rows released at 12:26 UTC as `36e6527` (`releases/2026-12-15-pictures-made-automatically-and-filling-the-slide.md`). Open: the owner sets the live project's image treatment to Photographic; nothing has been generated on the live site since the release; item 7. |
