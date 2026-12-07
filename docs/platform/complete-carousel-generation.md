# Complete carousel generation

On the Content page choose **Make a carousel**, say what it is about in the one box, and pick a style. The studio opens full screen. **Generate with AI** opens a dialog on the cost: what will be made, what it costs, what the generator will work from, and one button, **Generate carousel · sets aside $X**. Slide count, illustrations, size, quality, character, style and writing skills are under **More options**; a question the generator must have answered is asked in the same dialog. The result is offered above the slides as thumbnails with **Use this carousel**; earlier results stay under Results. Then export or attach the slides to the intended channel and send the post for normal review. Generation never approves or publishes a post.

A person who may not generate gets the same box without a style choice, starter slides to write on, and the reason AI is not offered. An existing carousel creative opens the same studio from Content → Production.

The layout picker shows a slide with an image the layouts under **Text on the image** first, then **Text only**, then **Original layouts**; the headings and order come from the layout data described under "Layouts" below. This is the editor as rebuilt on 8 December 2026 on `refs/heads/dev/carousel-editor-007fc9`; the full account of the screens is in `carousel-editor-notes.md` there, sections "Phase 3" and "Phase 3, second round". The words used below (estimate, reservation, apply) are the backend's; on screen they are "Check the cost", "set aside" and "Use this carousel".

The default is six slides and two generated illustrations. Typography-only decks are supported. The current saved per-run, daily and monthly limits remain in force. At the default size and quality each new illustration holds $0.30, so six illustrations hold $1.80 on top of the writing request; larger or higher-quality images hold more (see "Image size, quality and holds"). A request whose hold exceeds the per-run cap is rejected by the estimate before spending. A reservation is a conservative hold, not a quoted final charge.

The sections "Layouts", "Image size, quality and holds", "Reference images" and "Style library" below describe the engine work of 6 December 2026 on branch `dev/carousel-engine-bca5d3`. It is not released. The fields and routes are listed in `carousel-engine-contract.md`.

## What changes when the engine work is released

Read this before deploying it.

- **More illustrations per run, and a larger worst case.** The most illustrations one run may ask for rose from six to ten. The largest image hold one run can now ask for is ten portrait, high-quality images with three reference images each: 10 × ($0.74 + 3 × $0.08) = $9.80, before the writing hold. Before, it was six images at $0.30: $1.80. The default per-run cap is $5, so the estimate refuses such a run before anything is spent, and it runs only if an owner raises the cap. The daily and monthly caps are unchanged and still apply. The default run (two square, low-quality images) holds what it did.
- **Everything estimated or generated before the release and not yet applied stops working.** A run is checked against the context it was estimated in, and that context now includes the image size and quality, the reference images and the larger style data. So every estimate made before the release is refused when it is queued; every generated result that has not been applied can no longer be applied; and a run that is queued or in progress across the release is stopped by the same check. An estimate costs nothing to repeat. A generated result has to be generated again, which is a new paid run. Apply what is worth keeping first, and release when no run is in progress. Applied decks are not affected.
- **People who can generate see more of each style.** They used to see a style's name, revision and whether it is active. They now also see its colours and type settings, footer text, one-line summary, favoured layouts, the copy of its example slides and how many reference images it has, so that a picker can draw a real sample. Guidance, image prompts and reference image IDs remain owner-only. An owner who has written anything into a style's summary or examples that not everyone who generates should read should edit it before the release.
- **A style's reference images must sit in the project that generates with it.** A style saved with a reference in another project cannot be saved again until that reference is removed, and such a reference is never sent.

**Phase 3 work of 8 December 2026 (collage cover, closing keyword, soft panels), not released.** Read this before deploying it.

- **Estimates and unapplied results stop working once more.** The writing request now names twenty-one layouts and says what the two new ones are for, so the context a run is checked against changes again, exactly as described in the second point above: estimates made before the release are refused when queued, generated results that were not applied can no longer be applied, and a run in progress across the release is stopped. Apply what is worth keeping first, and release when no run is in progress.
- **Nothing a built-in style generates changes otherwise.** No built-in style favours the collage cover or the closing keyword, and none sets soft panels. Saved decks, the six original layouts and the thirteen layouts added before draw exactly as they did.
- **The Figma plugin download changes.** A plugin downloaded before the release refuses decks that use the two new layouts or soft panels, with a message that says to download it again.
- **One new owner-only route** lists stored images for choosing a style's reference images: `GET /api/v1/content/studio/styles/reference-images`. It shows an owner nothing they could not already open.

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

Skill selection follows the Script assistant exactly. With automatic selection the most relevant active skills are chosen; the requester can instead tick specific skills, or none, under **Writing skills**, in the Generate dialog's More options (second pass). Skill text is sent to the model and never returned to the browser. The estimate names the skills used and says when one was shortened to fit the 24,000-byte bound. Proposed or disabled skills, and skills from another project, are refused. Someone without learning-read gets no skills, no skill names and no learned rules, and cannot name a skill to get around that.

The six skills in `copywriting-skills/` total about 28,400 bytes, so with all six active one of them is cut short on every request. The estimate shows which. `carousel-self-check.md` is the natural one to leave out for carousels, because the application now performs that check itself.

### Resolving the brief before any spend

The estimate works out what the generator knows about six inputs: audience, takeaway, goal, call to action, platform and proof. It is deterministic and free. Each input is filled from the first place that has it:

1. What the requester typed for this request.
2. The item: its audience, its channels, its topic sources.
3. The project's saved editorial settings: audience and call to action (second pass).
4. A stated assumption: the goal defaults to teaching something useful, the call to action to one low-pressure next step.

References, skills and learned rules are free text, so they are sent to the generator and counted in the estimate, but they are not parsed into brief fields; proof in particular never comes from them.

Anything still open is listed as a gap, with what the generator will do about it. A takeaway is normally left for the generator to derive and report. The one case where it asks instead: a one-word topic with no brief and no topic angle. That estimate is marked not ready, the question is shown, and generation is refused, with nothing reserved, until a takeaway or a fuller brief is supplied (second pass).

The estimate shows the resolved brief next to the cost. Audience, takeaway, goal and call to action are editable there: change a line and choose **Check the cost again**, or clear it to go back to the default (second pass). The confirmed brief is stored with the run. A value inherited from project settings is shown only to people who can read generation settings; everyone else sees that it is set, not what it says.

**Kept when the result is used** (built 8 December 2026, not released). An audience or a takeaway typed in the dialog goes with the run but cannot be written to the item first, because changing the item voids the cost check. It is kept at the moment the result is used, which changes the item anyway:

- The **audience** is written into the item's own brief, and only when that field is empty. What a person wrote in the Brief step is never replaced. An audience longer than the field holds (240 characters) is left out, not cut.
- The **takeaway** has no field on an item, so it is kept with the deck. It is the takeaway the deck in use was written toward: a later run used with a different typed takeaway replaces it. The next estimate reads it as the item's.
- Only what the person typed for that run is kept. A value the run took from the item or the project, and a takeaway the generator chose for itself, are not.
- It needs the same permission as using the result, and it gets its own line in the item's history. It changes nothing else: applying already reopens review and changes the item's revision; protected slides, other items and their estimates are untouched.

So the next run on that item is not asked the same two things again. There is not yet a way to clear a kept takeaway except by using a run with another one.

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

**Optional copy never discards a paid draft.** Before the checks above, the draft itself settles a slide's spec line, button and illustration direction, at no cost. One that comes back null, missing or of the wrong type is treated as absent. A spec line over 80 characters, or too long for the panel it lands on, is cut at a clause or a word until it fits, or left out if there is nothing to cut at. A button label over 32 characters, or too wide for its layout, is left out whole. An illustration direction is cleaned of control characters and cut to 1,000 characters. Each change is noted on the result. Before 6 December's review fixes an over-length or null value failed the run after the writing call had been paid for.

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

## Layouts

Maple draws twenty-one layouts. Text is always real text set by Maple; the image model is never asked for words.

| Kind | Layouts |
|---|---|
| Original, unchanged | cover, split, editorial, quote, steps, closing, and the layout-less "classic" slide |
| Full-bleed image | panel-left and panel-right (a shaped side panel: curve, straight edge, slant or an arched window), panel-corner (a panel that sweeps away from the top left), panel-bottom (the image fades into a solid panel), band-top (a band of copy above the image), overlay-left and overlay-right (no panel: copy on the picture over a soft wash of the background colour) |
| Typographic, to the same standard | headline (one very large headline; opens a deck or carries a statement), list (numbered items), stat (one figure set very large), compare (two columns), testimonial (a quotation and its speaker), cta (a centred closing slide with one button) |
| Added 8 December 2026 | collage (a cover made from the pictures on the deck's other slides, above a large headline), keyword (a closing slide: one keyword in a very large pill over the image) |

### Held to the owner's reference deck

The first version of the full-bleed layouts was built from a written description of the reference deck and fell short of it. On 6 December the owner supplied the ten reference slides and the layouts were reworked against them. What the references do, and what Maple now does:

| In the reference slides | In Maple's full-bleed layouts now |
|---|---|
| Nothing on the slide but the name, the benefit, a spec line and a button. No logo row, rule, footer or page number | The same. Full-bleed slides draw no header, rule, footer or page count |
| The name set very large and heavy, 110 to 150px | Display weight (800), from 104px in a side column and 92px across the slide, never below 48px, and never broken inside a word |
| The benefit bold, about 60 to 70px, in the accent colour | Bold, from 56px, in the accent colour where it is readable |
| A block button with an arrow | The same: 12px corners, bold label, arrow, filled or outlined by the style |
| Copy set straight onto a calm part of the picture | The overlay layouts: copy on the image over a wash of the background colour |
| A pale panel with one large sweeping curve, or a rounded window | The corner-sweep layout and the arch panel shape |

After the owner approved the reworked full-bleed look, the typographic layouts were brought to the same standard so that a deck reads as one set: list, big number, comparison and testimonial lost their brand row and footer and gained display type, and two layouts were added, a headline that opens a deck and a centred closing call with a button. Maple is named once at each end of a deck: a single brand line (the style's footer text) on the opening headline and on the closing call.

The standard is taken from the reference deck; its palette, wording and artwork are not, as the goal document requires. What is still different:

- Some reference names are set in a heavy condensed face. Maple has one heavy sans (Geist in the browser, Noto Sans in the deck file, Inter in Figma), which is not condensed, so long names take more lines or a smaller size. See "A condensed display typeface" below for why this is still so.
- In the references the subject often overlaps the panel, which gives depth. A panel Maple draws over an image cannot do that; the overlay layouts are the closest.
- The references have paper grain and soft gradients on their flat areas. Since 8 December a style can ask for a soft gradient on its panels (see "Soft panels" below). Grain is not built.
- The six original layouts (cover, split, editorial, quote, steps, closing) still carry the brand row and footer and smaller type. They are kept so existing decks do not change, no built-in style favours them, and pickers now list them last under their own heading.
- The first twenty layouts were judged with the reference photographs as stand-in pictures on a local page; the collage cover, the closing keyword and soft panels with drawn stand-in pictures. No image was generated.

### The collage cover and the closing keyword

Built 8 December 2026. The reference deck opens on a collage of itself and closes on one keyword in a very large pill over a photograph. Maple now has both, to the standard of the other newer layouts, without the reference's artwork, palette or wording.

**Collage cover.** The picture area is made from the still images already on the deck's other slides, in deck order, each image once. Nothing is stored on the cover and no image is generated for it, so it costs nothing and follows the deck when slides are reordered, removed or given a new picture.

- **How many tiles, and why.** Four at most. Two pictures stand side by side, the first wider. Three put the first at full height beside two stacked. Four are two columns staggered against each other: a tall tile over a short one on the left, the reverse on the right. In every case the first picture in deck order is the largest, no two neighbours in a row share a height, and the gaps are equal, which is what separates a collage from a contact sheet, where every cell is the same size. A fifth picture is not shown: at five and more the tiles become small enough that the cover stops reading as a cover.
- **The style carries through.** Tiles sit 16px apart inside the same 48px margin, and their corners follow the style's panel shape: the button's 12px for straight and slanted panels, 36px for curved ones, and for the arch one large corner on the first tile, the same radius as the arch window. The headline, supporting line and brand line are set as on the opening headline, one size smaller.
- **Few pictures.** With fewer than two usable pictures on the other slides the cover shows its own image in the picture area if it has one, and is otherwise drawn exactly as the opening headline. A plain-language note says which and why, for the editor to show. Videos never count.
- **The same in three places.** The browser renderer and the Canva deck file draw it from the shared list. The Figma plugin builds the same arrangement as auto-layout columns; a test lays those columns out and checks each tile lands where the shared geometry puts it. A picture a renderer cannot carry (a WebP in the deck file, a picture the Figma deck does not embed) leaves its tile as a placeholder, with the same note that slide's own picture gets, so the arrangement is the same everywhere and the picture can be dropped in. A plugin downloaded before this work refuses decks that use the layout.

**Closing keyword.** The heading is one keyword, set on one line in a pill 240px tall with fully rounded ends, over the slide's image; the body is one bold line beneath it, and the brand line closes the slide. The picture fades into the background colour behind the pill and is solid under the text. The keyword steps down in size to stay on one line and is never broken. The fit check treats the pill as one line (nine characters by the conservative count it uses for all copy), so a longer heading is not drawn as a keyword at all: the slide moves to the editorial layout when it is checked, as any copy that does not fit its layout does, and all three places draw that. It is an addition: `cta` and `closing` are unchanged, and existing decks do not change.

**Generation.** A run opens on a collage cover only when the chosen style favours the layout and the other slides will hold at least two pictures. That is decided before anything is written or reserved. The cover is then not counted as an empty slide: no illustration is assigned to it (before, the first illustration always went to the cover), the illustrations asked for go to the other slides, and the estimate says the cover is a collage. If the other slides cannot hold the number asked for, the estimate refuses and says how many fit. The "not enough empty, unprotected slides" rule is otherwise unchanged and keeps its wording. An illustrated last slide may close on the keyword, on the same condition: only when the style favours that layout. No built-in style favours either layout yet, so runs with built-in styles are offered, and produce, what they did before.

Three more rules keep money and layouts where they belong. A single image cannot be generated for a collage cover that has its pictures, because the cover would not show it: the request is refused before anything is reserved. A collage cover keeps no illustration direction. And the repair pass cannot move a slide onto the collage cover, the closing keyword or the closing call, so an illustrated middle slide cannot be turned into a cover that hides the picture that was paid for.

**Recommendation on built-in styles.** Favour the collage cover as the opening layout of the built-in styles, but only after the owner has looked at one real generated deck that opens on it: it is the first slide people see, and it has been judged with drawn stand-in pictures only. It is safe to turn on for all thirteen, because a deck with fewer than two pictures keeps today's opening headline. Doing it means putting `collage` first in each pack's layouts (Studio Product already lists the most a pack may, eight, so it would give up one or the limit would become nine), and it invalidates pending estimates once more. Existing decks are not switched: a deck's layouts change only when someone picks the layout or generates again. The closing keyword suits the styles that already favour pictures behind copy (Cinematic Big Caption, Night Neon, Atelier Serif, Studio Product); it changes what the closing slide says (one word, not a sentence), so it is better chosen per style than turned on everywhere.

### Soft panels

Built 8 December 2026. A style may set its panels to a soft gradient (`surface: "soft"`; "Panels: Soft gradient" in the style screen). Each solid panel of the newer layouts then runs from its background colour at the top to a deeper tone at its lower edge. The tone is the background with a little of the accent in it; where that would cost accent-coloured text its contrast, it is the background moved a little away from the text colour instead; and where neither keeps the text as readable as the existing rules require, the panel stays flat. One shared rule decides, so the three places agree: the browser and the deck file draw it from the shared list, and the Figma plugin adds one layer per panel.

It is a choice, not a change: slides saved before it, the six original layouts and every built-in style are flat, as before. Suggested first uses, once seen on a real deck: Maple Editorial, Soft Pastel, Field Organic, Paper Craft, Night Neon and Cinematic Big Caption, where the tint is visible; Bold Signal, Blueprint, Clean Corporate and Minimal Explainer read better flat.

Grain was left out. It needs a bitmap texture. The deck file would have to carry it as an extra image layer over every panel, which gets in the way of selecting text in Canva, and the plugin as an image fill; neither can be shown from here to come out the same as the browser.

### A condensed display typeface

Not added. The condition was one openly licensed face usable in all three places with the file kept in the repo, no network fetch at build time and no change to the package files. It cannot be met as stated, for two reasons.

- **The Figma plugin cannot use a file from the repo.** A plugin can only set text in fonts Figma already offers. The browser and the deck file can load a file Maple keeps; Figma would have to use its own copy of the same family, and whether the two agree can only be seen in Figma.
- **There is no such file here.** The repo holds Geist and Catilde, the site's display face; the backend's packages hold Noto Sans. Catilde has a condensed cut, but it is licensed for the website. That cannot be assumed to cover embedding it in a deck file or setting text in it in a Figma file that leaves Maple, or designers having it, so it is not used in the carousel engine, the deck file or the plugin, and must not be. Adding a condensed face means downloading a font file from outside, which was not done without the owner's explicit yes, and it cannot arrive as a package because the package files may not change.

If the owner wants it, the face has to be openly licensed, with its file and its licence text kept in the repo. The suggestion is Barlow Condensed ExtraBold: it is under the SIL Open Font License, and it is in the catalogue Figma and Canva both offer, so all three could set the same family. It needs one file for the browser (`public/fonts/`), one for the deck file (`backend/assets/carousel/`), a style choice for display type, Noto Sans as the fallback for scripts the face does not cover, and then one Canva import and one run inside Figma to confirm both keep the face. Until those two checks are done it would be unverified in two of the three places.

A full-bleed slide carries the same text grammar as the reference deck: a name or short claim, one line of benefit in the accent colour, an optional spec line and an optional button. The accent colour carries text only where it is readable on the panel (4.5:1 for the benefit line and labels, 3:1 for numerals, the big number and the quotation mark); otherwise the text colour is used. Heading against background must reach 4.5:1 as before.

**The same in three places.** The browser renderer and the Canva deck file execute one shared draw list for the thirteen new layouts, so they cannot drift apart. The Figma plugin builds the same slides as auto-layout frames; on a full-bleed slide the image and the panel shape or wash are pinned behind an auto-layout column of text. Nothing is refused in any of the three. Two things degrade, each with a message: the deck file leaves out a WebP image or a video with the existing note and shows the accent colour in its place, and a Figma plugin downloaded before this work refuses decks that use the new layouts until it is downloaded again.

**Existing decks.** The six original layouts and the classic slide draw exactly what they drew before. The browser renderer is locked by 42 recorded digests of its drawing calls taken from the previous commit; the deck file's page content was compared operator for operator with the previous commit for the same 42 slides and was identical.

**Fit.** Copy that does not fit a layout at readable size moves to the editorial layout for free, as before. A full-bleed slide that has a spec line or a button is not moved, because the editorial layout would drop them: in the editor it is refused with the reason, and in generation it is sent to the one repair pass. If the copy is still too long after the repair, the paid draft is kept: the slide moves to the editorial layout, loses its spec line and button, and the result says so.

**Generation.** The writing request names every layout, says what each is for, and lists how much each holds. Because full-bleed type is large, the request tells the generator that a full-bleed name is a few words (about 17 characters at full size in a side column). Slots that will carry an image are offered the full-bleed layouts first; slots without one never get a full-bleed layout (the request is corrected and reported if the model asks for one). A big-number slide may state a figure only when a supplied source gives it, and a testimonial may quote only a supplied source; the existing self-check still flags any figure or quotation without one. The illustration count may now be up to ten, so every slide of a deck can be full-bleed.

**Image prompts.** For a full-bleed slide the prompt tells the image model which part of the frame the panel covers and where the subject belongs (for a left panel: the panel covers the left 55%, the subject goes in the right 40%; for an overlay: large text sits over the left 45% on a wash of the background colour, and the subject goes in the right half), asks for quiet background under the panel, explains the crop to 4:5, and forbids words, letters, numbers, logos, signage, labels and interface text. A boxed illustration keeps its previous prompt word for word.

## Image size, quality and holds

Each run chooses a size, square (1024×1024) or portrait (1024×1536), and a quality, low, medium or high. The default is unchanged: square, low. A project can save its own default in Creative settings → Creative defaults. The estimate shows the choice, the hold per image and the total, to people who may see costs. Per-run, daily and monthly caps and refusal before any spend work as before, and the charge recorded is the provider's reported usage.

### What was read, and when

Read on 6 December 2026 from OpenAI's documentation, which now lives at developers.openai.com (the platform.openai.com addresses redirect there): the image API reference (`/api/reference/resources/images`), the image generation guide (`/api/docs/guides/image-generation`), the images and vision guide (`/api/docs/guides/images-vision`), the pricing page (`/api/docs/pricing`) and the two model pages.

- Both configured models, `gpt-image-2.5-flare` and `gpt-image-2.5-sunburst`, are documented. A newer family, GPT-Image-2.6, is also listed; Maple does not use it.
- `POST /v1/images/generations`: `size` accepts 1024x1024, 1536x1024, 1024x1536 and `auto`, and for these models custom sizes too (sides divisible by 16, ratio between 1:3 and 3:1, at most 3840×2160). `quality` accepts low, medium, high, xhigh, max and auto. `n` is 1 to 10. `output_format` is png, webp, jpeg, gif or svg. The prompt may be up to 32,000 characters. The response is always base64. `usage` reports `input_tokens`, `input_tokens_details` (`text_tokens`, `image_tokens`), `output_tokens` and `total_tokens`. Maple requests only the two sizes and three qualities above, one PNG per request, and never `auto`.
- `POST /v1/images/edits`: accepts up to 16 input images for GPT image models, as multipart `image[]` files or as a JSON `images` array; PNG, JPEG or WebP; `size`, `quality` and `output_format` as for generations. No per-file size limit is stated for ordinary inputs (50 MB is stated for a mask). `input_fidelity` is not listed for these models.
- Prices, standard processing, per million tokens, the same for both models: text input $5.00, image input $8.00, image output $30.00. Cached-input prices do not apply to the Images API.
- `complexity` (both endpoints): low, medium or high; "computation spent planning the image, independently of rendering quality"; "uses the image model's configured default when omitted", which the guide gives as high; "adjusting complexity has no separate fee"; higher complexity "can increase latency and introduce unwanted changes". The guide describes it under GPT-Image-2.6 and does not name the 2.5 models for it; the reference does not restrict it by model. Nothing published relates it to output tokens.
- Timing: the guide says "complex prompts may take up to 2 minutes to process". No figure is given by quality or for requests with input images.
- **Not published:** pixel limits for an input image.
- **Not published:** a per-image price or token count for GPT-Image-2.5 at any size or quality, and a token count for an input image. The guide points to an interactive calculator instead. The published figures are for earlier models: per image, square / portrait, $0.006 / $0.005 at low, $0.053 / $0.041 at medium, $0.211 / $0.165 at high for gpt-image-2; and 272 / 408, 1,056 / 1,584, 4,160 / 6,240 output tokens for the models before it.

### The holds

Because the per-image cost of these models is not published, each hold is a bound chosen above the published figures for earlier models, in the same way the $0.30 hold was set on 4 December. Every hold is $0.08 for the largest prompt (16,000 bytes at $5 per million) plus an image bound:

| Size | Quality | Image bound | Hold | Against the highest published figure for an earlier model |
|---|---|---|---|---|
| Square | low | 7,333 tokens, $0.22 | $0.30 | above the published high-quality price ($0.211); unchanged |
| Square | medium | 11,000 tokens, $0.33 | $0.41 | six times the published medium price ($0.053) |
| Square | high | 14,667 tokens, $0.44 | $0.52 | twice the published high price ($0.211) |
| Portrait | low | 11,000 tokens, $0.33 | $0.41 | above the published high price for portrait ($0.187) |
| Portrait | medium | 16,500 tokens, $0.495 | $0.575 | ten times the published medium price ($0.048) |
| Portrait | high | 22,000 tokens, $0.66 | $0.74 | three and a half times the published high price ($0.187) |

Portrait bounds are one and a half times the square ones because the image has one and a half times the pixels. Each reference image sent with a request holds a further $0.08: 10,000 image input tokens at $8 per million, against about 6,700 under the last published rule for input images (GPT Image 1 at high fidelity).

Examples at the default $5 per-run cap, before the writing request: six square low images hold $1.80; six portrait high images hold $4.44, which leaves little room for the writing hold, so such a run may be refused until the cap is raised or fewer images are requested; ten portrait high images hold $7.40 and are refused. The largest image hold a single run can ask for is ten portrait high images with three references each, $9.80.

Maple used to state `complexity: "medium"` in every request. On 8 December 2026 a live request showed that `gpt-image-2.5-flare` refuses the field (HTTP 400, `invalid_value`, parameter `complexity`, "Complexity 'medium' is not supported for this image model", nothing charged), so Maple no longer sends it; the same request without it was accepted. The model's own default now applies; the documentation gives no fee for the field.

Maple waits three minutes for an image, and five when the quality is high or reference images are sent. A request that times out leaves the run uncertain with its whole hold retained until an owner reconciles it, so waiting longer is the cheaper mistake.

These are holds, not prices. The first real runs will show what the provider actually reports, and the bounds should be revisited then.

### Recorded cost

Text input is costed at $5 per million tokens, image input at $8 and output at $30, from the usage the provider reports. If a response to a request that carried reference images does not split its input tokens, all of them are costed at the image rate.

## Reference images

An image request can carry up to three reference images so that a deck looks like one set. Today they come from a style's approved reference images; the characters feature will use the same function for a character's references.

- A reference is an image already stored in Maple, named by project and asset. There is no URL field, and nothing is fetched from the internet.
- A reference is only ever sent for a run in the project it belongs to. A style is shared by the whole company, so without this rule an image stored under one client's project could be uploaded to the image provider by a run for another. A style's references must all sit in one project that generation is allowed for; that is refused at preview and at save, and the project is checked again at the estimate and just before sending. A style stored with another project's image, from before this rule or by an altered record, generates without it.
- Type (PNG, JPEG, WebP), size (4 MiB at most), the file signature and the pixel size are checked from the file itself, at save and again before sending: 64 to 4,096 pixels on each side, and no more than three times as long as it is wide. OpenAI publishes no pixel limits or token count for an input image on these models; these bounds are Maple's, and they are what the $0.08 allowance per reference (10,000 image input tokens) assumes. More than three is refused.
- A reference is sent only if the person generating may open it: content read and download on the creative it belongs to, the rule the asset download uses. This is checked at the estimate, before loading and again just before sending. A missing image and a forbidden one give the same answer.
- When a style's reference is not available to the requester, it is left out, the hold shrinks accordingly, and both the estimate and the result say how many were left out. If that changes between the estimate and the run, the run stops before anything is sent.
- Reference image IDs are never part of the writing request.
- Requests with references go to the edits endpoint. The prompt asks the model to match palette, lighting and rendering style, and not to copy subjects or any text in the references.
- The function other features will call for a referenced image (`generateReferencedImage`) is complete on its own. It checks that generation is allowed for the project and the person, takes its own hold under the per-run, daily and monthly caps before sending, and records the reported usage. A caller cannot use it to skip a check or spend outside the caps.

## Characters

Built on 7 December 2026 on branch `dev/carousel-engine-bca5d3`, after the phase 1 release. Not released. Routes and shapes are in section 9 of `carousel-engine-contract.md`.

A character is an invented figure a project can place in a deck's illustrations so that it stays recognisable from slide to slide: one name, a written description (age range, build, hair, clothing, palette, personality, drawing style), a status (draft, approved, retired) and up to three approved reference images. Every change is kept as an immutable revision. Owners manage characters in Creative settings → Brand & styles → Characters.

### The rules enforced

**Who.** Characters belong to one project, and every read and write is scoped to it; another project's id answers as unknown. Today only Maple Studios Marketing can have them, because generation is limited to that project. People with generation read or run on the project see approved characters and their approved reference images. Creating, editing, approving, retiring, generating candidates and choosing references are owner-only, checked in the request and again inside the write, as for style packs.

**Never a real person.** This is carried by structure, with the word lists as one layer of it:

- Whoever creates or edits a character must confirm "this is an invented figure". Who confirmed and when is stored on every revision. Without the confirmation the save is refused.
- The name is a single invented word of letters only. A space, hyphen, apostrophe, digit, invisible character or a capital in the middle (`TomHanks`) is refused, because each is a way of writing a full name as one word.
- The name and description are refused when they name a listed real person or existing character. The list is matched without regard to case or accents, with invisible characters removed, with look-alike letters of other alphabets and digits read as the letters they imitate, and when the words are run together.
- They are refused when they use words that say the figure is or stands for a real person (celebrity, politician, public figure, "a real person", "a famous cricketer", "prime minister"), mention trademark or copyright, or carry a handle or a link.
- They are refused when they ask for a likeness: "looks like", "exactly like", "the face of", "resembles", "lookalike", "dressed as", "portrait of", "character from" and similar. The phrase alone is enough, whatever follows it and in whatever case or script.
- Any other comparison ("like", "inspired by", "based on", "similar to") is refused everywhere except the drawing style, where naming an art movement or style is ordinary art direction. The figure itself is described directly.
- A reference image can only be a candidate generated in Maple for this character and recorded as such. There is no upload route, and any other image, including one stored under the character by some other means, is refused.
- Every image prompt that carries a character states, outside the description, that the figure is invented and must not depict, resemble or imitate any real person, public figure, celebrity, politician or trademarked character, whatever the description says, and that the same holds for the slide's visual description. The description travels as data.
- When a run names a character, the rest of what goes into its image requests is checked too. The requester's own text is refused before any spend if it names or points at a real person or an existing character: the post's title, brief, audience and stated brief fields for a deck, and the slide's illustration direction for one image. The same text is accepted when no character is used. An illustration direction written by the writing model that fails the check is replaced with a neutral one before any image is asked for, and the result says so.
- The rules are applied again to the stored record when a character is approved, before a reference sheet is estimated, and before a run that names it is estimated, queued or sent.

#### What the rule does not catch

These checks reduce the chance of a real person's likeness; they cannot rule it out. After them, the following still pass:

- **Anyone who is not on the list.** The list holds a few hundred well-known names. A local politician, a company's founder, a regional actor or anyone else not listed is not recognised by name, as a single-word character name or inside a description.
- **A person described without being named.** "The CEO of" a named company, "the woman who reads the evening news on" a named channel, or simply an accurate description of someone's face, build and clothes names nobody and trips nothing.
- **Other languages and scripts.** The words and phrases are English. A likeness asked for in Hindi, or a name written in Devanagari, Arabic or Chinese characters, is not matched. Look-alike handling covers Cyrillic and Greek letters that imitate Latin ones, not more.
- **Private individuals.** No list can hold them, and nothing distinguishes an invented description from one written from a photograph the owner is looking at.
- **An artist named as a drawing style.** Comparisons are allowed in the drawing style so that art movements can be named; "in the style of" an unlisted living artist passes there. That does not make the character a real person, but it is a likeness of someone's work.
- **A style's own reference images.** They may be uploaded images, and they fill the reference places a character leaves free, so an uploaded picture can travel in the same request as a character's generated ones. The prompt tells the model to take only palette, lighting and rendering from them, which is a request and not a guarantee. A character with three references leaves no place for them.
- **What the image model does.** The prompt forbids real people; the model may still produce a face that resembles someone.

What remains, after all of this, is the owner's recorded confirmation that the figure is invented, and the owner's review of the candidates before choosing them and approving the character. That confirmation is the control; the checks support it and do not replace it.

**Reference images through the budget.** An owner generates a small set of candidates from the saved description: two by default, four at most, at a chosen size and quality.

- The estimate shows how many images, at what size and quality, and the hold for each and in total. It reserves and sends nothing.
- Generating needs an explicit confirmation and the token of that estimate; a changed character, choice or setting needs a new estimate.
- The whole set's hold must be within the per-run cap, checked at the estimate.
- Each candidate goes through the guarded reference call: its own hold is taken under the daily and monthly caps before it is sent, and the provider's reported usage is recorded afterwards.
- Nothing is retried. The set stops at the first candidate that is not stored. A request refused before it leaves Maple holds nothing; a rejected one is settled at what the provider reported; one with no known outcome keeps its hold until an owner records what the provider's usage page shows for it: not charged releases the hold, charged settles it at the amount entered, within what was held.
- The worker runs inside the content write gate, like a studio job: while a backup has writes paused, a queued set stays queued and nothing is spent.
- A candidate is kept up to 8 MiB, and a character's own image may be that large as a reference, so every candidate that is stored can be chosen. An 8-bit PNG at the sizes Maple asks for cannot exceed about 6 MiB; anything larger is not kept and the result says so. Uploaded style references stay at 4 MiB.
- Candidates are stored as ordinary private assets of the project, filed under the character. They cannot be opened through a creative's asset link.
- The owner chooses up to three candidates as the character's references, then approves the character. If it already has references, they are sent with later candidates so a second round stays the same figure.

**Use in a deck.** A run, or one regenerated image, may name one approved character of the same project.

- Every illustrated slide's image request then carries the character's reference images and one fixed description of it, and the writing request is told its name and description so each illustration places it in the scene.
- At most three reference images travel with a request. The character's come first, all of them; the style's reference images fill the places left. A character with three references leaves no room for the style's, whose art direction still travels as text. The result says how many were left out.
- The hold for each image includes every reference sent, so the per-run cap is checked against the character's references too. The run has one hold and one receipt, as before.
- A character that is a draft or retired, belongs to another project, is unknown, cannot be read by the requester, or has lost its reference images is refused at the estimate, at queueing and again before each request is sent. To anyone who is not an owner, a draft or retired character answers exactly like one that does not exist. A character changed after the estimate needs a new estimate.
- The job records which character and which revision was used.
- A run that names no character sends the same requests and takes the same holds as before. Estimates made before this is released stay valid: the same estimate, token and stored job context were produced by the released code and by this code for eight kinds of request.

### Not verified

- No image was generated. Nothing shows that the image model keeps a character recognisable from reference images, that two references work better than one, or that candidates of one description look like one figure. That needs an owner-run reference sheet and a deck.
- A real candidate's file size is not known. The 8 MiB allowance rests on the provider returning 8-bit PNGs at the size asked for; if it returns something larger, that candidate is paid for and not kept.
- Backup, verification, restore and offline cleanup were exercised against an in-memory database with synthetic records, not against a production backup.
- The settings screen was type-checked and linted but not opened against a running backend.
- The real-person rules were tested against the phrases in the test file. How they behave on what owners actually write, and how often they refuse an innocent description or an ordinary brief, is not known. Refusing every comparison outside the drawing style is deliberate and will sometimes refuse harmless wording; the message says how to rephrase.

### Left

- The editor's Generate dialog does not offer a character yet; what it needs is at the end of section 9 of the contract note.
- A deck does not remember its character: "regenerate this image" must be told which character to use.
- A character cannot yet be chosen per slide (it appears in every illustration of the run or in none), and a run takes one character, not several.
- Studio jobs that end uncertain still have no screen for recording their outcome; only reference-sheet candidates do.
- Characters for another project wait on the same decision as generation for another project.

## Style library

There are thirteen built-in styles. Each is a complete pack: palette and type (background, text and accent colours, sans or serif, optional capital headings), panel shape, accent treatment, image art direction (subject framing, lighting, motifs, what to avoid), the layouts it favours, written guidance and three example slides.

| Style | In one line |
|---|---|
| Maple Editorial | Warm rose and plum, generous margins, one calm idea per slide |
| Retro Editorial | Cream paper, outlined retro illustration and maroon accents |
| Cinematic Big Caption | Dark maroon atmosphere with oversized cream captions |
| Minimal Explainer | Near-white canvas, black type, one soft object or diagram |
| Bold Signal | Saturated cobalt with a signal-yellow accent and capital headlines |
| Soft Pastel | Peach cream, rounded shapes and diffused daylight |
| Night Neon | Deep indigo night with a mint neon accent |
| Paper Craft | Cut-paper collage on kraft cream with a terracotta accent, serif |
| Clean Corporate | White space, navy type and a confident blue |
| Field Organic | Sage paper, deep green serif type, morning light on natural materials |
| Blueprint | Navy drafting paper, pale blue line work, capital headings |
| Atelier Serif | Warm black, ivory serif type and a brass accent |
| Studio Product | A product hero on a seamless backdrop beside a curved panel: name, benefit, spec, button |

The first four existed before and keep their IDs, revision and colours, so saved decks and project defaults that name them are unaffected; they gained art direction, favoured layouts and examples. The names, palettes and wording are Maple's own. Example copy is synthetic and states no facts.

A style's reference images are chosen in the style screen by looking at them: it lists the stored images of Maple Studios Marketing that an owner may open, as thumbnails, and a click chooses or removes one (three at most). This replaced typing a project ID and an asset ID on 8 December 2026. The rules for what a reference may be are unchanged, and the list only offers images that pass them.

A project still picks its default in Creative settings, now from a grid of every active style drawn in its own colours, and an owner can still save new styles. Revision, permission and import rules are unchanged: every save is an immutable revision, only owners edit, and people who generate see each style's colours, summary, favoured layouts and example copy (so a picker can draw a real sample) but not its guidance, image prompts or reference image IDs. The style screen shows the style's example slides drawn by the real renderer.

Type is still two families, a sans and a serif. The newer layouts set the sans in Geist (browser), Noto Sans (deck file) and Inter (Figma), with a heavy display cut for names and figures; a style cannot yet choose a specific typeface.

## Maple style and Markdown imports

Owners manage **Settings → Carousel styles**. The built-in Maple Editorial profile supplies warm rose/plum colors, logo, footer and varied cover, split, editorial, quote, steps and closing layouts.

For a new profile, choose an ID and name, upload a UTF-8 `.md`/`SKILL.md` file or paste guidance, set the colors/font/footer and add up to three approved examples. Preview, review warnings, confirm and save. Every save creates an immutable revision. Nonowners with generation access see active style choices only, not the private guidance or disabled drafts.

Imports are style data, not installed executable skills. No scripts, tools, remote includes, arbitrary CSS or file access are granted. Application policy, permissions, budgets, evidence rules and human review remain authoritative. Files are limited to 16 KiB; generation uses the first 6,000 UTF-8 bytes plus bounded examples and tokens. Put the most important rules first. Do not put credentials or confidential unrelated company material into a style file.

A useful profile describes tone, typography, color usage, illustration direction, slide rhythm, safe margins, copy length and what to avoid. Add approved examples and revise the profile based on real review feedback. This is prompt/context adaptation, not model-weight training. Active, currently supported editorial rules are included only for actors with learning-read permission. Style references cannot become factual citations.

## Editing and Figma

Copy and branding remain separate from generated images so text stays editable. Preview, image export and channel attachment use the same renderer and fit checks. Export the deck JSON for the Maple Content Figma plugin, edit, then import the returned JSON against the matching deck revision. Figma changes are protected from automatic rewriting. This remains a manual handoff; automatic Figma synchronization and mixed-media video generation are not included.

## Verification

Provider calls are mocked in automated tests; local checks do not spend API credits. A real provider-generated carousel still needs a user-initiated first run to assess aesthetic quality and the configured account/model availability. Publishing connectivity is a separate operational check.

### Engine work of 6 December 2026: verified, not verified, left

**Verified** on the branch, with every provider call a stand-in:

- Geometry, fit and drawing of every layout in the browser renderer (64 frontend tests), the deck file (text extracted from the generated PDF) and the Figma plugin (34 tests against the Plugin API stand-in, including an untouched round trip).
- The original layouts draw exactly as before, in the browser renderer and the deck file.
- Hold arithmetic for every size and quality; refusal at the per-run, daily and monthly caps before anything is sent; the recorded charge equals reported usage.
- The exact provider requests: endpoint, size, quality and, with references, the multipart `image[]` files.
- Reference validation and every permission denial described above, including the project rule at save, at the estimate and at the send, and the pixel-size bounds for PNG, JPEG and WebP files.
- The reference-image function on its own: scope, permission, connector and reference refusals before any hold; the hold and its idempotent receipt; refusal at the per-run and daily caps; release, settlement and a retained hold for the three outcomes.
- That neither request form carries `complexity`, and the three- and five-minute waits.
- A plan that returns a null, mistyped or overlong spec line, button or illustration direction still produces the deck, with notes, and with no repair call spent on it.
- The image prompt's size is checked at the estimate with the largest illustration direction a plan can return, measured in bytes, and a style and preferences that would overflow it are refused before any spend.
- One regenerated image on a full-bleed slide of a deck without a style gets the composition for its panel.
- Capital headings are drawn on the six original layouts, and on decks saved before layouts existed, in the browser, the deck file and the Figma plugin; slides without the setting draw exactly as before (the same 42 browser cases and the deck file's drawing operators were compared with the base commit again).
- All thirteen style packs pass the same validation as an owner's style, and their examples fit their layouts.
- The thirteen new layouts and the thirteen styles were rendered by the real browser renderer on a local page and looked at, first with synthetic pictures and then, after the rework, with the owner's reference photographs as stand-ins beside the reference slides.

**Not verified:**

- No real image or text generation was run, so nothing shows that the image model keeps its subject clear of the panel, keeps text out of the picture, or follows reference images; nor what a portrait or high-quality image actually costs. Composition by prompt is a request, not a guarantee: expect some images to need regenerating.
- The holds are bounds from published figures for earlier models, not measurements.
- `complexity` was sent to the provider for the first time on 8 December 2026 and refused by `gpt-image-2.5-flare`; it is no longer sent (see above). `gpt-image-2.5-sunburst` has not been tried with or without it. How long a high-quality request with three references really takes is still not known; low-quality portrait requests took 11 to 14 seconds.
- The Canva deck file was not imported into Canva. In particular, how Canva treats the curved panel, the gradient fade and an image larger than the page is not known.
- The plugin was not run inside Figma. Pinned layers inside an auto-layout frame, the vector panel, the gradient fade and Figma's numbered list were exercised only against the stand-in.
- The settings screens were type-checked and linted but not opened against a running backend.

**Left:**

- The editor does not yet offer the new layouts, the spec line and button, or the size and quality choice. What it needs is in `carousel-engine-contract.md`. (Done in phases 1 and 2 of the editor work.)
- A condensed display face and more typefaces generally; grain on panels; a subject that overlaps the panel. The collage cover, a soft gradient on panels and the picker order for the six original layouts were built on 8 December 2026; see below.
- A picker for a style's reference images: built on 8 December 2026.
- Exact 4:5 image sizes. The models accept custom sizes, which would avoid the crop, but no price is published for them.
- Revisiting the holds after the first real runs.
- Characters: built on 7 December 2026, see "Characters" above.

### Phase 3 work of 8 December 2026: verified, not verified, left

On branch `dev/carousel-engine-bca5d3`, on top of `b008a55`. Every provider call in the tests is a stand-in; nothing was generated and nothing was sent to Canva or Figma.

**Verified:**

- The collage cover in the browser renderer (tests on the real renderer with a recording canvas): which pictures are used and in what order, the arrangement for two, three and four, corners by panel shape, each picture clipped to its tile and cropped from its centre, the copy beneath, the brand line on a first slide only, the two fallbacks, the note for each state, and a refusal that names the slide when a picture cannot be loaded.
- That it follows the deck: reordering, replacing or removing a picture changes what is drawn; an image used twice counts once; a video is never a tile; nothing is stored on the cover.
- The closing keyword: the pill's size, rounding and centring, the keyword stepping down to stay on one line and being refused when it cannot, the fade and the solid panel under the text, the ring variant without a picture or where the accent is kept for text, and label contrast.
- The same two layouts in the Canva deck file: real text with the field each piece came from, each picture embedded once however many pages draw it, one note for a picture the file cannot carry, and a file that still builds with no pictures at all.
- The same two layouts in the Figma plugin against the Plugin API stand-in: the tiles laid out by auto layout land exactly where the shared geometry puts them; image fill or placeholder per tile; the pill, its wash and its panel; an untouched deck returns exactly what was sent; edits to the keyword and the cover headline come back; a keyword too long is refused with nothing left behind.
- Generation, with stand-in providers: when a run opens on a collage cover; that the cover gets no illustration and the other slides get exactly the number asked for; the refusal, with the number that fit, before anything is reserved; what the writing request is told; that the cover is a collage whatever the model returns; the keyword only on an illustrated last slide of a style that favours it, and every built-in style offered exactly what it was before; a run from estimate to finished deck.
- After an independent review (8 December): a single image for a collage cover is refused at the estimate and at the queue with nothing reserved; a collage cover keeps no illustration direction; the repair pass can neither be offered nor apply the three layouts that belong to one position; a keyword the pill cannot hold fails the fit check, so the browser and the deck file draw the editorial slide and the plugin builds it, instead of two of them drawing one thing and the third refusing the deck; the plugin's tiles are held against Maple's own draw list for the same copy; the stored-image list keeps looking past rows that cannot be chosen and passes over a row it cannot read.
- Text brought back from a design tool on a collage cover and a closing keyword maps to heading, body and brand line, and an untouched deck changes nothing.
- Soft panels: one gradient per panel and nothing else changed, in the browser, the deck file (text in the same place, pages without a panel identical) and the plugin (one layer per panel, following a side panel's outline); the tone rule for all thirteen built-in palettes and for palettes that leave no room; that flat slides and the six original layouts draw what they drew.
- The picker order: current layouts first, the six original layouts last with a kind of their own, and `layoutCatalog` unchanged for everything else.
- The stored-image list for style references: owners only; only images of the generation project that pass the rule a saved reference gets; other projects, deleted creatives, non-images and character images never listed; pages in order without repeats.
- Looked at, drawn by the real browser renderer on a local page at 1080×1350 with drawn stand-in pictures: the collage cover with two, three, four and five pictures and in seven of the built-in palettes; its two fallbacks; short and long copy; the closing keyword in the same seven palettes, with a long keyword, without a body, without an image and with the accent kept for text; soft against flat panels for a light and a dark style.

**Not verified:**

- No image was generated, so a collage has not been seen with real illustrations, which are what decide whether the crops look good. A tile crops each picture from its centre; a subject placed for a side panel (off to one side) may be cut.
- The Canva deck file was not imported into Canva. How Canva treats a picture clipped to a rounded tile, and a gradient drawn inside a curved panel, is not known. If it drops the clip, the tiles arrive with square corners or as full uncropped pictures.
- The deck file now holds each picture once and draws it on every page that shows it (its own slide and the collage cover). Whether Canva's importer keeps one shared picture on several pages, or drops it from all but one, has not been tried by anyone.
- The plugin was not run inside Figma. Per-corner radii on an image-filled rectangle, a fixed-height pill inside auto layout, and a pinned shade layer inside an auto-layout panel were exercised only against the stand-in.
- The style screen's picker and the "Panels" choice were type-checked, linted and tested as logic, but not opened against a running backend. The picker downloads each stored image in full to show its thumbnail (up to 4 MiB each, twelve to a page); acceptable for an owner's settings screen, and the first thing to change if it feels slow.
- The editor does not pass the deck to the renderer yet, so in the editor a collage cover is drawn as its fallback until the changes in section 10 of the contract note are made.
- The check that refuses a text return after a collage cover's pictures changed is exercised only through the existing return tests, not by a test of its own.

**Left:**

- The editor changes listed in section 10 of `carousel-engine-contract.md`.
- Turning the collage cover, the closing keyword and soft panels on for built-in styles: an owner decision, recommended after one real deck.
- A condensed display typeface: an owner decision, see above.
- Grain; a subject that overlaps the panel; choosing which pictures a collage uses, or how they are cropped.
