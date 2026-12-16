import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { db } from '../modules/content/storage.js';
import { calls } from '../modules/content/generation-budget.js';
import { budgetDay, prepareStudioCall, releaseUnsentStudioCall, settleStudioCall } from '../modules/content/studio-budget.js';

const input = (jobId='studio:test:one') => ({ jobId, projectId:'project', model:'test-model', month:'2026-12', day:'2026-12-03', amount:60, monthlyLimit:1000, dailyLimit:100 });
const budgets = () => db().collection<{_id:string;reservedMicros:number;studioHolds?:Record<string,number>}>('content_ai_budget');
const balance = async (period:string) => (await budgets().findOne({_id:'project:'+period}))?.reservedMicros;
const seed = async () => { await budgets().insertMany([{_id:'project:2026-12',reservedMicros:30},{_id:'project:2026-12-03',reservedMicros:30}]); };
beforeEach(async()=>{await budgets().deleteMany({});await calls().deleteMany({});});
afterEach(()=>vi.restoreAllMocks());

it('writes one receipt and reserves once across concurrent repeats of the same identity',async()=>{
  await seed();
  const receipts=await Promise.all(Array.from({length:5},()=>prepareStudioCall(input())));
  expect(new Set(receipts.map(r=>r._id)).size).toBe(1);
  expect(await calls().countDocuments()).toBe(1);
  expect(await balance('2026-12')).toBe(90); expect(await balance('2026-12-03')).toBe(90);
});

it('does not reserve any budget if receipt insertion fails',async()=>{
  const original=mongoose.mongo.Collection.prototype.insertOne;
  vi.spyOn(mongoose.mongo.Collection.prototype,'insertOne').mockImplementation(function(this:mongoose.mongo.Collection,...args:Parameters<typeof original>){
    if(this.collectionName==='content_ai_calls')return Promise.reject(new Error('receipt unavailable'));
    return original.apply(this,args);
  });
  await expect(prepareStudioCall(input())).rejects.toThrow('receipt unavailable');
  expect(await budgets().countDocuments()).toBe(0);
});

it('compensates only its own monthly hold when the daily cap rejects another job',async()=>{
  await seed(); await prepareStudioCall(input());
  await expect(prepareStudioCall(input('studio:test:two'))).rejects.toThrow(/daily/i);
  expect(await balance('2026-12')).toBe(90); expect(await balance('2026-12-03')).toBe(90);
  expect((await calls().findOne({jobId:'studio:test:two'}))?.state).toBe('settled');
  expect((await calls().findOne({jobId:'studio:test:two'}))?.costMicros).toBe(0);
  expect(Object.values((await budgets().findOne({_id:'project:2026-12'}))?.studioHolds??{})).toEqual([60]);
});

it('records an unsent zero-cost outcome without refunding a reservation that was never made',async()=>{
  await seed();
  await expect(prepareStudioCall({...input(),monthlyLimit:50})).rejects.toThrow(/monthly/i);
  await releaseUnsentStudioCall(input().jobId);
  expect(await balance('2026-12')).toBe(30); expect(await balance('2026-12-03')).toBe(30);
  expect((await calls().findOne({jobId:input().jobId}))?.costMicros).toBe(0);
});

it('releases an unsent reservation idempotently without touching another charge',async()=>{
  await seed(); await prepareStudioCall(input());
  await Promise.all(Array.from({length:4},()=>releaseUnsentStudioCall(input().jobId)));
  expect(await balance('2026-12')).toBe(30); expect(await balance('2026-12-03')).toBe(30);
  expect((await calls().findOne({jobId:input().jobId}))?.costMicros).toBe(0);
  expect(Object.keys((await budgets().findOne({_id:'project:2026-12'}))?.studioHolds??{})).toHaveLength(0);
});

it('resumes an interrupted unsent release after only the monthly hold was removed',async()=>{
  await seed(); await prepareStudioCall(input());
  const original=mongoose.mongo.Collection.prototype.updateOne;
  let interrupted=false;
  const spy=vi.spyOn(mongoose.mongo.Collection.prototype,'updateOne').mockImplementation(function(this:mongoose.mongo.Collection,...args:Parameters<typeof original>){
    if(!interrupted&&this.collectionName==='content_ai_budget'&&args[0]._id==='project:2026-12-03') {interrupted=true;return Promise.reject(new Error('daily unavailable'));}
    return original.apply(this,args);
  });
  await expect(releaseUnsentStudioCall(input().jobId)).rejects.toThrow('daily unavailable');
  spy.mockRestore();
  expect(await balance('2026-12')).toBe(30); expect(await balance('2026-12-03')).toBe(90);
  await releaseUnsentStudioCall(input().jobId);
  expect(await balance('2026-12')).toBe(30); expect(await balance('2026-12-03')).toBe(30);
  expect((await calls().findOne({jobId:input().jobId}))?.state).toBe('settled');
});

it('settles actual cost once then removes only its hold markers',async()=>{
  await seed(); const receipt=await prepareStudioCall(input());
  await settleStudioCall(receipt,12,{input_tokens:1,output_tokens:1});
  expect(await balance('2026-12')).toBe(42); expect(await balance('2026-12-03')).toBe(42);
  expect((await calls().findOne({_id:receipt._id}))?.state).toBe('settled');
  expect(Object.keys((await budgets().findOne({_id:'project:2026-12'}))?.studioHolds??{})).toHaveLength(0);
  await expect(settleStudioCall(receipt,12,{})).rejects.toThrow(/settled|reconciliation/i);
  await expect(releaseUnsentStudioCall(input().jobId)).rejects.toThrow(/sent|settled|reconciliation/i);
  expect(await balance('2026-12')).toBe(42);
});

it('retains ambiguous settlement holds and refuses to silently retry settling',async()=>{
  await seed(); const receipt=await prepareStudioCall(input());
  const original=mongoose.mongo.Collection.prototype.updateOne;
  const spy=vi.spyOn(mongoose.mongo.Collection.prototype,'updateOne').mockImplementation(function(this:mongoose.mongo.Collection,...args:Parameters<typeof original>){
    if(this.collectionName==='content_ai_budget'&&args[0]._id==='project:2026-12-03')return Promise.reject(new Error('paid settlement interrupted'));
    return original.apply(this,args);
  });
  await expect(settleStudioCall(receipt,12,{})).rejects.toThrow('paid settlement interrupted');
  spy.mockRestore();
  await expect(settleStudioCall(receipt,12,{})).rejects.toThrow(/reconciliation/i);
  await expect(releaseUnsentStudioCall(input().jobId)).rejects.toThrow(/reconciliation/i);
  expect(await balance('2026-12')).toBe(42); expect(await balance('2026-12-03')).toBe(90);
  expect(Object.values((await budgets().findOne({_id:'project:2026-12'}))?.studioHolds??{})).toEqual([60]);
});

it('rejects changed reservation identities and invalid amounts before changing balances',async()=>{
  await prepareStudioCall(input());
  await expect(prepareStudioCall({...input(),amount:70})).rejects.toThrow(/identity/i);
  await expect(prepareStudioCall({...input('bad'),amount:-1})).rejects.toThrow(/budget/i);
  expect(await balance('2026-12')).toBe(60); expect(await calls().countDocuments()).toBe(1);
});
it('counts a paid call against the Indian day, so a month never has two budgets',()=>{
  expect(budgetDay(Date.parse('2026-12-31T18:29:00Z'))).toBe('2026-12-31');
  expect(budgetDay(Date.parse('2026-12-31T18:31:00Z'))).toBe('2027-01-01');
});
