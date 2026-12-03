import {afterEach,expect,it,vi} from 'vitest';
import {POST} from '../../../src/app/api/v2/[...path]/route.js';
afterEach(()=>vi.restoreAllMocks());
it.each([['copywriting',210000],['copywriting/estimate',30000],['reel/instagram/draft',30000]])('uses the provider deadline only for generation: %s',async(suffix,deadline)=>{
 const timeout=vi.spyOn(AbortSignal,'timeout');vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({}));
 const path=['content','projects','a'.repeat(24),'items','b'.repeat(24),...suffix.split('/')];
 const request=new Request('http://localhost:3106/api/v2/'+path.join('/'),{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer synthetic'},body:'{}'});
 expect((await POST(request,{params:Promise.resolve({path})})).status).toBe(200);expect(timeout).toHaveBeenCalledWith(deadline);
});
