import { AppError } from '../../lib/AppError.js';
export type Scope = 'all' | 'project' | 'own';
export type Grant = {resource:string;action:string;scope:Scope};
export type Binding = {roleId:string;projectIds:string[] | null};
const resource = (label:string, actions:string[], scopes:Scope[] = ['all'], project = false) => ({label, actions, scopes, project});
const crud = ['read','create','update','delete','archive','restore'];
const projectScopes: Scope[] = ['all','project','own'];
/** Explicit supported actions; access administration is protected Owner authority. */
export const catalog: Record<string,ReturnType<typeof resource>> = {
  projects: resource('Projects', [...crud,'members','scope'],['all','project'],true),
  infrastructure: resource('Project infrastructure',['read','update'],['all','project'],true),
  clients: resource('Clients',crud), commercial: resource('Client commercial details',['read','update']),
  tasks: resource('Tasks',[...crud,'assign','review'],projectScopes,true), milestones: resource('Milestones',crud,['all','project'],true),
  deliverables: resource('Deliverables',[...crud,'assign','review'],projectScopes,true),
  company: resource('Company profile',['read','update']), documentTemplates: resource('Business templates',[...crud,'publish']),
  documents: resource('Business documents',[...crud,'generate','export'],['all','project'],true),
  content: resource('Content',[...crud,'review','publish','assign','upload','download','submit'],projectScopes,true),
  ideas: resource('Topics',[...crud,'select'],['all','project'],true),
  generation: resource('Content generation',['read','update','run','costs'],['all','project'],true),
  references: resource('References',crud,['all','project'],true), learning: resource('Learning',['read','propose','activate','rollback'],['all','project'],true),
  directory: resource('Employee directory',['read']), employees: resource('Employee records',crud,['all','own']),
  contracts: resource('Employee contract details',['read','update'],['all','own']), attendance: resource('Attendance',['read','create','update','delete'],['all','own']),
  leave: resource('Leave',['read','create','update','delete','approve'],['all','own']), offers: resource('Offers',['read','create','update','delete','approve','issue','revoke','download','upload'],['all','own']),
  payroll: resource('Payroll',['read','create','update','delete','approve','finalize','void'],['all','own']),
  inquiries: resource('Inquiries',['read','update','delete','archive','restore','reply','export']), bookings: resource('Bookings',['read','cancel']),
  applications: resource('Job applications',['read','update','download','delete']),
  availability: resource('Availability',['read','create','update','delete']),
  salesProposals: resource('Sales proposals',['read','create','update','issue','accept','export'],['all','own']),
  leads: resource('Leads',['read','create','update','delete','import','export','consent','assign','convert'],['all','own']), segments: resource('Segments',['read','create','update','delete']),
  templates: resource('Outreach templates',['read','create','update','delete','test']), campaigns: resource('Campaigns',['read','create','update','delete','send','schedule','pause','cancel']),
  outreach: resource('Outreach',['read','create','update','delete','advance','schedule']), suppressions: resource('Suppressions',['read','create','update','delete']),
  socialAccounts: resource('Publishing accounts',['read','connect','disconnect']),
  socialPosts: resource('Publishing posts',['read','create','update','delete','schedule','publish','cancel']),
  integrations: resource('Integrations',['read']), overview: resource('Overview',['read']), audit: resource('Access audit',['read','export']),
  'website.portfolio':resource('Portfolio',[...crud,'publish','feature']),
  'website.blog':resource('Blog',[...crud,'publish']),
  'website.video':resource('Video',['read','create','update','delete','publish','feature','reorder']),
  'website.services':resource('Services',['read','update','reorder']),
  'website.categories':resource('Categories',['read','create','update','delete','reorder']),
  'website.testimonials':resource('Testimonials',['read','create','update','delete','feature','reorder']),
  ...Object.fromEntries(['press','recommendations','careers'].map(k=>['website.'+k,resource(k,['read','create','update','delete','publish',...(k==='careers'?[]:['reorder'])])])),
  'audience.contacts':resource('Contact messages',['read','update','delete','archive','restore','reply','export']),
  'audience.newsletter':resource('Newsletter',['read','create','update','delete','export','consent']),
  'site.homepage':resource('Homepage',['read','update']),
  'site.settings':resource('Website settings',['read','update']),
  'site.site-copy':resource('Website copy',['read','update','publish','restore']),
  ...Object.fromEntries(['seo','redirects'].map(k=>['site.'+k,resource(k,['read','create','update','delete'])])),
  'site.media': resource('Public media',['read','upload','update','delete']), 'cms.audit':resource('Website audit',['read']), 'cms.dashboard':resource('Website overview',['read']),
};
export function validateGrant(input: Grant): Grant {
  const c = catalog[input.resource];
  if(input.resource === "salesProposals" && input.scope === "own" && !["read", "create", "update"].includes(input.action)) throw AppError.badRequest("Assigned proposal scope supports read, create and update only.");
  if(input.resource === "leads" && input.scope === "own" && !["read", "update"].includes(input.action)) throw AppError.badRequest("Assigned lead scope supports read and update only.");
  if(!c || !c.actions.includes(input.action) || !c.scopes.includes(input.scope)) throw AppError.badRequest('Unsupported permission or scope.');
  return {resource:input.resource,action:input.action,scope:input.scope};
}
export function validateBinding(grants:Grant[], projectIds:string[] | null) {
  if(projectIds !== null && (!projectIds.length || projectIds.length>200 || projectIds.some(p=>!/^[a-f0-9]{24}$/i.test(p)))) throw AppError.badRequest('Select valid project bindings.');
  for(const g of grants) {
    validateGrant(g);
    if(projectIds !== null && !catalog[g.resource]!.project) throw AppError.badRequest('This role includes resources without a project. Use an organization-wide assignment.');
  }
}
