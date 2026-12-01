import { NextResponse } from 'next/server';
import { studioProxy } from '@/lib/admin/studio-proxy';
export const dynamic='force-dynamic';
export async function GET(req:Request) {return studioProxy(req,'/admin/inquiries'+new URL(req.url).search);}
export async function PATCH(req:Request) {
  let body; try {body=await req.json();}catch{return NextResponse.json({error:'Invalid JSON body.'},{status:400});}
  if(typeof body?.id!=='string') return NextResponse.json({error:'id is required.'},{status:400});
  return studioProxy(req,'/admin/inquiries/'+encodeURIComponent(body.id),{status:body.status});
}
export async function DELETE(req:Request) {
  const id=new URL(req.url).searchParams.get('id');
  if(!id) return NextResponse.json({error:'id is required.'},{status:400});
  return studioProxy(req,'/admin/inquiries/'+encodeURIComponent(id));
}
