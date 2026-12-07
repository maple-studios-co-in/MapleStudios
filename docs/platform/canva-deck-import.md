# Canva deck import and export attachment

Status on 4 December 2026: built and tested on `feature/content-creative-agents`. The owner approved the wording in the last section and the release on 4 December. Released to production the same day as `eb6beda`; see `releases/2026-12-04-canva-deck-import.md`.

Text edited in the Canva design can be brought back into the saved slides by a later, separate action that is built and switched off; see `canva-editable-return.md`. The deck file itself is unchanged by it.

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

## Verified live after release

On 4 December, as owner, on a synthetic two-slide carousel in the synthetic review project: the deck send created Canva design `DAHcwheuWFw` through the Connect API import endpoint and linked it; a JPG export produced two files on `export-download.canva.com`; the attach action stored both as review assets of the Instagram draft and was then no longer offered. This closes the first three items below for that simple case.

## Not verified

- The Connect API import endpoint itself against live Canva. The check above used Canva's own upload, which is expected to share the importer but is not the same call. The request shape follows Canva's API reference as read on 4 December.
- Canva's real download host behaviour for the attach action (redirects, `Content-Length`). It is covered only by mocks.
- The new buttons in a browser. They compile and lint; no local environment with a Canva connection exists to click them.
- Decks with large generated images, and non-Latin copy in Canva.

## Left in Canva

Design `DAHcwRlCjSE`, "maple-import-check-synthetic.pdf", is in the company Canva account. It holds synthetic copy only. It was not deleted.

## Wording approved and applied

The owner approved the drafted wording on 4 December 2026. It was applied the same day, before release:

1. **Terms, section 3, second paragraph** (`src/app/terms/page.tsx`) now reads: "The Canva connection lets you request a blank design, send a saved carousel deck to your Canva account as a new editable design, save a design link, check available details of a linked design and request a supported export. You edit the design in Canva. An exported file becomes Maple content only when you choose to attach it to a draft or upload it yourself." The Terms version is 1.1 (`src/lib/legal.ts`); the effective date stays 4 December 2026.
2. **Privacy notice, "Your Canva and Figma connections"** (`src/app/privacy/page.tsx`) now states what a deck send gives Canva and what record Maple keeps, and that exported artwork enters Maple's storage only when the person attaches an export or uploads it.
3. **Canva listing text, scope rationale and reviewer steps** in `creative-vendor-review-pack.md` include the two actions and JPG. The two descriptions saved on the Draft app in Canva's portal ("Create and export designs from Maple Studios", and the 170-character description) say "Create or link a design … export finished artwork for review" and remain accurate, so the portal was not changed.

Section 9 of the Terms promises account holders are told, in the workspace or by email, before a material change takes effect. No email was sent. What the workspace shows: the text beside the new button says what is copied to Canva and that nothing is sent until the person chooses it. Whether to also email account holders is the owner's call.

One sentence was left as it is and could be widened later: the privacy notice's disconnect paragraph lists what disconnecting does not delete (saved design links, export records, uploaded artwork, project history). Deck-send records are also kept and are not named there.
