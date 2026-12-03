import {createHash} from 'node:crypto';
import {AppError} from '../../lib/AppError.js';
import {db} from './storage.js';
type Seats={_id:string;tickets:Record<string,{jobId:string;at:string}>};
const seats=()=>db().collection<Seats>('content_studio_admission');
const key=(jobId:string)=>createHash('sha256').update(jobId).digest('hex');
export async function releaseStudioSeat(actor:string,jobId:string){await seats().updateOne({_id:actor},{$unset:{['tickets.'+key(jobId)]:''}});}
export async function claimStudioSeat(actor:string,jobId:string){
 try{await seats().updateOne({_id:actor},{$setOnInsert:{tickets:{}}},{upsert:true});}catch(e){if(!(e instanceof Error&&'code'in e&&e.code===11000))throw e;}
 const previous=await seats().findOne({_id:actor});
 for(const ticket of Object.values(previous?.tickets??{})){
  const job=await db().collection('content_studio_jobs').findOne({_id:ticket.jobId as never});
  if(job&&!['queued','running'].includes(job.state)||!job&&Date.parse(ticket.at)<Date.now()-300000)await releaseStudioSeat(actor,ticket.jobId);
 }
 const field='tickets.'+key(jobId);
 const claimed=await seats().updateOne({_id:actor,[field]:{$exists:false},$expr:{$lt:[{$size:{$objectToArray:'$tickets'}},2]}},{$set:{[field]:{jobId,at:new Date().toISOString()}}});
 if(!claimed.modifiedCount)throw AppError.conflict('Two generation jobs are already active, or this request is being saved. Check their status before retrying.');
}
