# Owner decision: let Maple render finished Figma frames

Status on 6 December 2026: **approved by the owner**, who also approved the wording for the privacy notice, Terms 1.2 and the Figma listing. The rollout record is at the end of this note. The text below is the decision note as written on 4 December, when the feature was built and switched off.

## The decision

Today a designer finishes a carousel in Figma, exports each frame by hand and uploads the files to the Maple draft. The new action, **Attach Figma frames to the draft**, does that in one click: Maple asks Figma to render the slide frames and adds the images to the draft's review assets.

Figma only renders frames for an app that holds the `file_content:read` scope. Maple's Figma connection holds `file_metadata:read` only, and the privacy notice, the Terms and the Figma Draft listing all say the connection reads file details and nothing else. Switching this on therefore widens what Maple is permitted to read from a connected person's Figma account, from file names and update times to the contents of files they can access.

Recommendation: decide this together with the Figma listing submission, not after it. Figma reviews the scopes an app requests, and changing a scope after approval means republishing the app.

## What the feature does when it is on

- Runs only when a person clicks the button, with that person's own Figma connection.
- Requests one thing from Figma: `GET /v1/images/:key` for the file linked to the item, limited to the slide frames that the Maple Content plugin's returned manifest identified. Maple does not list the file's pages, read its layers or request any other frame.
- Requires the returned manifest to come from the same file that is linked on the item, and the deck not to have changed since it was returned.
- Sends the rendered JPEG (Instagram) or PNG files through the existing private upload path: `content.upload` and `content.update` on the item, the same file type, signature and 25 MiB checks, the storage quota, the ten-asset limit per draft and the item revision check. Video slides are left out.
- Stores the image files as review assets. It does not store Figma layer data, and it does not write to Figma.

## What stays the same while it is off

- Maple asks Figma for `file_metadata:read` only. Existing connections, the connect flow and the file check behave exactly as they do today.
- The route `POST …/items/:id/figma-frame-attachments` answers 404 and the button is not shown.
- The switch is the server environment variable `FIGMA_FRAME_RENDER_ENABLED`. Unset, or any value other than `true`, means off.

## Everything that has to change to switch it on

Do these in order. Steps 1 to 5 need the owner's approval of wording; none of it is drafted into the public pages.

1. **Figma developer app (Maple Studios Platform, client ID `pyHja6SYC8PMqTSg2Hvo5H`, Draft).** Add the `file_content:read` scope under OAuth scopes. Until the app has that scope, a connect request that asks for it fails for everyone, so this must be saved before the server switch in step 7.
2. **Figma listing description.** The saved Draft text says "The application requests file metadata access only." Replace it with wording that states both reads, for example: "A user links a Figma file to a content item and checks its name and last-modified information. On the user's explicit request, Maple also renders the slide frames of that file as images and attaches them to the content item. The application does not edit Figma files or automatically synchronize design content."
3. **Figma scope explanation.** The Draft has an explanation for `file_metadata:read` only. Add one for `file_content:read`: it is used solely to call the image render endpoint for frames the user returned from the Maple Content plugin, when the user asks, and no file structure is stored.
4. **Privacy notice, `src/app/privacy/page.tsx`, section "Your Canva and Figma connections".** The sentence "The Figma connection is limited to reading available details of a file you link, including its name, update time, editor type and version. It does not edit the Figma file or synchronize its canvas with Maple." must change to describe frame rendering: what is requested (rendered images of the slide frames of the linked file), when (only on request), what Maple keeps (the image files, as review assets under the project's permissions) and that Figma's permission covers file contents of files the person can access even though Maple requests only those frames. The paragraph on what disconnecting removes should mention that attached images stay with the content item.
5. **Terms, `src/app/terms/page.tsx`, section 3 "Your own Canva and Figma accounts".** The sentence "The Figma connection reads available details of a file you explicitly link, such as its name and when it was last changed. It does not edit or synchronize the Figma canvas." needs the same addition. This is a material change, so it needs a new Terms version and effective date in `src/lib/legal.ts`, as was done for the Canva deck import (Terms 1.1).
6. **Figma testing steps and walkthrough video.** The six reviewer steps in `creative-vendor-review-pack.md` and the hosted video `https://maplestudios.ai/walkthroughs/figma-connection.mp4` show a consent screen listing only "Read metadata of files you can access" and state "metadata only". Add steps for returning a deck from the plugin and attaching frames, and re-record the video so the consent screen and narration match the two scopes. The reviewer would need the plugin installed, which the current instructions deliberately avoid; alternatively seed the synthetic item with a returned manifest so the reviewer only clicks the button.
7. **Server switch.** Set `FIGMA_FRAME_RENDER_ENABLED=true` in the API environment and restart, after steps 1 to 6 are live.
8. **Forced reconnection for every user.** A Figma token carries the scopes it was granted with. Every existing connection, including the owner's, stays metadata-only until that person chooses **Reconnect Figma** in My connections and approves the new consent screen. Until then their file check keeps working and the attach button is replaced by a line asking them to reconnect. Tell connected staff when the switch happens. Because Figma keeps one grant per Figma user and app, a reconnect replaces the old grant rather than adding to it.
9. **Vendor review pack and data inventory.** Update the scope table ("No canvas nodes or rendering API requested by this OAuth integration"), the data-handling rows and the scope sentence at the top of `creative-vendor-review-pack.md`, and `creative-handoff-capabilities.md`.

## What has and has not been verified

- Automated tests cover: off by default (metadata scope requested, route absent, status unchanged); on with an old connection (file check still works, attach asks for reconnection); on with a new connection (frames requested with the person's own token, attached through the upload path, repeat request refused); refusals for a missing or mismatched manifest, a failed render, an unexpected download host, mismatched file bytes, a full draft and missing Maple permission.
- **Not verified against Figma.** No request has been made to Figma with `file_content:read`, because the developer app does not have that scope and this note does not authorize adding it. Before release, with the scope enabled on the app and a synthetic file, confirm: the consent screen text for two scopes; that `GET /v1/images/:key` returns the frames at 1080×1350 with `scale=1`; and the host name of the returned image URLs. The server accepts only Figma's S3 bucket hosts (names of the form `figma-<bucket>.s3.<region>.amazonaws.com`); if Figma serves renders from another host the action will refuse and the allow-list in `personal-figma.ts` needs that host added.
- A render that fails part-way can leave image files stored but not attached to the draft, the same as the Canva export attachment. They are not shown anywhere and count toward storage until removed.

## Related change that is already on

Independent of this decision, the branch adds a guard for Figma's one-grant-per-user rule. When Figma rejects a stored token as invalid, Maple now marks that person's connection **Reconnect needed** instead of continuing to show **Connected**, and stops sending the dead token. It does not change scopes or what is read.

## Rollout record (5–6 December 2026)

Steps 1 to 5, 7 and 8 above were carried out; see `releases/2026-12-05-figma-frame-attachment.md`. The first real attachment on the synthetic item returned two 1080×1350 JPEGs, and Figma's render host passed the allow-list. Step 6 (reviewer steps and walkthrough video) and the remaining review-pack rows in step 9 are still to do before the Figma listing is submitted. The owner was the only person with a Figma connection and has reconnected.
