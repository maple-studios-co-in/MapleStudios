import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { assertOwner } from '../access/mutations.js';
import { AdminUser } from '../auth/admin.model.js';
import { Project } from '../business/business.model.js';
import { Work } from '../business/work.routes.js';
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
    Work.find(filter).select('title projectId assigneeId reviewerId status dueDate priority archived').sort({dueDate:1,_id:1}).skip((input.page-1)*input.limit).limit(input.limit),
    Work.countDocuments(filter),
  ]);
  res.json({items,projects:projects.map(p=>({id:p.id,title:p.title,status:p.status})),people:people.map(p=>({id:p.id,name:p.name})),meta:{page:input.page,limit:input.limit,total,pages:Math.max(1,Math.ceil(total/input.limit))}});
});
