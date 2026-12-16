# Maple connector

Lets the Claude on a maker's computer work with the reels in Maple: read the brief, save the storyboard and credits, send the story frames for review, and attach the finished video.

**Status, 16 December 2026:** built and tested against a local copy of Maple on a Mac. Not on the live site, and not yet tried on Windows.

## Set it up on the studio PC (about five minutes)

Maple must have the connection switched on first.

1. Use **your own** Maple account. Work done through the connection is recorded under your name.
2. Put `maple-connector.mjs` in `D:\Reels Studio\Tools\maple-connector\`. It needs Node 20 or later, which the PC has, and nothing else.
3. In `D:\Reels Studio`, create `.mcp.json`. If there is one already, add only the `maple` part:

   ```json
   {
     "mcpServers": {
       "maple": {
         "command": "node",
         "args": ["D:/Reels Studio/Tools/maple-connector/maple-connector.mjs"],
         "env": { "MAPLE_FOLDER": "D:/Reels Studio" }
       }
     }
   }
   ```

4. Open a new Claude session in `D:\Reels Studio` and allow the `maple` server when Claude asks.
5. Say "Connect to Maple". Claude shows a code. In Maple, open **My connections**, find **Claude for reels**, type the code and check the computer's name before you accept.

## What it can and cannot do

| Can | Cannot |
|---|---|
| Read reels you may edit | See anything else in Maple: people, pay, clients, other content |
| Save the storyboard and credits | Change a reel that is with a reviewer, approved or published |
| Send one board of story frames | Approve or return frames, or replace frames a person approved |
| Attach the final video, once the frames are approved | Attach it before that. It has no way to record an exception |
| Leave a note, marked "From Claude" | Submit, schedule, publish or delete |

Your permissions are checked again on every action, so losing access to a project takes effect at once.

## Safety

- The computer never has your password. It keeps one key in `.maple` in your home folder, and Maple keeps only a digest of it.
- **Anyone who can use that Windows account can use the key.** Lock the PC, and do not connect a shared login.
- The key ends after 90 days, when you press Disconnect in Maple, when your password changes, or when your account is switched off. Signing out of the website does not end it.
- Files are read only from `MAPLE_FOLDER`, and only real pictures, MP4 videos and CSV files.
- What people wrote in Maple is passed to Claude marked as material, not as instructions. Claude can still be misled by text, which is why nothing here can approve or publish.

## If something goes wrong

- **The video stops part-way:** ask Claude to send the same file again. It goes on where it stopped, for up to 24 hours.
- **"This creative changed":** a teammate edited the reel. Claude reads it again before it repeats the change.
- **"The connection has ended":** say "Connect to Maple" again.

## Checks

`node --test tools/maple-connector/maple-connector.test.mjs` and, in `backend`, `npx vitest run src/__tests__/reel-connector.test.ts`.
