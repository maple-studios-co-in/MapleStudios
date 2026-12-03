import {isDeepStrictEqual} from 'node:util';
import type {Request} from 'express';
import {AppError} from '../../lib/AppError.js';
import {assertPermission,can,scopeFilter} from '../access/policy.js';
import {Lead,type LeadHandoff} from '../leads/lead.model.js';
import {Client} from './business.model.js';
import {ClientSalesHandoff,type IClientSalesHandoff} from './client-sales-handoff.model.js';

/** Only the conversion service writes this append-only snapshot. No edit API. */
export async function preserveClientHandoff(leadId:string,h:LeadHandoff){
 const row:IClientSalesHandoff={_id:leadId,leadId,clientId:h.clientId,requestKey:h.requestKey,
  contact:{name:h.contactName,email:h.email,phone:h.phone},source:h.source,sourceUrl:h.sourceUrl,enquiryIds:h.enquiryIds??[],
  acceptedScope:h.acceptedScope,proposalReference:h.proposalReference,proposalId:h.proposalId,proposalVersion:h.proposalVersion,proposalContentHash:h.proposalContentHash,
  approvalReference:h.approvalReference,commercialTerms:h.commercialTerms??'',recordedAt:h.requestedAt,recordedBy:h.requestedBy,recordedById:h.requestedById};
 try{await ClientSalesHandoff.updateOne({_id:leadId},{$setOnInsert:row},{upsert:true,runValidators:true});}
 catch(error){if((error as {code?:number}).code!==11000)throw error;}
 const saved=await ClientSalesHandoff.findById(leadId).lean();
 if(!saved||!isDeepStrictEqual(Object.fromEntries(Object.keys(row).map(key=>[key,saved[key as keyof typeof saved]])),row))throw AppError.conflict('The saved client handoff differs. Review it before retrying.');
}
function safeSourceUrl(value:string){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}}
export async function readClientHandoffs(req:Request,clientId:string,page:number){
 await assertPermission(req,'clients','read');
 if(!await Client.exists({_id:clientId,deleted:{$ne:true}}))throw AppError.notFound();
 const completed=await Lead.find({'handoff.clientId':clientId,'handoff.completedAt':{$ne:null}}).select('_id handoff.requestKey').lean();
 const completedKeys=new Map(completed.map(row=>[String(row._id),row.handoff?.requestKey]));
 const filter={clientId,leadId:{$in:[...completedKeys.keys()]}};
 const [rows,total]=await Promise.all([ClientSalesHandoff.find(filter).sort({recordedAt:-1,_id:1}).skip((page-1)*20).limit(20).lean(),ClientSalesHandoff.countDocuments(filter)]);
 const leadScope=await scopeFilter(req,'leads','read',{owner:'ownerId'});
 const readable=await Lead.find({$and:[{_id:{$in:rows.map(row=>row.leadId)}},leadScope]}).select('_id').lean();
 const readableIds=new Set(readable.map(row=>String(row._id)));
 await assertPermission(req,'clients','read');
 if(!await Client.exists({_id:clientId,deleted:{$ne:true}}))throw AppError.notFound();
 const commercial=await can(req,'commercial','read');
 return {items:rows.filter(row=>completedKeys.get(row.leadId)===row.requestKey).map(row=>({id:row._id,leadId:row.leadId,canReadLead:readableIds.has(row.leadId),contact:row.contact,source:row.source,sourceUrl:safeSourceUrl(row.sourceUrl),acceptedScope:row.acceptedScope,proposalReference:row.proposalReference,recordedAt:row.recordedAt.toISOString(),recordedBy:row.recordedBy,...(commercial?{approvalReference:row.approvalReference,commercialTerms:row.commercialTerms}:{})})),meta:{page,limit:20,total,pages:Math.max(1,Math.ceil(total/20))},canReadCommercial:commercial};
}
