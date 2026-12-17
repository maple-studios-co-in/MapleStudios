# Creative team: how the slides look, the opening line and the caption

**Prepared on 17 December 2026. Not released.** Branch `fix/creative-team-design`, built on the live version `285b67e`, which must still be live when this goes out.

Asked for by the owner in session ("Yes, fix all five"), after the first real carousel on the live site. The rules are in `docs/platform/creative-agents.md`.

| Seen on the live test | Cause | Now |
| --- | --- | --- |
| A pale wash over half the photo | Type was matched to the photo only with "Design around the photos" on | Matched on every deck, and moved off faces and hands |
| Thin headlines | The photo essay was fixed at the thinnest weight | Bold |
| "10:15 am. One question in mind." replaced | Every role was told to find a new hook | The script's first line is kept word for word |
| No logo, and a pink slide | These slides never drew the mark; the designer filled a slide with the lightened accent | Mark and name on every slide; the accent only marks details |
| Empty caption | The team was never asked for one | Written and checked with the slides |

Found on the way: a reviewer's remark a few characters too long ended a paid run. It is now shortened.

No change to saved decks, to the database or to settings. One new optional field on a slide, `layers.mark`; the version before this one refuses to save a slide that has it, so going back means those decks cannot be edited until this version returns.

## Checked

- Real runs on the Mac with the live script, style and brand settings. Two with three high-quality pictures: $4.10 set aside, $0.50 and $0.49 used. Six others with stand-in pictures or none, $0.18 to $0.33 each. After the fix for long remarks all finished, kept the opening line and had a caption.
- The project's six writing guides were not on the Mac. On the live site they add to the amount set aside, so three pictures there should come to about $4.40.
- Full server suite on the Mac: 1,657 passed, 1 skipped, 1 failed. The failure was an empty 404 from another program on the test's port; that file then passed three times alone. 162 slide drawing tests passed. Types, lint and both builds pass.
- With the photo rule, the bold weight or the opening line taken out on purpose, the new tests fail.

## Not verified

- The server candidate and the live site. One real carousel there should follow the release.
- A photo with no calm area at all: the type stays where the designer put it, and the critic is the only check.

