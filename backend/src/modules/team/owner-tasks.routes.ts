import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { assertOwner } from '../access/mutations.js';
import { AdminUser } from '../auth/admin.model.js';
import { Project } from '../business/business.model.js';
import { Work, taskFields, taskRows } from '../business/work.routes.js';
import { projectMembershipFilter, projectMemberships } from '../business/business.access.js';
import { can, scopeFilter } from '../access/policy.js';
import { AppError } from '../../lib/AppError.js';
import { Employee } from './team.model.js';
import { reviewInbox } from './self.routes.js';
import { requireOnboarding } from '../business/onboarding.js';

const id = z.string().regex(/^[a-f0-9]{24}$/i);
const query = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  projectId: id.optional(),
  assigneeId: z.union([id,z.literal('unassigned')]).optional(),
  status: z.enum(['all','open','backlog','ready','in-progress','blocked','in-review','done']).default('all'),
  q: z.string().trim().max(200).default(''),
}).strict();

export const ownerTasksRoutes = Router();
/**
 * One person's work across their projects: what they are doing, and what waits for their decision. The same scopes as
 * /team/self, which needs an employee record; an Owner may not have one, so this does not.
 */
ownerTasksRoutes.get('/work', authenticate, async (req,res) => {
  res.set('Cache-Control','no-store');
  if (req.admin?.legacy) throw AppError.forbidden('Use your individual account.');
  const me = req.admin!.id, owner = req.admin!.role === 'owner';
  const working = owner || !!await Employee.exists({email:req.admin!.email,status:'active'});
  const projects = working ? await Project.find({$and:[owner ? {} : projectMembershipFilter(me),await scopeFilter(req,'projects','read',{project:'_id'})],deleted:{$ne:true},status:{$ne:'archived'}}).sort({title:1,_id:1}) : [];
  const ids = projects.map(p=>p.id as string);
  const recent = new Date(Date.now()-14*86_400_000);
  const [mine,reviews] = await Promise.all([
    Work.find({$and:[await scopeFilter(req,'tasks','read',{project:'projectId',owner:'assigneeId'}),{$or:[{status:{$ne:'done'}},{updatedAt:{$gt:recent}}]}],projectId:{$in:ids},kind:'tasks',deleted:{$ne:true},archived:{$ne:true},assigneeId:me}).select(taskFields).sort({dueDate:1,_id:1}).limit(300),
    reviewInbox(req,ids),
  ]);
  const people = await AdminUser.find({_id:{$in:[...mine,...reviews].flatMap(t=>[t.assigneeId,t.reviewerId]).filter((v):v is string=>!!v && /^[a-f0-9]{24}$/i.test(v))}}).select('name');
  res.json({
    tasks:await taskRows(req,mine), reviews:await taskRows(req,reviews),
    // A person can give themselves a task only where they contribute.
    projects:await Promise.all(projects.map(async p=>({id:p.id,title:p.title,status:p.status,canAdd:!['archived','completed'].includes(p.status) && projectMemberships(p).some(m=>m.userId===me && m.role!=='viewer') && await can(req,'tasks','create',{projectId:p.id})}))),
    people:people.map(p=>({id:p.id,name:p.name})),
  });
});
ownerTasksRoutes.get('/tasks', authenticate, async (req,res) => {
  await assertOwner(req);
  requireOnboarding();
  res.set('Cache-Control','no-store');
  const input = query.parse(req.query);
  const projects = await Project.find({deleted:{$ne:true}}).select('title status').sort({title:1,_id:1});
  const people = await AdminUser.find().select('name').sort({name:1,_id:1});
  const filter = {
    kind:'tasks', deleted:{$ne:true},
    projectId:{$in:projects.filter(p=>!input.projectId || p.id===input.projectId).map(p=>p.id)},
    ...(input.assigneeId==='unassigned' ? {$or:[{assigneeId:''},{assigneeId:null},{assigneeId:{$exists:false}}]} : input.assigneeId ? {assigneeId:input.assigneeId} : {}),
    ...(input.status==='all' ? {} : {status:input.status==='open'?{$ne:'done'}:input.status}),
    ...(input.q ? {title:{$regex:input.q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'}} : {}),
  };
  const [items,total] = await Promise.all([
    Work.find(filter).select(taskFields).sort({dueDate:1,_id:1}).skip((input.page-1)*input.limit).limit(input.limit),
    Work.countDocuments(filter),
  ]);
  res.json({items:await taskRows(req,items),projects:projects.map(p=>({id:p.id,title:p.title,status:p.status})),people:people.map(p=>({id:p.id,name:p.name})),meta:{page:input.page,limit:input.limit,total,pages:Math.max(1,Math.ceil(total/input.limit))}});
});
