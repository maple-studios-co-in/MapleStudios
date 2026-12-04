# Complete carousel generation

Open Content → Production → a carousel creative → Carousel studio. Choose the slide count, illustrations and style, then **Estimate full carousel**. Confirm the displayed reservation to generate the complete draft. Review the result gallery and **Apply** it; render/attach the final slides to the intended channel, then submit for normal review. Generation never approves or publishes a post.

The default is six slides and two generated illustrations. Typography-only decks are supported. The current saved per-run, daily and monthly limits remain in force. Each new illustration holds $0.30, so six illustrations hold $1.80 on top of the writing request. A request whose hold exceeds the per-run cap is rejected by the estimate before spending. A reservation is a conservative hold, not a quoted final charge.

Locked and video slides retain their positions and content. To replace protected slides, explicitly unlock them; videos remain protected. Existing manual edits must be saved before generating. A result based on older sources, settings, style or deck edits cannot be applied. A failed or interrupted provider request is never automatically retried. Known completed usage is recorded; ambiguous calls retain their reservation pending reconciliation.

## Brand voice, gap filling and review notes

First released 4 December 2026 (`591b605`); see `releases/2026-12-04-carousel-brand-voice.md`. The behaviour below includes the second pass, released the same day as `a07a551`; see `releases/2026-12-04-carousel-quality.md`. Where the two differ, the difference is marked "second pass".

### What the generator is given

One request, made of fixed instructions plus data. The data is, in order of authority: factual and safety rules, then brand voice, then the stylistic wishes in the brief.

| Part | Where it comes from | Limits |
|---|---|---|
| Fixed rules | Application code. Never editable from a file or setting | Structure, no invented facts, no tools, no publishing |
| Brand name and voice | The project's creative settings | Voice up to 800 characters |
| Approved preferences | The project's creative settings, active entries only, for people with learning-read | Up to 20 active |
| Copywriting skills | The project's skills library | Owner-activated only, learning-read only, up to six, 8,000 bytes each, 24,000 in total |
| Style profile | The chosen carousel style | First 6,000 bytes, three examples |
| Project editorial settings (second pass) | Generation settings: audience, language, locale, tone, exclusions, call to action, hashtags, and the project brief | As saved |
| Resolved brief | The step below | Six fields |
| Structure (second pass) | Computed from the slots | A role and task per slot, which slots carry an illustration, characters each layout holds |
| Brand references | The project's enabled references, for people with references-read | Six |
| Learned editorial rules | Approved learning, for people with learning-read | As eligible |
| Topic and sources | The item's topic, its sources and imported documents | Only `factual_evidence` supports a fact |
| The item | Title, brief, audience, and any protected slides | |

Skill selection follows the Script assistant exactly. With automatic selection the most relevant active skills are chosen; the requester can instead tick specific skills, or none, under **Writing skills** in the Create tab (second pass). Skill text is sent to the model and never returned to the browser. The estimate names the skills used and says when one was shortened to fit the 24,000-byte bound. Proposed or disabled skills, and skills from another project, are refused. Someone without learning-read gets no skills, no skill names and no learned rules, and cannot name a skill to get around that.

The six skills in `copywriting-skills/` total about 28,400 bytes, so with all six active one of them is cut short on every request. The estimate shows which. `carousel-self-check.md` is the natural one to leave out for carousels, because the application now performs that check itself.

### Resolving the brief before any spend

The estimate works out what the generator knows about six inputs: audience, takeaway, goal, call to action, platform and proof. It is deterministic and free. Each input is filled from the first place that has it:

1. What the requester typed for this request.
2. The item: its audience, its channels, its topic sources.
3. The project's saved editorial settings: audience and call to action (second pass).
4. A stated assumption: the goal defaults to teaching something useful, the call to action to one low-pressure next step.

References, skills and learned rules are free text, so they are sent to the generator and counted in the estimate, but they are not parsed into brief fields; proof in particular never comes from them.

Anything still open is listed as a gap, with what the generator will do about it. A takeaway is normally left for the generator to derive and report. The one case where it asks instead: a one-word topic with no brief and no topic angle. That estimate is marked not ready, the question is shown, and generation is refused, with nothing reserved, until a takeaway or a fuller brief is supplied (second pass).

The estimate shows the resolved brief next to the cost. Audience, takeaway, goal and call to action are editable there: change a line and choose **Update estimate**, or clear it to go back to the default (second pass). The confirmed brief is stored with the run. A value inherited from project settings is shown only to people who can read generation settings; everyone else sees that it is set, not what it says.

Facts are never assumed. Proof is either supplied sources or nothing. With no source attached, the generator is told to write without statistics, named results or quotations and to say what proof would help.

### Structure

The fixed rules describe a carousel's shape: a first slide that makes one specific promise, a second slide that works on its own, one idea per slide toward a single takeaway, and a last slide with exactly one next step. In the second pass the request also carries that shape as data: each slot has a role (cover, context, point, closing or protected) and a one-line task, slots that will carry an illustration are marked, and each layout lists how many characters it holds at its designed type size, taken from the same geometry the renderer uses. House limits are headings under 60 characters (100 at most) and bodies under 180 (280 at most).

### Self-check and repair

After the draft comes back the application checks it. The check is deterministic and free.

| Checked | What happens |
|---|---|
| Heading over 60 characters | Repair |
| Heading over 100 or body over 280 characters | Repair; the run fails if it is still over |
| Copy that does not fit its layout at readable size | Moved to the roomier editorial layout for free; otherwise repair, and the run fails if it still does not fit |
| Copy that only fits in much smaller type than the layout was designed for | Moved to the editorial layout if that solves it; otherwise repair |
| A percentage, currency amount, multiplier or large figure with no cited source | Repair, with the instruction to remove it and not replace it |
| The same, where the figure appears in the item's own title or brief | Kept. Reported with a request for its source. No repair |
| A quotation attributed to someone, with no cited source | Repair, with the instruction to rewrite without it |
| Two slides whose headings make the same point | Repair when the headings share three or more significant words; otherwise reported |
| A closing slide with an empty body, or one that only summarises: no request of the reader, no direct address, no contact detail and none of the stated call to action's wording | Repair |
| A closing slide that asks for four or more different things | Repair, keeping the one closest to the call to action |

Before the second pass these were warnings only, and copy over the hard limits discarded a paid draft.

**The repair pass.** If anything is marked for repair, one further request is sent for those slides only. It carries the deck's copy, the problems and the resolved brief. It does not carry the skills, the sources or the references, so it has nothing to draw new claims from, and it is told never to add a fact, figure, name, quotation or source. The reply is accepted only for the slides that were asked about and only if it is within the limits; anything else is ignored. The check then runs again. Whatever is still wrong is shown as a warning, and the result lists what was fixed.

There is at most one repair request per run. It is never retried. A repair that was charged but came back unusable leaves the first draft in place with a note. A repair call that ends without a known outcome is treated like any other: the run becomes uncertain and the reservation is kept.

**Cost.** The repair is paid from the reservation shown in the estimate; no call is made outside it. The estimate holds the worst case for one repair: a 12,000-byte request and 2,048 output tokens at the writing model's rates, about $0.05 on Claude Sonnet 5.5. The estimate shows that amount separately. It is released when no repair is needed, which is the normal case. If the writing call used so much of the reservation that the rest could not cover the repair and the illustrations, the repair is skipped and the result says so. The per-run, daily and monthly caps apply to the whole reservation, so a request can now be refused at the estimate that would previously have passed by a few cents.

Skill text is part of the writing request, so it is counted in the reservation. Adding skills raises the estimate.

### What comes back for the reviewer

With the slides, every run returns the short list `copywriting-skills/carousel-self-check.md` describes:

- **Assumptions made.** What the brief itself took for granted (an assumed goal, a call to action or audience inherited from project settings, no platform), plus the assumptions the generator reports.
- **Proof wanted.** Per slide: what the generator asked for, plus any slide the check found stating a figure or quotation without a source.
- **Decisions for the reviewer.** Choices the generator flagged, such as which takeaway to lead with.

It also returns the takeaway the generator wrote toward, what the repair pass fixed, and what is still to check. If the generator's own notes are malformed they are dropped with a warning; the part the application derives is still returned (second pass). Generation never approves or publishes.

### Other brands

The generator already reads everything brand-specific from the project: brand name and voice, approved preferences, skills, editorial settings, references and the default style. The fixed instructions, the illustration prompts and the storyboard prompt name no brand (second pass). A second brand therefore needs no change to the generator to get its own voice.

Generation is nevertheless limited to the Maple Studios Marketing project, and that is deliberate. The limit dates from the first automation work on 1 December (`78b3ac3`), which built topic generation for Maple's own marketing only. It is enforced in three ways:

- `assertScope` in `automation.ts` ("This API connection is reserved for Maple Studios Marketing"), called by carousel and image generation, the Script assistant, topic and draft generation, source imports and the generation settings routes.
- `assertEditorialProject` in `references.ts`, called by brand references, the editorial revision lock and everything in learning.
- The project ID written into screens and helpers: the generation settings screen, the topic inbox, review feedback, `generationAvailable` in creative settings and the `generate` flag on the skills library.

Turning generation on for another brand would take, at least:

1. **A per-project switch in place of the fixed ID.** Replace `assertScope` with a check against an owner-controlled setting, and decide what `assertEditorialProject` should allow. A carousel request for another project fails today at the first check, and would then fail at the references and learning calls.
2. **Generation settings for that project.** They are stored per project already (enabled, model, monthly, daily and per-run limits, manager, brief, editorial settings) but the screen and its routes are fixed to Maple Studios Marketing, so a second project has no way to save them.
3. **A decision on whose money it spends.** Budgets and receipts are per project. The Anthropic key and the OpenAI image key are single company-wide credentials, so a client project would spend from Maple's provider accounts under its own caps.
4. **Editorial defaults that are not Maple's.** A new project's audience defaults to "Indian founders, creators and technology professionals" and its call to action to "Invite a useful discussion". They must be set for the client before the first run, because the brief resolver now uses them.
5. **A style for that brand.** Style profiles are company-wide, not per project: every active style is offered to every project, and a project only stores which one is its default. A client brand needs its own profile, and showing one client's style when working on another is a question to settle.
6. **A brand voice.** Fill in `copywriting-skills/brand-voice-template.md` for the client, import it with the five craft skills into that project, and have an owner activate them.
7. **Learning and references.** Decide whether the client project gets its own learned rules and references or runs without them.
8. **The remaining fixed names.** The Script assistant's instructions and the topic generator still say Maple.

That is an owner decision and none of it is done here.

### Not verified

The wording quality of real output. Every test uses a stand-in provider, so nothing here shows that the copy reads well, that the structure data improves it, or how often the repair pass fires on real drafts and what it costs. That needs an owner-run generation. After release the second-pass estimate was seen live as owner: the resolved brief with values from the project settings, the Writing skills picker, and a five-illustration reservation of $1.6447 under the $5 per-run cap. Editing a brief line, choosing specific skills, the one-word-topic refusal and the masked view for restricted users were not clicked through live.

## Maple style and Markdown imports

Owners manage **Settings → Carousel styles**. The built-in Maple Editorial profile supplies warm rose/plum colors, logo, footer and varied cover, split, editorial, quote, steps and closing layouts.

For a new profile, choose an ID and name, upload a UTF-8 `.md`/`SKILL.md` file or paste guidance, set the colors/font/footer and add up to three approved examples. Preview, review warnings, confirm and save. Every save creates an immutable revision. Nonowners with generation access see active style choices only, not the private guidance or disabled drafts.

Imports are style data, not installed executable skills. No scripts, tools, remote includes, arbitrary CSS or file access are granted. Application policy, permissions, budgets, evidence rules and human review remain authoritative. Files are limited to 16 KiB; generation uses the first 6,000 UTF-8 bytes plus bounded examples and tokens. Put the most important rules first. Do not put credentials or confidential unrelated company material into a style file.

A useful profile describes tone, typography, color usage, illustration direction, slide rhythm, safe margins, copy length and what to avoid. Add approved examples and revise the profile based on real review feedback. This is prompt/context adaptation, not model-weight training. Active, currently supported editorial rules are included only for actors with learning-read permission. Style references cannot become factual citations.

## Editing and Figma

Copy and branding remain separate from generated images so text stays editable. Preview, image export and channel attachment use the same renderer and fit checks. Export the deck JSON for the Maple Content Figma plugin, edit, then import the returned JSON against the matching deck revision. Figma changes are protected from automatic rewriting. This remains a manual handoff; automatic Figma synchronization and mixed-media video generation are not included.

## Verification

Provider calls are mocked in automated tests; local checks do not spend API credits. A real provider-generated carousel still needs a user-initiated first run to assess aesthetic quality and the configured account/model availability. Publishing connectivity is a separate operational check.
