import {afterEach,expect,it,vi} from 'vitest';
import {PUT,POST} from '../../../src/app/api/v2/[...path]/route.js';
const origin='http://localhost:3106',base=['content','projects','a'.repeat(24),'items','b'.repeat(24),'uploads','c'.repeat(24)];
const context=(tail:string[])=>({params:Promise.resolve([...base,...tail]).then(path=>({path}))});
const request=(tail:string[],body:BodyInit,headers:Record<string,string>={},method='PUT')=>new Request(`${origin}/api/v2/${[...base,...tail].join('/')}`,{method,headers:{authorization:'Bearer synthetic','content-type':'application/octet-stream','x-chunk-sha256':'f'.repeat(64),...headers},body,...(body instanceof ReadableStream?{duplex:'half'}:{})});
afterEach(()=>vi.restoreAllMocks());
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
