# The creative team fits its limit and keeps your numbers

**Prepared on 17 December 2026. Not released.** Built on the live version `7360bc1`, which must still be live when this goes out. Branch `release/2026-12-17-creative-team`.

## What is in it

- **Cost**: a creative team run sets aside what it can need, not everything twice. Six slides with three or four high-quality pictures fit a $5 run. The limits themselves are unchanged, and a run still cannot pass the amount set aside for it.
- **Numbers**: a time of day or a count that the saved script gives needs no source. Percentages, money, shares, durations and measurements still do.

Both are described in `../creative-agents.md`. Only the server part changes: no new setting, dependency, data migration or screen.

## Checks

- 1,627 server tests passed, 1 skipped, none failed. Types, lint and both builds pass.
- Worst case: every role repeating its work at the highest price stays within the amount set aside. With the check taken out on purpose, the tests fail.
- Real answers, stand-in pictures, a $5 limit: the three carousels that had stopped on a number were each run twice. All six finished.

## Not verified

- A run with new AI pictures on the live site. The OpenAI account was topped up on 17 December.
- How much the live project sets aside with its writing guides. Three high-quality pictures are expected to fit.

## Going back

`7360bc1` reads everything this version writes. A run in progress when the server restarts is stopped and settled as before.
