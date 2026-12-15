import { contentDeliveryRoutes } from "./modules/content/publishing.routes.js";
import { whatsappAdmin } from "./modules/whatsapp/routes.js";
import { routeGate } from "./modules/access/route-gate.js";
import { accessRoutes } from "./modules/access/routes.js";
import {selfRoutes} from "./modules/team/self.routes.js";
import {ownerTasksRoutes} from "./modules/team/owner-tasks.routes.js";
import { documentRoutes } from "./modules/business/documents.routes.js";
import { contentRoutes } from "./modules/content/content.routes.js";
import { projectRoutes } from "./modules/business/projects.routes.js";
import { offersRoutes } from "./modules/team/offers.routes.js";
import { teamRoutes } from "./modules/team/team.routes.js";
import { Router } from "express";
import { publicSlotRoutes, adminSlotRoutes } from "./modules/slots/slot.routes.js";
import { publicInquiryRoutes, adminInquiryRoutes } from "./modules/inquiries/inquiry.routes.js";
import { publicApplicationRoutes, adminApplicationRoutes } from "./modules/careers/application.routes.js";
import { notificationRoutes } from "./modules/notify/notification.routes.js";
import "./modules/notify/notify-email.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { summaryRoutes } from "./modules/summary/summary.routes.js";
import { publicLeadRoutes, adminLeadRoutes } from "./modules/leads/lead.routes.js";
import { publicTemplateRoutes, adminTemplateRoutes } from "./modules/templates/template.routes.js";
import { publicCampaignRoutes, adminCampaignRoutes } from "./modules/campaigns/campaign.routes.js";
import { publicSocialRoutes, adminSocialRoutes } from "./modules/social/social.routes.js";
import { publicOutreachRoutes, adminOutreachRoutes } from "./modules/outreach/outreach.routes.js";
import { publicLimiter } from "./middleware/rateLimit.js";

export const api = Router();

api.use(publicLimiter);
api.use(routeGate);
import { waitlistRoutes } from "./modules/waitlist/routes.js"; api.use("/waitlist", waitlistRoutes);
api.use("/content-delivery", contentDeliveryRoutes);
api.use("/admin/whatsapp", whatsappAdmin);

// public
api.use("/", publicSlotRoutes);
api.use("/", publicInquiryRoutes);
api.use("/", publicApplicationRoutes);
api.use("/auth", authRoutes);
api.use("/access", accessRoutes);
api.use("/team/offers", offersRoutes);
api.use("/team/self", selfRoutes);
api.use("/team", ownerTasksRoutes);
api.use("/team", notificationRoutes);
api.use("/team", teamRoutes);
api.use("/business", projectRoutes);
api.use("/business", documentRoutes);
api.use("/content", contentRoutes);

// Every route is inventoried; handlers enforce current grants and record scope.
api.use("/admin", adminSlotRoutes);
api.use("/admin", adminInquiryRoutes);
api.use("/admin", adminApplicationRoutes);
api.use("/admin", summaryRoutes);

// growth platform — docs/platform/phase-1-spec.md
// Each module exports `publicXRoutes` (mounted at "/") and `adminXRoutes`
// (mounted at "/admin").
api.use("/", publicLeadRoutes);
api.use("/admin", adminLeadRoutes);
api.use("/", publicTemplateRoutes);
api.use("/admin", adminTemplateRoutes);
api.use("/", publicCampaignRoutes);
api.use("/admin", adminCampaignRoutes);
api.use("/", publicSocialRoutes);
api.use("/admin", adminSocialRoutes);
api.use("/", publicOutreachRoutes);
api.use("/admin", adminOutreachRoutes);
