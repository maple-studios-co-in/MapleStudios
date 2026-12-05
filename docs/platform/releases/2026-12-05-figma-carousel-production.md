# Figma carousel production: auto-layout decks, reconnect state, frame attachment switched off

Deployed 5 December 2026, 20:14 UTC at `a413181a8770d8eec4af217e79c81c9febc95ba2`, from `feature/content-creative-agents`. Previous live revision: `0612cd68b3b6f1d7eb132556a657a30b5208a1d4`. Full release: the API and web builds were both swapped and both services restarted. No dependency or data migration.

## Changes

- **Plugin builds auto-layout frames.** All six layouts are built as auto-layout frames with named layers, safe margins and shared text and colour styles. Editing a `Maple/…` style restyles every slide that uses it.
- **Footer and accent return to Maple.** The manifest reads the footer layer and the accent layers, and returns colours exactly as Maple sent them when they were not changed.
- **Add to the current page.** Figma's free plan holds three pages per file. A new-page import that is refused says so, and a checkbox adds the frames below the existing content instead.
- **Reconnect state.** When Figma rejects a stored token, that person's connection shows "Reconnect needed" instead of "Connected". Only the exact token Figma refused is marked.
- **Frame attachment, switched off.** Rendering finished Figma frames into a draft is in the code and answers 404 unless `FIGMA_FRAME_RENDER_ENABLED` is set. It is not set. Turning it on needs the wider `file_content:read` scope and the changes listed in `docs/platform/figma-frame-render-decision.md`.
- The plugin download carries the merged plugin with the panel fix from `0612cd6`.

## Verification

- Review of `feature/figma-carousel-production` found no blocker. The new route requires upload, update and download permission on the item and the caller's own Figma connection; tokens stay per person; Figma's error text is never shown.
- Local: plugin 26 tests, type-check and lint clean, frontend 53 tests. Backend 957 passed and 4 failed, all in `r2-primary.test.ts`, because the owner's Mac had under 2 GiB of free disk and the upload path refuses to stage files below that.
- Server candidate, with no production environment file: backend suite 960 passed and 1 skipped across 98 files (the four storage tests pass there), backend build and frontend build passed. Dependency manifests were asserted identical to the previous revision.
- Release: preflight found no pending content work. Encrypted CMS and content backups were taken and authenticated (`pre-carousel-a413181a`, `cms-a413181a.enc`). It finished about 30 minutes before the 20:45 UTC nightly backup.
- After restart: 17 web routes and API `healthz` and `readyz` returned 200; the five live checks passed with zero writes and zero provider calls.
- Public HTTPS: `/`, `/terms`, `/privacy`, `/admin/content` and `/admin/connections` returned 200. The downloaded zip is byte-identical to the committed one.
- Live, as owner: the Figma status reports the owner's connection as connected, scope `file_metadata:read` only, and no frame-render block. The frame attachment route returned 404 with a valid session and 401 without one.
- The merged plugin was run in the Figma desktop app before release, from the working tree: import, a long-heading wrap, edit, export, and return to production Maple (then at `0612cd6`) all passed, including a footer edit; the three-page refusal and "add to the current page" worked; all ten gallery layouts built cleanly. Details: `docs/platform/figma-plugin-live-test.md`, run of 6 December.

Not verified: frame attachment against Figma (never tried, and off); the "Reconnect needed" state triggered live; an edited accent colour returned from Figma; the released zip installed in Figma (the same files were run from the working tree); decks with embedded images; Figma in the browser.

## State to be aware of

- The synthetic Maple item `6b1184766a3e7a56fe8ace71` is at revision 6 with its original copy and order.
- The synthetic Figma file has three pages, the free plan's limit. The third holds two revision-4 frames and the ten gallery frames.
- `feature/figma-carousel-production` and `feature/carousel-quality` are fully merged. Their worktrees were removed on the owner's Mac with the owner's approval; the branches remain.
- After a refused Figma return, the carousel editor still stays disabled until Reload is pressed. Not fixed.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/figma-carousel-a413181a/`. Bundle, scripts and logs: `/home/deploy/private/figma-carousel-release/`. Previous builds are retained as `.next-before-a413181a` and `backend/dist-before-a413181a`. Rolling back means stopping both services, restoring those two directories, checking out `0612cd6` and restarting. Connections marked as needing reconnection keep an `invalidAt` field that the previous code ignores, so they would show as connected again until used.
