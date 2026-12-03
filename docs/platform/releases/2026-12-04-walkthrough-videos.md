# Vendor walkthrough videos hosted

Deployed 3 December 2026, 20:10 UTC (4 December IST) at `0b37e8d6351dd5ab7eb7555cb0d73aaa93ee8c79`, from `feature/content-creative-agents`. Previous live revision: `1d5afeaadaf6c7702720197d490bd5c0975bb567`. Frontend-only: the only non-documentation change is two files added under `public/walkthroughs/`. The API was not restarted.

## What is public

- `https://maplestudios.ai/walkthroughs/canva-connection.mp4` — 15 steps, about 92 seconds.
- `https://maplestudios.ai/walkthroughs/figma-connection.mp4` — 10 steps, about 62 seconds.

Both are 1280×720 H.264 with no audio, assembled from real captures of the restricted reviewer account on the synthetic project, with a caption panel and click markers. They are stepped captures rather than continuous recordings. The provider consent screens show `admin@maplestudios.ai`; no password, code or callback address appears. The owner watched and approved both before hosting. The pages are not linked from the site or the sitemap.

## Verification

The candidate passed frontend tests, operations tests and the production build in the verification checkout. The release script asserted that every changed path was documentation or one of the two video files, and that runtime backend code, `shared/`, all other `public/` content and every dependency manifest were unchanged. After the swap, both video paths, the three policy pages, eight other routes and API `healthz` returned 200, and the existing access and creative-connection checks passed.

Over public HTTPS both videos return 200 as `video/mp4`, a byte-range request returns 206, and the downloaded Canva file's SHA-256 matches the approved local file. Receipt: `/home/deploy/private/walkthrough-videos-0b37e8d6/`; scripts and logs: `/home/deploy/private/walkthrough-videos-release/`; previous build retained as `.next-before-0b37e8d6`.

## Where the links are used

Canva Draft → Testing instructions → App walkthrough video link (saved; required actions now 5). Figma Draft → Publish → Testing instructions → Testing video URL (saved and confirmed after reload). Neither app was submitted.

To take the videos down, remove the two files in a new release; the vendor fields would then need new links.
