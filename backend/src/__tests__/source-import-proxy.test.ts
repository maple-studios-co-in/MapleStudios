import { afterEach, expect, it, vi } from 'vitest';
import { GET,POST } from '../../../src/app/api/v2/[...path]/route.js';
const base=['content','projects','a'.repeat(24)],origin='http://localhost:3106';
const context=(tail:string[])=>({params:Promise.resolve({path:[...base,...tail]})});
const req=(tail:string[],body:BodyInit,headers:Record<string,string>={})=>new Request(`${origin}/api/v2/${[...base,...tail].join('/')}`,{method:'POST',headers:{authorization:'Bearer synthetic','content-type':'application/octet-stream','x-source-name':'brief.txt','x-source-mime':'text/plain','x-source-metadata':'%7B%7D','x-topic-revision':'2',...headers},body,...(body instanceof ReadableStream?{duplex:'half'}:{})});
afterEach(()=>vi.restoreAllMocks());
it.each([['source-imports','file'],['ideas','b'.repeat(24),'references']])('streams reference uploads and forwards source provenance headers (%s)',async(...tail)=>{
 vi.spyOn(globalThis,'fetch').mockImplementation(async(_url,options)=>{expect(options?.body).toBeInstanceOf(ReadableStream);const headers=new Headers(options?.headers);expect(headers.get('x-source-name')).toBe('brief.txt');expect(headers.get('x-source-metadata')).toBe('%7B%7D');expect(await new Response(options!.body as ReadableStream).text()).toBe('data');return Response.json({});});
 expect((await POST(req(tail,'data'),context(tail))).status).toBe(200);
});
it('rejects document upload above 10 MiB before reading it',async()=>{
 const fetch=vi.spyOn(globalThis,'fetch');const request=req(['source-imports','file'],'x',{'content-length':String(10*1024*1024+1)});
 expect((await POST(request,context(['source-imports','file']))).status).toBe(413);expect(request.bodyUsed).toBe(false);expect(fetch).not.toHaveBeenCalled();
});
it('preserves private and no-sniff headers for a reference visual download',async()=>{
 vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('png',{headers:{'content-type':'image/png','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",'content-length':'3'}}));
 const tail=['source-imports','c'.repeat(24),'asset'];const result=await GET(new Request(`${origin}/api/v2/${[...base,...tail].join('/')}`),context(tail));
 expect(result.headers.get('cache-control')).toBe('private, no-store');expect(result.headers.get('x-content-type-options')).toBe('nosniff');expect(result.headers.get('content-length')).toBe('3');
});
