import { NextResponse } from 'next/server';
import { growthRequest, GrowthError } from '../growth-server';
import { sameOriginMutation, sessionToken } from './access-policy';

/** The authoritative API evaluates current action permissions, mixed bodies and record scopes. */
export async function studioProxy(req: Request, path: string, body?: unknown) {
  const headers = {'cache-control':'private, no-store'};
  if (sessionToken(req.headers.get('cookie')) && !sameOriginMutation(req))
    return NextResponse.json({error:'Request origin was not accepted.'},{status:403,headers});
  try {
    if(req.method==='GET' && path==='/admin/inquiries') {
      const inquiries:unknown[]=[];let page=1;let pages=1;
      do {const result=await growthRequest<{inquiries:unknown[];meta:{pages:number}}>(`/admin/inquiries?limit=100&page=${page}`);inquiries.push(...result.inquiries);pages=result.meta.pages;page++;}while(page<=pages);
      return NextResponse.json({inquiries},{headers});
    }
    const result=await growthRequest(path,{method:req.method,...(body===undefined?{}:{body:JSON.stringify(body)})});
    return NextResponse.json(result,{headers});
  } catch(error) {
    return NextResponse.json({error:error instanceof GrowthError?error.message:'The service is temporarily unavailable.'},{status:error instanceof GrowthError?error.status:503,headers});
  }
}
