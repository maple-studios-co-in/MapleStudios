# Reel storyboard, production record and template export

Each Reel content item has a separate saved storyboard for each existing delivery channel. The Design step can create scenes from the channel's saved script, or start with a blank scene. The deterministic script splitter does not call a model. Review the narration, set short on-screen copy, add visual direction, and adjust durations before saving.

The storyboard supports 1–20 scenes, 0.5–30 seconds each, up to 180 seconds total. Each scene stores text and timing, and can also carry a beat, shots, a starting voiceover word and on-screen claims (see "Production record" below). Visual direction is a production note; it is not interpreted as code or converted into generated footage. Saving uses the current item revision and current project/item permissions, rejects publication locks and archived projects/items, reopens review when necessary, and preserves publication history. The ten previous storyboard versions are retained; restore reads the saved server version and creates a new revision. A source-change notice appears when the channel script differs from the script used for the saved storyboard.

Exports use the saved storyboard and require content download permission:

- Production JSON includes exact cumulative scene times, copy, visual direction, caption cues and limitations, and the production record described below. It contains no revision history or actor IDs.
- SRT contains one approximate cue per narrated scene, using the edited duration. It is not forced alignment; check it against recorded narration.
- Silent template MP4 is a local browser recording of the fixed Maple text-card canvas at 1080×1920. The same drawing code powers the preview. Every scene needs on-screen text. It includes no speech, music, external media or generated footage. Recording is available only when the browser reports MP4 encoding support; otherwise the UI offers the production package and SRT. A successful capability check does not guarantee that every device can encode the requested resolution.

MP4 export runs in real time, takes the reel's duration, and is bounded to 180 seconds, 100 MiB and a duration-plus-15-second timeout. It stops on cancellation, tab hiding, encoder failure or unmount and releases media tracks, animation frames and event listeners. The browser download is not automatically uploaded, approved, scheduled or published. Review the result and upload the final MP4 through the existing channel asset flow.

No new dependencies, server render queue, GPU service, ComfyUI instance, paid generation call or executable model output is involved in the template MP4. (Stills can be generated with a paid image model since December 2026; see "Stills generated from the storyboard" below.) A future server fallback would need a single bounded worker, private temporary files, fixed FFmpeg arguments with no shell interpolation or remote inputs, resource/timeout limits, cleanup, and item revision/permission checks before attaching a completed asset. That fallback is not implemented here.

## Production record for reels rendered outside Maple

Reels are built, rendered and mixed in the owner's separate Reels Studio project (Remotion, GSAP, Blender, Manim, ffmpeg). Maple does not run any of that. Since December 2026 Maple holds the plan that goes into that pipeline, the review that happens before a full render, and the record of what was used. All of it is per content item and per delivery channel, like the storyboard.

### What a maker can record

- **Beats.** Up to 20 named beats per storyboard. A scene can belong to one beat. Beats are saved, versioned and restored with the scenes.
- **Shots.** Up to 12 per scene, each with a start time in seconds from the start of its scene, a description and an optional starting voiceover word. A scene also has its own optional "starts on" word.
- **Claims.** Up to 10 on-screen claims per scene. Each has a status: not verified yet, verified, attributed (shown as someone's own claim) or cut.
- **Asset register.** Up to 60 entries per reel: what the asset is, a source link, the licence in words, a short licence code such as CC BY 2.0, the credit text, and the scenes that use it. Maple builds a one-line credits line and a credits block for the caption from the saved register, with copy buttons. Maple does not put them into the caption.
- **Sound cue sheet.** Imported from a CSV file with the columns time (seconds), cue, bus (voice, music or sfx) and note. Bus and note are optional. A header row is optional; without one the columns are read in that order. Importing replaces the saved cues. The panel lists the cues under the scene each one falls in. **Excel .xlsx files are not read**; export the sheet as CSV first. The panel says so and refuses spreadsheet files by name.
- **House-style notes.** Free text, up to 4,000 characters, for the look the outside pipeline should follow.
- **Stills strip.** One image per round, uploaded through the existing private upload path (JPEG, PNG or WebP, 25 MiB, same storage quota).
- **Final MP4.** "Upload and attach the final MP4" in the production record uploads through the existing resumable MP4 path (250 MiB) and puts the file on the channel draft.

The storyboard (scenes, beats, shots, claims) keeps its ten saved versions. The asset register, cues, style notes, stills rounds and overrides sit beside it and are not versioned: saving them does not create a storyboard version, does not reopen the channel review and does not make a stills approval outdated. This is deliberate, because the cue sheet and the final credits are made after the stills review.

### Rules the server enforces

- Reading needs `content.read`. Saving the storyboard, the record, a cue import, a stills request and the final MP4 attach need `content.update`. Approving or returning stills needs `content.review`. The export needs `content.download`. Uploading the image or MP4 needs `content.upload`, as for any review asset. Each is checked for the item's project and owner scope, and every new route is in `route-manifest.ts`.
- Every write refuses archived items, completed or archived projects and items with a publication lock, and rejects a stale item revision with a conflict, as storyboard saves do.
- A verified or attributed claim must have an HTTPS source link without credentials and the date it was read (a real date, not in the future). An attributed claim must also say whose claim it is.
- A shot must start inside its scene. A scene's beat must exist in the same storyboard. Asset entries may link only to scenes in the saved storyboard.
- Cue sheet: at most 60,000 characters and 300 cues; times from 0 to 180 seconds with up to three decimals; a quoted cell may hold commas, doubled quotes and line breaks. Any bad row rejects the whole sheet and the reply names up to ten lines. Nothing is saved from a rejected sheet.
- Stills: the image must be an image uploaded to the same item. One strip can wait for review at a time. A reviewer can decide only the latest waiting round, and only while the storyboard is still the revision the strip was sent for. Returning a strip needs notes. A person cannot decide a strip they sent, unless they are an organisation owner and record a reason; this is the same rule as channel review. Each round is kept with who sent it, who decided it, when, the notes, and the flags that were open when it was sent. A reel holds at most 50 rounds.
- A stills approval counts for one storyboard revision. Saving or restoring the storyboard makes it outdated; the rounds stay.
- Final MP4: the file must be an MP4 uploaded to the same item. If the stills for the current storyboard are not approved, the server refuses the attach with `STILLS_NOT_APPROVED` until the request carries an explicit acknowledgement. With it, the attach goes through and Maple records the override: who, when, which file, which storyboard revision and what the stills status was. It also writes a `reel_stills_override` entry in the item history. The new file replaces an MP4 already on the draft; the earlier upload stays stored. Attaching reopens the channel review, exactly as attaching a file from the channel tab does.
- Flags are worked out from the saved plan and shown at the top of Reel studio, in the export warnings and to the reviewer: a claim that is not verified and not cut, an asset with no licence recorded, an asset with no credit text, an asset linked to a removed scene, and cues after the end of the storyboard. Flags do not block a save, a stills request or a channel review.
- Storyboards saved before this change are read as they are. No migration rewrites them, and a client that sends scenes without beats keeps the saved beats.

### Production package

`GET …/reel/:channel/export` now returns `schemaVersion: 2`. Beside the scene timeline it holds: beats with their scene IDs and start and end times; shots per scene with both the offset in the scene and the time in the reel; claims that are not cut; the asset register; the credits line and block; cues with the scene each falls in; the style notes; and the stills status as one word. Cut claims are left out. It still contains no revision history, no stills rounds or notes, no override records and no actor IDs. The warnings list adds the open flags and says when the stills are not approved.

### Verified

- Backend tests in `content-reel.test.ts` cover each piece through the API: saving and restoring beats and shots, older storyboards, claim rules, the register and credits, CSV import and its refusals, stills rounds with a maker, a reviewer and an owner, the outdated state, the final MP4 warning and recorded override, the export contents, and denials for people outside the project, makers without review permission, archived items, completed projects and publication locks.
- `reel-plan.test.mjs` covers the browser-side rules: what stops a save, what is sent, grouping cues by scene, and refusing spreadsheet files.
- Type-checks pass in the root and in `backend`.
- In a browser on 6 December 2026, against a local build with a throwaway in-memory database and one synthetic reel, signed in as a test owner: adding a beat and a claim, the save being held until a verified claim has its source, the flags banner, saving the register and seeing the credits, refusing an .xlsx file and a CSV with a bad row, importing a good CSV and seeing cues under their scene and after the end, sending a stills strip, the refusal of an owner's own approval without a reason, approval with one, viewing the strip, the final MP4 button staying disabled until the override is acknowledged, the attach through the resumable upload path with the override listed, and the `schemaVersion: 2` export.

### Not verified

- The owner's real workbook data has not been entered. Tests use synthetic claims, credits and cue sheets.
- A real cue sheet exported from the owner's xlsx sound sheet has not been imported. If its columns differ from time, cue, bus, note, it will be refused with a message naming the header.
- The external pipeline has not read a `schemaVersion: 2` package. Nothing in Reels Studio was changed.
- Uploading a real MP4 of production size through the new attach button. The browser check used a 64-byte synthetic file.
- A second person in the browser. A maker without review permission and a separate reviewer are covered by the API tests only.
- Restoring a saved storyboard version with beats in the browser, and the production record on a phone-width screen.

### Known limits

- The stills warning appears only when the final MP4 is attached from the production record. A maker can still upload an MP4 in the channel tab and save the draft; that path was left unchanged, shows no warning and records no override. Reel studio then shows that an MP4 is attached without approved stills and that no override is recorded.
- Flags are not part of the channel's review readiness check, so a reel with an unverified claim can still be submitted for channel review. The flags are visible in Reel studio and in each stills round.
- People are shown as "you" or "a teammate" in the production record; names are not resolved there.
- If the attach is refused after the upload finished, the uploaded file stays stored against the item and counts toward the storage quota.
- JSON requests are limited to 100 KB by the API, so a very long storyboard with many long claims and shots can be refused as too large.

### Out of scope, not built

Rendering video on the server, turning stills into video clips, uploading or transcribing audio, sound mixing or mastering, fetching assets from the internet, and parsing .xlsx files. The only AI generation is the stills described below.

## Stills generated from the storyboard

Built on 8 December 2026 on branch `dev/carousel-engine-bca5d3`. Not released. It is phase 1 of generating a reel inside Maple: the stills. Turning each still into a clip with a video model is phase 2 and is not built; nothing here calls a video provider.

In the production record, **Stills** shows one place per scene. **Generate stills with AI** opens on the cost; nothing is generated until the cost is confirmed. The stills then appear by scene as each is made. **Send these stills for review** puts them on one strip and starts the existing review round, which is unchanged. Uploading a strip made outside Maple still works.

### What is generated

- **One still per scene, not per shot.** A scene always exists and always has visual direction, narration and a duration. Shots are optional and a scene may have twelve, which would be 240 images for a full reel. A review strip is one frame per scene, and in phase 2 one still becomes one clip of about a scene's length. A scene's first shot, when it has one, goes into the prompt as the opening shot.
- **The frame.** The image model is asked for its existing portrait size, 1024×1536, so the costed sizes and holds are the ones carousels use. Maple cuts the centre 864×1536 out of it, which is exactly 9:16, and stores that. The prompt tells the model about the cut. An image Maple does not read (see "How the strip is composed") has still been paid for, so it is stored exactly as the provider sent it, its record says it was not cut, the screen marks it "Not cut to 9:16", and it cannot go on a strip until that scene is generated again.
- **Each still is its own stored image** of the content item: private, read with the same permissions as any other image of the item, counted in the same storage quota. Its record (`content_reel_stills`) ties it to its scene, the channel, the storyboard revision it was made from, the run that made it and a fingerprint of what the scene said. That is what phase 2 needs to send each one to a video model as a first frame.
- **What goes into a request.** The scene's visual direction and opening shot (what to draw), its narration and on-screen text (to understand the moment; never rendered), the reel's title and house-style notes, the project's default carousel style with its art direction and reference images, the project's creative preferences, and, when one is chosen, an approved character with its reference images and its fixed description. The image is asked to carry no text at all: no captions, labels, logos, brand marks, specification cards, charts with figures or interface text, and any screen in the scene shows a wordless picture or a glow. Maple lays those over the video later, exactly, as it draws carousel text. The scene must fill the whole frame, with its subject inside the central four fifths of the width and quiet, low-contrast content in the lower fifth where captions go. When a scene has on-screen text, the prompt also asks for one quiet area of the scene itself, about a quarter of the frame high, for that text.
- **Product images.** Under "More options", up to three pictures of the product can be chosen from the images uploaded to the same item. They travel with every still of the run, and the prompt says the product must match them exactly (shape, proportions, colours, materials, finish, details), must not be redrawn, restyled or replaced by another model, and that any logo or printed text on it is left plain. Only the product is taken from them: not the background, the lighting or any person, whose face is never reproduced. A still or strip generated here cannot be chosen. A product image is checked like any reference (PNG, JPEG or WebP, 4 MiB or less, 64 to 4,096 pixels a side, one this person can open) and is opened when the cost is checked.
- **One look across the scenes.** Every scene is generated separately. Besides the style, the first still of a reel travels with each later request as a reference image ("match its palette, lighting and rendering, not its composition"), so the scenes read as one set. A request carries at most three reference images, in this order: the character's, the product's, the earlier still, then the style's. A character's images and the product's together may not exceed three; the cost check refuses and says how many product images fit. The shared look can be switched off under "More options"; the local run below is why it is on by default.
- **Never a real person.** With a character or product images chosen, the title, the house-style notes and every chosen scene's visual direction, first shot, narration and on-screen text are checked with the character rules, and a run is refused before any spend if one names or points at a real person or an existing character. Every prompt that carries a character states the rule outside the data, and every prompt that carries product images says never to reproduce a person who appears in them.
- **What each still was made with is kept on its record:** the character and its images, the product images, the earlier still and the style. `GET …/generated-stills` gives it as `madeWith` (IDs of the character, the product images and the earlier still, and the style; a style's own reference image IDs stay owner-only). A later step can send the same references with the still.

### Money

The same path as a character's reference sheet.

- **Check the cost** asks for a figure and sets nothing aside. It says which scenes get a still, the size and quality, what travels with each request, and what is set aside per still and in total (to people who may see costs).
- Generating needs an explicit confirmation and the token of that cost check. A changed storyboard, style, character or setting needs a new check.
- The whole run must fit under the per-run cap. If it does not, the check refuses and says how many stills fit in one run, so a long reel is generated in two runs. A storyboard has at most twenty scenes; at the default quality with the shared look, twenty stills would set aside $9.72, and the default $5 cap lets ten through.
- The number of stills and the total are stated before the confirmation and on the button itself ("Generate 10 stills · sets aside $4.82"). A run can only be the scenes that were costed. With nothing chosen, a check covers the scenes that have no current still, so a second run is the remainder and never the whole reel again.
- Each still's own hold is taken under the daily and monthly caps just before it is sent, and what the provider reports is recorded after. At the default quality a still sets aside $0.41, plus $0.08 for each reference image sent with it (a product image, a character image, the earlier still or a style reference alike).
- Nothing is retried. A run stops at the first still that is not stored. A request refused before it leaves Maple holds nothing; a rejected one is settled at what the provider reported; one with no known outcome keeps its hold until an owner records what the provider's usage page shows for it.
- The worker runs inside the content write gate: while a backup has writes paused, a queued run stays queued and nothing is spent.

### Rules the server enforces

- **Who.** Estimating and generating are for the same people as a carousel generation: `generation.run` in Maple Studios Marketing (the one project generation is allowed for), with `content.update` and `content.upload` on the item. There is no owner check of its own, so whoever may run a carousel generation may run stills, and a change to those grants changes both together. Recording what the provider charged for a request with no known outcome is the one owner-only action, because it changes the money record; someone else who meets one is told that an organisation owner records it. Reading the stills follows the reel (`content.read`). Composing the strip needs `content.update` and `content.upload`. Every new route is in `route-manifest.ts`.
- **Generating does not touch the item.** It changes neither the storyboard nor the item's revision, history or review state, so it never reopens a channel review.
- **Outdated.** A still is outdated when its scene's visual direction, narration, on-screen text or first shot has changed since it was made, or its scene is gone. A change to timing, beats or claims does not make it outdated. By default a run covers the scenes that have no current still.
- **One still again.** Any scene can be generated again on its own, costed and confirmed the same way. The earlier image stays stored and on record; the newest still of a scene is its current one.
- **The strip.** Maple composes it on the server: every scene's current still scaled to 270×480, five to a row, numbered, on one PNG. It needs a current still for every scene, and it is not composed while a strip is waiting for review or approved. Each strip is a new image.
- **An approved strip is never changed.** A round is appended and never rewritten. While a strip is waiting for review or approved, generating a still needs one more confirmation, and the new still is marked "not reviewed" (or "not in the strip waiting for review"). The approved strip and its round stay exactly as they were. A new round starts when the storyboard changes, as before.
- One run of stills per reel at a time.

### How the strip is composed without a new dependency

`backend/src/modules/content/png-lite.ts` reads and writes PNGs with Node's own zlib. It cuts a picture to a shape from its centre, scales by averaging, and lays frames out on a sheet with numbers drawn from a small built-in digit font. No package file changed.

It is deliberately narrow:

- **Read:** 8 bits a channel, colour (PNG colour type 2) or colour with alpha (type 6), not interlaced. Transparency is laid over white. That is what the image provider is expected to return and what this code writes; the local run with real keys is where the provider's actual format is checked.
- **Refused, each by name:** 16-bit and other bit depths, greyscale, palette, interlaced, an unknown row filter, a file over 32 MiB, a side over 4,096 pixels, pixel data over 52 MiB once unpacked (checked from the header before anything is unpacked), and pixel data that unpacks to more than its header promises (the unpacking stops at the promised size).
- **A refusal is never a server error.** While generating, the paid image is kept whole and marked. While composing a strip, the answer is 409 naming the scene to generate again.
- **Written:** 8-bit colour, type 2, with the standard row filters.

### Backup and recovery

Backup manifests are now version 10 and authenticate `content_reel_stills` and `content_reel_still_runs`; older manifests refuse a restore that holds such records. Verification holds every record to an existing creative of the same project and to an image filed under it, and checks the shape of what a still was made with. Offline cleanup never reclaims an image a still, a strip or a run names, however old, and that includes a product image a still was made with. A restored queued or running run is closed without sending anything (as uncertain when a still was out, otherwise as failed, or as generated when it had stored something); the stills it had stored stay.

### Routes

All under `/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/generated-stills`.

| Method and path | Who | What |
| --- | --- | --- |
| `GET` | `content.read` | Each scene with its current still (`assetId`, `outdated`, `uncropped`, `madeWith`, and `reviewed` / `inStrip` when a strip made from stills is in review), the five latest runs, the review status, what this person may do and, for people who may generate, `productCandidates` (the item's uploaded images that can be product images). Costs only with `generation.costs`. |
| `GET /estimate` | `generation.run`, `content.update`, `content.upload` | Query: `sceneIds` (comma-separated; default the scenes without a current still), `imageQuality`, `characterId`, `productAssetIds` (comma-separated, at most three), `anchor`. Reserves and sends nothing. Answers the stills, the image choice, the holds, a `reviewNotice` when a strip is in review, and `contextToken`. |
| `POST /runs` | the same | `{ eventId, storyboardRevision, sceneIds, imageQuality, anchor, characterId?, productAssetIds?, acknowledgeStrip?, contextToken, confirmed: true }` → 202 `{ run: { id, state } }`. 409 `STILLS_STRIP_IN_REVIEW` without `acknowledgeStrip` while a strip is waiting or approved. |
| `POST /reconcile` | owner | `{ runId, sceneId, outcome: "not_charged" \| "charged", costMicros? }` for a still whose outcome is not known. Sends nothing. |
| `POST /strip` | `content.update` and `content.upload` | Composes the strip and stores it; answers `{ strip: { assetId, … } }`. Send that `assetId` to the existing `POST …/stills`. |

A still's image is read with the existing asset route, `GET /projects/:projectId/assets/:assetId`.

### Verified

- `reel-stills.test.ts` (27 tests, every provider call a stand-in; eleven of them added after the independent review): product images costed, sent first, recorded with each still and refused when they are another item's, a generated still, too many, too small or beside a real person's name; the no-logo and fill-the-frame wording; the estimate and its holds; confirmation, token and stale-storyboard refusals; a twenty-scene reel refused at the per-run cap, costed for ten, and its second run covering only the rest; the per-run cap message and the daily cap stopping a run; one request per scene in order with the first still as a reference; each still stored at exactly 9:16 and tied to its scene; that generating leaves the item untouched; outdated stills and regenerating one; stopping at the first failure, the kept hold and an owner's reconciliation; recovery of a stopped worker; a paid image that cannot be cut kept whole, marked and kept off the strip; the same people as a carousel generation and no others, an owner alone recording a charge, the project limit and what someone without cost access sees; composing the strip and the unchanged review round; that an approved strip is never changed.
- `png-lite.test.ts` (7): round trips, the two kinds of PNG that are read, each refusal by name, the size limits and a small file that would unpack into a large one, the 9:16 cut, scaling and the sheet layout.
- `reel-stills-recovery.test.ts` (5): the manifest, tamper and loss detection, the record rules, paid images and the product images stills were made with kept through offline cleanup, restored runs closed, and older manifests.
- `reel-stills.test.mjs` (6): the words on the screen for every state.

### Local run with real keys (8 December 2026)

Run on the owner's Mac with the owner's own OpenAI key, a local database kept in a scratch folder, and two synthetic reels (a three-scene reel about a small living room, and a two-scene reel about an invented vase). No production value, database or server was used. Every request went through the app's own cost check, confirmation, hold and caps.

**Spend.** 13 requests: 2 refused by the provider at no charge, 11 images. The app's receipts add up to **$0.174508** (what the provider reported in tokens for each request, at the rates in `studio-settings.ts`; the provider's billing page was not read). A still with no reference image cost about $0.010, one with one reference $0.016 to $0.021, and one with two $0.027. Each request set aside $0.41 to $0.57 while it ran, so a hold is roughly 25 to 40 times what a low-quality still was charged. Nothing is still held. A still took about 11 seconds, 14 with a reference.

**What it found, in order.**

1. The first request was refused: HTTP 400, `invalid_value`, parameter `complexity`, "Complexity 'medium' is not supported for this image model". Maple was sending `complexity: "medium"` on every image request, carousels and characters included, so with this model every one of them would have been refused. The field is no longer sent (see the engine contract, "Provider request"). A refusal now names the provider's error code and parameter in its message.
2. The provider returns 1024×1536 PNGs at 8 bits a channel, colour without alpha (type 2), not interlaced. Two raw provider images were read by `png-lite`, cut to 864×1536, written, and read back identical; the cut files open in macOS's own image tools.
3. Run 1, shared look on, the first wording: on-brief, no text, and visibly the same room in all three scenes (same sofa, cushion, throw, rug and plant). But every still had a flat empty band across its lower quarter. The prompt asked for a "plain" area for text and a "calm" lower fifth, and the model drew a blank panel, which no video could start from.
4. Run 2, shared look off, the same wording: the palette and the drawing style still matched, because the style does that, but the sofa, the rug, the plant and the mirror were different objects in each scene. It is not one room.
5. Run 3, shared look on, new wording ("the scene fills the whole picture… let the scene simply continue there with quiet, low-contrast content"): the band is gone, the scenes fill the frame, there is quiet wall above for text and floor below for captions, and it is still one room.
6. Product images: with one drawn picture of the invented vase attached, both stills show that vase with the same outline, neck, orange band and dark foot, on a table and in a hand, drawn in the project's style.

**Which default.** The shared look stays on. It is what makes separate requests read as one place, and it costs about one cent more per still at low quality.

**What I would still change in the prompts.**

- The style is the project's carousel style (Retro Editorial, a halftone illustration). It suits an explainer. A product advertisement wants a photographic look, so a template should carry its own style rather than inherit the carousel's.
- "Seen from the doorway" put a sliver of door frame at the very edge of the cut frame. The prompt could say to keep framing objects out of the outer tenth on each side.
- A scene that asked for "two hands" once came back with a whole bending figure, face out of frame. When no character is chosen, the prompt could ask that people appear without a recognisable face.

The stills, the three strips, the drawn vase and two raw provider images are in the shared notes folder, under `reel-stills-test/` (not in the repository).

### Not verified

- The screen was type-checked, linted and tested as logic. It has not been opened in a browser against a running backend. See "Checked in a browser" at the end of this document: it has since been opened and used in one.
- Only `gpt-image-2.5-flare` at low quality was used in the local run. `gpt-image-2.5-sunburst`, medium and high quality, a character together with product images, and a photograph of a real product have not been tried.
- The product-image picker and the rest of the screen have not been opened in a browser. See "Checked in a browser" at the end of this document: it has since been opened and used in one.
- Whether a still generated this way is a good first frame for a video model is a phase 2 question: no video model has been called.


### Changes after an independent review (8 December 2026)

- **The confirmation of a strip in review is not part of what is confirmed.** The screen checks the cost first and sends `acknowledgeStrip` with the confirmation; the token no longer changes with it, so generating while a strip is waiting or approved works from the screen.
- **A paid still is not lost to a change made while its request was out.** After the provider has been paid, only two things stop the still being stored: the item is gone, or the run was closed. A storyboard, style or setting that changed in the meantime does not: the still is stored with the scene it was made from, shows as outdated if that scene changed, and the next still's check stops the run. A brief storage failure is tried again twice, because trying again spends nothing.
- **A run is refused when the storage quota has no room for its stills**, at the cost check and at the confirmation, allowing 8 MiB a still.
- **One confirmed figure cannot pay twice.** The token now covers the current still of each scene in the run and the still the others follow, so once those stills exist, or that still changes, the same token is refused. The run keeps a separate context hash for the worker. The screen makes the request ID when the cost check arrives, so a second click is the same request.
- **A request with no known outcome never drops off the screen.** Every run in that state is sent with the five latest runs, whatever its age.
- **Recording a charge** is bounded by what the budget's own record set aside, and is refused when there is no such record (nothing is set aside, so there is nothing to charge against; the request can still be closed as not charged).
- **A cap refusal carries its figures only for people who may see costs.** A refusal the worker stores on a run, which every reader of the reel sees, never carries them.
- **A queued run that no worker picks up is closed after 15 minutes** as failed with nothing sent, by the worker's recovery and when the next run of that reel is queued, so a reel is never locked by a run that will not start.
- **On restore**, a queued run, or a running one with nothing out, ends as failed (or generated when it stored something) instead of uncertain, because it has nothing to close. Character sheets and clip runs follow the same rule.
- **The newest still of each scene is found by scene**, not from the newest 400 rows, and the stills and their runs have indexes for how they are read.
- **A run of stills is started by the scheduler and not waited for**, so it no longer delays the other scheduled jobs. The PNG encoder no longer makes an array for every byte. Decoding and encoding still run in the API process (about half a second a still); moving them out would take a worker process or thread with its own database connection and the write gate, which is not built.
- **Screen:** each request with no known outcome has its own charge field; every repeated button names its scene; product thumbnails are fetched when the options are opened.
- Not changed: a queued run cannot be cancelled by hand (it expires instead).

## Clips generated from the storyboard, with a person's own video connection

Built on 8 December 2026, after two videos were made by hand with Gemini Omni Flash that day. This is the first two parts of video in Maple: the connection and the clips. Assembly into a finished MP4, templates and the product library are not built.

The rule that shapes everything here: **the money is the person's own.** A clip is made with one person's own API key and charged by the provider to that person's own account. Maple holds none of it, so nothing in this part reserves, holds or settles anything in Maple's budget, and there is no owner-only step.

### The connection (part A)

- A person adds their own Gemini API key in **My connections**, or on the clips screen the first time they need it. The key is tested with a call that costs nothing (a read of Google's models list) before it is saved. A key Google refuses, or one that cannot be tested because Google is unreachable, is not saved.
- It is stored encrypted with the application key in `content_studio_settings` as `video-user:<person>`, beside the personal Figma connection. No part of it is ever sent back: not on the status route, not in a run, not in a take.
- Only that person can add, replace, test or remove it. No route lets an owner or anyone else read, use or change another person's key, and there is no company key for video. Holding a key grants nothing: generating still needs the generation checks below.
- The free test shows that Google accepts the key and whether `gemini-omni-1.2-flash` is listed for it. It cannot show whether the project is on the paid tier or has credit; the screen says so, and the first clip shows it.
- Routes, all for a signed-in individual account acting on their own key: `GET`, `PUT { provider, apiKey }`, `POST /test`, `DELETE` on `/api/v1/content/studio/connectors/video`.

### The clip plan

How each scene becomes a clip is saved in the production record beside the storyboard (`reels.<channel>.clipPlan`), so saving it does not make a new storyboard revision or reopen the stills review. A scene with no entry is a silent clip of the scene's own length, within what one clip can be.

- **silent**: one clip of 3 to 15 whole seconds with ambient sound only. Music and voice-over belong to the edit.
- **talking**: a presenter speaks the lines to camera. Up to three steps of at most 15 seconds each and 30 seconds in all. Each step after the first continues the one before it, and the provider returns the whole video so far. Lines are written one to a line; Maple shares a step's seconds among its lines by their length.
- **none**: no clip. For a text beat or an end card that Maple draws in the edit.
- A plan can also carry movement wording for a scene, a voice description for a talking take, one **look** for every clip of the reel, and the **resolution** (720p is the only one offered today). The resolution is also on the estimate, the run and each take, so a cheaper draft resolution can be offered later without a change of shape. A template will fill all of these.

### What is sent

One request per silent scene and one per step of a talking scene, to `POST https://generativelanguage.googleapis.com/v1beta/interactions` with the person's key in the `x-goog-api-key` header: model `gemini-omni-1.2-flash`, 9:16, 720p, `store: true`, `delivery: "uri"`.

- Up to six images travel with the first request of a scene, in this order: the character's reference images (at most three), the product images chosen from the item's own uploads (at most three), then the scene's still when there is room.
- **Which still.** By default a clip opens only on the still in the approved strip for the storyboard as it is saved now. A still that has not been approved in a stills review is not sent to the provider unless the person ticks that choice; the choice is part of what they confirm, and the estimate says which scenes it applies to. An outdated or uncut still is never used. The estimate also says when a scene has no still, when its still is waiting for approval, and when a still was left out for room.
- The wording says which images are which, asks for no captions, logos, readable signs or interface text, and keeps the scene and the reel as data.
- **Never a real person.** For every clip, with or without reference images, nothing it is made from may name or describe a real person or an existing character: the title, the house-style notes, the look, the scene's visual direction and first shot, the movement, the voice and every spoken line. It is the same check stills and characters use. A person's pictures can only come from an approved character of the project, and a product's only from the item's own uploads, with the checks stills use; an uploaded photo cannot become a character reference through clips.
- The provider decides how closely a clip starts from the still. It is not a guaranteed first frame, and the screen says so.

### The estimate, and whose money it is

`GET …/clips/estimate` sends nothing and stores nothing. It answers the requests, the seconds each and in total, the resolution, the published rate with the date it was read, the expected total, and the caps.

- Rate, read on 8 December 2026 at `https://aistudio.google.com/docs/pricing`: $12 per million video output tokens and $1.50 per million input tokens. A second of 720p video is 5,792 tokens, about $0.07. An image is about 1,120 input tokens.
- An extension is charged for its new seconds plus, as input, all the video already in the conversation. Seen on a real take that day: 15 s, then 10 s ($0.83), then 5 s ($0.70). The estimate uses the same arithmetic.
- The transcript check of a talking take is a separate small request on the same key, estimated at 300 input tokens a second at $0.30 per million plus a little output: a few tenths of a cent.
- **Google's own limits.** The estimate says that Google limits this model for the person's whole Google project: on its first paid tier, 40 requests a day and 8 a minute. A request refused for a limit is not charged and is never sent again by Maple.
- Caps in this pass are constants: at most 12 requests and 90 seconds of video in one run. A larger choice is refused with how many scenes fit.
- The screen says, before the confirmation: the charge is made by Google to the person's own Google account, the figure is Maple's estimate from the published rate, and Maple does not hold the money and cannot see the bill or refund it. It also says that every clip generated is charged whether or not it is chosen, and that a blocked or failed request is normally not charged but Maple cannot confirm it.
- **One confirmed figure cannot pay twice.** The token covers the context and the newest take of each scene in the run, so once the run has made its takes the same token is refused; the screen makes the request ID when the cost check arrives, so a second click is the same request. The run keeps a separate context hash for the worker.
- A run is refused when the storage quota has no room for its clips, allowing a megabyte a second.

### How a request can end

A run is confirmed with the estimate's token. One request is made per scheduler step and never awaited by the scheduler, so a slow request holds up no other job. The content write gate is entered only for the writes: once to prepare, check and claim the request, and once to store the clip and record the outcome. It is not held, and nothing is written, while the provider is working, so a backup that starts during a slow request does not wait for it; a write that falls due while a backup holds the gate waits its turn (up to 15 minutes). **Nothing is ever retried by itself**, and a run stops at the first request that does not end with a stored clip.

| State | What happened | Charged |
| --- | --- | --- |
| `stored` | The clip is a take in Maple's storage. | Yes |
| `unsent` | Refused inside Maple (the storyboard, plan or stills changed, the key was removed, a limit), or the connection to Google was never made. | No |
| `no_balance` | HTTP 402: the prepaid balance cannot cover the request. The message says to add credit and that a shorter clip may still fit. | No |
| `refused` | Google refused before generating: the key, the tier, a rate or spend limit, or the request. The message carries Google's status and words. | No |
| `filtered` | Google's safety filter blocked the prompt, or the request completed without a video. | Unknown; the message says when Google reported output |
| `failed` | Google answered with an error of its own, or reported the generation as failed. | Unknown; the message says so |
| `lost` | The clip was generated but is not stored in Maple (the download failed, the file was not a video, or storage refused it). The provider's ID is kept. | Yes |
| `uncertain` | The request may have reached Google and no answer came back, or the worker stopped while it was out. | Unknown |

- For `lost`, and for `uncertain` when Google gave an ID, the run's own person can use **Look again**: Maple asks Google for the request by its ID, which sends nothing new and costs nothing, and stores the clip. Google keeps the file for 48 hours.
- Otherwise that person records what their usage page in Google AI Studio shows (charged, not charged, could not find it), which closes the request. Only the person whose key sent it can do either.
- The synchronous request gives no ID until it answers, so a request that times out has none. That is why `uncertain` cannot always be looked up.
- A run with a request still open (`lost` or `uncertain`) is always sent to the screen, whatever its age.
- A run with nothing out that makes no progress for 45 minutes (queued and never started, or stopped between two requests) is closed as failed, or as generated when it stored something, so a reel is never locked by a run nobody is working on.

### Takes

- A stored clip is a **take** of its scene: an ordinary private MP4 of the item, copied into Maple's storage the moment it exists, with its record in `content_reel_clips`. Takes are never overwritten; generating again adds one.
- Once a clip is paid for, only two things stop it being stored: the item is gone, or the run was closed. A storyboard, plan or setting that changed while the request was out does not: the take is stored as what it was asked for, shows as outdated if its scene or plan changed, and the next request's check stops the run. A brief storage failure is tried again twice.
- Before it is stored a clip is read as an MP4 (`mp4-lite.ts`, header boxes only, no ffprobe). One that is not a video is `lost`. One that is not 9:16, or not within a second and a half of the asked length, is stored and marked, because it was paid for.
- A take records what it was made with (the character and its images, the product images, the still), the provider's ID, the reported tokens and their cost at the published rates, and for a talking take its lines and the take it continues. Every step of a talking take is its own take, so a failed extension loses nothing.
- A take is **outdated** when its scene, its plan or the reel's look changed, or when the still it opened on is no longer the scene's still. It stays stored.
- One take per scene is **chosen** by a person with the right to change the item. That choice is the approval of the clip: the screen asks the person to look for a logo or a detail that should not be there before choosing. Two clips made by hand showed another maker's logo on a generated phone, so nothing here assumes a clip is clean.
- **Transcript check**: after a talking take is stored, the clip is sent to `gemini-flash-lite-latest` on the same key and the words heard are compared with the script, word by word. The take shows script and transcript side by side with what was said twice, not heard, or not in the script. It decides nothing, and a transcript that cannot be made is recorded beside the take without failing it.

### Who may do what

- **Read** the clips: anyone who can read the reel. They see takes, the chosen take and how each request of a run ended, in a word, and nothing of any key. What a request or a take cost, the estimate, and the provider's own words about a refusal are sent only to the person whose money it was and to people with `generation.costs`.
- **Estimate and generate**: the same people as a run of stills (`generation.run` in the one project generation is allowed for, `content.update` and `content.upload` on the item), each with their own video connection. Generation is still limited to Maple Studios Marketing; this part does not change that.
- **Plan and choose a take**: `content.update` on the item.
- **Look again or close a request**: only the person whose key sent it.
- Everything is keyed by project, item and person, so a customer workspace can use it later without a change of shape.

### Changes after a second independent review (8 December 2026)

- **A request Google accepted is never recorded as refused or as not charged.** If Google accepts a request and a later read of it fails for any reason, the request ends as `uncertain` with its ID kept, so it can be looked for again and is not paid for twice.
- **Only the worker that claimed a request closes its run.** A worker that loses the claim leaves the run alone, and a refusal inside Maple is marked only while the request is still unclaimed. Two workers stepping one run send once.
- **A confirmed figure cannot be confirmed again after a run that stored nothing.** The token covers the reel's newest run as well as its takes (and, for stills, its stills), so a run whose clip was lost or whose outcome is not known spends the figure too.
- **The scenes after a request that ended without a clip are never sent**, even if the process died before the run was closed.
- **"Generate clips" and the Outdated mark use one rule:** a take is current while its scene and plan are unchanged and the still it opened on is still one of the scene's stills.
- **The key a run was confirmed with is part of what was confirmed.** A key that is removed or replaced afterwards stops the run before anything is sent.
- **"Look again" holds its request while it looks**, so two at once store the clip once. A take is recorded once for a request, so a take written just before the process died is found again and not doubled.
- **Room for a clip is set aside in the storage quota from the moment its request is sent** (a megabyte a second and one more), and given back when the clip is stored or the request ends. Stills do the same, with 8 MiB a still.
- **A generated clip is stored whatever brand its MP4 header names**, because Maple has already read it as a video with a picture track. Uploads from outside are still held to the list of common brands.
- **A person's stored key carries the person inside the encryption**, so a value copied into another person's row does not open. **A deactivated person's key is removed** when the account is deactivated, and a sweep in the clip worker removes any that could not be removed at the time.
- **Waits are shorter:** ten minutes for Google to answer a request, five more for a request it is still working on. A request that was out when its worker stopped is closed as uncertain after 45 minutes.
- **A status Maple does not know means the clip is still being made**, not that it completed without a video.
- A queued run of stills now waits 45 minutes before it is closed as never started, as clips do, because one run is made at a time.

### Backup and recovery

Backup manifests are now version 11 and authenticate `content_reel_clips` and `content_reel_clip_runs`; older manifests refuse a restore that holds such records. Verification holds every take to an existing creative of the same project and an MP4 filed under it, every chosen take to a take of its scene, and every run to its creative. Offline cleanup never reclaims a clip a take or a run names, or a picture a take was made with. A restored queued or running run is closed and nothing is sent again: as uncertain when a request was out, otherwise as failed, or as generated when it had stored something. A person's key is in `content_studio_settings`, which backups already carry: it is restored encrypted and is readable only with the application key.

### Routes

All under `/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/clips`.

| Method and path | Who | What |
| --- | --- | --- |
| `GET` | `content.read` | Each scene with its plan, the still its clip opens on, its takes and the chosen one; the five latest runs; the provider, rate and caps; whether the caller holds a connection; what the caller may do. |
| `PUT /plan` | `content.update` | `{ revision, plan: { look?, scenes: [{ sceneId, kind, seconds?, motion?, voice?, steps? }] } }`. Answers the reel as the other record saves do. |
| `GET /estimate` | `generation.run`, `content.update`, `content.upload` | Query: `sceneIds` (default the scenes with no current take), `characterId`, `productAssetIds`, `useStills`, `transcript`. Sends and stores nothing. |
| `POST /runs` | the same, and the caller's own connection | `{ eventId, storyboardRevision, sceneIds, useStills, transcript, characterId?, productAssetIds?, contextToken, confirmed: true }` → 202. |
| `POST /choose` | `content.update` | `{ sceneId, takeId }`, or `takeId: null` to clear. |
| `POST /resolve` | the person whose key sent the request | `{ runId, index, action: "look" \| "charged" \| "not_charged" \| "unknown" }`. |

### The provider interface

`video-provider.ts` is what the runner, the takes and the storage talk to: `validate`, `limits`, `rates`, `estimateMicros`, `costMicros`, `start`, `read`, `fetch` and an optional `transcribe`. Gemini Omni Flash is the only implementation. A second provider (Higgsfield's developer API is the one named) implements the same shape with its own per-person key; nothing else needs to know which provider a run used. The adapter never fetches an address a reply names: it takes the file's ID from it, only when the address is Google's own, and builds the download address itself. Redirects are followed by hand to Google's hosts only, and the key is sent only to the API host.

### What the release server needs

Nothing new is installed for the connection or the clips: no ffmpeg, no ffprobe, no new package. The server needs outbound HTTPS to `generativelanguage.googleapis.com`, and the existing private uploads and scheduler. Assembly will need a video tool on the server; that is not decided here.

### Verified

- `video-provider.test.ts` (23 tests, Google a stand-in): the request as sent, each way a request can end, waiting on a request without sending again, the download and its redirect rules, the estimate arithmetic against the real extension charges.
- `video-connection.test.ts` (9): the free test, encrypted storage, nothing of the key sent back, a refused or untestable key not saved, one person's key never seen or used by another, over HTTP.
- `mp4-lite.test.ts` (3) and `reel-clips.test.ts` (46): the estimate and its caps, confirmation, one request per step with the run's own key, what travels and in what order, the approved still preferred, every end state, lost and uncertain requests looked at again or closed by their own person only, a clip found after its plan changed stored as outdated, a clip kept when the storyboard changes while its request is out, one figure not paying twice, the quota, an idle run, the real-person check on wording and spoken lines, a stopped worker, talking takes in steps with the transcript check, the plan, outdated takes, the chosen take, access.
- `reel-clips-recovery.test.ts` (5): backup, verification, cleanup and restore.
- Frontend: `reel-clips.test.mjs` (9) and `video-connection.test.mjs` (4).
- **Against Google, with calls that cost nothing** (8 December 2026, the owner's key loaded from the local settings file by path, never printed): the models read accepted the key and listed the model, and refused a made-up key with HTTP 400. A request made by hand earlier that day was read by its ID and its file downloaded through the adapter: 2,130,027 bytes, the same size as the hand-saved file, read as 720×1280, 4.0 s, with sound. The download did not redirect.
- The MP4 reader was run over all 43 clips and edits from that day's hand runs and read every one.

### Local run with a real key (8 December 2026)

Three clips were generated through Maple's own code on the owner's Mac, with the owner's own Gemini key loaded from the local settings file by path, a local database and synthetic data. The owner set a cap of $10 for this build's paid Gemini calls and approved this first test in the session. The key was added through the product's own connection path for the length of each command and removed again.

| Clip | Estimate | Charged (reported tokens at published rates) | Time | Result |
| --- | --- | --- | --- | --- |
| 3 s silent, no images | $0.2085 | $0.2089 (17,376 output, 249 input tokens) | 28.5 s | Stored: 720×1280, 3.03 s, with sound |
| 4 s silent, one product picture | $0.2797 | $0.2802 (23,168 output, 1,432 input) | 26.1 s | Stored: 720×1280, 4.03 s. The vase matches the drawn reference in shape, band, colours and base |
| 5 s talking take, with the transcript check | $0.3492 | $0.3480 (28,960 output, 352 input), plus 518 tokens for the transcript | 31.9 s, and 2.8 s for the transcript | Stored: 720×1280, 5.04 s. The words heard matched the script exactly |

Total: **$0.8373** of the $10 cap (three clips $0.8371, the transcript about $0.0002).

What it showed:
- The request Maple builds is accepted as sent, the file is ready on the second read, the download does not redirect, and each clip is stored as a take with the right shape and length.
- The estimate was within a fifth of one per cent of the charge each time.
- The transcript check works with the MP4 itself, so the server needs no ffmpeg for it. It used 518 tokens for five seconds, about a third of what the estimate allows.
- No clip showed text, a logo or an interface. That is three clips; the hand runs showed a stray logo twice in about forty.

A second test the same day (a talking take in two steps) was refused by Google on its first request with HTTP 429: "Rate limit exceeded for model gemini-omni-1.2-flash (limit: 40 requests per day on Tier 1)", with the time until the limit resets. Nothing was charged. Maple marked the request `refused` with Google's words, stopped the run and never sent the second step. So a refusal for a limit is verified live. It also shows that a 32-cut ad with takes does not fit in one day on that tier.

### Not verified

- An extension through Maple (the second and third steps of a talking take), a clip that opens on a still, and a clip with a character's images have not been generated through Maple. The hand runs did each of these with the same request shape.
- A 402, a filtered request and a failed request have not been met live through Maple; their handling is tested against the reply seen by hand (402) and against stand-ins.
- The clips screen and the connection card have not been opened in a browser. See "Checked in a browser" at the end of this document: it has since been opened and used in one.
- Whether errors and blocked requests are billed is not stated in Google's documentation.

### Not in this pass

- A second provider. Cancelling a request in flight. Extending a take in a later run. More than one run per reel at a time. Saved, editable caps.
- First-and-last-frame transitions. (The edit, music and text overlays, and templates and the product library, were built afterwards and are described below.)
- An automatic check for another maker's logo. A cheap one would send one frame of each take to a small vision model on the same key and flag any lettering or mark that is not in the product images; it needs a frame, which needs a video tool on the server, so it belongs with assembly.

### What needs a Terms and privacy update (written down, not applied)

- Google is a new recipient for this feature. It receives what the person sends for a clip: the wording (the scene's visual direction, movement, look and spoken lines), the scene's still, the character's reference images and the product images. For the transcript check it receives the clip.
- The request is made with the person's own key, under the person's own Google account and Google's paid-service terms. Maple is not a party to that charge and cannot see, hold or refund it.
- Generated video carries Google's SynthID watermark.
- Google keeps a stored request (it is sent with `store: true`, which extensions need) for the retention period set in the person's own Google project, and keeps the file for 48 hours.
- A person should agree to this at the point of adding a key. The card says it in words today; a recorded consent needs the legal pages first.

**Draft wording, for the owner to approve.** Not applied: `src/app/terms` and `src/app/privacy` are untouched. Written to sit beside the existing paragraphs on Canva and Figma.

For the Terms, a new paragraph under "Your own Canva and Figma accounts" (or a section of its own, "Your own video key"):

> Generating video clips is optional and uses your own Google Gemini API key, which you add in My connections. When you confirm a run, Maple sends Google, with your key, what that clip needs: its wording, the still it opens on, and the character and product images you chose; for a talking take, Maple also sends the finished clip to Google with your key to compare its words with the script. Google charges your own Google account for every clip it generates, whether or not you keep it. Maple shows an estimate first, but it cannot see, hold, dispute or refund Google's charges, and Google supplies its service under its own terms and policies. Add only a key you are entitled to use, and send only images you have the right to send.

For the privacy notice, a new paragraph under "Access and service providers":

> If you add your own Google Gemini API key, Maple stores it encrypted and linked to your account alone: no other Maple user, owners included, can use it or see it, and you can remove it at any time in My connections. When you confirm a video run, Maple sends Google, with your key, the clip's wording, its opening still and the character and product images you chose, and for a talking take the finished clip for a transcript. Maple keeps, with the project's content, the clips Google returns, the identifier of each request, the usage Google reported for it and the transcript; Maple does not receive your Google billing details. Google handles what it receives under its own privacy terms, keeps a stored request for the period set in your own Google project, and marks generated video with its SynthID watermark.

One thing for the owner to check while those pages are open: the privacy notice says the content-generation feature sends prompts and references "to the configured AI provider, currently Anthropic". Images, stills included, are generated by OpenAI, with the prompt and the reference, character and product images chosen for them. If the notice has not already been brought up to date for the image connector, that sentence needs OpenAI named too. Stills add no new recipient beyond that.

## Putting the reel together: the edit and the render

Built on 8 December 2026. This is the first pass of assembly: a saved edit and a render of it into one MP4 on the server. A render sends nothing to any provider and costs nothing.

### What the release server needs

- **ffmpeg, installed by the owner.** The owner installed Ubuntu's own package on the release server (Ubuntu 24.04) on 8 December 2026: `/usr/bin/ffmpeg`, version `6.1.1-3ubuntu5`. As read there that day it has the `libx264` and `aac` encoders, the `h264`, `aac`, `mp3`, `png` and `mjpeg` decoders, and every filter in the list below, with `xfade`. Maple installs nothing.
- Maple looks for the tool at `CONTENT_FFMPEG_PATH` when that is an absolute path, then at `/usr/bin/ffmpeg`, `/usr/local/bin/ffmpeg` and `/opt/homebrew/bin/ffmpeg`. It is never looked up through `PATH` and never run through a shell. ffprobe is not needed: Maple reads MP4 headers itself.
- At the first question after start-up Maple asks the tool for its version, encoders, filters and readers, once, and keeps the answer until the process restarts. A tool that did not answer is not an answer: it is asked again after a minute.
- **It must have** the `libx264` and `aac` encoders and these filters: `trim`, `setpts`, `scale`, `crop`, `setsar`, `fps`, `format`, `overlay`, `fade`, `concat`, `atrim`, `asetpts`, `aresample`, `afade`. **It must have** the readers `mov` (for MP4 and M4A), `mp3`, `png_pipe` and `jpeg_pipe`, because every input is opened by the reader for its kind and never by guessing. **It may have** `xfade`; without it every dissolve is rendered as a hard cut and the screen says so.
- If the tool is missing, or lacks something in the first list, the edit screen and the render route say so in plain words, naming what is missing. The edit can still be made and saved, and nothing else in Maple changes.
- The four readers were not among what was read on the server; they are part of every ordinary build, and the capability check will say plainly if one is missing. `drawtext`, `zscale`, `tonemap` and `loudnorm` are not used.
- The server had 12 GB of free disk. A render's working folder holds a copy of each source (at most 25 MiB each) and the result (at most 25 MiB), is removed when the render ends, and a folder left by a stopped process is swept every ten minutes.

### The edit

One per reel and channel, in `content_reel_edits`, with a revision. It is a list of up to 60 cuts in order, and a sound.

- A **cut** takes its picture from a take of this reel, or from an image of this item held for a time (which is how a text card or an end card is made). It has an in point and an out point in its source, a constant speed from 0.25× to 4×, an optional overlay image with a fade in and out, and how it joins the cut before it: a hard cut or a dissolve of 0.1 to 2 seconds. A cut lasts 0.3 to 30 seconds on screen, and the whole edit up to 180 seconds.
- The **sound** is none, or one sound from a start point running under the whole video: a take's own sound, which is how a presenter's talking take keeps running over cutaways, or a sound track added to the item (below). It fades out over the last 0.3 seconds.
- **Text is pixels before it reaches the server.** The edit screen draws each overlay and each card with Maple's own canvas renderer, at the reel's 1080×1920 frame, and uploads the result as a PNG of the item. The edit holds only IDs and numbers: there is nowhere in it for a person's words to be. The words themselves are not stored with the edit, only the image.
- An edit is held to what is stored when it is saved and again when it is rendered: every source a take of this reel or an image of this item, every span inside its source, every overlay a PNG of this item, the sound a take with sound in it or a track a person has vouched for.
- **An overlay or a card is an image from a browser, so it is checked like any upload.** When the edit is saved, each image is read: it must be the type it claims to be by its own bytes, no larger than 8 MiB, and no larger than the reel's frame of 1080×1920. A larger image, such as a phone photo, is refused in words.
- "Start an edit from the chosen takes" makes a first edit: the chosen take of each scene in storyboard order, each used whole, with hard cuts, and the talking take's sound when there is one. It names the scenes it leaves out.

### The render

- **One at a time for the whole server.** One render per reel can be waiting or running, and a database index lets only one render be running anywhere. The scheduler starts a render and does not wait for it. The write gate is entered to claim the render and to store its result, and is not held while the tool runs.
- **A child process with a list of arguments**, at low priority, with two threads. No shell is involved. Every file name is made by Maple, by position (`source-0`, `source-1`, `output.mp4`), inside a folder named `maple-render-` and 24 random hexadecimal characters under the content staging path (`CONTENT_STAGING_PATH`, or the system's temporary folder). All numbers in the filter graph are formatted by Maple. Nothing a person typed reaches a path or the graph.
- **Hard limits:** 60 cuts; 180 seconds; 400 MiB of source files in all; 10 minutes of wall time, after which the process is killed; an output of at most 25 MiB, held by a bitrate ceiling worked out from the edit's length and by the tool's own file-size limit. The output is 1080×1920 at 30 frames a second, H.264 with AAC at 48 kHz, with the index at the front of the file.
- **Before it runs:** the disk under the staging path must have room for the sources, twice the output and a margin, and 25 MiB is set aside in the content quota.
- **Nothing is given to the tool that Maple has not itself read on the copy in the working folder.** A picture source must read as a video with a picture track, or as an image that passes the same check as at save time; the sound must read as a file with sound in it. A file that fails is named by what was wrong, the tool is not run, and the folder is removed.
- **After it runs:** the output is read as an MP4 and kept only if it is 1080×1920 and within half a second of the edit's length. It is then stored as an ordinary private MP4 of the item. The working folder is removed whatever happened, and the quota hold released. Folders left by a process that was killed are swept away once they are older than any render can be; only folders with Maple's own name are touched.
- **A failure says why in Maple's own words** (the tool is missing, a source is gone, it took too long, the result was the wrong size). What the tool printed goes to the server's log and never to the record or the screen.
- A render that was queued for 45 minutes and never started, or running for 20 minutes, is closed as failed. It sent nothing anywhere, so it is simply made again.
- A finished render of the saved edit can be attached to the channel draft as its final MP4 with the existing route, with the same recorded override when the stills are not approved.

### Sound tracks

- A person can add their own music to an item as an **MP3 or an M4A (AAC)** file of up to 20 MiB. No other sound type is taken.
- The file goes through the item's ordinary upload, with the same permission, quota and private storage as any other file. It is told by what it holds, never by its name: an MP3 by its tag or its first frame, an M4A by its container, and then read again when it is added as a track, when it must have sound in it, no picture, and last between one second and ten minutes.
- It is never served with a type a browser would run: it is sent as `audio/mpeg` or `audio/mp4` with `nosniff`, a sandboxing policy and as a file to save, not to open in the page.
- A track is shown only as a named file with its length. The name is kept for showing, with control characters and path separators taken out; it never becomes part of a path. An MP3's length is exact when the file carries a frame count and otherwise worked out from its size and bit rate, and is then shown as "about".
- **A track is never a review attachment.** The route that sets a draft's attachments refuses it.
- **Rights.** A track cannot be the sound of an edit until a person ticks that they own it or have licensed it for this video. Who ticked and when are recorded on the track (`rights: { by, at }`); the first such record stands.
- The tracks of an item are in `content_reel_tracks`, keyed by the asset's ID.

### The beat of a track

- Where the server has the video tool, the beat of a track is looked for when it is added. The tool turns the track into plain mono samples in a working folder, Maple's own code estimates the tempo from them, and the folder is removed. Nothing is sent anywhere.
- The estimate looks only at how loud the music is over time: sudden rises are onsets, the tempo is the spacing at which they repeat, and one evenly spaced grid is fitted to the whole track. It is called **steady** only when that grid stands out clearly and each half of the track, held to the same grid, lands on the same beats.
- On trials: click tracks at 90, 120 and 128 beats a minute were found to within 0.01 of a beat a minute and about 15 ms; a track whose tempo changes half way, one that drifts, loosely played beats, noise and speech-like sound were all reported as not steady; the music under the phone ad made by hand on 8 December read as steady at 104 beats a minute, and the talking video as not steady. Whether 104 is the true tempo of that track was not checked by ear.
- **Snapping is something a person does, not something that happens.** When the edit's sound is a track with a steady beat, the screen offers "Snap the cuts to the beat". Pressing it moves each cut's end to the nearest beat where that leaves the cut a usable length inside its source; any cut can be changed afterwards. Nothing is snapped to a beat that is not steady, and nothing is snapped unless the button is pressed.

### Who may do what

- **Read** the edit and its renders: anyone who can read the reel.
- **Save** the edit: `content.update` on the item.
- **Render**: `content.update` and `content.upload` on the item. No generation right is needed and the generation project limit does not apply, because nothing is generated.

### Routes

All under `/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/edit`.

| Method and path | Who | What |
| --- | --- | --- |
| `GET` | `content.read` | The saved edit, the takes and images it can be made from, the five latest renders, the limits, whether this server has the video tool and what it lacks, and what the caller may do. |
| `PUT` | `content.update` | `{ revision, edit: { cuts: [{ id, source: { kind: "take", takeId } \| { kind: "image", assetId }, inMs, outMs, speed, overlay?: { assetId, fadeMs }, join: "cut" \| "dissolve", joinMs? }], sound: { kind: "none" } \| { kind: "asset", assetId, startMs } } }`. `revision` is 0 for the first save. |
| `POST /renders` | `content.update`, `content.upload` | `{ eventId, revision }` → 202. 409 with the reason when the server has no usable video tool. |
| `POST /tracks` | `content.update`, `content.upload` | `{ assetId, name }`: adds an MP3 or M4A already uploaded to the item as a sound track. |
| `POST /tracks/rights` | `content.update` | `{ assetId, confirmed: true }`: records who says they may use the track, and when. |
| `POST /tracks/beats` | `content.update` | `{ assetId }`: finds the track's beat on the server. 409 with the reason when there is no video tool. |

### Backup and recovery

Backup manifests are now version 12 and authenticate `content_reel_edits`, `content_reel_renders` and `content_reel_tracks`; older manifests refuse a restore that holds such records. A track must be an MP3 or M4A filed under its creative, and is kept through offline cleanup whether or not an edit uses it yet. Verification holds an edit to an existing creative and well-formed names, and a render to a finished MP4 filed under its creative exactly when it is rendered. Offline cleanup never reclaims a finished video or a card, overlay or sound file a saved edit names. A restored queued or running render is closed as failed, to be made again. Working files are never part of a backup.

### Verified

- `reel-edit.test.ts` (22 tests; the sound tracks, the rights record, the beat and the per-source checks are among them): the capability check against stand-in listings (present, lacking an encoder and a filter, not ffmpeg, not answering, not installed); a program run with its arguments as given, killed at its time limit, with bounded output; the edit's rules and limits; the exact argument list for a small edit; a render with a stand-in for the tool (one run, the working folder, generated names only, the gate not held, nothing left behind, nothing charged); each failure in words with the tool's output kept out; one render per reel and one for the server; the fallback without a dissolve filter; the restore gate; stale renders and folders; access.
- **One real render**, in the same test file, with the ffmpeg on the build machine (Homebrew ffmpeg 9.0.1, which has every required filter and `xfade`): two clips with sound, a card with a half-transparent overlay, two dissolves and a sound track came out as one 1080×1920, 30 fps, H.264 and AAC file of 3.70 seconds, as the edit asked. In the same test a real M4A with a click on every beat was added as a track, its beat found by the real tool (120 beats a minute, steady), and used as the sound of a second render. The test is skipped on a machine without ffmpeg.
- `reel-edit-recovery.test.ts` (5) and the frontend `reel-edit.test.mjs` (8): the first edit from the chosen takes, the edit checked in words, what is sent, and the drawing of overlays and cards inside the margins.

### Not verified

- **Nothing has run against ffmpeg 6.1.1**, the version on the release server. The real renders used 9.0.1. Every option and filter used was then read in the 6.1 sources (see the review section below), except the stop-on-error flag and that naming the MP4 reader by one of its names selects it, which are long-standing. A first render on the server is still the real test.
- A render has been made from the three real generated takes (25.8 seconds, as planned), but not yet from a whole real video's worth.
- The edit screen has not been opened in a browser, so the canvas drawing of overlays and cards has been checked against a stand-in canvas only. See "Checked in a browser" at the end of this document: it has since been opened and used in one.
- How long a render takes on the shared server, and what it does to the other services there, is not measured. It is limited to two threads and low priority.

### Not in this pass

- **WAV and other sound types.** Only MP3 and M4A are taken.
- **Playing a track on the screen.** A track is shown as a named file with its length and is heard in the render.
- **Whip-blur and speed ramps** (optional filters, to go behind the capability check), each cut's own sound mixed across cuts, and loudness levelling.
- **A generated transition between two shots** in the provider's first-and-last-frame mode. It needs a frame cut from a take and a paid request.
- **An output larger than 25 MiB.** See below.

### Changes after an independent review of the clips and the edit (8 December 2026)

An independent review of the clips, the edit and the music found two blockers and eight things to fix. All are fixed, each in a commit of its own.

**A backup taken while a request or a render is out now verifies.** Room in the storage quota is held for a clip while its request is out, and for a render while it runs. The backup's inspection accepted only resumable uploads as a reason for held room, so a nightly backup taken at such a moment would have failed verification on restore. Inspection now accepts room held for a still or a clip whose request was sent, or for a running render, but only against the record that explains it and only for exactly its amount. A render's ticket is made from the render's ID, the same way in the application and in the backup tooling, and is given back when a render whose worker stopped is closed. A clip request is claimed before room is set aside for it.

**A dissolve after a hard cut renders.** A concatenation answers in a timebase of its own, and the cross-fade filter refuses two inputs whose timebases differ. Cut, cut, dissolve into an end card, the ordinary shape of an ad, failed. The joined picture is now put back on the reel's frame rate after every concatenation and after every overlay. A real render covers hard cuts followed by a dissolve, and a dissolve with hard cuts on both sides; that test failed before the change.

**What the video tool is given.**
- Every input is opened from a local file only (`-protocol_whitelist file`), by the one reader for the kind of file Maple has already read it to be (`-f mov`, `mp3`, `png_pipe` or `jpeg_pipe`).
- Cards and overlays are PNG or JPEG only. A WebP's header and its picture can disagree about its size.
- Each input has a ceiling on the pixels of a frame (`-max_pixels`): the reel's frame for an image, 4096 by 4096 for a take, each with 64 pixels a side for the padding a decoder adds. Found on a real run: at exactly 1080 by 1920 the tool refuses its own frame, because it holds it as 1088 by 1920.
- Each image is decoded once on its own, stopping at the first error, before the render starts. Found on a real run: an image the tool could not decode was retried under the loop for as long as the render was allowed to run. The render itself is not told to stop at the first error (it was, briefly): in ffmpeg 6.1 one damaged packet in a real-world MP3 would then fail the whole video.
- The filter graph and the encoder have two threads each and each input's decoder one. The thread count used to sit before the first input, where it limited only that input's decoder.
- The child process is told nothing of the server's own environment.
- A source is copied into the working folder up to 25 MiB, the most Maple's own server path stores for one file.

**Checked against ffmpeg 6.1.** Read in the 6.1 sources: `-filter_complex_threads`; `threads` and `max_pixels` as decoding and encoding options; `protocol_whitelist` as an input option; the `mov` and `mp3` readers' names; the `png_pipe` and `jpeg_pipe` readers, their `loop` and `framerate` options and the code that loops a single image; `xfade`'s `transition`, `duration` and `offset` and its refusal of inputs whose timebases differ; that `concat` answers in a timebase of 1/1000000; that `fps` sets the timebase to the frame rate; and the other filters and output options used. Not read there: `-xerror`, and that `-f mov` selects the reader whose list of names includes it. Nothing has run on a 6.1 build.

**What a reader sees.** Someone who did not make a take and may not see generation costs sees the words a transcript heard and how they differ from the script, one fixed sentence when the check failed, and nothing of the tokens it used or of whether a request was charged. Why a check failed can quote the provider and say how the person's balance stands; that is for the person whose key it was.

**The rest.**
- "Attach it as the final MP4" needs the same tick as uploading one when the stills are not approved.
- One beat is looked for at a time in a process, from the first three minutes of a track; a second request while one runs is refused and can be made again. The estimate itself took 47 ms for three minutes of sound when measured here.
- A reel keeps its three newest finished videos and any that is attached to a channel draft, an approved version or a publication, or that an edit, a take or another render names. When a new one is stored, each older one is dropped, under the write gate. One whose bytes are in Maple's own database loses its file, its share of the quota and its record. One held in remote storage, which is every render in production, is archived instead: see "Older renders in remote storage are archived" below. Only a file that is in both places (a mirrored copy, from before remote storage was the only store), or one whose removal failed, still waits, marked with its size, and the screen says how many are waiting and what they take.
- The images of an edit are read before the write gate is entered. A cut asked for a little past the end of its take is held to the take. A request's ID is written down as soon as the provider gives one. An answer with no video that does not say the request completed is of unknown outcome, not blocked. The limits note says only what was observed. The staging path is made absolute.

**Memory.** There is no address-space limit on the video tool's process: too low a limit fails honest renders, and its real use on the server's build is not measured. What it can ask for is bounded instead. A picture or a take is refused as a cut when covering the frame would scale it past four times the frame's area (a 1080 by 4 image would otherwise be scaled to about 518,400 by 1,920 before the crop); an image file must be one image and nothing more, ending at a PNG's closing chunk or a JPEG's end marker; every input has a pixel ceiling; and where the system has one, the process is marked as the first to stop when memory runs short.

### The 25 MiB ceiling, and what raising it would take

A finished video is at most 25 MiB because that is what Maple's server-side store takes for one file written by the server itself. The render holds to it with a bitrate ceiling worked out from the edit's length: about 6 Mbps up to half a minute, about 3 Mbps at one minute, about 1 Mbps at three. For a 1080×1920 ad, 3 Mbps is at the low end and 1 Mbps is poor.

Raising it would take:
- A larger limit for a file the server stores itself. `upload` in `assets.ts` caps every file at 25 MiB; browser uploads of MP4 already go up to 250 MiB, but through the chunked upload sessions, which are built for a browser sending parts. The render would need either its own path into the store with a higher cap for a file Maple has read as an MP4, or to feed the chunked path from the server.
- The same limit raised in the render (`editLimits.outputBytes`, which also sets the bitrate ceiling and the tool's own file-size stop) and in the quota hold it takes while it runs.
- A check that private storage, the encrypted recovery copy and the backup tooling handle the larger file: each already handles 250 MiB MP4s from uploads, so this is a check and not new work.
- More free disk under the staging path while a render runs, and a look at render time on the shared server, since a higher bitrate at the same preset costs little more time but a longer edit costs more.

## Templates and the product library

Built on 8 December 2026, on top of the clips and the edit. A template is how a person who has a product and a few words gets from nothing to a storyboard, a clip plan and an edit without writing a shot list. The product library is what makes the second video for a product cost less than the first.

Nothing in this part sends anything to a provider or spends anything. Starting from a template fills in a reel; the clips it plans are estimated, confirmed and generated under Clips exactly as any clips are, with the person's own video connection.

### The product library

A project keeps its products in `content_products`: for each a name, up to 6 photos, one logo, and up to 40 clips kept from earlier videos.

- **A product's files are its own.** They are ordinary private assets filed under the product's ID, the way a character's images are filed under the character. Quota, storage and backups treat them like any other file.
- **Nothing is uploaded to the library directly.** A photo or a logo is uploaded to a creative as any image is, then kept in the library by a copy made on the server, after the same checks a product image passes anywhere else (a PNG, JPEG or WebP of 4 MiB or less, 64 to 4096 pixels a side, one the person can open). On the screen this is one button: "Add a photo".
- **A clip is kept by a person, from a take.** Under Clips, a silent take of a template shot that can be reused has "Keep for this product". That copies the take's MP4 into the library. What the clip is filed under (the template's shot, its kind and its name) is decided on the server from the reel's recipe and the take's scene, never taken from the request, and the clip records what its take was made from. A take that is outdated, or that itself came from the library, is not kept. A person presses it, so a person has looked at every clip in the library. A talking take is never kept: it is made for one script.
- **Using the library is a copy too.** When a template is started, the product's photos (at most three, the number that travels with a clip) are copied into the creative, and each reusable clip made for exactly that shot is copied in and recorded as a take. A generation or a render only ever reads the creative's own files.
- **Taking something out** removes it from the product's list. The file is reclaimed by the offline cleanup, like any file nothing names.
- **The name is never sent to a model.** It is drawn by Maple as text on the end card, and is in the cut list only: the end card's scene has no on-screen text in the storyboard, because a storyboard's on-screen text is sent to the image model as scene data when stills are generated. A video model given a name tries to write it, badly.
- **The logo is placed, never generated.** When a template is started the product's logo is copied into the creative, and the edit screen sets that stored picture above the name on the end card, at its own proportions.

Every change is guarded by the product's revision, so two people cannot overwrite each other.

### What a template is

A template is a shot list in code (`reel-templates.ts`), with two parts:

- **The shots**: what each clip shows, how long it is, what moves, whether it is a product-only shot, a scenery shot, hands, the presenter, a talking take or a card, and whether a clip from the product's library can stand in for it.
- **The cuts**: which shot each cut is from, from where to where, at what speed, which line of text is laid over it and where, and how it joins the cut before.

Two or three cuts come from one take, because a second of generated video costs the same whether one cut or three use it.

The blanks a person fills are the product (from the library), the presenter (an approved character, or none where the template allows it), the setting, and a few lines of wording. Each line says on the screen who will read it: drawn by Maple as text, spoken by the presenter, or part of what the clip is asked to show. The setting and every line, the ones Maple draws included, are checked for a real person's name or likeness, as all clip wording is. What a person types is put into the shot wording exactly as typed.

### The two built in

| | Product ad, fast cuts to music | Presenter talks about the product |
| --- | --- | --- |
| Finished video | about 22 s in 15 cuts | about 27 s in 8 cuts |
| Generated | 8 silent clips, 31 s | 1 talking take of 25 s (15 s, then 10 s continuing it) and 3 silent clips, 38 s in all |
| Expected cost at the published rate | about $2.15 | about $2.77, which includes the first step's video charged as input to the second step of the talking take |
| Presenter | optional: without one, the shot is hands holding the product | required |
| Sound | the person's own track, added in the edit; cuts can be snapped to its beat | the presenter's own voice, running under the cutaways |
| Shots a library clip can stand in for | the four black-studio product shots and the empty place | the product standing in the place |
| Text | an opening line, three points, a closing line, and the name on an end card | the name on an end card |

Both are version 1. The figures are worked out from the shot list and the provider's rate, and shown per template before one is chosen; the estimate under Clips is the one that counts.

### The wording that fixed the first videos

The first videos were made by hand on 8 December 2026 and went wrong in the same few ways more than once. The words that fixed each are constants in `reel-templates.ts` and are in every shot they apply to:

- **People appeared in "black studio" product shots.** The background is now described as a void and people are ruled out by name: "a seamless pure black background, an empty black void with nothing behind the subject: no people, no figures, no silhouettes, no room, no windows".
- **A second, invented product appeared beside the real one.** "Only one product in the frame: the product from the product reference pictures."
- **The back of a phone was drawn on its screen side.** A model invents a side it was not shown, so: "Show only the sides of the product that its reference pictures show, and do not invent what any other side is. If the product has a screen, the screen shows a soft abstract glow and nothing readable."
- **Another maker's logo appeared on a generated object.** The clip rules already forbid it; the look of both templates repeats it: "No other maker's logo, name or lettering on anything in the frame."
- **Text had nowhere to go.** Each shot that carries text says which part of the frame to keep clean, "because text is laid over it later". Maple draws the text; the model is never asked to.
- **Hands grew faces and bodies.** "Hands only: no face and no body in the frame."

A test holds every shot of both templates to these lines, and checks that none of the wording reads as a real person to Maple's own check.

### Starting a reel from a template

`POST …/reel/:channel/template` with the template, the product, the presenter if any, the setting, the wording, the creative's revision and `confirmed: true`.

1. The request is checked: the person may change the creative and add files to it, the revision is the one they saw, the product has at least one photo, the presenter is an approved character of the project, and the blanks are filled and within their lengths.
2. The product's photos are copied into the creative, and its logo when it has one.
3. The storyboard is saved through the ordinary storyboard save, so the earlier one stays in the saved versions and an approved draft goes back to review as it would for any change.
4. The clip plan (how each scene becomes a clip, and the look they share) and the recipe are saved on the reel. The recipe is the cut list with the blanks filled in, the product, the presenter, the copied photos and the copied logo; it is `reels.<channel>.template`.
5. Each shot the product's library holds a clip for is filled, if the clip was made for exactly that shot: kept for this template's shot, from a take whose scene, plan and look were what this reel's are now. The clip is copied into the creative and recorded as a take of that scene, marked as coming from the library, with no provider and no cost. A clip of one place does not fill the same shot of a reel set somewhere else.

It answers with the reel as any write to it does, and with what it did: how many shots came from the library and how many clips and seconds are left to generate.

It replaces the storyboard and the clip plan, which is why the screen asks first when the reel already has a storyboard. Takes already made stay stored; those of scenes that no longer exist are simply no longer shown.

All of it is written under the content write gate, and nothing is written while a backup or a restore has writes paused. The storyboard is saved before anything is copied. If a later step fails, the copies made for it are taken away again (record, bytes and quota), so a retry leaves nothing behind; the reel may then have the template's storyboard without its plan, and starting from the template again puts it right.

A template scene's ID carries the product (`t-<shot>-<last six characters of the product's ID>`). A reel started again for another product therefore has scenes of its own: the first product's takes and choices are not shown, chosen or cut under the second product's name and logo. They are still stored, and come back if the reel is started for the first product again.

### After that

- **Clips.** The screen opens with the template's presenter and the product's photos already chosen; both can be changed before the cost is confirmed. "Generate clips with AI" covers every scene without a current take, so shots filled from the library are not generated or paid for again.
- **A shot filled from the library says so.** Its take reads "from the product library, no cost this time", and the scene says that nothing was generated or charged for it this time. "Generate a fresh take" makes a new one for that scene, with its cost shown first like any clip; the library take stays as a take beside it.
- **The edit.** "Build the edit from the template" makes the cuts from the recipe and the takes chosen so far. The lines of text and the end card are drawn by Maple's renderer in the browser and uploaded as images, as all text in an edit is. The end card carries the product's logo above its name when the library has one; if the logo cannot be read, the card is text only and the screen says so. A shot with no chosen take is left out and named. A take that came out shorter than a cut needs is used as far as it goes.
- **Lips and voice.** In the talking template the talking take's sound runs under the whole video. Its cuts therefore start where the video has got to, whatever was left out before them, so the presenter's lips stay with the voice.
- **Sound.** The fast-cuts template takes the first track of the item that someone has said they may use, or says to add one.

Everything a template made can be changed afterwards with the ordinary storyboard, plan and edit screens.

### Who may do what

| Action | Needs |
| --- | --- |
| See the library's list and the templates | `content.read` in the project |
| Fetch one of the library's files | `content.read` and `content.download` in the project, as for any stored file |
| Add or rename a product; take a file out | `content.update` in the project |
| Keep a photo, a logo or a clip | `content.update` and `content.upload` in the project, because it stores a file; and the right to read and download the creative it comes from |
| Start a reel from a template | `content.update` and `content.upload` on the creative, `content.read` in the project; an approved character where a presenter is chosen |

No generation right is needed for any of it, because nothing is generated. Generating the clips afterwards needs what generating clips always needs.

### Routes

All under `/api/v1/content/projects/:projectId` and in the route manifest.

| Route | Does |
| --- | --- |
| `GET /products` | The library, its limits, and whether the caller may change it |
| `POST /products` | Adds a product |
| `PATCH /products/:productId` | Renames it |
| `POST /products/:productId/images` | Keeps an image of a creative as a photo or the logo |
| `POST /products/:productId/clips` | Keeps a stored take as a clip |
| `POST /products/:productId/remove` | Takes a photo, the logo or a clip out |
| `GET /products/:productId/files/:assetId` | Serves one of the product's files |
| `GET /reel-templates` | The templates, with what each generates and is expected to cost |
| `POST /items/:itemId/reel/:channel/template` | Starts a reel from a template |

### Backup and recovery

Backup manifests of version 12 now also authenticate `content_products`. Version 12 has not left this branch, so no backup exists that this changes. A product's files are accepted with the product as their parent, as a character's are. Each file a product names must be filed under the product: a photo or logo as an image, a clip as an MP4. The offline cleanup keeps every file the library names and the photos a template copied into a creative for as long as the reel names them.

### Verified

- Backend tests (23 in `reel-templates.test.ts`, 4 in `product-library-recovery.test.ts`): the library's limits, copies, access and file route; both templates' shape, cost and wording; the blanks and their refusals; starting a reel, with and without a presenter and with library clips; that the ordinary estimate accepts the result unchanged and leaves out shots filled from the library; the route; backup, verification and cleanup.
- Frontend tests (7 in `reel-template.test.mjs`): the cost lines, the checks on the blanks, the request, and the edit built from a recipe, including the talking take staying in step with its voice when a cutaway is missing.
- Nothing was sent to a provider by any of it.

### Not verified

- **No video has been made from a template.** The shot wording is carried from the videos made by hand, but the two templates as written have not been generated. A first paid run of the fast-cuts template is about $2.15 on a person's own key.
- The screens were opened and used in a browser on 8 December 2026 against stand-ins for the providers (see "Checked in a browser" below). The logo on the end card was seen in a real render.
- Whether a product-only clip made for one video looks right in the next, since the look is the same but the light is whatever the model chose.

### Not in this pass

- **Templates a person can edit, in settings.** Both templates are in code. The shape is ready for stored templates: a template is data, and the recipe saved on a reel is already a copy of it with the blanks filled.
- **Keeping a take for a product from a reel that was not started from a template**, and choosing which library clip fills a shot when several were kept (the newest is used).
- **Choosing which three photos travel with the clips** when a product has more; the first three are copied.
- **Removing a product.** Its files can be taken out one by one.
- **Placing the logo anywhere but the end card**, and choosing where on the card it sits.

### A longer variant, as a follow-up

The built-in product ad is about 22 seconds because that is the cheap default. A longer one, about 45 seconds in about 30 cuts like the video first made by hand, is a second template and not a setting of this one:

- **The hand-made one** was 47 seconds in 32 shots with one clip to a cut. It cost about $7 clean and $9.54 with the exploration, on Gemini Omni Flash at the rate above.
- **As a template with two cuts to a take** it needs about 15 clips of 4 seconds: about 60 seconds generated, about $4.20 at the published rate before any retake. A talking take in it adds its own seconds and the input charge of its later steps.
- **It does not fit one run.** A run is capped at 12 requests and 90 seconds, so it takes two runs at least.
- **It can exceed Google's daily limit on a new key.** The first paid tier refused a request at 40 requests a day on 8 December 2026. Fifteen clips with one retake each are 30 requests; with two each, 45. At one clip to a cut, as the hand-made video was, 32 clips with any retakes are over 40. So on a new key a long ad can take two days, and the template should say so before it is started.
- **The library matters more.** Product-only and scenery shots are about half of such an ad; kept in the library, the second long ad for a product generates about half as much.

Nothing of this is built.

## The switch for video generation

Generating video with a person's own provider account sends a person's wording and images to Google. That is new, so it is **off unless the API's environment says `CONTENT_VIDEO_CLIPS_ENABLED=true`**. The code can be released with it unset.

| | With the switch off |
| --- | --- |
| The video connection card (My connections) | Not shown. If the person saved a key earlier, the card shows it with one button, "Remove the key", and says the key is not used. |
| Adding or testing a key | Refused with one sentence; nothing is sent to Google. |
| Clips on a reel with no takes | The Clips block is not shown, nor is the edit block, which has nothing to work with. |
| Clips on a reel that has takes | Shown without any action that sends anything: no generate, no plan, no "Look again". A take can still be chosen, edited and rendered. |
| Estimate, run, "Look again" by the API | 409 with the same sentence. A run queued before the switch was turned off ends unsent. |
| The transcript check | Never asked for: it only follows a stored clip of a run. |
| Templates | The panel is not shown; the list is empty and applying one is refused. |
| The product library | Reachable only through the template panel, so not shown. Its routes still answer; they send nothing anywhere. |

Not behind this switch, and why:

- **Stills.** They use the image provider Maple already uses and are governed by what already governs it: content generation enabled for the project, the company's image connector enabled with its key, the one project generation is allowed for, and the person's right to run generation. With the image connector off, the cost check answers that the connector must be enabled in Settings, and nothing is generated.
- **The edit and the render.** They send nothing to anyone. A render needs ffmpeg on the server and private uploads enabled; without either the screen says which is missing. With video generation off no reel in production has takes, so nobody reaches a render until the switch is on.

## For the release

**Environment.** One new name, and nothing that must be set:

| Name | Default | What it does |
| --- | --- | --- |
| `CONTENT_VIDEO_CLIPS_ENABLED` | unset: off | `true` switches on video generation with a person's own key, the transcript check and the templates |
| `CONTENT_FFMPEG_PATH` | unset | An absolute path to ffmpeg, tried first. Not needed on the release server: `/usr/bin/ffmpeg` is the second place looked |
| `CONTENT_STAGING_PATH` | existing; else the system's temporary folder | Where a render's working folder is made. Made absolute. Needs room for the sources and the result, at most a few hundred MiB while one render runs |
| `CONTENT_WORKSPACE_ENABLED`, `CONTENT_PRIVATE_UPLOADS_ENABLED` and the recovery flags, `CONTENT_QUOTA_BYTES`, `APP_ENCRYPTION_KEY` | existing | Unchanged. The workers for stills, clips and renders run only where the workspace is enabled; a person's key is sealed with the existing encryption key |

No package was added and no data needs migrating. New collections and their indexes are created on first use.

**ffmpeg.** `/usr/bin/ffmpeg` 6.1.1 is installed and has what the capability check asks for among what was read there (the encoders and the filters). The check also asks for four readers (`mov`, `mp3`, `png_pipe`, `jpeg_pipe`); the first render attempt, or `ffmpeg -hide_banner -demuxers`, will say if one is missing. Nothing has rendered on that build yet.

**Backups.** The backup manifest goes from schema 9, which the tooling before video wrote, to 13 (10 stills, 11 clips, 12 edits, renders, sound tracks and the product library, 13 archived renders). The release of 8 December (`a29e4e8`) writes schema 12; schema 13 comes with the change that archives older renders, and adds a rule and no collection. The nightly run must use the `operations/content` tooling of this release, which it does if it runs from the release checkout.

- **New tooling, old backups.** A backup taken before the release (schema 9 or earlier) still verifies and restores with the new tooling. It refuses only if the restored database holds records in the new collections, which such a backup cannot vouch for.
- **Old tooling, new backups: no.** The released tooling accepts schemas 1 to 9 and refuses anything else with "Expected source database and backup manifest are required". A backup taken by this release cannot be verified or restored by the previous release's tooling.
- **So for a rollback:** roll back the application if needed, but keep this release's `operations/content` folder for backups and restores, or restore from a backup taken before the release. The tooling does not depend on the running application.
- **If the old tooling must take a backup after a rollback:** it will write a schema 9 manifest that does not vouch for the new collections. It will refuse outright if any asset is filed under a product, which the old tooling sees as a file with no parent. With video generation left off there are no products, clips, edits or renders in production, and the only new records are stills, whose files belong to their creatives as before.
- **Held room.** A backup taken while a clip is being generated or a video put together verifies with the new tooling (see the review section above). The old tooling would refuse it.

## Older renders in remote storage are archived

Decided on 8 December 2026 as a safe default the owner can change later. Production keeps every file in remote storage only (`CONTENT_R2_PRIMARY=true`), where a finished video has an original and an encrypted recovery copy. A render that fell out of a reel's newest three could not be deleted there, because a retained backup may name its recovery copy and must still restore, so it stayed and kept filling the quota. This was what blocked switching video on.

**What happens now.** When a new render is stored and an older one is no longer among the newest three, is not attached to a draft, an approved version or a publication, and is not named by anything else, it is archived:

- its remote original and its recovery copy stay exactly where they are, and stay in every backup's list of remote objects, so verification is as strict as for a video in use;
- its record stays, marked `archived` with the time and the file's size, and the file's record is marked with the render it belongs to;
- it is no longer offered on the edit screen, the file is no longer served (the download route answers 404), and it can no longer be attached to a draft, by the reel's own "attach" or with other files;
- its bytes come off the content quota. It holds no reservation, so it never counted against the staging allowance (`CONTENT_STAGING_QUOTA_BYTES` limits reservations only).

An archived render is not brought back. A person who wants an older video keeps it by attaching it or downloading it while it is one of the newest three; the screen says so.

**What is not archived.** A render whose bytes are in Maple's own database is deleted, as before: nothing local is ever left uncounted. A file that is in both places waits, visibly and counted, as before. Only a video held in remote storage alone can be stored and not counted.

**The order of the steps, and why.** The quota and the two records are three documents, and this database has no transaction across them. So the quota carries a note for each archiving in progress (`archiving.<assetId>`: a phase, the size, the render, and a random value set when the note is written), and every change of the note is one conditional write:

1. a note is written, in the phase `claimed`. The bytes are still counted;
2. the file is marked, and from that moment it is not served and cannot be attached;
3. the item is read. If the file is in use, or a save has just taken hold of it, the archiving is given up: the note moves to `aborting`, the mark comes off, and the note is removed;
4. otherwise the note moves to `uncharged` in the same write that takes the bytes off the quota. That write is conditional on the note still being `claimed`, so it happens exactly once;
5. the render is marked archived;
6. the note is removed.

Any worker may carry a note forward from wherever it stands, and several may at once: the render's own worker when it stores a new video, and the scheduler at every tick (`finishArchives`), which is how work that stopped between two steps is finished. Each step is either a conditional write on the note or a write that is the same when repeated. The random value is named in every write, so a worker that was held up cannot act on a later note for the same file; and a note found for a render that is archived already is removed without taking anything off a second time, which is always recognised because a render is marked archived before its note is removed.

A save that names a video holds it first, for ten minutes, and a held file is not marked. Three saves can name a video of an item, and all three hold it: attaching it as the final MP4, putting it on a draft with other files, and putting it on a video slide of the item's deck. Once a file is marked no new save can name it, so the look at the item in step 3 is final. The hold is written and read by the database's own clock, so two servers whose clocks differ agree on it. It is still the one place that leans on time: a save that took hold of a file and then stood still for more than ten minutes before writing would not be seen. A save is a handful of database calls inside one request. Closing that by state was considered and not built: it means bumping the item's revision at every archive, which would answer "This creative changed. Reload before saving." to whoever is editing the storyboard each time their own render finishes.

**The mark on the file belongs to one note.** The mark carries the note's random value, and is taken off only by that value. A worker that was held up while giving up cannot take off the mark of a later, finished archive. A worker that marks a file and then finds its note gone takes its own mark off again; if it stops before it can, the mark is found the next time the archived renders are looked over (at a process's first tick and every ten minutes) and taken off, because a mark with no open note and no archived render had nothing taken off the quota under it. Until then such a file is not served and `inspect` refuses it.

**What counts as in use.** One function in the application (`assetInUse` in `reel-edit.ts`) and one in the tooling (`archivedInUse` in `operations/content/media.mjs`) look in the same places: a channel draft, a version sent for review, a publication, a history entry; a slide of the item's deck and of each of its ten kept earlier versions; the result of a generation job; the photos and logo of the template a reel was started from; a still, a strip, a stills run and the pictures they were made with; a take, a clip run and the pictures they were made with; another render; a sound track; the sound, a card or an overlay of a saved edit. A test names the file in each of the twenty-four places in turn and requires both to say "in use", and both to say "not" once it is taken away again. The first version of this looked only at drafts, renders, edits and takes on the application's side, so a video on a slide could be archived while in use; that was found in review.

**Renders are made with the video switch off.** Saving an edit and rendering it are not behind `CONTENT_VIDEO_CLIPS_ENABLED`: an edit of uploaded images and a sound track renders without any generated clip. So archiving is in effect as soon as this is deployed, whatever the switch says.

**What the backup tooling accepts.** `inspect` and `verify` hold the quota to every stored byte except the videos of archived renders, and accept nothing else as stored and not counted:

- the file must be held in remote storage, be an MP4, and carry the mark; the mark must name a rendered render of the same creative that names this file and is archived for exactly the file's size, or, while the archiving is in progress, be explained by the quota's note for that render;
- nothing else may name it, in any of the places listed under "What counts as in use" above;
- in progress, the bytes are off the quota exactly when the note says `uncharged`, which it comes to say in the write that takes them off, so a backup taken between any two steps adds up, and the other total is refused at every step;
- a note must be in one of the three phases and name a video held in remote storage, of exactly its size; once it says `uncharged`, that video must carry the mark made under that very note;
- the uncounted file must be no larger than one render may be (25 MiB), have its recovery copy recorded, and be exactly the size its render recorded when it stored it; its mark must carry a note's value;
- a local file with the mark, an archived render with no marked file, one that records another size, and one that is also waiting to be removed are all refused.

Offline reconciliation rebuilds the quota without archived videos, and settles archiving that was interrupted as not archived (the video is counted again; the live application archives it again at the next render of that reel). The manifest is schema 13: it adds no collection, and a schema 1 to 12 restore refuses archived renders, which it cannot vouch for. The released tooling (schema 12) refuses a schema 13 manifest outright; and given a database with an archived render it would refuse on the quota total, so it fails closed either way.

**What it costs.** Remote storage grows by one finished video and its recovery copy for every render past a reel's third: up to 25 MiB each for the original and 25 MiB and 36 bytes for the recovery copy, so at most about 50 MiB a render, and about 25 MiB if only the recovery copy is counted. A hundred renders of one reel is at most about 5 GiB. Nothing bounds this today: the content quota no longer counts these files, and there is no other limit on them. The number of archived renders and their bytes are in `inspect`'s result (`archived`), which is the figure to watch. Both remote objects are kept because verification checks both for every file; keeping the recovery copy alone would halve the cost, and would need `verify` and the single-file restore to be taught that an archived video has no original. That is not built.

**What a later deletion rule would need.** Deleting an archived render's remote copies is safe only once no retained backup names them. `docs/platform/r2-private-storage.md` forbids expiring a per-asset recovery object while any current or retained database backup references it, and remote backup archives are not expired at all today. So a rule needs, in order: a retention period for remote backup archives, with their deletion; then, for an archived render older than the oldest retained backup, removal of its two remote objects, its file record and its render record, by an operator's tool that runs with the write gate held and checks the backups first. The archived mark already says which files such a tool may consider and when each was archived. None of that is built.

**For the owner to look at.** Nothing in the Terms or privacy draft for video says an older video is deleted. If any other notice says that content removed from Maple is deleted at once, it would not be true of an archived render, which is kept in backup storage like the backups themselves.

**Verified.** `reel-edit.test.ts`: an older render in remote storage is archived with the quota exact to the byte, is not offered, served or attachable, and is not counted twice; a held file is not archived; a local render is still deleted; archiving stopped at each step is finished with four workers at once and the bytes come off once; a note begun late for an archived render takes nothing off; a file found on a draft is given back. With the once-only condition taken out of the quota write, that test fails (the quota goes below zero), so it does test it. A mark is taken off only by the note it was made under, and one that no note explains is cleared, a mark with no value at all included; an archived render marked as waiting loses that mark; a render the version before left waiting for a remote file is archived at the next look, and one that is on a draft is not. A video on a slide of the deck, or of a kept version, is not archived, and an archived one cannot be put on a slide. The application and the tooling agree on "in use" in each of twenty-four places. A save and the archiving of the same video run at once end one way or the other. An archived file is not handed over by `download`, `assetBytes` or `saveAssetTo`. `r2-primary-recovery.test.ts`: an archived video is counted as stored and not charged with both remote copies still verified; twenty-four ways of being stored and not charged without being exactly that are each refused, a file larger than a render may be and one with no recovery copy recorded among them; nine states of archiving, the giving up and the late note included, each add up, and ten with the other total or an unexplained mark are refused; offline reconciliation settles both ways, takes off a waiting mark left by a rolled-back application, counts again an archived video found on a draft or a slide, and counts again each archive that inspection would refuse (a mark under no note, a size the render did not record, a mark with no time); an archived render of a removed item is accepted; a schema 12 manifest is refused.

**Offline reconciliation keeps only what inspection accepts.** It decides whether a file stays archived with the very function inspection uses, with no note open, and then asks whether anything names it. Anything short of that is counted again. So a mark that an earlier build of this work wrote without a note's value, which only a scratch database can hold, is counted again and not left for inspection to refuse.

**Renders that were already waiting.** The version released on 8 December leaves a render past the newest three waiting, still counted, when its file is in remote storage. Those are archived when the archived renders are next looked over, which is at a process's first tick after the deploy, so the room they take is given back then and not at the next render of each reel. One that is in use stops waiting and is kept; one whose file is also in Maple's own database goes on waiting as before. I chose this over a line in the release notes because it is six lines through the same path as any other archive.

**Known limits, all on the safe side or stated.**
- The ten-minute hold leans on time, as said above.
- Archived renders are never deleted. What bounds their growth is the limit of twenty renders per reel in any 24 hours (below).
- Rolling the application back without `reconcile-offline` on each side leaves an archived file that was attached under the older version answering 404 once the newer one runs again, until it is run.
- A generation job writes every slide of the deck into its result, and both the application and the tooling read that as naming the slide's video. So a video that was on a slide when a job ran stays in use, and is never archived, for as long as that job's record exists, even after the slide and its kept versions have moved on. It is counted in the quota throughout.

**Rolling back.** Once any render is archived, the application is rolled back, or forward again, only with every writer stopped and `reconcile-offline` run on each side, with that side's tooling. A version from before archiving does not know the marks: it lists an archived render again, serves and attaches its file, and at the next render of that reel marks it as waiting to be removed. Coming forward again, offline reconciliation takes that waiting mark off before it checks the records, and returns to counted any archived video that was put on a draft or a slide meanwhile; the live application also takes the waiting mark off at its first tick. Going back, the older tooling's reconciliation counts every stored byte, archived ones included, which is what that version expects. The older tooling cannot verify a schema 13 backup, as before.

**A limit on renders, added on 9 December 2026 at the owner's word.** One reel may start `rendersPerDay` (20) renders in any 24 hours; `queueReelRender` counts that reel's renders made in the last 24 hours, leaving out failed ones (they store nothing), and refuses the next with 429 and "This reel has been rendered 20 times in the last 24 hours. Try again later." A repeat of a request already accepted is still answered with its render. It deletes nothing, so archived renders still only grow: at about 50 MiB each that is at most about 1 GiB a day for one reel rendered without pause. It is per reel, not per person or project, and the window uses the application's clock. Tested in `reel-edit.test.ts`. The screen shows the refusal's sentence; it does not show how many renders are left.

**Not verified.** Nothing has run against real remote storage or on the release server: the tests mark a file's record as held remotely, and the recovery tests use a stand-in store. A save and the archiving of the same video are run at once in a test, four times with the save starting a little later each time, and the outcome is always one or the other; which order the database saw each time is not controlled. The workers in the tests are calls in one process, not separate processes. The routes for a product's file, a character's, a source's and the delivery to a publishing service are not each called with an archived file: all of them hand a file over through `download`, which is tested with one, as are the two functions the server reads files with.

## Two follow-ups to the templates (8 December 2026)

- **No still for the end card.** A template's last scene is a card that Maple draws when the video is put together. The stills screen no longer offers a still for it: it is left out of the cost check, refused by name ("Scene 9 is a card that Maple draws when the video is put together. It has no still."), shown as a card that needs no still, and left off the strip, whose tiles keep their scenes' numbers. A scene is drawn when the reel's template uses it as a card and no clip is planned for it; a person who plans a clip for it after all has made it an ordinary scene again. Three things to know:
  - This applies to template reels made before the change too, because they already carry both marks. A still that was already generated for an end card is no longer shown; its file stays stored.
  - Planning a clip for the end-card scene brings its still back, but the template's cut list still draws that scene as a card, so an edit built from the template uses neither the still nor the clip. Someone who wants a filmed ending replaces that cut by hand in the edit.
  - A stills run that was queued before the deploy and names the end card stops at its check before sending, with the reason above. Nothing is sent or charged for it; the other scenes are generated in a new run.
- **Product photos only where the product is.** A run's product pictures used to go with every clip. The ad template's shot of the place alone is written to show no product, so its clip now goes without them: it is planned, priced, worded and sent with none, the take records that, and the cost check says "Scene 4 shows the place without the product, so the product's pictures are not sent with it." The recipe marks such a shot (`product: false`); the presenter template has none. A reel started from a template before this change has no mark and behaves as before. Known limit: the mark belongs to the scene by its ID and stays when a person rewrites that scene to show the product. The cost check still says the scene goes without the product's pictures, so it is visible before anything is sent; starting from the template again, or generating that scene in a run of its own from a reel without the mark, is the way round it. An override per scene is not built.
- **Seen and left.** A presenter's pictures still travel with every clip of a run, including shots with no person in them. That is the same question for characters and was not asked for.

## Checked in a browser (8 December 2026)

The screens were opened and used in a browser on this Mac, at 1280 pixels wide and at 375, against a local backend at this branch, a scratch database of synthetic data, and stand-ins for both providers that answered on this machine: nothing left it. Renders used this Mac's ffmpeg 9.0.1.

How the session was made: a small local proxy in front of the app attached a session for one synthetic owner, signed with the scratch stack's own secret. The sign-in form was not used, so it was not checked. No key was typed into the connection card either: the synthetic key was added through Maple's own code, and the card's other states were used on screen. The built-in browser cannot choose a file, so a sound track was added through Maple's own code and everything after that was done on screen.

**Seen working**
- **Stills:** the cost check, the product-image picker, a run of three stills, and a request with no known outcome closed with "It was not charged".
- **The connection card:** connected, tested again, a refused key, removed; and with the switch off, the remove-only card.
- **Clips:** saving a plan; the cost check with "charged by Google to your own Google account" and "Maple does not hold this money and cannot see your bill or refund it"; a run that stored one clip and was then refused for the daily limit; a depleted balance; a filter block; a request of unknown outcome found again with "Look again"; a talking take with its transcript beside the script and the differences named; playing a take; choosing takes.
- **The edit:** starting from the chosen takes; a line of text and a card drawn by Maple's renderer and uploaded; a dissolve; a track shown as a named file, its rights tick, choosing it as the sound and snapping cuts to its beat; a real render of 15.5 seconds from 4 cuts, played on screen at 1080 by 1920 with the drawn text in it; attaching it only after the tick.
- **The product library:** a product's photos and logo shown from the library's own route; "Keep for this product" on a product shot and not on a hands shot.
- **Templates:** both applied through the form. The product ad was generated against the stand-in (8 clips), built into its edit (15 cuts, 6 with text, the logo on the end card) and rendered: 22.3 seconds, and the end card in the finished video carries the stored logo above the name. A second reel for the same product showed the shot filled from the library, "from the product library, no cost this time", with "Generate a fresh take" beside it.
- **The switch off:** no template panel; no Clips or edit block on a reel without takes; a reel with takes shown read-only.

**Found and fixed**
- The edit panel did not reread the takes after one was chosen, so an edit could not be started without reloading the page.
- Four buttons spilled out of their column at 375 pixels.
- Wording: a "Generating…" line that stayed after a run ended, "All 1 clip made", "about under $0.01", a sentence said twice, and dates as "08/12/2026".
- The takes were six to a row at desktop width, which squeezed a transcript into about 80 pixels.

**Seen and left**
- **A still is offered for the end card's scene.** A template's end card is a scene with no clip, drawn by Maple; the stills screen still counts it and would generate a still for it. It should be left out of stills as it is left out of clips.
- **The product's photos travel with every clip of a run,** including the template's shot of the place with no product in it. Whether that makes the product appear there can only be seen in a real run; if it does, product pictures need to be chosen per shot.
- After the template's clips are made, the template panel still says how many were left to generate when it was applied.

**Not checked**
- The sign-in form, typing a key into the connection card, and choosing a file for a sound track, for the reasons above.
- The three-newest rule for renders on screen: the line that states it was seen, the rule itself is covered by a test.
- Generating and editing the presenter template's clips on screen; its lips-and-voice rule is covered by a test.
- A second person, and anyone but an owner.

Screenshots of the main screens are in the session's shared notes folder under `reel-screens/`.
