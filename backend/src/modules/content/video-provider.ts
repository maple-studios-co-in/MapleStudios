/**
 * Video providers. A clip runner, its takes and its storage talk to this interface and never to a provider by name.
 *
 * The money here is never Maple's. Every call is made with one person's own key, on that person's own account with the
 * provider, so nothing in this file reserves, holds or settles anything in Maple's budget. What a request cost is worked
 * out from the tokens the provider reports, at the provider's published rates, and is an estimate of the person's bill.
 *
 * Nothing is retried. A request that may have reached the provider and has no known outcome is reported as `uncertain`.
 *
 * Gemini Omni Flash is the first provider. What is written here was either read in Google's documentation on
 * 8 December 2026 or seen in real requests made that day; docs/platform/reel-workflow.md says which.
 */
export type VideoImage={mime:'image/png'|'image/jpeg'|'image/webp';bytes:Buffer};
export type VideoRequest={prompt:string;images:VideoImage[];seconds:number;resolution:'720p';aspect:'9:16';
 /** The provider's ID of an earlier request of the same person: the new video continues that one and comes back whole. */
 extend?:string};
export type VideoUsage={outputTokens:number;inputTokens:number};
export type VideoFile={kind:'inline';bytes:Buffer}|{kind:'file';fileId:string};
export type VideoResult={interactionId?:string;file:VideoFile;usage?:VideoUsage};
/**
 * How a request ended when it did not end with a video.
 * - unsent: it never left Maple, or the connection was never made. Nothing was charged.
 * - no_balance: the provider refused it because the account's prepaid balance cannot cover it. Nothing was charged.
 * - refused: the provider refused it before generating (the key, the tier, a limit, the request itself).
 * - filtered: the provider's safety filter blocked the prompt, or the request completed without a video.
 * - failed: the provider answered with an error of its own, or reported the generation as failed.
 * - uncertain: it may have reached the provider and no answer came back.
 */
export type VideoFailure='unsent'|'no_balance'|'refused'|'filtered'|'failed'|'uncertain';
export class VideoProviderError extends Error{
 constructor(public kind:VideoFailure,message:string,public detail:{httpStatus?:number;code?:string;interactionId?:string;usage?:VideoUsage}={}){super(message);this.name='VideoProviderError';}
}
/**
 * Whether generating video with a person's own provider account is switched on for this server. It is off unless the
 * environment says otherwise, because it sends a person's wording and images to a company Maple did not send them to
 * before, and that needs the owner's word and the Terms to say so first. Off, nothing is sent: no key can be added or
 * tested, no clip estimated, queued or sent, no request looked for again, no transcript asked for, and the templates that
 * exist to plan clips are not offered. Clips already stored stay, and can still be chosen, edited and rendered.
 */
export const videoClipsEnabled=()=>process.env.CONTENT_VIDEO_CLIPS_ENABLED==='true';
export const videoClipsOff='Generating video with your own provider account is not switched on for this workspace yet.';
export type VideoProvider={
 id:string;name:string;model:string;
 /** A provider that only stands in for a real one while the reel is being built. Its clips cost nothing and are never finished work. */
 standIn?:true;
 /** Whose account is charged, in words for the screen. */
 account:string;
 /** The provider's own limits on the person's account that a run can meet, in words for the estimate. */
 limitsNote:string;
 limits:{minSeconds:number;maxSeconds:number;images:number;characterImages:number;resolution:'720p';aspect:'9:16';extends:boolean;
  /** Whether an image sent as the opening frame is guaranteed to be the first frame. */
  exactFirstFrame:boolean;imageBytes:number;promptBytes:number};
 rates:{readOn:string;source:string;outputPerMillionUsd:number;inputPerMillionUsd:number;outputTokensPerSecond:number;inputTokensPerImage:number;perSecondUsd:number};
 /** A call that costs nothing: is this key accepted, and is the video model listed for it. It cannot show the tier or the balance. */
 validate(key:string):Promise<{ok:true;modelListed:boolean}|{ok:false;reason:'refused'|'unreachable';message:string}>;
 /** What one request is expected to cost, in millionths of a dollar. `historySeconds` is the video already in the conversation an extension continues. */
 estimateMicros(input:{seconds:number;images:number;historySeconds?:number}):number;
 costMicros(usage:VideoUsage):number;
 /** `accepted` is told the request's ID as soon as the provider has given one, before the wait for the video. */
 start(key:string,request:VideoRequest,accepted?:(interactionId:string)=>void):Promise<VideoResult>;
 /** Reads an earlier request by the provider's ID. It sends nothing new. */
 read(key:string,interactionId:string):Promise<{state:'running'}|{state:'done';result:VideoResult}>;
 fetch(key:string,file:VideoFile,limit:number):Promise<Buffer>;
 /** The words spoken in a clip, read by a small model on the same key. A small charge on the person's account. */
 transcribe?:{model:string;estimateMicros(seconds:number):number;limitBytes:number;run(key:string,mp4:Buffer):Promise<{text:string;tokens?:number}>};
};
/** How long to wait between two reads of something the provider is still working on. Tests set this to zero. */
export const videoTiming={pollMs:5000,startTimeoutMs:600000,readTimeoutMs:30000,downloadTimeoutMs:300000,polls:60};
const wait=(ms:number)=>ms>0?new Promise<void>(resolve=>{setTimeout(resolve,ms).unref();}):Promise.resolve();
const clean=(value:unknown,most=300)=>String(value??'').replace(/[\p{Cc}\s]+/gu,' ').trim().slice(0,most);
async function boundedText(response:Response,limit:number){
 const reader=response.body?.getReader();if(!reader)return '';
 const parts:Buffer[]=[];let bytes=0;
 try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>limit){await reader.cancel().catch(()=>{});throw new Error('oversized');}parts.push(Buffer.from(next.value));}}finally{reader.releaseLock();}
 return Buffer.concat(parts).toString('utf8');
}
async function boundedBytes(response:Response,limit:number){
 const reader=response.body?.getReader();if(!reader)return Buffer.alloc(0);
 const parts:Buffer[]=[];let bytes=0;
 try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>limit){await reader.cancel().catch(()=>{});throw new VideoProviderError('failed','The video is larger than Maple stores for one clip.');}parts.push(Buffer.from(next.value));}}finally{reader.releaseLock();}
 return Buffer.concat(parts);
}
/** A connection that was never made cannot have delivered a request. Anything else that goes wrong in transit has no known outcome. */
const neverConnected=(error:unknown)=>{const code=(error as {cause?:{code?:string}})?.cause?.code;return typeof code==='string'&&['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH'].includes(code);};

// ---- Gemini Omni Flash.
const API='https://generativelanguage.googleapis.com/v1beta',HOST='generativelanguage.googleapis.com',MODEL='gemini-omni-1.2-flash';
const idPattern=/^[A-Za-z0-9_-]{1,200}$/;
type GoogleError={error?:{code?:number;status?:string;message?:string}};
type Interaction={id?:string;status?:string;usage?:{total_output_tokens?:number;total_input_tokens?:number};steps?:{content?:{type?:string;data?:string;uri?:string}[]|null}[];output_video?:{uri?:string};error?:{message?:string;code?:string|number}};
const headers=(key:string,json=false)=>({'x-goog-api-key':key,...(json?{'Content-Type':'application/json'}:{})});
const usageOf=(value:Interaction):VideoUsage|undefined=>{const out=value.usage?.total_output_tokens,inp=value.usage?.total_input_tokens;return Number.isSafeInteger(out)||Number.isSafeInteger(inp)?{outputTokens:Number.isSafeInteger(out)?out!:0,inputTokens:Number.isSafeInteger(inp)?inp!:0}:undefined;};
function refusal(status:number,text:string):VideoProviderError{
 let parsed:GoogleError={};try{parsed=JSON.parse(text) as GoogleError;}catch{/* an error page that is not JSON is reported by its status alone */}
 const code=/^[A-Z_]{1,60}$/.test(parsed.error?.status??'')?parsed.error!.status!:undefined,said=clean(parsed.error?.message),tail=said?' Google said: “'+said+'”':'',detail={httpStatus:status,...(code?{code}:{})};
 const label=`HTTP ${status}${code?': '+code:''}`;
 if(status===402)return new VideoProviderError('no_balance',`Your Google account's prepaid balance cannot cover this request, so Google refused it and charged nothing (${label}). Add credit in Google AI Studio, then generate again; a shorter clip may still fit what is left.${tail}`,detail);
 if(status===400&&/safety|polic|blocked|prohibited|not allowed/i.test(said))return new VideoProviderError('filtered',`Google's safety filter blocked this request (${label}).${tail}`,detail);
 if(status===401||status===403||(status===400&&/api key/i.test(said)))return new VideoProviderError('refused',`Google did not accept your API key for this request (${label}). Check the key in your video connection, and that its project is on the paid tier.${tail}`,detail);
 if(status===404)return new VideoProviderError('refused',`Google did not find the video model for your key (${label}). The model needs a project on the paid tier.${tail}`,detail);
 if(status===429)return new VideoProviderError('refused',`Google refused this request because a limit of your account was reached (${label}). Wait and generate again, or check your limits in Google AI Studio.${tail}`,detail);
 if(status>=400&&status<500)return new VideoProviderError('refused',`Google refused this request (${label}).${tail}`,detail);
 return new VideoProviderError('failed',`Google answered with an error (${label}). Maple cannot see whether Google charged for it; check your usage in Google AI Studio.${tail}`,detail);
}
function resultOf(value:Interaction):VideoResult{
 const finished=value.status==='completed';
 const id=typeof value.id==='string'&&idPattern.test(value.id)?value.id:undefined,usage=usageOf(value),detail={...(id?{interactionId:id}:{}),...(usage?{usage}:{})};
 let inline:string|undefined,uri:string|undefined;
 for(const step of value.steps??[])for(const part of step.content??[])if(part?.type==='video'){if(typeof part.data==='string')inline=part.data;if(typeof part.uri==='string')uri=part.uri;}
 uri??=typeof value.output_video?.uri==='string'?value.output_video.uri:undefined;
 if(inline){const bytes=Buffer.from(inline,'base64');if(bytes.length)return {...detail,file:{kind:'inline',bytes}};}
 if(uri){
  // The address is never fetched as given. Only the file's ID is taken from it, and only when it names Google's own files.
  const named=/^files\/([A-Za-z0-9_-]{1,200})$/.exec(uri)?.[1]??(()=>{try{const u=new URL(uri!);return u.protocol==='https:'&&u.hostname===HOST?/\/files\/([A-Za-z0-9_-]{1,200})(?::download)?$/.exec(u.pathname)?.[1]:undefined;}catch{return undefined;}})();
  if(named)return {...detail,file:{kind:'file',fileId:named}};
  throw new VideoProviderError('failed','Google reported a video at an address Maple does not read. The clip may have been charged; it can be found in Google AI Studio.',detail);
 }
 // An answer with no video that does not say the request completed is not a refusal by the filter: nothing is known of how it ended.
 if(!finished)throw new VideoProviderError('uncertain','Google answered without a video and without saying how this request ended. Maple cannot see whether it was charged: look at your usage in Google AI Studio.',detail);
 throw new VideoProviderError('filtered','Google completed this request without a video, which is what its safety filter does to a blocked result.'+(usage?.outputTokens?' Google reported output for it, so it may have been charged.':''),detail);
}
async function getJson(key:string,url:string,limit=1024*1024){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(videoTiming.readTimeoutMs),headers:headers(key)});
 const text=await boundedText(response,limit);
 if(!response.ok)throw refusal(response.status,text);
 return JSON.parse(text) as unknown;
}
async function settled(key:string,first:Interaction):Promise<VideoResult>{
 let value=first;
 for(let n=0;;n++){
  const id=typeof value.id==='string'&&idPattern.test(value.id)?value.id:undefined,detail={...(id?{interactionId:id}:{}),...(usageOf(value)?{usage:usageOf(value)}:{})};
  if(value.status===undefined||value.status==='completed')return resultOf(value);
  if(value.status==='failed'||value.status==='cancelled')throw new VideoProviderError('failed',`Google reported this request as ${value.status}.${value.error?.message?' Google said: “'+clean(value.error.message)+'”':''}`,detail);
  // Any other status means Google has the request and is still working on it.
  if(!id||n>=videoTiming.polls)throw new VideoProviderError('uncertain','Google accepted this request and had not finished it when Maple stopped waiting.',detail);
  await wait(videoTiming.pollMs);
  // Google accepted this request, so whatever goes wrong while asking how it ended, it is never reported as refused or
  // as not charged: its outcome is not known, and its ID is kept so it can be asked for again.
  try{value=await getJson(key,`${API}/interactions/${id}`,64*1024*1024) as Interaction;}
  catch{throw new VideoProviderError('uncertain','Google accepted this request, and Maple could not read how it ended.',detail);}
 }
}
export const geminiOmniFlash:VideoProvider={
 id:'gemini-omni-flash',name:'Gemini Omni Flash',model:MODEL,account:'your own Google account',
 // Only what was observed is stated: one real refusal on 8 December 2026 ("limit: 40 requests per day on Tier 1"). A limit
 // per minute is listed on Google's rate-limit page and has not been met here. Whether a refused request is charged is
 // not something Maple can see.
 limitsNote:'Google limits this model for your whole Google project. On 8 December 2026 Google refused a request on its first paid tier at 40 requests a day; it also lists a limit per minute. Maple does not send a refused request again: generate again when the limit resets. Maple cannot confirm whether Google charges for a request it refuses, so check your usage in Google AI Studio.',
 limits:{minSeconds:3,maxSeconds:15,images:6,characterImages:3,resolution:'720p',aspect:'9:16',extends:true,exactFirstFrame:false,imageBytes:14*1024*1024,promptBytes:12000},
 rates:{readOn:'2026-12-08',source:'https://aistudio.google.com/docs/pricing',outputPerMillionUsd:12,inputPerMillionUsd:1.5,outputTokensPerSecond:5792,inputTokensPerImage:1120,perSecondUsd:0.07},
 async validate(key){
  let response:Response,text:string;
  try{response=await fetch(`${API}/models?pageSize=1000`,{redirect:'error',signal:AbortSignal.timeout(20000),headers:headers(key)});text=await boundedText(response,2*1024*1024);}
  catch{return {ok:false,reason:'unreachable',message:'Google could not be reached to test this key. Try again shortly.'};}
  if(response.ok){
   try{const listed=(JSON.parse(text) as {models?:{name?:string}[]}).models??[];return {ok:true,modelListed:listed.some(model=>model?.name==='models/'+MODEL)};}
   catch{return {ok:false,reason:'unreachable',message:'Google returned an answer Maple could not read. Try again shortly.'};}
  }
  if(response.status>=500||response.status===429)return {ok:false,reason:'unreachable',message:`Google could not test this key just now (HTTP ${response.status}). Try again shortly.`};
  let said='';try{said=clean((JSON.parse(text) as GoogleError).error?.message,200);}catch{/* reported by status alone */}
  return {ok:false,reason:'refused',message:`Google did not accept this key (HTTP ${response.status}).${said?' Google said: “'+said+'”':''}`};
 },
 estimateMicros({seconds,images,historySeconds=0}){
  const r=this.rates;
  return Math.ceil(seconds*r.outputTokensPerSecond*r.outputPerMillionUsd+(images*r.inputTokensPerImage+historySeconds*r.outputTokensPerSecond)*r.inputPerMillionUsd);
 },
 costMicros(usage){return Math.ceil(usage.outputTokens*this.rates.outputPerMillionUsd+usage.inputTokens*this.rates.inputPerMillionUsd);},
 async start(key,request,accepted){
  const l=this.limits;
  if(!Number.isInteger(request.seconds)||request.seconds<l.minSeconds||request.seconds>l.maxSeconds)throw new VideoProviderError('unsent',`A clip is ${l.minSeconds} to ${l.maxSeconds} whole seconds.`);
  if(request.images.length>l.images)throw new VideoProviderError('unsent',`A clip travels with at most ${l.images} images.`);
  if(request.images.reduce((sum,image)=>sum+image.bytes.length,0)>l.imageBytes)throw new VideoProviderError('unsent','The images for this clip are too large to send together. Use smaller product images.');
  if(Buffer.byteLength(request.prompt)>l.promptBytes)throw new VideoProviderError('unsent','The wording for this clip is too long.');
  if(request.extend!==undefined&&!idPattern.test(request.extend))throw new VideoProviderError('unsent','The take to continue is not one Google can find.');
  const body=JSON.stringify({model:MODEL,input:[...request.images.map(image=>({type:'image',data:image.bytes.toString('base64'),mime_type:image.mime})),{type:'text',text:request.prompt}],store:true,
   response_format:{type:'video',aspect_ratio:request.aspect,duration:request.seconds+'s',resolution:request.resolution,delivery:'uri'},...(request.extend?{previous_interaction_id:request.extend}:{})});
  let response:Response;
  try{response=await fetch(`${API}/interactions`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(videoTiming.startTimeoutMs),headers:headers(key,true),body});}
  catch(error){throw neverConnected(error)?new VideoProviderError('unsent','Google could not be reached, so nothing was sent.'):new VideoProviderError('uncertain','No answer came back from Google for this request.');}
  let text:string;
  try{text=await boundedText(response,response.ok?64*1024*1024:256*1024);}
  catch{throw new VideoProviderError(response.ok?'uncertain':'failed',response.ok?'Google answered, and the answer could not be read to its end.':`Google answered with an error (HTTP ${response.status}).`,{httpStatus:response.status});}
  if(!response.ok)throw refusal(response.status,text);
  let value:Interaction;
  try{value=JSON.parse(text) as Interaction;}catch{throw new VideoProviderError('uncertain','Google answered, and the answer could not be read.',{httpStatus:response.status});}
  if(typeof value.id==='string'&&idPattern.test(value.id))accepted?.(value.id);
  return settled(key,value);
 },
 async read(key,interactionId){
  if(!idPattern.test(interactionId))throw new VideoProviderError('unsent','This request has no ID Google can find.');
  let value:Interaction;
  try{value=await getJson(key,`${API}/interactions/${interactionId}`,64*1024*1024) as Interaction;}
  catch(error){if(error instanceof VideoProviderError)throw error;throw new VideoProviderError('uncertain','Google could not be reached to read this request.');}
  if(value.status==='failed'||value.status==='cancelled')throw new VideoProviderError('failed',`Google reported this request as ${value.status}.`,{interactionId});
  // Only a request Google reports as completed has a result to read. Any other status, known or not, is still being made.
  if(value.status!==undefined&&value.status!=='completed')return {state:'running'};
  return {state:'done',result:resultOf(value)};
 },
 async fetch(key,file,limit){
  if(file.kind==='inline'){if(file.bytes.length>limit)throw new VideoProviderError('failed','The video is larger than Maple stores for one clip.');return file.bytes;}
  if(!idPattern.test(file.fileId))throw new VideoProviderError('failed','The video file has no ID Google can find.');
  const lost=(why:string)=>new VideoProviderError('failed',`${why} Google keeps the file for 48 hours.`);
  // The file is ready when Google says it is ACTIVE.
  for(let n=0;;n++){
   let state:unknown;
   try{state=(await getJson(key,`${API}/files/${file.fileId}`) as {state?:unknown}).state;}
   catch(error){throw error instanceof VideoProviderError?lost('Google would not give Maple the video file.'):lost('Google could not be reached to fetch the video file.');}
   if(state==='ACTIVE')break;
   if(state==='FAILED')throw lost('Google reported that it could not prepare the video file.');
   if(n>=videoTiming.polls)throw lost('The video file was not ready when Maple stopped waiting.');
   await wait(videoTiming.pollMs);
  }
  // Redirects are followed by hand, over HTTPS, to Google's own hosts only, and the key is sent only to the API host itself.
  let url=`${API}/files/${file.fileId}:download?alt=media`;
  try{
   for(let hop=0;hop<4;hop++){
    const target=new URL(url);
    if(target.protocol!=='https:'||!(target.hostname===HOST||/\.(?:googleapis|googleusercontent)\.com$/.test(target.hostname)))throw lost('Google pointed to an address Maple does not download from.');
    const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(videoTiming.downloadTimeoutMs),headers:target.hostname===HOST?headers(key):{}});
    if(response.status>=300&&response.status<400){const next=response.headers.get('location');await response.body?.cancel().catch(()=>{});if(!next)throw lost('Google redirected the download nowhere.');url=new URL(next,url).href;continue;}
    if(!response.ok){await response.body?.cancel().catch(()=>{});throw lost(`Google would not give Maple the video file (HTTP ${response.status}).`);}
    return await boundedBytes(response,limit);
   }
   throw lost('Google redirected the download too many times.');
  }catch(error){throw error instanceof VideoProviderError?error:lost('The video file could not be downloaded.');}
 },
 transcribe:{
  model:'gemini-flash-lite-latest',limitBytes:14*1024*1024,
  // Read on 8 December 2026: a video input counts about 300 tokens a second, and the dearest Flash-Lite model listed takes
  // $0.30 per million input tokens and $2.50 per million output tokens. The alias may point to a cheaper one.
  estimateMicros:(seconds:number)=>Math.ceil(seconds*300*0.3+500*2.5),
  async run(key,mp4){
   if(mp4.length>14*1024*1024)throw new VideoProviderError('unsent','This take is too large to send for a transcript.');
   const body=JSON.stringify({contents:[{parts:[{inline_data:{mime_type:'video/mp4',data:mp4.toString('base64')}},{text:'Transcribe the speech in this video exactly, word for word, in the language it is spoken in. Answer with the spoken words only: no timestamps, no speaker names, no descriptions of sound or picture. If nobody speaks, answer with the single word NONE.'}]}],generationConfig:{temperature:0}});
   let response:Response,text:string;
   try{response=await fetch(`${API}/models/gemini-flash-lite-latest:generateContent`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),headers:headers(key,true),body});text=await boundedText(response,1024*1024);}
   catch(error){throw neverConnected(error)?new VideoProviderError('unsent','Google could not be reached for the transcript.'):new VideoProviderError('uncertain','No answer came back from Google for the transcript.');}
   if(!response.ok)throw refusal(response.status,text);
   try{
    const value=JSON.parse(text) as {candidates?:{content?:{parts?:{text?:string}[]}}[];usageMetadata?:{totalTokenCount?:number}};
    const said=(value.candidates?.[0]?.content?.parts??[]).map(part=>part?.text??'').join(' ').replace(/[\p{Cc}\s]+/gu,' ').trim().slice(0,4000),tokens=value.usageMetadata?.totalTokenCount;
    return {text:/^none\.?$/i.test(said)?'':said,...(Number.isSafeInteger(tokens)?{tokens:tokens!}:{})};
   }catch{throw new VideoProviderError('failed','Google returned a transcript Maple could not read.');}
  },
 },
};
export const videoProviders:Record<string,VideoProvider>={[geminiOmniFlash.id]:geminiOmniFlash};
export const videoProvider=(id:string):VideoProvider|undefined=>Object.hasOwn(videoProviders,id)?videoProviders[id]:undefined;
