export const dynamic = 'force-dynamic';
type Context = {params:Promise<{jobId:string;assetId:string}>};
/** Public only through the expiring job/asset capability verified by the API. */
export async function GET(req:Request,{params}:Context){
 const {jobId,assetId}=await params;
 const query=new URL(req.url).searchParams;
 if(!/^[a-f0-9]{24}:instagram:\d+$/.test(jobId)||!/^[a-f0-9]{24}$/.test(assetId)||query.size!==2||!/^\d{13}$/.test(query.get('expires')||'')||!/^[a-f0-9]{64}$/.test(query.get('token')||''))return new Response(null,{status:404});
 try{
  const origin=process.env.GROWTH_API_ORIGIN||'http://127.0.0.1:4006';
  const response=await fetch(`${origin}/api/v1/content-delivery/${encodeURIComponent(jobId)}/${assetId}?${query.toString()}`,{cache:'no-store',redirect:'error',signal:AbortSignal.any([req.signal,AbortSignal.timeout(600000)])});
  const headers=new Headers({'cache-control':'private, no-store','referrer-policy':'no-referrer'});
  for(const name of ['content-type','content-disposition','x-content-type-options','content-security-policy',...(!response.headers.has('content-encoding')?['content-length']:[])]){const value=response.headers.get(name);if(value)headers.set(name,value);}
  return new Response(response.body,{status:response.status,headers});
 }catch{return new Response(null,{status:503,headers:{'cache-control':'no-store'}});}
}
