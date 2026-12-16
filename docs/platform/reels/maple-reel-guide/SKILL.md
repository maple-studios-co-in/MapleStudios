---
name: maple-reel
description: Make a Maple Studios Instagram reel (1080x1920, 30 fps, Hinglish or English voiceover) as code-built motion design. Use when asked to plan, design, build, restyle or review a Maple reel, or when a Maple content item of type Reel is ready for production.
---

# Maple reel

Source: the studio's own reel kit, copied 16 Dec 2026, and a frame-by-frame look at eight reels uploaded 11–16 Dec 2026.
Where the kit's files disagree, this guide follows the **newest dated correction**. The settled conflicts are listed at the end.

Read with this file:
- `look-motion-sound.md`: exact positions, type, motion and sound numbers
- `choosing-the-idea.md`: how to find one visual idea, and what has been used already
- `maple-handoff.md`: what to read from Maple and what to send back
- `templates/TREATMENT.md`: the plan to fill in
- `examples/`: two approved boards. This is the standard to match

## What makes these reels work

1. **One visual idea per reel**, chosen because it can *show* this story. Not a theme laid over slides.
2. **The frame never changes:** logo, handle, caption font, end card.
3. **The voice leads.** Every scene and every word on screen starts on a spoken word.
4. **Honest facts.** What is claimed, by whom, and what is not confirmed are all on screen.

## Steps

Stop at each **STOP** and wait for a person.

| # | Do | Leave behind |
|---|---|---|
| 1 | Read the brief, sources and review comments | |
| 2 | **Transcribe the real voiceover** before designing. List every line that differs from the script. Keep the follow line at the end, even if the script lacks it | `docs/transcript.md` |
| 3 | **Check every claim at its first source.** Mark each: correct, loose, wrong. Wrong lines are cut or re-recorded | `docs/factcheck.md` |
| 4 | Write the story in four lines: hook, turn, proof, payoff. List what must be **shown, not told** | `TREATMENT.md` |
| 5 | Shortlist three visual ideas, score them, pick one, say why two lost | `TREATMENT.md` |
| 6 | Make 6–8 finished frames and one board, with the spoken line under each frame, plus a first sound sheet | `stills/board_v1.jpg`, `docs/sfx_cues.csv` |
| | **STOP: the board must be approved.** Put open questions in red at the top of the board | |
| 7 | Tighten pauses of 0.3 s or more to 0.22 s. Do not speed the voice up unless asked. Map every word to its new time | `timeline.json` |
| 8 | Build the motion in the approved look | `src/` |
| 9 | Render a half-size draft. Look at frame strips 0.33 s either side of every cut | |
| 10 | Place real recorded sounds, then mix | master audio |
| 11 | Final render, encode, and check frames **from the final file** | `<name>.mp4`, `CREDITS.md` |
| | **STOP: a person watches and listens before it is posted** | |

Say how long a render will take before starting it. 3D looks can take over an hour; send a half-size draft first.

## Rules that are never broken

- Maroon `#741A14` and cream `#FFF3D3` go on **text and grounds only**. Objects, photos and logos keep their own colours.
- **Red Hat Display** for every caption.
- The approved **end card is never restyled**.
- No AI likeness of a real person. No identifiable strangers as "team" pictures.
- A named product must look like that product. Model it from a real reference.
- Anything rebuilt or invented (app screens, forms, charts) is listed as illustrative in the credits and caption.
- A publisher's own claim is shown as their claim.
- **Every picture, sound and music track has a licence written down before the final render.** No record means it is not used.
- **Ask before** any paid generation, download or install. Never print, store or type keys or passwords.
- Never approve, schedule or publish. A person does that.

## Check before handing over

- [ ] Each frame makes its point with the sound off
- [ ] Readable on a phone; one focus at a time; key words stay at least 0.8 s
- [ ] Logo top left, handle bottom left, nothing in the other two corners
- [ ] Every line of text has its own entrance
- [ ] Cuts move in one direction, with no empty arrivals
- [ ] The last word before each cut can be heard under the riser and whoosh
- [ ] −14 LUFS master; music about 15 dB under the voice
- [ ] Every claim matches `docs/factcheck.md`; every asset is in `CREDITS.md` with a licence
- [ ] The report says what was **not** checked, such as "not listened to"

## Conflicts in the kit, settled here

| Topic | Older files say | Follow |
|---|---|---|
| Music level | About 8 dB under the voice (`CLAUDE.md`, style book) | About **15 dB** under (14 Dec) |
| Caption font | Catilde headlines (style book, playbook, starter template) | **Red Hat Display** only (2 Dec) |
| Corner darkening | Light, about 0.28 | About **0.5** in the corners for flat looks (5 Dec) |
| Film grain | "Visible" | **Faint:** .03 / .018 / .01 plus .01 (4 Dec) |
| Handle | Inside the safe zone | **Bottom left corner**, x 64, baseline about 1858 (4 Dec) |
| Source line | Bottom right | **Inside the evidence card**; bottom right stays empty (11 Dec) |
| Generated pictures | Canva first | **Figma first**, Canva second, and only after a yes to the cost (4 Dec) |

The kit's starter template still loads Catilde, which is not in the kit and has no licence on record. Start from the `src/kit/`, `src/fonts.ts`, `src/reel/kt.tsx` and `src/scenes/Cta.tsx` of either finished reel instead. Those four are identical in both.
