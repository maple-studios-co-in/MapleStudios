import{db}from'./storage.js';
import{AppError}from'../../lib/AppError.js';
export type CallReceipt={_id:string;jobId:string;projectId:string;attempt:number;phase:'research'|'generation';model:string;month:string;day?:string;reservedMicros:number;state:'reserved'|'settling'|'settled';costMicros?:number;usage?:unknown;createdAt:string;settledAt?:string};
export const calls=()=>db().collection<CallReceipt>('content_ai_calls');
/** A receipt is written before network I/O. Ambiguous calls retain their full hold. */
export async function recordCall(input:Omit<CallReceipt,'_id'|'state'|'createdAt'>){const row:CallReceipt={...input,_id:input.jobId+':'+input.attempt+':'+input.phase,state:'reserved',createdAt:new Date().toISOString()};await calls().insertOne(row);return row;}
export async function settleCall(receipt:CallReceipt,costMicros:number,usage:unknown){
 if(!Number.isSafeInteger(costMicros)||costMicros<0)throw AppError.unavailable('Provider cost could not be reconciled.');
 const claim=await calls().updateOne({_id:receipt._id,state:'reserved'},{$set:{state:'settling',costMicros,usage}});if(!claim.modifiedCount)throw AppError.conflict('This API call is already settled or needs reconciliation.');
 await db().collection<{_id:string;reservedMicros:number}>('content_ai_budget').updateOne({_id:receipt.projectId+':'+receipt.month},{$inc:{reservedMicros:costMicros-receipt.reservedMicros}});
 if(receipt.day)await db().collection<{_id:string;reservedMicros:number}>('content_ai_budget').updateOne({_id:receipt.projectId+':'+receipt.day},{$inc:{reservedMicros:costMicros-receipt.reservedMicros}});
 await calls().updateOne({_id:receipt._id,state:'settling'},{$set:{state:'settled',settledAt:new Date().toISOString()}});
}

/** Sum known charges across attempts; uncertain reservations remain in the monthly budget. */
export async function callTotals(projectId:string,jobIds:string[]){
 const rows=await calls().aggregate<{_id:string;generation:number;research:number}>([
  {$match:{projectId,jobId:{$in:jobIds},costMicros:{$exists:true}}},
  {$group:{_id:'$jobId',generation:{$sum:{$cond:[{$eq:['$phase','generation']},'$costMicros',0]}},research:{$sum:{$cond:[{$eq:['$phase','research']},'$costMicros',0]}}}}
 ]).toArray();
 return new Map(rows.map(row=>[row._id,row]));
}

export async function assertRunBudget(projectId:string,jobId:string,limitMicros:number,plannedMicros:number){
 const previous=await calls().find({projectId,jobId}).toArray();
 const committed=previous.reduce((sum,call)=>sum+(call.costMicros??call.reservedMicros),0);
 if(!Number.isSafeInteger(limitMicros)||!Number.isSafeInteger(plannedMicros)||plannedMicros<0||committed+plannedMicros>limitMicros)throw AppError.conflict((committed?'What this run has already used leaves too little of the project’s limit for one AI run. Ask the project’s owner to check the limit before trying again.':'This could cost more than the project allows for one AI run. Ask the project’s owner to raise the limit in Settings.'));
}
