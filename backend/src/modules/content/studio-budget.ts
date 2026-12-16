import { createHash } from 'node:crypto';
import { AppError } from '../../lib/AppError.js';
import { db } from './storage.js';
import { settleCall, type CallReceipt } from './generation-budget.js';
export type StudioCallInput = { jobId:string; projectId:string; model:string; month:string; day:string; amount:number; monthlyLimit:number; dailyLimit:number };
type StudioReceipt = CallReceipt & { studioBudget:true; studioReleasePending?:boolean; studioReleased?:boolean };
type Budget = { _id:string; reservedMicros:number; studioHolds?:Record<string,number> };
const receipts = () => db().collection<StudioReceipt>('content_ai_calls');
const budgets = () => db().collection<Budget>('content_ai_budget');
const receiptId = (jobId:string) => jobId+':0:generation';
const holdKey = (receipt:CallReceipt) => createHash('sha256').update(receipt._id).digest('hex');
const holdPath = (receipt:CallReceipt) => 'studioHolds.'+holdKey(receipt);
const duplicate = (error:unknown) => error instanceof Error && 'code' in error && error.code===11000;
const reconcile = () => AppError.conflict('This studio call is already settled or needs reconciliation.');

function validate(input:StudioCallInput) {
  if(!input.jobId.startsWith('studio:')||input.jobId.length>300||!input.projectId||input.projectId.length>128||!input.model||input.model.length>200||
    !/^\d{4}-\d{2}$/.test(input.month)||!/^\d{4}-\d{2}-\d{2}$/.test(input.day)||!input.day.startsWith(input.month+'-')||
    !Number.isSafeInteger(input.amount)||input.amount<=0||![input.monthlyLimit,input.dailyLimit].every(n=>Number.isSafeInteger(n)&&n>=0))
    throw AppError.badRequest('Studio budget parameters are invalid.');
}

async function reservePeriod(receipt:CallReceipt,period:string,limit:number,label:string) {
  const collection=budgets(),key=receipt.projectId+':'+period,path=holdPath(receipt);
  try { await collection.updateOne({_id:key},{$setOnInsert:{reservedMicros:0}},{upsert:true}); }
  catch(error) { if(!duplicate(error))throw error; }
  const reserved=await collection.updateOne({_id:key,[path]:{$exists:false},reservedMicros:{$lte:limit-receipt.reservedMicros}},{$inc:{reservedMicros:receipt.reservedMicros},$set:{[path]:receipt.reservedMicros}});
  if(reserved.modifiedCount)return;
  const existing=(await collection.findOne({_id:key}))?.studioHolds?.[holdKey(receipt)];
  if(existing===receipt.reservedMicros)return; // Same identity has already reserved this period.
  if(existing!==undefined)throw AppError.conflict('Studio budget hold identity changed.');
  throw AppError.conflict(`${label} generation budget reached. Uncertain calls retain their reservation.`);
}

/** Caller owns the persisted preparing phase. No provider may be invoked until this returns. */
/** The day a paid call counts against. Every cap uses Indian time, so a day or a month never has two budgets. */
export const budgetDay=(now=Date.now())=>new Date(now+330*60000).toISOString().slice(0,10);
export async function prepareStudioCall(input:StudioCallInput):Promise<CallReceipt> {
  validate(input);
  let receipt:StudioReceipt={_id:receiptId(input.jobId),jobId:input.jobId,projectId:input.projectId,attempt:0,phase:'generation',model:input.model,month:input.month,day:input.day,reservedMicros:input.amount,state:'reserved',createdAt:new Date().toISOString(),studioBudget:true};
  // Receipt first: every possible hold has durable identity even if the worker dies next.
  try { await receipts().insertOne(receipt); }
  catch(error) {
    if(!duplicate(error))throw error;
    const existing=await receipts().findOne({_id:receipt._id});
    if(!existing||!existing.studioBudget||existing.projectId!==input.projectId||existing.jobId!==input.jobId||existing.model!==input.model||existing.month!==input.month||existing.day!==input.day||existing.reservedMicros!==input.amount)
      throw AppError.conflict('Studio reservation identity was reused with different parameters.');
    if(existing.state!=='reserved'||existing.studioReleasePending)throw reconcile();
    receipt=existing;
  }
  try {
    await reservePeriod(receipt,input.month,input.monthlyLimit,'Monthly');
    await reservePeriod(receipt,input.day,input.dailyLimit,'Daily');
    return receipt;
  } catch(error) {
    // Definitely unsent. Atomic per-period marker removal never refunds another job.
    await releaseUnsentStudioCall(input.jobId);
    throw error;
  }
}

async function releasePeriod(receipt:CallReceipt,period:string) {
  const key=receipt.projectId+':'+period,path=holdPath(receipt),amount=receipt.reservedMicros;
  const result=await budgets().updateOne({_id:key,[path]:amount,reservedMicros:{$gte:amount}},{$inc:{reservedMicros:-amount},$unset:{[path]:''}});
  if(result.modifiedCount)return;
  // Missing marker means this period was never reserved or a previous release already finished it.
  if((await budgets().findOne({_id:key}))?.studioHolds?.[holdKey(receipt)]!==undefined)throw reconcile();
}

/** Only call for a persisted, definitely-unsent preparing phase (or a proven pre-send rejection). */
export async function releaseUnsentStudioCall(jobId:string):Promise<void> {
  let receipt=await receipts().findOne({_id:receiptId(jobId)});
  if(!receipt)return;
  if(!receipt.studioBudget)throw reconcile();
  if(receipt.state==='settled'&&receipt.studioReleased)return;
  if(receipt.state==='reserved') {
    await receipts().updateOne({_id:receipt._id,state:'reserved'},{$set:{state:'settling',studioReleasePending:true,costMicros:0,usage:{notSent:true}}});
    receipt=await receipts().findOne({_id:receipt._id});
  }
  if(receipt?.state==='settled'&&receipt.studioReleased)return;
  // An interrupted *paid* settlement cannot be retried or refunded by this path.
  if(!receipt||receipt.state!=='settling'||!receipt.studioReleasePending)throw reconcile();
  await releasePeriod(receipt,receipt.month);
  if(receipt.day)await releasePeriod(receipt,receipt.day);
  await receipts().updateOne({_id:receipt._id,state:'settling',studioReleasePending:true},{$set:{state:'settled',studioReleased:true,costMicros:0,usage:{notSent:true},settledAt:new Date().toISOString()},$unset:{studioReleasePending:''}});
}

/** Ambiguous/partial paid settlements retain markers and require explicit reconciliation. */
export async function settleStudioCall(receipt:CallReceipt,costMicros:number,usage:unknown):Promise<void> {
  const stored=await receipts().findOne({_id:receipt._id});
  if(!stored?.studioBudget||stored.state!=='reserved'||stored.studioReleasePending)throw reconcile();
  // Use persisted identity, never caller-supplied totals or period names.
  for(const period of [stored.month,...(stored.day?[stored.day]:[])]) {
    const marker=(await budgets().findOne({_id:stored.projectId+':'+period}))?.studioHolds?.[holdKey(stored)];
    if(marker!==stored.reservedMicros)throw reconcile();
  }
  await settleCall(stored,costMicros,usage);
  for(const period of [stored.month,...(stored.day?[stored.day]:[])])
    await budgets().updateOne({_id:stored.projectId+':'+period,[holdPath(stored)]:stored.reservedMicros},{$unset:{[holdPath(stored)]:''}});
}
