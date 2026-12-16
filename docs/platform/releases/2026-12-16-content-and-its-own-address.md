# Content, and its own address by invitation

**Prepared on 16 December 2026. Not released.** Built on the live version `6eb4fcf`, which must still be live when this goes out. Branch `release/2026-12-16-content`.

## What is in it

- **Content**: the clearer path from idea to approved post, steps down the side, platform logos, captions written with the slides, month plans, owners for new posts. Walked by hand in `../content-review/2026-12-16-designer-walk.md`.
- **Claude for reels and the reel team**: in the code, switched off (`CONTENT_REEL_CONNECTOR_ENABLED`, `CONTENT_REEL_DIRECTOR_ENABLED`).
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

## Steps

Each needs the owner's go-ahead.

1. **Release the software**, both switches off. The server runs every test on the candidate, takes a backup, swaps, runs the safety checks and goes back by itself if one fails. Use this release's `operations/content` for every backup from here on.
2. **Try it on `maplestudios.ai`**: one post from brief to approved, signed in as a maker and a reviewer.
3. **Open the address.**
   - nginx: a server block for `content.maplestudios.ai` with the same proxy settings as `maplestudios.ai`. It must pass the public `Host` and `X-Forwarded-Proto: https`, and keep the 26 MiB limit and the rule that leaves query strings out of logs.
   - Certificate for that name.
   - Cloudflare: a DNS record for `content`, proxied like the main site.
   - From outside: `/` 200, `/admin/content` 200, `/admin/leads` 404, `/api/v2/admin/leads` 404, one invite request stored and then removed.
4. **Switch on Claude for reels** after one large video sent over an ordinary connection. Switch on the reel team after its three indexes are confirmed on the server: production does not build indexes by itself.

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

## Not verified

- Anything on the live server, posting to a real account, and real AI pictures or video for reels.
- The nginx block and certificate: they do not exist yet.

## Known limits

- Setup links, password links and email links still open `maplestudios.ai`. They work, and the person can then sign in at the new address.
- Canva, Figma and Instagram accounts are connected from `maplestudios.ai`, where those services return to.
- The privacy notice does not mention invite requests. Suggested section, for the owner to approve: "If you ask for an invite to Maple Content, we keep your email address and your optional answer to contact you about access and plan the beta. We delete the list when Maple Content opens to the public, or sooner if you ask."
- If the reel team is switched on and later off, reels it directed wait until it is on again: their storyboard cannot be approved or unlocked meanwhile.
- A notice that joins several handed-over posts is not updated when one of them moves on.

## Going back

- The server returns to `6eb4fcf` with its own tool. Posts made or changed by this version opened, saved, went to review and were approved in `6eb4fcf` in the rehearsal, carousels included. The saved format of slides has not changed.
- `content.maplestudios.ai` must be taken out of nginx first: the live version knows nothing of it and would show the agency site and the whole sign-in console there.
- `6eb4fcf` cannot verify a backup made after this release (format 14). Keep this release's `operations/content`.
- `6eb4fcf` does not know the separate switch for daily suggestions. If someone turned those off, turn generation off before going back, or the paid daily run starts again.
