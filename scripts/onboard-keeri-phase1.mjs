// Run from the release checkout with the API environment loaded. Default: read-only.
import mongoose from '../backend/node_modules/mongoose/index.js';
import {readFile,writeFile} from 'node:fs/promises';
import {signAccessToken} from '../backend/dist/middleware/auth.js';
import {AdminUser} from '../backend/dist/modules/auth/admin.model.js';
import {Project} from '../backend/dist/modules/business/business.model.js';
const apply=process.argv.includes('--apply');
const plan=JSON.parse(await readFile(new URL('../docs/platform/onboarding/keeri-phase1.json',import.meta.url),'utf8'));
await mongoose.connect(process.env.MONGODB_URI,{dbName:process.env.MONGODB_DB});
try{
 const owner=await AdminUser.findOne({email:'aditya@maplestudios.ai',role:'owner',active:true});if(!owner)throw Error('Confirmed active owner missing.');
 const matches=await Project.find({$or:[{title:/keeri|kili/i},{'repositories.url':/keeri-platform/i}]});if(matches.length>1)throw Error('Multiple candidate projects; reconcile before import.');
 const existing=matches[0];if(existing&&existing.kind!=='internal')throw Error('Existing candidate is not internal; review before changing it.');
 console.log(JSON.stringify({mode:apply?'apply':'dry-run',existingProject:existing?{id:existing.id,title:existing.title}:null,phase1Groups:8,phase1Tasks:plan.groups.slice(0,8).reduce((n,g)=>n+g.tasks.length,0),futureTasks:plan.groups[8].tasks.length}));
 if(apply){
  const token=signAccessToken({sub:owner.id,email:owner.email,role:owner.role,ver:owner.tokenVersion});
  const base=(process.env.ONBOARD_API_ORIGIN||'http://127.0.0.1:4006')+'/api/v1/business';
  async function api(path,method='GET',body){const r=await fetch(base+path,{method,headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok)throw Error(`${method} ${path}: ${r.status} ${d.error||'failed'} ${JSON.stringify(d.details||[])}`);return d;}
  let project;
  if(existing){const repositories=[...existing.repositories.filter(r=>r.url!==plan.project.repositories[0].url),plan.project.repositories[0]];project=(await api('/projects/'+existing.id,'PATCH',{revision:existing.revision,title:plan.project.title,scope:plan.project.scope,repositories})).item;}
  else project=(await api('/projects','POST',plan.project)).item;
  const root='/projects/'+project.id;
  async function all(kind){const rows=[];let page=1;while(true){const d=await api(root+'/'+kind+'?limit=100&page='+page);rows.push(...d.items);if(page>=d.meta.pages)break;page++;}return rows;}
  const milestones=await all('milestones'),tasks=await all('tasks');let createdMilestones=0,createdTasks=0;
  for(const group of plan.groups){
   const candidates=milestones.filter(x=>x.title===group.title);if(candidates.length>1)throw Error('Duplicate milestone '+group.title);
   let milestone=candidates[0];if(!milestone){milestone=(await api(root+'/milestones','POST',{title:group.title,description:group.description,dueDate:'',status:'planned'})).item;milestones.push(milestone);createdMilestones++;}
   for(const [title,description]of group.tasks){const matches=tasks.filter(t=>t.title===title);if(matches.length>1)throw Error('Duplicate task '+title);if(matches.length)continue;const task=(await api(root+'/tasks','POST',{title,description,milestoneId:milestone.id,assigneeId:'',dueDate:'',priority:'normal'})).item;tasks.push(task);createdTasks++;}
  }
  const actual=await api(root),finalTasks=await all('tasks'),finalMilestones=await all('milestones');
  const receipt={projectId:project.id,title:actual.item.title,kind:actual.item.kind,status:actual.item.status,url:'https://maplestudios.ai/admin/projects/'+project.id,milestones:finalMilestones.length,tasks:finalTasks.length,createdMilestones,createdTasks,assignedTasks:finalTasks.filter(t=>t.assigneeId).length,datedTasks:finalTasks.filter(t=>t.dueDate).length,verifiedAt:new Date()};
  await writeFile('/home/deploy/private/employee-onboarding-20261201/keeri-onboarding-result.json',JSON.stringify(receipt,null,2),{mode:0o600});console.log(JSON.stringify(receipt));
 }
}finally{await mongoose.disconnect();}
