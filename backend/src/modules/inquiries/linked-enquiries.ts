import type {Request} from 'express';
import {scopeFilter} from '../access/policy.js';
import {getLead} from '../leads/lead.service.js';
import {Inquiry} from './inquiry.model.js';
export async function linkedEnquiries(req:Request,leadId:string,page:number){
 const check=async()=>getLead(leadId,await scopeFilter(req,'leads','read',{owner:'ownerId'}));
 const lead=await check(),filter={leadId:String(lead._id)};
 const [rows,total]=await Promise.all([Inquiry.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*20).limit(20).lean(),Inquiry.countDocuments(filter)]);
 await check();
 return {items:rows.map(row=>({id:String(row._id),name:row.name,email:row.email,company:row.company??'',service:row.service,budget:row.budget,message:row.message,submittedAt:row.createdAt?.toISOString()??null,linkedAt:row.leadLinkedAt?.toISOString()??null,linkedBy:row.leadLinkedBy??null})),meta:{page,limit:20,total,pages:Math.max(1,Math.ceil(total/20))}};
}
