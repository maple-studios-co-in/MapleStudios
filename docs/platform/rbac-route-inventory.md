# RBAC route inventory — 1 December 2026

Original discovery checklist below is retained as baseline evidence. The current executable allowlist and review copy are `backend/src/modules/access/route-manifest.ts` and `docs/platform/platform-route-manifest.json`; runtime coverage is enforced by `access-manifest.test.ts`. See `access-coverage.md` for scoped checks, dynamic CMS routes, immutable workflow exceptions and release gates.

## Express route declarations

| File:line | Router | Method | Path expression |
| --- | --- | --- | --- |
| backend/src/app.ts:85 | app | GET | `"/healthz"` |
| backend/src/app.ts:89 | app | GET | `"/readyz"` |
| backend/src/modules/auth/auth.routes.ts:28 | authRoutes | POST | `"/login"` |
| backend/src/modules/auth/auth.routes.ts:38 | authRoutes | POST | `"/refresh"` |
| backend/src/modules/auth/auth.routes.ts:47 | authRoutes | GET | `"/me"` |
| backend/src/modules/auth/auth.routes.ts:59 | authRoutes | POST | `"/admins"` |
| backend/src/modules/auth/auth.routes.ts:70 | authRoutes | GET | `"/admins"` |
| backend/src/modules/auth/auth.routes.ts:86 | authRoutes | PATCH | `"/admins/:id"` |
| backend/src/modules/auth/auth.routes.ts:112 | authRoutes | POST | `"/logout"` |
| backend/src/modules/auth/auth.routes.ts:124 | authRoutes | POST | `"/password"` |
| backend/src/modules/auth/employee-setup.ts:43 | employeeSetupRoutes | POST | `'/employee-invitations'` |
| backend/src/modules/auth/employee-setup.ts:48 | employeeSetupRoutes | POST | `'/employee-setup'` |
| backend/src/modules/business/documents.routes.ts:32 | documentRoutes | GET | `"/company"` |
| backend/src/modules/business/documents.routes.ts:36 | documentRoutes | PATCH | `"/company"` |
| backend/src/modules/business/documents.routes.ts:54 | documentRoutes | GET | `"/templates"` |
| backend/src/modules/business/documents.routes.ts:61 | documentRoutes | PUT | `"/templates"` |
| backend/src/modules/business/documents.routes.ts:106 | documentRoutes | GET | `"/drafts"` |
| backend/src/modules/business/documents.routes.ts:128 | documentRoutes | POST | `"/drafts"` |
| backend/src/modules/business/documents.routes.ts:139 | documentRoutes | GET | `"/drafts/:id"` |
| backend/src/modules/business/documents.routes.ts:145 | documentRoutes | PATCH | `"/drafts/:id"` |
| backend/src/modules/business/documents.routes.ts:193 | documentRoutes | POST | `"/drafts/:id/regenerate"` |
| backend/src/modules/business/documents.routes.ts:259 | documentRoutes | GET | `"/drafts/:id/versions"` |
| backend/src/modules/business/documents.routes.ts:276 | documentRoutes | GET | `"/drafts/:id/export"` |
| backend/src/modules/business/projects.routes.ts:139 | projectRoutes | GET | `"/people"` |
| backend/src/modules/business/projects.routes.ts:149 | projectRoutes | GET | `"/clients"` |
| backend/src/modules/business/projects.routes.ts:167 | projectRoutes | POST | `"/clients"` |
| backend/src/modules/business/projects.routes.ts:176 | projectRoutes | GET | `"/clients/:id"` |
| backend/src/modules/business/projects.routes.ts:181 | projectRoutes | PATCH | `"/clients/:id"` |
| backend/src/modules/business/projects.routes.ts:201 | projectRoutes | GET | `"/projects"` |
| backend/src/modules/business/projects.routes.ts:267 | projectRoutes | POST | `"/projects"` |
| backend/src/modules/business/projects.routes.ts:290 | projectRoutes | GET | `"/projects/:id/people"` |
| backend/src/modules/business/projects.routes.ts:294 | projectRoutes | GET | `"/projects/:id"` |
| backend/src/modules/business/projects.routes.ts:298 | projectRoutes | GET | `"/projects/:id/scope-history"` |
| backend/src/modules/business/projects.routes.ts:323 | projectRoutes | PATCH | `"/projects/:id"` |
| backend/src/modules/business/projects.routes.ts:426 | projectRoutes | GET | `"/projects/:id/deliverables"` |
| backend/src/modules/business/projects.routes.ts:435 | projectRoutes | POST | `"/projects/:id/deliverables"` |
| backend/src/modules/business/projects.routes.ts:463 | projectRoutes | PATCH | `"/deliverables/:id"` |
| backend/src/modules/business/projects.routes.ts:545 | projectRoutes | POST | `"/deliverables/:id/decision"` |
| backend/src/modules/business/work.routes.ts:121 | workRoutes | GET | `path` |
| backend/src/modules/business/work.routes.ts:148 | workRoutes | GET | `path + "/:workId"` |
| backend/src/modules/business/work.routes.ts:167 | workRoutes | GET | `path + "/:workId/history"` |
| backend/src/modules/business/work.routes.ts:199 | workRoutes | POST | `path` |
| backend/src/modules/business/work.routes.ts:228 | workRoutes | PATCH | `path + "/:workId"` |
| backend/src/modules/campaigns/campaign.routes.ts:67 | publicCampaignRoutes | GET | `"/unsubscribe/:token"` |
| backend/src/modules/campaigns/campaign.routes.ts:68 | publicCampaignRoutes | POST | `"/unsubscribe/:token"` |
| backend/src/modules/campaigns/campaign.routes.ts:85 | publicCampaignRoutes | POST | `"/webhooks/resend"` |
| backend/src/modules/campaigns/campaign.routes.ts:116 | adminCampaignRoutes | GET | `"/campaigns"` |
| backend/src/modules/campaigns/campaign.routes.ts:121 | adminCampaignRoutes | POST | `"/campaigns"` |
| backend/src/modules/campaigns/campaign.routes.ts:127 | adminCampaignRoutes | POST | `"/campaigns/audience/count"` |
| backend/src/modules/campaigns/campaign.routes.ts:131 | adminCampaignRoutes | GET | `"/campaigns/:id"` |
| backend/src/modules/campaigns/campaign.routes.ts:136 | adminCampaignRoutes | PATCH | `"/campaigns/:id"` |
| backend/src/modules/campaigns/campaign.routes.ts:146 | adminCampaignRoutes | DELETE | `"/campaigns/:id"` |
| backend/src/modules/campaigns/campaign.routes.ts:160 | adminCampaignRoutes | POST | ``/campaigns/:id/${action}`` |
| backend/src/modules/campaigns/campaign.routes.ts:166 | adminCampaignRoutes | GET | `"/campaigns/:id/preview"` |
| backend/src/modules/campaigns/campaign.routes.ts:176 | adminCampaignRoutes | GET | `"/campaigns/:id/messages"` |
| backend/src/modules/campaigns/campaign.routes.ts:186 | adminCampaignRoutes | GET | `"/suppressions"` |
| backend/src/modules/campaigns/campaign.routes.ts:191 | adminCampaignRoutes | POST | `"/suppressions"` |
| backend/src/modules/campaigns/campaign.routes.ts:196 | adminCampaignRoutes | DELETE | `"/suppressions/:id"` |
| backend/src/modules/content/automation.routes.ts:20 | automationRoutes | GET | `base+"/automation"` |
| backend/src/modules/content/automation.routes.ts:30 | automationRoutes | PUT | `base+"/automation"` |
| backend/src/modules/content/automation.routes.ts:42 | automationRoutes | POST | `base+"/automation/run"` |
| backend/src/modules/content/automation.routes.ts:48 | automationRoutes | POST | `base+"/ideas/:ideaId/select"` |
| backend/src/modules/content/automation.routes.ts:58 | automationRoutes | POST | `base+"/ideas/:ideaId/dismiss"` |
| backend/src/modules/content/automation.routes.ts:63 | automationRoutes | POST | `base+"/automation/jobs/:jobId/retry"` |
| backend/src/modules/content/content.routes.ts:141 | contentRoutes | GET | `"/config"` |
| backend/src/modules/content/content.routes.ts:145 | contentRoutes | GET | `base` |
| backend/src/modules/content/content.routes.ts:181 | contentRoutes | POST | `base` |
| backend/src/modules/content/content.routes.ts:193 | contentRoutes | GET | `path` |
| backend/src/modules/content/content.routes.ts:196 | contentRoutes | PATCH | `path` |
| backend/src/modules/content/content.routes.ts:213 | contentRoutes | PUT | `variant` |
| backend/src/modules/content/content.routes.ts:250 | contentRoutes | POST | `variant + "/:action"` |
| backend/src/modules/content/content.routes.ts:264 | contentRoutes | POST | `path + "/comments"` |
| backend/src/modules/content/content.routes.ts:279 | contentRoutes | POST | `path + "/archive"` |
| backend/src/modules/content/content.routes.ts:288 | contentRoutes | POST | `path + "/assets"` |
| backend/src/modules/content/content.routes.ts:309 | contentRoutes | GET | `"/projects/:projectId/assets/:assetId"` |
| backend/src/modules/inquiries/inquiry.routes.ts:19 | publicInquiryRoutes | POST | `"/inquiries"` |
| backend/src/modules/inquiries/inquiry.routes.ts:39 | adminInquiryRoutes | GET | `"/inquiries"` |
| backend/src/modules/inquiries/inquiry.routes.ts:49 | adminInquiryRoutes | GET | `"/inquiries.csv"` |
| backend/src/modules/inquiries/inquiry.routes.ts:72 | adminInquiryRoutes | PATCH | `"/inquiries/:id"` |
| backend/src/modules/inquiries/inquiry.routes.ts:83 | adminInquiryRoutes | DELETE | `"/inquiries/:id"` |
| backend/src/modules/leads/lead.routes.ts:33 | adminLeadRoutes | GET | `"/leads"` |
| backend/src/modules/leads/lead.routes.ts:44 | adminLeadRoutes | GET | `"/leads.csv"` |
| backend/src/modules/leads/lead.routes.ts:60 | adminLeadRoutes | POST | `"/leads"` |
| backend/src/modules/leads/lead.routes.ts:66 | adminLeadRoutes | POST | `"/leads/bulk"` |
| backend/src/modules/leads/lead.routes.ts:71 | adminLeadRoutes | POST | `"/leads/import/preview"` |
| backend/src/modules/leads/lead.routes.ts:75 | adminLeadRoutes | POST | `"/leads/import"` |
| backend/src/modules/leads/lead.routes.ts:84 | adminLeadRoutes | GET | `"/leads/:id"` |
| backend/src/modules/leads/lead.routes.ts:89 | adminLeadRoutes | PATCH | `"/leads/:id"` |
| backend/src/modules/leads/lead.routes.ts:99 | adminLeadRoutes | DELETE | `"/leads/:id"` |
| backend/src/modules/leads/lead.routes.ts:105 | adminLeadRoutes | POST | `"/leads/:id/notes"` |
| backend/src/modules/leads/lead.routes.ts:118 | adminLeadRoutes | GET | `"/segments"` |
| backend/src/modules/leads/lead.routes.ts:123 | adminLeadRoutes | POST | `"/segments"` |
| backend/src/modules/leads/lead.routes.ts:128 | adminLeadRoutes | PATCH | `"/segments/:id"` |
| backend/src/modules/leads/lead.routes.ts:138 | adminLeadRoutes | DELETE | `"/segments/:id"` |
| backend/src/modules/leads/lead.routes.ts:144 | adminLeadRoutes | GET | `"/segments/:id/count"` |
| backend/src/modules/outreach/outreach.routes.ts:22 | adminOutreachRoutes | GET | `"/outreach"` |
| backend/src/modules/outreach/outreach.routes.ts:28 | adminOutreachRoutes | GET | `"/outreach/due"` |
| backend/src/modules/outreach/outreach.routes.ts:33 | adminOutreachRoutes | POST | `"/outreach"` |
| backend/src/modules/outreach/outreach.routes.ts:38 | adminOutreachRoutes | GET | `"/outreach/:id"` |
| backend/src/modules/outreach/outreach.routes.ts:43 | adminOutreachRoutes | PATCH | `"/outreach/:id"` |
| backend/src/modules/outreach/outreach.routes.ts:52 | adminOutreachRoutes | DELETE | `"/outreach/:id"` |
| backend/src/modules/outreach/outreach.routes.ts:58 | adminOutreachRoutes | POST | `"/outreach/:id/advance"` |
| backend/src/modules/outreach/outreach.routes.ts:67 | adminOutreachRoutes | POST | `"/outreach/:id/render"` |
| backend/src/modules/outreach/outreach.routes.ts:77 | adminOutreachRoutes | POST | `"/outreach/:id/notes"` |
| backend/src/modules/slots/slot.routes.ts:17 | publicSlotRoutes | GET | `"/slots"` |
| backend/src/modules/slots/slot.routes.ts:28 | publicSlotRoutes | POST | `"/bookings"` |
| backend/src/modules/slots/slot.routes.ts:49 | adminSlotRoutes | GET | `"/slots"` |
| backend/src/modules/slots/slot.routes.ts:54 | adminSlotRoutes | POST | `"/slots"` |
| backend/src/modules/slots/slot.routes.ts:64 | adminSlotRoutes | DELETE | `"/slots/:id"` |
| backend/src/modules/social/social.routes.ts:20 | publicSocialRoutes | GET | `"/connect/:platform/callback"` |
| backend/src/modules/social/social.routes.ts:34 | adminSocialRoutes | GET | `"/social/accounts"` |
| backend/src/modules/social/social.routes.ts:39 | adminSocialRoutes | DELETE | `"/social/accounts/:id"` |
| backend/src/modules/social/social.routes.ts:45 | adminSocialRoutes | GET | `"/social/connect/:platform"` |
| backend/src/modules/social/social.routes.ts:50 | adminSocialRoutes | GET | `"/social/posts"` |
| backend/src/modules/social/social.routes.ts:55 | adminSocialRoutes | POST | `"/social/posts"` |
| backend/src/modules/social/social.routes.ts:60 | adminSocialRoutes | GET | `"/social/posts/:id"` |
| backend/src/modules/social/social.routes.ts:65 | adminSocialRoutes | PATCH | `"/social/posts/:id"` |
| backend/src/modules/social/social.routes.ts:75 | adminSocialRoutes | DELETE | `"/social/posts/:id"` |
| backend/src/modules/social/social.routes.ts:81 | adminSocialRoutes | POST | `"/social/posts/:id/schedule"` |
| backend/src/modules/social/social.routes.ts:91 | adminSocialRoutes | POST | `"/social/posts/:id/publish-now"` |
| backend/src/modules/social/social.routes.ts:96 | adminSocialRoutes | POST | `"/social/posts/:id/cancel"` |
| backend/src/modules/summary/summary.routes.ts:36 | summaryRoutes | GET | `"/summary"` |
| backend/src/modules/team/offers.routes.ts:27 | offersRoutes | GET | `"/"` |
| backend/src/modules/team/offers.routes.ts:30 | offersRoutes | POST | `"/search"` |
| backend/src/modules/team/offers.routes.ts:36 | offersRoutes | POST | `"/"` |
| backend/src/modules/team/offers.routes.ts:40 | offersRoutes | GET | `"/:id"` |
| backend/src/modules/team/offers.routes.ts:43 | offersRoutes | PATCH | `"/:id"` |
| backend/src/modules/team/offers.routes.ts:47 | offersRoutes | POST | `"/:id/actions"` |
| backend/src/modules/team/offers.routes.ts:51 | offersRoutes | PATCH | `"/:id/checklist"` |
| backend/src/modules/team/offers.routes.ts:68 | offersRoutes | GET | `"/:id/pdf"` |
| backend/src/modules/team/offers.routes.ts:72 | offersRoutes | GET | `"/:id/signed"` |
| backend/src/modules/team/offers.routes.ts:77 | offersRoutes | PUT | `"/:id/signed"` |
| backend/src/modules/team/self.routes.ts:27 | selfRoutes | GET | `'/'` |
| backend/src/modules/team/self.routes.ts:38 | selfRoutes | GET | `'/offers/:id/:file'` |
| backend/src/modules/team/self.routes.ts:43 | selfRoutes | PUT | `'/offers/:id/signed'` |
| backend/src/modules/team/team.routes.ts:60 | teamRoutes | GET | `"/employees"` |
| backend/src/modules/team/team.routes.ts:75 | teamRoutes | POST | `"/employees"` |
| backend/src/modules/team/team.routes.ts:87 | teamRoutes | PATCH | `"/employees/:id"` |
| backend/src/modules/team/team.routes.ts:112 | teamRoutes | GET | `"/attendance"` |
| backend/src/modules/team/team.routes.ts:122 | teamRoutes | POST | `"/attendance"` |
| backend/src/modules/team/team.routes.ts:159 | teamRoutes | GET | `"/leave"` |
| backend/src/modules/team/team.routes.ts:166 | teamRoutes | POST | `"/leave"` |
| backend/src/modules/team/team.routes.ts:193 | teamRoutes | POST | `"/leave/:id/review"` |
| backend/src/modules/team/team.routes.ts:210 | teamRoutes | GET | `"/payroll"` |
| backend/src/modules/team/team.routes.ts:223 | teamRoutes | POST | `"/payroll"` |
| backend/src/modules/team/team.routes.ts:243 | teamRoutes | PATCH | `"/payroll/:id"` |
| backend/src/modules/team/team.routes.ts:269 | teamRoutes | POST | `"/payroll/:id/:action"` |
| backend/src/modules/templates/template.routes.ts:23 | adminTemplateRoutes | GET | `"/templates"` |
| backend/src/modules/templates/template.routes.ts:29 | adminTemplateRoutes | POST | `"/templates"` |
| backend/src/modules/templates/template.routes.ts:34 | adminTemplateRoutes | GET | `"/templates/:id"` |
| backend/src/modules/templates/template.routes.ts:39 | adminTemplateRoutes | PATCH | `"/templates/:id"` |
| backend/src/modules/templates/template.routes.ts:49 | adminTemplateRoutes | DELETE | `"/templates/:id"` |
| backend/src/modules/templates/template.routes.ts:55 | adminTemplateRoutes | POST | `"/templates/:id/render"` |
| backend/src/modules/templates/template.routes.ts:64 | adminTemplateRoutes | POST | `"/templates/:id/test-send"` |

## Next route handlers

| File | Methods |
| --- | --- |
| src/app/api/account/setup/route.ts | POST |
| src/app/api/admin/cms/[resource]/[id]/route.ts | GET, PATCH, DELETE |
| src/app/api/admin/cms/[resource]/reorder/route.ts | POST |
| src/app/api/admin/cms/[resource]/route.ts | GET, POST |
| src/app/api/admin/cms/dashboard/route.ts | GET |
| src/app/api/admin/cms/doc/[key]/route.ts | GET, PUT |
| src/app/api/admin/cms/file/[id]/route.ts | GET |
| src/app/api/admin/cms/site-copy/restore/route.ts | POST |
| src/app/api/admin/cms/site-copy/route.ts | GET, POST |
| src/app/api/admin/cms/upload/route.ts | POST |
| src/app/api/admin/inquiries/route.ts | GET, PATCH, DELETE |
| src/app/api/admin/session/route.ts | GET, POST, PATCH, DELETE |
| src/app/api/admin/slots/route.ts | GET, POST, DELETE |
| src/app/api/admin/summary/route.ts | GET |
| src/app/api/bookings/route.ts | POST |
| src/app/api/inquiries/route.ts | POST |
| src/app/api/slots/route.ts | GET |
| src/app/api/v2/[...path]/route.ts | inspect aliased exports |

## Required integration checks

- Include loop-generated task/milestone paths and generic CMS collection/document handlers.
- Include OAuth initiation/callback, exports/files, dashboard aggregates, public submission and unsubscribe/webhook handlers.
- Include publishing/scheduling flags accepted in ordinary create/update bodies.
- Include scripts, scheduler ticks and other side effects outside HTTP handlers.
- Assert no protected route is authorized solely by legacy owner/admin/member naming after cutover.
- Existing role compatibility is migration input, not a permanent permissions bypass.
