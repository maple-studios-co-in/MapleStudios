# Bringing text edited in Canva back into Maple

Status on 7 December 2026: built and tested with Canva mocked, on `dev/carousel-engine-bca5d3`. **Switched off.** Nothing here has been run against real Canva. It is not released, and the wording in the last section has not been approved.

## What it does

A person sends a saved carousel deck to Canva (the existing **Send saved deck to Canva** action), edits the text there, and brings the edited text back into the saved slides, where it is editable again in Carousel Studio. Before this, the only way back was a finished image export.

Three steps, all in the item editor's **Edit with Canva, Figma or Adobe** panel, under **Bring text edits back from Canva**:

1. **Read text from Canva.** Maple checks that Canva offers a PowerPoint (PPTX) export for every page of the linked design, then asks for one, using the person's own Canva connection.
2. Maple downloads the file, reads its text boxes, matches each one to a slide field and **shows what would change**: slide, field, old text, new text. Nothing is saved.
3. **Apply.** The changes the person was shown are saved to the deck through the same save the Figma return uses.

Nothing runs on its own. Each step is a click.

## The switch

`CANVA_EDITABLE_RETURN_ENABLED=true` in the API environment turns it on. Unset, or any other value, means off:

- the three routes answer 404;
- `GET /studio/connectors` does not carry `canva.editableReturn`, so the panel does not show the action.

One route is **not** behind the switch: `GET …/items/:itemId/canva/export-formats`. It is read-only, saves nothing and reports the formats Canva offers for the linked design, which is the check an export already makes. It exists so the open question below can be answered without turning the feature on.

## Routes and permissions

| Route | Needs | Does |
|---|---|---|
| `GET …/canva/export-formats` | `content.read` on the item, own Canva connection, a linked design | Reports `{ designId, pptx: "all_pages" \| "some_pages" \| "not_offered", formats }`. Saves nothing. |
| `POST …/canva/returns` `{ revision, linkVersion }` | `content.update` on the item, own Canva connection | Refuses first if the design or deck cannot be returned (below). Checks formats, requests the PPTX export, records the request. |
| `GET …/canva/returns/:jobId` | the same, and the request must be the caller's own | `in_progress`, `failed` (Maple's wording, not Canva's), or `ready` with `changes`, `notes` and a `digest`. Saves nothing. |
| `POST …/canva/returns/:jobId` `{ revision, digest }` | the same | Reads Canva's file again, confirms the changes are exactly the ones shown (`digest`), saves. |

Permissions are those of the Figma return: `content.update` on the item's project, plus the person's own Canva connection. Roles, opt-outs and per-person credentials are unchanged. No new Canva permission is requested: the export uses `design:content:read`, which the connection already holds.

## Guards on the save

The same as the Figma return, and a few more:

- The item revision and the link version are checked when the request is made, again before Canva is asked for anything, on each side of the download, and by the save itself. A draft or link that changed meanwhile ends the request: "Read the text from Canva again".
- An archived item, a closed project and an item that is being published (the item-level lock) are refused, before Canva is called.
- Every changed slide passes the slide schema and the fit check. Text that is too long for its field, or that no longer fits its slide, is refused with the slide number.
- The save is `saveDeck`: the previous slides are kept as a version, approved channel drafts go back to review, the storyboard needs approval again, and the history gets a `studio_canva_import` event with the actor.
- Slides whose text changed are marked protected from AI edits. Slides that did not change are not touched (the Figma return protects every slide; here only the edited ones).
- A request can be applied once. It expires for checking after 24 hours.
- On any refusal nothing is saved: no slide, no version, no history event.

## What Maple keeps

- A request record in the existing backup-covered settings collection: actor, project, item, design ID, Canva job ID, the item revision and link version it was made for, time, and when it was applied. No token, no download URL, no slide text.
- On the item, after a successful return: the design ID and the revision at which deck and design agreed (`studio.canva`). This is what lets text be brought back a second time from the same design.
- The PPTX file is held in memory while it is read and is never stored.

## When a return is possible at all

Refused before Canva is asked for anything:

- **The linked design was not made by a deck send.** A pasted link or a blank design has no text where Maple drew it. Maple checks its own import record for the link.
- **The deck was edited in Maple after it was sent** (heading, body, footer, spec line, button, layout, heading case, slide order, or whether a slide has an image). Bringing Canva's text back would silently undo those edits. The message names the slide. Colours, images and other changes that do not move text do not block.
- **The deck has been saved so many times since it was sent** that the version holding the sent text is gone (ten versions are kept).

Refused after Canva answers:

- Canva does not offer PPTX for every page of the design.

## Mapping rules

Canva keeps no layer names, so nothing depends on them. Maple rebuilds, from the saved deck, exactly where the deck file drew each piece of text (`DeckText` in `carousel-deck-pdf.ts`: field, part, text, lines, box). The shared layout engine now tags every drawn line with its field, so this cannot drift from the file that was sent.

**Pages.** The design must have as many pages as the deck has slides, in the same order. Order is judged from the deck as a whole: each slide is given to one page, and the pages count as in order unless giving them out differently accounts for more of the text. A page can stand for another slide only if it carries at least half of that slide's text. So a swap is refused even when two slides share most of their copy, while an ordinary edit is not mistaken for a move because a short slide's few words ("Follow for more"), or a slide with no text of its own, also appear on the edited page: that slide's own page still accounts for it. Added, removed and reordered pages are refused, and the message says which page or slide it looks like. A page rewritten until it reads like another slide, while that slide's own page was rewritten too, can still be refused as a move.

**Boxes, per slide, in this order:**

1. A box whose text is exactly what one field said is that field, wherever it was moved. (Unchanged.) If the same words stand in two places on a slide, fewer boxes still say them, and the file gives no positions, the return is refused: which one was edited cannot be known.
2. A box whose text is exactly what several neighbouring fields said, joined, is those fields merged by Canva. (Unchanged.)
3. An edited box belongs to the one field whose place it lies on. If it lies on more than one, the one whose words it still carries, or the one holding at least four fifths of the overlap. If it lies on none, the one field whose words it still carries (at least 60 per cent of the box's words, two words or more).
4. A field may be several boxes only where Canva split it. Read in order (top to bottom, left to right), the pieces then say the field's text once, so each word of the field can be claimed by one box only, and every box must find 60 per cent of its own words that way. A box at a field's place that carries none of its words, or that only repeats words another box already holds, is a new text box and is refused. So is a line that was wholly rewritten inside a field Canva split by line. The one real file read so far holds one box per field, so this rule has not been needed yet.

"Exactly" ignores spaces, line breaks, non-breaking spaces, invisible characters and composed or decomposed accents, because a design tool changes those on its own. An edit that only changes spacing is therefore not brought back. That is for comparing only: the text that is saved keeps the characters Canva returned, so a joiner that is part of the spelling in Devanagari or Persian, or of an emoji, is saved. Two things are cleaned in saved text: runs of spaces become one space, and three characters that are never spelling and that design tools leave behind are dropped (zero-width space, word joiner, byte-order mark). Joiners and direction marks are kept. Untouched words are saved as they were typed in Maple.

**Where the boxes are expected.** At the places the deck file that Canva imported drew the text, not where the deck would draw it now. After text has been brought back once, a longer heading may push the body down in Maple's layout, but the boxes in Canva have not moved. If the version of the deck that was sent is no longer among the ten kept versions, the present layout is used instead; the result can then be a false refusal, not a wrong save. A slide's font does not matter: the deck file is always set in Noto Sans, so a font change after sending moves nothing (a test holds this).

**Refused, naming the slide, with nothing changed:**

- a box that matches no field: a new text box, or one that was both moved and rewritten;
- a box lying across two fields that were not both untouched;
- a field whose text is no longer in the design (deleted or emptied in Canva). Remove it in Maple instead;
- a list item that cannot be stored as one line, or comparison text that cannot be stored as two labelled columns.

**Fields.**

- Heading, footer, spec line, button label: one line. A heading that already had a line break keeps its breaks.
- Body, plain layouts: text with its line breaks.
- Body, numbered list: each item is its own piece; an edited item replaces its own line and keeps the marker that was typed ("1.", "-"). Maple's own numerals are not slide text.
- Body, comparison: label and text of each column are separate pieces; the body is rewritten as two labelled blocks.
- The brand row, page numbers, list numerals and the quotation mark are Maple's own. Changes to them stay in Canva and are mentioned in a note.

**Line breaks in edited text.** Words that were not touched keep their original spelling, case and line breaks. Where Maple's own drawing wrapped a line, a break that comes back is treated as wrapping, never as a new paragraph. A break typed between untouched words, or inside rewritten text when Canva holds the text as flowing paragraphs, is kept. If Canva holds Maple's lines as fixed lines, a break inside rewritten text cannot be told from wrapping and is dropped.

**Capital headings.** A style that shows headings in capitals sends them in capitals. Untouched words come back in the case they were typed in Maple; words typed in Canva come back as typed there.

## What deliberately does not come back

Images, colours, fonts and text styling, moved or resized boxes, new text boxes, deleted text, added, removed or reordered pages, video, anything made with Canva's own elements or effects, and spacing-only edits. The panel says so beside the button.

## The file is treated as hostile

`pptx-read.ts` reads the archive with Node's `zlib` and its own small parser. No dependency was added.

- Download: only over HTTPS from Canva's export hosts (`*.canva.com`, `*.canvausercontent.com`), without the Canva token; redirects by hand, at most twice, to those hosts only; exactly one file; 24 MB cap, enforced from the stated length and again while the file arrives. When Canva states the length, the file is written into one buffer of that size. One file is read at a time for each person in each server process; a second check while one is running, on this item or another, is refused with "Maple is already reading text from a Canva design for you, here or in another tab. It reads one at a time. Wait a moment, then check again." The lock is released when the read ends, and the download gives up after 60 seconds. Checks while Canva is still preparing the export download nothing; the file is downloaded once when it is ready and once more on apply, so that what is saved is what Canva's file says at that moment.
- Archive: at most 4,000 entries; file names over 512 bytes, names with `..`, absolute names, backslashes and duplicate names are refused; multi-part, 64-bit and encrypted archives and unknown compression are refused.
- Parts: only the parts named by the package's own relationships are opened. Each is at most 4 MB uncompressed and 24 MB in total; expansion is capped at the size the archive declares, so a part that expands further is refused, not expanded; the checksum must match.
- Relationships: an external target, a URL, or a path that climbs out of the archive is refused.
- XML: a document type declaration is refused, so no entity can be defined; only the five built-in entities and character numbers are decoded; 200,000 elements and 64 levels at most.
- Content: 40 slides, 400 text boxes, 2,000 paragraphs per text box or table and 20,000 characters per slide, 16 levels of grouped shapes. Anything the reader did not foresee is turned into a refusal of the file, not a server error, and is logged on the server by error kind and message only (no file content, no address), so a fault in the reader itself is visible.

Every refusal ends "Nothing was changed."

## Proven by tests

All with Canva mocked and PowerPoint files built by the tests (`pptx-fixture.ts`); the copy is invented.

- `canva-return-map.test.ts` (28): the reader on paragraphs, line breaks, grouped shapes, tables and slide order; twenty-two damaged, oversized and hostile archives; the remaining limits (total size, element count, attribute count and length, group depth, boxes, paragraphs); stored entries and entries with sizes after the data; names such as `&constructor;` refused as entities; 190,000 empty paragraphs refused quickly; an untouched deck in eight shapes; an edited heading and body; typed line breaks; list items, comparison columns, spec line, button and footer; a moved and edited box; reordered, added and removed pages, including swapped pages with similar copy; unmatched, copied, deleted, emptied and merged-and-edited boxes; a new box beside an edited field; the same words in two places without positions; saved joiners; a second return matched against the sent places; the font not moving text; over-long and unfitting text; and two tests on a file shaped like Canva's real export. Added after the second review: an edit beside a slide with no text or with only the default footer; an edit on a page that also carries a short slide's words; a closing slide of three words edited; real swaps of two short slides, of three slides in rotation and of two slides with similar copy; two pages rewritten outright; a stray box that only repeats the field's words, below, above, inside and beside the field; the three dropped characters and the kept joiners; and the reader's own fault being logged without content.
- `canva-editable-return.test.ts` (11): off by default (404, no action offered, Canva not called); the whole flow with the exact Canva requests; look changes nothing; wrong revision, wrong digest and a file that changed between looking and applying are refused; history, version, protection and `studio.canva` after a save; a second return from the same design; refusal after a Maple text edit and none after a colour edit; pasted link and missing PPTX refused before any export; another person's request is 404; no permission, publishing lock, archive and a replaced link; foreign download host, redirect to a foreign host, two files, oversized file; a failed export without Canva's own wording; the three routes over HTTP. Also: a second return after the first changed the deck's layout; the 24-hour expiry; the ten-version refusal and its lifting; the redirect limit; one read at a time per person; two applies at once saving once; a file whose length Canva states correctly, too short, too long or not at all.
- `canva-export-formats.test.ts` (3): the read-only format check.
- `creative-handoff.test.mjs` (2 new): the action is offered only when the server says the switch is on, to an editor with a connection and a linked design; the panel names what does not come back and lists each change before anything can be applied.

Not covered by any test: file names over 512 bytes; an archive comment long enough to hide the file list; tables nested more than 24 levels; element names over 256 characters; the one-read-per-person rule across more than one server process (it is kept in memory per process); and memory use under load, which was reasoned about and not measured.

## Unproven until run live

1. **Whether Canva's API offers PPTX for a design it built from Maple's PDF.** Canva's reference says formats "depend on the design type and the types of pages" and nothing more. Indicative answer on 7 December 2026, from Canva's own editor as the company account: for design `DAHcwheuWFw` (the synthetic two-slide deck sent on 4 December, 1080 × 1350 px), Share > Download lists PPTX with "All pages" selectable and no restriction notice. Nothing was downloaded. That is the editor, not the API's export-formats answer, so the run-time check stays the authority: Maple refuses when `pptx` is missing or limited to some pages. Step 1 of the live test confirms it through the API. If the API disagrees, see the fallback.
2. **What Canva's PPTX holds, beyond one sample.** On 7 December 2026 one real file was read: the editor's Share > Download > PPTX of design `DAHcwheuWFw` (synthetic two-slide deck, cover and closing layouts), downloaded with the owner's permission. It is not in the repository. What it showed:
   - every piece of text is its own text box, including Maple's brand row, page number and counter;
   - a wrapped paragraph is one paragraph with one run and no line breaks, so Canva holds the text as flowing text;
   - decorations are freeforms inside groups; there are no pictures or connectors on the slides;
   - the slide is 10,287,000 × 12,852,400 EMU (1080 × 1349.3 px), and every text box starts within 25 px of where Maple's deck file drew that text;
   - layer names are generic (`TextBox 14`), and file order is not reading order.

   The reader and the mapping handled the file as written, with no change to either: the untouched file gives no changes, and with a heading edited, a body rewritten, a footer changed and a page number changed, each landed on its own field and the page number was left out. `canva-return-map.test.ts` now also runs a hand-built file with the same structure, order and positions.

   Still unseen: the editor download may differ from the API's export job; the full-bleed layouts, lists, comparison columns, spec lines and buttons; a body with more than one paragraph; a character from another font subset (₹, Devanagari); slides with images; a design after real edits in Canva. For those the mapping relies on the cases the tests model, and refuses rather than guesses, so the likely live failure remains a refusal, not a wrong save.
3. **File size and timing.** A deck with large images may exceed 24 MB as PPTX (the cap is the 15 MB deck file plus embedded fonts and headroom; the one real file was 0.4 MB for two slides without images). The panel checks eight times, three seconds apart, then offers **Check Canva text**.
4. **The download host for PPTX**, covered only by mocks.
5. **The panel in a browser.** It compiles, lints and renders in a server-side test; no local environment has a Canva connection.

## Live test steps

Use the synthetic carousel item in the synthetic review project, as owner, with the owner's own Canva connection. No AI generation, no publication, no client data, no paid elements.

1. **Probe, before switching anything on.** Release this branch with the switch off. Open the synthetic item (it must be linked to a design made by **Send saved deck to Canva**; send the deck again if unsure). In the page console:

   ```js
   fetch('/api/v2/content/projects/<projectId>/items/<itemId>/canva/export-formats',{credentials:'include'}).then(r=>r.json()).then(console.log)
   ```

   Needed answer: `pptx: "all_pages"`. Anything else: stop, and report the `formats` list.
2. Set `CANVA_EDITABLE_RETURN_ENABLED=true` in the API environment and restart. Reload the item: **Bring text edits back from Canva** appears in the panel.
3. Without editing anything in Canva, choose **Read text from Canva**. Expected: "The text in Canva matches the saved slides." If it refuses instead, record the exact message: it says which slide and box did not match, and that is the information needed to adjust the mapping. Nothing is saved either way.
4. In Canva, change one word of slide 1's heading and one word of slide 2's body. Do not move anything. Read again. Expected: two changes listed, old and new text. Apply. Expected: the notice, the two slides changed in Carousel Studio and marked protected, a new history entry, a new version.
5. In Canva, change another word. Read and apply again (second return from the same design).
6. Refusals, each expected to change nothing: add a page in Canva; undo, then add a text box; undo, then delete a heading; undo, then edit a slide's text in Maple and read again.
7. Switch off again if anything in 3 to 5 was wrong.

Record, as for earlier Canva work: time, deployed revision, the design ID, what each step returned. Do not record download URLs.

## Fallback if PPTX is not offered

Send the deck to Canva as a PowerPoint file instead of a PDF, so Canva imports it as a presentation. Not built. It would need a second deck writer (about 400 to 500 lines: a zip writer and DrawingML for the same draw list the PDF writer runs), and it has its own unknowns: fonts cannot be embedded the way the PDF embeds Noto Sans, so Canva's wrapping would differ; the curved panels, fades and cropped full-bleed images are expressible but unproven through Canva's importer; and 1080 × 1350 is not a presentation size, so whether the result counts as a presentation for export needs its own probe first. Designs already made from the PDF would stay non-returnable. The reader, mapping and guarded save in this change would be reused unchanged.

## Left for others

- `src/components/pages/admin/content/ItemEditor.tsx` has a table of history labels. `studio_canva_import` is not in it, so the history shows the raw name until one entry is added (suggested: "Brought text back from Canva"). That file belongs to the editor work and was not touched.
- `docs/platform/platform-route-manifest.json` was already out of date before this change and was not regenerated.

## Wording for the owner to approve

Nothing in `src/app/privacy`, `src/app/terms` or `src/lib/legal.ts` was changed. These sentences become incomplete on the day the switch is turned on. None becomes untrue while it is off.

1. **Terms, section 3, second paragraph.** Now: "The Canva connection lets you request a blank design, send a saved carousel deck to your Canva account as a new editable design, save a design link, check available details of a linked design and request a supported export. You edit the design in Canva. An exported file becomes Maple content only when you choose to attach it to a draft or upload it yourself."
   Proposed: "The Canva connection lets you request a blank design, send a saved carousel deck to your Canva account as a new editable design, save a design link, check available details of a linked design and request a supported export. For a design made from a saved deck, you can also ask Maple to read the design's text back: Maple requests a PowerPoint export, shows you the text that changed, and updates the saved slides only when you apply it. You edit the design in Canva. An exported file becomes Maple content only when you choose to attach it to a draft or upload it yourself; when you bring text back, only the text you apply is saved, not the file."
   This would be a new Terms version (1.3; version 1.2 has been live since 6 December for the Figma frame attachment) in `src/lib/legal.ts`. Section 9 promises notice before a material change; whether this is one, and how to give notice, is the owner's call.
2. **Privacy notice, "Your Canva and Figma connections", second paragraph.** Add after the deck-send sentences: "When you ask Maple to bring text back from a Canva design that was made from a saved deck, Maple requests a PowerPoint export of that design, downloads it and reads the text on its pages to compare it with the saved slides. The file is used for that comparison and is not stored. Text you choose to apply is saved in the content item's slides. Maple keeps a record of the request: who made it, the content item, the design, Canva's job identifier, revisions and time."
3. **Privacy notice, same section, the sentence** "When you check a linked design, Maple requests available details such as its title, update time and page count." With the read-only format check it could read: "…such as its title, update time and page count, and the export formats Canva offers for it." Optional: the export request already makes this check.
4. **Privacy notice, disconnect paragraph.** "Disconnecting does not delete saved design links, export records, uploaded artwork, images attached from Figma, project history, Canva designs or Figma files…" Add "records of decks sent to Canva and of text brought back from it" after "export records". (The deck-send records were already missing from this list; see `canva-deck-import.md`.)
5. **Canva listing text, long description** (`creative-vendor-review-pack.md`). After "…send a saved carousel deck as an editable design, or link an existing design to a content item, then open Canva to edit it." add: "For a design made from a saved deck, bring your edited text back to the saved slides." The 50-character and 170-character descriptions saved on the portal stay accurate.
6. **Canva scope rationale, `design:content:read`.** Add: "When the user chooses to bring text back, Maple requests a PPTX export of the design, downloads it without the Canva token, reads its text and saves only the text the user applies. The file is not stored."
7. **Vendor pack, product statement and data table.** The Canva line lists "PNG, JPG, MP4 or PDF"; add that a PPTX export is requested only for the text return and is never offered as a download. Add a data row: "Canva text return tracking: actor, project/item/design IDs, job ID, source/link revisions, created and applied times. No file, URL or slide text." Add to the "Do not describe" line: the return is not synchronisation and brings back text only.
8. **A question, not a wording change.** The privacy notice says "Connecting Canva or Figma does not send your designs to an AI model." That stays true of the design. Text brought back becomes slide text, and slide text can be part of what a person later sends to the AI provider by running generation on that deck. Whether the notice should say so is the owner's call.

## Live run, 7 December 2026

Released switched off at `b03ed84` (14:38 UTC), wording at `ce49b30` (14:42 UTC), switched on at 14:43 UTC. On the synthetic item, as owner: Canva's API offered `pptx` for all pages; an unedited read matched; two edits made in Canva were listed exactly and applied (revision 3); a second return from the same design listed only the new edit and applied (revision 4); an added text box and an added page were each refused with nothing changed. This was the Classic layout only. The full record, and what is still unseen, is in `releases/2026-12-07-canva-text-return.md`.
