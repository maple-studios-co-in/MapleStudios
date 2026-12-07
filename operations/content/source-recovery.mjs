import {createRequire} from 'node:module';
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
