import type {Item, ItemSummary, Variant} from './api';
export type CreativeStage = 'brief' | 'script' | 'design' | 'review' | 'publish';
export function creativeStageFacts(item:Pick<Item,'brief'|'format'>|null, variant?:Pick<Variant,'script'|'caption'|'assets'|'status'|'publications'>):Record<CreativeStage,string>{
  const count=variant?.assets.length??0, publications=variant?.publications.length??0;
  return {
    brief:item?(item.brief.trim()?'Brief saved':'Add direction'):'Save your brief',
    script:variant?.script?.trim()?'Script saved':item?.format==='carousel'?(variant?.caption.trim()?'Caption saved':'Add caption'):'Add script',
    design:count?`${count} file${count===1?'':'s'} attached`:item?.format==='text'?'Text creative':'No files yet',
    review:variant?.status==='in_review'?'Awaiting approval':variant?.status==='changes_requested'?'Changes requested':['approved','published'].includes(variant?.status??'')?'Approved':'Not submitted',
    publish:variant?.status==='published'?'Published':publications?`${publications} past publication${publications===1?'':'s'}`:variant?.status==='approved'?'Approved':'Needs approval',
  };
}
export function productionStageCounts(items:Pick<ItemSummary,'archived'|'variants'>[]){
 const counts={brief:0,production:0,review:0,approved:0,published:0};
 for(const item of items){if(item.archived)continue;if(!item.variants.length)counts.brief++;
  for(const variant of item.variants){if(variant.status==='in_review')counts.review++;else if(variant.status==='approved')counts.approved++;else if(variant.status==='published')counts.published++;else counts.production++;}
 }return counts;
}

export function matchesProductionStage(view:string,stage:CreativeStage|null,item:Pick<ItemSummary,'variants'>,variant?:Pick<Variant,'status'>){
 if(view!=='production'||!stage)return true;
 if(stage==='brief')return !item.variants.length;
 if(stage==='review')return variant?.status==='in_review';
 if(stage==='publish')return variant?.status==='approved';
 return !!variant&&['idea','ready','in_production','changes_requested'].includes(variant.status);
}

// Open the work that matches the saved channel status, without implying completion.
export function initialCreativeStage(status?: Variant['status'], draft?: Pick<Variant, 'script' | 'caption' | 'assets'>, format?: string): CreativeStage {
  if (status === 'in_review' || status === 'changes_requested') return 'review';
  if (status === 'approved' || status === 'published') return 'publish';
  if (!status) return 'brief';
  // A carousel's words are on its slides, so a missing script is not unfinished work once it has a caption or its slides.
  if (!draft?.script?.trim() && !(format === 'carousel' && (draft?.caption.trim() || draft?.assets.length))) return 'script';
  return draft.assets.length || format === 'text' ? 'review' : 'design';
}

/**
 * The change a reviewer asked for that has not been answered yet: the last one on this platform with no submission or
 * approval after it. It outlives the first edit, which moves the post back to production before the work is done.
 */
export function openChangeRequest(history:Pick<Item,'history'>['history'],channel:string){
  const last=[...history].reverse().find(entry=>entry.channel===channel&&['submit','approve','changes','publish'].includes(entry.action));
  return last?.action==='changes'&&last.reason?.trim()?{reason:last.reason.trim(),actor:last.actor}:undefined;
}

/**
 * Whether the slides were changed after this platform's files were last saved, so the images on it show an older version.
 * A save that kept the files says "Same files" in the history (content.routes.ts) and does not count.
 */
export function slidesNewerThanPost(history:Pick<Item,'history'>['history'],channel:string){
  const last=[...history].reverse().find(entry=>(entry.action==='edit_variant'&&entry.channel===channel&&entry.reason!=='Same files')||/^studio_(?:edit|restore|apply_|figma_import|canva_import)/.test(entry.action));
  return !!last&&last.action!=='edit_variant';
}

const statedFigure=/\d+(?:[.,]\d+)?\s?%|[$₹€£]\s?\d|\b\d+(?:\.\d+)?\s?(?:million|billion|crore|lakh)\b/i;
/** What a reviewer would have to ask for, said before a post is sent and again while it is reviewed. None of it blocks the post. */
export function reviewGaps(item:Pick<Item,'brief'>, variant:Pick<Variant,'caption'|'script'|'sourceUrl'>, staleSlides=false):{id:'slides'|'caption'|'source';text:string}[]{
  const gaps:{id:'slides'|'caption'|'source';text:string}[]=[];
  if(staleSlides)gaps.push({id:'slides',text:'The slides were changed after these images were made. Use Prepare for review in Design to put the new ones on the post.'});
  if(!variant.caption.trim())gaps.push({id:'caption',text:'There is no caption yet.'});
  if(!variant.sourceUrl.trim()&&statedFigure.test([item.brief,variant.script??'',variant.caption].join('\n')))gaps.push({id:'source',text:'This post uses figures but has no source link, so nobody can check them.'});
  return gaps;
}

export const discardCreativeEdits = 'Discard your unsaved edits? Saved drafts and uploaded files will be retained.';

export function losesCreativeDraft(change:{kind:'platform'|'format';from:string;to:string|undefined}, dirty:Record<string,boolean>):boolean {
  if(change.to===undefined||change.from===change.to)return false;
  return change.kind==='platform'?!!(dirty.reel||dirty.handoff):change.from==='reel'&&!!dirty.reel;
}

/** Busy work cannot be discarded; callers identify only the drafts a transition removes. */
export function allowCreativeTransition(busy:boolean, dirty:boolean, confirm:(message:string)=>boolean, prompt=discardCreativeEdits):boolean {
  return !busy && (!dirty || confirm(prompt));
}
