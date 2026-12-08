# Video in Maple, released switched off: reel stills, clips on a person's own key, assembly, music, templates, product library

Deployed 8 December 2026, 09:23 UTC at `a29e4e828ca7b9c4053e5d852c22cd38c0f5799a`, from `feature/content-creative-agents`. Previous live revision: `c716bef8479beb0999ceeaae04e92f051fc568cb`. Full release: both builds swapped, both services restarted. No dependency change and no data migration. Approved by the owner in session ("Yes, merge it", "Yes, release it").

It merges `dev/carousel-engine-bca5d3` at `3a5e4bb`. The detail is in `reel-workflow.md` and `carousel-engine-contract.md`.

## Why

On 8 December two videos were made by hand with the owner's own Gemini key (Gemini Omni Flash): a 47-second, 32-cut product ad ($9.54 with exploration) and a 30-second presenter video with speech ($3.65). The owner then decided that video in Maple is for outside businesses, self-serve, each on their own Gemini API key, from templates, and as cheap as possible. This release is the ad maker inside Maple for the owner's team first. Self-serve accounts, isolation from the agency's own data and payment are not designed yet.

## What is in it

- **Stills for a reel**, generated from the saved storyboard, one per scene, through the existing paid image path (estimate, confirmation, holds, caps), with product reference images from the item's own uploads and a strip for the existing review round. Not behind the new switch: they use the image provider Maple already uses.
- **Behind `CONTENT_VIDEO_CLIPS_ENABLED` (unset in production, so off):** a person's own Gemini API key, stored encrypted and usable only by that person; clips per scene with takes, talking takes extended in one voice, a transcript check; two built-in templates ("Product ad, fast cuts to music", "Presenter talks about the product"). With the switch off nothing is sent to Google and those screens are hidden.
- **A per-project product library** (photos, logo, reusable product clips) and **assembly**: a saved edit rendered on the server by ffmpeg into an MP4, with text drawn by Maple, a person's own MP3 or M4A after a recorded rights tick, and cuts snapped to a steady beat on request.
- **Backup tooling:** manifest schema 12.

## Reviews before release

Four independent read-only reviews of the engine branch on 8 December: stills (no blocker, twelve findings), clips and the connection (no blocker with one scheduler process, fourteen findings), assembly and music (two blockers: a backup taken mid-request could not be verified, and a cut followed by a dissolve failed to render), and the fixes with templates and the library (one blocker: a template copied files outside the write gate). Every finding was fixed with tests or decided and written down. The last round of fixes (`a94c9f1` to `3a5e4bb`) was not re-read by a reviewer.

## Verification

- Local, on the merged branch at `a29e4e8`: both type-checks and lint clean; frontend 230; plugin 39; backup tooling 9; production build; dependency manifests unchanged. Backend 1,306 passed, 1 skipped and 2 failed in the full run (`idea-library.test.ts`, `whatsapp.test.ts`); both files passed alone, 20 of 20. Different unrelated tests have failed in each full local run that day and none on the server.
- Server candidate: 1,307 backend tests passed and 2 skipped across 118 files; both builds passed. The built candidate's capability check reported ffmpeg 6.1.1 at `/usr/bin/ffmpeg` as available with dissolves. By count, the real-render test ran and passed on that ffmpeg; the log does not name the skipped tests.
- Release: backups taken and authenticated (`pre-carousel-a29e4e82`, `cms-a29e4e82.enc`); routes, `healthz`, `readyz` and the live access checks passed; both services online.
- After release: eight public pages and the plugin download return 200; the new video connection route answers 401 without a sign-in; the API error log is empty; `CONTENT_VIDEO_CLIPS_ENABLED` is not set; the two existing feature switches are unchanged.
- Live, as owner: the Content page loaded; a reel in Maple Studios Marketing showed its storyboard with no Clips block, no Gemini connection and no template panel. That reel has no saved scenes, so the stills block was not seen.
- Real provider calls so far, all local with the owner's own keys: eleven stills ($0.17 of an $8 allotment) and three clips through Maple's own code ($0.84 of a $10 cap), each clip's estimate within a fifth of one per cent of the charge.

Not verified: a stills run on the live site; any clip, template or render on the live site (the switch is off); a full video from a template with a real provider; signing in and typing a key into the connection card; a render on the server outside the test; the first nightly backup with schema 12 (20:45 UTC on 8 December).

## The release server

The owner installed Ubuntu's `ffmpeg 7:6.1.1-3ubuntu5` on 8 December (libx264, aac, xfade and the readers Maple needs are present). Maple installs nothing itself. Free disk after the release: 12 GB (95% used).

## Before video is switched on

1. The owner's approval of Terms and privacy wording: drafts are in `reel-workflow.md` under "What needs a Terms and privacy update". Google receives a person's prompts, reference images and, for a talking take, the finished clip, on that person's own key.
2. A rule for old renders in remote storage. Production is R2-primary; a render whose file has a remote recovery copy is not deleted when it drops off the newest three, because retained backups may reference it. Until a rule exists such renders stay on quota.
3. The privacy notice names only Anthropic as an AI provider, while images already go to OpenAI. To correct whatever happens with video.
4. To switch on: set `CONTENT_VIDEO_CLIPS_ENABLED=true` in the API environment and restart the API.

## Evidence and rollback

Receipt: `/home/deploy/private/video-a29e4e82/`. Bundle, scripts and logs: `/home/deploy/private/video-release/`. Previous builds: `.next-before-a29e4e82` and `backend/dist-before-a29e4e82`. Rolling back means stopping both services, restoring those two directories, checking out `c716bef` and restarting. A backup taken by this release has manifest schema 12, which the previous release's tooling (schema 9) refuses: keep this release's `operations/content` for backups and restores after a rollback, or restore from a backup taken before 09:23 UTC on 8 December.

## Follow-up release, 09:31 UTC: the privacy notice names OpenAI for images

Deployed at `9ea23796009863e9b9289736566a34eb857542be` (frontend only; previous `a29e4e8`; the API was not restarted). Wording approved by the owner in session.

The notice said prompts and references go to "the configured AI provider, currently Anthropic", while illustrations, character reference images and reel stills go to OpenAI. It now names Anthropic for writing and OpenAI for images, says that chosen reference images travel with an image request, and is dated 8 December 2026. The Terms are unchanged at version 1.3.

Checked: type-check and lint locally; on the server the frontend tests and the production build; routes and both access checks; the new sentence and date read from the served page over public HTTPS; pages return 200 and all three services are online.

Also approved the same day and not yet applied: Terms 1.4 and the privacy paragraph for video clips on a person's own Google key, with "Maple gives no other user, owners included, a way to use or see it" in place of the draft's stronger wording. They are saved as a patch in the untracked `artifacts/pending-wording/terms-1-4-video-clips.patch` and go out together with `CONTENT_VIDEO_CLIPS_ENABLED`, after the rule for archived renders is built.

Receipt: `/home/deploy/private/privacy-openai-9ea23796/`. Scripts and logs: `/home/deploy/private/privacy-openai-release/`. Rollback: restore `.next-before-9ea23796` and check out `a29e4e8`.

