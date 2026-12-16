import {authRoutes} from '../modules/auth/auth.routes.js';
import {accessRoutes} from '../modules/access/routes.js';
import {projectRoutes} from '../modules/business/projects.routes.js';
import {documentRoutes} from '../modules/business/documents.routes.js';
import {contentRoutes} from '../modules/content/content.routes.js';
import {teamRoutes} from '../modules/team/team.routes.js';
import {offersRoutes} from '../modules/team/offers.routes.js';
import {selfRoutes} from '../modules/team/self.routes.js';
import {ownerTasksRoutes} from '../modules/team/owner-tasks.routes.js';
export type RouteLayer={route?:{path:string;methods:Record<string,boolean>};handle?:{stack:RouteLayer[]}};
export function collectRoutes(stack:RouteLayer[],prefix:string):{method:string;path:string}[]{return stack.flatMap(l=>l.route?Object.keys(l.route.methods).filter(k=>l.route!.methods[k]).map(method=>({method:method.toUpperCase(),path:prefix+l.route!.path.replace(/\/$/,'')})):l.handle?.stack?collectRoutes(l.handle.stack,prefix):[]);}
export const coreRoutes=()=>[[authRoutes,'/auth'],[accessRoutes,'/access'],[projectRoutes,'/business'],[documentRoutes,'/business'],[contentRoutes,'/content'],[teamRoutes,'/team'],[ownerTasksRoutes,'/team'],[offersRoutes,'/team/offers'],[selfRoutes,'/team/self']].flatMap(([router,prefix])=>collectRoutes((router as unknown as {stack:RouteLayer[]}).stack,'/api/v1'+prefix));
if(process.argv.includes('--print'))process.stdout.write(JSON.stringify(coreRoutes(),null,2)+'\n');
export async function platformRoutes(){
 const modules=await Promise.all([
 import('../modules/content/publishing.routes.js').then(m=>[[m.contentDeliveryRoutes,'/content-delivery']]),
 import('../modules/whatsapp/routes.js').then(m=>[[m.whatsappWebhook,'/webhooks/whatsapp'],[m.whatsappAdmin,'/admin/whatsapp']]),
 import('../modules/slots/slot.routes.js').then(m=>[[m.publicSlotRoutes,''],[m.adminSlotRoutes,'/admin']]),
 import('../modules/inquiries/inquiry.routes.js').then(m=>[[m.publicInquiryRoutes,''],[m.adminInquiryRoutes,'/admin']]),
 import('../modules/careers/application.routes.js').then(m=>[[m.publicApplicationRoutes,''],[m.adminApplicationRoutes,'/admin']]),
 import('../modules/notify/notification.routes.js').then(m=>[[m.notificationRoutes,'/team']]),
 import('../modules/waitlist/routes.js').then(m=>[[m.waitlistRoutes,'/waitlist']]),
 import('../modules/summary/summary.routes.js').then(m=>[[m.summaryRoutes,'/admin']]),
 import('../modules/leads/lead.routes.js').then(m=>[[m.publicLeadRoutes,''],[m.adminLeadRoutes,'/admin']]),
 import('../modules/templates/template.routes.js').then(m=>[[m.publicTemplateRoutes,''],[m.adminTemplateRoutes,'/admin']]),
 import('../modules/campaigns/campaign.routes.js').then(m=>[[m.publicCampaignRoutes,''],[m.adminCampaignRoutes,'/admin']]),
 import('../modules/social/social.routes.js').then(m=>[[m.publicSocialRoutes,''],[m.adminSocialRoutes,'/admin']]),
 import('../modules/outreach/outreach.routes.js').then(m=>[[m.publicOutreachRoutes,''],[m.adminOutreachRoutes,'/admin']]),
 ]);
 return [...coreRoutes(),...modules.flatMap(rows=>rows.flatMap(([router,prefix])=>collectRoutes((router as unknown as {stack:RouteLayer[]}).stack,'/api/v1'+prefix)))];
}
