import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {GET,POST} from '../../../src/app/api/webhooks/whatsapp/route';
beforeEach(()=>vi.stubEnv("GROWTH_API_ORIGIN","http://127.0.0.1:4006"));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('preserves signed bytes without forwarding session credentials',async()=>{
 const raw='{ "message": "bytes stay exact" }';let sent='';
 vi.stubGlobal('fetch',vi.fn(async(url,options)=>{expect(String(url)).toBe('http://127.0.0.1:4006/api/v1/webhooks/whatsapp');const h=new Headers(options?.headers);expect(h.get('authorization')).toBeNull();expect(h.get('cookie')).toBeNull();expect(h.get('x-hub-signature-256')).toBe('sha256=test');sent=Buffer.from(options?.body as Uint8Array).toString();return new Response('{"ok":true}',{status:200});}));
 const r=await POST(new Request('https://maplestudios.ai/api/webhooks/whatsapp',{method:'POST',headers:{'content-type':'application/json','x-hub-signature-256':'sha256=test',cookie:'maple-session=private',authorization:'Bearer private'},body:raw}));expect(r.status).toBe(200);expect(sent).toBe(raw);expect(r.headers.get('cache-control')).toContain('no-store');
});
it('rejects oversized streamed or compressed input before forwarding',async()=>{
 let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return new Response('ok');}));
 expect((await POST(new Request('https://maplestudios.ai/api/webhooks/whatsapp',{method:'POST',headers:{'content-type':'application/json'},body:' '.repeat(3*1024*1024+1)}))).status).toBe(413);
 expect((await POST(new Request('https://maplestudios.ai/api/webhooks/whatsapp',{method:'POST',headers:{'content-type':'application/json','content-encoding':'gzip'},body:'bad'}))).status).toBe(415);expect(calls).toBe(0);
});
it('forwards only challenge parameters and returns unavailable on network failure',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(url)=>{const u=new URL(String(url));expect(u.searchParams.get('hub.challenge')).toBe('123');expect(u.searchParams.get('unrelated')).toBeNull();return new Response('123',{headers:{'content-type':'text/plain'}});}));
 expect(await (await GET(new Request('https://maplestudios.ai/api/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=123&hub.verify_token=test&unrelated=value'))).text()).toBe('123');
 vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('sensitive-network-details');}));const r=await GET(new Request('https://maplestudios.ai/api/webhooks/whatsapp'));expect(r.status).toBe(503);expect(await r.text()).not.toContain('sensitive-network-details');
});
