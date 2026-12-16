import { can, assertPermission, scopeFilter } from "../access/policy.js";
import express,{Router,type Request,type Response} from 'express';
import {authenticate} from '../../middleware/auth.js';
import {AppError} from '../../lib/AppError.js';
import {Employee} from './team.model.js';
import {TeamOffer} from './offers.model.js';
import {offerId,offerUploadInput,checklistKeys} from './offers.schema.js';
import {downloadOffer,uploadSignedOffer} from './offers.service.js';
import {MAX_SIGNED_PDF_BYTES} from './offers.pdf.js';
import {Project,Deliverable} from '../business/business.model.js';
import {Work,canReviewTask} from '../business/work.routes.js';
import {directReportAccounts} from './reporting.js';
import {projectMembershipFilter} from '../business/business.access.js';
export const selfRoutes=Router();
selfRoutes.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();},authenticate);
async function employeeFor(req:Request){
 if(req.admin?.legacy)throw AppError.forbidden('Use your individual account.');
 const employee=await Employee.findOne({email:req.admin!.email,status:{$ne:'inactive'}});
 if(!employee)throw AppError.forbidden('Your employee profile is unavailable. Contact your administrator.');
 return employee;
}
const visibleStatuses=['approved','sent','accepted'];
async function ownedOffer(req:Request){
 const employee=await employeeFor(req);
 const offer=await TeamOffer.findOne({_id:offerId.parse(req.params.id),employeeId:employee.id,status:{$in:visibleStatuses}});
 if(!offer)throw AppError.notFound('Document not found.');
 await assertPermission(req,"offers","read",{employeeId:employee.id});
 await assertPermission(req,"offers",req.method==="GET"?"download":"upload",{employeeId:employee.id});
 return offer;
}
/**
 * Work sent to this person, and work from the people who report straight to them when nobody else was chosen.
 * Each row is checked again, so a lost permission empties the list at once.
 */
export async function reviewInbox(req:Request,projectIds:string[]){
 const reports=await directReportAccounts(req.admin!.email);
 const rows=await Work.find({$and:[await scopeFilter(req,"tasks","read",{project:"projectId",owner:["assigneeId","reviewerId"]}),{$or:[{reviewerId:req.admin!.id},{assigneeId:{$in:reports},reviewerId:{$in:['',null]}}]}],projectId:{$in:projectIds},deleted:{$ne:true},archived:{$ne:true},kind:'tasks',assigneeId:{$ne:req.admin!.id},status:'in-review'}).select('-history').sort({updatedAt:1}).limit(200);
 return (await Promise.all(rows.map(async t=>await canReviewTask(req,t)?t:null))).filter(t=>t!==null);
}
selfRoutes.get('/',async(req,res)=>{
 const employee=await employeeFor(req);
 const offers=await TeamOffer.find({$and:[{employeeId:employee.id,status:{$in:visibleStatuses}},await scopeFilter(req,"offers","read",{employee:"employeeId"})]}).sort({createdAt:-1});
 const projects=employee.status==='active'?await Project.find({$and:[projectMembershipFilter(req.admin!.id),await scopeFilter(req,"projects","read",{project:"_id"})],deleted:{$ne:true},status:{$ne:'archived'}}).select('title status'):[];
 const deliverables=await Deliverable.find({...await scopeFilter(req,"deliverables","read",{project:"projectId",owner:"assigneeId"}),projectId:{$in:projects.map(p=>p.id)},assigneeId:req.admin!.id}).select('title status dueDate projectId').sort({dueDate:1}).limit(200);
 const tasks=await Work.find({...await scopeFilter(req,"tasks","read",{project:"projectId",owner:"assigneeId"}),projectId:{$in:projects.map(p=>p.id)},deleted:{$ne:true},kind:'tasks',assigneeId:req.admin!.id}).sort({dueDate:1,createdAt:-1}).limit(200);
 const reviews=await reviewInbox(req,projects.map(p=>p.id));
 const projectChoices=await Promise.all(projects.map(async p=>({id:p.id,title:p.title,status:p.status,tasksCreate:!['archived','completed'].includes(p.status)&&await can(req,'tasks','create',{projectId:p.id})})));
 const taskWire=(t:InstanceType<typeof Work>)=>({id:t.id,title:t.title,status:t.status,dueDate:t.dueDate,projectId:t.projectId,priority:t.priority,reviewerId:t.reviewerId});
 const offerCapabilities={download:await can(req,"offers","download",{employeeId:employee.id}),upload:await can(req,"offers","upload",{employeeId:employee.id})};
 res.json({employee:{id:employee.id,name:employee.name,email:employee.email,title:employee.title,...(await can(req,"contracts","read",{employeeId:employee.id})?{contractStart:employee.contractStart}:{}),status:employee.status},projects:projectChoices,deliverables:deliverables.map(d=>({id:d.id,title:d.title,status:d.status,dueDate:d.dueDate,projectId:d.projectId})),tasks:tasks.map(taskWire),reviews:reviews.map(taskWire),offers:offers.map(o=>({capabilities:offerCapabilities,id:o.id,reference:o.reference,title:o.terms.title,status:o.status,revision:o.revision,hasIssued:!!o.issued,hasReturned:!!o.signed,acceptedAt:o.acceptedAt??null,startDate:o.terms.startDate,endDate:o.terms.endDate,monthlyPaise:o.terms.monthlyPaise,checklist:[{key:'offerAcceptance',done:o.status==='accepted'},...checklistKeys.map(key=>({key,done:o.checklist[key]?.done===true}))]}))});
});
function sendPdf(res:Response,file:{pdf:Buffer;filename:string}){
 res.set({'Cache-Control':'no-store','Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${file.filename}"`,'Content-Length':String(file.pdf.length),'Content-Security-Policy':"default-src 'none'; sandbox; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'}).end(file.pdf);
}
selfRoutes.get('/offers/:id/:file',async(req,res)=>{
 if(!['pdf','signed'].includes(String(req.params.file)))throw AppError.notFound();
 const offer=await ownedOffer(req);
 const file=await downloadOffer(offer.id,req.params.file==='signed'?'signed':'generated');await ownedOffer(req);sendPdf(res,file);
});
selfRoutes.put('/offers/:id/signed',async(req,_res,next)=>{await ownedOffer(req);next();},(req,res,next)=>{
 if(req.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/pdf')return next(new AppError(415,'UNSUPPORTED_MEDIA_TYPE','Use a PDF file.'));
 express.raw({type:'application/pdf',inflate:false,limit:MAX_SIGNED_PDF_BYTES})(req,res,(error?:{type?:string})=>next(error?.type==='entity.too.large'?new AppError(413,'PAYLOAD_TOO_LARGE','The signed PDF exceeds 2 MiB.'):error));
},async(req,res)=>{
 const offer=await ownedOffer(req);const {revision}=offerUploadInput.parse(req.query);
 await uploadSignedOffer(offer.id,revision,req.body,req.admin!.email);
 res.json({ok:true,message:'Copy uploaded for administrator review. Acceptance is still pending.'});
});
