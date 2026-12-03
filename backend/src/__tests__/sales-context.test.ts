import request from 'supertest';
import {beforeEach,it,expect,vi} from 'vitest';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {signAccessToken} from '../middleware/auth.js';
import {Lead} from '../modules/leads/lead.model.js';
import {Inquiry} from '../modules/inquiries/inquiry.model.js';
import {Client} from '../modules/business/business.model.js';
import {db} from '../modules/content/storage.js';
const app=createApp();let ownerToken:string,repToken:string,readerToken:string,repId:string;
const input={mode:'existing',proposalReference:'Approved proposal v3',acceptedScope:'Five pages',approvalReference:'Private acceptance evidence'};
beforeEach(async()=>{
 const owner=await AdminUser.create({name:'Owner',email:'owner@test.example',passwordHash:'unused',role:'owner'});
 const repRole=await AccessRole.create({name:'Rep',grants:[{resource:'leads',action:'read',scope:'own'},{resource:'leads',action:'update',scope:'own'}]});
 const rep=await AdminUser.create({name:'Rep',email:'rep@test.example',passwordHash:'unused',role:'member',accessRoles:[{roleId:repRole.id,projectIds:null}]});repId=rep.id;
 const role=await AccessRole.create({name:'Delivery',grants:[{resource:'clients',action:'read',scope:'all'}]});
 const reader=await AdminUser.create({name:'Delivery',email:'delivery@test.example',passwordHash:'unused',role:'member',accessRoles:[{roleId:role.id,projectIds:null}]});
 const token=(a:typeof owner)=>signAccessToken({sub:a.id,email:a.email,role:a.role,ver:0});ownerToken=token(owner);repToken=token(rep);readerToken=token(reader);
});
const get=(path:string,token:string)=>request(app).get((path.startsWith('/business')?'/api/v1':'/api/v1/admin')+path).auth(token,{type:'bearer'});
const lead=()=>Lead.create({firstName:'Buyer',email:'buyer@test.example',company:'Buyer Co',ownerId:repId,stage:'won',source:'Expo',custom:{source_url:'https://example.test/source'}});
const enquiry=(leadId?:string)=>Inquiry.create({name:'Buyer',email:'buyer@test.example',service:'Website',budget:'Discuss',message:'Original confidential brief',...(leadId?{leadId}:{}),ip:'private-ip',userAgent:'private-agent'});
it('shows only linked original enquiries to current lead readers without inbox access',async()=>{
 const l=await lead(),linked=await enquiry(l.id);await enquiry();
 const result=await get(`/leads/${l.id}/enquiries`,repToken);expect(result.status).toBe(200);expect(result.body.items).toHaveLength(1);expect(result.body.items[0]).toMatchObject({id:linked.id,message:'Original confidential brief',linkedBy:null});expect(JSON.stringify(result.body)).not.toMatch(/private-ip|private-agent/);
 expect((await get('/inquiries',repToken)).status).toBe(403);
 await Lead.updateOne({_id:l.id},{$unset:{ownerId:''}});expect((await get(`/leads/${l.id}/enquiries`,repToken)).status).toBe(404);
});
it('records linker separately from original sender',async()=>{
 const e=await enquiry();const result=await request(app).post(`/api/v1/admin/inquiries/${e.id}/lead`).auth(ownerToken,{type:'bearer'}).send({});expect(result.status).toBe(200);
 const linked=await get(`/leads/${result.body.leadId}/enquiries`,ownerToken);expect(linked.body.items[0]).toMatchObject({name:'Buyer',message:e.message,linkedBy:'owner@test.example'});
});
it('creates one immutable client capsule without replacing existing client data',async()=>{
 const l=await lead(),client=await Client.create({name:'Existing',notes:'Private existing notes',contacts:[{name:'Original contact',primary:true}]});
 const convert=()=>request(app).post(`/api/v1/admin/leads/${l.id}/convert`).auth(ownerToken,{type:'bearer'}).send({...input,clientId:client.id});
 expect((await Promise.all([convert(),convert(),convert()])).map(r=>r.status)).toEqual([200,200,200]);expect(await db().collection('client_sales_handoffs').countDocuments()).toBe(1);
 const path=`/business/clients/${client.id}/sales-handoffs`,result=await get(path,readerToken);expect(result.status).toBe(200);expect(result.body.items[0]).toMatchObject({acceptedScope:'Five pages',source:'Expo',sourceUrl:'https://example.test/source',contact:{name:'Buyer',email:'buyer@test.example'},canReadLead:false});expect(JSON.stringify(result.body)).not.toMatch(/Private acceptance|Private existing/);
 expect((await get(path,ownerToken)).body.items[0].approvalReference).toBe(input.approvalReference);
 expect((await Client.findById(client.id))?.notes).toBe('Private existing notes');expect((await Client.findById(client.id))?.contacts).toHaveLength(1);
 await Lead.updateOne({_id:l.id},{$set:{firstName:'Changed',source:'Changed'}});expect((await get(path,readerToken)).body.items[0].contact.name).toBe('Buyer');
 expect((await request(app).delete(`/api/v1/admin/leads/${l.id}`).auth(ownerToken,{type:'bearer'})).status).toBe(409);
});
it('repairs interrupted capsule insertion without duplicating clients',async()=>{
 const {ClientSalesHandoff}=await import('../modules/business/client-sales-handoff.model.js');const l=await lead();
 const create=()=>request(app).post(`/api/v1/admin/leads/${l.id}/convert`).auth(ownerToken,{type:'bearer'}).send({...input,mode:'new',clientName:'New client'});
 const failed=vi.spyOn(ClientSalesHandoff,'updateOne').mockImplementationOnce(()=>{throw Error('Interrupted capsule insertion');});
 expect((await create()).status).toBe(500);failed.mockRestore();expect((await Lead.findById(l.id))?.handoff?.completedAt).toBeFalsy();
 expect((await create()).status).toBe(200);expect(await Client.countDocuments()).toBe(1);expect(await ClientSalesHandoff.countDocuments()).toBe(1);
});
it('retains linked original enquiries while allowing unlinked inbox deletion',async()=>{
 const l=await lead(),linked=await enquiry(l.id),unlinked=await enquiry();
 const remove=(id:string)=>request(app).delete(`/api/v1/admin/inquiries/${id}`).auth(ownerToken,{type:'bearer'});
 expect((await remove(linked.id)).status).toBe(409);expect((await remove(unlinked.id)).status).toBe(200);expect(await Inquiry.exists({_id:linked.id})).toBeTruthy();
});
it('hides a saved capsule until completion and repairs a lost completion write',async()=>{
 const l=await lead(),client=await Client.create({name:'Existing'});
 const convert=()=>request(app).post(`/api/v1/admin/leads/${l.id}/convert`).auth(ownerToken,{type:'bearer'}).send({...input,clientId:client.id});
 const original=Lead.updateOne.bind(Lead);const failure=vi.spyOn(Lead,'updateOne').mockImplementation(((...args:Parameters<typeof Lead.updateOne>)=>{if(JSON.stringify(args[1]).includes('handoff.completedAt'))throw Error('Lost completion');return original(...args);}) as typeof Lead.updateOne);
 expect((await convert()).status).toBe(500);failure.mockRestore();expect(await db().collection('client_sales_handoffs').countDocuments()).toBe(1);
 const path=`/business/clients/${client.id}/sales-handoffs`;expect((await get(path,readerToken)).body.items).toEqual([]);expect((await get(path,repToken)).status).toBe(403);
 expect((await convert()).status).toBe(200);expect((await get(path,readerToken)).body.items).toHaveLength(1);
});
it('retains linked lead parents for both legacy links and new intake',async()=>{
 const l=await lead();await enquiry(l.id);expect((await request(app).delete(`/api/v1/admin/leads/${l.id}`).auth(ownerToken,{type:'bearer'})).status).toBe(409);
 const e=await enquiry();const linked=await request(app).post(`/api/v1/admin/inquiries/${e.id}/lead`).auth(ownerToken,{type:'bearer'}).send({});expect(linked.status).toBe(200);
 expect((await Lead.findById(linked.body.leadId))?.inquiryHistoryRetained).toBe(true);expect((await request(app).delete(`/api/v1/admin/leads/${linked.body.leadId}`).auth(ownerToken,{type:'bearer'})).status).toBe(409);
});
it('does not publish an orphan link if deletion wins before retention',async()=>{
 const l=await lead(),e=await enquiry();const original=Lead.updateOne.bind(Lead);
 const race=vi.spyOn(Lead,'updateOne').mockImplementation(((...args:Parameters<typeof Lead.updateOne>)=>{if(JSON.stringify(args[1]).includes('inquiryHistoryRetained'))return (async()=>{await Lead.deleteOne({_id:l.id});return await original(...args);})();return original(...args);}) as typeof Lead.updateOne);
 const result=await request(app).post(`/api/v1/admin/inquiries/${e.id}/lead`).auth(ownerToken,{type:'bearer'}).send({});race.mockRestore();expect(result.status).toBe(409);expect((await Inquiry.findById(e.id))?.leadId).toBeUndefined();
});
async function legacyPendingHandoff(){
 const l=await lead();const convert=()=>request(app).post(`/api/v1/admin/leads/${l.id}/convert`).auth(ownerToken,{type:'bearer'}).send({...input,mode:'new',clientName:'Legacy pending client'});
 const interruption=vi.spyOn(Client,'findOneAndUpdate').mockImplementationOnce(()=>{throw Error('Interrupted before legacy client creation');});
 try{expect((await convert()).status).toBe(500);}finally{interruption.mockRestore();}
 await Lead.updateOne({_id:l.id},{$unset:{deliveryContextRetained:''}});
 expect(await Client.countDocuments()).toBe(0);return {l,convert};
}
it('creates no client or capsule when deletion wins legacy retry retention',async()=>{
 const {l,convert}=await legacyPendingHandoff();const original=Lead.updateOne.bind(Lead);let deletionStatus=0;
 const race=vi.spyOn(Lead,'updateOne').mockImplementation(((...args:Parameters<typeof Lead.updateOne>)=>{
  if(JSON.stringify(args[1]).includes('deliveryContextRetained'))return (async()=>{deletionStatus=(await request(app).delete(`/api/v1/admin/leads/${l.id}`).auth(ownerToken,{type:'bearer'})).status;return await original(...args);})();
  return original(...args);
 }) as typeof Lead.updateOne);
 try{expect((await convert()).status).toBe(404);}finally{race.mockRestore();}
 expect(deletionStatus).toBe(200);expect(await Client.countDocuments()).toBe(0);expect(await db().collection('client_sales_handoffs').countDocuments()).toBe(0);
});
it('blocks deletion before any client write when legacy retry retention wins',async()=>{
 const {l,convert}=await legacyPendingHandoff();const original=Lead.updateOne.bind(Lead);let intercepted=false,deletionStatus=0,clientsBeforeReservation=-1;
 const race=vi.spyOn(Lead,'updateOne').mockImplementation(((...args:Parameters<typeof Lead.updateOne>)=>{
  if(!intercepted&&JSON.stringify(args[1]).includes('deliveryContextRetained')){intercepted=true;return (async()=>{clientsBeforeReservation=await Client.countDocuments();const result=await original(...args);deletionStatus=(await request(app).delete(`/api/v1/admin/leads/${l.id}`).auth(ownerToken,{type:'bearer'})).status;return result;})();}
  return original(...args);
 }) as typeof Lead.updateOne);
 try{expect((await convert()).status).toBe(200);}finally{race.mockRestore();}
 expect(clientsBeforeReservation).toBe(0);expect(deletionStatus).toBe(409);expect(await Client.countDocuments()).toBe(1);expect(await db().collection('client_sales_handoffs').countDocuments()).toBe(1);
});
