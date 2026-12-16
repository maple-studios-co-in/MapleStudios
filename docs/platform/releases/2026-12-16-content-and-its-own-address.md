# Content, and its own address by invitation

**Live since 16 December 2026, 17:14 UTC** at `05d5f85`, from `release/2026-12-16-content`. The privacy notice followed at 17:38 UTC (`7360bc1`, `release/2026-12-16-invite-privacy`), and `content.maplestudios.ai` opened at 17:43 UTC. Previous live version: `6eb4fcf`. Approved by the owner in session, step by step.

**The next release must be built on `7360bc1`.**

## What is in it

- **Content**: the clearer path from idea to approved post, steps down the side, platform logos, captions written with the slides, month plans, owners for new posts. Walked by hand in `../content-review/2026-12-16-designer-walk.md`.
- **Claude for reels**: on (`CONTENT_REEL_CONNECTOR_ENABLED=true` in the server's settings).
- **The reel team**: in the code, switched off (`CONTENT_REEL_DIRECTOR_ENABLED`).
- **`content.maplestudios.ai`**: a landing page, requests for an invite, and sign-in to Content. Nothing else of the console answers there.
- **Invite requests** (`/admin/invites`): owners read who asked. Asking gives no access.

## How the address works

The same website and server answer at both addresses. There is no second copy of the data.

| At `content.maplestudios.ai` | |
|---|---|
| Anyone | Landing page, invite form, privacy, terms |
| Signed in, as their role allows | Content, My connections, notices |
| An owner | Also Invite requests |
| Refused for everyone (404) | Clients, leads, tasks, team, pay, settings and the rest of the website |

- Rules: `src/middleware.ts`, `next.config.ts`, `src/lib/content-host.ts`. Tests: `src/app/content-site/host.test.mjs`.
- Roles and permissions are the same at both addresses. Each has its own sign-in, and each accepts changes from its own pages only.
- The address goes live when its DNS record is made, not when the software is released.

## Who can be invited now

- **Maple's team: yes.**
- **Outside designers: not yet.** The AI works only in Maple's own Marketing project (`assertScope` in `automation.ts`). An outside designer would sit inside that project with Maple's posts, brand and AI budget, and other testers' posts. They need a project of their own first.

## How it went out

1. Two full releases with the server's own tool. Both candidates: 1,564 server tests passed, 2 skipped, none failed. Backups `pre-carousel-05d5f85a` and `pre-carousel-7360bc17`. Scripts and receipts: `/home/deploy/private/content-address-release/` and `/home/deploy/private/invite-privacy-release/`.
2. Claude for reels was switched on after the first release, on its own, with a restart of the API.
3. Cloudflare: an A record `content`, proxied like the main site.
4. nginx: `/etc/nginx/conf.d/zz-content-maplestudios-ai.conf`, put there by `open-address.sh` in the release folder, run by the owner. The name starts with `zz` because it uses a log format that `maplestudios-ai.conf` defines. The certificate renews itself.

Still to do: the reel team, after its three indexes are confirmed on the server. Production does not build indexes by itself.

## Data and settings

- No data migration, no new dependency and no new required setting. `MAPLE_PUBLIC_ORIGIN` and `PUBLIC_BASE_URL` stay as they are.
- New collection used from day one: `maple_waitlist`. Kept until public launch, then deleted, as the owner decided on 15 December.
- Used only after the switches are on: `content_connector_connections`, `content_connector_pairs`, `content_reel_team_runs`, `content_reel_reviews`.

## Checks

- **Server tests**: 1,564 passed, 1 skipped, 1 failed. The failure is this Mac's: a test server can be given a port that another program already holds, and that program answers with an empty 404. It was reproduced on purpose, hits a different file each run, and the file passes alone.
- **Interface tests**: 406 passed. Types, lint and both builds pass.
- **Two independent reviews** of everything since the live version: nothing that blocks. The small faults they found are fixed or listed under Known limits.
- **Rehearsal with made-up data**: posts of every format made by the live version, opened and changed by this one, then opened and changed by the live one again. No page broke.
- **The address, built as for live and asked the way the secure server asks**: only the pages above answer, `maplestudios.ai` is unchanged, and each address refuses the other's requests. This found and fixed a fault that would have broken the landing page.
- **By hand at the address**: a designer signed in, used every tab and uploaded 12 MB; an invite was asked for and read by an owner; phone width.

- **On the live site**: all 30 posts and 11 carousels opened; every tab loaded; a test post was created, edited and archived. No server error since the release.
- **Claude for reels, live**: a Mac connected with the owner's code, saved a storyboard, credits and one board of frames, and was refused the video until the owner approved the frames. A 203 MB video then went up in 77 seconds. The Mac was disconnected afterwards.
- **The address, from outside through Cloudflare**: landing page, sign-in, privacy and files answer; clients, leads, team and tasks do not; another site's sign-in is refused.

## Not verified

- Posting to a real account, and real AI pictures or video for reels.
- An invite request stored on the live site: only one without an email was sent, and it was refused.
- A person signed in at the new address on the live server. This was done on a local copy.
- Claude for reels on a slow line or on Windows.

## Known limits

- Setup links, password links and email links still open `maplestudios.ai`. They work, and the person can then sign in at the new address.
- Canva, Figma and Instagram accounts are connected from `maplestudios.ai`, where those services return to.
- If the reel team is switched on and later off, reels it directed wait until it is on again: their storyboard cannot be approved or unlocked meanwhile.
- A notice that joins several handed-over posts is not updated when one of them moves on.

## Going back

- The server returns to `6eb4fcf` with its own tool. Posts made or changed by this version opened, saved, went to review and were approved in `6eb4fcf` in the rehearsal, carousels included. The saved format of slides has not changed.
- `content.maplestudios.ai` must be taken out of nginx first (remove `zz-content-maplestudios-ai.conf` and reload): `6eb4fcf` knows nothing of it and would show the agency site and the whole sign-in console there.
- `6eb4fcf` cannot verify a backup made after this release (format 14). Keep this release's `operations/content`.
- `6eb4fcf` does not know the separate switch for daily suggestions. If someone turned those off, turn generation off before going back, or the paid daily run starts again.
