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

## Follow-up, 9 December 2026, 01:06 to 01:07 UTC: a limit on renders, Terms 1.4, and video switched on

The owner's words: "Add the render limit and switch video on".

| Step | What | Time (UTC) |
| --- | --- | --- |
| Full release | `3f325d4f679122585ef9a380a4fa1193c9de9ffe`, previous `7eaeb35`. Both builds swapped, both services restarted. | 01:06 |
| Switch on | `CONTENT_VIDEO_CLIPS_ENABLED=true` added to the API's settings file and the API restarted. The file as it was is beside it, `.env.before-video-clips-20261209`, owner-only. | 01:07 |

- **The limit (`2ae2389`).** One reel may start twenty renders in any 24 hours (`rendersPerDay` in `reel-edit.ts`). Failed renders are not counted; a repeat of an accepted request is still answered with its render; the twenty-first is refused with 429 and one sentence. It deletes nothing: archived renders still only grow, by at most about 1 GiB a day for one reel rendered without pause. Written here, in the release checkout, and not read by an independent reviewer.
- **Terms 1.4 and the privacy notice (`3f325d4`).** The wording the owner approved on 8 December ("Approve with change"), applied from the kept patch. Section 3 of the Terms is now "Your own Canva, Figma and Google accounts" with a paragraph on video made on a person's own Google key; the privacy notice has the matching paragraph. Both are dated 9 December 2026, the day they went live, where the patch said 8 December.
- **Checks.** Local: both type-checks, lint, frontend 258, operations 9, production build; backend 1,323 passed, 1 skipped and 1 failed in the full run (`business-documents.test.ts`, a record just created answered 404), which passed alone, 13 of 13: the known local flake. Server candidate: 1,323 passed, 2 skipped across 118 files; both builds passed. Release: no pending jobs or active writes; backups authenticated (`pre-carousel-3f325d4f`, `cms-3f325d4f.enc`); routes, `healthz`, `readyz` and the live access checks passed. Receipt: `/home/deploy/private/video-on-3f325d4f/`.
- **After the switch.** The API answered ready two seconds after the restart, its scheduler started with the stills, clips and renders ticks, and its error log is empty. `/terms` shows version 1.4 and the Google heading; `/privacy` is dated 9 December 2026. The API reads its settings file when it starts, the same way the earlier switches reached it.

Not verified: any video screen on the live site as a signed-in person (the connection card, the Clips block, the template panel); typing a key into the connection card; a clip, a template or a render on the live site; a render on the release server's ffmpeg outside the test.

To switch video off without a release: remove the `CONTENT_VIDEO_CLIPS_ENABLED` line from the API's settings file (or restore `.env.before-video-clips-20261209`) and restart the API. Keys already saved stay sealed and unused; takes already made can still be edited and rendered.

## Seen the same night: a draft from the idea inbox that would not start

The owner pressed "Create draft & assign task" on a topic of 6 December at 00:33 UTC, before either release, and "Retry draft" four times after. Each request was accepted and the job failed again within a few minutes. The idea screen shows only "Needs attention"; the job's reason is listed under Settings, Content generation. The reason was not read (it needs a sign-in or a read of the production database). The likeliest, from the code: a topic's evidence must be newer than the freshness window (72 hours by default), and a topic of 6 December is past it, so the worker answers "This topic needs fresh verified evidence. Generate a new topic batch and select a current topic before retrying." Also seen in the log: `GET …/ideas/:id/references` answers 400 for every topic opened. Neither was changed by these releases.


## Follow-up, 10 December 2026, 13:27 UTC: the idea screen says why a draft stopped, and references open on a generated topic

Released as `2f4578f` on the owner's word, over `3f325d4`. Two fixes for what was seen above.

- **Why a draft stopped.** The idea screen's list of drafts now carries the sentence the worker wrote when a draft failed or stopped short, and shows it under "Needs attention" or "Draft ready to finish". It goes only to people who may retry a draft or read the generation settings (the same people the settings page shows it to), and only while the draft is in one of those two states. Everyone else still sees the state alone.
- **References on a generated topic.** `GET` and `POST …/ideas/:ideaId/references` checked the topic's id as a database id and answered 400 for every topic the generator made, whose id is its project, day and place in the batch. The id is now read as plain text of up to 250 characters; who may read or add is checked as before.
- **Checks.** Local: both type-checks, lint, frontend 258, production build; a new backend test for each fix; backend full run 1,325 passed, 1 skipped and 1 failed (`idea-library.test.ts`, a delete of a record just created answered 404, on a route this change does not touch), which passed alone three times: the known local flake. Server candidate: 1,325 passed, 2 skipped across 118 files, none failed; both builds passed. Release: no pending jobs or active writes; backups authenticated (`pre-carousel-2f4578f6`, `cms-2f4578f6.enc`); web and API ready and the live access checks passed. Receipt: `/home/deploy/private/idea-reason-2f4578f6/`.
- **After the release.** The API shut down on request, started again and its scheduler started; `readyz` answers 200; the home page and `/terms` answer 200 from outside; the log since the restart holds no warning but the expected disconnect at shutdown, and no 5xx answer; the error log is empty. The live checkout has no changed tracked file.

Not verified: either fix on the live site as a signed-in person. The reason the owner's draft of 9 December failed has still not been read; the idea screen now shows it beside the topic.

The 9 December 20:45 UTC nightly backup, the first with schema 13, completed and its remote copy was read back and verified.
