# Reel Studio: what it needs from the shared platform

The local Content integration on 16 December 2026 includes the Reel workspace and director from f939cd5. The connector is separate. The director stays disabled by default. The isolated recovery drill passed locally, with rollout review still pending.

## Needed before it can be switched on

1. **Access manifest.** The 13 director routes and their policies are mounted together only when the director is enabled. With the flag off the routes return 404. Run the route tests in both configurations.
2. **Environment.** `CONTENT_REEL_DIRECTOR_ENABLED` is read directly and defaults to off. Add it to the deployment list. The three `CONTENT_REEL_LOCAL_*` switches are for development only.
3. **Backup and restore.** Schema 14 authenticates director runs and reviews. Offline reconciliation closes interrupted work, preserves uncertain company calls for reconciliation and clears connector pairings and grants. Saved captions, voice and effects count as media references. Use the [recovery runbook](../../../operations/content/README.md) with writers stopped before enabling these features on a restored system.

## Wanted from `80367fd`

4. **Pictures to the text provider.** The shared adapter supports `reviewImage`. The imported `companyBrain` still declines pictures. Validate image review and costs before enabling that path.
5. **Evidence sentences.** `evidenceBank` (carousel) and `factsFrom` (reel) do the same job. Keep one, in a shared file, once both branches meet. The reel side adds two checks the carousel may want: `misplacedFigure` and the cause-and-effect rule.

## Proposed, for agreement

6. **Video preferences in the brand profile** (`planning-brand.ts`), all optional: `video: { style, pacing, grade, captionStyle, music, voice, exclude }` as short texts, `productReferences` and `exampleVideos` as stored file IDs, `characters` as existing character IDs. The team already accepts preferences as data, so reading them is one line in `reel-director.ts`.
7. **Planner entry.** Open a Reel from the calendar, then choose Design → Open the reel workspace. Approved scenes accept project images through the same crop controls as uploads. Closing reloads the post. A render containing a stand-in voice or clip cannot be attached through either editor, even on another channel. The regular review flow checks earlier saves too.
8. **Shared picture editing.** The picture studio's prompt and area edits could be offered on a scene's still. It needs a function that takes a stored image and an instruction and returns a stored image, without a carousel slide.
9. **Request limit.** The general limiter allows 120 requests a minute for one address. The workspace now fetches each file once, but a team behind one office address could reach it.

## Shared files this branch reads but does not change

`studio/editor-theme.ts` (the light theme), `studio-characters.ts` (the real-person check), `studio-budget.ts`, `creative-settings.ts`, `automation-provider.ts`.

## Changed files that others may notice

- `reel.ts` `saveReel` refuses a change to a locked scene from any screen.
- `reel-edit.ts` accepts new optional fields. Edits saved before are read and rendered as they were.
- `ReelEdit.tsx` refuses to save over an edit made in the workspace, because it would drop the captions and voice.
- `reel.routes.ts` refuses to attach a video that contains stand-ins.

## Local verification on 16 December 2026

- The January 9 Blue Tokai sample used the planner item and variant APIs and a local Llama director. The Field Guide draft was saved, then loaded into a fresh isolated planner fixture for editing. The five original takes use existing coffee photographs and custom animation. They were imported through the library helper. The edit includes a newly composed music track and a native opening overlay. The renderer produced 540 frames at 30 fps, 1080 × 1920, with AAC audio. The final attachment used the explicit still-review override in a disposable test account. No campaign was scheduled.
- Qwen inspected a frame from each of the five scenes. After a second edit the file checks measured 18 s, −14.2 LUFS and −1.4 dB peak, with no frozen or black segments. The local planner replayed the saved MP4 in Review. This exercise did not run a paid video provider.
- With the director enabled, set `REEL_EDIT_REAL_TAKES` to a private folder containing short portrait MP4 inputs and run the Reel tests to include the whole-take duration test. The five sample takes passed. With the director disabled, the ordinary Content routes continue to work.
- A real `mongodump` from an isolated test database was restored under a different namespace using `mongorestore`. After manifest verification and offline reconciliation, an interrupted company request was uncertain and the open review failed. Using the separate local connector implementation, the previous device and outstanding pairing were refused. A fresh pairing succeeded. This drill did not use a production archive.
- In Design, open the picture picker. Escape should return focus to its trigger. Selecting a library photo should open framing controls. Closing before confirmation and switching scenes should leave the second scene untouched.

## Claude's connection for makers (joined 16 December 2026)

Off unless `CONTENT_REEL_CONNECTOR_ENABLED=true`, separately from the reel team. What it can and cannot do: `tools/maple-connector/README.md`. Its 20 endpoints are in `access/reel-connector-manifest.ts`; switched off, they answer 404. Six belong to a signed-in person or to connecting, and 14 ask for a connection key in their own handler. A final video passes `checkFinalVideo`, as everywhere else. A restore empties its two collections (schema 14).
