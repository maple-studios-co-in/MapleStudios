# Canva deck import, export attachment and Terms 1.1

Deployed 4 December 2026, about 10:37 UTC at `eb6bedade40af8b1193a2b6527ce34e9e4df905a`, from `feature/content-creative-agents`. Previous live revision: `591b60583c028313f7b644b5e892bbb321b5b4cc`. Full release: the API and web builds were both swapped and both services restarted. No dependency or data migration.

## Changes

- **Send saved deck to Canva.** A saved carousel (two to ten slides) is built as a PDF with real text and sent to the person's own Canva account through Canva's design import. The resulting editable design is saved as the draft's Canva link.
- **Attach export to the draft.** A finished PNG, JPG or PDF export is downloaded from Canva and attached to the selected platform draft as review assets, once per export.
- **JPG export**, because Instagram carousels accept only JPEG.
- **Terms version 1.1** and the privacy notice describe both actions. The owner approved the wording on 4 December 2026 before release.

Behaviour, rules and limits: `docs/platform/canva-deck-import.md`.

## Verification

- Local: type-check and lint clean; 48 frontend tests; backend suite 917 of 917 on two consecutive runs under UTC.
- Server candidate, with no production environment file: backend suite 916 passed and 1 skipped, backend build and frontend build passed. Dependency manifests were asserted identical to the previous revision.
- Release: preflight found no pending content work. With web and API stopped, an encrypted CMS backup and an encrypted database and media backup were taken and authenticated (`pre-carousel-eb6bedad`, `cms-eb6bedad.enc`). Writes were paused, both builds swapped, the revision checked out, services restarted and the pause cleared.
- After restart: 17 web routes and API `healthz` and `readyz` returned 200. The existing live checks passed with zero writes and zero provider calls: content access, creative connections, sales scope, proposals and enquiry context. The new imports route returned 401 without a session.
- Public HTTPS: `/`, `/terms`, `/privacy`, `/data-deletion`, `/admin/content` and `/admin/connections` returned 200. `/terms` shows version 1.1 and the new section 3 sentence; `/privacy` shows both new sentences.
- Live, as owner, on a new synthetic item in the synthetic review project ("Canva deck send review — synthetic carousel", two slides, cover and closing layouts):
  - **Send saved deck to Canva** returned "Deck sent to Canva as an editable design and linked here." Canva design `DAHcwheuWFw` was created through the Connect API import endpoint and saved as the draft's link.
  - **Check with my Canva account** returned the title and "2 pages". The design opened in Canva with both slides, the Maple mark, accent rules, footer and page numbers.
  - A **JPG** export was requested and became ready with two files on `export-download.canva.com`.
  - **Attach these 2 files to the instagram draft** returned "2 files from Canva attached to the instagram draft", the Design step showed two attached assets, and the attach button was no longer offered.

Not verified: decks with images, large generated images or non-Latin copy sent through the API; PNG and PDF attach; the refusal paths (link changed meanwhile, export larger than the room left) against live Canva. Those are covered by mocked tests only.

## What happened on the first attempt

The first release run stopped itself before any code was swapped. The backup verifier accepts only backup folders named `pre-carousel-<revision>`, and the script had been given a new folder name. It restarted both services on the previous revision; the site was down for well under a minute. The name was put back and the second run passed. Nothing was deleted: the first attempt's copies were renamed with `-attempt1`, and its unverified encrypted backup remains at `backups/maple-studios-content/pre-canva-deck-eb6bedad.archive.gz.backup`.

## State to be aware of

- No email went to account holders about Terms 1.1. The workspace shows what a deck send copies to Canva beside the button, before anything is sent.
- The synthetic item and Canva design `DAHcwheuWFw` were left in place. The item can serve as the reviewer's deck-send test item. The earlier check design `DAHcwRlCjSE` is also still in the company Canva account.
- On the Canva Draft app, "About your app or platform" under Testing instructions was updated to name the deck send and the attach action. The two listing descriptions were already accurate and were not changed. The app is still Draft; nothing was submitted.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/canva-deck-eb6bedad/`. Bundle, scripts and logs: `/home/deploy/private/canva-deck-release/`. Previous builds are retained as `.next-before-eb6bedad` and `backend/dist-before-eb6bedad`. Rolling back means stopping both services, restoring those two directories, checking out `591b605` and restarting. Import records and the `attachedAt` field written by the new code are ignored by the previous code; the Terms page would return to version 1.0 and should not be rolled back without also telling account holders.
