export type PermissionAccount={id?:string;role?:unknown;permissions?:Record<string,string[]>}|null|undefined;
/** Server-issued summary for presentation only. API authorization is always authoritative. */
export function canAccess(account:PermissionAccount,resource:string,action:string){return !!account&&(account.role==='owner'||account.permissions?.[resource]?.includes(action)===true);}
export const adminPageResources:Record<string,string[]>={
 '/admin':['overview'],'/admin/tasks':['tasks'],'/admin/clients':['clients'],'/admin/projects':['projects'],'/admin/content':['content','ideas','socialAccounts','socialPosts','generation'],'/admin/content/settings':['generation'],'/admin/drafts':['documents'],'/admin/company':['company','documentTemplates'],
 '/admin/team':['directory','employees','attendance','leave'],'/admin/offers':['offers'],'/admin/payroll':['payroll'],
 '/admin/inquiries':['inquiries'],'/admin/bookings':['bookings'],'/admin/slots':['availability'],'/admin/dashboard':['cms.dashboard'],
 ...Object.fromEntries(['portfolio','video','blog','services','categories','testimonials','press','recommendations'].map(r=>['/admin/'+r,['website.'+r]])),
 '/admin/contacts':['inquiries'],'/admin/applications':['applications'],'/admin/careers':['website.careers','applications'],'/admin/newsletter':['audience.newsletter'],
 ...Object.fromEntries(['leads','campaigns','templates','outreach'].map(r=>['/admin/'+r,[r]])),
 '/admin/social':['socialAccounts','socialPosts'],
 ...Object.fromEntries(['homepage','site-copy','seo'].map(r=>['/admin/'+r,['site.'+r]])),
 '/admin/seo':['site.seo','site.redirects'],'/admin/media':['site.media'],'/admin/audit':['cms.audit'],
};
export function canVisitAdmin(account:PermissionAccount,path:string){
 if(!account)return false;
 if(path==='/admin/invites'||path==='/admin/whatsapp'||path.startsWith('/admin/whatsapp/'))return account.role==='owner';
 if(['/admin/connections','/admin/content/connectors/canva','/admin/content/connectors/figma','/admin/settings','/admin/my-workspace','/admin/components'].includes(path))return true;
 const base=Object.keys(adminPageResources).sort((a,b)=>b.length-a.length).find(p=>path===p||(p!=='/admin'&&path.startsWith(p+'/')));
 return !!base&&adminPageResources[base].some(resource=>canAccess(account,resource,'read'));
}
