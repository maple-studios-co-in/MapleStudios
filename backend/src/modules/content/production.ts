import { Work } from "../business/work.routes.js";
import type { Item } from "./workflow.js";
export async function syncProductionTask(item:Item) {
  if(!item.productionTaskId)return;
  const states=item.variants.map(v=>v.status);
  const status=states.every(s=>["approved","published"].includes(s))?"done":states.some(s=>s==="in_review")?"in-review":"in-progress";
  const title=`${item.variants.map(v=>v.channel).join(" / ")} ${item.format}: ${item.title}`.slice(0,200);
  await Work.updateOne({_id:item.productionTaskId,projectId:item.projectId,$and:[{$or:[{contentRevision:{$exists:false}},{contentRevision:{$lt:item.revision}}]},{$or:[{status:{$ne:status}},{assigneeId:{$ne:item.ownerId??""}},{contentRevision:{$ne:item.revision}}]}]},{$set:{status,title,assigneeId:item.ownerId??"",contentRevision:item.revision},$inc:{revision:1},$push:{history:{action:"content_status",actor:"content-workflow",at:new Date(),status}}});
}
