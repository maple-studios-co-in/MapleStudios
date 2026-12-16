import {beforeEach,it,expect} from 'vitest';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {AccessRole} from '../modules/access/model.js';
import {db} from '../modules/content/storage.js';
import {readCreativeSettings,saveCreativeSettings,proposeCreativeGuidance,decideCreativeGuidance,creativeGenerationContext,creativeProjects} from '../modules/content/creative-settings.js';
const owner='100000000000000000000001',member='100000000000000000000002',a='200000000000000000000001',b='200000000000000000000002';
const req={admin:{id:owner,email:'owner@test.com',role:'owner' as const,tokenVersion:0}};
beforeEach(async()=>{for(const c of await db().collections())await c.deleteMany({});await AdminUser.create({_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'});await Project.create([{_id:a,title:'Client A',status:'draft'},{_id:b,title:'Client B',status:'draft'}]);});
it('starts with reuse-first zero-image defaults and separate brand names',async()=>{
 const x=await readCreativeSettings(req,a),y=await readCreativeSettings(req,b);
 expect(x.profile.defaults).toMatchObject({reuseFirst:true,imageCount:0,slideCount:5});expect(x.profile.brand.name).toBe('Client A');expect(y.profile.brand.name).toBe('Client B');
});
it('saves with optimistic revisions and rejects unsafe asset links',async()=>{
 const x=await readCreativeSettings(req,a);const profile={...x.profile,brand:{...x.profile.brand,voice:'Clear and useful'}};
 await saveCreativeSettings(req,a,{revision:0,profile});await expect(saveCreativeSettings(req,a,{revision:0,profile})).rejects.toThrow(/changed/);
 await expect(saveCreativeSettings(req,a,{revision:1,profile:{...profile,brand:{...profile.brand,assets:[{name:'Logo',kind:'logo',url:'javascript:alert(1)'}]}}})).rejects.toThrow();
 expect((await readCreativeSettings(req,b)).revision).toBe(0);
});
it('never uses proposals before approval and removes suspended guidance',async()=>{
 let x=await proposeCreativeGuidance(req,a,{revision:0,text:'Keep captions concise.',reason:'Repeated editorial feedback'});
 expect((await creativeGenerationContext(req,a)).guidance).toEqual([]);
 x=await decideCreativeGuidance(req,a,x.guidance[0].id,{revision:x.revision,status:'active'});
 expect((await creativeGenerationContext(req,a)).guidance.map(r=>r.text)).toEqual(['Keep captions concise.']);
 expect((await creativeGenerationContext(req,b)).guidance).toEqual([]);
 await expect(decideCreativeGuidance(req,b,x.guidance[0].id,{revision:0,status:'active'})).rejects.toThrow();
 await decideCreativeGuidance(req,a,x.guidance[0].id,{revision:x.revision,status:'suspended'});expect((await creativeGenerationContext(req,a)).guidance).toEqual([]);
});
it('enforces named project grants and does not trust the request owner role',async()=>{
 const role=await AccessRole.create({name:'Creative maker',status:'active',grants:[{resource:'generation',action:'read',scope:'all'},{resource:'generation',action:'run',scope:'all'},{resource:'learning',action:'propose',scope:'all'},{resource:'learning',action:'read',scope:'all'}]});
 await AdminUser.create({_id:member,name:'Maker',email:'maker@test.com',role:'member',passwordHash:'unused',accessRoles:[{roleId:String(role._id),projectIds:[a]}]});
 const forged={admin:{id:member,email:'maker@test.com',role:'owner' as const,tokenVersion:0}};
 expect((await creativeProjects(forged)).projects.map(p=>p.id)).toEqual([a]);
 await expect(readCreativeSettings(forged,b)).rejects.toThrow(/permission/);
 const x=await proposeCreativeGuidance(forged,a,{revision:0,text:'Use fewer words per slide.',reason:'Review feedback'});
 await expect(decideCreativeGuidance(forged,a,x.guidance[0].id,{revision:x.revision,status:'active'})).rejects.toThrow(/permission/);
 await expect(saveCreativeSettings(forged,a,{revision:x.revision,profile:x.profile})).rejects.toThrow(/permission/);
});
it('rejects writes to archived projects and reads after deletion',async()=>{
 const x=await readCreativeSettings(req,a);await Project.updateOne({_id:a},{$set:{status:'archived'}});
 await expect(saveCreativeSettings(req,a,{revision:0,profile:x.profile})).rejects.toThrow(/Reopen/);
 await Project.updateOne({_id:a},{$set:{deleted:true}});await expect(readCreativeSettings(req,a)).rejects.toThrow(/not found/);
});
it('keeps the company credential record private and maps the HTTP routes',async()=>{
 const request=(await import('supertest')).default;const {createApp}=await import('../app.js');const {signAccessToken}=await import('../middleware/auth.js');
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,openaiKeyEnc:'secret-not-for-settings'});
 const token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0});
 const response=await request(createApp()).get(`/api/v1/content/projects/${a}/creative-settings`).auth(token,{type:'bearer'});
 expect(response.status).toBe(200);expect(JSON.stringify(response.body)).not.toContain('secret-not-for-settings');
 const defaults=await request(createApp()).get(`/api/v1/content/projects/${a}/creative-defaults`).auth(token,{type:'bearer'});expect(defaults.status).toBe(200);expect(defaults.body.defaults.imageCount).toBe(0);
});
it('allows new proposals after old guidance is dismissed',async()=>{
 const x=await readCreativeSettings(req,a);
 await db().collection('content_studio_settings').insertOne({_id:`creative:${a}` as never,projectId:a,revision:1,profile:x.profile,history:[],guidance:Array.from({length:50},(_,i)=>({id:crypto.randomUUID(),text:`Old preference ${i}`,reason:'Historical',status:'suspended',createdBy:owner,createdAt:new Date().toISOString()}))});
 const next=await proposeCreativeGuidance(req,a,{revision:1,text:'Use approved diagrams.',reason:'Latest feedback'});expect(next.guidance.filter(g=>g.status==='proposed')).toHaveLength(1);expect(next.guidance).toHaveLength(50);
});
it('invalidates a generated automation result after creative guidance changes',async()=>{
 const {marketingProject,jobs,applyGenerated}=await import('../modules/content/automation.js');
 await Project.create({_id:marketingProject,title:'Marketing',status:'draft'});
 const creativeContext=await creativeGenerationContext(req,marketingProject);
 const job={_id:'stale-creative',projectId:marketingProject,kind:'ideas' as const,state:'generated' as const,createdAt:new Date().toISOString(),provider:'anthropic' as const,actor:owner,creativeContext,result:{ideas:[]}};
 await jobs().insertOne(job);
 await proposeCreativeGuidance(req,marketingProject,{revision:0,text:'Use measured language.',reason:'Owner review'});
 await expect(applyGenerated(job)).rejects.toThrow(/Creative settings/);
 expect(await db().collection('content_ideas').countDocuments()).toBe(0);
 expect((await jobs().findOne({_id:job._id}))?.state).toBe('failed');
});

it('does not invalidate marketing jobs when a forbidden mutation is attempted',async()=>{
 const marketing='6b0edcdd63642319d8242c9b';await Project.create({_id:marketing,title:'Marketing',status:'draft'});
 const x=await readCreativeSettings(req,marketing);
 await AdminUser.updateOne({_id:owner},{$set:{role:'member'}});
 await expect(saveCreativeSettings(req,marketing,{revision:0,profile:x.profile})).rejects.toThrow(/permission/);
 await expect(proposeCreativeGuidance(req,marketing,{revision:0,text:'Forbidden change',reason:'Not authorized'})).rejects.toThrow(/permission/);
 expect(await db().collection('content_editorial_state').findOne({_id:marketing as never})).toBeNull();
});

const visual = {tone:{brightness:71,warmth:21},mode:'prefer',route:'field-guide',ink:'#0b2639',paper:'#fffaee',accent:'#296683',font:'serif'};
it('stores a project-bound visual recipe, supersedes conflicting choices and honours disabled learning',async()=>{
 let row=await proposeCreativeGuidance(req,a,{revision:0,look:visual,reason:'Approved palette'});
 expect((await creativeGenerationContext(req,a)).guidance).toEqual([]);
 const id=row.guidance[0]!.id;
 row=await decideCreativeGuidance(req,a,id,{revision:1,status:'active'});
 expect(row.guidance[0]?.look?.brand).toBe('Client A');
 expect(row.guidance[0]?.text).toContain('warm, light photo palette');
 expect((await creativeGenerationContext(req,a)).guidance[0]?.text).toContain('#0b2639');
 expect((await creativeGenerationContext(req,b)).guidance).toEqual([]);
 row=await proposeCreativeGuidance(req,a,{revision:2,look:{mode:'avoid',route:'field-guide'},reason:'Too crowded'});
 row=await decideCreativeGuidance(req,a,row.guidance.at(-1)!.id,{revision:3,status:'active'});
 expect(row.guidance[0]?.status).toBe('suspended');
 expect((await creativeGenerationContext(req,a)).guidance.map(r=>r.text)).toEqual(['Avoid the Field guide direction for this brand.']);
 row=await saveCreativeSettings(req,a,{revision:4,profile:{...row.profile,learningEnabled:false}});
 expect((await creativeGenerationContext(req,a)).guidance).toEqual([]);
 await expect(decideCreativeGuidance(req,a,id,{revision:5,status:'active'})).rejects.toThrow();
 await saveCreativeSettings(req,a,{revision:5,profile:{...row.profile,learningEnabled:true,brand:{...row.profile.brand,name:'New client'}}});
 expect((await creativeGenerationContext(req,a)).guidance).toEqual([]);
 await expect(decideCreativeGuidance(req,a,id,{revision:6,status:'active'})).rejects.toThrow();
});
it('rejects forged brand or prompt fields, stale decisions and low-contrast palettes',async()=>{
 const base={revision:0,reason:'Designer selection'};
 for(const look of [{...visual,brand:'Client B'},{...visual,ink:'#fffdee'},{...visual,route:'bad'},{...visual,tone:{brightness:101,warmth:1}},{...visual,text:'extra'}])
  await expect(proposeCreativeGuidance(req,a,{...base,look})).rejects.toThrow();
 const row=await proposeCreativeGuidance(req,a,{...base,look:visual});
 await expect(decideCreativeGuidance(req,a,row.guidance[0]!.id,{revision:0,status:'active'})).rejects.toThrow(/changed/);
});
