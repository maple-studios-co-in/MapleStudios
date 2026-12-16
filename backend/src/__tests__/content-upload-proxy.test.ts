import {afterEach,describe,expect,it,vi} from 'vitest';
import {GET,PUT,POST} from '../../../src/app/api/v2/[...path]/route.js';
const origin='http://localhost:3106',base=['content','projects','a'.repeat(24),'items','b'.repeat(24),'uploads','c'.repeat(24)];
const context=(tail:string[])=>({params:Promise.resolve([...base,...tail]).then(path=>({path}))});
const request=(tail:string[],body:BodyInit,headers:Record<string,string>={},method='PUT')=>new Request(`${origin}/api/v2/${[...base,...tail].join('/')}`,{method,headers:{authorization:'Bearer synthetic','content-type':'application/octet-stream','x-chunk-sha256':'f'.repeat(64),...headers},body,...(body instanceof ReadableStream?{duplex:'half'}:{})});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
it('streams bounded video chunks and forwards their integrity header',async()=>{
 const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async(_url,options)=>{
  expect(new Headers(options?.headers).get('x-chunk-sha256')).toBe('f'.repeat(64));
  expect(new Headers(options?.headers).get('content-length')).toBe('4');
  expect(options).toHaveProperty('duplex','half');
  expect(options?.body).toBeInstanceOf(ReadableStream);
  expect(await new Response(options!.body as ReadableStream).text()).toBe('reel');
  return Response.json({upload:{status:'open'}});
 });
 const res=await PUT(request(['chunks','0'],'reel',{'content-length':'4'}),context(['chunks','0']));
 expect(res.status).toBe(200);expect(fetch).toHaveBeenCalledOnce();
});
it('rejects advertised oversize chunks before reading or forwarding',async()=>{
 const fetch=vi.spyOn(globalThis,'fetch');
 const req=request(['chunks','0'],'reel',{'content-length':String(8*1024*1024+1)});
 expect((await PUT(req,context(['chunks','0']))).status).toBe(413);
 expect(req.bodyUsed).toBe(false);expect(fetch).not.toHaveBeenCalled();
});
it('bounds unknown-length chunk streams and reports payload errors',async()=>{
 const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async(_url,options)=>{await new Response(options!.body as ReadableStream).arrayBuffer();return Response.json({});});
 let cancelled=false,pulls=0;
 const stream=new ReadableStream<Uint8Array>({pull(controller){if(pulls++===10){controller.close();return;}controller.enqueue(new Uint8Array(1024*1024));},cancel(){cancelled=true;}},{highWaterMark:0});
 const result=await PUT(request(['chunks','0'],stream),context(['chunks','0']));
 expect(result.status).toBe(413);expect(fetch).toHaveBeenCalledOnce();expect(cancelled).toBe(true);
});
it('allows a longer bounded completion request and preserves asynchronous status',async()=>{
 const timeout=vi.spyOn(AbortSignal,'timeout');
 vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({upload:{status:'completing'}},{status:202}));
 expect((await POST(request(['complete'],'{}',{'content-type':'application/json'},'POST'),context(['complete']))).status).toBe(202);
 expect(timeout).toHaveBeenCalledWith(120000);
});

it('keeps a backpressured asset download alive beyond 30 seconds while honoring client cancellation',async()=>{
 vi.useFakeTimers();
 const timeout=vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{const controller=new AbortController();setTimeout(()=>controller.abort(new Error('Download deadline exceeded')),ms);return controller.signal;});
 let upstream:AbortSignal|null|undefined;
 const stream=new ReadableStream<Uint8Array>({start(controller){vi.spyOn(globalThis,'fetch').mockImplementation(async(_url,options)=>{upstream=options?.signal;upstream?.addEventListener('abort',()=>controller.error(new Error('Download cancelled')),{once:true});return new Response(stream,{headers:{'content-type':'video/mp4'}});});}},{highWaterMark:0});
 const client=new AbortController(),path=['content','projects','a'.repeat(24),'assets','b'.repeat(24)];
 const response=await GET(new Request(`${origin}/api/v2/${path.join('/')}`,{signal:client.signal}),{params:Promise.resolve({path})});
 await vi.advanceTimersByTimeAsync(31000);
 expect(upstream?.aborted).toBe(false);
 expect(timeout).toHaveBeenCalledWith(600000);
 client.abort();expect(upstream?.aborted).toBe(true);
 await expect(response.arrayBuffer()).rejects.toThrow('Download cancelled');
});
it.each([['HEAD',600000],['POST',30000]] as const)('uses the asset deadline only for read methods (%s)',async(method,deadline)=>{
 const timeout=vi.spyOn(AbortSignal,'timeout');
 vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(null));
 const path=['content','projects','a'.repeat(24),'assets','b'.repeat(24)];
 await GET(new Request(`${origin}/api/v2/${path.join('/')}`,{method}),{params:Promise.resolve({path})});
 expect(timeout).toHaveBeenCalledWith(deadline);
});
describe('files sent through Claude\u2019s connection',()=>{
 const reel=['content','connector','reels','a'.repeat(24),'b'.repeat(24),'instagram'],part=[...reel,'video','c'.repeat(24),'parts','0','f'.repeat(64)];
 const send=(path:string[],method:'PUT'|'POST',body:BodyInit,headers:Record<string,string>={})=>(method==='PUT'?PUT:POST)(new Request(`${origin}/api/v2/${path.join('/')}`,{method,headers:{authorization:'Bearer synthetic','content-type':'application/octet-stream',...headers},body,...(body instanceof ReadableStream?{duplex:'half'}:{})} as RequestInit),{params:Promise.resolve({path})});
 it('streams a video part with the longer time limit instead of holding it in memory',async()=>{
  const timeout=vi.spyOn(AbortSignal,'timeout');
  const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async(_url,options)=>{expect(options?.body).toBeInstanceOf(ReadableStream);expect(await new Response(options!.body as ReadableStream).text()).toBe('reel');return Response.json({});});
  expect((await send(part,'PUT','reel',{'content-length':'4'})).status).toBe(200);
  expect(fetch).toHaveBeenCalledOnce();expect(timeout).toHaveBeenCalledWith(120000);
 });
 it('refuses a part over 8 MiB, announced or not',async()=>{
  const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async(_url,options)=>{await new Response(options!.body as ReadableStream).arrayBuffer();return Response.json({});});
  expect((await send(part,'PUT','reel',{'content-length':String(8*1024*1024+1)})).status).toBe(413);expect(fetch).not.toHaveBeenCalled();
  let pulls=0;const stream=new ReadableStream<Uint8Array>({pull(controller){if(pulls++===10){controller.close();return;}controller.enqueue(new Uint8Array(1024*1024));}},{highWaterMark:0});
  expect((await send(part,'PUT',stream)).status).toBe(413);
 });
 it('gives finishing a video and sending a still the longer limit, and nothing else',async()=>{
  const timeout=vi.spyOn(AbortSignal,'timeout');vi.spyOn(globalThis,'fetch').mockImplementation(async()=>Response.json({}));
  await send([...reel,'video','c'.repeat(24),'complete'],'POST','{}');expect(timeout).toHaveBeenLastCalledWith(120000);
  await send([...reel,'stills','3'],'POST','picture');expect(timeout).toHaveBeenLastCalledWith(120000);
  await send([...reel,'notes'],'POST','{}');expect(timeout).toHaveBeenLastCalledWith(30000);
 });
});
