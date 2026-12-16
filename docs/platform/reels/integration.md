# Reel Studio: what it needs from the shared platform

The local Content integration on 16 December 2026 includes the Reel workspace and director from f939cd5. The connector is separate. The director stays disabled by default while recovery checks are pending (OPS-1).

## Needed before it can be switched on

1. **Access manifest.** The 13 director routes and their policies are mounted together only when the director is enabled. With the flag off the routes return 404. Run the route tests in both configurations.
2. **Environment.** `CONTENT_REEL_DIRECTOR_ENABLED` is read directly and defaults to off. Add it to the deployment list. The three `CONTENT_REEL_LOCAL_*` switches are for development only.
3. **Backup and restore.** Two new collections, `content_reel_team_runs` and `content_reel_reviews`, are unknown to `operations/content`. On restore, open runs should be closed the way `content_reel_still_runs` are. New files named by edits (caption strips, voice lines) are in `content_reel_edits` under `captions.items.assetId`, `voice.assetId` and `effects.assetId`, and the recovery inventory should follow those too.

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
