import {sameOriginMutation} from '@/lib/admin/access-policy';
export const dynamic='force-dynamic';
export async function POST(req:Request){
 const headers={'cache-control':'no-store','content-type':'application/json'};
 const fail=(error:string,status:number)=>Response.json({error},{status,headers});
 if(!sameOriginMutation(req))return fail('Request origin was not accepted.',403);
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return fail('Use JSON.',415);
 const reader=req.body?.getReader();if(!reader)return fail('Missing request.',400);
 let size=0;const parts:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return fail('Request too large.',413);}parts.push(value);}}finally{reader.releaseLock();}
 const body=Buffer.concat(parts);
 try{const upstream=await fetch(`${process.env.GROWTH_API_ORIGIN||'http://127.0.0.1:4006'}/api/v1/auth/employee-setup`,{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':req.headers.get('x-forwarded-for')||'127.0.0.1'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});return new Response(upstream.body,{status:upstream.status,headers});}catch{return fail('Setup is unavailable. Please try again shortly.',503);}
}
