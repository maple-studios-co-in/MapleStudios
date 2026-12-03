import {expect,it} from 'vitest';
import {canAccess,canVisitAdmin} from '../../../src/lib/admin/permissions';
it('keeps channels accessible inside Content for a social-only role without granting content access',()=>{const account={role:'member',permissions:{socialAccounts:['read']}};expect(canVisitAdmin(account,'/admin/content')).toBe(true);expect(canAccess(account,'content','read')).toBe(false);expect(canVisitAdmin(account,'/admin/projects')).toBe(false);});
import {cmsPermissions} from '../../../src/lib/admin/access-policy';
it('permits member content navigation without exposing HR or payroll',()=>{const account={id:'a'.repeat(24),role:'member',permissions:{content:['read','update'],generation:['read']}};expect(canVisitAdmin(account,'/admin/content')).toBe(true);expect(canVisitAdmin(account,'/admin/payroll')).toBe(false);expect(canVisitAdmin(account,'/admin/team')).toBe(false);expect(canVisitAdmin(account,'/admin/settings')).toBe(true);expect(canAccess(account,'content','review')).toBe(false);});
it('fails closed for missing capabilities and unmapped URLs',()=>{expect(canVisitAdmin({role:'admin'},'/admin/content')).toBe(false);expect(canVisitAdmin({role:'owner'},'/admin/unknown')).toBe(false);});
it('maps CMS mixed publish and feature fields independently from update',()=>{expect(cmsPermissions('/api/admin/cms/blog/1','PATCH',{status:'published',featured:true})).toEqual([{resource:'website.blog',action:'read'},{resource:'website.blog',action:'update'},{resource:'website.blog',action:'publish'},{resource:'website.blog',action:'feature'}]);expect(cmsPermissions('/api/admin/cms/doc/%73ettings','PUT',{})).toEqual([{resource:'site.settings',action:'read'},{resource:'site.settings',action:'update'}]);expect(()=>cmsPermissions('/api/admin/cms/unknown','POST',{})).toThrow();});
it('permits draft creation without publication and checks archive actions',()=>{
 expect(cmsPermissions('/api/admin/cms/blog','POST',{status:'draft'}).map(p=>p.action)).toEqual(['read','create']);
 expect(cmsPermissions('/api/admin/cms/blog/1','PATCH',{status:'archived'}).map(p=>p.action)).toContain('archive');
});
it('denies new nested CMS endpoints until explicitly registered',()=>{expect(()=>cmsPermissions('/api/admin/cms/blog/1/unregistered','POST',{})).toThrow();});
it('allows personal connections and OAuth callbacks without granting creative settings access',()=>{
 const member={role:'member',permissions:{}};
 for(const path of ['/admin/connections','/admin/content/connectors/canva','/admin/content/connectors/figma'])expect(canVisitAdmin(member,path)).toBe(true);
 expect(canVisitAdmin(member,'/admin/content/settings')).toBe(false);
 expect(canVisitAdmin(null,'/admin/connections')).toBe(false);
 expect(canVisitAdmin(member,'/admin/connections/unknown')).toBe(false);
});
