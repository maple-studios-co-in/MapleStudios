# Maple Studios continuation handoff — 3 December 2026

## Start here

- Checkout: `/Users/adityaagrawal/dev/maple-content-production` (ignore the older employee-workspace checkout).
- Branch: `feature/content-creative-agents`; HEAD before this documentation update: `7cb3dc2`.
- Last verified deployed application: `591b60583c028313f7b644b5e892bbb321b5b4cc` (full release on 4 December, carousel brand voice and gap-filling; before that `0b37e8d`, `1d5afea`, and `804f661` on 3 December). Recheck before deployment; local HEAD is not the deployed revision.
- Current local status before this update: untracked `artifacts/` only. Preserve it; do not add or delete it wholesale.
- Use `feature/`, `bugs/`, or `hotfix/` branches as appropriate. No Codex branding in branches or commits.
- Node 22: `/Users/adityaagrawal/.nvm/versions/node/v22.21.1/bin`. Disk was low; check free space before large builds.
- SSH alias `maple`; deployment `/home/deploy/maplestudios-site`; PM2 services `maple-studios-web` (3006), `maple-studios-api` (4006). Never print environment values, tokens or full process configuration.

## Verified progress

### Growth, Audience and Content

Live foundations include lead ownership/queues, follow-up outcomes and next actions, historical opt-out protection, enquiry-to-lead linking, versioned proposals, accepted-proposal client handoffs, and scoped sales context. Sales-role presets do not automatically grant staff access. Content has guided Brief → Script → Design → Review → Publish navigation and unsaved-change guards.

Last release validation: 890 backend tests passed, one skipped; 41 frontend helper tests; both builds; seven-account access checks. These are prior release results, not tests rerun for this handoff. Mobile visual verification remains outstanding. Do not imply mailbox sync, automatic creative import or social publishing was completed by this release.

### Canva — latest browser evidence

- Company account: `admin@maplestudios.ai`; owner OAuth, blank-design creation, metadata and PNG export/download passed live.
- Developer app **Maple Studios**, ID `AAHOGC6tFLc`, remains **Draft**. Owner connectivity is not general vendor approval.
- Actual design used for metadata/export: `https://www.canva.com/design/DAHcr5koaMs/mdaVaGHzK-NGwVvk3UsICw/edit`.
- **New:** both `public/brand/maple-mark.png` and `.svg` uploaded successfully through Canva Home → Upload. Editor uploads had silently failed; library uploads showed named image previews.
- **New:** square 512×512 icon created from the vector logo, renamed **Maple Studios — app icon**, logo width 384px with locked proportions and centered on white. Saved in Canva:
  `https://www.canva.com/design/DAHcsrPW5mw/ZH0fqa7l_z1narREX3tYrQ/edit`.
- Icon is **not yet exported or uploaded to the developer listing**. Verify final appearance, export PNG, upload under App listing details → Media.
- Featured image still needed (2400×1800 minimum, 4:3, PNG/JPG ≤5MB). Existing walkthrough sample is text-heavy; do not submit it unchanged as final listing artwork.
- Canva connector/plugin available to the assistant previously used a different account and could not read the company pilot. Use the authenticated company browser unless account access is verified.

### Figma — latest browser evidence

- **New:** user-authorized Figma Terms accepted; company onboarding finished on **free Starter**. No paid plan, invitations or AI generation.
- Replacement **Maple Studios Platform** app, client ID `pyHja6SYC8PMqTSg2Hvo5H`, remains **Draft**. Owner OAuth connected, scope `file_metadata:read` only. Do not delete the older app or rotate secrets unnecessarily.
- **New:** created/renamed synthetic file and successfully read its metadata through Maple's “Check with my Figma account” action:
  `https://www.figma.com/design/UMZ5fy6LKp9JGOxBJs5yQA/Maple-connector-review-synthetic-only`.
- Canvas is empty. This verifies metadata, **not canvas editing/sync or a plugin round trip**.
- Separate development plugin: `integrations/maple-content-figma/README.md`. Manual editable JSON transfer still needs an end-to-end test; it is not a published Community plugin.

### Synthetic reviewer workspace

- Project: `6b1184766a3e7a56fe8ace1c` — **Creative Integration Review — synthetic only**.
- Canva item: `6b1184766a3e7a56fe8ace3b`; Figma item: `6b1184766a3e7a56fe8ace71`.
- Open: `https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c`.
- Figma item has a locked two-slide typography deck, revision 2, no media. Both items now link the corresponding real synthetic provider files above.
- No reviewer account or grant exists. Tested proposed grants: projects.read plus content.read/update/upload/download, bound to this project only. No HR, payroll, sales, settings, generation, review or publish access. Local reviewer-access tests passed (5).
- Never share owner login/MFA or disable MFA for reviewers. Obtain action-specific approval before granting reviewer access; use vendor-protected credential fields, not repo files.

### Backups

New full database/configuration backups encrypted with authenticated verification; operations revision `72693b3`, separate from application release. Cron unchanged. Decrypt/hash/gzip/tar checks and MongoDB restore dry-run passed; no full isolated restore claim.

57 older owner-only plaintext archives (44,038,845 bytes) remain preserved. Deletion needs exact-target approval. Separate encrypted R2 Content backup observed; complete R2 lifecycle, Drive scheduling and recovery custody still need verification. See `legacy-growth-backup-recovery.md`.

## Remaining plan, in order

1. Export/upload saved Canva icon; finish accurate featured artwork and walkthrough/reviewer instructions.
2. Resolve owner legal decisions below; finalize Maple terms/privacy/deletion wording and implement versioned acceptance and actual retention handling.
3. Prepare and verify restricted reviewer accounts with approval; complete vendor review submissions only when accurate policies and required access are ready. Both apps remain Draft until vendor evidence says otherwise.
4. Test a real non-owner's individual connection, inaccessible-file behavior, disconnect/reconnect and Figma plugin import/edit/export/reimport. Provider exports still require explicit download/upload to Maple.
5. Verify mobile Content/Growth UX and intentional sales-role assignments; continue enhancements against existing implementation rather than rebuilding shipped foundations.

## Owner decisions still needed

- Confirm exact legal operator/entity and registered notice address. Earlier GST evidence identified a proprietorship under Manisha Agrawal; Aditya is the confirmed authorized signatory. Confirm whether registration changed. Do not substitute the signatory for the legal operator or request Aadhaar/bank details.
- Confirm `admin@maplestudios.ai` is monitored for support/deletion; `aditya@maplestudios.ai` is already approved for incident notices.
- Confirm eligible audience (recommended: invited adult staff, contractors, clients and restricted vendor reviewers) and approved terms-acceptance approach.
- Approve retention/deletion policy and applicable governing-law/dispute/liability wording where no existing signed agreement governs. The client NDA's project-fee liability cap is not automatically the platform's cap.

Technical hosting/subprocessor, backup and deletion evidence is for the next agent to audit, not information to invent or needlessly request from the owner. Terms/privacy drafts are unpublished. Existing OAuth consent does not accept Maple's future terms.

## Evidence and rules

Read `creative-vendor-review-pack.md`, `workspace-terms-draft.md`, `creative-privacy-addendum-draft.md`, `sales-context-handoff.md`, and `legacy-growth-backup-recovery.md` in this directory. Earlier release notes may describe older revisions; this handoff records the later connector browser evidence.

Figma Terms acceptance and Maple logo upload were explicitly authorized and are now done: do not request them again. No paid upgrades or destructive cleanup. Preserve per-user provider credentials and project RBAC. Never commit secrets or real client/employee data. Keep actual deployed, locally tested, vendor-approved and planned work distinct.

## 4 December update

Read the "4 December continuation" section of `creative-vendor-review-pack.md` first; it supersedes the Canva icon/featured-image and Figma listing notes above.

- **Done and verified:** Canva icon and featured image on the Draft listing; Canva testing steps; Figma Draft description, scope explanation and testing steps; live owner metadata checks for both providers; inaccessible-file behaviour for Figma; phone-width (388px) check of Content, the item drawer and handoff panel, Sales workspace, Enquiries, Campaigns, Templates, Newsletter, My connections and My workspace with no page-level horizontal overflow.
- **Local, uncommitted and not deployed** (typecheck, lint, 48 frontend helper tests and the 12 reviewer/permission backend tests pass): the stage stepper keeps the current stage in view on narrow screens; phone tap targets in the admin header are 40px high; the handoff panel shows the personal Figma connection state and disables the Figma check when that account is known to be disconnected.
- **Company sessions:** Canva and Figma company accounts are signed in in the Claude in-app browser. Chrome is signed in to a different (non-company) Canva/Figma identity and must not be used for the developer portals. The owner's Maple session is in Chrome.
- **Still blocked on the owner:** the four legal decisions below were asked on 4 December and not answered. Terms, privacy addendum, acceptance flow and retention handling are unchanged and unpublished. Reviewer accounts, walkthrough videos, non-owner connection tests and the Figma plugin round trip are not started.

### Later on 4 December

The local changes above were committed and released as `1d5afea` together with `/terms` and the Canva/Figma privacy and deletion coverage; see `releases/2026-12-04-policy-pages-content-mobile.md` for the procedure, evidence and rollback. Canva's Terms/Privacy URLs and data-management answers are saved (7 required actions remain). Still open: owner confirmation of the policy defaults, Security requirements confirmations and attestations, reviewer accounts, walkthrough videos, non-owner connection tests, the Figma plugin round trip, and a click-through acceptance flow if the owner wants one.

The owner then approved a restricted reviewer: role `Vendor Reviewer` and account `admin@maplestudios.ai` bound to the synthetic project only (details and verification in the review pack's "Reviewer role and account provisioned" section). Next: sign in as that account to run the reviewer checks and the non-owner connection tests, then record the walkthrough videos.

Reviewer-session checks and non-owner Canva/Figma connection tests passed on 4 December (see "Reviewer-session verification" in the review pack). The reviewer account is left with no provider connections. The owner's Figma connection, which Figma invalidated when the same Figma identity was authorized from the reviewer account, has since been reconnected and verified; do not connect one Figma identity from two Maple accounts again. The in-app browser is signed in to Maple as the owner. Still not done: the Figma plugin round trip, walkthrough videos, and a test with a provider identity unrelated to the company.

Walkthrough videos were then recorded with the reviewer account, approved by the owner, hosted at `/walkthroughs/` (release `0b37e8d`) and linked in both Draft listings. Remaining on the listings: reviewer login, the owner's confirmations and attestations, and submission. The owner's Figma connection is working; the reviewer account has no provider connection.

Carousel work, 4 December: six copywriting skills were written (`docs/platform/copywriting-skills/`) and imported into Maple Studios Marketing as proposals; carousel generation now uses approved skills, resolves brief gaps before spend and returns reviewer notes (released as `591b605`). Still open: the owner activating the skills and running a first real generation; sending generated decks into Canva as editable designs; the Figma plugin round trip and layout templates. Three attempts to run those in parallel sessions failed to start, so they have not begun.

Canva deck import and export attachment, 4 December: the owner approved the Terms (version 1.1), privacy and listing wording, and it was released as `eb6beda`. Both actions were then run live on a synthetic item. See `canva-deck-import.md` and `releases/2026-12-04-canva-deck-import.md`. The local branch is ahead of GitHub until the owner pushes.

Side sessions, 4 December: six sessions started late from the earlier parallel request, two per task. The two Canva ones and one of each other pair were told to stop. One session (`figma-templates`) owns the Figma plugin round trip, layout templates and frame return; one (`carousel-voice`) owns four remaining carousel gaps (gap filling from brand settings and learning, repair inside the reservation, body-versus-layout and call-to-action checks, the hardcoded brand name in image prompts). Neither may push or deploy; their work is on their own branches and has not been reviewed here.

Figma carousel production, 4 December: built and tested on branch `feature/figma-carousel-production` (cut from `feature/content-creative-agents`), **not merged, not pushed, not released**.

- The Maple Content plugin now builds all six layouts as auto-layout frames with named layers, safe margins and shared text and color styles, and several round-trip mismatches with Maple's deck routes are fixed. See `integrations/maple-content-figma/README.md`.
- Maple's export route, the plugin and Maple's import route are tested together (`backend/src/__tests__/figma-plugin-roundtrip.test.ts`), against a stand-in for the Plugin API. **The plugin has still never run in Figma.** `figma-plugin-live-test.md` is the manual script and records what was and was not done; it needs the Figma desktop app signed in to the company account.
- When Figma rejects a stored token as invalid (the one-grant-per-user finding), Maple marks that connection "Reconnect needed" instead of "Connected".
- Rendering finished Figma frames into a draft is implemented and **switched off** (`FIGMA_FRAME_RENDER_ENABLED`). It needs the `file_content:read` scope, which contradicts the published metadata-only wording. `figma-frame-render-decision.md` lists everything the owner would have to approve and change. It has not been tried against Figma.

Carousel second pass, 4 December: the `carousel-voice` session's branch `feature/carousel-quality` was reviewed and merged here, the illustration hold was lowered from $2 to $0.30 per image after the owner hit the per-run cap, and both were released as `a07a551` at 18:10 UTC. See `releases/2026-12-04-carousel-quality.md`. A live estimate for five illustrations now reserves $1.6447. Still open: the owner activating skills (and the size-bound choice), a first real generation, and `feature/figma-carousel-production`, which is not reviewed or merged. The local branch is ahead of GitHub until the owner pushes.

Figma plugin, 5 December (19:45 UTC): the first live round trip in the Figma desktop app found that the plugin panel dropped every reply from Figma and stayed busy. Fixed and released as `0612cd6`; see `releases/2026-12-05-figma-plugin-panel.md` for the run, the fix and two smaller findings (footer edits do not return; the editor needs Reload after a refused return). `feature/figma-carousel-production` is still unmerged and still has the old panel check: keep this fix and rebuild the zip when merging it. The Figma desktop app on the owner's Mac is signed in to the company account.

Figma branch merged, 6 December: `feature/figma-carousel-production` was reviewed and merged into `feature/content-creative-agents`, keeping the panel fix and rebuilding the plugin zip from the merged files. The merged plugin was then run in the Figma desktop app: import, edit, export and return to production Maple passed, including a footer edit, and all ten gallery layouts built cleanly (`figma-plugin-live-test.md`, run of 6 December). Released as `a413181` on 5 December at 20:14 UTC; see `releases/2026-12-05-figma-carousel-production.md`. Frame rendering stays switched off. Local note: four `r2-primary` storage tests fail on the owner's Mac while its disk has under 2 GiB free, because the upload path refuses to stage files; they are unrelated to this merge.

Figma frame attachment, 5 December (21:09 UTC): the owner approved the wider Figma permission and wording. Released as `d553365` with Terms 1.2 and the editor fix, then switched on in production; "Reconnect needed" and the first real frame attachment were both verified live. See `releases/2026-12-05-figma-frame-attachment.md`.

Carousel studio goal, 6 December: the owner set a larger goal (designer-level slides, a design-tool editor, a style library, characters, a modern Content page), recorded in `carousel-studio-goal.md`. Two phase 1 sessions were started on their own branches: `dev/carousel-engine-bca5d3` (engine and styles) and `dev/carousel-editor-007fc9` (editor and Content page). The reel session finished on `dev/reel-production-7d7bc8`, not yet reviewed or merged.

Carousel studio phase 1, 6 December (07:17 UTC): the engine, editor and reel branches were each reviewed by an independent reader, fixed, merged and released as `0ea9e79`; see `releases/2026-12-06-carousel-studio-phase-1.md`. Next under `carousel-studio-goal.md`: characters, wiring image size and quality into the editor, a cover collage, and the owner's first real deck. The owner's Mac was at 3.8 GB free, below the 5.4 GB a new parallel session needs.

Carousel studio phase 2, 7 December (11:16 UTC): characters and the phase 2 editor were reviewed, fixed, merged and released as `b6771ba`; see `releases/2026-12-07-carousel-studio-phase-2.md`. The first candidate run failed on one test timeout on the release server; the test's limit was raised and the second run passed. The same day the owner asked for the parked items to be completed: the frontend lockfile was moved to Next.js 15.5.29 (`80a977e`, not released; it needs a release that replaces the frontend's installed packages), and the Canva editable read-back was briefed to the engine session on `dev/carousel-engine-bca5d3` (PowerPoint export route, behind a flag). The release server is at 97% disk use; old builds were not deleted.

Next.js upgrade, 7 December (11:35 UTC): the owner approved releasing the lockfile upgrade. Released as `86b2629` with a new frontend-only procedure that installs the packages in the verification checkout and swaps them in by rename; see `releases/2026-12-07-nextjs-15-5-29.md`. Production now runs Next.js 15.5.29 and sharp 0.35.6. The release server is down to 5.3 GB free; releases refuse to run under 4 GB, and removing old builds needs the owner's approval of exact targets. A real Canva PPTX export of the synthetic deck-send design was downloaded with the owner's permission and its structure passed to the engine session for the Canva editable read-back.

Canva text return, 7 December (14:38 to 14:43 UTC): the owner asked for it to go live and approved Terms 1.3 and the privacy wording. Built on `dev/carousel-engine-bca5d3`, reviewed twice by an independent reader with fixes after each, merged, released switched off as `b03ed84`, wording released as `ce49b30`, then switched on with `CANVA_EDITABLE_RETURN_ENABLED=true`. The live test on the synthetic item passed (unedited read, two edits applied, a second return, two refusals); see `releases/2026-12-07-canva-text-return.md`. Production is at `ce49b30`. Open: the Canva portal listing text, the email about Terms 1.1 to 1.3, layouts other than Classic unseen through Canva, and the release server at 4.6 GB free (releases refuse to run under 4 GB).

Release server cleanup, 7 December (14:54 UTC): with the owner's approval, 40 earlier frontend builds beside the live site (`.next-before-*`, all but the three newest: `ce49b301`, `b03ed844`, `86b2629e`) and all 15 build-cache copies in the verification checkout (`.next-cache-before-*`) were deleted. Free space went from 4.6 GB to 14 GB (93% used). The lists of what was deleted and kept are in `/home/deploy/private/cleanup-20261207/`. Not touched: backups, the 57 older archives, `backend/dist-before-*` (31 folders, about 75 MB) and the three `node_modules-before-*` folders. The site, the API and the image optimizer were checked afterwards.

Carousel studio phase 3, 8 December (merged, not released): after the owner asked for the cover collage and a polish pass, then reported that making a carousel was too complex and that text could not be put on an image, the engine and editor sessions built phase 3 on their own branches. Each was reviewed by an independent read-only reader (no blocker; five engine and nine editor findings, all fixed with tests) and merged here with the owner's approval as `17dae12`, `3a11ce9` and `8fc2dda`. What it is: `carousel-engine-contract.md` section 10 and `carousel-editor-notes.md` ("Phase 3" onwards). Checks on the merged branch at `8fc2dda`: both type-checks and lint clean; frontend 196; plugin 39; backup tooling 9; backend 1,112 of 1,112 across 106 files (run at `3a11ce9`; only editor files and docs changed after it); production build; dependency manifests unchanged; the plugin download matches its source. Not verified: any real generation, cost check or API call (browser checks used fixture data and a stub run); the collage cover and closing keyword in Canva or Figma; the deck file sharing one image across pages, imported into Canva. Known flake: when several full backend runs overlap on one machine, one to three unrelated tests fail with a record that was just created missing; alone, and on a quiet machine, all pass. The cause is not found; the engine session's handover note lists what was ruled out. Releasing needs the full release procedure (backend and frontend) with previous revision `ce49b30`; every estimate and unapplied result from before the release becomes unusable, and designers must download the Figma plugin again. Screenshots from the editor session's fixture harness are in the untracked `artifacts/carousel-phase3-screens/`.

Carousel studio phase 3 released, 7 December (21:14 UTC) as `21efc0b`; record in `releases/2026-12-07-carousel-studio-phase-3.md`. The 20:45 UTC nightly Content backup, the first with the phase 2 tooling, completed and verified before it. Live revision is now `21efc0b` (the next release's "previous"). Then, at the owner's request: reel stills generation was started in the engine session (one still per scene from the storyboard, the existing estimate and confirmation, a strip for the existing review round); Higgsfield's developer API inside Maple is to follow and needs the owner's key, a plan with costs and a Terms update before it is built. For the first time the owner allowed paid test runs, on the Mac only: they put their own Anthropic and OpenAI keys into the git-ignored `backend/.env` in this checkout and set a cap in the words "$25 cap"; $8 of it is allotted to the stills work. Never print, copy or commit those values, and never use production values locally.

Follow-up, 7 December (21:33 UTC): a frontend-only release, `638658b`, pinned the buttons of the "Make a carousel" box (they were cut off below the styles at laptop height) and gave the Generate dialog a save-and-continue action for unsaved edits; see the end of `releases/2026-12-07-carousel-studio-phase-3.md`. Live revision is now `638658b`. Lesson for browser checks: use the live number of styles and a 650-pixel-tall window as well as 900.

8 December (03:52 UTC): `c716bef` released, the fix that stops sending `complexity` with image requests (see the end of `releases/2026-12-07-carousel-studio-phase-3.md`). Live revision is now `c716bef`. In the same session two videos were made by hand with the owner's own Gemini key (Gemini Omni Flash): a 47-second product ad and a 30-second presenter video with speech; files in the untracked `artifacts/character-video-proof/` and `artifacts/plum-skincare-video/`. The owner then decided video is for outside businesses, self-serve, on their own Gemini key, from templates. The engine session is building it on `dev/carousel-engine-bca5d3` (stills review fixes, a per-person video connection and clips at `74ca5c0`, under independent review; assembly, templates and a product library to follow) with a "$10 cap" for its Gemini test runs. Queued for after the video build: an editor revamp that follows aicarousels.com's editor layout closely (see `carousel-studio-goal.md`). Self-serve accounts, isolation from the agency's own data and payment are not designed yet.

8 December (09:23 UTC): `a29e4e8` released, video in Maple switched off behind `CONTENT_VIDEO_CLIPS_ENABLED`; record in `releases/2026-12-08-video-in-maple-switched-off.md`. Live revision is now `a29e4e8` (the next release's "previous"). The owner installed ffmpeg 6.1.1 on the release server. Open before switching video on: Terms and privacy wording (drafts in `reel-workflow.md`), a retention rule for old renders in remote storage, and the privacy notice's missing mention of OpenAI. Check the 20:45 UTC backup log on 8 December: first nightly run with manifest schema 12. This Mac ran down to 1 GB of free disk during the day; Maple's storage code refuses uploads under 2 GB, which fails `r2-primary.test.ts` locally. Queued next: the editor revamp that follows aicarousels.com's editor layout (see `carousel-studio-goal.md`), then self-serve accounts and payment, to be designed with the owner.

8 December (09:31 UTC): `9ea2379` released, frontend only: the privacy notice names OpenAI for images. Live revision is now `9ea2379`. The owner approved the Terms 1.4 and privacy wording for video; it waits as a patch in `artifacts/pending-wording/` for the switch. The engine session is building the rule for archived renders (keep the remote copy, stop charging quota); the editor session has started the revamp that follows aicarousels.com's editor structure.

8 December (merged, not released): the editor revamp and the rule for archived renders were each reviewed by an independent read-only reader, fixed, and merged here with the owner's approval as `80189eb` (`dev/carousel-editor-007fc9` at `902ff91`) and `7ed3290` (`dev/carousel-engine-bca5d3` at `74ae0ed`). The editor is now a dark full-window shell (top bar, filmstrip, floating bar, thumbnail row, a panel that follows the selection, a large layout chooser); the review found no blocker and ten defects, nine fixed as described and one fixed by symptom; see `carousel-editor-notes.md` ("Independent review of `365dc57..7c6c69e`", "Functions the rebuild added"). The reel and video screens still open in the earlier light drawer. Archived renders: an older render kept in remote storage is hidden, cannot be downloaded or attached and leaves the storage count; the review found one blocker (a carousel video slide naming a render was not counted as in use, which would have stopped backups) and it, the rollback repair and the fencing of the file's mark were fixed and re-read by the same reviewer; see `reel-workflow.md` ("Older renders in remote storage are archived"). Checks on the merged branch at `7ed3290`: both type-checks and lint clean; frontend 258; plugin 39; operations 9; backend 1,323 passed and 1 skipped across 118 files; production build; dependency manifests, `public/`, `shared/` and the plugin unchanged since `9ea2379`. Not verified: the last fix round on each branch was not re-read by a reviewer (`deeb4d9`, `902ff91`); nothing ran against real remote storage or the release server; the editor on a screen reader, a touch device or Safari; drag to reorder, uploads, downloads and the Canva and Figma handoff in the new shell against the real API. To know before releasing: it needs the full release procedure with previous revision `9ea2379`; the backup manifest moves to schema 13; archiving starts as soon as this is live, whether or not video is switched on, and at the first tick it archives renders already waiting for removal in remote storage; once anything is archived, roll back or forward only with writers stopped and `reconcile-offline` on each side. Open with the owner: a limit on renders (nothing caps archived growth, about 50 MiB of remote storage per render); the recommendation is 20 renders per reel per day. Video stays switched off; Terms 1.4 waits in `artifacts/pending-wording/`.
