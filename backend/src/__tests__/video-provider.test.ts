import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {geminiOmniFlash as omni,videoTiming,videoProvider,type VideoProviderError,type VideoRequest} from '../modules/content/video-provider.js';

/**
 * The Gemini Omni Flash adapter against a stand-in for Google. Nothing here reaches the network or spends.
 * The request and reply shapes are the ones seen in real requests on 8 December 2026.
 */
const key='unit-test-video-key-0000000000',API='https://generativelanguage.googleapis.com/v1beta';
const fetchMock=vi.fn();
const png=Buffer.from('89504e470d0a1a0a','hex');
const ask=(over:Partial<VideoRequest>={}):VideoRequest=>({prompt:'A slow push-in on a tube of sunscreen.',images:[{mime:'image/png',bytes:png}],seconds:4,resolution:'720p',aspect:'9:16',...over});
const done=(part:Record<string,unknown>,extra:Record<string,unknown>={})=>Response.json({id:'int_abc123',status:'completed',usage:{total_output_tokens:23168,total_input_tokens:1482},steps:[{type:'model_output',content:[{type:'video',...part}]}],...extra});
const failure=async(work:Promise<unknown>)=>{try{await work;}catch(error){return error as VideoProviderError;}throw new Error('expected a refusal');};
const original={...videoTiming};
beforeEach(()=>{vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();Object.assign(videoTiming,{pollMs:0,polls:3});});
afterEach(()=>{vi.unstubAllGlobals();Object.assign(videoTiming,original);});

describe('what a clip is expected to cost',()=>{
 it('is the seconds at the published output rate plus the images at the input rate',()=>{
  // 4 s × 5,792 tokens × $12 per million = $0.278016, and one image of 1,120 tokens × $1.50 per million = $0.00168.
  expect(omni.estimateMicros({seconds:4,images:0})).toBe(278016);expect(omni.estimateMicros({seconds:4,images:1})).toBe(279696);
  expect(omni.estimateMicros({seconds:15,images:5})).toBe(1042560+8400);
 });
 it('adds the earlier video of the conversation to an extension, as Google bills it',()=>{
  // Seen on 8 December 2026: 10 s after a 15 s take cost $0.83, and 5 s after those cost $0.70 (15 + 25 seconds of history).
  expect(omni.estimateMicros({seconds:10,images:0,historySeconds:15})).toBe(695040+130320);
  expect(omni.estimateMicros({seconds:5,images:0,historySeconds:40})).toBe(347520+347520);
 });
 it('prices reported usage at the same rates',()=>{expect(omni.costMicros({outputTokens:57920,inputTokens:92912})).toBe(695040+139368);});
 it('is found by its ID and by no other',()=>{expect(videoProvider('gemini-omni-flash')).toBe(omni);expect(videoProvider('constructor')).toBeUndefined();expect(videoProvider('veo')).toBeUndefined();});
});

describe('sending a request',()=>{
 it('posts once to the interactions endpoint, with the key in a header, stored, as a 9:16 720p video delivered by address',async()=>{
  fetchMock.mockResolvedValueOnce(done({uri:API+'/files/file-xyz_9:download?alt=media'}));
  const result=await omni.start(key,ask());
  expect(result).toEqual({interactionId:'int_abc123',usage:{outputTokens:23168,inputTokens:1482},file:{kind:'file',fileId:'file-xyz_9'}});
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url,init]=fetchMock.mock.calls[0]!,body=JSON.parse(init.body);
  expect(url).toBe(API+'/interactions');expect(init.method).toBe('POST');expect(init.redirect).toBe('error');expect(init.headers).toEqual({'x-goog-api-key':key,'Content-Type':'application/json'});
  expect(body).toEqual({model:'gemini-omni-1.2-flash',input:[{type:'image',data:png.toString('base64'),mime_type:'image/png'},{type:'text',text:'A slow push-in on a tube of sunscreen.'}],store:true,response_format:{type:'video',aspect_ratio:'9:16',duration:'4s',resolution:'720p',delivery:'uri'}});
  expect(init.body).not.toContain(key);
 });
 it('continues an earlier request by its ID and takes a short file name as well as a full address',async()=>{
  fetchMock.mockResolvedValueOnce(done({uri:'files/abc-123'}));
  expect((await omni.start(key,ask({extend:'int_first',images:[],seconds:10}))).file).toEqual({kind:'file',fileId:'abc-123'});
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body).previous_interaction_id).toBe('int_first');
 });
 it('takes a video sent inline',async()=>{
  fetchMock.mockResolvedValueOnce(done({data:Buffer.from('mp4-bytes').toString('base64')}));
  expect((await omni.start(key,ask())).file).toEqual({kind:'inline',bytes:Buffer.from('mp4-bytes')});
 });
 it('refuses inside Maple, sending nothing, what the provider does not take',async()=>{
  for(const [request,words] of [[ask({seconds:2}),/3 to 15 whole seconds/],[ask({seconds:16}),/3 to 15/],[ask({seconds:4.5}),/whole seconds/],[ask({images:Array(7).fill({mime:'image/png',bytes:png})}),/at most 6 images/],
   [ask({images:[{mime:'image/png',bytes:Buffer.alloc(15*1024*1024)}]}),/too large to send together/],[ask({prompt:'x'.repeat(12001)}),/too long/],[ask({extend:'not an id'}),/take to continue/]] as const){
   const error=await failure(omni.start(key,request));expect(error.kind).toBe('unsent');expect(error.message).toMatch(words);
  }
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it('waits for a request Google is still working on, reading it by its ID and sending nothing again',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({id:'int_slow',status:'in_progress'})).mockResolvedValueOnce(Response.json({id:'int_slow',status:'in_progress'})).mockResolvedValueOnce(done({uri:'files/slow-1'},{id:'int_slow'}));
  expect(await omni.start(key,ask())).toMatchObject({interactionId:'int_slow',file:{kind:'file',fileId:'slow-1'}});
  expect(fetchMock.mock.calls.map(call=>[call[1].method??'GET',call[0]])).toEqual([['POST',API+'/interactions'],['GET',API+'/interactions/int_slow'],['GET',API+'/interactions/int_slow']]);
 });
 it('never reports a request Google accepted as refused or not charged: a failing poll ends as uncertain, with the ID kept',async()=>{
  // Google accepts the request, then answers the next read with a refusal of its own (a limit, a balance, a blocked key).
  for(const [status,error] of [[429,{status:'RESOURCE_EXHAUSTED',message:'Quota exceeded.'}],[402,{message:'Your prepayment credits are depleted.'}],[403,{status:'PERMISSION_DENIED',message:'Denied.'}],[400,{status:'INVALID_ARGUMENT',message:'The prompt was blocked by safety filters.'}],[503,{status:'UNAVAILABLE',message:'Try later.'}]] as const){
   fetchMock.mockReset();fetchMock.mockResolvedValueOnce(Response.json({id:'int_accepted',status:'in_progress'})).mockResolvedValueOnce(Response.json({error},{status}));
   const error_=await failure(omni.start(key,ask()));
   expect([status,error_.kind,error_.detail.interactionId]).toEqual([status,'uncertain','int_accepted']);expect(error_.message).toMatch(/Google accepted this request, and Maple could not read how it ended/);
  }
  // A read that cannot be made at all ends the same way.
  fetchMock.mockReset();fetchMock.mockResolvedValueOnce(Response.json({id:'int_accepted',status:'in_progress'})).mockRejectedValueOnce(new TypeError('fetch failed'));
  expect(await failure(omni.start(key,ask()))).toMatchObject({kind:'uncertain',detail:{interactionId:'int_accepted'}});
  // A status Maple does not know means Google still has the request: it is waited for, not read as finished.
  fetchMock.mockReset();fetchMock.mockResolvedValueOnce(Response.json({id:'int_new',status:'queued'})).mockResolvedValueOnce(done({uri:'files/new-1'},{id:'int_new'}));
  expect(await omni.start(key,ask())).toMatchObject({interactionId:'int_new',file:{kind:'file',fileId:'new-1'}});
 });
 it('gives up as uncertain, keeping the ID, when Google never finishes',async()=>{
  fetchMock.mockImplementation(async()=>Response.json({id:'int_stuck',status:'in_progress'}));
  const error=await failure(omni.start(key,ask()));
  expect(error.kind).toBe('uncertain');expect(error.detail.interactionId).toBe('int_stuck');
  expect(fetchMock.mock.calls.filter(call=>call[1].method==='POST')).toHaveLength(1);
 });
});

describe('how a request can end without a video',()=>{
 const refused=(status:number,error:Record<string,unknown>)=>Response.json({error},{status});
 it('names a depleted prepaid balance, says nothing was charged and what to do',async()=>{
  fetchMock.mockResolvedValueOnce(refused(402,{code:402,message:'Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.'}));
  const error=await failure(omni.start(key,ask()));
  expect(error.kind).toBe('no_balance');expect(error.detail.httpStatus).toBe(402);
  expect(error.message).toMatch(/prepaid balance cannot cover this request.*charged nothing \(HTTP 402\)\. Add credit in Google AI Studio.*shorter clip may still fit.*prepayment credits are depleted/);
 });
 it('tells a blocked prompt, a refused key, a missing model, a limit and another refusal apart',async()=>{
  const cases:[number,Record<string,unknown>,string,RegExp][]=[
   [400,{status:'INVALID_ARGUMENT',message:'The prompt was blocked by safety filters.'},'filtered',/safety filter blocked this request \(HTTP 400: INVALID_ARGUMENT\)/],
   [400,{status:'INVALID_ARGUMENT',message:'API key not valid. Please pass a valid API key.'},'refused',/did not accept your API key/],
   [403,{status:'PERMISSION_DENIED',message:'Denied.'},'refused',/did not accept your API key.*\(HTTP 403: PERMISSION_DENIED\).*paid tier/],
   [404,{status:'NOT_FOUND',message:'models/gemini-omni-1.2-flash is not found.'},'refused',/did not find the video model/],
   [429,{status:'RESOURCE_EXHAUSTED',message:'Quota exceeded.'},'refused',/a limit of your account was reached \(HTTP 429: RESOURCE_EXHAUSTED\)/],
   [400,{status:'INVALID_ARGUMENT',message:'duration must be between 3s and 15s'},'refused',/refused this request \(HTTP 400: INVALID_ARGUMENT\).*duration must be/],
   [503,{status:'UNAVAILABLE',message:'Try later.'},'failed',/answered with an error \(HTTP 503: UNAVAILABLE\)\. Maple cannot see whether Google charged/]];
  for(const [status,body,kind,words] of cases){fetchMock.mockResolvedValueOnce(refused(status,body));const error=await failure(omni.start(key,ask()));expect([status,error.kind]).toEqual([status,kind]);expect(error.message).toMatch(words);expect(error.message).not.toContain(key);}
 });
 it('reports a request that completed without a video as filtered, with what Google reported',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({id:'int_none',status:'completed',usage:{total_output_tokens:0,total_input_tokens:900},steps:[{content:[{type:'text',text:'I cannot create that.'}]}]}));
  const error=await failure(omni.start(key,ask()));
  expect(error.kind).toBe('filtered');expect(error.detail).toEqual({interactionId:'int_none',usage:{outputTokens:0,inputTokens:900}});expect(error.message).not.toMatch(/may have been charged/);
 });
 it('does not call an answer filtered when it has no video and does not say the request completed',async()=>{
  // Nothing is known of how such a request ended, so it is not reported as blocked, which would read as not charged.
  fetchMock.mockResolvedValueOnce(Response.json({id:'int_blank',usage:{total_output_tokens:0,total_input_tokens:900}}));
  const error=await failure(omni.start(key,ask()));
  expect(error.kind).toBe('uncertain');expect(error.detail).toEqual({interactionId:'int_blank',usage:{outputTokens:0,inputTokens:900}});expect(error.message).toMatch(/without saying how this request ended\. Maple cannot see whether it was charged/);
 });
 it('tells its caller the request\'s ID as soon as Google gives one, before the wait for the video',async()=>{
  const told:string[]=[];
  fetchMock.mockResolvedValueOnce(Response.json({id:'int_early',status:'in_progress'})).mockImplementationOnce(async()=>{expect(told).toEqual(['int_early']);return Response.json({id:'int_early',status:'failed',error:{message:'Internal error.'}});});
  const error=await failure(omni.start(key,ask(),id=>{told.push(id);}));
  expect(error.kind).toBe('failed');expect(told).toEqual(['int_early']);
  // A refused request has no ID to tell.
  fetchMock.mockResolvedValueOnce(refused(429,{status:'RESOURCE_EXHAUSTED',message:'Quota exceeded.'}));
  await failure(omni.start(key,ask(),id=>{told.push(id);}));expect(told).toEqual(['int_early']);
 });
 it('reports a failed generation as failed',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({id:'int_bad',status:'failed',error:{message:'Internal error.'}}));
  const error=await failure(omni.start(key,ask()));expect(error.kind).toBe('failed');expect(error.detail.interactionId).toBe('int_bad');
 });
 it('treats a connection that was never made as unsent and any other silence as uncertain',async()=>{
  fetchMock.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'),{cause:{code:'ENOTFOUND'}}));
  expect((await failure(omni.start(key,ask()))).kind).toBe('unsent');
  fetchMock.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'),{cause:{code:'ECONNRESET'}}));
  expect((await failure(omni.start(key,ask()))).kind).toBe('uncertain');
  fetchMock.mockRejectedValueOnce(new DOMException('The operation timed out.','TimeoutError'));
  expect((await failure(omni.start(key,ask()))).kind).toBe('uncertain');
  fetchMock.mockResolvedValueOnce(new Response('not json'));
  expect((await failure(omni.start(key,ask()))).kind).toBe('uncertain');
 });
 it('never fetches an address the reply names: a video anywhere but Google\'s own files is not read',async()=>{
  for(const uri of ['https://example.com/files/abc:download?alt=media','http://generativelanguage.googleapis.com/v1beta/files/abc','https://generativelanguage.googleapis.com.example.com/v1beta/files/abc','file:///etc/passwd']){
   fetchMock.mockResolvedValueOnce(done({uri}));const error=await failure(omni.start(key,ask()));expect(error.kind).toBe('failed');expect(error.message).toMatch(/an address Maple does not read/);
  }
  expect(fetchMock).toHaveBeenCalledTimes(4);
 });
});

describe('fetching the video',()=>{
 it('waits until the file is ready, then downloads it from an address Maple builds itself',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({state:'PROCESSING'})).mockResolvedValueOnce(Response.json({state:'ACTIVE'})).mockResolvedValueOnce(new Response(Buffer.from('the-video')));
  expect(await omni.fetch(key,{kind:'file',fileId:'file-1'},1024)).toEqual(Buffer.from('the-video'));
  expect(fetchMock.mock.calls.map(call=>call[0])).toEqual([API+'/files/file-1',API+'/files/file-1',API+'/files/file-1:download?alt=media']);
  for(const call of fetchMock.mock.calls)expect(call[1].headers).toEqual({'x-goog-api-key':key});
 });
 it('follows a redirect only to Google\'s own hosts over HTTPS, and sends the key only to the API host',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({state:'ACTIVE'})).mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://storage.googleapis.com/bucket/video.mp4?sig=1'}})).mockResolvedValueOnce(new Response(Buffer.from('redirected')));
  expect(await omni.fetch(key,{kind:'file',fileId:'file-2'},1024)).toEqual(Buffer.from('redirected'));
  expect(fetchMock.mock.calls[2]![0]).toBe('https://storage.googleapis.com/bucket/video.mp4?sig=1');expect(fetchMock.mock.calls[2]![1].headers).toEqual({});expect(fetchMock.mock.calls[2]![1].redirect).toBe('manual');
  for(const location of ['https://example.com/video.mp4','http://storage.googleapis.com/video.mp4','https://googleapis.com.example.org/video.mp4']){
   fetchMock.mockReset();fetchMock.mockResolvedValueOnce(Response.json({state:'ACTIVE'})).mockResolvedValueOnce(new Response(null,{status:302,headers:{location}}));
   const error=await failure(omni.fetch(key,{kind:'file',fileId:'file-3'},1024));
   expect(error.kind).toBe('failed');expect(error.message).toMatch(/an address Maple does not download from\. Google keeps the file for 48 hours/);expect(fetchMock).toHaveBeenCalledTimes(2);
  }
 });
 it('refuses a video larger than the limit, a file Google could not prepare and one that is never ready',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({state:'ACTIVE'})).mockResolvedValueOnce(new Response(Buffer.alloc(2048)));
  expect((await failure(omni.fetch(key,{kind:'file',fileId:'big'},1024))).message).toMatch(/larger than Maple stores/);
  fetchMock.mockResolvedValueOnce(Response.json({state:'FAILED'}));
  expect((await failure(omni.fetch(key,{kind:'file',fileId:'broken'},1024))).message).toMatch(/could not prepare the video file/);
  fetchMock.mockReset();fetchMock.mockImplementation(async()=>Response.json({state:'PROCESSING'}));
  expect((await failure(omni.fetch(key,{kind:'file',fileId:'never'},1024))).message).toMatch(/not ready when Maple stopped waiting/);expect(fetchMock).toHaveBeenCalledTimes(4);
  expect((await failure(omni.fetch(key,{kind:'inline',bytes:Buffer.alloc(2048)},1024))).message).toMatch(/larger than Maple stores/);
  expect(await omni.fetch(key,{kind:'inline',bytes:Buffer.from('small')},1024)).toEqual(Buffer.from('small'));
 });
});

describe('reading an earlier request',()=>{
 it('reads by ID with a GET and sends nothing new',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({id:'int_abc123',status:'in_progress'}));
  expect(await omni.read(key,'int_abc123')).toEqual({state:'running'});
  // A status Maple does not know is still being made, never "completed without a video".
  fetchMock.mockResolvedValueOnce(Response.json({id:'int_abc123',status:'queued'}));
  expect(await omni.read(key,'int_abc123')).toEqual({state:'running'});
  fetchMock.mockResolvedValueOnce(done({uri:'files/late-1'}));
  expect(await omni.read(key,'int_abc123')).toEqual({state:'done',result:{interactionId:'int_abc123',usage:{outputTokens:23168,inputTokens:1482},file:{kind:'file',fileId:'late-1'}}});
  for(const call of fetchMock.mock.calls){expect(call[0]).toBe(API+'/interactions/int_abc123');expect(call[1].method).toBeUndefined();}
  expect((await failure(omni.read(key,'../models'))).kind).toBe('unsent');expect(fetchMock).toHaveBeenCalledTimes(3);
 });
});

describe('the transcript of a talking take',()=>{
 it('sends the clip itself to a small model on the same key and returns only the spoken words',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({candidates:[{content:{parts:[{text:' Sunscreen that feels heavy?\nTry this one. '}]}}],usageMetadata:{totalTokenCount:4321}}));
  expect(await omni.transcribe!.run(key,Buffer.from('mp4'))).toEqual({text:'Sunscreen that feels heavy? Try this one.',tokens:4321});
  const [url,init]=fetchMock.mock.calls[0]!,body=JSON.parse(init.body);
  expect(url).toBe(API+'/models/gemini-flash-lite-latest:generateContent');expect(init.headers['x-goog-api-key']).toBe(key);
  expect(body.contents[0].parts[0]).toEqual({inline_data:{mime_type:'video/mp4',data:Buffer.from('mp4').toString('base64')}});
  fetchMock.mockResolvedValueOnce(Response.json({candidates:[{content:{parts:[{text:'NONE'}]}}]}));
  expect(await omni.transcribe!.run(key,Buffer.from('mp4'))).toEqual({text:''});
 });
 it('is costed at a few tenths of a cent and refuses a clip too large to send',async()=>{
  expect(omni.transcribe!.estimateMicros(30)).toBe(2700+1250);
  expect((await failure(omni.transcribe!.run(key,Buffer.alloc(14*1024*1024+1)))).kind).toBe('unsent');expect(fetchMock).not.toHaveBeenCalled();
 });
});
