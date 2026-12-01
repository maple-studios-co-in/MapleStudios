import { NextResponse } from 'next/server';
import { growthRequest, GrowthError } from '../../growth-server';
import { cmsPermissions, sameOriginMutation, sessionToken, type CmsPermission } from '../access-policy';
export async function denyForPermissions(req:Request,permissions:CmsPermission[]):Promise<NextResponse|null>{
 if(sessionToken(req.headers.get('cookie'))&&!sameOriginMutation(req))return NextResponse.json({error:'Request origin was not accepted.'},{status:403});
 try{for(const permission of permissions)await growthRequest('/access/authorize',{method:'POST',body:JSON.stringify(permission)});return null;}
 catch(error){return NextResponse.json({error:error instanceof GrowthError?error.message:'Unable to verify your session.'},{status:error instanceof GrowthError?error.status:503});}
}
const requestPermissions=new WeakMap<Request,CmsPermission[]>();
export async function denyIfUnauthorized(req:Request):Promise<NextResponse|null>{
 let permissions=requestPermissions.get(req);
 if(permissions)return denyForPermissions(req,permissions);
 try{
   const body=req.headers.get('content-type')?.includes('application/json')?await req.clone().json().catch(()=>({})):{};
   permissions=cmsPermissions(new URL(req.url).pathname,req.method,body);
   requestPermissions.set(req,permissions);
 }catch{return NextResponse.json({error:'Unknown protected CMS route.'},{status:403});}
 return denyForPermissions(req,permissions);
}
export async function readJson<T>(req:Request):Promise<T>{try{return await req.json() as T;}catch{return {} as T;}}
