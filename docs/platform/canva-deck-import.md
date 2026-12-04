# Canva deck import and export attachment

Status on 4 December 2026: built and tested locally on `feature/content-creative-agents`. **Not released.** Production is still on `591b605`. Release needs the owner's go-ahead and the wording decisions in the last section.

## What it adds

Two explicit actions in the item editor's **Edit with Canva, Figma or Adobe** panel.

1. **Send saved deck to Canva.** Builds the saved carousel deck as a PDF with real text and sends it to the person's own Canva account through Canva's design import. Canva turns it into an editable design. When Canva finishes, Maple saves that design as the item's Canva link.
2. **Attach export to the draft.** When a Canva export is ready, one button brings the files into Maple as review assets of the selected platform draft. JPG is now an export format, because Instagram carousels accept only JPEG.

Nothing runs on its own. Each action needs a click by a person who has their own Canva connection and the Maple permissions listed below.

## What leaves Maple, and when

| Action | Sent to Canva | Kept in Maple |
|---|---|---|
| Send saved deck | One PDF: every saved slide's heading, body, footer, colours and layout, the Maple mark, and each slide's still image if it is a PNG or JPEG. The item title, cut to 50 characters, is the design title. | An import record: actor, project, item, Canva job ID, the item revision that was sent, the link version it may replace, time and state. No file, token or provider URL. |
| Attach export | Nothing new. Maple asks Canva for the status of the export the same person already requested, then downloads the files. | The files, as ordinary private review assets of the item, and a time on the export record so the same export is not attached twice. |

Not sent: the brief, sources, captions, comments, other slides' history, video, and WebP images. The deck is not sent to an AI model by this feature.

## Rules the server enforces

Send saved deck (`POST …/items/:itemId/canva/imports`, then `POST …/canva/imports/:jobId`):

- Needs `content.update` on the item, the caller's own Canva connection, and the current item revision. Archived items and closed projects are refused.
- The deck must have two to ten saved slides. Copy that the canvas renderer would refuse (too long to fit) is refused here with the slide number.
- Characters the embedded fonts cannot draw are refused by name rather than dropped. Covered: Latin, Latin Extended, Vietnamese, Cyrillic, Greek and Devanagari. Emoji and arrows are not covered.
- One import per person and draft at a time. A request ID stops a repeated submission from creating a second design. If Canva never confirms, Maple says so and does not retry by itself.
- The link is written only when Canva reports success. If someone saved a different Canva link meanwhile, the import does **not** replace it; the design stays in the sender's Canva account and Maple says so. If the draft was edited meanwhile, the link is saved and shown as "content has changed since this design was linked".
- Only the sender can see or check their import. Records expire for checking after one hour.
- Canva error text is never shown; known error codes map to Maple's own messages.

Attach export (`POST …/items/:id/canva-export-attachments`):

- Needs `content.upload`, `content.update` and `content.download` on the item, and the export must be the caller's own, unexpired, and requested for the current item revision and linked design.
- PNG, JPG and PDF only. MP4 is refused with a message to use the normal uploader, which is resumable and has its own checks.
- Files are fetched only over HTTPS from Canva's download hosts (`*.canva.com`, `*.canvausercontent.com`), without the Canva token. Redirects are followed by hand, at most twice, and only to those hosts.
- Each file goes through the existing private upload path: 25 MiB limit, storage quota, file-signature check against the format that was requested, permission recheck before it is recorded.
- A draft holds at most ten review assets. An export with more files than there is room for is refused before anything is downloaded.
- An export can be attached once. If the upload or the save fails, the export can be tried again. Files that were uploaded before a failure stay as unattached assets of the item, the same as a manual upload that was never saved.

Routes are registered in `backend/src/modules/access/route-manifest.ts` and `platform-route-manifest.json`.

## How the deck file is made

`backend/src/modules/content/carousel-deck-pdf.ts` mirrors the browser renderer (`carousel-renderer.ts`) using `shared/carousel-layout.mjs`: the same boxes, shrink-to-fit steps, 1.25 line height, accents, header and footer. Pages are 810 × 1012.5 pt, which Canva reads as 1080 × 1350 px. It uses `pdfkit` and the Noto Sans files already in the backend; no dependency was added. The Maple mark is `backend/assets/carousel/maple-mark.png`, a copy of `public/brand/maple-mark.png`.

Known differences from the on-screen slide:

- The file is set in Noto Sans. On-screen slides use Arial or Georgia. Serif slides are noted to the user.
- Video slides and WebP images are left out and named in a note. Images over the 12 MiB total budget are left out.
- The header reads "MAPLE STUDIOS" for every brand, as the on-screen renderer does today.
- The whole file is limited to 15 MiB. Canva's API reference states no size limit; this is a conservative choice.

## Verified

- Backend: 917 tests. Two consecutive full runs with `TZ=UTC` passed 917 of 917. Two things seen on other runs, neither in code this change touches: on a machine set to India time, `content-research.test.ts` "keeps publication unknown" fails because it compares a local-midnight date (the server runs on UTC); and one earlier UTC run had a single failure in `vendor-reviewer-access.test.ts` that did not recur in three isolated runs or the two full runs after it. Nine new tests in `canva-deck-import.test.ts` cover the PDF, the import lifecycle and the attach route with Canva mocked. Type-check and lint are clean. Frontend 48 and operations 9 tests pass.
- Real Canva import of the generated file: a six-slide synthetic deck (SHA-256 `bfdeb0e1…4b3a18`, 83 KB) was dropped into the company Canva account's home page on 4 December. Canva created design `DAHcwRlCjSE`, 1080 × 1350 px, six pages. The three-line cover heading arrived as one editable text box in Noto Sans, bold, size 73.5. The slide image, accents, footer and the ₹ sign came through. The body text of the split slide arrived justified, so alignment can change.

## Not verified

- The Connect API import endpoint itself against live Canva. The check above used Canva's own upload, which is expected to share the importer but is not the same call. The request shape follows Canva's API reference as read on 4 December.
- Canva's real download host behaviour for the attach action (redirects, `Content-Length`). It is covered only by mocks.
- The new buttons in a browser. They compile and lint; no local environment with a Canva connection exists to click them.
- Decks with large generated images, and non-Latin copy in Canva.

## Left in Canva

Design `DAHcwRlCjSE`, "maple-import-check-synthetic.pdf", is in the company Canva account. It holds synthetic copy only. It was not deleted.

## Wording to approve before release

These statements are live or saved today and stop being accurate once the feature ships. Drafts are below; none has been changed.

1. **Terms, section 3, second paragraph** (`src/app/terms/page.tsx`). Now: "The Canva connection lets you request a blank design, save a design link, check available details of a linked design and request a supported export. You edit the design in Canva. An exported file becomes Maple content only when you separately upload it."
   Draft: "The Canva connection lets you request a blank design, send a saved carousel deck to your Canva account as a new editable design, save a design link, check available details of a linked design and request a supported export. You edit the design in Canva. An exported file becomes Maple content only when you choose to attach it to a draft or upload it yourself."
   This changes the Terms text, so the version would go to 1.1 with a new effective date, and account holders are told before it takes effect, as section 9 promises.
2. **Privacy notice, "Your Canva and Figma connections"** (`src/app/privacy/page.tsx`). Add after the blank-design sentence: "When you send a saved carousel deck to Canva, Maple sends Canva a file containing that deck's slide text, colours and layout and its still images, and the item title. Maple keeps a record of the request: who sent it, the content item, Canva's job identifier, revisions and time."
   Replace "Exported artwork enters Maple's content storage only if you separately upload it." with "Exported artwork enters Maple's content storage only when you choose to attach an export to a draft or upload it yourself. When you attach an export, Maple downloads the files from Canva and stores them as review assets of that content item."
3. **Canva listing description** (saved on the Draft app, and in `creative-vendor-review-pack.md`). "create a blank design or link an existing design" becomes "create a blank design, send a saved carousel deck as an editable design, or link an existing design". "Download your finished artwork and upload it" becomes "Attach your finished export to the draft, or download it and upload it yourself". The line "An export does not attach itself to a Maple draft" stays true and can stay.
4. **Canva scope rationale for `design:content:write`.** Now: explicit blank-design creation. Add: "and, on explicit request, importing the user's saved carousel deck as a new editable design".
5. **Vendor review pack and testing steps.** Add the two actions to the capability list, the data table and the reviewer steps, and record JPG as an export format. The walkthrough video does not show them; it stays accurate for what it shows.

Decision for the owner: approve these drafts (or edit them), and decide whether the Terms change is "material" under section 9, which sets how much notice account holders get before release.
