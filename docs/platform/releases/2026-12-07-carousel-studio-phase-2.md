# Carousel studio phase 2: characters, image size and quality in the editor, editor polish

Deployed 7 December 2026, 11:16 UTC at `b6771ba405cca0e8e80a63663527e7ea1f4f2f73`, from `feature/content-creative-agents`. Previous live revision: `0ea9e794eaeeb6ef03845ce2fe9d40e2bc93ed09`. Full release: both builds swapped, both services restarted. No dependency change and no data migration. The release script's allowed paths were widened to include `operations/content/`.

This is phase 2 of the goal in `docs/platform/carousel-studio-goal.md`. It merges `dev/carousel-engine-bca5d3` (characters) and `dev/carousel-editor-007fc9` (editor), each reviewed independently and fixed before release.

## Changes

- **Characters.** An owner can create an invented figure for a project in Creative settings, generate candidate reference images after an estimate and confirmation, approve them, and retire the character later. An approved character can be chosen for a run; its reference images are sent with every illustration so the figure stays recognisable. A character can never be a real person, a public figure or an existing character; the rules and what they cannot catch are in `carousel-engine-contract.md`. The screen is shown to owners for the Maple Studios Marketing project only, as generation is.
- **Image size and quality in the editor.** The Generate dialog and the single-image action offer square or portrait and low, medium or high, and the estimate shows the hold for each illustration and in total.
- **Editing on the canvas** for the spec line and the button on the newer layouts; the canvas says when a layout's body is edited in the inspector instead.
- **Editor polish.** Guidance on full-bleed layouts with no image, a first-run state for a carousel with no saved slides, and 40-pixel tap targets at phone width in the item view, the studio dialogs and the Content page.
- **Backup and recovery tooling** (`operations/content/`) now authenticates the three character collections (manifest schema 9), keeps paid reference images through offline cleanup, and marks a restored queued or running reference sheet as uncertain so it cannot spend again.

## Reviews before release

Two independent read-only reviews. Blockers found and fixed before merge: the backup and recovery tooling did not know about characters (verification would fail, cleanup would delete paid images, a restored queued sheet would spend again); the editor's keyboard shortcuts and dialogs ignored the item-level lock. The never-a-real-person rules were tightened (names, likeness phrasing, run text beside a character), and the characters screen no longer generates from an unsaved description.

## Verification

- Local, on the merged code (`fc54da8`): type-checks and lint clean; frontend 159; plugin 34; backup tooling 9; backend 1,051 of 1,051 across 101 files; production build; dependency manifests unchanged.
- Server candidate, first attempt at `fc54da8`: 1,049 passed, 1 skipped and 1 failed. The failure was a timeout at the default 30 seconds in one characters test that moves 5 MiB and 8 MiB images through storage (about 8 seconds alone on a laptop). Nothing was released. The test was given a 180-second limit in `b6771ba`; no product code changed. The failed log is kept in `attempt-fc54da8/`.
- Server candidate, second attempt at `b6771ba`: 1,050 passed and 1 skipped across 101 files; both builds passed; dependency manifests identical.
- Release: backups taken and authenticated (`pre-carousel-b6771ba4`, `cms-b6771ba4.enc`); 17 web routes, `healthz`, `readyz` and the five live checks passed; both services online.
- Public HTTPS: `/`, `/admin/content`, `/terms`, `/privacy`, `/admin/content/settings` and the plugin download returned 200. Frame attachment is still switched on.
- Live, as owner:
  - Creative settings for Maple Studios Marketing showed the Characters section with its rules and the new-character form; the character list call returned an empty list. No character was created, because creating one records the owner's own confirmation that the figure is invented.
  - A Marketing carousel item opened in the workspace. The Generate dialog showed illustration size (square, portrait), quality (low, medium, high) and the character picker with "No approved characters in this project yet".
  - Estimates for five slides and two illustrations on a Marketing item with free slides: portrait and medium held $0.575 for each illustration, $1.15 in total, with a reservation of $1.308422; square and low held $0.30 each, $0.60 in total, with a reservation of $0.758412. On an item whose slides all carry images the estimate was refused with "There are not enough empty, unprotected slides for new illustrations". Nothing was generated or reserved.
  - At 375 pixels wide the item view and Generate dialog had no sideways scroll. Three controls are still under 40 pixels: the "Edit the footer on the canvas" text link, one 16-pixel button and a checkbox.

Not verified: any real generation (a character's reference images, a run with a character, portrait or higher-quality illustrations); creating, approving or retiring a character on the live site; in-place editing of the spec line and button by hand; the first-run state on a live item; a person other than the owner; and the new backup format in a real nightly run. The first nightly backup with the new tooling is the 20:45 UTC run on 7 December; check its log the next morning.

## State to be aware of

- Every estimate and generated-but-unapplied result from before this release is unusable.
- The never-a-real-person rule is a filter. It cannot catch a person who is not on its list, a description with no name, a non-Latin script or a private individual. The owner's recorded confirmation is the real control.
- Budget holds for the current image models, including the holds for reference images, are still unproven by a real run.
- `feature/content-creative-agents` is one commit ahead of production: `80a977e` moves the frontend lockfile to Next.js 15.5.29 (see below). It is not released.
- The release server is at 97% disk use with 6.6 GB free; the release script needs 4 GB. Forty earlier frontend builds kept beside the live site take 4.2 GB and twelve build-cache copies in the verification checkout take 3.9 GB. Nothing was deleted.

## Next.js 15.5.29 (committed, not released)

`80a977e` refreshes `package-lock.json` only: Next.js 15.5.22 to 15.5.29, sharp 0.34.5 to 0.35.6, nanoid 3.3.20, source-map-js 1.3.0. It closes the open critical and high advisories on Next.js's image optimizer and Server Actions and on sharp's bundled image libraries. Checked locally on the built site: type-check, lint, 159 frontend tests, production build, and the image optimizer resizing a JPEG to WebP and JPEG and a WebP to WebP. Next.js still pins its own postcss 8.4.31, used at build time only. Releasing it needs a different procedure from the one above, because the frontend's installed packages on the server have to be replaced while the site is stopped.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/carousel-characters-b6771ba4/`. Bundle, scripts and logs: `/home/deploy/private/carousel-characters-release/`. Previous builds: `.next-before-b6771ba4` and `backend/dist-before-b6771ba4`. Rolling back means stopping both services, restoring those two directories, checking out `0ea9e79` and restarting. A backup taken after this release has manifest schema 9, which the previous tooling refuses to verify; and once characters exist the previous tooling would treat their images as unattached. Roll back only before characters exist, or keep using this release's `operations/content/` for backup and recovery.
