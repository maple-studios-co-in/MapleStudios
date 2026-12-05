# Reel storyboard, production record and template export

Each Reel content item has a separate saved storyboard for each existing delivery channel. The Design step can create scenes from the channel's saved script, or start with a blank scene. The deterministic script splitter does not call a model. Review the narration, set short on-screen copy, add visual direction, and adjust durations before saving.

The storyboard supports 1–20 scenes, 0.5–30 seconds each, up to 180 seconds total. Each scene stores text and timing, and can also carry a beat, shots, a starting voiceover word and on-screen claims (see "Production record" below). Visual direction is a production note; it is not interpreted as code or converted into generated footage. Saving uses the current item revision and current project/item permissions, rejects publication locks and archived projects/items, reopens review when necessary, and preserves publication history. The ten previous storyboard versions are retained; restore reads the saved server version and creates a new revision. A source-change notice appears when the channel script differs from the script used for the saved storyboard.

Exports use the saved storyboard and require content download permission:

- Production JSON includes exact cumulative scene times, copy, visual direction, caption cues and limitations, and the production record described below. It contains no revision history or actor IDs.
- SRT contains one approximate cue per narrated scene, using the edited duration. It is not forced alignment; check it against recorded narration.
- Silent template MP4 is a local browser recording of the fixed Maple text-card canvas at 1080×1920. The same drawing code powers the preview. Every scene needs on-screen text. It includes no speech, music, external media or generated footage. Recording is available only when the browser reports MP4 encoding support; otherwise the UI offers the production package and SRT. A successful capability check does not guarantee that every device can encode the requested resolution.

MP4 export runs in real time, takes the reel's duration, and is bounded to 180 seconds, 100 MiB and a duration-plus-15-second timeout. It stops on cancellation, tab hiding, encoder failure or unmount and releases media tracks, animation frames and event listeners. The browser download is not automatically uploaded, approved, scheduled or published. Review the result and upload the final MP4 through the existing channel asset flow.

No new dependencies, server render queue, GPU service, ComfyUI instance, paid generation call or executable model output is involved. A future server fallback would need a single bounded worker, private temporary files, fixed FFmpeg arguments with no shell interpolation or remote inputs, resource/timeout limits, cleanup, and item revision/permission checks before attaching a completed asset. That fallback is not implemented here.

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

Rendering video on the server, uploading or transcribing audio, sound mixing or mastering, any AI generation, fetching assets from the internet, and parsing .xlsx files.
