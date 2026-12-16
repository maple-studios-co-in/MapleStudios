import {afterEach,expect,it,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {researchWeb,researchReservation} from '../modules/content/research.js';
import {researchInput} from '../modules/content/generation-settings.js';
import {reservationMicros,resolveModel} from '../modules/content/model-catalog.js';
const config=researchInput.parse({}),now=new Date('2026-12-01T17:00:00Z');
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();});
function provider(stop_reason='end_turn'){
 vi.stubEnv('ANTHROPIC_API_KEY','research-test-'+randomUUID());
 return vi.spyOn(globalThis,'fetch').mockImplementation(async(url,options)=>{
  if(String(url).includes('/models'))return Response.json({data:[{id:config.model}]});
  const request=JSON.parse(String(options?.body));if(stop_reason==='end_turn')expect(request.max_tokens).toBe(4096);
  return Response.json({stop_reason,content:[{type:'web_search_tool_result',content:[{type:'web_search_result',url:'https://anthropic.com/news/test',title:'Publisher announcement',page_age:'December 1, 2026'}]},{type:'text',text:'A cited announcement.',citations:[{type:'web_search_result_location',url:'https://anthropic.com/news/test',cited_text:'An announcement.'}]}],usage:{input_tokens:29018,output_tokens:2293,server_tool_use:{web_search_requests:3}}});
 });
}
it('allows bounded research output and reserves the same limit for every search round',async()=>{
 provider();const result=await researchWeb(config,now);expect(result.sources).toHaveLength(1);
 expect(researchReservation(config)).toBe(reservationMicros(resolveModel('anthropic',config.model),10000,4096,config.maxSearches));
});
it.each(['max_tokens','pause_turn'])('records why research stopped at %s without another paid call',async reason=>{
 const network=provider(reason);
 await expect(researchWeb(config,now)).rejects.toMatchObject({costMicros:34049,usage:{stop_reason:reason}});
 expect(network.mock.calls.filter(([url])=>String(url).includes('/messages'))).toHaveLength(1);
});
it('uses a brand-specific focus instead of requesting technology news for a saved brand',async()=>{
 const network=provider();
 await researchWeb(config,now,'French press for home brewers',true);
 const call=network.mock.calls.find(([url])=>String(url).includes('/messages'));
 const prompt=JSON.parse(String(call?.[1]?.body)).messages[0].content;
 expect(prompt).toContain('French press for home brewers');
 expect(prompt).not.toContain('AI/technology developments');
});
