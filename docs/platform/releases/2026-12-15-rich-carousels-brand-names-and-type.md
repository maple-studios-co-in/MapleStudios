# Carousels with gradients, larger type and the customer's own name

Deployed 15 December 2026, 17:38 UTC at `6682ca48e5a015fc6da5be39ba3346389d7c07b2`, from `feature/content-creative-agents`. Previous live revision: `36e6527b51a2cba542ac9bfce57e11e7bb7e3c27`. Full release: both builds swapped, both services restarted. No dependency change and no data migration (two optional choices on a slide, one on a style). Approved by the owner in session ("commit it and release the carousel work"). Three feature commits: `af8769f`, `377eeee`, `6682ca4`.

## Why

After seeing the first live deck of photographs the owner said it still looked "very basic", with "very wide spaces", and asked for proper fades, gradients and subtle elements. The same day the owner decided to sell the tool to other designers (`content-saas-plan.md`), which needs slides that carry the customer's name and not Maple's.

## What is in it

- **The rich finish.** Pictures melt into a deep version of the style's colour with no hard panel; slides of text have gradients, quiet shapes and a faint picture from the deck; progress bars show the place in the deck. Detail: `carousel-engine-contract.md` section 18.
- **Photograph instructions.** The image model no longer paints its own blank haze where text will sit.
- **Whose name.** New slides in any project other than Maple Studios Marketing carry that project's brand name and footer, and no Maple name or mark, in the browser, JPEG/PNG, the Canva file and Figma. Downloads are named after the creative. Section 19.
- **Type.** Larger headings where copy is short, balanced line breaks, a coloured benefit line, fuller lists and figures. Section 20.
- **Editor.** "Finish" and "Use deep colours" under Look and under Colours and type; the same choices per style in Creative settings.
- **Figma plugin.** Repacked. A plugin installed earlier refuses a rich deck and asks to be updated from Maple.

**Saved decks do not change.** A saved slide has no finish and no brand name, and draws as it did. Eleven of the thirteen built-in styles are now rich, so new carousels, and slides a style is applied to, take the new look.

## Checks

- **Before commit, on the Mac.** Type-checks, lint, 318 frontend and plugin tests, production build. Full backend: 1,349 passed, 1 skipped, none failed; a second run at the same moment had one failure, a 404 with an empty body in a test that passes alone. The same kind of one-off 404 has appeared in unrelated tests in several runs on this Mac; its cause is not known (separate database names did not stop it).
- **Two independent reviews**, read only, one of the rich finish and one of the names and type. Both compared flat and soft slides with the commit before and found no difference. Their findings were fixed, with tests.
- **By eye.** Real photographs through the real renderer; one real five-slide run in a local editor (before the type change); a made-up client project in the local editor; the Canva file rendered to pictures.
- **Server candidate.** 1,348 backend tests passed, 2 skipped across 120 files, none failed; both builds passed.
- **Release.** No pending jobs, active writes or reservations; backups authenticated (`pre-carousel-6682ca48`, `cms-6682ca48.enc`); web and API ready and the live access checks passed. Receipt: `/home/deploy/private/carousel-rich-6682ca48/`. Scripts: `/home/deploy/private/carousel-rich-release/`.
- **After the release.** `readyz` 200; the home page, `/terms`, `/admin` and the plugin download answer 200 from outside, and the download is the new plugin byte for byte. No warning in the log but the expected disconnect at shutdown, and no 5xx; the API error log is empty and the web error log holds only the entry from 01:57 UTC. All three services are online and the live checkout has no changed tracked file. The server has 7.6 GB free; a release refuses to run under 4 GB.

## Not verified

- Nothing has been generated on the live site since this release.
- The new plugin inside Figma itself, an import of the new file into Canva, and phones.
- A run with the final type from brief to finished deck: the pieces were checked, the whole was last run before the type change.

## Going back

A slide saved after this release may hold `surface: "rich"` or a `brand`, which the previous version refuses to save. Going back to `36e6527` would leave those slides readable but not editable until the new version returns, or the two fields are removed from them.

## Limits

- Results generated before this release and not yet used have to be generated again.
- The older storyboard-frame reel export still draws Maple's name; reels are for Maple's own project only.
- See the limits in sections 18 and 20 of the engine contract.
