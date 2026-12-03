# Creative agents and connector activation

The Content Settings copywriting tab stores up to 24 Markdown skills per project, 16 KB each, with ten previous versions. Imports and edits become proposals; an owner activates a reviewed version. Approved files are selected automatically by relevance or explicitly (up to six). The model receives only scoped writing guidance, not executable skills or tools. Imports do not train the model.

The Script step contains a Claude assistant. It uses the current unsaved script, topic/brief, scoped factual references, brand settings and approved skills. Prepare shows the selected skills and cost reservation; Generate calls the existing configured provider. Apply changes only the local draft; Save remains a separate revision-checked action. Conversation context is bounded and transient. Requests are idempotent, share existing budgets and admission limits, and preserve uncertain billing holds. Startup recovery refunds provably unsent requests and marks interrupted sent requests uncertain without replaying them.

## Creative tools

Owners configure company developer applications under Content Settings → Models & budget → Creative tools. No real provider app credentials are bundled.

### Canva

Configure a user-authorized Canva developer app with these scopes:

- `design:content:read`
- `design:content:write`
- `design:meta:read`

Register `https://maplestudios.ai/admin/content/connectors/canva` as the OAuth redirect. Save client ID and secret in the owner-only settings form, then each editor connects their own Canva account. Secrets and tokens are encrypted server-side, PKCE state is one-time/actor-bound/ten-minute, and cancelling or replacing authorization cannot resurrect a disconnected account. Configuration changes require reconnecting. Disconnect removes local credentials; revoke the app in Canva as well when access should end at the provider.

From a content item's Design stage, create a **blank** 1080×1350 (or 1080×1920 for reel/story) design, or save an existing design link. This does not auto-populate a native Canva template. Ask Canva for a PNG, PDF or vertical 1080p MP4 export and check its status. Download the resulting file and upload it to the channel draft for normal review. No automatic remote-file ingestion, template autofill or lossless conversion is claimed. If creation is uncertain, check Canva before starting a new request; retrying the same request never creates another design.

### Personal connections

`/admin/connections` is available to every active individual account, including staff without generation permissions. Each person can authorize, reconnect or disconnect only their own Canva and Figma account. Company OAuth app configuration stays owner-only. Connections grant no Maple project, approval or publishing permissions. Private provider files are not indexed or automatically shared; explicit attached exports follow the Maple project's permissions.

### Figma

The personal OAuth connection requests only `file_metadata:read`. An item with a linked Figma file can check its name and update details using the caller's own Figma access. Results are transient and not persisted for other members. Editing remains in the Figma editor/plugin. Configure the company app and exact callback `https://maplestudios.ai/admin/content/connectors/figma` first. A private Figma app is restricted to its associated team/organization; serving arbitrary outside accounts requires the appropriate public-app vendor approval.

The existing Maple Figma plugin is downloadable from settings and the Design panel. Carousel JSON export/import remains the editable handoff. See `integrations/maple-content-figma/README.md` for supported fields and restrictions. Arbitrary composition round trips and live synchronization are not supported. A company-file pilot remains necessary.

### Adobe Express

Configure an Adobe Express Embed SDK client ID, exact public app name, allowed Maple domain and required vendor production approval. Only then enable the embedded editor. The editor is loaded on demand from Adobe's official SDK and supports interactive design creation/download. Upload the finished export to Maple. Creative Cloud subscription alone does not configure the developer app; this integration is not a Photoshop/Premiere or Firefly server automation connector.

## Reel workflow

See `reel-workflow.md`. The first release includes per-channel storyboards, JSON/SRT exports and a bounded browser-rendered silent text-template MP4. Narration, generated footage, external editor workflow automation and server rendering are not included. The editor supplied a Claude artifact URL on 3 December 2026, but its contents could not be retrieved; workflow text or an accessible export is still needed before automating its steps.

## Verification and activation boundaries

Automated tests mock Canva token/design/export responses and Claude calls. No real provider authorization, paid model call, public publishing or company content mutation is part of these tests. Production activation must separately verify account entitlement, authorization, exact export and returned media. Publishing remains behind the existing approval and channel connection controls.

References checked 3 December 2026:

- https://www.canva.dev/docs/apps/rest-apis/authentication/
- https://www.canva.dev/docs/apps/rest-apis/reference/designs/create-design/
- https://www.canva.dev/docs/apps/rest-apis/reference/exports/create-design-export-job/
- https://developer.adobe.com/express/embed-sdk/docs/guides/tutorials/full-editor

Personal Figma references checked 3 December 2026:

- https://developers.figma.com/docs/rest-api/oauth-apps/
- https://developers.figma.com/docs/rest-api/changelog/#may-16-2025
- https://developers.figma.com/docs/rest-api/file-endpoints/#get-file-metadata
