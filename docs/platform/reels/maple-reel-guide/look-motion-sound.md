# Look, motion and sound: the numbers

Canvas 1080 × 1920, 30 fps. Usual length 50–62 s.

## Fixed frame

| Part | Where |
|---|---|
| Logo mark | x 60, y 176, 58 px tall. Maroon on light, cream on dark |
| Handle `@maplestudios.ai` | x 64, baseline about 1858, Red Hat Display 600, about 32 px, soft shadow |
| Top right, bottom right | Empty |
| Key text | Between y 250 and 1500. Big bottom words stay above y 1420 |
| End card | About 3.5–4 s. Deep maroon stage, thin cream frame draws itself, mark builds in strokes, wordmark, FOLLOW pill tapped by a cursor |

## Colour

- 60% ground, 30% ink `#1D1B19`, 10% maroon. Maroon marks **one** focus per frame.
- Plain card ground: `#FFFAEC` → `#FFF3D3` → `#F4DDB4`.
- Maroon ground with cream type for danger, the catch, or the question to viewers.
- A look may bring its own scenery colours (teal and mustard paper, oak, satellite grey). Keep them off the text.

## Type

- Red Hat Display: 800 for headlines, 600 for connector lines. At most three weights.
- One maroon word per headline. On a busy picture, put text on a flat maroon or cream slab.
- About 3× size jump between levels. Scale: 30, 48, 64, 96, 150, 230, 360.
- Curly quotes, real dashes, no single word left alone on a last line.

## Motion

- About one new visual every 2 s. No empty space.
- **Every line of text has its own entrance:** word rise, letter cascade, typewriter, slab wipe or number roll. A plain fade reads as unfinished.
- Entrances `expo.out`, about 0.55 s. Exits `power2.in`. Camera and scene moves `power4.inOut`, about 0.6–0.7 s.
- Cuts are whips centred on the cut. Both scenes move the **same way**, with blur peaking in the middle.
- Start the next scene's first element 0.2–0.3 s **before** the cut.
- Blur every entrance. Ease into an impact, never out of it.
- Boxes on a checklist are crossed as the words are spoken.
- Finish: faint moving grain, corner darkening, soft two-part shadow on flat elements.

## Sound

- **Real recordings only.** Nothing synthesised.
- A riser runs through the hook and ends on the first cut, where the music drop, a hit and a whoosh land.
- A whoosh peaks on every cut and fly-in. Landing sounds come 2–3 frames early.
- Every on-screen action is heard: typing, pops, ticks, stamp, click.

| Bus | Level |
|---|---|
| Voice | Leads. Light clean-up only |
| Music | About 15 dB under the voice, with 0.8–4 kHz cut about 6 dB, and a 6 dB dip while the voice speaks |
| Effects | About 8 dB under the voice, dipping when it speaks, with 40 ms warning |
| Riser | Gain about 0.08. It must never cover a word |
| Master | −14 LUFS, peak −1 dBTP |

- Lift quiet last words to match their neighbours. Keep effects at least 9 dB under them.
- Do not compress voice and effects together. Pad every track to full length so the music tail is not cut.

## Hinglish voice

- Numbers inside a name are spoken in English: "GPT-six point two".
- An English word must sound English. Write a risky short word phonetically, such as बैन for "ban", and check the take by transcribing it.
- Do not add sighs, coughs or "hmm".

## Export

H.264, CRF 20, grain tune, at most 25 Mbps; AAC 320k at 48 kHz.
