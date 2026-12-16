import {Router} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {params} from './studio.js';
import {id,revision,channel} from './workflow.js';
import {readReel,reelWire,saveReel,saveReelRecord,saveReelClipPlan,importReelCues,requestStills,decideStills,attachFinalMp4,stillsStatus} from './reel.js';
import {reelClipsWire,reelClipsEstimate,queueReelClips,chooseReelClip,resolveReelClip} from './reel-clips.js';
import {reelEditWire,saveReelEdit,queueReelRender,addReelTrack,confirmReelTrackRights,findReelTrackBeats,checkFinalVideo} from './reel-edit.js';
import {mountReelTeam} from './reel-director.routes.js';
import {reelStillsWire,reelStillsEstimate,queueReelStills,reconcileReelStill,composeReelStrip} from './reel-stills.js';
import {draftReel,reelScenesSchema,reelBeatsSchema,reelAssetsSchema,reelCuesSchema,reelStyleNotesSchema,cueCsvSchema,reelProductionPackage} from './reel-schema.js';
export const reelRoutes=Router();
const path='/projects/:projectId/items/:itemId/reel/:channel';
reelRoutes.get(path,async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.set('Cache-Control','private, no-store').json(await reelWire(req,await readReel(req,p.projectId,p.itemId,c),c));});
reelRoutes.put(path,async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision,scenes:reelScenesSchema,beats:reelBeatsSchema.optional()}).strict().parse(req.body);res.json(await saveReel(req,p.projectId,p.itemId,c,input.revision,{scenes:input.scenes,beats:input.beats}));});
reelRoutes.post(path+'/restore',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision,restoreRevision:revision}).strict().parse(req.body);res.json(await saveReel(req,p.projectId,p.itemId,c,input.revision,{restoreRevision:input.restoreRevision}));});
reelRoutes.post(path+'/draft',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision}).strict().parse(req.body),item=await readReel(req,p.projectId,p.itemId,c,'update');if(item.revision!==input.revision)throw AppError.conflict('This script changed. Reload before creating scenes.');res.json({revision:item.revision,scenes:draftReel(item.variants.find(v=>v.channel===c)!.script)});});
reelRoutes.get(path+'/export',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),item=await readReel(req,p.projectId,p.itemId,c,'download'),reel=item.reels?.[c];res.set('Cache-Control','private, no-store').json(reelProductionPackage({itemId:p.itemId,channel:c,title:item.title,revision:item.revision,scenes:reel?.scenes??[],beats:reel?.beats,assets:reel?.assets,cues:reel?.cues,styleNotes:reel?.styleNotes,stills:stillsStatus(reel)}));});
// The production record beside the storyboard: asset register, sound cues and house-style notes.
reelRoutes.put(path+'/record',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision,assets:reelAssetsSchema.optional(),cues:reelCuesSchema.optional(),styleNotes:reelStyleNotesSchema.optional()}).strict().refine(v=>v.assets!==undefined||v.cues!==undefined||v.styleNotes!==undefined,'Send the part of the record to save.').parse(req.body);res.json(await saveReelRecord(req,p.projectId,p.itemId,c,input.revision,input));});
reelRoutes.post(path+'/cues/import',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision,csv:cueCsvSchema}).strict().parse(req.body);res.json(await importReelCues(req,p.projectId,p.itemId,c,input.revision,input.csv));});
// Stills review: a maker sends one strip per round; a reviewer approves it or returns it with notes.
reelRoutes.post(path+'/stills',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision,assetId:id}).strict().parse(req.body);res.status(201).json(await requestStills(req,p.projectId,p.itemId,c,input.revision,input.assetId));});
reelRoutes.post(path+'/stills/:decision',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),decision=z.enum(['approve','return']).parse(req.params.decision),input=z.object({revision,round:z.number().int().min(1).max(50),notes:z.string().trim().min(1).max(2000).optional()}).strict().parse(req.body);res.json(await decideStills(req,p.projectId,p.itemId,c,input.revision,{round:input.round,decision,notes:input.notes}));});
reelRoutes.post(path+'/final',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision,assetId:id,acknowledgeUnapprovedStills:z.boolean().optional()}).strict().parse(req.body);
 // A draft that still has a computer's voice or a stand-in clip in it is never put on a post.
 await readReel(req,p.projectId,p.itemId,c,'update');await checkFinalVideo(p.projectId,p.itemId,input.assetId);
 res.json(await attachFinalMp4(req,p.projectId,p.itemId,c,input.revision,input));});
// Stills generated from the storyboard: one image per scene. Reading follows the reel. Estimating and generating are for the same people
// as a carousel generation (generation.run in the one project generation is allowed for, and the right to change the item and add images
// to it). Recording what an unknown request was charged is owner-only. Composing the strip needs the right to change the item and add images.
const generated=path+'/generated-stills';
const listed=(value:unknown)=>typeof value==='string'&&value?value.split(','):Array.isArray(value)?value.map(String):undefined;
reelRoutes.get(generated,async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.set('Cache-Control','private, no-store').json(await reelStillsWire(req,p.projectId,p.itemId,c));});
reelRoutes.get(generated+'/estimate',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),q=z.object({sceneIds:z.unknown().optional(),imageQuality:z.string().optional(),characterId:z.string().optional(),productAssetIds:z.unknown().optional(),anchor:z.enum(['true','false']).optional(),acknowledgeStrip:z.enum(['true','false']).optional()}).strict().parse(req.query),sceneIds=listed(q.sceneIds),productAssetIds=listed(q.productAssetIds);
 res.set('Cache-Control','private, no-store').json(await reelStillsEstimate(req,p.projectId,p.itemId,c,{...(sceneIds?{sceneIds}:{}),...(q.imageQuality?{imageQuality:q.imageQuality}:{}),...(q.characterId?{characterId:q.characterId}:{}),...(productAssetIds?{productAssetIds}:{}),...(q.anchor?{anchor:q.anchor==='true'}:{}),...(q.acknowledgeStrip?{acknowledgeStrip:q.acknowledgeStrip==='true'}:{})}));});
reelRoutes.post(generated+'/runs',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),run=await queueReelStills(req,p.projectId,p.itemId,c,req.body);res.status(202).json({run:{id:run._id,state:run.state}});});
reelRoutes.post(generated+'/reconcile',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.json({run:await reconcileReelStill(req,p.projectId,p.itemId,c,req.body)});});
reelRoutes.post(generated+'/strip',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);z.object({}).strict().parse(req.body??{});res.status(201).json(await composeReelStrip(req,p.projectId,p.itemId,c));});
// Clips generated from the storyboard and its clip plan, each with the key of the person who confirmed the run. Reading follows the reel.
// Estimating and generating are for the same people as a run of stills, and need that person's own video connection. The plan and the
// choice of a take need the right to change the item. Looking again at a request, or closing it, is for the person whose key sent it.
const clips=path+'/clips';
const flag=z.enum(['true','false']).optional();
reelRoutes.get(clips,async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.set('Cache-Control','private, no-store').json(await reelClipsWire(req,p.projectId,p.itemId,c));});
reelRoutes.put(clips+'/plan',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),input=z.object({revision,plan:z.unknown()}).strict().parse(req.body);res.json(await saveReelClipPlan(req,p.projectId,p.itemId,c,input.revision,input.plan));});
reelRoutes.get(clips+'/estimate',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),q=z.object({sceneIds:z.unknown().optional(),characterId:z.string().optional(),productAssetIds:z.unknown().optional(),useStills:flag,unreviewedStills:flag,transcript:flag}).strict().parse(req.query),sceneIds=listed(q.sceneIds),productAssetIds=listed(q.productAssetIds);
 res.set('Cache-Control','private, no-store').json(await reelClipsEstimate(req,p.projectId,p.itemId,c,{...(sceneIds?{sceneIds}:{}),...(q.characterId?{characterId:q.characterId}:{}),...(productAssetIds?{productAssetIds}:{}),...(q.useStills?{useStills:q.useStills==='true'}:{}),...(q.unreviewedStills?{unreviewedStills:q.unreviewedStills==='true'}:{}),...(q.transcript?{transcript:q.transcript==='true'}:{})}));});
reelRoutes.post(clips+'/runs',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),run=await queueReelClips(req,p.projectId,p.itemId,c,req.body);res.status(202).json({run:{id:run._id,state:run.state}});});
reelRoutes.post(clips+'/choose',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.json(await chooseReelClip(req,p.projectId,p.itemId,c,req.body));});
reelRoutes.post(clips+'/resolve',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.json(await resolveReelClip(req,p.projectId,p.itemId,c,req.body));});
// Putting the reel together: a saved edit of cuts, and a render of it on the server. Nothing here is sent to a provider or costs anything.
// Reading follows the reel; saving the edit needs the right to change the item; rendering also needs the right to add files to it.
const edit=path+'/edit';
reelRoutes.get(edit,async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.set('Cache-Control','private, no-store').json(await reelEditWire(req,p.projectId,p.itemId,c));});
reelRoutes.put(edit,async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.json(await saveReelEdit(req,p.projectId,p.itemId,c,req.body));});
reelRoutes.post(edit+'/renders',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel),render=await queueReelRender(req,p.projectId,p.itemId,c,req.body);res.status(202).json({render:{id:render._id,state:render.state}});});
// A sound track for the edit: an MP3 or M4A already uploaded to the item is added by name, a person records that they may use it, and its
// beat can be found on the server. The file itself arrives through the item's ordinary upload, with the same permission and quota.
reelRoutes.post(edit+'/tracks',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.status(201).json(await addReelTrack(req,p.projectId,p.itemId,c,req.body));});
reelRoutes.post(edit+'/tracks/rights',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.json(await confirmReelTrackRights(req,p.projectId,p.itemId,c,req.body));});
reelRoutes.post(edit+'/tracks/beats',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.json(await findReelTrackBeats(req,p.projectId,p.itemId,c,req.body));});
mountReelTeam(reelRoutes);
