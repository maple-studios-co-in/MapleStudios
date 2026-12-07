# Individual creative handoffs — 2026-12-03

## Verified API capabilities

Canva uses only `design:meta:read`, `design:content:read`, and `design:content:write`. A member explicitly links a design to a Maple draft, then checks its title, page count and modification time with their own account. Those details are returned privately and never persisted. Creating a new design starts a blank editable canvas; it does not populate a Maple carousel. Since 4 December 2026 a separate explicit action sends a saved carousel deck to Canva as an editable design, and a finished export can be attached to a draft; see `canva-deck-import.md`. New shared links use the canonical design ID rather than Canva’s temporary, user-specific API return URL. Canva deletes blank designs that remain unedited for seven days. Sources: [Get design](https://www.canva.dev/docs/apps/rest-apis/reference/designs/get-design/), [Create design](https://www.canva.dev/docs/apps/rest-apis/reference/designs/create-design/).

Exports use regular quality and PNG, JPG, PDF or MP4. Maple checks [available export formats](https://www.canva.dev/docs/apps/rest-apis/reference/designs/get-design-export-formats/) using the existing content-read scope before creating an export. Formats restricted to selected pages are rejected for Maple’s whole-design operation; export selected pages inside Canva instead. Results remain subject to Canva permissions, review requirements and licensing. Download URLs last 24 hours. A read-only route reports which formats Canva offers for the linked design. Built on 7 December 2026 and switched off (`CANVA_EDITABLE_RETURN_ENABLED`): bringing text edited in Canva back into the saved slides through a PowerPoint export; see `canva-editable-return.md`. Sources: [Create export](https://www.canva.dev/docs/apps/rest-apis/reference/exports/create-design-export-job/), [Export status and failures](https://www.canva.dev/docs/apps/rest-apis/reference/exports/get-design-export-job/).

Figma’s `file_metadata:read` permits metadata checks for the explicitly linked file. From 6 December 2026 Maple also requests `file_content:read`, used only to render the slide frames a person returned with the plugin when they choose to attach them to a draft. Maple does not read layer content or write layouts. Editing uses the existing local Maple plugin: download the saved deck JSON, import into Figma Design, edit native text/colors/layouts, and return supported edits through Carousel Studio. Media requires manual placement; arbitrary composition and playable video do not round-trip. See [plugin instructions](../../integrations/maple-content-figma/README.md) and [Figma metadata endpoint](https://developers.figma.com/docs/rest-api/file-endpoints/#get-file-metadata).

Released on 5 December 2026 (20:14 UTC, `a413181`; see `releases/2026-12-05-figma-carousel-production.md`): the plugin builds auto-layout frames with shared styles and returns footer edits, and a connection whose token Figma rejects shows as needing reconnection. Rendering finished frames into a draft exists but is switched off, because it needs `file_content:read`; see [the owner decision note](figma-frame-render-decision.md).

## Guardrails and lifecycle

- OAuth tokens stay encrypted and actor-bound. Metadata responses are private/no-store; no provider thumbnail, owner detail or download URL is saved to shared records.
- Explicitly saving a working link shares only that link with authorized draft collaborators. It does not grant access inside Canva or Figma.
- Export creation validates the client’s draft revision and link version, then rechecks Maple permissions, connection state and linkage at provider boundaries. Polling rechecks the same boundaries and verifies the returned job ID.
- Recent-job recovery returns only the caller’s job for the current draft revision/link. Its application validity ends 24 hours after creation; expired jobs cannot be polled. Records are retained in the existing backup-covered collection; no physical TTL index is introduced on that shared collection.
- No automatic provider polling or paid generation. A person requests each create/export and manually checks status. Expired or failed exports require a new explicit request. Provider error messages are not echoed; known failures use bounded local guidance.

## Verification and remaining gates

Local tests mock vendor APIs and cover encrypted account isolation, OAuth races, private metadata, unsupported/partial export formats, stale revisions and links, actor-bound recovery, expiry, revoked access, failure sanitization and provider host validation. Type checks cover frontend and backend.

These checks do not prove a real design creation/export, plugin rendering or vendor approval for all employees. Figma app publication/team restrictions and Canva integration access rules remain vendor gates. No new scopes, autofill, layer-write API, brand-template entitlement, paid feature, or live synchronization is implied by this change.

## Live Canva pilot — 3 December 2026

At deployed revision `d86ec36`, the Owner created a clearly labeled synthetic Image post in Maple Studios Marketing: **Connector verification — do not publish**. Maple created Canva design `DAHcrgYA3Zg`, privately read its title and one-page count, requested a regular PNG export and returned **Export ready** with a download link. No AI generation, publication, messages, client data, premium elements or paid upgrades were used. The Maple test item was archived and the active board returned to seven creatives. Canva's blank design remains subject to its unedited-design expiry.

This proves the real owner create/metadata/export API round trip. It does not prove artwork quality, automatic import into Maple, Figma plugin rendering, or general employee distribution. Temporary signed download URLs are deliberately not recorded.
