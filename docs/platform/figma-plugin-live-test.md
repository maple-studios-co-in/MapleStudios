# Figma plugin live test: Maple → Figma → Maple

The automated tests exercise the plugin against a stand-in for Figma. This script is the only proof that the frames build, look and return correctly in Figma itself. Use the synthetic assets below and nothing else.

| | |
| --- | --- |
| Maple project | `6b1184766a3e7a56fe8ace1c` "Creative Integration Review — synthetic only" |
| Maple item | `6b1184766a3e7a56fe8ace71` (two slides: cover and closing; revision 2 when this was written) |
| Figma file | `https://www.figma.com/design/UMZ5fy6LKp9JGOxBJs5yQA/Maple-connector-review-synthetic-only`, company account, free Starter plan |
| Plugin | `integrations/maple-content-figma/` on the branch under test, or `/downloads/maple-content-figma.zip` once released |

## What you need

- The Figma **desktop app**, signed in to the company Figma account (`admin@maplestudios.ai`). Development plugins cannot be loaded in the browser, and on 4 December the company Figma session existed only in the Claude in-app browser.
- An owner (or reviewer) Maple session.
- About fifteen minutes. No paid plan, no client file, no OAuth connection: the plugin makes no network requests.

## Script

Record the result of every step. A step fails if the expected result is not seen exactly.

### A. Export from Maple

1. Open `https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c&item=6b1184766a3e7a56fe8ace71`, choose **Design**, expand **Edit with Canva, Figma or Adobe**, and click **Download editable Figma deck**.
   Expected: a file `maple-6b1184766a3e7a56fe8ace71-figma.json` downloads and the panel says "Editable deck downloaded."
2. Open the file in a text editor.
   Expected: `"schemaVersion": 1`, `"deckId": "6b1184766a3e7a56fe8ace71"`, a `revision` equal to the item's current revision (note the number), and two slides, `review-cover` (layout `cover`) and `review-close` (layout `closing`). No `sourceIds` field.

### B. Install and import in Figma

3. In Figma desktop open the synthetic file. Note how many pages it has.
4. **Plugins → Development → Import plugin from manifest…**, choose `integrations/maple-content-figma/manifest.json`.
   Expected: "Maple Content — Editable Decks" appears under Plugins → Development with no manifest error. If Figma rejects the placeholder ID, follow step 3 of the README and note that here.
5. Run the plugin.
   Expected: a panel titled "Maple Content" with a file chooser, an "Add to the current page" checkbox, **Import deck revision**, a file URL field and **Export selected slide manifest**. Status reads "Ready. No account connection or network requests." If the panel is blank or Figma reports a syntax error, stop: `code.js` did not load in the sandbox.
6. Choose the downloaded JSON and click **Import deck revision**.
   Expected: a new page "Figma connection review — synthetic carousel · Maple r2" (with the revision from step 2) containing two selected frames; status "Imported 2 editable auto-layout frames on a new revision page. … shared styles created." If the file already has three pages, Figma refuses a fourth: the status must then say to tick "Add to the current page instead". Tick it and import again; the frames must appear below the existing content of the current page.

### C. Inspect the frames

7. Look at both frames at 100%.
   Expected: `01 · Cover · A clear idea.` on a cream background (`#FFF7E6`) and `02 · Closing · Make space to create.` on a dark background (`#261C18`), each 1080×1350. Header "MAPLE STUDIOS" left and slide number right; a rose accent rule; heading and body; a thin footer rule with the footer text left and "1 / 2" or "2 / 2" right. No text touches the frame edge, overlaps another layer or is clipped.
8. Select a frame and read the layers panel and the right-hand panel.
   Expected: layers `Header`, `Content`, `Footer` in that order; the frame is vertical auto layout with padding 56 top, 72 left and right, 40 bottom; `Content` is set to fill the height. In the closing slide, `Content` holds `Accent rule`, `Closing text` (with `Heading` and `Body`), `Accent rule`.
9. Deselect everything and open the local styles list.
   Expected: color styles `Maple/Background`, `Maple/Background 2`, `Maple/Text`, `Maple/Text 2`, `Maple/Accent`; text styles under `Maple/Sans/…` and `Maple/Meta/…`. The heading layer shows a `Maple/Sans/Heading …` text style and a `Maple/Text` fill style.
10. Double-click the cover heading and type a much longer sentence (about 120 characters).
    Expected: the heading wraps and the body moves down without overlapping; nothing leaves the frame.
11. Edit the `Maple/Accent` color style to another color.
    Expected: the accent rules and footer rules on both slides change together.

### D. Export from Figma

12. Change the cover heading to `A clear idea, edited in Figma.` and the closing footer to `Round trip test`. Drag the closing frame to the left of the cover frame.
13. Select only one frame, paste the file URL into the plugin and click **Export selected slide manifest**.
    Expected: refusal "Select all 2–10 Maple slide frames to export."
14. Select both frames and export again.
    Expected: "Manifest ready…" and a **Download manifest JSON** link. Clicking it saves `maple-6b1184766a3e7a56fe8ace71-r2-figma.json`. If no file is saved, note it: the download link did not work inside the plugin window.
15. Open the manifest.
    Expected: `"revision"` equal to step 2; `"fileKey": "UMZ5fy6LKp9JGOxBJs5yQA"`; two frames with `review-close` first; each `nodeId` of the form `12:34`; the edited heading and footer; `"accent"` equal to the color chosen in step 11; no `visualPrompt` field.

### E. Return to Maple

16. In Maple open the same item's Carousel Studio, find **Figma handoff**, and choose the manifest under **Return Figma JSON**.
    Expected: "Figma edits imported. Media retained and slides protected from AI edits." The deck now starts with the closing slide, shows the edited heading and footer and the new accent color, and the item revision is one higher than in step 2.
17. Return the same manifest again.
    Expected: refusal "This Figma file is based on an older or different deck. Export the latest version first." The deck is unchanged.
18. Restore the fixture so the next run starts clean: in Carousel Studio set the slide order, heading, footer and accent back to their original values and save, or note the new state at the top of this document. In Figma, leave the test page in place (it is synthetic) or delete it if the file is at its page limit.

### F. All six layouts

The synthetic Maple deck has only a cover and a closing slide. `integrations/maple-content-figma/fixtures/layout-gallery-deck.json` is a synthetic ten-slide deck that is not tied to any Maple item; it exists to look at every layout in Figma. Do not return its manifest to Maple.

19. Import `layout-gallery-deck.json` (tick "Add to the current page" if the file is at its page limit).
    Expected: ten frames. If the import stops with "Georgia Regular and Bold could not load", Georgia is not installed; note it, delete the `g-serif` slide from a copy of the file and import the copy.
20. Check each frame against this list. In every frame nothing overlaps, is clipped or leaves the 72px side margins.
    - `01 · Cover`: 180px accent rule, large heading, narrower body, centred vertically.
    - `02 · Editorial`: accent rule, heading, body, aligned to the top.
    - `03 · Quote`: a vertical accent bar exactly as tall as the heading and body beside it, centred vertically.
    - `04 · Steps`: heading, then a vertical accent bar exactly as tall as the four-line body beside it.
    - `05 · Split`: text column on the left, grey media placeholder (448×880) on the right with a centred note.
    - `06 · Editorial` with media: heading, grey media placeholder (936×410), body.
    - `07 · Editorial … · VIDEO POSTER`: dark background, light text, media placeholder reading "VIDEO POSTER".
    - `08 · Editorial` serif: heading and body in Georgia.
    - `09 · Cover` long heading: the heading is smaller than on frame 01 and fits above the body.
    - `10 · Closing`: two full-width rules above and below the text.
21. In frame 03, add two sentences to the body. Expected: the accent bar grows with the text.

### G. Negative checks (optional, ten minutes)

22. Import the Maple deck JSON from step 1 a second time. Expected: status reports "0 shared styles created, … already in this file reused"; the style edited in step 11 is still the edited color on the new frames.
23. Duplicate a frame and select all three. Expected: "Duplicate slide IDs selected."
24. Set the heading and body of one slide to different colors and export. Expected: "Use the same solid heading and body color…".
25. Group the heading and body of one slide (Cmd+G) and export. Expected: the export still succeeds.

## Runs

| Date | Who | Plugin version | Result |
| --- | --- | --- | --- |
| 4 December 2026 | Claude session | branch `feature/figma-carousel-production` | **Not run in Figma.** See below. |
| 6 December 2026 | Claude session, Figma desktop, company account | merged into `feature/content-creative-agents`, loaded from the working tree | **Passed** for the steps run. See below. |

**4 December 2026.** Step 1 and step 2 were verified against production through the owner's session in the in-app browser: the export route returned the two-slide deck at revision 2 with the fields listed in step 2. That response is saved as `integrations/maple-content-figma/fixtures/synthetic-review-deck.json` and a plugin test imports and returns it against the Plugin API stand-in. Steps 3 to 25 were not run: the Figma desktop app is installed on the owner's Mac and control of it was granted, but its window was on another Space behind a full-screen app and the screen then locked, so the app could not be operated. Nothing was written to the synthetic Figma file or to the Maple item.

**6 December 2026.** Run in the Figma desktop app after the branch was merged, with the panel fix from `releases/2026-12-05-figma-plugin-panel.md`. The synthetic item was at revision 4.

- Steps 1 to 6: passed. The panel loaded with the new controls. The deck imported as two auto-layout frames on a new page (the file's third), with the named layers of step 8 and padding 72 / 56 / 72 / 40.
- Step 10: passed. A 114-character cover heading wrapped inside the frame and pushed the body down.
- Steps 12, 14 and 15: passed. The manifest had `review-close` first, the edited heading, footer `Round trip test`, colours exactly as Maple sent them and no `visualPrompt`.
- Step 16: passed against production Maple (`0612cd6`): "Figma edits imported", revision 5, closing slide first, edited heading and edited footer.
- Step 18: the item was restored by hand and is now at revision 6.
- Step 6, page limit: with three pages in the file, a new-page import was refused with the "tick Add to the current page instead" message; with the box ticked the frames were added below the existing ones.
- Steps 19 and 20: passed. All ten gallery frames built, Georgia loaded, and nothing overlapped, was clipped or left the side margins. Status: "17 shared styles created, 6 already in this file reused".
- Not run: steps 9, 11, 13, 17 and 21 to 25 with this plugin version (13 and 17 passed the day before with the released plugin). The accent colour was not changed, so an edited accent has not been returned live.

The synthetic Figma file now has three pages; the third holds the two revision-4 frames and the ten gallery frames.

**6 December 2026, second run (production at `a413181`).** The synthetic item was given a test image on its cover slide (asset `6b1474128ea447aa6869fa0a`) and saved as revision 7.

- Import with an attached image: passed. The cover frame used the media arrangement (accent rule, heading, grey placeholder, body) and nothing overlapped.
- Accent returned: passed. Both frames' accent layers were switched from `Maple/Accent` to `Maple/Accent 2` through Selection colors; the manifest carried `"accent": "#b75b77"` on both slides and `assetId` on the cover. Maple answered "Figma edits imported. Media retained and slides protected from AI edits." and the deck, now revision 8, has the new accent on both slides and the image still attached.
- Embedded images: passed. A two-slide fixture with a PNG embedded in the deck file (split and editorial layouts) built with the real picture in the media area.
- Step 11 as written (editing the `Maple/Accent` style itself) was not done: Figma's edit-style button did not respond to automated clicks. The accent was changed by swapping the style instead.
- The item was left at revision 8, with the test image and the pink accent, so that the returned manifest matches the deck for a later frame-attachment test.
