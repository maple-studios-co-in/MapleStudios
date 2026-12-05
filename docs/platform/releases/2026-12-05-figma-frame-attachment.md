# Figma frame attachment switched on, Terms 1.2, editor fix

Deployed 5 December 2026, 21:09 UTC at `d55336575b03997cb64039ac7863e628ff544373`, from `feature/content-creative-agents`. Previous live revision: `a413181a8770d8eec4af217e79c81c9febc95ba2`. Full release: both builds swapped, both services restarted. No dependency or data migration. The owner approved the wording and the rollout on 6 December 2026 (India time).

## Changes

- **Privacy notice and Terms 1.2** (effective 6 December 2026) describe frame attachment: when a person chooses it, Maple asks Figma for images of the slide frames they returned with the plugin and stores them with the content item. The disconnect paragraph names "images attached from Figma".
- **My connections** explains the new permission on the Figma card when the feature is on.
- **Editor after a refused Figma return.** A refused return reloads the latest deck and leaves the editor usable. With unsaved edits it still keeps them and asks for a reload.
- **Frame attachment switched on** after the release: `FIGMA_FRAME_RENDER_ENABLED=true` was added to the API's settings file at 21:10 UTC and the API restarted. A copy of the file as it was is beside it, `.env.before-figma-frames-20261205`, with owner-only permissions.
- **Figma developer portal** (app "Maple Studios Platform", still Draft, nothing submitted): `file_content:read` added to the app's scopes; the listing description and a scope explanation for the new permission saved.

## Verification

- Local: type-check and lint clean, 55 frontend tests.
- Server candidate: backend suite 960 passed and 1 skipped, both builds passed, dependency manifests identical.
- Release: started at 21:02 UTC, after the 20:45 nightly backup. Backups taken and authenticated (`pre-carousel-d5533657`, `cms-d5533657.enc`). 17 web routes, `healthz`, `readyz` and the five live checks passed.
- Public HTTPS: `/`, `/terms`, `/privacy`, `/admin/content`, `/admin/connections` returned 200. `/terms` shows version 1.2, effective 6 December 2026, and the new sentence; `/privacy` shows the new text and the added disconnect item.
- Switch: as owner, the Figma status reported both scopes requested and frame rendering enabled, not yet granted for the existing connection.
- **Reconnect needed, live.** Maple's access was revoked in the owner's Figma account settings. The next file check returned "Figma no longer accepts this connection. Reconnect your Figma account in My connections."; the status changed from connected to reconnect; a second check was refused without calling Figma; My connections showed "Reconnect needed".
- **Consent screen.** Figma listed two permissions for Maple Studios Platform: "Read metadata of files you can access" and "Read the contents of files you can access". The owner approved it; the status then reported connected and the new permission granted.
- **Frame attachment, first real run.** On synthetic item `6b1184766a3e7a56fe8ace71` (revision 8, returned from Figma with nodes `6:216` and `6:231`), **Attach Figma frames to the instagram draft** returned 201 and "2 frames from Figma attached to the instagram draft." Both files are JPEG, 1080×1350 (155 KB and 173 KB), stored as review assets of the Instagram draft; the item is at revision 9. Figma's render host passed the server's allow-list.

Not verified: PNG output; a deck with a video slide (skipped by design); the refusal cases against live Figma (mismatched file, changed deck, failed render, full draft); a person other than the owner; attaching twice.

## State to be aware of

- The "Reconnect needed" note says this happens when the same Figma account is connected from another Maple account. It also happens when access is revoked in Figma; the wording is too narrow.
- No email went to account holders about Terms 1.2.
- The Figma reviewer steps and walkthrough video still show the one-permission consent screen. They must be redone before the listing is submitted.
- In the Figma portal, the existing explanation for `file_metadata:read` is cut off at Figma's 200-character limit. It was left as it was.
- The synthetic item now carries a test image on its cover, a pink accent and two attached frames.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/figma-frames-d5533657/`. Bundle, scripts and logs: `/home/deploy/private/figma-frames-release/`. Previous builds: `.next-before-d5533657` and `backend/dist-before-d5533657`. To switch frame attachment off without rolling back: remove the `FIGMA_FRAME_RENDER_ENABLED` line from the API settings file and restart the API; connections keep the wider permission until each person reconnects. A full rollback to `a413181` would also return the Terms to 1.1 and should not be done without telling account holders.
