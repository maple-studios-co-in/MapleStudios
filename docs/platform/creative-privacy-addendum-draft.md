# Creative connections: privacy and deletion addendum — draft

Prepared 3 December 2026 for owner review. This is proposed text for the existing `/privacy` and `/data-deletion` pages, not a published policy or a compliance attestation. Only this draft document has been added. The factual sections below reflect the current connector implementation; the owner decisions at the end must be resolved before publication.

## Proposed factual addition to the privacy notice

### Your Canva and Figma connections

You can connect your own Canva or Figma account to your individual Maple Studios account. Maple uses that authorization for actions you request on content you are permitted to access. Connecting a provider does not give you access to additional Maple projects or give other Maple users your provider credentials.

Maple stores the access and refresh credentials needed to maintain your connection, their expiry information and the connection's association with your Maple account. Figma may also return an account identifier, which Maple stores with that connection. Stored provider credentials are encrypted on the server. Information used to complete authorization includes a temporary request identifier, expiry and encrypted verification value.

When you create a blank Canva design from Maple, Maple sends Canva the content item's title and design dimensions. When you send a saved carousel deck to Canva, Maple sends Canva a file containing that deck's slide text, colours and layout and its still images, and the item title. Maple keeps a record of the request: who sent it, the content item, Canva's job identifier, revisions and time. When you check a linked design, Maple requests available information such as its title, update time and page count. Figma's connection is limited to reading available metadata about a linked file, including its name, update time, editor type and version. It does not edit the Figma file or automatically synchronize its canvas with Maple.

Private metadata fetched through your connection is returned to you; the connector does not save those returned details for other project members. When you explicitly save a design link, Maple retains the provider, file URL or design identifier, related project and content item, who linked it, and revision and timing information. People permitted to read that content item can see the saved link. Saving it does not change the design's sharing permissions in Canva or Figma.

When you request a Canva export, Maple retains information needed to track the request, including the export job and design identifiers, selected format, requesting account, related content item, revisions and request time. Download links returned by Canva are shown to the requesting user and are not stored in those tracking records. Exported artwork enters Maple's content storage only when you choose to attach an export to a draft or upload it yourself. When you attach an export, Maple downloads the files from Canva and stores them as review assets of that content item. Review and publishing remain separate actions.

Canva and Figma process activity performed through their services under their own policies. Editing a design in those services and deleting a file there are separate from managing a Maple content item. The downloadable Maple Figma development plugin is a separate, manual file-transfer workflow; authorizing the Figma connection does not automatically run that plugin or transfer a deck.

### Disconnecting a creative account

Choose **Disconnect** for the provider in **My connections** to remove the active credentials and pending authorization requests stored for that connection in Maple. This stops Maple from using that stored connection. The current Disconnect action does not revoke the authorization at the provider; use the provider's own account settings to revoke Maple's access there.

Disconnecting does not delete saved design links, export-tracking records, uploaded artwork, project history, Canva designs or Figma files. It also does not immediately remove credentials or other records from existing recovery backups. Deletion of Maple records can be requested separately as described below. Manage files held by Canva or Figma through the relevant provider.

## Proposed factual addition to deletion instructions

Include **Canva and Figma connections** in the page's list of relevant services, alongside its existing services. Add:

> For a Canva or Figma connection, email **admin@maplestudios.ai** with the subject **Platform data deletion request**. Identify the email associated with your Maple account, the provider, and the Maple design links, content items or connection records you want reviewed for deletion. Include a record link only when it is needed to identify your request. Do not send passwords, verification codes, OAuth tokens, API keys or copies of confidential designs with the initial request.
>
> You can remove the active connection yourself through **My connections → Disconnect**. Revoke the authorization separately in the provider's account settings. Neither action automatically deletes existing project content or files stored in the provider. We may ask for enough information to verify that the request relates to your account. We will reply with the action taken or an explanation of records that remain.
>
> Active records and recovery backups have separate lifecycles. Removing an active record does not immediately erase every backup copy. We will explain any remaining recovery copies or required records when handling your request.

## Owner decisions that block publication

The paragraphs above are implementation-backed copy, not a complete retention policy. Do not publish this addendum as a complete notice until the following are settled and reflected in final wording:

| Decision | What is verified / what remains open |
| --- | --- |
| Active-record retention | Authorization requests expire for use after ten minutes, and Maple's Canva export-tracking access window is 24 hours. These are validity windows, not deletion schedules. Automatic deletion of every expired authorization/export row was not found. Decide and implement the retention/deletion process for credentials, expired requests, export jobs, design links and creation-attempt records. |
| Backup handling | Connector records are included in database recovery backups. The scheduled full-database/configuration job was updated to encrypt new archives on 3 December; 57 older owner-only unencrypted archives remain, totalling 44,038,845 bytes. The separate Content job has an observed encrypted R2 receipt and retains seven matching local daily archives (not necessarily seven days). R2 lifecycle, Google Drive scheduling, deletion handling and the complete access inventory remain unverified. See `legacy-growth-backup-recovery.md`; do not claim all backups are encrypted or a universal retention period. |
| Deletion fulfillment | Confirm who monitors the existing public contact, how identity and record scope are verified, what can be deleted, what must remain and how remaining backup copies are explained. Do not add an unverified response-time or deletion SLA. |
| Provider revocation | Local disconnection is implemented; automatic provider-side token revocation is not. Decide whether to retain this accurately disclosed behavior or separately implement provider revocation before publishing different wording. |
| Organizational facts | Confirm the responsible legal entity, service/contact ownership and any applicable hosting, location, subprocessor or contractual disclosures. This draft supplies none of those missing facts and makes no legal-compliance claim. |
| Final page integration | Approve the wording, add the missing creative-provider coverage to both pages, and set the actual publication/update date only when published. Keep existing Meta/WhatsApp behavior and retention wording distinct from Canva/Figma. |

## Evidence and review boundary

Reviewed the current privacy/deletion source and `creative-vendor-review-pack.md`, whose implementation evidence includes:

- `backend/src/modules/content/creative-connectors.ts` and `personal-figma.ts`: actor-scoped credentials, metadata, saved links, export tracking, validity windows and local disconnection.
- `backend/src/lib/crypto.ts`: server-side AES-256-GCM encryption of stored credentials.
- `src/components/pages/admin/settings/PersonalConnections.tsx` and `content/CreativeHandoff.tsx`: user-requested operations and connection controls.
- `operations/content/local-backup.mjs`: encrypted recovery tooling; it does not establish the complete production retention policy.
- `src/app/privacy/page.tsx` and `src/app/data-deletion/page.tsx`: existing public contact and request wording.

No new legal or vendor-policy requirement is asserted, so this draft does not rely on external legal guidance. Production configuration, organizational facts and final publication remain separate owner reviews. No external account, form, app code or public page was changed.
