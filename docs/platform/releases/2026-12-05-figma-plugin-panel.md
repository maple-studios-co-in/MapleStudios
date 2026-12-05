# Figma plugin panel fix and first live round trip

Deployed 5 December 2026, 19:45 UTC at `0612cd68b3b6f1d7eb132556a657a30b5208a1d4`, from `feature/content-creative-agents`. Previous live revision: `a07a55181df4307f77192ec422252832de7e44f1`. Full release procedure: both builds were swapped and both services restarted, although only the plugin download and documents changed. No dependency or data migration.

## Changes

- **The plugin panel accepts Figma's replies.** Figma delivers plugin messages to the panel from its top window (origin `https://www.figma.com`), not from the panel's direct parent frame. The panel accepted only the parent, so every reply was dropped: after an import or export it stayed on "Validating and importing…" with both buttons disabled. It now accepts the top window or the parent and ignores any other source. One line in `integrations/maple-content-figma/ui.html`.
- **The download is rebuilt.** `/downloads/maple-content-figma.zip` carries the fixed panel. `code.js`, `README.md` and `manifest.json` are unchanged.
- **Panel tests.** `integrations/maple-content-figma/ui.test.mjs` runs the panel script against stand-ins for the DOM and both windows. Two of its four tests fail against the old panel.

## The live round trip that found it

Run on 6 December 2026 (India time) in the Figma desktop app, company account, on the synthetic file `UMZ5fy6LKp9JGOxBJs5yQA` and synthetic Maple item `6b1184766a3e7a56fe8ace71`, with the plugin as released before this fix and then with the fix loaded from the working tree.

| Step | Result |
|---|---|
| **Download editable Figma deck** in Maple | "Editable deck downloaded." Two slides, revision 2. |
| Import plugin from manifest | Accepted with the placeholder ID; no manifest error. |
| Import the deck | A new page with two 1080 × 1350 frames, correct colours, header, accent rule, heading, body, footer and page number. With the old panel, the status never changed. |
| Edit in Figma | Cover heading changed, closing footer changed, closing frame moved left of the cover. |
| Export with one frame selected | Refused: "Select all 2–10 Maple slide frames to export." |
| Export both frames | "Manifest ready" and the download link saved `maple-6b1184766a3e7a56fe8ace71-r2-figma.json`. |
| **Return Figma JSON** in Maple | "Figma edits imported. Media retained and slides protected from AI edits." Revision 3, closing slide first, edited heading. |
| Return the same file again | Refused: "This Figma file is based on an older or different deck. Export the latest version first." Deck unchanged. |

Also seen:

- **Footer edits made in Figma do not return.** The released plugin sends back the footer Maple supplied, not the footer layer's text. `feature/figma-carousel-production` reads the layer; that branch is not merged and still has the old panel check, so the fix here must be kept when it is merged and the zip rebuilt.
- **After a refused return the carousel editor stays disabled until Reload is pressed.** Nothing on screen says so.
- Colours come back in lower case (`#fff7e6` for `#FFF7E6`). The value is the same.

## Verification

- Local: the plugin's 15 tests pass. The release changes no application code.
- Server candidate, with no production environment file: backend suite 947 passed and 1 skipped, backend build and frontend build passed. Dependency manifests were asserted identical to the previous revision.
- Release: preflight found no pending content work. Encrypted CMS and content backups were taken and authenticated (`pre-carousel-0612cd68`, `cms-0612cd68.enc`). The release script's allowed paths were widened to include `public/downloads/` and `integrations/maple-content-figma/`.
- After restart: 17 web routes (including the plugin download) and API `healthz` and `readyz` returned 200; the five live checks passed with zero writes and zero provider calls.
- Public HTTPS: `/`, `/terms`, `/privacy`, `/admin/content` and `/admin/connections` returned 200. The zip downloaded from `https://maplestudios.ai/downloads/maple-content-figma.zip` is byte-identical to the committed one and its panel has the new check.

Not verified: the released zip itself was not installed in Figma. The fixed panel was run in Figma from the working tree, and the zip's `ui.html` is that same file. Decks with images, the serif font, more than two slides, and the browser version of Figma were not tried.

## State to be aware of

- The synthetic Maple item was restored to its original copy and order by hand and is now at revision 4.
- The synthetic Figma file has a second page, "Figma connection review — synthetic carousel · Maple r2", with the two test frames. The free plan allows three pages.
- The plugin is installed as a development plugin in the Figma desktop app on the owner's Mac, pointing at this repository's folder.
- `~/Downloads/maple-6b1184766a3e7a56fe8ace71-r2-figma.json` on the owner's Mac is the manifest from the run. It is synthetic.

## Evidence and rollback

Receipt and checks: `/home/deploy/private/figma-plugin-0612cd68/`. Bundle, scripts and logs: `/home/deploy/private/figma-plugin-release/`. Previous builds are retained as `.next-before-0612cd68` and `backend/dist-before-0612cd68`. Rolling back means stopping both services, restoring those two directories, checking out `a07a551` and restarting; that would put the broken panel back in the download.
