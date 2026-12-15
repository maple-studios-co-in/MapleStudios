# A carousel's pictures are made by themselves, fill the slide, and are photographs

Deployed 15 December 2026, 12:26 UTC at `36e6527b51a2cba542ac9bfce57e11e7bb7e3c27`, from `feature/content-creative-agents`. Previous live revision: `9d50815f12c79f49ba0e796f8927e33939e1d92d`. Full release: both builds swapped, both services restarted. No dependency change and no data migration. Approved by the owner in session ("Yes, release it"). Three commits: `2150cd1`, `31dabb1`, `36e6527` (docs).

## Why

On 14 December the owner said "I still am having trouble in creating an image and illustrations are not working well", then asked that image creation "run automatically according to the original context". The live log showed every generation request accepted since 3 December; the trouble was the number of steps. After seeing the first automatic decks the owner said: "Why the illustrations are coming in between in the center we dont want it like this. We want more realistic image generation, real images."

## What is in it

- **Pictures without the steps (`2150cd1`).** A carousel asks for illustrations by itself, about half its slides, unless someone picks a number (a project default of nought now means automatic). One picture for a single slide needs no approval step and no typed direction: with none, it is decided from the post's title, brief and audience and the slide's own words. A first carousel, or one illustration, goes onto the slides when it is ready, unless something else is running, waiting or open. Detail: `carousel-engine-contract.md` section 16 and "Pictures made automatically" in `carousel-editor-notes.md`.
- **A picture fills its slide (`31dabb1`).** A slide that carries a picture is only given a layout that sets the text on the picture. Copy that is too long is moved to a roomier such layout, then shortened by the repair step, then its body is cut back to the leading sentences that fit, with a note quoting what was left out. A picture is set in a box only as the last resort, with a note. A closing slide and a slide that cites a source are never cut. One picture for a single slide moves a short slide onto a text-on-picture layout; when it cannot (long copy, or a list, comparison, figure or testimonial slide) the cost screen says so before anything is spent. Detail: section 17.
- **Photographs (`31dabb1`).** A project whose image treatment is `photographic` gets a photograph whatever its style's art direction says, except when a character is used. The built-in default treatment is now `photographic`; a project whose creative settings are already saved keeps what it saved.
- **Results made before this release.** Stored results of image and carousel runs are no longer matched (the request hash carries a new marker), so an unused result from before the release has to be generated again.

## Checks

- **Before commit, on the Mac.** Both type-checks, lint, 265 frontend tests and the production build. Engine tests 44 of 44. Full backend run after the last fixes: 1,340 passed, 1 skipped, 1 failed (`projects.test.ts`, untouched by this change, run while the build was using the machine; it passed alone three times). Two independent reviews, one for each feature commit; their findings were fixed before commit, the ones left are under Limits. Real pictures in a local browser against a throwaway database: two runs for the automatic pictures, four for the full-bleed and photograph work, the last showing both pictured slides full-bleed with photographs. Local paid spend: about 51 cents.
- **Server candidate.** 1,340 backend tests passed, 2 skipped across 119 files, none failed (so the Mac's one failure was the Mac); both builds passed.
- **Release.** No pending jobs, active writes or reservations; backups authenticated (`pre-carousel-36e6527b`, `cms-36e6527b.enc`); web and API ready and the live access checks passed. Receipt: `/home/deploy/private/carousel-pictures-36e6527b/`. Scripts: `/home/deploy/private/carousel-pictures-release/`.
- **After the release.** The API shut down on request, started again and its scheduler started; `readyz` and `healthz` answer 200; the home page, `/terms` and `/admin` answer 200 from outside. The log since the restart holds no warning but the expected disconnect at shutdown, and no 5xx answer; the API error log is empty and the web error log holds only one entry from 01:57 UTC, before the release (a request for a server action that does not exist). The built API on the server carries the new placing marker and the sentence cut. The live checkout has no changed tracked file. All three services are online.

## Not verified

- Anything on the live site as a signed-in person: no carousel or picture has been generated there since the release.
- The fixes after the second review (the sentence cut, a closing keyword slide moved to another layout, placing of a single picture) in a browser; they are covered by tests only.
- A single picture moving a short slide onto a text-on-picture layout in a browser, and a sentence cut in a real run.
- Phone widths.

## For the owner

- The live Marketing project's creative settings were saved on 9 December, so its stored image treatment stands. Under Settings, Creative settings, Creative defaults, set **Image treatment** to Photographic. Optional: **Image size** Portrait and **Image quality** Medium (about 1.5 to 2 cents a picture instead of 1; $0.41 to $0.58 held per picture instead of $0.30).

## Limits

- Text on a picture is short: a heading of a few words and about 30 to 75 characters of body. A pictured slide's body may be cut to its first sentence.
- A closing slide or a cited slide with too much copy still has its picture boxed, with a note.
- Photographic overrides every style's drawn look (Retro, Blueprint, Paper Craft and the like give photographs in their palette); there is no per-run choice.
- A project cannot default to "no illustrations": nought means automatic. A person can still choose none for a run.
- One illustration replaces a slide's existing picture without asking; the earlier version stays under Results.
- The check and the finish try the text-on-picture layouts in a fixed order, not the style's favoured order.
- `carousel-deck-pdf.ts` may still draw a slide boxed where real font metrics are tighter than the count used by the check.
