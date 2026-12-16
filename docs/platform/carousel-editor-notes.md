# Carousel editor and Content page: notes from the editor stream

Branch `refs/heads/dev/carousel-editor-007fc9`, written 6 December 2026 and extended on 7 December
("Phase 2" below). Phase 1 was released on 6 December; phase 2 is not pushed, merged or deployed. No
generation was run and no backend, renderer or shared layout file was changed.

This covers items 5 and 6 of `carousel-studio-goal.md`: the editor and the Content page.

## What changed for users

### The carousel studio is now a workspace

*Replaced on 8 December 2026 by the full-window editor; see "The editor rebuilt as a full-window shell"
below. What follows is how it was, kept for the reasoning behind rules that still hold.*

Open a carousel item and choose Design. Instead of four tabs of form fields there are three parts side
by side, and a full-screen button that gives them the whole window:

- **Slide rail** (left). Every slide as a small rendered picture, numbered, with a lock on protected
  slides and a camera on video slides. Add, duplicate, move earlier, move later and remove sit under
  the rail. Drag a slide to reorder it.
- **Canvas** (centre). The real slide, drawn by the same renderer used for export, at a zoom that fits
  the space. Zoom in, zoom out and fit are under it. Click the heading, the body or the footer on the
  slide and type: the text is edited where it sits, at the size it will be drawn.
- **Inspector** (right). Three sections for the selected slide:
  - *Content*: heading, body, footer, media type, the protect-from-AI switch, source references.
  - *Design*: a layout picker that shows every layout drawn with this slide's own copy, a style picker
    that shows each style as a sample slide, and the colors and type style.
  - *Image*: attached media, upload, visual direction, and assisted creation (storyboard and one image).

The canvas and the inspector edit the same slide, so a change in one shows in the other at once.

**Fit feedback.** Under the canvas the studio says whether the copy fits, using the renderer's own
checks. It names the field, says what happened and why: for example that the body is too long for the
Split layout so the slide is being drawn with Editorial instead, or that a heading does not fit even in
Editorial and the slide cannot be exported until it is shortened. Weak text contrast is reported the
same way. When the renderer refuses a slide, the last good drawing stays on screen, dimmed, with the
renderer's message.

**Undo and redo.** Slide edits (typing, layout, colors, add, duplicate, remove, reorder, applying a
style) can be undone and redone. A run of typing in one field is one step. Undo lands on the slide that
changed. The history survives a save; it starts again when the deck is replaced by the server (a
reload, an applied result, a Figma return, a restored version).

**Keyboard.** Cmd/Ctrl+Z undo, Shift+Cmd/Ctrl+Z redo, Cmd/Ctrl+S save, Cmd/Ctrl+D duplicate, arrow keys
or J/K to move between slides, Alt+arrow to move a slide, Delete to remove it (it asks first), + − 0 to
zoom, Esc to stop editing text and then to leave full screen. Plain keys are ignored while typing. The
keyboard button in the toolbar lists them.

**Removing a slide now asks first**, from the button as well as the key. It did not before.

### Generating is a guided dialog

**Generate** in the toolbar opens three steps:

1. *What to make*: the source brief, slide count, illustrations, the style (as rendered samples), the
   optional brief fields, writing skills, then **Estimate full carousel**. "Copy only, or one
   illustration" at the bottom holds the storyboard and single-image requests.
2. *Brief and cost*: the reservation with the repair reserve shown separately, what the generator will
   work from (editable, with **Update estimate**), the gaps, the skills in use, then **Generate
   carousel · reserve $…**.
3. *Results*: progress, the result gallery, the notes for the reviewer, **Apply result**, cancel, and
   the saved versions with preview and **Restore as draft**.

**Results** in the toolbar opens step 3 directly and shows Running or Ready. People who cannot generate
see only step 3, as they saw only the Results tab before.

Every message the old studio showed is still shown, word for word: the save-first notices, the role
that cannot see costs (since 16 December 2026 it may confirm within the project's limits, without seeing an amount), the required question that blocks generation, the "you changed what the
generator will work from" notice, the unconfirmed-request retry, stale-result and uncertain-outcome
notes, cancellation, and the 10-slide restore refusal. Because a dialog covers the workspace, errors
and notices are repeated inside whichever dialog is open.

### Export is one place

**Export** in the toolbar holds, in order: PNG/JPEG download (current slide or each slide), the Figma
plugin download with **Export to Figma** and **Return Figma JSON**, the Canva, Figma and Adobe handoff
panel, and **Attach slides to a channel**. The handoff panel is the same component as before
(`CreativeHandoff`); in the carousel designer it now appears inside this dialog instead of under the
studio. For other formats, and on "Upload finished assets", it is where it was. A link typed into it
survives moving between the two places.

Conflict behaviour is unchanged: `afterConflict` in `carousel-draft.ts` still decides between locking
with a reload prompt and refreshing.

### The Content page

- **Header**: the project switcher and **New content** are in the page header beside Creative
  settings. New content is now offered on every planner tab (it was missing on Topics and Publishing);
  it still needs the same `createContent` capability.
- **Board**: each card shows a thumbnail, the title, format and platform, the status, the planned date
  and the owner. For a carousel the thumbnail is the first slide of its deck, drawn when the card
  scrolls into view; other formats show a format tile.
- **List**: the same thumbnail beside the title, then platform, status, owner and planned date.
- **Item view**: the stage strip is slimmer and shares a row with the platform and the activity
  button, so the work has the room. A carousel that is still in production opens in the designer
  rather than on Script. Brief, Script, Review and Publish are one click away in the strip; "Open
  review →" stays beside the designer switch.

At phone width (checked at 388px) neither the page nor the item view scrolls sideways. The workspace
stacks: toolbar, slide rail as a row, canvas, inspector.

## Permissions and locks

Nothing was loosened. The checks are the same expressions as before, moved into
`studio/useCarouselStudio.ts`:

| Action | Still requires |
| --- | --- |
| Edit slides, undo, reorder, add, remove, in-place editing | `capabilities.edit` from the studio API and the item's `canEdit` (not archived, no publishing lock, `update`), and not busy, in conflict or waiting on a request |
| Save | the above, plus unsaved changes, no unsaved edits elsewhere in the item, at least two slides |
| Generate, estimate, storyboard approval | `capabilities.generate` and `canEdit`; a saved, unchanged deck |
| Apply or cancel a result | `canEdit`; Apply also needs a result for the current revision |
| Download images, export to Figma, attach | `capabilities.export`; a saved deck |
| Media in the canvas and thumbnails | `capabilities.export`; otherwise the slide is drawn without its media |
| Return Figma JSON, restore a version | edit rights; a saved deck |
| Upload media, attach to a channel | `canUpload` and uploads enabled |
| New content | `project.capabilities.createContent` |

Seen with a fixture viewer (edit, export and generate all false): no Generate, Save, undo or rail
actions, no editable areas on the canvas, the inspector disabled, a "View only" badge.

## How new layouts and styles appear

**Layouts.** The picker reads the list exported by `shared/carousel-layout.mjs`. That module exports
no list today, so the picker accepts the first of `carouselLayouts`, `layouts`, `layoutCatalog`,
`layoutList`, `LAYOUTS` (an array of ids, an array of `{ id, name?, description?, media?, hidden? }`,
or an object keyed by id). Until one exists it falls back to the six layouts the renderer draws today,
plus any layout id found in the deck, in generated results or in style examples. The fallback list is
the one hard-coded list in the editor (`knownLayouts` in `studio/picker-data.ts`) and is ignored as
soon as the shared module exports its own. Each thumbnail is `renderSlide` with the layout swapped in.

**Styles.** The picker reads whatever `GET /content/studio/styles` returns. A style with `tokens` is
drawn as a sample slide from its first example; one without is a named tile.

`studio/picker-data.test.mjs` proves both: a module that exports a new layout, and a styles response
with a new style, each show up with no editor change.

## With the engine branch

The engine stream answered on `refs/heads/dev/carousel-engine-bca5d3` (checked at `7c9d0e6`, `eaacf2c`
and `4f9802c`, not merged): it exports `carouselLayouts` (nineteen layouts at `4f9802c`) and
`footerGeometry`, sends style `tokens`, `examples` and `pack` to non-owners, and adds the slide fields
`spec`, `button`, `panelShape`, `accentStyle` and `headingCase`.
Its contract is `docs/platform/carousel-engine-contract.md` on that branch.

This branch reads all of that from data and behaves the same as before against today's module and API:

- **Layout picker.** Groups layouts by the `kind` the shared module gives, and marks a layout "Made for
  an image" (`media: "required"`, slide has none) or "No place for the image" (`media: "none"`, slide
  has one).
- **Spec line and button label.** The Content section shows each input when the chosen layout's
  `slots` include it (so the button also appears on the closing-call layout), with the engine's limits
  (80 and 32, one line).
- **Body hints.** A layout whose `body` is `lines` or `two-blocks` says how to write the body.
- **Styles.** A sample carries the style's optional `panelShape`, `accentStyle` and `headingCase` and
  its example's spec line and button. Applying a style copies those three and clears any the style
  does not set. `pack.summary` is the tile's description.
- **Fit feedback.** Any issue the renderer's check reports is shown, including the spec line, button
  label and footer, and a slide that is not moved to Editorial because it has a spec line or button
  says so.
- **Footer.** Its editable area comes from `footerGeometry(layout, hasMedia)` when the shared module
  exports it. Where that returns nothing, the canvas offers no footer area. The inspector then reads
  the layout's geometry: a layout that draws the footer text as its one brand line (a first-slide
  headline, a closing call) keeps the field, labelled "Brand line"; a layout that does not draw the
  text at all hides it.
- **Editing on the canvas.** Layouts that place copy from its own height (the full-bleed layouts and
  list, big number, comparison, testimonial) are edited in the inspector; the canvas says so. The
  six original layouts and Classic keep click-to-edit.

Checked three times by merging both branches in a throwaway worktree (nothing committed, worktree
removed), at engine commits `7c9d0e6`, `eaacf2c` and `4f9802c`: each merge applied without conflicts,
`tsc --noEmit` and `eslint` were clean, and every test of the combined tree passed (111 at `4f9802c`). Seen in a browser with fixture
data at `7c9d0e6` only: a `panel-left` slide with its spec line and button, the grouped layout picker
with all fourteen layouts then listed, and a style sample using a slanted panel. The reworked
full-bleed layouts at `eaacf2c` and the reworked typographic layouts at `4f9802c` (no header, footer
or page count; `headline` and `cta` added) were not looked at in a browser from this branch.

### Still to wire

Items 1, 2 and 4 of the first list (image size and quality, the same for one image, click-to-edit on
the flowing layouts) were done in phase 2; see below. What remains:

1. Two text areas for a comparison instead of one body with a blank line.
2. `knownLayouts` in `studio/picker-data.ts` (the interim list of six) can be deleted now that the
   shared module's list is released; it is only read when the module exports none.
3. A light way to get a deck's first slide. Board thumbnails call the existing
   `GET …/items/:id/studio` once per carousel card as it scrolls into view, cached per item revision.
   That response includes every saved version.

## Review fixes (6 December, after the first merge)

The parent session merged this branch at `171eb89` with the engine and reel branches and had it
reviewed. The review found no lost capability check and no changed request shape, and these defects,
all fixed here:

1. **Item lock.** The studio's document-level shortcuts and its dialogs sat outside the fieldset
   that the item view disables while it is busy or out of date, so a slide could be changed or saved
   during a handoff action. The studio now takes that lock as a prop (`locked`) and applies it to
   editing, saving, every shortcut and every dialog action; the dialogs say why. The item view tracks
   busy work per source, so the studio finishing no longer clears the lock while a handoff runs.
2. **Export dialog closing on a click in the handoff panel.** The panel belongs to the item view's
   React tree, so the dialog saw the click as outside. Anything inside the dialog's own DOM now counts
   as inside.
3. **Focus stolen after a shortcut that did nothing.** Focus moves to the selected slide only after a
   command that changed something, and never out of a field being typed in.
4. **Cmd/Ctrl+S while typing.** The in-place editor and the inspector fields stay open and focused
   through a save; what is typed during the save is kept as unsaved changes; an undo that lands on
   another slide keeps the editor open there. Plain-key shortcuts (arrows, J/K, Delete, zoom) act only
   when focus is inside the workspace, so keys typed after focus falls back to a surrounding container
   do nothing.
5. **Rendering queue.** Draws run two at a time by priority (selected slide, rail, pickers and
   galleries, board) with one slot kept for the selected slide, time out after 25 seconds, and are
   dropped when superseded. Board thumbnails withdraw a deck lookup when the card leaves the page,
   stand down while an item is open, and no longer remember a failed lookup. A deck lookup already in
   flight cannot be cancelled, because the shared request helper takes no abort signal.
6. **Focus after a dialog closes** returns to the control that opened it.

Smaller ones: a dragged slide no longer inserts its id into a text field; Reload is offered inside a
dialog after a conflict; an edit that changes nothing no longer clears the estimate; result
thumbnails print the renderer's message; and the canvas no longer shows the previously selected
slide's drawing behind an error for the current one (found while checking these).

New tests: `render-queue.test.mjs` (limits, priority, the reserved slot, timeout, abort) and two in
`keyboard-map.test.mjs` (where a key may come from; which commands change something).

Checked on a trial merge with `feature/content-creative-agents` at `f820ee3` in a throwaway worktree
(nothing committed, worktree removed): no conflicts, `tsc` and `eslint` clean, 127 tests pass. Seen
there in a browser with fixture data: typing through Cmd+S; no focus theft after no-op shortcuts;
clicking in the handoff panel; focus back on Export after closing; the lock during a nine-second
handoff request (dialog actions disabled, Cmd+D, Alt+arrow and Cmd+S doing nothing, then released);
all nineteen layouts plus Classic drawn in three groups; a closing-call slide with Button label and
Brand line; a full-bleed slide with Spec line and Button label and no footer field. The pane was
hidden during this check, so dialog exit animations were switched off for it.

## Phase 2 (7 December 2026)

Built on the released code (`feature/content-creative-agents` at `965816e`, which includes phase 1
and the engine). Not pushed, merged or deployed; no generation was run.

### What changed for users

- **Illustration size and quality.** When a run includes illustrations, the Generate dialog offers
  Illustration size (Square 1024 × 1024, Portrait 1024 × 1536) and Illustration quality (Low, Medium,
  High), starting from the project's saved defaults. The estimate then says what will be generated,
  what is held for each illustration and in total, and how many reference images go with each.
  Changing size or quality drops the estimate, so a fresh one is needed before generating. The same
  two choices sit beside "Estimate this image" for a single illustration. Up to ten illustrations can
  be asked for (never more than one per slide); a run the per-run cap refuses shows the server's own
  message.
- **Characters.** Where the server offers characters, the Generate dialog shows the project's approved
  ones with their first reference image, "No character" first and chosen by default, only for runs
  with illustrations. Choosing one drops the estimate; the new estimate names the character, says how
  many of the reference images are its own, and its hold already includes them. A finished run shows
  the character it used. The same picker sits beside "Estimate this image", because a new image does
  not remember the deck's character. Where the route is missing or refused the dialog is exactly as
  before and no `characterId` is sent.
- **Copy on the newer layouts is edited on the slide.** The full-bleed layouts and the newer
  typographic ones place their copy to suit its length. The canvas now finds where each piece was
  drawn and offers the heading, body, spec line, button label and brand line for editing in place
  there. On these layouts the slide stays drawn whole while you type and the editor sits over the
  text; the six original layouts are unchanged. A list or comparison body is drawn in pieces, so it is
  still edited in the inspector.
- **Spec line and button label** show their limits (80 and 32) and the renderer's fit notes in the
  inspector, and are highlighted on the canvas while their field has focus.
- **Image guidance.** With a layout built around an image and no image on the slide, the inspector
  says so and offers Upload an image, Generate this image and Choose from attached media. With an
  image on a layout it fills, it says the image may be cropped. With an image on a layout that has no
  place for one, it says the slide is drawn the standard way instead.
- **A carousel with nothing saved** opens with two options side by side: Generate a carousel (for
  people who may) and Write it yourself, which opens the first heading for typing. Its status reads
  "Starter slides · nothing saved yet", never "Unsaved changes", until a slide is changed.
- **Phone width.** At 388px every control in the item view, the studio's dialogs and the Content page
  is at least 40px in both directions. They were 29 to 38px.

### Rules that carry over

Nothing new bypasses a capability check or the item lock. Size, quality and character are form state
that only reaches the server through the existing estimate and job calls, which go through the same
`run` guard (`locked`, `busy`) and the same `canGenerate` gate as before. In-place editing of the new
fields uses the same `mayEdit` and `editable` rules as the heading and body. Upload from the image
guidance needs `canUpload` and uploads enabled; Generate this image needs `canGenerate`.

Request shapes follow `carousel-engine-contract.md`: `imageSize`, `imageQuality` and `characterId` are
estimate query parameters and job `options` fields. A run without illustrations sends none of them,
and a run without a character sends no `characterId`, so such a request is byte-for-byte what it was.

### Tests

New pure modules with tests: `studio/image-options` (choices, defaults, illustration counts, the
single-image request, stale estimates, the hold in words), `studio/character-options` (which
characters are offered, falling back to none, the estimate and job lines), `studio/composed-regions`
(finding drawn copy, checked against the shared module's own draw list for every layout that lists a
spec line or button). Added to existing ones: request building and estimate invalidation for size,
quality and character in `carousel-brief.test.mjs`; the starter-deck status in
`carousel-draft.test.mjs`; the image guidance in `picker-data.test.mjs`. 152 tests in all.

### Seen in a local browser, with fixture data

Chromium against a temporary page that replaces `fetch` (not in the branch), at 1440×900 and 388×800:
the size and quality fields defaulting to the fixture project's portrait and medium; seven
illustration choices for six slides; the character tiles with pictures, a draft character left out;
an estimate showing the hold per image and in total, three references split between character and
style, and the character line; the dialog without a Character section when the route answers 404; the
first-run panel, its status, Start writing opening the heading, and Generate opening step 1; a
full-bleed slide with four editable areas and the spec line typed in place and undone; the cropped
and needs-an-image notes with their actions; at 388px no control under 40px and no sideways scroll in
the item view, the Generate and Export dialogs (handoff panel open) and the Content page.

### Not seen

- Anything against the real API: real defaults, a real estimate's `image` block, the cap refusal.
- Characters against a real server. The API was read from the contract at `00e99b5`, ahead of its
  implementation; the response shapes are as written there and nothing more.
- A queued run with these options, a finished run's character line, and regenerating one image with a
  character.
- In-place editing on every newer layout by eye. It was typed into on `panel-left` only; the areas
  for the others are covered by the test against the shared draw list.
- Upload from the image guidance, real touch input, Safari and Firefox.

### Review fixes (7 December)

The parent session merged `2ba4a36` with the engine's characters and had it reviewed. No blocker was
found; these were fixed:

1. **Comparison and list bodies are not offered on the canvas.** They are drawn in pieces (two
   columns with labels, or numbered items), so one editing area over them was misplaced and clipped.
   A run of drawn lines now has to be set the same way in one column, and a layout whose body is
   not plain is skipped. The canvas says the body is edited in the inspector.
2. **Line height comes from the type**, not from the gap to the next drawn row, so two paragraphs
   separated by a blank line are no longer given a doubled line height.
3. **The inspector's Image section scrolls as a whole.** Assisted creation used to sit below the
   scrolling fields at a fixed size and could squeeze them to nothing on a laptop-height screen.
4. **A stale in-place editor closes** when an undo or a layout pick leaves its field with no area.
5. **The single image's size, quality and character are disabled while defaults load**, so changing
   one early can no longer stop the project's defaults reaching the Generate dialog.
6. **Character pictures** are loaded once per character revision for the session, two at a time,
   and kept as small pictures; the picker inside the dialog's collapsed section is mounted only when
   that section is open.
7. **The canvas text editor is exempt from the 40px rule** at phone width, so it sits on the text.
8. **Upload an image** in the image guidance now looks disabled when it is.
9. **Displaced references.** When the estimate reports `image.referencesDisplaced`, it says how many
   of the style's reference images were left out to make room for the character's.

Tests added: three in `composed-regions.test.mjs` (the comparison from the review, a one-item list,
blank-line paragraphs, each against the shared module's draw list), `keyed-cache.test.mjs`, and one
in `image-options.test.mjs`. 159 tests in all.

Seen in a local browser with fixture data: a comparison slide offering only its heading on the
canvas; the Image section at 1280×720 with its fields visible and assisted creation inside the
scrolling area; at 388px the canvas footer editor at the height of the text (17.9px) while other
inputs are 40px. Not seen: the stale-editor case and the loading-defaults case by hand, and the
displaced-references line against a real estimate.

### Needed from the engine

1. **Export the canvas measure and font stack.** In-place editing on the newer layouts has to measure
   text exactly as the renderer does, so `STUDIO_SANS` and the weight rule are repeated in
   `studio/CanvasStage.tsx`. If the renderer's faces change, typed text will sit slightly off until
   that copy is updated. Exporting the measure (or `studioFont`) from `carousel-renderer.ts` removes it.
2. **Tag the text operations.** `composeSlide` returns text operations without saying which field
   each belongs to, so the editor matches them by their words. A `field` on each text operation would
   make that exact, and would let list items and comparison columns be edited in place too.
3. **Where characters are managed.** The picker says "An owner creates and approves them" without a
   link, because the contract names no screen. A path to it would let the empty state link there.
4. **`characterReferences` when a character has none sent.** The estimate line assumes
   `image.characterReferences` is absent or 0 without a character, as the contract shows.

## Phase 3: polish pass (8 December 2026)

Built on `feature/content-creative-agents` at `b008a55` (merged into the branch by fast-forward). Nothing
new in function. Only files under `src/components/pages/admin/content/` and this document changed; no
backend, shared, settings or integration file, no API shape, no dependency.

### The five rough edges from the live site

1. **Small controls at phone width.** Three were reported under 40 pixels. Two are checkboxes whose box
   is 13 to 16 pixels; each sits inside a label 40 pixels tall, and the label is what takes the tap
   (measured: 283×40 and 316×40). They are now drawn at one size and colour. The third was real: the
   area on the canvas that opens the footer for editing is the size of the footer text (234×17). At phone
   width every canvas edit area now takes a tap at least 40 pixels each way, while its outline keeps
   the size of the text. Checked by hit-testing 19 pixels above and below the footer's centre.
2. **Bringing text back from Canva.** In a local browser with fixture data the Export dialog itself
   stayed open after "Apply", but the handoff panel inside it closed and the result was shown only in
   the item view behind the dialog, which loses the place just the same. The panel now stays open and
   scrolled where it was, and the result is shown beside the action ("Saved to the slides", with what was
   and was not changed). Whether it is open and what the last return did are kept across the reload a
   save causes. The other states are said beside the action too, not at the top of a long panel:
   reading, nothing to bring back, the list of changes, and a refusal (a heading that says nothing was
   changed, then the server's sentence at reading width). Where the feature is switched on but the person
   has no Canva connection, the section says to connect one and offers no button. Where it is switched
   off nothing is shown, as before.
3. **Layout picker.** Sections now come from what the shared module says about each layout. The six
   that draw the whole branded frame (`chrome: "full"`) are the original ones; they are listed last,
   with Classic, under "Original layouts", after "Full-image layouts" and "Text layouts". Nothing is
   removed. A kind the module adds later gets a section under its own name, placed before the originals.
4. **No approved characters.** An owner is told to create one in Creative settings and given the link
   (new tab, the same project). Anyone else is told that an owner does it, with no link, because the
   characters screen is shown to owners only. With no character to choose, the lone "No character" tile is
   not drawn.
5. **Too many illustrations.** The server refuses a run that asks for more new illustrations than
   there are slides free to take one. The editor now works that out from the saved deck by the same
   rule (protected slides keep their place; where the project reuses images first, a slide that has one
   keeps it) and says so under "Generated illustrations" before the estimate is asked for: how many
   slides can take one, why the others cannot, and what to do. It does not block the button, because
   the server decides. If the server refuses, its refusal is shown under the same control, not as a
   bare error at the top; any other refused estimate is shown beside the estimate button.

### What else changed, and why

Content page
- Dates read "12 Dec 2026" on cards, lists and queues (they were "2026-12-12").
- The review status filter is the same segmented control as Board / List; it was three loose buttons.
- "More filters" is a button that opens the filters below its row. It was a disclosure that pushed
  Board / List sideways when opened.
- An empty project offers "New content" inside the empty state, to people who may create.
- Publishing has the same refresh button as the other views, keeps it beside the heading at phone
  width, and hides paging when there is one page.
- Topic cards say "No sources", "1 source", "3 sources" (they said "1 sources").
- At phone width a board lane grows with the page. It was a second scrolling box inside the page.

One name per thing
- **Owner** is the one person an item belongs to; **Assigned to** is the filter that also covers
  contributors. "Maker" and "Designer / editor" are gone from the planner, the delivery controls and
  the topic inbox. The reel production record still says "maker"; that file belongs to another stream.
- **AI edits**: the lock button said "AI changes" while the checkbox beside it said "AI edits".
- **Colours**: the interface mixed both spellings; it now uses the one the newer text uses.
- Attached images are "Image 1 · PNG" (they were "Asset 1 · png · a1b2c3"); the field is "Image on
  this slide". Layouts are shown by name, not by id, in results and in the fit note. A generation stage
  is a sentence ("Create illustrations"), not title case.
- History shows "Brought text back from Canva", "Restored an earlier carousel version" and "Applied
  generated carousel"; an action without a label is put into words, never shown as its raw name.

One look
- Native selects and checkboxes are drawn like the app's own (same height, border, chevron, colour).
  They sat side by side in the brief form, the inspector, the dialogs and the handoff panel.
- Dialog headers are left-aligned at every width; at phone width the description was centred under a
  left-aligned title.
- The handoff panel has one primary action ("Send saved deck to Canva"), names its design tools with
  capitals, says why Canva or Adobe actions are greyed, and lets long button names wrap. At phone width
  "Apply these 3 changes to the saved slides" ran past the edge of the dialog.
- In the Export dialog the handoff panel is a card beside the others. It was a card inside a card.

Nothing cut off, nothing unexplained
- Layout names and hints wrap ("Image with copy, left" was "Image with cop…"); the hint is shorter.
- Illustration size and quality stack in the narrow inspector and sit side by side in the dialog.
- A greyed "Estimate this image" says why (storyboard not approved, slide protected, video slide, or
  no visual direction).
- The result preview row has a chevron, so it reads as something that opens.
- The stage strip in the item view has room for its second line at phone width.

### Rules that carry over

No capability check was loosened and no control is shown to someone who cannot use it. Checked with a
read-only account: no Generate, Save, undo, slide actions or canvas edit areas, and every field off.
The Creative settings link in the character note is for owners only. The illustration note never
disables the estimate button.

### Tests

169 tests pass (159 before). New: the layout sections (three tests, one against the shared module as it
stands), room for illustrations by the server's rule, the wording of the note, recognising the server's
refusal, the Canva return's result, refusal and running states, and who is told to connect Canva.

### Seen in a local browser, with fixture data

Signed in as an owner unless said otherwise. "Looked at" means a screenshot was read; "measured" means
the page was checked by script for sideways overflow and for controls under 40 pixels.

At 1440×900, looked at:
- Content page: Production board and list with the filters open, Review queue, Calendar, Topics,
  Publishing, an empty project.
- Item view: Brief, Script, Design (designer and "Upload finished assets"), Review, Publish, Activity.
- Carousel studio: toolbar, slide rail, canvas, inspector Content, Design and Image; layout and style
  pickers; first-run state.
- Generate dialog: all three steps; the illustration note before and after a refusal; no characters as
  an owner and as someone who is not.
- Export dialog and handoff panel: reading, changes listed, applied, refused, nothing to bring back, no
  Canva connection.
- Keyboard: twelve presses of Tab from the first toolbar button went toolbar, slide rail, slide
  actions in that order, which is the order on screen (canvas areas, zoom and inspector follow in the
  page). No element has a positive tab index. A focused button shows a 3-pixel ring and a focused slide
  thumbnail a 2-pixel outline, both in the brand colour.

At 375×812, looked at:
- Content page: Production board, Calendar, Topics, Publishing.
- Carousel studio: toolbar, slide rail, canvas, inspector Content and Design, first-run state.
- Generate dialog: "What to make" and "Results". Export dialog: the top, the handoff panel, and a text
  return with its changes listed.

At 375×812, measured (no sideways overflow, nothing under 40 pixels; checkboxes counted by their label,
canvas edit areas by the area that takes the tap):
- Content page: Review queue, Production list with the filters open.
- Item view: Brief, Script, Review, Publish, Activity, and the carousel studio.
- Generate dialog: all three steps. Export dialog with the handoff panel open.
- A read-only account: no Generate, Save, undo, slide actions or canvas edit areas, every field off.
  A member who cannot open Creative settings: no link in the character note.

### Not seen

- Anything against the real API, a real Canva connection or a real generation.
- The Export dialog closing on the live site was not reproduced; what was reproduced and fixed is the
  panel inside it closing and the result going behind the dialog. Worth one look after release.
- Review and publishing with real review assets, scheduled posts or a publication in progress: the
  fixtures have none, so those panels were seen empty or at rest.
- At 375 pixels the item's Brief, Script, Review, Publish and Activity views, the empty project and
  the inspector's Image section were measured or not opened, not looked at.
- The reel studio, the Channels view with connected accounts, and Creative settings: not this stream's
  files, or no fixture.
- No screen reader was used. Safari and Firefox were not opened. Touch was not used; taps were
  checked by hit-testing.
- The two focus styles (a ring on buttons, an outline on thumbnails and tiles) were left as they are.
- The installed Next.js in this worktree is 15.5.22; the lockfile says 15.5.29. No install was run.

## Phase 3, second round: a simpler way to make a carousel (8 December 2026)

Asked for by the owner after the polish pass: creating a carousel was too many steps, an image sat boxed
in the middle with no obvious way to put the text on it, and the slide was small in the item drawer.
Only files under `src/components/pages/admin/content/` and this document changed. No backend, shared,
settings or integration file, no API shape, no dependency. Every call is one that existed.

### Creating a carousel

- **One start.** "Make a carousel" is the main button on the Content page; "New content" stays beside
  it for every other format and field. It opens one box, "What is the carousel about?", with a small
  visual choice of style for people who may generate. The item is made with the existing create route:
  the title is the first line or sentence, everything typed becomes the brief (which is what the
  generator reads), the format is Carousel, the channel is Instagram, and the person who made it owns it
  where they may assign. The studio then opens full screen.
- **One screen, one confirmation.** "Generate with AI" opens on the cost: a line saying what will be
  made, "What it costs", "What the generator will work from", and one button, "Generate carousel · sets
  aside $X", which stays in view. Slide count, illustrations, size, quality, character, style, writing
  skills and the copy-only and one-illustration actions are under "More options". Opening the dialog
  checks the cost with the project's usual choices, and a changed choice checks it again a moment later;
  a check asks the server for a figure and sets nothing aside. Typing in a brief line does not re-check
  by itself; "Check the cost again" does. A question the generator must have answered is asked in the
  same dialog. The confirmation is disabled in exactly the cases it was before.
- **The result where the person is.** After the confirmation the dialog closes. A line above the
  slides shows progress, then the result as thumbnails with "Use this carousel", "Details" and "Not
  now". Results stays as the history.
- **Someone who cannot generate** gets the same box without a style choice, starter slides, and one
  line: click the text to write, add a picture under Image, pick a layout under Design, then save,
  with the reason AI is not offered. No generate control is drawn for them.
- **The next step, in one line** above the slides: an empty carousel offers Generate with AI or Write
  it myself; unsaved changes offer Save; a saved deck with a boxed picture offers Put the text on the
  image; a saved deck offers Export and Send for review. It replaces the two first-run cards.
- **Words.** Generate with AI, Check the cost, set aside (was reservation and hold), slide copy (was
  storyboard), "Generate part of it" (was Assisted creation), Use this result (was Apply result).

### Layouts and images

- A slide with an image is shown the "Text on the image" layouts first, then "Text only", then
  "Original layouts · the image stays in a box". A slide without an image is shown "Text only" first.
  Headings and order come from what the shared module says of each layout (`placement`, `media`,
  `chrome`).
- When a slide's image sits in a box (Classic, an original layout, or a text-only layout), the
  inspector offers "Put the text on the image" on every tab, and the next-step line offers it for a
  saved deck. It chooses the first such layout the slide's copy fits, bottom panel first, is one undo
  step, and never happens unasked. Where the copy is too long for all of them it says so, and why,
  with no button, because the switch would not show.
- After a style is chosen the text says each slide's layout stays, names the layouts the style is made
  for, and offers to use them on this slide or on all slides. A slide with an image gets one that puts
  the text on it; a slide without gets one that needs no image; protected slides are left alone.

### The slide is the largest thing on screen

At 1440×900 the slide was drawn at 23% in the item drawer on the live site, and at 39% full screen. In
the drawer it is now 39% (418×523 pixels), and nothing below it scrolls. What changed:
- the two first-run cards became the one-line next step;
- the designer / uploads switch sits at the start of the studio's own header, so that row is gone;
- the drawer's header is one line in the designer, and its padding is tighter;
- the canvas hint shares the line with the slide count;
- in the designer the drawer covers the window, which also removes the strip of cut-off sidebar words.
Full screen still hides the item's steps; its button now says "Full screen" in words.

### The rest of the list

- Step tracker: its second line wraps instead of being cut off, and the arrows have room.
- Toolbar: Undo, Redo, Reload and Keyboard shortcuts show a label on hover; each has an accessible name.
- Under the slide rail: "6 of 10 slides" and "Drag to reorder" are two centred lines.
- Publish step: "Choose project account" is a bordered row with a chevron; a greyed "Save draft" has a
  filled background and says "Nothing to save yet."
- Board cards: the title has the card's full width; the picture sits with the format and channel
  beneath it.
- At phone width, full screen scrolls as one column instead of overlapping.

### What would need a backend change

1. **Saving the audience and takeaway into the Brief.** Done on the engine branch since this was
   written (contract section 11): when a result is used, the server keeps the audience typed for that
   run in the Brief if that field is empty, and the takeaway with the deck. The editor does not write
   them itself; the dialog says they are kept.
2. **Discarding a result.** "Not now" stops offering it in that browser; the result stays under
   Results. There is no route to discard one.
3. **A project's usual channel.** There is none in the API, so the box uses Instagram.
4. **Knowing before the item exists whether the person may generate.** The studio says so once the
   item exists. The box chooses its words, and whether to ask for a style, from the account's
   generation permission and the Marketing project's id.
5. **A pasted link** is kept as the brief text. Nothing fetches it.

### Tests

175 pass (169 before). New: the title and the create request made from what is typed (three tests);
layout sections by whether the slide has an image, against a fixture and the shared module; which
layouts box an image and which carry the text on it; a style's layout for a slide.

### Seen in a local browser, with fixture data and a stub run

No provider was called and nothing was generated; the stub run finishes by itself with fixture slides.
- At 1440×900, looked at: the box as an owner and as a member without generation; the studio opening
  full screen; the cost screen and its confirmation; progress and the result line; using nothing (the
  apply itself was exercised in earlier rounds, not this one); the boxed-picture offer in the inspector
  and in the next-step line, and the too-long-copy case; the layout sections for a slide with an image;
  the style's layouts offer; the drawer at 39% with the header on one row; a tooltip on hover; the
  Publish step; board cards; the upload view.
- At 375×812, looked at: the box, the cost screen, the result line, full screen, the studio header.
  Measured there (no sideways overflow, nothing under 40 pixels): the box, the Generate dialog, the
  studio in the drawer.

### Not seen

- Anything against the real API: creating an item, a real cost check, a real run, using a real result.
- "Use this carousel" was not clicked in this round; it calls the same apply as before.
- The second project as an owner ("switched on for Maple Studios Marketing only"): the words are there,
  the path was not opened.
- A tooltip on keyboard focus: the preview pane did not show one; hover did.
- Switching between the designer and "Upload finished assets" changes the drawer's width (full window
  and 960 pixels), as it did before between 1360 and 960.
- No screen reader, Safari or Firefox.

## Phase 3, third round: the collage cover, the closing keyword and soft panels in the editor (8 December 2026)

The engine's phase 3 work (`dev/carousel-engine-bca5d3` at `f0d296f`) was merged into this branch inside
the worktree, and the editor now does what section 10 of `carousel-engine-contract.md` asks of it. Apart
from the merge, only files under `src/components/pages/admin/content/` and this document changed.

### What the editor does now

1. **The deck goes to the renderer** wherever a deck's slide is drawn: the canvas, the slide rail, the
   layout picker's tiles, results and saved versions, the result line above the slides, the board
   thumbnail, and the two export loops (download and attach). `SlideCanvas` takes the deck as an
   optional prop. Someone who may not download media is given every slide without its picture, so a
   collage cover falls back to plain type instead of failing to load one.
2. **The same slides go to `composeSlide`** for the click-to-edit areas, so they sit where the copy is
   drawn whether the cover is a collage or has fallen back to a headline.
3. **A collage cover is redrawn when its pictures change**: its canvas depends on
   `collageSources(slides, index)`, and no other slide is redrawn for it.
4. **The image tab says what the cover is doing**, in the shared module's own sentence
   (`collageState(...).note`). While the cover is a collage, "Illustration for slide 1: check the cost"
   is disabled and says why.
5. **`surface` is copied with a style**: applying a style sets it or clears it, like the other three
   optional choices.
6. **Generate dialog**: when the cost check says the run opens on a collage cover, the cost block says
   the cover is made from the other slides' pictures and takes no illustration of its own. The new
   refusal is shown as the server words it, under "Generated illustrations".

### How it meets this branch's own phase 3 work

- **Picker sections.** One "Original layouts" section, last, whether the module marks those layouts by
  `kind: "original"`, by `chrome: "full"`, or both. Sections are now decided per layout by what it does
  with an image: "Text on the image" (`placement: "fills"`, which includes the closing keyword),
  "Cover from the deck's pictures" (`placement: "collage"`, with a line saying it is made from the
  other slides' pictures and is for the first slide), "Text only" (`media: "none"`), and any other kind
  under its own name. A slide with an image is still shown "Text on the image" first.
- **"Put the text on the image" never picks the closing keyword**, and a collage cover with an image of
  its own is not treated as a boxed picture. The same goes for a style's layouts: the cover is only
  offered to the first slide and the keyword only to the last.
- **Where a layout belongs in the deck** is not a field in the shared module's list. The editor keeps
  the two cases the contract names (`collage` first, `keyword` last) in one small table in
  `picker-data.ts`, and reads `position` from an entry that carries it. A `position` field on
  `carouselLayouts` would let the table go.
- **Thumbnails** on the board and in the result line draw the collage. On the board the collage's
  pictures are loaded under the same rule as a cover's own image (download access, an image, at most
  6 MB each); if one of them is not allowed, the thumbnail is the plain cover.

### The one box

The box no longer invites a link. It asks for a topic or a few lines of brief and says that a link is
kept as text and the page behind it is not read. Routing a link through the item's source reference was
looked at and left: the only link field on an item is a channel's published-source reference, and the
topic library's link import has a required confirmation step of its own, which this box should not skip.

### Tests

186 pass on the merged branch (175 before the merge; the engine's tests are among the new ones). New
here: sections with a collage cover, a keyword and layouts marked original by kind; the cover and the
keyword keeping their place and never being picked for a boxed picture; the shared module as it
stands; `surface` set and cleared with a style; the collage refusal recognised by its own words.

### Seen in a local browser, with fixture pictures

A six-slide fixture deck that opens on a collage cover, with numbered pictures so the tiles can be told
apart. No provider was called.
- At 1440×900, looked at: four, three and two pictures; the cover's own image as one tile when only one
  other slide has a picture; the plain headline when none has; moving a slide (the cover's first tile
  changed with it) and removing one (four tiles became three), then undo; the note in the image tab in
  each case; the picker's sections with the collage tile showing this deck's pictures; the board
  thumbnail; a read-only account (plain cover, no error).
- At 375×812, looked at: four, three and two pictures, both fallbacks, and the cover after a move and a
  removal. The cost line for a style that opens on a collage cover was read from the page there.

### Not seen

- The new 409 refusal in the dialog: its wording is covered by a test, the screen was not exercised.
- The closing keyword and a soft surface on a slide: both draw through the shared renderer; neither
  had a fixture slide.
- Export and attach of a deck with a collage cover: they pass the deck the same way, and were not run.
- A collage with a video among the other slides, or more than four pictures.
- Anything against the real API.

## Review fixes to the simpler creation flow (8 December 2026)

An independent review of `c092056` found no blocker (the server still decides every permission and
every spend) and nine things to fix. All nine and the smaller points are fixed. The rules that can be
stated without a screen now live in `studio/generate-flow.ts`, with tests.

1. **The result line no longer tells people to save.** A result is made for one saved revision, and a
   save moves the deck past it. With unsaved edits the line now says to undo or discard them, says that
   saving makes the result unusable, and offers "Discard my edits" (it asks first, then puts the slides
   back to what is saved). While a run is in progress the line says not to save anything on the item.
   Save itself asks before saving while a result is being made or is waiting for the saved revision,
   and says the cost is not returned. The same reason is shown under a greyed "Use this result" in
   Results.
2. **Re-check and confirm never share a place.** "Check the cost again" is pinned to the left of the
   dialog's footer at a fixed width and the confirmation to the right; at phone width each has its own
   full-width row. A cost that has just arrived cannot be confirmed for 0.7 seconds.
3. **A refused confirmation is followed by a fresh check.** Any 4xx from the confirm drops the cost on
   screen, the check runs again by itself, and the server's reason stays beside the button ("Nothing
   was started or set aside. …"). "Check the cost again" is always there as well.
4. **The box and the studio agree.** The box hands over an explicit flag, and the studio opens the
   cost check by itself only when the box offered generating. It is handed over once: a studio that is
   mounted again does not reopen the dialog. The studio also offers no generate control outside the one
   project where generating is switched on, because the server's capability is by role and its cost
   check would only be refused there.
5. **The automatic check leaves the controls alone.** The choices stay enabled and keep focus while the
   cost is checked. A figure that comes back for choices that have since changed is not shown, and the
   check runs again for the new ones.
6. **A refusal never outlives its request.** One function drops a cost and its refusal together, and
   it is used everywhere a cost is dropped: choosing another slide, saving, reloading, reopening the
   dialog.
7. **"Checking the cost…" cannot show forever.** The automatic check is not due while the item is
   locked, so the placeholder is not shown for a check that cannot start.
8. **The brief lines are there before a cost is.** Under "More options", "Tell the generator more" is
   shown until an estimate arrives, and it opens by itself when the check is refused, so the line a
   refusal is about is on screen.
9. **A style's layouts are given only where the copy fits.** Each slide gets the first favoured layout
   that suits it and passes the renderer's own fit check. A slide nothing fits is left as it is, and
   the notice says how many were changed and how many were left. A numbered list or a comparison only
   moves to a layout that reads its body the same way; videos are left alone.

Smaller points
- The boxed-picture offer in the next-step line has "Leave as it is"; the deck then goes on to
  Export and Send for review. The offer stays in the inspector for each slide.
- A topic that is only punctuation gets the title "Untitled carousel".
- The box clears its last error when it is opened again.
- What a person set aside ("Not now", "Leave as it is") is kept for the browser session only.
- The next-step line stays mounted behind a dialog, so focus returns to the button that opened it.
- The copy-only and one-illustration path keeps its own cost and confirmation; the complete carousel's
  cost check and confirm stand aside while that section is open.
- A button that changes one slide says, when that slide is protected, that the person's own change
  still applies.
- The unused parameter and the misplaced comment are gone.

One thing found while checking and fixed: the re-check button moved sideways when the confirm's label
changed, so the two could still have swapped under a double click.

### Tests

195 pass. New for these fixes: when the automatic check is due, including never while locked (7); a
refused request dropping the cost and a retryable failure keeping it (3); which result is at stake and
what Save asks (1); the result line's wording with unsaved edits, which must not say "save first" (1);
when the cost check opens by itself, and what the box hands over (4); every place the studio drops a
cost using the one function (6); a style's layouts given only where they fit, with the count of slides
left alone (9); a punctuation-only topic.

### Seen in a local browser, with fixture data

At 1440×900: unsaved edits beside a ready result (the reason, "Discard my edits", Save's question, and
the result usable again after discarding); a click on the confirm straight after a cost arrived sent
nothing; a select kept focus and stayed enabled through an automatic re-check; a refused confirmation
followed by a fresh cost with the reason beside it; a refused cost check with the brief lines open; the
box for someone told AI is not offered (no dialog, no generate control in the studio); a style's
layouts with every slide left alone and the notice saying so; "Leave as it is"; focus returning to the
next-step button after a real click and Escape. At 375×812: the footer's three rows, measured for
overflow and 40-pixel targets.

### Not seen

- A locked item with the dialog open (7) and a studio mounted a second time (4): covered by tests only.
- The result line with unsaved edits at 375 pixels.
- Saving another section of the item (the brief, a channel) while a result waits is not warned about by
  that section's own Save; only the carousel's Save and the next-step line say so.
- Anything against the real API.

## Last pass before merge: the engine at b22d741 (8 December 2026)

`dev/carousel-engine-bca5d3` was merged in again at `b22d741`, inside the worktree. Three seams were
checked and what was the editor's was fixed.

1. **The closing keyword's fit.** At this commit the shared module moves a keyword that needs a second
   line to the Editorial layout, as it does any copy that does not fit, rather than refusing it. The
   editor's note for that case now says what the layout asks for: "The keyword has to fit on one line",
   a word or two, about nine characters, and that the slide is drawn with Editorial until the heading is
   shortened. Which layouts are one line is read from the shared module's geometry (`pill`). A short
   keyword draws in its pill.
2. **An image for a collage cover.** The control was already disabled while the cover is a collage. If
   the request is reached anyway (an older tab), the server's refusal is shown beside the buttons: at
   the cost check as before, and at the confirmation too. The second was a gap from the review fixes: a
   refused confirmation of a single image or of new copy was kept only for the complete carousel's
   footer. It is now kept by kind and shown in the section that asked.
3. **The kept audience and takeaway.** The dialog now says that who it is for and the takeaway typed
   there are kept when the result is used. The history shows "Kept the audience and takeaway typed for
   the generated carousel" for `studio_brief_saved`. Using a result already reloads the item as well as
   the deck. The note above that said these were not saved is corrected.

196 tests pass on the merged branch. Seen at 1440×900 with fixtures: a keyword slide with a long
heading (the note, drawn as Editorial) and with a short one (the pill). Not seen: the two refusals for
a collage cover's own image, which need the server; they use the same display as the other refusals.

Seven screenshots for the owner, taken from the local browser with fixture data, are in the shared
notes folder under `carousel-editor-007fc9-screens/`. They are 800 pixels wide: the browser pane scales
a 1440-pixel window down to that.

## The editor rebuilt as a full-window shell (8 December 2026)

Asked for by the owner: "lets follow the exact editor look that aicarousels.com have". Agreed scope, as
recorded in `carousel-studio-goal.md`: match that editor's layout, proportions, density and the way
slides, panels and pickers behave; copy none of its assets. Everything drawn here is Maple's: lucide
icons, Maple's wording, Maple's rose and warm neutrals, Maple's renderer. Nothing of theirs is fetched
or embedded, and a test reads the new files to check that none names an outside address.

This replaces what "The carousel studio is now a workspace" at the top of this file describes: the
three-part workspace in the item drawer, its slide rail, its three-tab inspector and its Full screen
switch are gone. The rules under them (`useCarouselStudio`) are the same.

### The shell

The Design step of a carousel item is the editor, and the editor is the whole window. The item's sheet
is its frame; the sheet's own header and close button step aside there.

- **Top bar**, one row of 48px. Back to Content (asks first where there is unsaved work, as closing the
  item always did). The item's title, which is a menu: the five steps, Activity and history, Upload
  finished assets instead, the platform, Generate with AI, Preview, Send for review, Reload the saved
  deck, Keyboard shortcuts and Light or Dark editor. The saved state beside it. In the middle the steps
  Brief, Script, Design, Review, Publish (one "Design" menu below 1280px). On the right undo and redo,
  Generate (only for someone who may generate), Preview, "Instagram · 4:5" as the platform menu, Review,
  and one primary button with a menu: **Save** while there are edits to save, **Export** once they are
  saved. Its menu holds Save, Export and hand off (the dialog with Figma, Canva and channels) and the
  two downloads.
- **Next-step line** under it, with the same states and rules as before. A generated result is still
  offered there, now as one row with its slides small beside the sentence.
- **Canvas**: every slide side by side at reading size, touching, scrolling sideways. Above each a
  label with its number and layout name, a lock or a camera, and a fit mark when its copy does not fit
  or was moved to another layout. Duplicate and a "more" menu (change layout, add after, duplicate,
  move earlier or later, protect, remove) show on hover, on the selected slide, and always on a phone.
  The selected slide has a rose outline. A chip top left says what can be done, in one line.
- **Bottom of the canvas**: zoom out, the percentage (click to fit), zoom in on the left; the bar of
  actions in the middle; a button with the slide count on the right that opens every slide as a grid,
  where they can be dragged into a new order.
- **Thumbnail row** under the canvas, centred, the current one outlined, an add tile at the end; drag
  to reorder. In a wide window no taller than 700px it gives its height to the slides.
- **Panel**, 310px on the right, with a breadcrumb and a close button that steps back out one level.
  Escape does the same, and with nothing selected it is the item's again.

### What the panel shows

- **Nothing selected, "Carousel"**: Look (Style; Colours and type for every unprotected slide; for an
  owner a link to the project's Creative settings), Words (Generate with AI and Generate a part, only
  for someone who may generate; Results and versions; Brief; Script and caption), On every slide
  (Footer line; Pictures, which holds "Put the text on the image" for every boxed picture and, for
  someone who may generate, illustration size, quality and character), the deck's size, count and
  revision, and a dashed hint that the panel follows the selection.
- **A slide, "Carousel › Slide 2"**: a Layout card (the slide small, the layout's name and
  description, Change layout), the collage cover's note, the note when copy was moved to another
  layout, the image guidance and the "Put the text on the image" offer; "On this slide", the slide's
  parts with their text and a fit mark, each opening that text, the footer with an eye to hide or show
  it; Image (choose, upload, visual direction, media type, generate an illustration); Look (the three
  colours, swap background and text, type style, use a style, use this look on every slide); protect
  from AI edits.
- **A text, "Carousel › Slide 2 › Heading"**: the text in a field with its count and limit and the fit
  notes, Edit on the slide where the layout draws an area for it, the size the layout set it at and a
  line saying the layout places and sizes text, Change layout; for a heading, draw it in capitals; for
  a footer, show or hide it. On the canvas the selected text carries a small label with its name, its
  size and its fit.

### The bar at the bottom

Its chip says what its actions act on and follows the selection: All slides, Slide 2, Heading · slide 2.
Maple has no free-text "change my slides" generation, so there is no text field. The actions are the
ones that exist: for all slides Generate with AI, New copy and Change style; for a slide Illustration
for this slide, Change layout and Duplicate; for a text Edit on the slide; and Results at every level.
Every generating action opens the cost screen first and none is rendered for someone who may not
generate (`barActions` in `editor-shell.ts`, tested). The Generate dialog gained a screen of its own
for the copy or one illustration, beside "Whole carousel" and "Results", so the bar and the panel can
open it directly; it used to be a section folded inside "More options".

### The layout chooser

A large dialog: search and two filters (has an image area; fits this slide's copy) on the left with the
categories and their counts, every layout drawn on the right. Categories come from the layout data, as
the picker's sections did: All layouts, Favourites, Text on the image, Text only, Cover from the deck's
pictures, Original layouts, and any other kind the shared module names. With the layout data at this
commit that is 22 (21 layouts and Classic). "Your words" draws each with the slide's own copy; "Sample
words" draws them with copy of Maple's own, shaped to how the layout reads its body, which is what an
empty slide opens on. A heart marks a favourite. There is no field for favourites on the server, so they are kept in this
browser under the person's account, and for the browser session only where no account is known
(`favouritesPlace`, tested), as the set-aside results are.

### The surface

Dark by default, in Maple's warm neutral darks with Maple's rose for selection. It is a set of CSS
variables put on the editor's own root, and on the dialogs and menus it opens, by `editor-theme.ts`;
`globals.css` is not changed and nothing outside the editor is affected. "Light editor" in the title
menu switches to the app's light surface and is remembered in this browser.

### Phone

One slide at a time, fitted to the width, with the thumbnail row under it; the bar sits under the
slide and scrolls sideways; the panel is a sheet from the bottom, opened from a strip that names the
selection. Every control is at least 40px, measured.

### The start box

The one-box dialog on the Content page now has the shape of their start box where Maple has the
function: a "Carousel" tab with "Other content" beside it (which opens the usual new-content form),
the words in one large box with the style and the 4:5 size as chips and the button inside it, then
"Start from a style" with every active style as a sample. No type tabs for things Maple does not make
this way, and nothing marked as a paid tier.

### Not carried over from their editor, and why

- A free-text prompt field, "rewrite with AI", "new versions of this slide", "create a theme with AI":
  Maple has no such generation, and a field with nothing behind it would be dishonest.
- Position x and y, rotation, drag to move, resize handles, a text size slider, auto-fit / fit box /
  fixed, alignment, bold, italic and underline: the renderer places and sizes text, and a slide has no
  such fields. The panel states the size the layout chose instead. Capitals for a heading is offered,
  because the renderer has it.
- Colours as theme / inverted / accent / own: a slide does not remember which style it came from, so
  "theme" could not be put back. It gets the three colours, a swap, and "Use a style".
- An eye on every part of a slide: hiding a heading or body would mean deleting its text. Only the
  footer can be hidden and shown again, so only the footer has the eye.
- Language, brand kit, their left app rail, their template row, "Pro" marks, their caption tab: no
  Maple function behind them. The caption is in the Script step, one click away in the top bar.

### Access

Checked as owner, as a member who may edit but not generate, as a viewer, and as an owner in a project
where generating is not switched on. A viewer sees no undo, redo, Save, add tile, slide menu, Change
layout, eye, Look group or protect box; the panel's Carousel level holds only what they can open; the
bar holds Results. Someone who may not generate sees no Generate in the top bar, the title menu, the
next-step line, the bar or the panel, and no illustration action. Nothing was hidden from someone who
can use it: an owner in the Marketing project sees all of it.

### Tests

`editor-shell.test.mjs`, 23 tests after the review below: stepping out of the selection, the breadcrumb, the chip, the bar's
actions by level and by what the account may do, the primary button, the filmstrip's fit, the chooser's
categories and filters, favourites and where they are kept, sample words, deck-wide values, "use this look on every slide", no
outside address in the new files, and generating controls behind `canGenerate`. 247 frontend tests pass
with `feature/content-creative-agents` merged at `365dc57`, which carries the privacy correction.

### Seen in a local browser, with fixture data, the thirteen built-in styles and the 21 layouts

At 1440×900, 1000×650 and 375 wide: the editor with nothing, a slide and a text selected; typing a
heading on the slide and in the panel; the saved state and the primary button changing from Export to
Save and back after undo; Alt + arrow to move a slide and undo; the title menu; the layout chooser with
a category chosen and sample words; the Style sub-panel with thirteen styles; the cost screen on the
dark surface opened from the top bar, and its "Copy or one illustration" screen opened from the bar
(the fixture answers the cost check; nothing was confirmed); the one box and a carousel made from it
opening in the editor on the cost screen; the light editor; the phone layout and its bottom sheet. The production build was made after the fixture was removed.
At 375 no control in the editor or the sheet measured under 40px and the page did not scroll sideways.

Before and after screenshots, including the 1000×650 pass, are in the shared notes folder under
`carousel-editor-007fc9-revamp-screens/`. They are 800 pixels wide where the window was wider, because
the browser pane scales it down, and they show the development build's badge in a corner.

### The way forward is pinned (checked at 1000×650 with thirteen styles and 21 layouts)

Every screen was opened again in a 1000×650 window with the thirteen built-in styles and the 21 layouts,
because the last release had a button cut off under the style list at that height. What was changed:

- **The one box.** The box with the words and its button no longer scrolls; only the help line and the
  styles under it do. With the list scrolled to the thirteenth style the button is still in view.
- **Copy or one illustration.** Its cost and its confirmation used to appear at the end of the screen,
  under the size, quality and character choices. They are now pinned under it (`PartConfirm`), with
  the amount, the project's budget as what is charged, and the one confirmation.
- **Results.** "Use this carousel" for the newest usable result is pinned under the list, with the
  reason when it cannot be used yet and "Discard my edits" where that is the way. Older results keep
  their own button, now at the top of their card and not under their notes.
- **Style in the panel.** The card with "Use on all slides" stays pinned under the list and was made
  small, so the styles above it can still be browsed at that height.
- **Export.** Attaching the slides to a channel, which is the way on to review, now comes straight
  after the downloads and before the hand-offs to Figma and Canva.
- **Whole carousel.** Unchanged in structure: the confirmation was already pinned. Coming to it from
  the copy-or-illustration screen now checks its cost by itself; a cost left from the other screen
  used to stand in the way.
- **A phone.** The Generate dialog's three segments wrap, so Results is not cut off at 375.

The cost screen's wording was shortened without removing the amount, what is charged or the
confirmation: "Set aside from this project's budget: $1.7547, for the copy and the illustrations, with
up to $0.05 of it for one correction if the self-check finds a problem. Only what the run uses is
charged; the rest is released."

Also opened at 1000×650 and left as they were: the three levels of the panel, the layout chooser (three
columns), the overview, the preview, the Export dialog and "More options" with all thirteen styles.

### Independent review of `365dc57..7c6c69e` (8 December 2026)

A reviewer read the code and ran nothing. Each finding was checked against the code and in a local
browser before anything was changed. Numbers are the reviewer's.

**Should fix**

1. *Caret invisible in the panel's fields.* Held: the caret measured near-black on the dark surface.
   The dark surface now sets its own caret colour.
2. *Menus have no highlight because a stylesheet rule turns menus and dialogs the accent colour.* The
   cause did not hold: that rule sets variables only, and the menu measured the popover colour and the
   dialogs the background colour. The class was left where it is. What did hold is that the highlight
   was faint (about 1.2:1): the highlighted item now has a stronger tint and a bar in the selection colour.
3. *Focus does not follow a shortcut when the thumbnail row is hidden.* Held at 1000×650. The current
   slide's label in the filmstrip is now a focus target too, and focus goes to the one in the part of
   the editor the key came from.
4. *The bar clips its last actions between 768 and 1023px.* Held. Under 1024px zoom and the overview
   move to the top right of the canvas, the bar has the row to itself, and all but its first action
   are icons with a name for assistive technology and on hover. Measured to fit at 1000, 768 and 375.
5. *A phone's slide is fitted to leftover height.* Held. A narrow canvas now fits the slide to its
   width (327px at 375) and scrolls up and down; zoom is shown on a phone again.
6. *A selected text can outlive its slot.* Held. The selection falls back to the slide whenever the
   slide's layout no longer has the part (`validSelection`): after a layout change, an undo or a used result.
7. *Shortcuts act on a slide not shown as selected.* Held. With nothing selected, Delete, duplicate and
   move first show which slide they mean; the next press acts.
8. *The phone sheet covers what it changes.* Held. It is 58% of the height, not 78%, and no longer
   says it can be swiped. It is not closed after a deck-wide change: the message about the change now
   floats over the canvas above it.
9. *Shortcuts stay off after the window grows with the sheet open.* Held, fixed two ways: the guard
   counts the sheet only in the narrow layout, and the sheet is closed when the layout widens.
10. *Link text in the primary rose fails contrast on dark.* Held. Links in the Generate and Export
    dialogs, the character picker and the hand-off panel take the selection colour on the dark surface
    and keep the primary on the light one. Decorative icons were left: they need 3:1 and have 3.6:1.

**Minor**

11. Why a part does not fit is now said at slide level, and "The copy fits this layout" is back.
12. Zoom under 768px is back. The facts under each step are back as hints in the title and step menus
    and on hover. "Video poster" is back beside the camera. Result thumbnails under 640px stay hidden:
    the sentence and its three buttons already take four lines there, and Details shows the result large.
13. Slide actions and the bar's editing actions are greyed while the studio is busy with anything but a save.
14. Downloads are refused by the controller itself as well as by each button. A click on the one
    primary button is ignored for 0.6s after it changes between Save and Export.
15. Steps, platform, Activity, uploads and Review are greyed while the item is busy or out of date.
16. Escape never closes the item from inside the editor; the back arrow does.
17. Removing a slide that is not the selected one leaves the selection where it was.
18. A slide moved by a key or a menu becomes the selection, as one moved by dragging does.
19. Only the current slide's text areas are tab stops.
20. Moving through the panel's levels puts focus on the breadcrumb's last crumb. Leaving for another
    step puts it on that step in the item view.
21. A field's border is now 3:1 on the dark surface. Plain dividers were left quiet on purpose.
22. On a phone the one box and the styles scroll together and the button is pinned at the bottom; at
    375×667 the list had about 40px before.
23. Partly. A passing notice now floats over the canvas with a way to close it, so saving no longer
    redraws every slide at a new size. Not fixed: the next-step line still grows by a row when a ready
    result cannot be used because of unsaved edits, and the slides then shrink (41% to 36% at 1440×900).
    Keeping that line one fixed height would hide the reason, which matters more.
24. A slide's fit is worked out again only when that slide changes. A slide drawn at 648 device pixels
    or fewer keeps a smaller bitmap. Slides still all render when the editor opens.

**Tests added**: the top bar's conditions, the shortcut guard, selection validity, promoting the
selection, in-place editing behind the right to edit, the focus target, changes by id and to every
slide, moving by id, removing without losing the selection, and the outside-address check widened to
the shell, the one box, the alerts and the next-step line. 256 frontend tests pass.

**The click-through**: a dialog opened from the title menu (Generate, Keyboard shortcuts), the Save
and export menu (Export) and a slide's menu (Change layout) was closed each time and a real click
then selected a slide. The page's `pointer-events: none` on `body` is the item's own sheet, and clears
when the item closes.

**Seen after the fixes**, with the fixture, thirteen styles and 21 layouts: 1440×900, 1000×650,
768×1024, 375×812 and the one box at 375×667. Not seen: a screen reader, a touch device, Safari, the
0.6s hold on the primary button (read in the code only), and a busy item greying the steps.

**After the review, one more fault and one question** (8 December 2026). Asked to look again at the
bar's last action at 375px: with the selection chip's icon dropped on a phone the bar already fitted,
and the screenshot that showed it touching the edge had been taken before that change. Looking found
something worse: a selected slide was drawn over the bar, the zoom control and the hint wherever it
reached under them, which on a phone is always, so with a slide or a text selected the bar could not
be seen at all. The slides now keep their own stacking to themselves. Measured at 375×812 and 375×667,
with a ready result and with a running one, at all three levels of selection: the last action and its
dot are inside the bar, nothing is cut or scrolled, the bar is on top, and each action is 40px tall.
The "N" in a circle at the bottom left of the screenshots is the development server's own badge
(Next.js draws it in a `nextjs-portal` element outside the editor); it is not in a production build.

### Functions the rebuild added

For the release note. All are local edits that go through the same undo history, or are display only;
none calls the server in a new way.

- Colours and type for every unprotected slide at once.
- The footer line for every slide at once, and "Hide it on every slide".
- "Use this look on every slide", from a slide.
- Draw a heading in capitals.
- Hide or show a slide's footer (the eye).
- Swap background and text colours.
- Preview: the slides one at a time.
- The overview of every slide, with drag to reorder.
- Favourite layouts, kept under the person's account in the browser.
- Sample words in the layout chooser, and its search and two filters.
- A light or dark editor.

### The reel and video screens

Not touched: `ReelStudio`, `ReelProduction`, `ReelStills`, `ReelClips`, `ReelEdit`, `ReelTemplate` and
their modules belong to the engine session, which is still working in them. A reel's Design step
therefore still opens in the light item drawer and looks different from the carousel editor. Bringing
it into the same shell later would take, from what the shell already has and where the reel mounts
(read from `ItemEditor.tsx` and the files' names, not from a review of the reel code):

1. **The frame.** `ItemEditor` makes the sheet full-window only for the carousel designer. The same
   condition and the same `frame` object (title, steps, platform, back, review) can serve a reel.
2. **The top bar.** `TopBar` reads undo, redo, save and export from the carousel's controller. Those
   five things would become props, so a reel can supply its own; the rest of the bar is already about
   the item, not the carousel.
3. **The surface.** `editor-theme.ts` and `Menu.tsx` can be used as they are. The reel files name about
   twenty fixed light tones (amber, emerald) that would need the same variable-based tones the editor
   now uses, or they will not read on the dark surface.
4. **The panel's parts.** The breadcrumb, the grouped rows and the pinned footer are inside
   `ContextPanel.tsx` and the Generate dialog; they would be lifted into one shared file.
5. **The reel's own layout**, which is design work for whoever owns those files: shots side by side
   where the carousel has slides, a panel that follows reel, shot and field, and each paid step behind
   a cost screen with its confirmation pinned, as here.

Items 1 to 4 are small and in this stream's files; item 5 is the work.

### Not seen

- Dragging a thumbnail to reorder (the browser tool does not perform a real drag); the code is the old
  rail's, and reordering was seen by keyboard.
- Uploading an image, the Export dialog's downloads, the Canva and Figma handoff inside it, restoring a
  saved version, a running generation and using a result: unchanged code behind new entry points, not
  exercised again here.
- Anything against the real API, a real generation, a touch device, a screen reader, Safari or Firefox.
- The overview of every slide, the Preview, a slide's "more" menu, the Save and export menu, and the
  Colours and type, Footer line, Pictures and Image sub-panels were opened at 1440×900 only. "Put the
  text on the image" was used once from a slide's panel and switched it to Bottom panel.

## Pictures made automatically (14 December 2026)

The owner reported trouble making an image and asked that it "run automatically according to the original context". The live log showed every request accepted; the trouble was the number of steps. A new carousel asked for no illustrations unless someone opened More options and chose a number, and one picture for a slide needed a save, "Approve the copy", a typed visual direction, a cost check, a confirmation and then "Use this illustration".

- **A carousel asks for illustrations by itself.** Until someone chooses a number, the count is automatic: about half the slides (`automaticIllustrations` in `image-options.ts`), never more than the saved deck has room for by the editor's own count, with one free slide left over where possible for a style that opens on a cover made from the other pictures. Where the server still refuses the illustrations alone (no room after all, which a collage-cover style can cause when the cover is the only free slide; the image connection switched off; uploads not ready), an automatic count steps back to none, the run is costed without them and the server's reason is shown beside the choice (`illustrationsUnavailable`). Someone who cannot add media to the item, or a server whose uploads are off, is asked for none from the start. The cost screen's "Generated illustrations" leads with "Automatic · N illustrations"; a number or "None" can still be chosen and turns the automatic count off for that visit. A project's saved default above nought is used as the starting number; a saved nought now means automatic, and Creative settings says so.
- **One picture for a slide is one button and one confirmation.** "Illustration for this slide" in the floating bar and "Generate an illustration for this slide" / "Generate this image" in the panel call `openGenerate("part", "image")`: the screen opens with that slide's cost already being checked. The "Approve the copy" button and badge are gone, and a slide needs no visual direction: left empty, the picture is decided from the post and the slide's words (the server rule is in `carousel-engine-contract.md` section 16). The Visual direction box says it is optional.
- **A result this visit asked for goes onto the slides by itself**: one illustration, or a complete carousel for a deck that had no saved slides (`appliesItself`). Whether it may is decided once, when it arrives (`arrivesApplied` in `generate-flow.ts`): it is applied only if nothing `resultBlock` names stands in the way (unsaved edits, a conflict, a role that cannot change the deck), no other request for the same slides is running or waiting to be used, nothing is being confirmed and no dialog is open. Otherwise it waits as the offer it always was and is not applied later when the obstacle goes. Because using one result makes every other result for the same slides unusable, an illustration is no longer started while any other request is running, whichever slide it is for. The notice afterwards names the slide, or for a carousel says how many things the generator left to check under Results. A carousel that would replace saved slides, new copy, and anything asked for on an earlier visit still wait for "Use this". The version before is kept under Results as before.
- **The cost confirmation stays.** Nothing is sent or set aside until the person confirms the figure, as the goal's rules require.

Seen in a local browser on 14 December against a throwaway database with real keys (about 6 cents): the cost screen proposed "5 slides · 3 illustrations" for a new carousel; after one confirmation the five slides and three pictures appeared on the canvas with no further click; "Illustration for this slide" on the closing slide opened with "$0.30 set aside" already shown and the note that the picture is decided from the post; after one confirmation the picture appeared on that slide. Repeated after the review's fixes with a second topic and style: the carousel and then one illustration again arrived by themselves, with the new notices. Screens: `artifacts/auto-images-screens/`. Not seen: the same on the live site, a phone, a deck with protected slides or kept images, a style with a collage cover, an automatic count stepping back to none, or a result that waits (unsaved edits, another request, an open dialog); those are covered only by the tests of the rules in `generate-flow.test.mjs` and `image-options.test.mjs`, not by a test that drives the editor.

An independent read-only review on 14 December found no way for untrusted text to act as instructions and no bypass of permissions, holds or the cost confirmation. What it found and what was done: a self-applied illustration could silently make another running or waiting result unusable and close a dialog in use (fixed as above); the audience travelled with a character run unchecked (now checked); the automatic count could be refused outright for someone who cannot make images, and for one collage-cover shape (it steps back to none); a result that had to wait was applied later when edits were undone (decided once now). Left as limits: a project can no longer save "no illustrations" as its default, since a saved nought means automatic in the editor (the server still reads it as none for a request that names no count); the button for one illustration does nothing but open the screen while edits are unsaved, and the screen says to save first; one illustration replaces a picture already on that slide without showing it first, with the earlier version kept under Results; older sections of this file still describe the approval step as it was when they were written.

### Later the same day: pictures fill the slide and are photographs

The owner saw the first automatic decks and did not want a picture "in between in the center", and asked for "real images". The server rules are in `carousel-engine-contract.md` section 17. In the editor:

- The cost of one picture says where it will sit: "The picture fills the slide and the slide's text moves onto it", or, when the slide's copy is too long for any text-on-picture layout, that the picture will be set in a box and to shorten the copy first. Nothing else in the editor changed; "Put the text on the image" is still offered for pictures added by hand.
- Seen in a local browser with real pictures, four runs: after the last fix both pictured slides of a new five-slide deck filled their slides with photographs and the text on a side panel; the cost screen for a closing slide with long copy carried the warning before anything was spent. Screens 7 to 9 in `artifacts/auto-images-screens/`. Not seen: one picture moving a short slide onto a text-on-picture layout (covered by `carousel-engine.test.ts`), a body cut to its first sentence in a real run, and anything on the live site.

### 15 December: the finish and deep colours

"Colours and type" for the whole carousel, and "Look" for one slide, have a **Finish** list (flat colour, soft gradient, rich) and, where the palette is light, a **Use deep colours** button that sets background, text and accent to the palette's dark version in one undo step. Creative settings has the same finish per style, and "Decks with photographs" to use the deep version automatically. What rich draws is in section 18 of the engine contract. The areas to click on an original layout follow the drawn copy on a rich slide.

## Not verified in a browser

Production could not be signed in to. What was seen was a local dev build of this branch with a
temporary page that replaced `fetch` with invented fixture data (no backend, no sign-in, no real
client or employee data). That page is not in the branch; a copy is in the sessions' shared notes
folder as `carousel-editor-007fc9-harness/`.

Seen working there, in Chromium, at 1440×900 and 388×800: the board, list and header; opening a
carousel item; the three-part workspace; clicking the heading and typing; Esc; J/K; Cmd+D; Alt+arrow;
Cmd+Z and Shift+Cmd+Z including a typed run as one step; Cmd+S against the mock; the layout and style
pickers; drag to reorder; the fit feedback for copy that does not fit; the Generate dialog through the
estimate; the Results step; the Export dialog with the handoff panel inside it; full screen and Esc out
of it; an item with no saved deck; the viewer role.

Not seen, and so unproven:

- Anything against the real API: real decks, styles, skills, permissions and error responses.
- A real generation, start to finish. None was run. Queueing, progress polling and Apply were exercised
  only against fixtures.
- File downloads (PNG/JPEG, Figma JSON), the Figma return upload, media upload, attach to channel, and
  the Canva, Figma and Adobe flows inside the Export dialog beyond the panel rendering there.
- The conflict paths (a 409 on save, apply, attach or Figma return) and restoring a saved version. The
  code for them is unchanged but was not exercised.
- Text edited in place lining up with the drawn text for every layout and font. It was checked on the
  cover layout; small offsets are possible elsewhere, and the text is redrawn by the renderer when
  editing stops.
- Safari and Firefox, touch devices (dragging in the rail needs a mouse; the move buttons work by
  touch), a screen reader, and the reduced-motion setting.
- Decks with video slides, and thumbnails for decks whose first slide has a large image (over 6 MB is
  drawn without its image).

Automated checks on this branch after phase 2 and its review fixes: `node --test` (159 tests),
`tsc --noEmit`, `eslint` on the changed files and `npm run build` all pass on the final code.

## Decisions for the owner

1. **A carousel in production opens in the designer**, not on Script, because its copy is now written
   on the slides. Script is one click away. Say if you want the old behaviour.
2. **Removing a slide asks for confirmation**, as the brief asked, even though it can be undone.
3. **"Apply to all slides" for a style skips protected slides.** Protection means "not by AI", and a
   manual bulk restyle is not AI, but slides returned from Figma are protected and a bulk change would
   overwrite them. Applying to one slide by name does change it.
4. **The design-tool handoff panel moved into Export** for the carousel designer. If people look for
   it under the studio, it can be shown in both places.
5. **Board thumbnails cost one studio request per carousel card.** Acceptable for a board of tens; see
   "Still to wire after the merge" if boards grow.
6. **Non-owners do not see style samples** until the engine branch, which sends them the tokens, is merged.
8. **The characters link is for owners only**, because Creative settings shows the characters
   screen to owners only, and only for the Maple Studios Marketing project. If either widens, the note
   in the Generate dialog should follow.
9. **"Original layouts" is the heading** for the six first layouts and Classic. Say if another name
   is wanted, or if they should be collapsed by default.
10. **The illustration note does not block the estimate.** It warns and the server decides. It could
    disable the button instead; that is quicker for the person but trusts the editor's copy of the rule.
11. **Spelling.** The interface now says "colours" throughout. If the house style is American, it is
    one word to change back in six sentences.
12. **Money is shown to four decimal places where it has them** ("$1.7547" beside "$0.655"). Left
    alone, because rounding a reservation is the owner's call.
13. **A published item with no planned date still reads "Unscheduled"** in lists. Left alone; a
    different word there is a one-line change.
14. **Opening the Generate dialog checks the cost by itself**, and again after a choice changes.
    A check sets nothing aside, but it is a request to the server each time. Say if it should wait for a click.
15. **The one-box start always makes an Instagram carousel** owned by the person who made it. Say if
    another channel, or no owner, is the better default.
16. **"Put the text on the image" from the next-step line changes every unprotected slide with a boxed
    picture at once**, as one undo step. The inspector's button changes only the slide in view.
17. **In the designer the item drawer now covers the window.** Full screen differs only by hiding the
    item's steps. Say if the drawer should keep a margin on very wide screens.
18. **"Open review →" is no longer in the designer's header row**; Review is in the step tracker and,
    for a saved deck, in the next-step line.
19. **The collage cover has a section of its own in the layout picker**, between "Text only" and the
    original layouts (or after "Text on the image" for a slide that has an image). Say if it should sit
    with the text layouts instead.
20. **A collage cover on the board needs every one of its pictures to be within the thumbnail limit**
    (6 MB each); otherwise the card shows the plain cover.
21. **Generating is offered only in the Maple Studios Marketing project**, by the editor as well as the
    server. The project is named in one constant in `studio/types.ts`; when generating is widened that
    line changes, or better, the server's capability starts to say it per project and the line goes.
22. **Saving the brief or a channel while a generated result waits makes that result unusable too.**
    Only the carousel's own Save asks first. Say if those other Save buttons should ask as well.
23. **The editor is dark by default**, with "Light editor" in the title menu, remembered per browser.
    Say if light should be the default, or if the choice should follow the person rather than the browser
    (that needs somewhere on the server to keep it).
24. **The Design step no longer opens inside the item drawer.** It is always the full window, and the
    other steps are reached from its top bar. Leaving it for another step keeps unsaved slide edits in
    memory, as switching tabs did before.
25. **Favourite layouts are kept in the browser, under the person's account.** A field on the project or
    the person would let them follow someone to another machine. The Light or Dark choice is kept for the
    browser, not the account: it says nothing about anyone's work.
26. **In a wide window no taller than 700px the thumbnail row is hidden** so the slides can be read.
    The overview button and each slide's menu cover what it did.
7. `complete-carousel-generation.md` still describes the Create, Edit slides, Results and Export tabs.
   Its wording needs updating when this is merged; it was left alone because it is not this stream's
   file.

## Files

New, under `src/components/pages/admin/content/studio/`: pure modules with tests (`editor-history`,
`slide-ops`, `picker-data`, `keyboard-map`, `fit-feedback`, `canvas-geometry`), the state hook
(`useCarouselStudio`), and the components (`SlideRail`, `CanvasStage`, `SlideCanvas`, `Inspector`,
`LayoutPicker`, `StylePicker`, `GeneratePanel`, `ResultsPanel`, `AssistedCreation`, `ExportPanel`,
`StudioAlerts`, `DeckThumbnail`). Phase 2 added `image-options`, `character-options` and
`composed-regions` (pure, tested) and `ImageChoiceFields` and `CharacterPicker`. Changed: `CarouselStudio.tsx` (now the shell), `ItemEditor.tsx`,
`CreativeFlow.tsx`, `ContentWorkspace.tsx`, `ContentPlanner.tsx`, `views.tsx`. The rebuild of 8 December
removed `SlideRail`, `CanvasStage`, `Inspector` and `LayoutPicker` and added `editor-shell` and
`fit-checks` (pure; the first tested), `editor-theme`, `Menu`, `TopBar`, `Filmstrip`, `ThumbRow`,
`PromptBar`, `ContextPanel` and `LayoutChooser`. Not touched: the
renderer and its test, `shared/carousel-layout.*`, the backend, settings, `integrations/`, the reel
files, `globals.css`.
