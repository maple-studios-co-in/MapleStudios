import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole } from '../modules/access/model.js';
import { signAccessToken } from '../middleware/auth.js';
import { SocialPost } from '../modules/social/post.model.js';
import { Campaign } from '../modules/campaigns/campaign.model.js';
import { Lead } from '../modules/leads/lead.model.js';
import { Inquiry } from '../modules/inquiries/inquiry.model.js';
import { runSocialTick, schedulePost, publishNow } from '../modules/social/social.service.js';
const app=createApp(); let id:string, token:string;
beforeEach(async()=>{const a=await AdminUser.create({name:'Operator',email:'operator@example.test',role:'admin',passwordHash:'unused'});id=a.id;token=signAccessToken({sub:id,email:a.email,role:'admin',ver:0});});
async function grant(...keys:string[]){const role=await AccessRole.create({name:'Operator access',grants:keys.map(k=>{const [resource,action]=k.split('.');return {resource,action,scope:'all'};})});await AdminUser.updateOne({_id:id},{$set:{accessRoles:[{roleId:role.id,projectIds:null}]}});return role;}
const call=(method:'get'|'post'|'patch'|'delete',path:string)=>request(app)[method]('/api/v1/admin'+path).auth(token,{type:'bearer'});
for(const path of ['/leads','/leads.csv','/segments','/templates','/campaigns','/suppressions','/outreach','/outreach/due','/inquiries','/inquiries.csv','/slots','/summary','/social/accounts','/social/posts']) it('denies ungranted admin '+path,async()=>{expect((await call('get',path)).status).toBe(403);});
it('allows a member with an explicit global read grant and immediately revokes it',async()=>{await AdminUser.updateOne({_id:id},{$set:{role:'member'}});const role=await grant('leads.read');expect((await call('get','/leads')).status).toBe(200);await AccessRole.updateOne({_id:role.id},{$set:{status:'disabled'}});expect((await call('get','/leads')).status).toBe(403);});
it('requires read as well as export',async()=>{await grant('leads.export');expect((await call('get','/leads.csv')).status).toBe(403);});
it('requires consent for mixed lead edits and preserves the stored lead',async()=>{const lead=await Lead.create({firstName:'Test',email:'test@example.test',suppressed:true});await grant('leads.update');expect((await call('patch','/leads/'+lead.id).send({suppressed:false})).status).toBe(403);expect((await Lead.findById(lead.id))!.suppressed).toBe(true);});
it('requires reply separately from inquiry update',async()=>{const row=await Inquiry.create({name:'Test',email:'test@example.test',message:'Hello',service:'Design',budget:'10L'});await grant('inquiries.update');expect((await call('patch','/inquiries/'+row.id).send({status:'replied'})).status).toBe(403);});
it('omits unauthorized summary sections rather than returning counts',async()=>{await grant('overview.read','inquiries.read');const result=await call('get','/summary');expect(result.status).toBe(200);expect(result.body.inquiries).toBeDefined();expect(result.body).not.toHaveProperty('calls');});
it('requires schedule on social create and patch fields',async()=>{await grant('socialPosts.create','socialPosts.update');const body={text:'Hello',platforms:['x'],mediaUrls:[],scheduledAt:new Date(Date.now()+3600000).toISOString()};expect((await call('post','/social/posts').send(body)).status).toBe(403);const row=await SocialPost.create({text:'Draft',platforms:['x']});expect((await call('patch','/social/posts/'+row.id).send({scheduledAt:body.scheduledAt})).status).toBe(403);});
it('blocks unlinked scheduling and publishing even for owner and direct service entry',async()=>{await AdminUser.updateOne({_id:id},{$set:{role:'owner'}});const post=await SocialPost.create({text:'Legacy draft',platforms:['x']});expect((await call('post','/social/posts/'+post.id+'/schedule').send({scheduledAt:new Date(Date.now()+3600000).toISOString()})).status).toBe(409);await expect(schedulePost(post.id,new Date(Date.now()+3600000))).rejects.toThrow(/approved/i);await expect(publishNow(post.id)).rejects.toThrow(/approved/i);});
it('pauses unlinked queued posts without deleting their content or publishing',async()=>{const post=await SocialPost.create({text:'Legacy queue',platforms:['x'],status:'scheduled',scheduledAt:new Date(0)});await runSocialTick(new Date());const saved=await SocialPost.findById(post.id);expect(saved!.status).toBe('paused');expect(saved!.text).toBe('Legacy queue');});
it('preserves published social evidence even with delete permission',async()=>{await grant('socialPosts.delete');const post=await SocialPost.create({text:'Evidence',platforms:['x'],status:'published',results:[{platform:'x',status:'published',externalId:'remote'}]});expect((await call('delete','/social/posts/'+post.id)).status).toBe(409);expect(await SocialPost.exists({_id:post.id})).toBeTruthy();});
it('preserves campaign messages even when a completed campaign is deleted',async()=>{await grant('campaigns.delete');const row=await Campaign.create({name:'Sent',from:{name:'Us',email:'us@example.test'},audience:{filter:{}},steps:[],schedule:{startAt:new Date(),dailyCap:30,window:{start:'09:00',end:'18:00'},timezone:'UTC'},status:'completed'});expect((await call('delete','/campaigns/'+row.id)).status).toBe(409);});
it('requires consent when suppressions also change lead eligibility',async()=>{await grant('suppressions.create');expect((await call('post','/suppressions').send({email:'somebody@example.test'})).status).toBe(403);});
it('requires assignment separately when changing a lead owner',async()=>{const lead=await Lead.create({firstName:'Test',email:'test@example.test'});await grant('leads.update');expect((await call('patch','/leads/'+lead.id).send({owner:'somebody'})).status).toBe(403);});
it('adds guarded availability updates and refuses to move a booked call',async()=>{await grant('availability.create','availability.update');const c=await call('post','/slots').send({date:'2099-01-01',time:'10:00'});expect(c.status).toBe(201);const p='/slots/'+encodeURIComponent('2099-01-01 10:00');expect((await call('patch',p).send({date:'2099-01-02',time:'11:00'})).status).toBe(200);await request(app).post('/api/v1/bookings').send({date:'2099-01-02',time:'11:00',name:'Booker',email:'booker@example.test'});expect((await call('patch','/slots/'+encodeURIComponent('2099-01-02 11:00')).send({date:'2099-01-03',time:'11:00'})).status).toBe(409);});
it('adds suppression note update without changing inbound reason/email',async()=>{await grant('suppressions.create','suppressions.update','leads.consent');const c=await call('post','/suppressions').send({email:'somebody@example.test'});expect(c.status).toBe(201);expect((await call('patch','/suppressions/'+c.body.item.id).send({note:'Verified by operator'})).status).toBe(200);expect((await call('patch','/suppressions/'+c.body.item.id).send({email:'another@example.test'})).status).toBe(400);});

it('rejects every registered protected growth/studio/social route without explicit grants',async()=>{
  const routers=[
    (await import('../modules/campaigns/campaign.routes.js')).adminCampaignRoutes,
    (await import('../modules/leads/lead.routes.js')).adminLeadRoutes,
    (await import('../modules/templates/template.routes.js')).adminTemplateRoutes,
    (await import('../modules/outreach/outreach.routes.js')).adminOutreachRoutes,
    (await import('../modules/inquiries/inquiry.routes.js')).adminInquiryRoutes,
    (await import('../modules/slots/slot.routes.js')).adminSlotRoutes,
    (await import('../modules/social/social.routes.js')).adminSocialRoutes,
    (await import('../modules/summary/summary.routes.js')).summaryRoutes,
  ];
  let checked=0;
  for(const router of routers) for(const layer of router.stack as Array<{route?:{path:string;methods:Record<string,boolean>}}>) {
    if(!layer.route)continue;
    const path=layer.route.path.replace(':platform','x').replace(':id',layer.route.path.startsWith('/slots/')?encodeURIComponent('2099-01-01 10:00'):'a00000000000000000000001');
    for(const method of Object.keys(layer.route.methods)) {
      const result=await call(method as 'get'|'post'|'patch'|'delete',path).send({});
      expect(result.status,method+' '+path+' '+JSON.stringify(result.body)).toBe(403);checked++;
    }
  }
  expect(checked).toBeGreaterThan(60);
});
it('allows booking read and cancellation independently of availability administration',async()=>{
  const {Slot}=await import('../modules/slots/slot.model.js');
  const slot=await Slot.create({date:'2099-01-01',time:'10:00',startsAt:new Date('2099-01-01T10:00Z'),booking:{claimId:'12345678-1234-1234-1234-123456789012',name:'Guest',email:'guest@example.test',at:new Date()}});
  await Slot.create({date:'2099-01-01',time:'11:00',startsAt:new Date('2099-01-01T11:00Z')});
  await grant('bookings.read','bookings.cancel');
  const listed=await call('get','/slots');expect(listed.status).toBe(200);expect(listed.body.slots).toHaveLength(1);expect(listed.body.slots[0].booking.name).toBe('Guest');
  const cancelled=await call('delete','/slots/'+encodeURIComponent('2099-01-01 10:00')+'?free=true&expectedBooking=12345678-1234-1234-1234-123456789012');expect(cancelled.status).toBe(200);expect((await Slot.findById(slot.id))?.booking).toBeNull();
});
