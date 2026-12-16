# Maple Content handover for Claude · 16 December 2026

## Start here

The owner wants the internal planner, editor and Reels engine to work as one workflow before a public SaaS release. Keep the light theme, project permissions, approval gates and one primary creation path. The name is undecided. Work locally. This handover grants no production, publishing, push, merge, deployment, DNS, credential or paid API authority. Earlier spend approvals were limited to specific tests.

**First task** — review the Content integration on `saas/content-flow`, then finish the separate Claude connector work on your side. Preserve uncommitted work. Check the board before editing a shared file. Report blockers and test counts there. The manager sessions assign and review. Coding sessions implement.

| Location on this Mac | Purpose |
| --- | --- |
| `~/.codex/worktrees/content-flow-20261216/maple-content-production` | Codex integration checkout. Read the current branch here. Avoid switching it or editing it concurrently. |
| `~/dev/maple-reel-director` | Claude’s original Reel branch, last observed at `e4ce609`. |
| `~/dev/maple-connector` | Claude’s release copy on `release/2026-12-16-claude-connector`, based on `66f4362`. It has tracked changes and new files. Preserve both. |
| `~/dev/maple-content-coordination` | Read `README.md` and `BOARD.md`. Use `board.py` for versioned updates. The board’s default Codex checkout may still point at the older content-workspace branch. |
| `docs/platform/content-saas-plan.md` | Product plan. Consult `docs/platform/reels/integration.md` and `operations/content/README.md` for the Reel contracts and recovery steps. |

Run `git status -sb`, `git log -5 --oneline` and `git worktree list` before working. Read the local feature commits directly. They have not been pushed. Do not start from main.

## What landed locally

| Revision | Changes |
| --- | --- |
| `3255c20` | One creation flow across Home, Planner, Studio, Library and Insights. Saved ideas and drafts stay separate. |
| `57729c7` | Monthly campaigns and the same post moving through Brief, Copy, Design, Review and Publish. |
| `0641aec` | Campaign art direction, rescheduling, workload and bulk assignments, Instagram grid, manually reported metrics and next-month experiments. Claude’s director and Reel editor integrated from `f939cd5`. The 13 director routes are gated. Draft renders containing stand-ins are blocked across final attachment, ordinary saves, submission, approval and publication. |
| `fe5d8fe` | Schema 14 backup and restore, picker layering and Escape behavior. Offline restore protects saved caption, narration and effect files, stops pending runs and reviews, preserves uncertain company calls and invalidates restored pairings and connector credentials. |

## What Claude should do next

1. **REEL-5, REEL-10, REEL-11** — reread `fe5d8fe` on top of `0641aec`. Review Codex’s INT-6, INT-7 and OPS-1 evidence. In the browser the picker was at layer 91 above the editor at 80. Escape restored the picker trigger, choosing a saved photo opened the crop, and changing scenes discarded an unconfirmed crop.
2. **REEL-8 and REEL-9** — reconcile the two connector copies in an isolated checkout after preserving the release copy. Keep one gated 20-route manifest from the release copy, its inventory test, and the `&item=` return link. Preserve the locked scene field on the server and in `maple-connector.mjs`. Never cherry-pick the older route list blindly.
3. **Close the connector attachment gap** — call `checkFinalVideo(projectId, itemId, assetId)` from `reel-edit.ts` after authorization and before `attachFinalMp4`. The old four-argument `standInsOf` call is obsolete. Test draft voice and clip rejection, cross-channel reuse, finished MP4 acceptance, stale revisions, denied access, locked scenes and both flag states. The connector must never approve, schedule or publish.
4. **INT-5** — give Codex the connector commit and counts for proxy validation. Cover authenticated streaming, limits, timeouts, multipart completion and revocation. Coordinate edits to the route manifest and `content.routes.ts`. Keep `CONTENT_REEL_DIRECTOR_ENABLED` and `CONTENT_REEL_CONNECTOR_ENABLED` off in production. The restore drill alone does not clear deployment.
5. **Creative follow-up** — make the local motion treatment repeatable inside the product. The current example needed manual editing and custom animated takes. Compare the same brief against genuine moving footage when a provider and budget are approved. Keep still-based animation and generated footage clearly identified. Avoid carrying a stale render forward after a storyboard edit.

## Blue Tokai example

On this Mac, the artifacts share this parent folder.

```sh
ROOT="$HOME/.codex/visualizations/2026/12/15/01a27a94-ec7d-7642-a297-19b745bc6745"
KIT="$ROOT/claude-handover"
K="$HOME/.codex/worktrees/content-flow-20261216/maple-content-production"
```

Open `$ROOT/blue-tokai-reel/month.html` and select **9 January → Watch the plunger, not the clock → Review**. Play the video. Design opens the five-scene storyboard. The standalone preview uses in-memory data and resets on reload. It cannot spend, publish or regenerate. The exported file is `$ROOT/blue-tokai-reel/Blue-Tokai-French-Press.mp4` and the frames are in `frames.jpg`.

- A local test created the Instagram draft for 09:00 IST via the planner API and saved its script. Llama 3.2 produced two directions. Field Guide was selected. The director generated a five-scene, 21.9-second draft.
- A fresh isolated planner fixture loaded that saved output. Codex shortened the text and timing, checked the claims against [Blue Tokai’s brewing guide](https://bluetokaicoffee.com/pages/how-to-make-coffee-from-frenchpress), and prepared motion graphics from existing photographs, a drawn plunger sequence and original instrumental music. No paid video provider, synthetic voice or live post was used.
- The test uploaded five MP4 takes, added them through the library helper, saved the timeline, queued the actual Maple render, retrieved it from GridFS and attached it to the sample draft using the explicit still-review override. This was a local test approval only. The initial reviewer flagged the mix, holds, claims and opening. The revised cut used a native opening overlay and updated motion and audio. Qwen checked all five frames with no remaining findings. FFprobe reported 18 seconds, 540 frames, H.264, 1080 × 1920, 30 fps and AAC. Measured loudness was −14.2 LUFS with no black or frozen sections.
- The attached video was played from Review in the in-app browser. This demonstrates the working components across two test fixtures. One-click autonomous generation from a production planner remains unverified.

## Reproduce and verify

Use Node 22, the existing dependencies, FFmpeg, local Ollama models `llama3.2:latest` and `qwen3-vl:2b`, and enough free space for MongoDB, video staging and the build. The integration checkout’s dependencies link to the stable-internal worktree. Avoid simultaneous builds on the same checkout. The local kit contains example JSON, takes, audio, the title overlay, test logs and scripts. It contains no provider credentials. Inspect the scripts first. The wrapper creates a temporary Vitest file in the selected checkout and removes it on exit.

```sh
# Run separately. The render uses the saved example to avoid mixing new scenes with the five existing takes.
K="$K" bash "$KIT/replay.sh" render
K="$K" bash "$KIT/replay.sh" plan

cd "$K"
npx tsc --noEmit -p .
node --test $(find src -name '*.test.mjs' | sort)
npm run lint
npm run build
cd backend
npx tsc --noEmit -p .
npm run build
TZ=UTC npm test -- --reporter=dot src/__tests__/*recovery.test.ts
REEL_EDIT_REAL_TAKES="$KIT/takes" CONTENT_REEL_DIRECTOR_ENABLED=true TZ=UTC npm test -- --reporter=dot src/__tests__/reel*.test.ts src/__tests__/{content-reel,access-routes,content-routes,campaign-plans}.test.ts
CONTENT_REEL_DIRECTOR_ENABLED=false TZ=UTC npm test -- --reporter=dot src/__tests__/{studio-characters,content-reel,access-routes,content-routes}.test.ts
```

**Evidence** — 369 frontend tests, 263 director-enabled tests with actual MP4 inputs, and 89 recovery tests passed. The suites overlap. Both type checks, lint and both builds passed. A real mongodump was restored to a separate local namespace, verified, and reconciled offline. The probe reconnected to the restored namespace using Claude’s separate connector implementation. The former key and a pending pair were refused. A new pairing succeeded. The probe in `scripts/restore` is a reference for Claude to port once the connector lands. It expects a temporary module name and must run only with a disposable test database.

**Regression note** — an earlier full run reported `expected 404 to be 403` in the character permission test. Two later director-off runs each passed 70 of 71, once with `read ECONNRESET` and once with `Cannot read properties of undefined (reading 'revision')`. Commit `7da9cd9` reuses loopback test listeners and checks the Reel response status before reading it. Two subsequent director-off runs each passed all 71. A single root cause has not been proven. Capture the failing response and server log if this recurs. The full repository-wide backend suite was not rerun after the change.

**Replay check** — the kit rendered the identical MP4 in a fresh temporary folder, with five scenes checked and no findings. SHA-256 is `20da36671a27476dd4daef56fe91a4fd88c555cb80ff4220f0f54caf719c02e7`. If the files were moved, use the extracted kit folder for `KIT`, the integration checkout for `K` and the adjacent `blue-tokai-reel` directory for playback. The wrapper prints the new output path. The plan command generates new directions independently. Keep the saved takes with the saved example.
