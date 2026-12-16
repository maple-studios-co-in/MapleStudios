"""Turn a studio sound sheet (docs/sfx_cues.csv) into the CSV that Maple's Reel Studio imports.

usage: python cues_to_maple.py docs/sfx_cues.csv maple_cues.csv

Studio columns: time_s, scene, event, file, gain, pan, align, semitones, highpass_hz
Maple columns:  time, cue, bus, note   (at most 300 cues, 180 s, 60,000 characters)
"""
import csv
import sys

src, dst = sys.argv[1:3]
rows = []
with open(src, encoding="utf-8-sig", newline="") as f:
    for r in csv.DictReader(f):
        note = " · ".join(x for x in (r.get("scene", "").strip(), r.get("file", "").strip()) if x)
        t = round(float(r["time_s"]), 3)
        t = 0.0 if -0.5 <= t < 0 else t  # a whoosh that starts just before the first frame
        rows.append((t, (r["event"].strip() or "sound")[:120], "sfx", note[:240]))
late = [r for r in rows if not 0 <= r[0] <= 180]
if late or len(rows) > 300:
    sys.exit(f"Not written: {len(late)} cues outside 0-180 s, {len(rows)} cues in all (limit 300).")
rows.sort(key=lambda r: r[0])
with open(dst, "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(("time", "cue", "bus", "note"))
    w.writerows(rows)
print(f"{len(rows)} cues written to {dst}")
