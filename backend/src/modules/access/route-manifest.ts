import {reelTeamManifest,reelTeamEnabled} from "./reel-team-manifest.js";
import { reelConnectorEnabled, reelConnectorManifest } from "./reel-connector-manifest.js";
// Explicit route allowlist. Update inventory and authorization tests when adding endpoints.
export type RoutePermission = {method:string;path:string;public:boolean;authority:string;permissions:string[];note?:string;conditional?:string};
export const routeManifest:RoutePermission[] = [
  ...(reelTeamEnabled ? reelTeamManifest : []),
  ...(reelConnectorEnabled ? reelConnectorManifest : []),
{method:"POST",path:"/api/v1/careers/applications",public:true,authority:"public",permissions:[],note:"Public job application with a PDF resume. Rate limited before the body is read; the website checks that the vacancy is open, and its general API proxy refuses this path."},
{method:"GET",path:"/api/v1/admin/applications",public:false,authority:"permission",permissions:["applications.read"],note:"Applicants' personal data. Never returns a resume."},
{method:"GET",path:"/api/v1/admin/applications/:id/resume",public:false,authority:"permission",permissions:["applications.download"],note:"Handler additionally requires applications.read."},
{method:"PATCH",path:"/api/v1/admin/applications/:id",public:false,authority:"permission",permissions:["applications.update"],note:"Handler additionally requires applications.read."},
{method:"DELETE",path:"/api/v1/admin/applications/:id",public:false,authority:"permission",permissions:["applications.delete"],note:"Permanent removal, for example when an applicant asks."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/campaign-plans", "public": false, "authority": "permission", "permissions": ["content.read", "content.create", "generation.read", "generation.run"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/campaign-plans", "public": false, "authority": "permission", "permissions": ["content.read", "content.create", "generation.read", "generation.run"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/campaign-plans/estimate", "public": false, "authority": "permission", "permissions": ["content.read", "content.create", "generation.read", "generation.run"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/campaign-plans/:eventId/drafts", "public": false, "authority": "permission", "permissions": ["content.read", "content.create", "generation.read", "generation.run"]},
{method:"POST",path:"/api/v1/waitlist",public:true,authority:"public",permissions:[]},
{method:"GET",path:"/api/v1/waitlist",public:false,authority:"owner",permissions:[]},
{method:"GET",path:"/api/v1/admin/leads/:id/enquiries",public:false,authority:"permission",permissions:["leads.read"],note:"Only explicitly linked enquiries under current lead read scope."},
{method:"GET",path:"/api/v1/business/clients/:id/sales-handoffs",public:false,authority:"permission",permissions:["clients.read"],note:"Immutable completed handoffs; evidence and terms additionally require commercial.read."},
{method:"GET",path:"/api/v1/admin/leads/:id/proposals",public:false,authority:"permission",permissions:["salesProposals.read"],note:"Handler additionally requires current lead read scope and proposal read permission."},
{method:"POST",path:"/api/v1/admin/leads/:id/proposals",public:false,authority:"permission",permissions:["salesProposals.create"],note:"Handler additionally requires current lead read scope and proposal read permission."},
{method:"GET",path:"/api/v1/admin/leads/:id/proposals/:proposalId",public:false,authority:"permission",permissions:["salesProposals.read"],note:"Handler additionally requires current lead read scope and proposal read permission."},
{method:"PATCH",path:"/api/v1/admin/leads/:id/proposals/:proposalId",public:false,authority:"permission",permissions:["salesProposals.update"],note:"Handler additionally requires current lead read scope and proposal read permission."},
{method:"POST",path:"/api/v1/admin/leads/:id/proposals/:proposalId/issue",public:false,authority:"permission",permissions:["salesProposals.issue"],note:"Handler additionally requires current lead read scope and proposal read permission."},
{method:"POST",path:"/api/v1/admin/leads/:id/proposals/:proposalId/accept",public:false,authority:"permission",permissions:["salesProposals.accept"],note:"Handler additionally requires current lead read scope and proposal read permission."},
{method:"GET",path:"/api/v1/admin/leads/:id/proposals/:proposalId/versions/:version/export",public:false,authority:"permission",permissions:["salesProposals.export"],note:"Handler additionally requires current lead read scope and proposal read permission."},
{method:"GET",path:"/api/v1/admin/inquiries/link-capabilities",public:false,authority:"permission",permissions:["inquiries.read"],note:"Reports global lead-link capability without returning lead data."},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/design",public:false,authority:"permission",permissions:["content.read"],note:"Handler applies content project scope."},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/export-formats",public:false,authority:"permission",permissions:["content.read"],note:"Handler applies content project scope; reads the linked design's export formats with the caller's own Canva connection and saves nothing."},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/exports",public:false,authority:"permission",permissions:["content.download"],note:"Handler applies content project scope."},
{method:"POST",path:"/api/v1/admin/inquiries/:id/lead",public:false,authority:"permission",permissions:["inquiries.read","inquiries.update","leads.read","leads.update","leads.create"],note:"Handler requires all five grants; preserves original enquiry and existing lead identity."},
{method:"POST",path:"/api/v1/admin/leads/:id/follow-ups",public:false,authority:"permission",permissions:["leads.update"],note:"Manual follow-up; handler applies assigned-lead scope."},
{method:"POST",path:"/api/v1/admin/leads/:id/convert",public:false,authority:"permission",permissions:["leads.convert"],note:"Handler additionally requires scoped lead read/update and client grants; new clients require commercial.update."},
{method:"GET",path:"/api/v1/admin/leads/offers",public:false,authority:"permission",permissions:["leads.read"],note:"Products and services offered to leads; counts cover only leads the caller may read."},
{method:"POST",path:"/api/v1/admin/leads/offers",public:false,authority:"permission",permissions:["leads.assign"],note:"Adds to the list for everyone."},
{method:"PATCH",path:"/api/v1/admin/leads/offers/:offerId",public:false,authority:"permission",permissions:["leads.assign"],note:"Renames, regroups, removes or restores. A rename additionally requires leads.update and retags leads and segments."},
{method:"GET",path:"/api/v1/admin/leads/assignees",public:false,authority:"permission",permissions:["leads.assign"],note:"Active account options; requires organization-wide assignment permission."},
{method:"POST",path:"/api/v1/admin/newsletter/preferences",public:false,authority:"permission",permissions:["audience.newsletter.read"]},
{method:"POST",path:"/api/v1/admin/newsletter/unsubscribe",public:false,authority:"permission",permissions:["audience.newsletter.read","audience.newsletter.update","audience.newsletter.consent"]},
{"method": "GET", "path": "/api/v1/content/studio/connectors/figma", "public": false, "authority": "session", "permissions": []},
{"method": "PUT", "path": "/api/v1/content/studio/connectors/figma", "public": false, "authority": "owner", "permissions": []},
{"method": "POST", "path": "/api/v1/content/studio/connectors/figma/authorize", "public": false, "authority": "session", "permissions": []},
{"method": "POST", "path": "/api/v1/content/studio/connectors/figma/complete", "public": false, "authority": "session", "permissions": []},
{"method": "DELETE", "path": "/api/v1/content/studio/connectors/figma", "public": false, "authority": "session", "permissions": []},
{"method": "GET", "path": "/api/v1/content/studio/connectors/video", "public": false, "authority": "session", "permissions": [], "note": "The signed-in person's own video connection: whether a key is held, when it was added and what its last free test said. Never any part of the key."},
{"method": "PUT", "path": "/api/v1/content/studio/connectors/video", "public": false, "authority": "session", "permissions": [], "note": "Adds or replaces the signed-in person's own key after a free test; a refused or untestable key is not saved. No one can set another person's."},
{"method": "POST", "path": "/api/v1/content/studio/connectors/video/test", "public": false, "authority": "session", "permissions": [], "note": "Tests the signed-in person's own key again with a call that costs nothing."},
{"method": "DELETE", "path": "/api/v1/content/studio/connectors/video", "public": false, "authority": "session", "permissions": [], "note": "Removes the signed-in person's own key."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/figma/file", "public": false, "authority": "permission", "permissions": ["content.read"]},
{method:"GET",path:"/api/v1/content/studio/connectors",public:false,authority:"session",permissions:[],note:"Own connection status only; credentials owner-only."},
{method:"POST",path:"/api/v1/content/studio/connectors/canva/authorize",public:false,authority:"session",permissions:[],note:"Current active individual authorizes their own Canva account; no Maple content permissions granted."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/connectors", "public": false, "authority": "permission", "permissions": ["generation.read"]},
{"method": "PUT", "path": "/api/v1/content/studio/connectors", "public": false, "authority": "owner", "permissions": []},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/connectors/canva/authorize", "public": false, "authority": "permission", "permissions": ["generation.read"]},
{"method": "POST", "path": "/api/v1/content/studio/connectors/canva/complete", "public": false, "authority": "session", "permissions": []},
{"method": "DELETE", "path": "/api/v1/content/studio/connectors/canva", "public": false, "authority": "session", "permissions": []},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/handoffs", "public": false, "authority": "permission", "permissions": ["content.read"]},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/items/:itemId/handoffs", "public": false, "authority": "permission", "permissions": ["content.update"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/canva/designs", "public": false, "authority": "permission", "permissions": ["content.update"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/canva/exports", "public": false, "authority": "permission", "permissions": ["content.download"]},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/canva/exports/:jobId", "public": false, "authority": "permission", "permissions": ["content.download"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/imports",public:false,authority:"permission",permissions:["content.update"],note:"Handler applies content project scope; only the caller's own pending import is returned."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/imports",public:false,authority:"permission",permissions:["content.update"],note:"Sends the saved deck to the caller's own Canva account on explicit request; handler applies content project scope."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/imports/:jobId",public:false,authority:"permission",permissions:["content.update"],note:"Checks the caller's own import and saves the design link when Canva finishes."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/returns",public:false,authority:"permission",permissions:["content.update"],note:"Off unless CANVA_EDITABLE_RETURN_ENABLED is set (404). Asks Canva for a PowerPoint export of the linked design with the caller's own connection; handler applies content project scope."},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/returns/:jobId",public:false,authority:"permission",permissions:["content.update"],note:"Off unless CANVA_EDITABLE_RETURN_ENABLED is set (404). Shows what the caller's own return would change; saves nothing."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/canva/returns/:jobId",public:false,authority:"permission",permissions:["content.update"],note:"Off unless CANVA_EDITABLE_RETURN_ENABLED is set (404). Applies the text the caller was shown to the saved deck at the stated revision."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/canva-export-attachments",public:false,authority:"permission",permissions:["content.upload"],note:"Handler requires content upload, update and download for the item, and the caller's own export."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/figma-frame-attachments",public:false,authority:"permission",permissions:["content.upload"],note:"Off unless FIGMA_FRAME_RENDER_ENABLED is set (404 otherwise). Handler requires content upload, update and download for the item and the caller's own Figma connection with file_content:read."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/copywriting/skills", "public": false, "authority": "permission", "permissions": ["generation.read", "learning.read"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/copywriting/skills", "public": false, "authority": "permission", "permissions": ["generation.read", "learning.read", "learning.propose"]},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/copywriting/skills/:skillId", "public": false, "authority": "permission", "permissions": ["generation.read", "learning.read", "learning.propose"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/copywriting/skills/:skillId/decision", "public": false, "authority": "owner", "permissions": ["learning.activate"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/copywriting/estimate", "public": false, "authority": "permission", "permissions": ["content.update", "generation.run"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/copywriting", "public": false, "authority": "permission", "permissions": ["content.update", "generation.run"]},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel", "public": false, "authority": "permission", "permissions": ["content.read"]},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel", "public": false, "authority": "permission", "permissions": ["content.update"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/draft", "public": false, "authority": "permission", "permissions": ["content.update"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/restore", "public": false, "authority": "permission", "permissions": ["content.update"]},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/export", "public": false, "authority": "permission", "permissions": ["content.download"]},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/record", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Asset register, sound cues and house-style notes; handler applies item scope, archive, closed-project and publication-lock checks."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/cues/import", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Parses a bounded CSV cue sheet; same handler checks as the record save."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/stills", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Sends one uploaded stills image for review; the image must belong to the item."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/stills/:decision", "public": false, "authority": "permission", "permissions": ["content.review"], "note": "Approve or return a stills round; self-review needs an organization owner and a recorded reason."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/generated-stills", "public": false, "authority": "permission", "permissions": ["content.read"], "note": "The current still of each scene, the latest runs and whether this person may generate. Costs only with generation.costs."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/generated-stills/estimate", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "The same people as a carousel generation: also needs generation.run in the generation project and content.upload on the item. Reserves and sends nothing."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/generated-stills/runs", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Queues a run of stills against a confirmed estimate. Same checks as the estimate; each still takes its own hold when it is sent."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/generated-stills/reconcile", "public": false, "authority": "owner", "permissions": [], "note": "Owner-only: records what the provider charged for a still whose outcome is not known, which changes the money record. Sends nothing."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/generated-stills/strip", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Composes one strip image from the current stills and stores it on the item; also needs content.upload. Sends nothing for review."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/clips", "public": false, "authority": "permission", "permissions": ["content.read"], "note": "Each scene's clip plan, takes and chosen take, the latest runs, and whether the caller holds a video connection of their own. Nothing of any key."},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/clips/plan", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Saves how each scene becomes a clip (silent, talking or none) in the production record. Handler applies item scope, archive, closed-project and publication-lock checks; the storyboard and its stills review are left alone."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/clips/estimate", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "What a run would send and what it is expected to cost the caller's own provider account. Also needs generation.run in the generation project and content.upload on the item. Sends and stores nothing."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/clips/runs", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Queues a confirmed run of clips with the caller's own video connection. Same checks as the estimate; nothing is held in Maple's budget, and each request is sent with the caller's own key."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/clips/choose", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Chooses the take a scene uses, or clears the choice. Sends nothing."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/clips/resolve", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Only the person whose key sent a request: asks the provider for it again by its ID (free, nothing new is sent) and stores the clip, or records what the provider's usage shows and closes it. Storing also needs content.upload."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/edit", "public": false, "authority": "permission", "permissions": ["content.read"], "note": "The saved edit of a reel, the takes and images it can be made from, the latest renders, and whether this server has a video tool."},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/edit", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Saves the edit: cuts, overlays, joins and sound, held to takes of this reel and files of this item. Handler applies item scope."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/edit/renders", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Queues a render of the saved edit on the server. Also needs content.upload. Sends nothing to any provider and costs nothing; one render runs at a time for the whole server."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/edit/tracks", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Adds an MP3 or M4A already uploaded to the item as a sound track for the edit, told by its own bytes; also needs content.upload."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/edit/tracks/rights", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Records that the caller says they own the track or have licensed it. Needed before the track can be used in an edit."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/edit/tracks/beats", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Finds the beat of a track with the server's own video tool and Maple's own estimate. Sends nothing to any provider."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/products", "public": false, "authority": "permission", "permissions": ["content.read"], "note": "The project's product library: each product's name, photos, logo and clips. Handler requires content.read in the project."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/products", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Adds a product to the project's library. Handler requires content.update in the project."},
{"method": "PATCH", "path": "/api/v1/content/projects/:projectId/products/:productId", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Renames a product. Handler requires content.update in the project."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/products/:productId/images", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Keeps an image of an item as a photo or the logo of a product, by a copy on the server, after the checks a product image passes anywhere. The caller must be able to open the source image. Also needs content.upload in the project, because it stores a file."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/products/:productId/clips", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Keeps a stored take as a clip of a product, by a copy on the server. The caller must be able to read the reel it comes from. Also needs content.upload in the project, and content.download on the reel the take comes from."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/products/:productId/remove", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Takes a photo, the logo or a clip out of a product's library."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/products/:productId/files/:assetId", "public": false, "authority": "permission", "permissions": ["content.read"], "note": "Serves one file of a product to someone who may read the project's content. Also needs content.download in the project, as any stored file does."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/reel-templates", "public": false, "authority": "permission", "permissions": ["content.read"], "note": "The templates a reel can be started from, with what each asks to be generated and its expected cost at the published rate."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/template", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Starts a reel from a template: replaces its storyboard and clip plan and saves the cut list, with a confirmation. Also needs content.upload on the item and content.read in the project. Generates nothing and costs nothing."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:itemId/reel/:channel/final", "public": false, "authority": "permission", "permissions": ["content.update"], "note": "Attaches an uploaded MP4 to the channel draft; unapproved stills need an explicit acknowledgement that is recorded."},
{"method": "GET", "path": "/api/v1/content/studio/creative/projects", "public": false, "authority": "permission", "permissions": ["generation.read"]},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/creative-settings", "public": false, "authority": "permission", "permissions": ["generation.read"]},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/creative-settings", "public": false, "authority": "permission", "permissions": ["generation.update"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/creative-settings/analyse", "public": false, "authority": "permission", "permissions": ["generation.read", "generation.update", "generation.run"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/creative-settings/guidance", "public": false, "authority": "permission", "permissions": ["learning.propose"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/creative-settings/guidance/:ruleId/decision", "public": false, "authority": "permission", "permissions": ["learning.activate"]},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/creative-defaults", "public": false, "authority": "permission", "permissions": ["generation.read", "generation.run"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/source-imports/file",public:false,authority:"permission",permissions:["ideas.create"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/source-imports/url",public:false,authority:"permission",permissions:["ideas.create"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/source-imports/:sourceId",public:false,authority:"permission",permissions:["ideas.read"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/source-imports/:sourceId/confirm",public:false,authority:"permission",permissions:["ideas.create"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/ideas/:ideaId/references",public:false,authority:"permission",permissions:["ideas.read"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/ideas/:ideaId/references",public:false,authority:"permission",permissions:["ideas.update"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/source-imports/:sourceId/asset",public:false,authority:"permission",permissions:["ideas.read"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/studio",public:false,authority:"permission",permissions:["content.read"]},
{method:"PUT",path:"/api/v1/content/projects/:projectId/items/:itemId/studio",public:false,authority:"permission",permissions:["content.update"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/export",public:false,authority:"permission",permissions:["content.download"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/figma",public:false,authority:"permission",permissions:["content.update"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/storyboard-approval",public:false,authority:"permission",permissions:["content.update"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/jobs",public:false,authority:"permission",permissions:["content.read"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/jobs",public:false,authority:"permission",permissions:["content.update"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/jobs/:jobId/apply",public:false,authority:"permission",permissions:["content.update"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/jobs/:jobId/cancel",public:false,authority:"permission",permissions:["content.update"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/estimate",public:false,authority:"permission",permissions:["content.update"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:itemId/studio/concepts",public:false,authority:"permission",permissions:["content.update","generation.run"]},
{method:"GET",path:"/api/v1/content/studio/styles",public:false,authority:"permission",permissions:["generation.run","generation.update","generation.read"],note:"Any current generation-run or settings-update grant; mutations owner-only."},
{method:"GET",path:"/api/v1/content/studio/styles/reference-images",public:false,authority:"owner",permissions:[],note:"Lists stored images of the generation project that the owner may open, for choosing a style's reference images. Metadata only."},
{method:"POST",path:"/api/v1/content/studio/styles/preview",public:false,authority:"owner",permissions:[]},
{method:"POST",path:"/api/v1/content/studio/styles",public:false,authority:"owner",permissions:[]},
{method:"PUT",path:"/api/v1/content/studio/styles/:id",public:false,authority:"owner",permissions:[]},
{method:"GET",path:"/api/v1/content/projects/:projectId/studio/characters",public:false,authority:"permission",permissions:["generation.run","generation.update","generation.read"],note:"Approved characters of this project for anyone who may read or run generation there; drafts, retired characters and history owner-only."},
{method:"GET",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId",public:false,authority:"permission",permissions:["generation.run","generation.update","generation.read"],note:"Project-scoped; a draft or retired character answers 404 to people who are not owners."},
{method:"GET",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId/images/:assetId",public:false,authority:"permission",permissions:["generation.run","generation.update","generation.read"],note:"Approved reference images of approved characters; candidates owner-only."},
{method:"POST",path:"/api/v1/content/projects/:projectId/studio/characters",public:false,authority:"owner",permissions:[]},
{method:"PUT",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId",public:false,authority:"owner",permissions:[]},
{method:"POST",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId/status",public:false,authority:"owner",permissions:[]},
{method:"GET",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId/sheets/estimate",public:false,authority:"owner",permissions:[]},
{method:"GET",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId/sheets",public:false,authority:"owner",permissions:[]},
{method:"POST",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId/sheets",public:false,authority:"owner",permissions:[],note:"Estimate, explicit confirmation and per-candidate budget holds; no retries."},
{method:"POST",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId/sheets/reconcile",public:false,authority:"owner",permissions:[],note:"Records the outcome of a candidate whose result is not known: releases its hold or settles it at an owner-entered amount within the hold. Sends nothing."},
{method:"POST",path:"/api/v1/content/projects/:projectId/studio/characters/:characterId/references",public:false,authority:"owner",permissions:[],note:"Only candidates generated in Maple for this character; no upload."},
{method:"GET",path:"/api/v1/content/studio/settings",public:false,authority:"owner",permissions:[]},
{method:"PUT",path:"/api/v1/content/studio/settings",public:false,authority:"owner",permissions:[]},
{method:"PUT",path:"/api/v1/content/projects/:projectId/items/:id/results/:channel",public:false,authority:"permission",permissions:["content.publish"],note:"Only for a recorded publication on a readable item."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/handoff",public:false,authority:"permission",permissions:["content.update"],note:"Current maker or item assign authority; active eligible target within same project."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/delivery",public:false,authority:"permission",permissions:["content.update"],note:"Item-scoped update; revision checked, no published variants or destination overwrites."},
{method:"GET",path:"/api/v1/content-delivery/:jobId/:assetId",public:true,authority:"public",permissions:[],note:"Signed, expiring job/asset capability; current approval and publisher permission required."},
{method:"GET",path:"/api/v1/content/projects/:projectId/publishing",public:false,authority:"permission",permissions:["content.read"]},
{method:"GET",path:"/api/v1/content/projects/:projectId/items/:id/publishing",public:false,authority:"permission",permissions:["content.read"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/publishing",public:false,authority:"permission",permissions:["content.publish"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/publishing/:jobId/cancel",public:false,authority:"permission",permissions:["content.publish"]},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/publishing/:jobId/reconcile",public:false,authority:"permission",permissions:["content.publish"]},
{method:"PUT",path:"/api/v1/content/projects/:projectId/publishing-destination",public:false,authority:"permission",permissions:["socialAccounts.connect","content.read"]},
{"method": "GET", "path": "/api/v1/webhooks/whatsapp", "public": true, "authority": "public", "permissions": [], "note": "Verified raw-body provider webhook."},
{"method": "POST", "path": "/api/v1/webhooks/whatsapp", "public": true, "authority": "public", "permissions": [], "note": "Verified raw-body provider webhook."},
{"method": "GET", "path": "/api/v1/admin/whatsapp/status", "public": false, "authority": "owner", "permissions": [], "note": "Active individual owner only; no delegated WhatsApp scope."},
{"method": "GET", "path": "/api/v1/admin/whatsapp/conversations", "public": false, "authority": "owner", "permissions": [], "note": "Active individual owner only; no delegated WhatsApp scope."},
{"method": "GET", "path": "/api/v1/admin/whatsapp/conversations/:id/messages", "public": false, "authority": "owner", "permissions": [], "note": "Active individual owner only; no delegated WhatsApp scope."},
{"method": "POST", "path": "/api/v1/admin/whatsapp/check", "public": false, "authority": "owner", "permissions": [], "note": "Active individual owner only; no delegated WhatsApp scope."},
{"method": "POST", "path": "/api/v1/admin/whatsapp/conversations/:id/replies", "public": false, "authority": "owner", "permissions": [], "note": "Active individual owner only; no delegated WhatsApp scope."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:id/uploads", "public": false, "authority": "permission", "permissions": ["content.read", "content.upload"], "note": "Handler requires both grants against the current item, plus session creator ownership; rechecks before chunks and completion."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/items/:id/uploads/:uploadId", "public": false, "authority": "permission", "permissions": ["content.read", "content.upload"], "note": "Handler requires both grants against the current item, plus session creator ownership; rechecks before chunks and completion."},
{"method": "PUT", "path": "/api/v1/content/projects/:projectId/items/:id/uploads/:uploadId/chunks/:index", "public": false, "authority": "permission", "permissions": ["content.read", "content.upload"], "note": "Handler requires both grants against the current item, plus session creator ownership; rechecks before chunks and completion."},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/items/:id/uploads/:uploadId/complete", "public": false, "authority": "permission", "permissions": ["content.read", "content.upload"], "note": "Handler requires both grants against the current item, plus session creator ownership; rechecks before chunks and completion."},
{"method": "DELETE", "path": "/api/v1/content/projects/:projectId/items/:id/uploads/:uploadId", "public": false, "authority": "permission", "permissions": ["content.read", "content.upload"], "note": "Handler requires both grants against the current item, plus session creator ownership; rechecks before chunks and completion."},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/idea-library", "public": false, "authority": "permission", "permissions": ["ideas.read"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/ideas", "public": false, "authority": "permission", "permissions": ["ideas.create"]},
{"method": "PATCH", "path": "/api/v1/content/projects/:projectId/ideas/:ideaId", "public": false, "authority": "permission", "permissions": ["ideas.update"]},
{"method": "DELETE", "path": "/api/v1/content/projects/:projectId/ideas/:ideaId", "public": false, "authority": "permission", "permissions": ["ideas.delete"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/ideas/:ideaId/archive", "public": false, "authority": "permission", "permissions": ["ideas.archive"]},
{"method": "POST", "path": "/api/v1/content/projects/:projectId/ideas/:ideaId/restore", "public": false, "authority": "permission", "permissions": ["ideas.restore"]},
{"method": "GET", "path": "/api/v1/content/projects/:projectId/ideas/:ideaId/history", "public": false, "authority": "permission", "permissions": ["ideas.read"]},
 {method:"GET",path:"/api/v1/content/projects/:projectId/editorial/examples",public:false,authority:"permission",permissions:["learning.read"]},
 {method:"PATCH",path:"/api/v1/content/projects/:projectId/editorial/rules/:ruleId",public:false,authority:"permission",permissions:["learning.propose"]},
 {method:"GET",path:"/api/v1/content/projects/:projectId/automation/preview",public:false,authority:"permission",permissions:["generation.read"]},
 {method:"POST",path:"/api/v1/content/projects/:projectId/automation/preview",public:false,authority:"permission",permissions:["generation.read","generation.run"],note:"Handler requires both read and run at the saved project/revision"},
 {method:"GET",path:"/api/v1/access/audit/export",public:false,authority:"permission",permissions:["audit.read","audit.export"]},
 {method:"GET",path:"/api/v1/access/integrations",public:false,authority:"permission",permissions:["integrations.read"]},
  {
    "method": "POST",
    "path": "/api/v1/auth/employee-invitations",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/employee-setup",
    "public": true,
    "authority": "public",
    "permissions": [],
    "note": "Explicit public boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/admins/:id/password-reset",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary. Makes a reset link for another account; the handler refuses the caller's own."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/password-reset/request",
    "public": true,
    "authority": "public",
    "permissions": [],
    "note": "Rate-limited recovery request. The same response for all valid addresses. No credentials returned."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/password-reset",
    "public": true,
    "authority": "public",
    "permissions": [],
    "note": "Explicit public boundary. Needs an unexpired reset link; sign-in rate limit."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/login",
    "public": true,
    "authority": "public",
    "permissions": [],
    "note": "Explicit public boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/refresh",
    "public": true,
    "authority": "public",
    "permissions": [],
    "note": "Explicit public boundary."
  },
  {
    "method": "GET",
    "path": "/api/v1/auth/me",
    "public": false,
    "authority": "session",
    "permissions": [],
    "note": "Explicit session boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/admins",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "GET",
    "path": "/api/v1/auth/admins",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/auth/admins/:id",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/logout",
    "public": false,
    "authority": "session",
    "permissions": [],
    "note": "Explicit session boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/auth/password",
    "public": false,
    "authority": "session",
    "permissions": [],
    "note": "Explicit session boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/access/authorize",
    "public": false,
    "authority": "session",
    "permissions": [],
    "note": "Explicit session boundary."
  },
  {
    "method": "GET",
    "path": "/api/v1/access/catalog",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "GET",
    "path": "/api/v1/access/roles",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/access/roles",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/access/roles/:id",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "POST",
    "path": "/api/v1/access/roles/:id/duplicate",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/access/roles/:id",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/access/accounts/:id/roles",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "GET",
    "path": "/api/v1/access/accounts/:id/effective",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Explicit owner boundary."
  },
  {
    "method": "GET",
    "path": "/api/v1/access/audit",
    "public": false,
    "authority": "permission",
    "permissions": ["audit.read"],
    "note": "Explicit owner boundary."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/business/clients/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "clients.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/clients/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "clients.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/clients/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "clients.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/business/projects/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/business/deliverables/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "deliverables.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/deliverables/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "deliverables.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/deliverables/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "deliverables.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/business/projects/:projectId/tasks/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:projectId/tasks/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:projectId/tasks/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/business/projects/:projectId/milestones/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:projectId/milestones/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:projectId/milestones/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/business/drafts/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/drafts/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/drafts/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/business/templates/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documentTemplates.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/templates/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documentTemplates.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/templates/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documentTemplates.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/people",
    "public": false,
    "authority": "permission",
    "permissions": [
      "directory.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/clients",
    "public": false,
    "authority": "permission",
    "permissions": [
      "clients.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/clients",
    "public": false,
    "authority": "permission",
    "permissions": [
      "clients.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/clients/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "clients.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/business/clients/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "clients.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/people",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/scope-history",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/business/projects/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "projects.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/deliverables",
    "public": false,
    "authority": "permission",
    "permissions": [
      "deliverables.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:id/deliverables",
    "public": false,
    "authority": "permission",
    "permissions": [
      "deliverables.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/business/deliverables/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "deliverables.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/deliverables/:id/decision",
    "public": false,
    "authority": "permission",
    "permissions": [
      "deliverables.review"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/task-reviewers",
    "authority": "permission",
    "public": false,
    "permissions": ["tasks.read"],
    "note": "Project-scoped eligible reviewer names; handler verifies project access."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/tasks",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/tasks/:workId",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/tasks/:workId/history",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:id/tasks",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/business/projects/:id/tasks/:workId",
    "public": false,
    "authority": "permission",
    "permissions": [
      "tasks.update", "tasks.review", "tasks.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions. Reading alone never allows an edit: it admits a manager who may decide on work submitted by someone below them in the reporting lines."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/milestones",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/milestones/:workId",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/projects/:id/milestones/:workId/history",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/projects/:id/milestones",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/business/projects/:id/milestones/:workId",
    "public": false,
    "authority": "permission",
    "permissions": [
      "milestones.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/company",
    "public": false,
    "authority": "permission",
    "permissions": [
      "company.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/business/company",
    "public": false,
    "authority": "permission",
    "permissions": [
      "company.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/templates",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documentTemplates.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PUT",
    "path": "/api/v1/business/templates",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documentTemplates.create",
      "documentTemplates.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/drafts",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/drafts",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/drafts/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/business/drafts/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/business/drafts/:id/regenerate",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.generate"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/drafts/:id/versions",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/business/drafts/:id/export",
    "public": false,
    "authority": "permission",
    "permissions": [
      "documents.export"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/editorial/references",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/references",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/content/projects/:projectId/editorial/references/:referenceId",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/references/:referenceId/refresh",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/references/:referenceId/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/references/:referenceId/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/content/projects/:projectId/editorial/references/:referenceId",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/editorial/references/:referenceId/revisions",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/editorial/context",
    "public": false,
    "authority": "permission",
    "permissions": [
      "references.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/feedback",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.review"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/editorial/feedback",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/editorial/rules",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/rules",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.propose"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/propose",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.propose"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/rules/:ruleId/activate",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.activate"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/rules/:ruleId/suspend",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.activate"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/editorial/profile",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/rollback",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.rollback"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/editorial/examples/:itemId/:channel/:version",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.activate"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/editorial/metrics",
    "public": false,
    "authority": "permission",
    "permissions": [
      "learning.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/ideas",
    "public": false,
    "authority": "permission",
    "permissions": [
      "ideas.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/automation",
    "public": false,
    "authority": "permission",
    "permissions": [
      "generation.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PUT",
    "path": "/api/v1/content/projects/:projectId/automation",
    "public": false,
    "authority": "permission",
    "permissions": [
      "generation.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/automation/run",
    "public": false,
    "authority": "permission",
    "permissions": [
      "generation.run"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/ideas/:ideaId/select",
    "public": false,
    "authority": "permission",
    "permissions": [
      "ideas.select"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/ideas/:ideaId/dismiss",
    "public": false,
    "authority": "permission",
    "permissions": [
      "ideas.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/automation/jobs/:jobId/retry",
    "public": false,
    "authority": "permission",
    "permissions": [
      "generation.run"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/config",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/items",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/items",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/items/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/content/projects/:projectId/items/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PUT",
    "path": "/api/v1/content/projects/:projectId/items/:id/variants/:channel",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/items/:id/variants/:channel/:action",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.submit",
      "content.review",
      "content.publish"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/items/:id/comments",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/items/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
{method:"GET",path:"/api/v1/content/projects/:projectId/media",public:false,authority:"permission",permissions:["content.download"],note:"Item scope requires both read and download."},
{method:"PATCH",path:"/api/v1/content/projects/:projectId/items/:id/media/:assetId",public:false,authority:"permission",permissions:["content.update"],note:"Also requires read and download on the source item."},
{method:"POST",path:"/api/v1/content/projects/:projectId/items/:id/media/copy",public:false,authority:"permission",permissions:["content.upload"],note:"Read and download source, read, update, download and upload target."},
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/items/:id/assets",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.upload"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/content/projects/:projectId/assets/:assetId",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.download"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/content/projects/:projectId/items/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/content/projects/:projectId/items/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "content.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/team/employees/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "employees.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/employees/:id/archive",
    "public": false,
    "authority": "permission",
    "permissions": [
      "employees.archive"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/employees/:id/restore",
    "public": false,
    "authority": "permission",
    "permissions": [
      "employees.restore"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/team/attendance/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "attendance.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/team/leave/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "leave.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/team/payroll/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "payroll.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/payroll/:id/void",
    "public": false,
    "authority": "permission",
    "permissions": [
      "payroll.void"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/team/leave/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "leave.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/employees",
    "public": false,
    "authority": "permission",
    "permissions": [
      "employees.read",
      "directory.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/employees",
    "public": false,
    "authority": "permission",
    "permissions": [
      "employees.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/team/employees/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "employees.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/attendance",
    "public": false,
    "authority": "permission",
    "permissions": [
      "attendance.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/attendance",
    "public": false,
    "authority": "permission",
    "permissions": [
      "attendance.create",
      "attendance.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/leave",
    "public": false,
    "authority": "permission",
    "permissions": [
      "leave.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/leave",
    "public": false,
    "authority": "permission",
    "permissions": [
      "leave.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/leave/:id/review",
    "public": false,
    "authority": "permission",
    "permissions": [
      "leave.approve"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/payroll",
    "public": false,
    "authority": "permission",
    "permissions": [
      "payroll.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/payroll",
    "public": false,
    "authority": "permission",
    "permissions": [
      "payroll.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/team/payroll/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "payroll.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/payroll/:id/:action",
    "public": false,
    "authority": "permission",
    "permissions": [
      "payroll.approve",
      "payroll.finalize"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/offers",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/offers/search",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/offers",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.create"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/offers/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.read"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/team/offers/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "POST",
    "path": "/api/v1/team/offers/:id/actions",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.update",
      "offers.approve",
      "offers.issue",
      "offers.revoke"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/team/offers/:id/checklist",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.update"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/offers/:id/pdf",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.download"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/offers/:id/signed",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.download"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PUT",
    "path": "/api/v1/team/offers/:id/signed",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.upload"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/team/offers/:id",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.delete"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {method:"GET",path:"/api/v1/team/notifications",public:false,authority:"session",permissions:[],note:"The signed-in person's own notices, limited to what they can still open."},
  {method:"POST",path:"/api/v1/team/notifications/read",public:false,authority:"session",permissions:[],note:"Marks the signed-in person's own notices as read."},
  {method:"PATCH",path:"/api/v1/team/notifications/settings",public:false,authority:"session",permissions:[],note:"The signed-in person's own email choice."},
  {method:"GET",path:"/api/v1/team/work",public:false,authority:"session",permissions:[],note:"The signed-in person's own tasks and the tasks waiting for their review; handler applies project membership, read scopes and review rights."},
  {
    "method": "GET",
    "path": "/api/v1/team/tasks",
    "public": false,
    "authority": "owner",
    "permissions": [],
    "note": "Owner-wide project tasks; persisted Owner authority checked again in handler."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/self",
    "public": false,
    "authority": "session",
    "permissions": [],
    "note": "Explicit session boundary."
  },
  {
    "method": "GET",
    "path": "/api/v1/team/self/offers/:id/:file",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.download"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "PUT",
    "path": "/api/v1/team/self/offers/:id/signed",
    "public": false,
    "authority": "permission",
    "permissions": [
      "offers.upload"
    ],
    "note": "Coarse admission only; handler checks persisted record scope and all body-dependent actions."
  },
  {
    "method": "GET",
    "path": "/api/v1/unsubscribe/:token",
    "public": true,
    "permissions": [],
    "authority": "public",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/unsubscribe/:token",
    "public": true,
    "permissions": [],
    "authority": "public",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/webhooks/resend",
    "public": true,
    "permissions": [],
    "authority": "public",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/campaigns",
    "public": false,
    "permissions": [
      "campaigns.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/campaigns",
    "public": false,
    "permissions": [
      "campaigns.create"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/campaigns/audience/count",
    "public": false,
    "permissions": [
      "campaigns.read",
      "leads.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/campaigns/:id",
    "public": false,
    "permissions": [
      "campaigns.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/campaigns/:id",
    "public": false,
    "permissions": [
      "campaigns.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/campaigns/:id",
    "public": false,
    "permissions": [
      "campaigns.delete"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/campaigns/:id/preview",
    "public": false,
    "permissions": [
      "campaigns.read",
      "leads.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/campaigns/:id/messages",
    "public": false,
    "permissions": [
      "campaigns.read",
      "leads.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/suppressions",
    "public": false,
    "permissions": [
      "suppressions.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/suppressions",
    "public": false,
    "permissions": [
      "suppressions.create",
      "leads.consent"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/suppressions/:id",
    "public": false,
    "permissions": [
      "suppressions.delete",
      "leads.consent"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/suppressions/:id",
    "public": false,
    "permissions": [
      "suppressions.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/leads",
    "public": false,
    "permissions": [
      "leads.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/leads.csv",
    "public": false,
    "permissions": [
      "leads.export",
      "leads.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/leads",
    "public": false,
    "permissions": [
      "leads.create"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/leads/bulk",
    "public": false,
    "permissions": [
      "leads.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/leads/import/preview",
    "public": false,
    "permissions": [
      "leads.read",
      "leads.import"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/leads/import",
    "public": false,
    "permissions": [
      "leads.import"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/leads/:id",
    "public": false,
    "permissions": [
      "leads.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/leads/:id",
    "public": false,
    "permissions": [
      "leads.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/leads/:id",
    "public": false,
    "permissions": [
      "leads.delete"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/leads/:id/notes",
    "public": false,
    "permissions": [
      "leads.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/segments",
    "public": false,
    "permissions": [
      "segments.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/segments",
    "public": false,
    "permissions": [
      "segments.create"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/segments/:id",
    "public": false,
    "permissions": [
      "segments.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/segments/:id",
    "public": false,
    "permissions": [
      "segments.delete"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/segments/:id/count",
    "public": false,
    "permissions": [
      "segments.read",
      "leads.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/templates",
    "public": false,
    "permissions": [
      "templates.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/templates",
    "public": false,
    "permissions": [
      "templates.create"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/templates/:id",
    "public": false,
    "permissions": [
      "templates.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/templates/:id",
    "public": false,
    "permissions": [
      "templates.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/templates/:id",
    "public": false,
    "permissions": [
      "templates.delete"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/templates/:id/render",
    "public": false,
    "permissions": [
      "templates.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/templates/:id/test-send",
    "public": false,
    "permissions": [
      "templates.test"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/outreach",
    "public": false,
    "permissions": [
      "outreach.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/outreach/due",
    "public": false,
    "permissions": [
      "outreach.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/outreach",
    "public": false,
    "permissions": [
      "outreach.create"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/outreach/:id",
    "public": false,
    "permissions": [
      "outreach.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/outreach/:id",
    "public": false,
    "permissions": [
      "outreach.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/outreach/:id",
    "public": false,
    "permissions": [
      "outreach.delete"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/outreach/:id/advance",
    "public": false,
    "permissions": [
      "outreach.advance"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/outreach/:id/render",
    "public": false,
    "permissions": [
      "outreach.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/outreach/:id/notes",
    "public": false,
    "permissions": [
      "outreach.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/inquiries",
    "public": true,
    "permissions": [],
    "authority": "public",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/inquiries",
    "public": false,
    "permissions": [
      "inquiries.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/inquiries.csv",
    "public": false,
    "permissions": [
      "inquiries.export",
      "inquiries.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/inquiries/:id",
    "public": false,
    "permissions": [
      "inquiries.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/inquiries/:id",
    "public": false,
    "permissions": [
      "inquiries.delete"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/slots",
    "public": true,
    "permissions": [],
    "authority": "public",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/bookings",
    "public": true,
    "permissions": [],
    "authority": "public",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/slots",
    "public": false,
    "permissions": ["availability.read","bookings.read"],
    "conditional": "availability.read OR bookings.read, with field/record redaction",
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/slots",
    "public": false,
    "permissions": [
      "availability.create"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/slots/:id",
    "public": false,
    "permissions": ["availability.delete","bookings.cancel"],
    "conditional": "free=true: bookings.cancel; otherwise availability.delete, plus bookings.cancel when force=true",
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/slots/:id",
    "public": false,
    "permissions": [
      "availability.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/summary",
    "public": false,
    "permissions": [
      "overview.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/connect/:platform/callback",
    "public": true,
    "permissions": [],
    "authority": "public",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/social/accounts",
    "public": false,
    "permissions": [
      "socialAccounts.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/social/accounts/:id",
    "public": false,
    "permissions": [
      "socialAccounts.disconnect"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/social/connect/:platform",
    "public": false,
    "permissions": [
      "socialAccounts.connect"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/social/posts",
    "public": false,
    "permissions": [
      "socialPosts.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/social/posts",
    "public": false,
    "permissions": [
      "socialPosts.create"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "GET",
    "path": "/api/v1/admin/social/posts/:id",
    "public": false,
    "permissions": [
      "socialPosts.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "PATCH",
    "path": "/api/v1/admin/social/posts/:id",
    "public": false,
    "permissions": [
      "socialPosts.update"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "DELETE",
    "path": "/api/v1/admin/social/posts/:id",
    "public": false,
    "permissions": [
      "socialPosts.delete"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/social/posts/:id/schedule",
    "public": false,
    "permissions": [
      "socialPosts.schedule"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/social/posts/:id/publish-now",
    "public": false,
    "permissions": [
      "socialPosts.publish"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/social/posts/:id/cancel",
    "public": false,
    "permissions": [
      "socialPosts.cancel"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/campaigns/:id/start",
    "public": false,
    "permissions": [
      "campaigns.send",
      "campaigns.schedule",
      "leads.read",
      "templates.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/campaigns/:id/resume",
    "public": false,
    "permissions": [
      "campaigns.send",
      "campaigns.schedule",
      "leads.read",
      "templates.read"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/campaigns/:id/pause",
    "public": false,
    "permissions": [
      "campaigns.pause"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  },
  {
    "method": "POST",
    "path": "/api/v1/admin/campaigns/:id/cancel",
    "public": false,
    "permissions": [
      "campaigns.cancel"
    ],
    "authority": "permission",
    "note": "Coarse admission; exact and conditional grants checked in handler/worker."
  }
];
