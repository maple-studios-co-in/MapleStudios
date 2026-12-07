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

Backup manifests are now version 10 and authenticate `content_reel_stills` and `content_reel_still_runs`; older manifests refuse a restore that holds such records. Verification holds every record to an existing creative of the same project and to an image filed under it, and checks the shape of what a still was made with. Offline cleanup never reclaims an image a still, a strip or a run names, however old, and that includes a product image a still was made with. A restored queued or running run is closed as uncertain without sending anything; the stills it had stored stay.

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

- `reel-stills.test.ts` (16 tests, every provider call a stand-in): product images costed, sent first, recorded with each still and refused when they are another item's, a generated still, too many, too small or beside a real person's name; the no-logo and fill-the-frame wording; the estimate and its holds; confirmation, token and stale-storyboard refusals; a twenty-scene reel refused at the per-run cap, costed for ten, and its second run covering only the rest; the per-run cap message and the daily cap stopping a run; one request per scene in order with the first still as a reference; each still stored at exactly 9:16 and tied to its scene; that generating leaves the item untouched; outdated stills and regenerating one; stopping at the first failure, the kept hold and an owner's reconciliation; recovery of a stopped worker; a paid image that cannot be cut kept whole, marked and kept off the strip; the same people as a carousel generation and no others, an owner alone recording a charge, the project limit and what someone without cost access sees; composing the strip and the unchanged review round; that an approved strip is never changed.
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

- The screen was type-checked, linted and tested as logic. It has not been opened in a browser against a running backend.
- Only `gpt-image-2.5-flare` at low quality was used in the local run. `gpt-image-2.5-sunburst`, medium and high quality, a character together with product images, and a photograph of a real product have not been tried.
- The product-image picker and the rest of the screen have not been opened in a browser.
- Whether a still generated this way is a good first frame for a video model is a phase 2 question: no video model has been called.

