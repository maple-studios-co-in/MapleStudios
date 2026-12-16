# Working with Maple

Maple holds the brief, the plan, the reviews and the record. The video is made outside and sent back.
The Maple connector (`tools/maple-connector/`) does this from Claude. It is built and tested on a local copy, and **is not on the live site yet**. Until it is, a person copies these by hand.

## With the connector

1. `maple_connect` once. It gives a code; the person types it in Maple under My connections.
2. `maple_list_reels`, then `maple_read_reel`. Read again before every change.
3. Check the facts. Then `maple_save_storyboard` and `maple_save_credits`.
4. `maple_send_story_frames` with the board. **Stop.** A person approves or returns it in Maple.
5. Build the motion. Then `maple_send_sound_sheet` and `maple_send_final_video`.
6. `maple_add_note` with what was not checked. A person watches the video and submits it.

A reel that a reviewer has, or that is approved or published, cannot be changed. Approved frames cannot be undone by a new storyboard. Both are for a person to reopen.

## Read from Maple

Brief and angle, sources with dates, script, caption, review comments, style notes, the due date.

## Send back

| From the reel folder | To Maple | Limits |
|---|---|---|
| `timeline.json` scenes | Storyboard scenes: spoken line, on-screen text, visual direction, length | 1–20 scenes, 0.5–30 s each, 180 s in all |
| Hook, turn, proof, payoff | Beats | 20 |
| `docs/factcheck.md` | Claims on each scene: verified, attributed, unverified or cut | 10 per scene. Verified or attributed needs an https link and the date read |
| `CREDITS.md` | Asset register: source, licence, credit, scenes | 60 |
| `docs/sfx_cues.csv` | Sound cue sheet | 300 cues |
| `stills/board_v1.jpg` | Stills for review, one picture per round | JPEG, PNG or WebP, 25 MiB |
| `<name>.mp4` | Final MP4 | 250 MiB |

Maple refuses the final MP4 until the stills are approved, unless a person records a reason. **Claude never records that reason.**

## The sound sheet

The connector's version of Maple reads the studio's sheet as it is. The live site does not yet, because the column names differ. For the live site, convert it first:

```bash
python scripts/cues_to_maple.py docs/sfx_cues.csv maple_cues.csv
```

Checked on 16 Dec 2026 with Maple's own reader: 39 of 39 real studio sheets were refused before, and 39 of 39 were accepted after.

## Never

Approve, schedule, publish, delete, or change who can see something.
