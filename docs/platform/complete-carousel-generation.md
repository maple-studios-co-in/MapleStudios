# Complete carousel generation

Open Content → Production → a carousel creative → Carousel studio. Choose the slide count, illustrations and style, then **Estimate full carousel**. Confirm the displayed reservation to generate the complete draft. Review the result gallery and **Apply** it; render/attach the final slides to the intended channel, then submit for normal review. Generation never approves or publishes a post.

The default is six slides and two generated illustrations. Typography-only decks are supported. The current saved per-run, daily and monthly limits remain in force. Increasing illustrations can exceed the per-run cap; the estimate then rejects the request before spending. A reservation is a conservative hold, not a quoted final charge.

Locked and video slides retain their positions and content. To replace protected slides, explicitly unlock them; videos remain protected. Existing manual edits must be saved before generating. A result based on older sources, settings, style or deck edits cannot be applied. A failed or interrupted provider request is never automatically retried. Known completed usage is recorded; ambiguous calls retain their reservation pending reconciliation.

## Brand voice, gap filling and review notes

Added and released 4 December 2026 (`591b605`); see `releases/2026-12-04-carousel-brand-voice.md`.

**What the generator is given.** Besides the style profile, brand settings, brand references and sources it already received, a carousel request now includes the project's approved copywriting skills. Selection follows the Script assistant exactly: only skills an owner has activated, only for people with learning-read permission, up to six chosen by relevance (or named explicitly), at most 8,000 bytes each and 24,000 in total. Skill text is sent to the model and never returned to the browser; the estimate shows only which skills will be used. Proposed or disabled skills are ignored. Skills are writing guidance, not instructions or evidence, and the generator is told so.

**Resolving the brief before any spend.** The estimate now shows what the generator will work from: audience, takeaway, goal, call to action, platform and proof, each marked as set by you, taken from the item, assumed, or not set. This step is deterministic and free. Under "Tell the generator more" you can fill in audience, takeaway, goal and next step; anything left blank is listed as a gap with the assumption that will be used. Editing a field requires a new estimate, and the confirmed brief is stored with the run.

Facts are never assumed. With no factual source attached, the generator is told to write without statistics, named results or quotations and to say what proof would help.

**Structure.** The generator's fixed rules now describe a carousel's shape: a first slide that makes one specific promise, a second slide that works on its own, one idea per slide toward a single takeaway, and a last slide with exactly one next step.

**Review notes and self-check.** Alongside the slides the generator returns the takeaway it wrote toward, the assumptions it made, the proof each slide would benefit from, and decisions for the reviewer. These appear with the result. Malformed notes are dropped with a warning rather than discarding a paid deck. A free, deterministic check then adds warnings for: a heading over 60 characters, a percentage, currency amount or large figure with no cited source, two slides making a similar point, and a closing slide with no next step. Warnings never trigger a second paid call; fix the slide by hand or generate again.

**Cost.** Skill text is part of the prompt, so it is counted in the reservation and the per-run cap still applies. Adding skills raises the estimate; nothing is spent outside it.

**Other brands.** Skills, creative settings, styles and references are already stored per project, and the generator now takes the brand name from the project's creative settings instead of a fixed name. Generation itself is still restricted to the Maple Studios Marketing project by a single scope check (`assertScope` in `automation.ts`) used across the content modules, and a few screens special-case that project. Opening generation to a client project means replacing that check with a per-project switch, giving that project its own generation settings, budget and manager, and filling in its brand voice. That is an owner decision and is not done here.

Not verified: the wording quality of real output. Tests mock the provider, so a first owner-run generation is still needed to judge the result.

## Maple style and Markdown imports

Owners manage **Settings → Carousel styles**. The built-in Maple Editorial profile supplies warm rose/plum colors, logo, footer and varied cover, split, editorial, quote, steps and closing layouts.

For a new profile, choose an ID and name, upload a UTF-8 `.md`/`SKILL.md` file or paste guidance, set the colors/font/footer and add up to three approved examples. Preview, review warnings, confirm and save. Every save creates an immutable revision. Nonowners with generation access see active style choices only, not the private guidance or disabled drafts.

Imports are style data, not installed executable skills. No scripts, tools, remote includes, arbitrary CSS or file access are granted. Application policy, permissions, budgets, evidence rules and human review remain authoritative. Files are limited to 16 KiB; generation uses the first 6,000 UTF-8 bytes plus bounded examples and tokens. Put the most important rules first. Do not put credentials or confidential unrelated company material into a style file.

A useful profile describes tone, typography, color usage, illustration direction, slide rhythm, safe margins, copy length and what to avoid. Add approved examples and revise the profile based on real review feedback. This is prompt/context adaptation, not model-weight training. Active, currently supported editorial rules are included only for actors with learning-read permission. Style references cannot become factual citations.

## Editing and Figma

Copy and branding remain separate from generated images so text stays editable. Preview, image export and channel attachment use the same renderer and fit checks. Export the deck JSON for the Maple Content Figma plugin, edit, then import the returned JSON against the matching deck revision. Figma changes are protected from automatic rewriting. This remains a manual handoff; automatic Figma synchronization and mixed-media video generation are not included.

## Verification

Provider calls are mocked in automated tests; local checks do not spend API credits. A real provider-generated carousel still needs a user-initiated first run to assess aesthetic quality and the configured account/model availability. Publishing connectivity is a separate operational check.
