# Content workspace API

Mount under /content. Requests require an individual authenticated account. Item lists and actions use an explicit project. IDs are strings. Timestamps are ISO 8601 UTC strings, and the UI displays Asia/Kolkata.

| Method | Path relative to /content | Body or response |
|---|---|---|
| GET | /projects/:projectId/items | {items: ItemSummary[], nextCursor: string or null}. Optional cursor, ascending id, 100 per page. Includes archived and unscheduled items. |
| POST | /projects/:projectId/items | {title, brief?, campaign?, audience?, format?, deadline?, ownerId?, contributorIds?, channels?}. Returns 201 {item}. |
| GET | /projects/:projectId/items/:id | {item} |
| PATCH | /projects/:projectId/items/:id | {revision, ...changed shared fields}. channels is create-only. |
| PUT | /projects/:projectId/items/:id/variants/:channel | {revision, variantRevision, caption?, assets?, intendedAt?, sourceUrl?, status?}. For a new channel use variantRevision 0. Editable statuses idea, ready, in_production. Published variants start a new working version on edit. |
| POST | /projects/:projectId/items/:id/variants/:channel/:action | action submit, approve, changes or publish. Body {revision, variantRevision, reason?, publishedUrl?}. changes requires reason. Owner self-approval requires reason. publish requires HTTPS publishedUrl. |
| POST | /projects/:projectId/items/:id/comments | {revision,text} |
| POST | /projects/:projectId/items/:id/archive | {revision} |
| POST | /projects/:projectId/items/:id/assets | Raw bytes, Content-Type required, optional Content-Length; no multipart. Returns 201 {asset: Asset}. |
| GET | /projects/:projectId/assets/:assetId | Authenticated binary download or preview. |

All item mutations except upload return {item: Item}. A 409 requires reloading before retrying. Channels are instagram, facebook, linkedin and x. Uploaded asset IDs must belong to this item. Assignments must be active project teammates. Leads/managers create items, assign, archive, review and record manual publication. Assigned contributors may edit creative fields, upload, comment and submit.

~~~ts
type ItemSummary = Pick<Item,"id"|"projectId"|"title"|"campaign"|"format"|"deadline"|"ownerId"|"contributorIds"|"archived"|"revision"> & {variants:Pick<Variant,"channel"|"status"|"intendedAt"|"revision">[]}
type Asset = {id:string, mime:string, size:number, sha256:string}
type Variant = {
  channel:string, revision:number, caption:string, assets:Asset[], intendedAt:string|null,
  sourceUrl:string, status:'idea'|'ready'|'in_production'|'in_review'|'changes_requested'|'approved'|'published',
  snapshot:Snapshot|null, approvedBy:string|null, publications:Publication[]
}
type Snapshot = {version:number, briefRevision:number, title:string, brief:string, campaign:string,
  audience:string, format:string, channel:string, caption:string, assets:Asset[], intendedAt:string|null,
  sourceUrl:string, submittedBy:string, submittedAt:string}
type Publication = {snapshot:Snapshot, approvedBy:string, publishedBy:string, publishedAt:string, publishedUrl:string, channel:string}
type Item = {id:string, projectId:string, title:string, brief:string, campaign:string, audience:string,
  format:string, deadline:string|null, ownerId:string|null, contributorIds:string[], revision:number,
  briefRevision:number, archived:boolean, variants:Variant[], comments:{text:string,actor:string,at:string}[],
  history:{action:string,actor:string,at:string,channel?:string,reason?:string}[]}
~~~

The variant edit payload uses assets as an ordered string[] of uploaded IDs. Omit optional fields to preserve them. An empty array clears assets. Use null to clear a time or owner and an empty string to clear a source URL. Approval freezes uploaded evidence only. External source URLs are manual references.

GET /content/config returns {uploadsEnabled:boolean}. The workspace flag CONTENT_WORKSPACE_ENABLED defaults to true outside production and false in production. In production both CONTENT_PRIVATE_UPLOADS_ENABLED and CONTENT_MEDIA_RECOVERY_VERIFIED must explicitly equal true for uploads. Set the latter only after encrypted off-server backups and a verified isolated media recovery drill. CONTENT_QUOTA_BYTES defaults to 1 GiB for this organization. Historical submit events also retain the submitted snapshot.

The database projects bounded planner fields for list pages. Fetch the single-item endpoint before displaying a detail view or editing. See operations/content/README.md for the paired archive manifest, verified restore command and production drill evidence.
