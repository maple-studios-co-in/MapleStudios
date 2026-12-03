# Complete carousel generation

Open Content → Production → a carousel creative → Carousel studio. Choose the slide count, illustrations and style, then **Estimate full carousel**. Confirm the displayed reservation to generate the complete draft. Review the result gallery and **Apply** it; render/attach the final slides to the intended channel, then submit for normal review. Generation never approves or publishes a post.

The default is six slides and two generated illustrations. Typography-only decks are supported. The current saved per-run, daily and monthly limits remain in force. Increasing illustrations can exceed the per-run cap; the estimate then rejects the request before spending. A reservation is a conservative hold, not a quoted final charge.

Locked and video slides retain their positions and content. To replace protected slides, explicitly unlock them; videos remain protected. Existing manual edits must be saved before generating. A result based on older sources, settings, style or deck edits cannot be applied. A failed or interrupted provider request is never automatically retried. Known completed usage is recorded; ambiguous calls retain their reservation pending reconciliation.

## Maple style and Markdown imports

Owners manage **Settings → Carousel styles**. The built-in Maple Editorial profile supplies warm rose/plum colors, logo, footer and varied cover, split, editorial, quote, steps and closing layouts.

For a new profile, choose an ID and name, upload a UTF-8 `.md`/`SKILL.md` file or paste guidance, set the colors/font/footer and add up to three approved examples. Preview, review warnings, confirm and save. Every save creates an immutable revision. Nonowners with generation access see active style choices only, not the private guidance or disabled drafts.

Imports are style data, not installed executable skills. No scripts, tools, remote includes, arbitrary CSS or file access are granted. Application policy, permissions, budgets, evidence rules and human review remain authoritative. Files are limited to 16 KiB; generation uses the first 6,000 UTF-8 bytes plus bounded examples and tokens. Put the most important rules first. Do not put credentials or confidential unrelated company material into a style file.

A useful profile describes tone, typography, color usage, illustration direction, slide rhythm, safe margins, copy length and what to avoid. Add approved examples and revise the profile based on real review feedback. This is prompt/context adaptation, not model-weight training. Active, currently supported editorial rules are included only for actors with learning-read permission. Style references cannot become factual citations.

## Editing and Figma

Copy and branding remain separate from generated images so text stays editable. Preview, image export and channel attachment use the same renderer and fit checks. Export the deck JSON for the Maple Content Figma plugin, edit, then import the returned JSON against the matching deck revision. Figma changes are protected from automatic rewriting. This remains a manual handoff; automatic Figma synchronization and mixed-media video generation are not included.

## Verification

Provider calls are mocked in automated tests; local checks do not spend API credits. A real provider-generated carousel still needs a user-initiated first run to assess aesthetic quality and the configured account/model availability. Publishing connectivity is a separate operational check.
