# The rebuilt carousel editor, and older renders archived off the storage count

Deployed 9 December 2026, 00:41 UTC at `7eaeb356b305653f8604cdced0843dcc32f48e8d`, from `feature/content-creative-agents`. Previous live revision: `9ea23796009863e9b9289736566a34eb857542be`. Full release: both builds swapped, both services restarted. No dependency change and no data migration. Approved by the owner in session ("Yes, merge both", "Yes, release it").

It merges `dev/carousel-editor-007fc9` at `902ff91` (as `80189eb`) and `dev/carousel-engine-bca5d3` at `74ae0ed` (as `7ed3290`). The detail is in `carousel-editor-notes.md` and `reel-workflow.md` ("Older renders in remote storage are archived").

## Why

On 8 December the owner asked for the editor to be rebuilt again to follow the editor of aicarousels.com closely ("lets follow the exact editor look"), to start once the video build was done. The agreed line: follow its layout, proportions, density and behaviour; Maple's own artwork, icons, wording and brand styling stay.

Separately, video could not be switched on while renders that drop off the newest three stayed on the storage count for ever. Production keeps files in remote storage, and such a render is not deleted because retained backups may reference it. The owner's decision: keep the remote copy and stop counting it.

## What is in it

- **The editor as a full-window shell.** Dark by default with a light switch; one top bar (title menu, steps, undo and redo, preview, platform, one split Save/Export button); a filmstrip of slides edited in place; a floating bar that follows the selection; a thumbnail row; a right panel in three levels (carousel, slide, element); a large layout chooser with search and sections. The way forward is pinned on every screen at laptop height.
- **Functions the rebuild added,** all local, undoable edits with no request behind them: colours, type and footer line for every slide; "use this look on every slide"; a capitals switch for headings; a footer eye; swap of background and text; a preview dialog; an overview grid; layout favourites; sample words and filters in the chooser.
- **Not in the new shell:** the reel and video screens, which still open in the earlier light drawer.
- **Archived renders.** A render of a reel edit that drops off the newest three and whose file is in remote storage is archived: hidden, not downloadable, not attachable, and off the storage count. The remote original and its recovery copy stay (about 50 MiB per render). A file named anywhere (a draft, a review version, a publication, a deck slide or kept version, a job result, a template, stills, takes, another render, an edit) is in use and is not archived; the application and the backup tooling check the same places, and a test requires them to agree in 24 places.
- **At the first tick after this release** the API archives renders that were already waiting for removal in remote storage, and repeats that pass every ten minutes.
- **Not behind the video switch.** An edit of uploaded images and a track renders with `CONTENT_VIDEO_CLIPS_ENABLED` unset, so archiving is live now.
- **Two template follow-ups:** no generated still for a template's end card, and a product's photos travel only with shots that show the product.
- **Backup tooling:** manifest schema 13. Tooling from before this release cannot read it.

## Reviews before release

- **Editor** (`365dc57..7c6c69e`): one independent read-only review. No blocker; no role can do more than before, export never runs with unsaved edits, the cost and confirmation rules are unchanged. Ten defects (dark surface, keyboard, narrow layouts, a selection that outlived its slot) and fourteen smaller points. Nine defects held as described and were fixed; the tenth's stated cause did not hold in the browser but its symptom (a faint menu highlight) did and was fixed. A later look at the phone screenshot found a selected slide drawn over the floating bar; fixed in `902ff91`.
- **Archived renders** (`9ea2379..51dbdd5`): one independent read-only review, then a re-read of the fix by the same reviewer. One blocker: a carousel video slide naming a render's file was not counted as in use, so the file could be archived while in use and every backup would then refuse to run. Also: rolling the application back alone left archived renders in a state the new code refused; the mark on a file's record was not fenced by its note's random value; the hold on a file being attached used the application's clock. All fixed in `35cbdf2`. The re-read found the fixes sound and four small items, fixed in `deeb4d9`.
- **Not re-read by a reviewer:** `deeb4d9` and `902ff91`.

## Verification

- Local, on the merged branch at `7ed3290` (docs only changed after it): both type-checks and lint clean; frontend 258; plugin 39; operations 9; backend 1,323 passed and 1 skipped across 118 files, none failed; production build; dependency manifests, `public/`, `shared/` and the plugin unchanged since the previous release.
- Server candidate: 1,322 backend tests passed and 2 skipped across 118 files; both builds passed.
- Release: before the swap there were no pending jobs, no active writes and no reservations; backups taken and authenticated (`pre-carousel-7eaeb356`, `cms-7eaeb356.enc`), with the tooling of the previous release; routes, `healthz`, `readyz` and the live access checks passed; both services online. Receipt: `/home/deploy/private/editor-archive-7eaeb356/`.
- After release: the home page, `/admin/content`, `/terms` and `/privacy` return 200; `healthz` and `readyz` return 200; the API's error log was not written to in the minutes after the restart.
- The nightly Content backup of 8 December, 20:45 UTC, the first with manifest schema 12, completed and its remote copy was read back and verified.

Not verified:

- The new editor on the live site as a signed-in person. The owner's browser session had ended and signing in is the owner's to do.
- The editor against the real API: drag to reorder, uploads, downloads, the Canva and Figma handoff, restoring a version. Browser checks used fixture data.
- The editor with a screen reader, on a touch device or in Safari.
- Archiving against real remote storage: no render has been archived on the live site in front of anyone, and whether the first tick found any waiting render was not looked at (it needs a read of the production database).
- The first nightly backup with manifest schema 13 (20:45 UTC on 9 December).

## Known limits

- **Nothing caps archived growth.** Archived bytes are off the storage count and nothing deletes them; a render adds about 50 MiB of remote objects. A limit on renders is the owner's decision; the recommendation is 20 renders per reel per day, about ten lines, before video is switched on.
- **The ten-minute hold leans on time.** A save that takes longer than ten minutes between naming a file and writing could leave it attached and archived; inspection then refuses, so it is visible.
- **Rolling back.** Once anything is archived, roll back or forward only with writers stopped and `reconcile-offline` run on each side. A backup taken after this release needs this release's tooling.
- **A generation job's result** keeps a slide's video in use for as long as the job's record exists, so that file is never archived and stays counted.
- Whether estimates and unapplied results made before the release stay usable was not checked.

## Still switched off

Video generation (`CONTENT_VIDEO_CLIPS_ENABLED` is not set). The owner-approved Terms 1.4 and privacy wording wait as a patch in the untracked `artifacts/pending-wording/`; releasing that wording and setting the switch need the owner's go-ahead.

## The release server

Free disk after the release: 11 GB (95% used).
