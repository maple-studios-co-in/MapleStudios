import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
const require=createRequire(new URL('../../backend/package.json',import.meta.url));
const {ObjectId}=require('mongoose').mongo;
const validId=value=>typeof value==='string'&&/^[a-f0-9]{24}$/.test(value);
export const studioCollections=['content_source_imports','content_studio_jobs','content_studio_settings','content_studio_admission','content_ideas','content_idea_history'];
export const studioStyleCollections=['content_studio_styles','content_studio_style_versions'];
export async function verifyStudioStyles(db){
 const profiles=db.collection('content_studio_styles'),versions=db.collection('content_studio_style_versions');
 for await(const version of versions.find()){
  if(typeof version._id!=='string'||!version._id||typeof version.styleId!=='string'||!Number.isSafeInteger(version.revision)||version.revision<1||version.profile?.id!==version.styleId||version.profile?.revision!==version.revision)throw Error('Invalid studio style revision identity');
 }
 for await(const stored of profiles.find()){
  const {_id,versionId,...profile}=stored;
  if(typeof _id!=='string'||profile.id!==_id||typeof versionId!=='string'||!versionId)throw Error('Invalid studio style profile identity');
  const immutable=await versions.findOne({_id:versionId,styleId:_id,revision:profile.revision});
  if(!immutable||!isDeepStrictEqual(profile,immutable.profile))throw Error('Missing or inconsistent immutable studio style revision');
 }
 // Unreferenced immutable candidates are legitimate: append precedes activation.
}
/** Characters, their immutable revisions and their reference sheets (candidate images generated for a character). */
export const studioCharacterCollections=['content_studio_characters','content_studio_character_versions','content_studio_character_sheets'];
const imageMimes=['image/jpeg','image/png','image/webp'];
const candidateStates=['pending','sent','stored','unsent','failed','uncertain'];
/**
 * A character's images are stored as assets whose itemId is the character's id, not a creative's. Every character must
 * match its immutable revision and sit in an existing project; every approved reference and every stored candidate must
 * be an image asset filed under that character in the same project, and a reference must be a recorded stored candidate.
 */
export async function verifyStudioCharacters(db){
 const profiles=db.collection('content_studio_characters'),versions=db.collection('content_studio_character_versions'),sheets=db.collection('content_studio_character_sheets'),assets=db.collection('content_assets');
 for await(const version of versions.find()){
  if(typeof version._id!=='string'||!version._id||!validId(version.characterId)||!validId(version.projectId)||!Number.isSafeInteger(version.revision)||version.revision<1||version.profile?.id!==version.characterId||version.profile?.projectId!==version.projectId||version.profile?.revision!==version.revision)throw Error('Invalid studio character revision identity');
 }
 const filed=async(projectId,characterId,assetId)=>validId(assetId)&&!!await assets.findOne({_id:new ObjectId(assetId),projectId,itemId:characterId,mime:{$in:imageMimes}},{projection:{_id:1}});
 for await(const stored of profiles.find()){
  const {_id,versionId,...profile}=stored;
  if(!validId(_id)||profile.id!==_id||!validId(profile.projectId)||typeof versionId!=='string'||!versionId||!['draft','approved','retired'].includes(profile.status)||!Array.isArray(profile.references)||profile.references.length>3)throw Error('Invalid studio character identity');
  if(!await db.collection('businessprojects').findOne({_id:new ObjectId(profile.projectId)},{projection:{_id:1}}))throw Error('Missing parent project for studio character');
  const immutable=await versions.findOne({_id:versionId,characterId:_id,projectId:profile.projectId,revision:profile.revision});
  if(!immutable||!isDeepStrictEqual(profile,immutable.profile))throw Error('Missing or inconsistent immutable studio character revision');
  for(const reference of profile.references){
   if(!await filed(profile.projectId,_id,reference?.assetId)||!await sheets.findOne({projectId:profile.projectId,characterId:_id,candidates:{$elemMatch:{assetId:reference.assetId,state:'stored'}}},{projection:{_id:1}}))throw Error('Invalid studio character reference image');
  }
 }
 for await(const sheet of sheets.find()){
  if(typeof sheet._id!=='string'||!validId(sheet.characterId)||!validId(sheet.projectId)||!['queued','running','generated','failed','uncertain'].includes(sheet.state)||!Array.isArray(sheet.candidates)||sheet.candidates.length<1||sheet.candidates.length>4)throw Error('Invalid studio character sheet identity');
  if(!await profiles.findOne({_id:sheet.characterId,projectId:sheet.projectId},{projection:{_id:1}}))throw Error('Missing parent character for reference sheet');
  for(const candidate of sheet.candidates){
   if(!candidateStates.includes(candidate?.state)||(candidate.state==='stored')!==(candidate.assetId!==undefined))throw Error('Invalid studio character candidate');
   if(candidate.assetId!==undefined&&!await filed(sheet.projectId,sheet.characterId,candidate.assetId))throw Error('Invalid studio character candidate image');
  }
 }
 // Unreferenced immutable candidates are legitimate: append precedes activation.
}
/** The character an asset is filed under, in the same project, or null. Such an asset has no creative as its parent. */
export async function characterAssetParent(db,asset){
 if(!validId(asset.itemId))return null;
 return db.collection('content_studio_characters').findOne({_id:asset.itemId,projectId:asset.projectId},{projection:{_id:1}});
}
/** Whether a character still uses an asset: as an approved reference or as a candidate of one of its sheets. Paid images are never reclaimed as orphans. */
export async function characterAssetReferenced(db,asset){
 if(!validId(asset.itemId))return false;
 const assetId=String(asset._id);
 if(await db.collection('content_studio_characters').findOne({_id:asset.itemId,projectId:asset.projectId,'references.assetId':assetId},{projection:{_id:1}}))return true;
 return !!await db.collection('content_studio_character_sheets').findOne({projectId:asset.projectId,characterId:asset.itemId,'candidates.assetId':assetId},{projection:{_id:1}});
}
/** Stills generated from a reel's storyboard, the strips composed from them, and the runs that made them. */
export const reelStillCollections=['content_reel_stills','content_reel_still_runs'];
const stillStates=['pending','sent','stored','unsent','failed','uncertain'];
/**
 * A generated still, and a strip composed from stills, is an image of the creative it was made for: every record must name
 * an existing creative of the same project and an image asset filed under it. A run must belong to such a creative too, and
 * each of its stills has an image exactly when it was stored.
 */
export async function verifyReelStills(db){
 const records=db.collection('content_reel_stills'),runs=db.collection('content_reel_still_runs'),assets=db.collection('content_assets'),items=db.collection('content_items');
 const parent=async(projectId,itemId)=>validId(projectId)&&validId(itemId)&&!!await items.findOne({_id:new ObjectId(itemId),projectId},{projection:{_id:1}});
 const filed=async(projectId,itemId,assetId)=>validId(assetId)&&!!await assets.findOne({_id:new ObjectId(assetId),projectId,itemId,mime:{$in:imageMimes}},{projection:{_id:1}});
 for await(const record of records.find()){
  if(!['still','strip'].includes(record.kind)||typeof record.channel!=='string'||!record.channel||!Number.isSafeInteger(record.storyboardRevision)||record.storyboardRevision<0)throw Error('Invalid reel still record identity');
  if(!await parent(record.projectId,record.itemId))throw Error('Missing parent creative for reel still');
  if(!await filed(record.projectId,record.itemId,record.assetId))throw Error('Invalid reel still image');
  if(record.kind==='still'&&(typeof record.sceneId!=='string'||!record.sceneId||typeof record.sceneHash!=='string'||!/^[a-f0-9]{64}$/.test(record.sceneHash)))throw Error('Invalid reel still record identity');
  // What a still was made with names images by ID. A product image may since have been removed, so only the shape is held to.
  if(record.kind==='still'&&record.references!==undefined){const made=record.references,ids=value=>Array.isArray(value)&&value.length<=3&&value.every(validId);if(!made||typeof made!=='object'||!ids(made.product)||(made.earlierStill!==undefined&&!validId(made.earlierStill))||!made.style||typeof made.style.id!=='string'||!ids(made.style.assetIds)||(made.character!==undefined&&(!validId(made.character.id)||!ids(made.character.assetIds))))throw Error('Invalid reel still references');}
  if(record.kind==='strip'){
   if(!Array.isArray(record.stills)||record.stills.length<1||record.stills.length>40)throw Error('Invalid reel still strip');
   for(const still of record.stills)if(typeof still?.sceneId!=='string'||!await filed(record.projectId,record.itemId,still.assetId))throw Error('Invalid reel still strip');
  }
 }
 for await(const run of runs.find()){
  if(typeof run._id!=='string'||!run._id||typeof run.channel!=='string'||!['queued','running','generated','failed','uncertain'].includes(run.state)||!Array.isArray(run.stills)||run.stills.length<1||run.stills.length>20)throw Error('Invalid reel still run identity');
  if(!await parent(run.projectId,run.itemId))throw Error('Missing parent creative for reel still run');
  for(const still of run.stills){
   if(!stillStates.includes(still?.state)||typeof still.sceneId!=='string'||(still.state==='stored')!==(still.assetId!==undefined))throw Error('Invalid reel still run entry');
   if(still.assetId!==undefined&&!await filed(run.projectId,run.itemId,still.assetId))throw Error('Invalid reel still run image');
  }
 }
}
/** Whether a reel still uses an asset: as a still, in or as a strip, or as the image a run stored. Paid images are never reclaimed as orphans. */
export async function reelStillReferenced(db,asset){
 const assetId=String(asset._id),scope={projectId:asset.projectId,itemId:asset.itemId};
 // A product image a still was made with is kept too, so the same references can be sent again with that still.
 if(await db.collection('content_reel_stills').findOne({...scope,$or:[{assetId},{'stills.assetId':assetId},{'references.product':assetId}]},{projection:{_id:1}}))return true;
 return !!await db.collection('content_reel_still_runs').findOne({...scope,$or:[{'stills.assetId':assetId},{productAssetIds:assetId}]},{projection:{_id:1}});
}
/** Clips generated from a reel's storyboard with a person's own video connection: the takes, the chosen take of a scene, and the runs. */
export const reelClipCollections=['content_reel_clips','content_reel_clip_runs'];
const clipStates=['pending','sent','stored','unsent','no_balance','refused','filtered','failed','lost','uncertain'];
/**
 * A take is a video of the creative it was made for: every take must name an existing creative of the same project and an
 * MP4 filed under it. A chosen take must be a take of the same scene of the same reel. A run must belong to such a creative,
 * and each of its requests has a clip exactly when it was stored.
 */
export async function verifyReelClips(db){
 const records=db.collection('content_reel_clips'),runs=db.collection('content_reel_clip_runs'),assets=db.collection('content_assets'),items=db.collection('content_items');
 const parent=async(projectId,itemId)=>validId(projectId)&&validId(itemId)&&!!await items.findOne({_id:new ObjectId(itemId),projectId},{projection:{_id:1}});
 const filed=async(projectId,itemId,assetId)=>validId(assetId)&&!!await assets.findOne({_id:new ObjectId(assetId),projectId,itemId,mime:'video/mp4'},{projection:{_id:1}});
 const whole=value=>Number.isSafeInteger(value)&&value>=0,ids=(value,most)=>Array.isArray(value)&&value.length<=most&&value.every(validId);
 for await(const record of records.find()){
  if(!['take','choice'].includes(record.kind)||typeof record.channel!=='string'||!record.channel||typeof record.sceneId!=='string'||!record.sceneId)throw Error('Invalid reel clip record identity');
  if(!await parent(record.projectId,record.itemId))throw Error('Missing parent creative for reel clip');
  if(record.kind==='choice'){
   if(!validId(record.takeId)||!await records.findOne({_id:new ObjectId(record.takeId),kind:'take',projectId:record.projectId,itemId:record.itemId,channel:record.channel,sceneId:record.sceneId},{projection:{_id:1}}))throw Error('Invalid reel clip choice');
   continue;
  }
  if(!whole(record.storyboardRevision)||typeof record.clipHash!=='string'||!/^[a-f0-9]{64}$/.test(record.clipHash)||!['silent','talking'].includes(record.clipKind)||!whole(record.seconds)||!whole(record.totalSeconds)||!whole(record.step))throw Error('Invalid reel clip record identity');
  if(!await filed(record.projectId,record.itemId,record.assetId))throw Error('Invalid reel clip video');
  if(!record.video||!whole(record.video.durationMs)||!whole(record.video.width)||!whole(record.video.height))throw Error('Invalid reel clip video');
  // What a take was made with names images by ID. One may since have been removed, so only the shape is held to.
  const made=record.references;
  if(!made||typeof made!=='object'||!ids(made.product,3)||(made.still!==undefined&&!validId(made.still))||(made.character!==undefined&&(!validId(made.character.id)||!ids(made.character.assetIds,3)))||(record.extends!==undefined&&!validId(record.extends)))throw Error('Invalid reel clip references');
 }
 for await(const run of runs.find()){
  if(typeof run._id!=='string'||!run._id||typeof run.channel!=='string'||!validId(run.actor)||typeof run.provider!=='string'||!['queued','running','generated','failed','uncertain'].includes(run.state)||!Array.isArray(run.entries)||run.entries.length<1||run.entries.length>12)throw Error('Invalid reel clip run identity');
  if(!await parent(run.projectId,run.itemId))throw Error('Missing parent creative for reel clip run');
  for(const entry of run.entries){
   if(!clipStates.includes(entry?.state)||typeof entry.sceneId!=='string'||(entry.state==='stored')!==(entry.assetId!==undefined))throw Error('Invalid reel clip run entry');
   if(entry.assetId!==undefined&&!await filed(run.projectId,run.itemId,entry.assetId))throw Error('Invalid reel clip run video');
  }
 }
}
/** Whether a reel clip uses an asset: as a take, as the clip a run stored, or as a picture a take was made with. A clip someone paid for is never reclaimed as an orphan. */
export async function reelClipReferenced(db,asset){
 const assetId=String(asset._id),scope={projectId:asset.projectId,itemId:asset.itemId};
 if(await db.collection('content_reel_clips').findOne({...scope,kind:'take',$or:[{assetId},{'references.product':assetId},{'references.still':assetId}]},{projection:{_id:1}}))return true;
 return !!await db.collection('content_reel_clip_runs').findOne({...scope,$or:[{'entries.assetId':assetId},{productAssetIds:assetId}]},{projection:{_id:1}});
}
/** The saved edit of a reel (its cuts, overlays, joins and sound) and the renders of it into a finished MP4. */
export const directorCollections = ['content_reel_team_runs', 'content_reel_reviews'];
export const reelEditCollections=['content_reel_edits','content_reel_renders','content_reel_tracks'];
/**
 * An edit belongs to an existing creative of the same project and names its sources by ID: only the shape of those names is
 * held to, because a take or an image may since have been removed and the edit is checked again before it is rendered.
 * A render belongs to such a creative too, and has a finished video, an MP4 filed under the creative, exactly when it is rendered.
 */
export async function verifyReelEdits(db){
 const edits=db.collection('content_reel_edits'),renders=db.collection('content_reel_renders'),tracks=db.collection('content_reel_tracks'),assets=db.collection('content_assets'),items=db.collection('content_items');
 const parent=async(projectId,itemId)=>validId(projectId)&&validId(itemId)&&!!await items.findOne({_id:new ObjectId(itemId),projectId},{projection:{_id:1}});
 for (const name of directorCollections) {
  const team = name === 'content_reel_team_runs';
  const states = team ? ['queued','running','ready','failed','cancelled','uncertain'] : ['running','done','failed'];
  for await (const row of db.collection(name).find()) {
   if (typeof row._id !== 'string' || !row._id || !row.channel || !states.includes(row.state)
       || !(await parent(row.projectId,row.itemId))
       || (team ? !Array.isArray(row.asked) || !['local','company'].includes(row.brain?.id)
                : row._id !== row.renderId || !Array.isArray(row.findings))) {
    throw Error('Invalid reel director record in '+name);
   }
  }
 }
 for await(const edit of edits.find()){
  if(typeof edit._id!=='string'||typeof edit.channel!=='string'||!edit.channel||edit._id!==edit.itemId+':'+edit.channel||!Number.isSafeInteger(edit.revision)||edit.revision<1||!Array.isArray(edit.cuts)||edit.cuts.length<1||edit.cuts.length>60)throw Error('Invalid reel edit identity');
  if(!await parent(edit.projectId,edit.itemId))throw Error('Missing parent creative for reel edit');
  for(const cut of edit.cuts){
   const source=cut?.source;
   if(!source||!(source.kind==='take'?validId(source.takeId):source.kind==='image'&&validId(source.assetId))||!Number.isSafeInteger(cut.inMs)||!Number.isSafeInteger(cut.outMs)||cut.outMs<=cut.inMs||(cut.overlay!==undefined&&!validId(cut.overlay?.assetId)))throw Error('Invalid reel edit cut');
  }
  for (const entries of [edit.captions === undefined ? [] : edit.captions?.items, edit.voice ?? [], edit.effects ?? []]) {
   if (!Array.isArray(entries) || entries.some(entry => !validId(entry?.assetId))) throw Error('Invalid reel caption or audio reference');
  }
  if(!edit.sound||!(edit.sound.kind==='none'||(edit.sound.kind==='asset'&&validId(edit.sound.assetId))))throw Error('Invalid reel edit sound');
 }
 for await(const render of renders.find()){
  if(typeof render._id!=='string'||!render._id||typeof render.channel!=='string'||!['queued','running','rendered','failed'].includes(render.state)||(render.state==='rendered')!==(render.assetId!==undefined))throw Error('Invalid reel render identity');
  if(!await parent(render.projectId,render.itemId))throw Error('Missing parent creative for reel render');
  if(render.assetId!==undefined&&!(validId(render.assetId)&&await assets.findOne({_id:new ObjectId(render.assetId),projectId:render.projectId,itemId:render.itemId,mime:'video/mp4'},{projection:{_id:1}})))throw Error('Invalid reel render video');
  // An archived render names a video held in remote storage that is marked as archived for this render and is exactly
  // the size the render recorded; it waits for nothing.
  if(render.archived!==undefined&&(render.state!=='rendered'||render.removal!==undefined||typeof render.archived?.at!=='string'||!Number.isSafeInteger(render.archived.size)||render.archived.size<1
   ||!await assets.findOne({_id:new ObjectId(render.assetId),projectId:render.projectId,itemId:render.itemId,mime:'video/mp4',storage:'r2',size:render.archived.size,'archivedRender.renderId':render._id},{projection:{_id:1}})))throw Error('Invalid archived reel render');
 }
 // A sound track is an MP3 or M4A filed under its creative, with a name, a length, and who added it. A record of who said
 // they may use it names a person and a time.
 for await(const track of tracks.find()){
  if(!validId(track._id)||typeof track.name!=='string'||!track.name||track.name.length>120||!Number.isSafeInteger(track.durationMs)||track.durationMs<1||!validId(track.uploadedBy)||(track.rights!==undefined&&(!validId(track.rights?.by)||typeof track.rights?.at!=='string')))throw Error('Invalid reel track identity');
  if(!await parent(track.projectId,track.itemId))throw Error('Missing parent creative for reel track');
  if(!await assets.findOne({_id:new ObjectId(track._id),projectId:track.projectId,itemId:track.itemId,mime:{$in:['audio/mpeg','audio/mp4']}},{projection:{_id:1}}))throw Error('Invalid reel track file');
 }
}
/** Whether an edit or a render uses an asset: as a finished video, or as a card, an overlay or the sound of a saved edit. */
export async function reelEditReferenced(db,asset){
 const assetId=String(asset._id),scope={projectId:asset.projectId,itemId:asset.itemId};
 if(await db.collection('content_reel_renders').findOne({...scope,assetId},{projection:{_id:1}}))return true;
 // A sound track a person added, with their word that they may use it, is kept whether or not an edit uses it yet.
 if(await db.collection('content_reel_tracks').findOne({...scope,_id:assetId},{projection:{_id:1}}))return true;
 return !!await db.collection('content_reel_edits').findOne({...scope,$or:[{'cuts.source.assetId':assetId},{'cuts.overlay.assetId':assetId},{'sound.assetId':assetId},{'captions.items.assetId':assetId},{'voice.assetId':assetId},{'effects.assetId':assetId}]},{projection:{_id:1}});
}
/**
 * Whether a stored file is an archived render's video whose bytes are not counted in the quota, and nothing else is.
 *
 * A dropped render whose video is held in remote storage is archived: the video and its recovery copy stay, so a retained
 * backup still restores, and its bytes come off the quota. The file carries the mark, and the mark must be explained by
 * its render: a rendered render of the same creative that names this file and is archived for exactly the file's size,
 * or, while the archiving is still in progress, by the note the quota keeps for it. In progress, the bytes are off the
 * quota exactly when that note says "uncharged", which it comes to say in the same write that takes them off, so a backup
 * taken at any point between the steps adds up. Throws when the mark is not explained. A file without the mark is always counted.
 */
export async function archivedUncharged(db,asset,quota){
 const mark=asset.archivedRender,assetId=String(asset._id),note=quota?.archiving?.[assetId];
 if(mark===undefined)return false;
 // Only a finished video of a render can be archived: an MP4 no larger than one render may be, held in remote storage with
 // its recovery copy, and marked under a note's value for a render.
 if(asset.storage!=='r2'||!asset.r2Recovery||asset.mime!=='video/mp4'||!Number.isSafeInteger(asset.size)||asset.size<1||asset.size>25*MiB||typeof mark?.renderId!=='string'||!mark.renderId||typeof mark.n!=='string'||!mark.n||!(mark.at instanceof Date))throw Error('Invalid archived media '+assetId);
 const render=await db.collection('content_reel_renders').findOne({_id:mark.renderId,projectId:asset.projectId,itemId:asset.itemId,state:'rendered',assetId});
 // The render recorded the size of its video when it stored it, and that is the size of this file.
 if(!render||render.size!==asset.size)throw Error('Archived media lacks the render it was archived for '+assetId);
 if(render.archived!==undefined){if(render.archived.size!==asset.size)throw Error('Archived media lacks the render it was archived for '+assetId);return true;}
 if(note?.renderId!==mark.renderId||note.n!==mark.n)throw Error('Archived media lacks the render it was archived for '+assetId);
 return note.phase==='uncharged';
}
/**
 * Every note of archiving in progress is one of the three there are, and names a video held in remote storage, of exactly
 * the size it says, and a render. Once it says the bytes are off the quota, the video must carry the mark made under that very note.
 */
export async function verifyArchivingNotes(db,quota){
 for(const [assetId,note] of Object.entries(quota?.archiving??{})){
  if(!validId(assetId)||!['claimed','uncharged','aborting'].includes(note?.phase)||typeof note.n!=='string'||!note.n||typeof note.renderId!=='string'||!note.renderId||!Number.isSafeInteger(note.size)||note.size<1)throw Error('Invalid quota note of an archived video');
  const asset=await db.collection('content_assets').findOne({_id:new ObjectId(assetId),size:note.size,storage:'r2',mime:'video/mp4'},{projection:{archivedRender:1}});
  if(!asset||(note.phase==='uncharged'&&(asset.archivedRender?.renderId!==note.renderId||asset.archivedRender.n!==note.n)))throw Error('Quota note lacks the archived video it was written for');
 }
}
/** Whether anything but its own render names an archived video inside its creative's reel records: another render, a saved edit, or a sound track. */
export async function archivedNamedByEdit(db,asset){
 const assetId=String(asset._id),scope={projectId:asset.projectId,itemId:asset.itemId};
 if(await db.collection('content_reel_renders').findOne({...scope,assetId,_id:{$ne:asset.archivedRender?.renderId}},{projection:{_id:1}}))return true;
 if(await db.collection('content_reel_tracks').findOne({...scope,_id:assetId},{projection:{_id:1}}))return true;
 return !!await db.collection('content_reel_edits').findOne({...scope,$or:[{'cuts.source.assetId':assetId},{'cuts.overlay.assetId':assetId},{'sound.assetId':assetId},{'captions.items.assetId':assetId},{'voice.assetId':assetId},{'effects.assetId':assetId}]},{projection:{_id:1}});
}
const MiB=1024*1024;
/** The quota ticket of a render: made from the render's ID, so it can be found again and given back if the render's worker stops. */
export const renderTicket=renderId=>'render-'+createHash('sha256').update(String(renderId)).digest('hex').slice(0,32);
/**
 * What a quota reservation that is not an upload is held for, as the number of bytes it must be: the room set aside for a
 * still or a clip whose request has been sent, or for a render that is running. `undefined` when the ticket is not one of
 * these; `null` when it is one in name and no such record explains it.
 */
export async function workReservation(db,ticket){
 if(typeof ticket!=='string')return undefined;
 if(ticket.startsWith('still-')){
  const requestId=ticket.slice(6);
  return await db.collection('content_reel_still_runs').findOne({state:'running',stills:{$elemMatch:{requestId,state:'sent'}}},{projection:{_id:1}})?8*MiB:null;
 }
 if(ticket.startsWith('clip-')){
  const requestId=ticket.slice(5),run=await db.collection('content_reel_clip_runs').findOne({state:'running',entries:{$elemMatch:{requestId,state:'sent'}}},{projection:{entries:1}});
  const entry=run?.entries.find(one=>one.requestId===requestId&&one.state==='sent');
  return entry&&Number.isSafeInteger(entry.totalSeconds)&&entry.totalSeconds>0?Math.min(25*MiB,(entry.totalSeconds+1)*MiB):null;
 }
 if(ticket.startsWith('render-')){
  for await(const render of db.collection('content_reel_renders').find({state:'running'},{projection:{_id:1}}))if(renderTicket(render._id)===ticket)return 25*MiB;
  return null;
 }
 return undefined;
}
/** The product library of a project: each product's name, its photos, its logo and the clips kept of it. */
export const productCollections=['content_products'];
/**
 * A product belongs to a project and names its files by ID. Every file it names must be filed under the product itself, in
 * the same project: a photo or the logo as an image, a clip as an MP4. A product's files have no creative as their parent.
 */
export async function verifyProducts(db){
 const assets=db.collection('content_assets'),images=['image/png','image/jpeg','image/webp'];
 const filed=async(product,assetId,mimes)=>validId(assetId)&&!!await assets.findOne({_id:new ObjectId(assetId),projectId:product.projectId,itemId:product._id,mime:{$in:mimes}},{projection:{_id:1}});
 for await(const product of db.collection('content_products').find()){
  if(!validId(product._id)||!validId(product.projectId)||typeof product.name!=='string'||!product.name||product.name.length>80||!Number.isSafeInteger(product.revision)||product.revision<1||!Array.isArray(product.photos)||product.photos.length>6||!Array.isArray(product.clips)||product.clips.length>40)throw Error('Invalid product identity');
  for(const image of [...product.photos,...(product.logo===undefined?[]:[product.logo])])if(!await filed(product,image?.assetId,images))throw Error('Invalid product image');
  for(const clip of product.clips){
   if(typeof clip?.id!=='string'||!clip.id||!['product','scenery','other'].includes(clip.shot)||typeof clip.label!=='string'||!clip.label||clip.label.length>80||!Number.isSafeInteger(clip.seconds)||clip.seconds<1||(clip.key!==undefined&&!/^[a-z0-9-]{1,60}:[a-z0-9-]{1,60}$/.test(clip.key)))throw Error('Invalid product clip');
   if(!await filed(product,clip.assetId,['video/mp4']))throw Error('Invalid product clip video');
  }
 }
}
/** The product an asset is filed under, in the same project, or null. Such an asset has no creative as its parent. */
export async function productAssetParent(db,asset){
 if(!validId(asset.itemId))return null;
 return db.collection('content_products').findOne({_id:asset.itemId,projectId:asset.projectId},{projection:{_id:1}});
}
/** Whether a product still names an asset as a photo, its logo or a clip. One taken out of the library is reclaimed like any file nothing names. */
export async function productAssetReferenced(db,asset){
 if(!validId(asset.itemId))return false;
 const assetId=String(asset._id);
 return !!await db.collection('content_products').findOne({_id:asset.itemId,projectId:asset.projectId,$or:[{'photos.assetId':assetId},{'logo.assetId':assetId},{'clips.assetId':assetId}]},{projection:{_id:1}});
}
/** Whether the template a reel was started from names an image of its creative: the product's photos copied in for its clips, or its logo for the end card. */
export function reelTemplateReferenced(item,asset){
 const assetId=String(asset._id);
 return !!item&&Object.values(item.reels??{}).some(reel=>(Array.isArray(reel?.template?.productAssetIds)&&reel.template.productAssetIds.includes(assetId))||reel?.template?.logo?.assetId===assetId);
}
export async function validateSource(db,source){
 if(!validId(source._id)||!validId(source.projectId)||!validId(source.actorId)||source.referenceOnly!==true||!['document','url','visual'].includes(source.kind))throw Error('Invalid source import identity');
 if(!await db.collection('businessprojects').findOne({_id:new ObjectId(source.projectId)},{projection:{_id:1}}))throw Error('Missing parent project for source import');
 if(!await db.collection('adminusers').findOne({_id:new ObjectId(source.actorId)},{projection:{_id:1}}))throw Error('Missing source uploader');
 if(source.topicId){
  if(!validId(source.topicId))throw Error('Invalid source topic identity');
  const topic=await db.collection('content_ideas').findOne({_id:source.topicId,projectId:source.projectId});
  const field=source.kind==='visual'?'referenceImportIds':'sourceImportIds';
  if(!topic||!topic[field]?.includes(source._id))throw Error('Missing confirmed source topic link');
 }
 if(source.kind==='visual'){
  if(source.storedBytes!==0||!source.asset||!validId(source.asset.id))throw Error('Invalid visual source metadata');
  const asset=await db.collection('content_assets').findOne({_id:new ObjectId(source.asset.id),projectId:source.projectId,itemId:source._id,mime:source.asset.mime,size:source.asset.size,sha256:source.asset.sha256});
  if(!asset||asset.mime!==source.mime||asset.sha256!==source.sha256)throw Error('Invalid visual source asset reference');
  return 0;
 }
 const {purpose,owner,rightsDeclaration,name,mime,kind,url,sha256,parserVersion,sections}=source;
 if(!Array.isArray(sections)||sections.length<1||sections.length>500||sections.some(s=>typeof s.id!=='string'||typeof s.locator!=='string'||typeof s.text!=='string')||sections.reduce((sum,s)=>sum+s.text.length,0)>200000)throw Error('Invalid source extraction sections');
 const stored={purpose,owner,rightsDeclaration,name,mime,kind,...(url===undefined?{}:{url}),sha256,parserVersion,sections};
 const size=Buffer.byteLength(JSON.stringify(stored));
 if(!Number.isSafeInteger(source.storedBytes)||source.storedBytes!==size)throw Error('Stored source extraction size mismatch');
 return size;
}
export async function sourceExtractionBytes(db){let bytes=0;for await(const source of db.collection('content_source_imports').find())bytes+=await validateSource(db,source);return bytes;}
export async function sourceAssetParent(db,asset){
 if(!validId(asset.itemId))return null;
 const source=await db.collection('content_source_imports').findOne({_id:asset.itemId,projectId:asset.projectId,kind:'visual','asset.id':String(asset._id)});
 if(!source)return null;await validateSource(db,source);return source;
}
const studioSlides=item=>[...(item.studio?.slides??[]),...(item.studio?.versions??[]).flatMap(version=>version.slides??[])];
export async function verifyStudioReferences(db){
 async function verify(slides,projectId,itemId){
  for(const slide of slides??[]){if(!slide.assetId)continue;
   if(!validId(slide.assetId)||!validId(itemId))throw Error('Invalid studio asset identity');
   const asset=await db.collection('content_assets').findOne({_id:new ObjectId(slide.assetId),projectId,itemId});
   if(!asset||(slide.type==='video'?asset.mime!=='video/mp4':!['image/jpeg','image/png','image/webp'].includes(asset.mime)))throw Error('Invalid studio slide asset reference');
  }
 }
 for await(const item of db.collection('content_items').find({$or:[{'studio.slides.assetId':{$exists:true}},{'studio.versions.slides.assetId':{$exists:true}}]}))await verify(studioSlides(item),item.projectId,String(item._id));
 for await(const job of db.collection('content_studio_jobs').find({'result.assetId':{$exists:true}})){
  if(!validId(job.itemId)||!await db.collection('content_items').findOne({_id:new ObjectId(job.itemId),projectId:job.projectId}))throw Error('Missing studio job parent item');
  await verify(job.result,job.projectId,job.itemId);
 }
}
export async function studioAssetReferenced(db,asset,item){
 if(item&&studioSlides(item).some(s=>s.assetId===String(asset._id)))return true;
 return !!await db.collection('content_studio_jobs').findOne({projectId:asset.projectId,itemId:asset.itemId,'result.assetId':String(asset._id)},{projection:{_id:1}});
}
