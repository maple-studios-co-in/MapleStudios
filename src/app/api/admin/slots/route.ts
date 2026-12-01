import { NextResponse } from 'next/server';
import { studioProxy } from '@/lib/admin/studio-proxy';
export const dynamic='force-dynamic';
export async function GET(req:Request) {return studioProxy(req,'/admin/slots');}
export async function POST(req:Request) {
  let body; try {body=await req.json();}catch{return NextResponse.json({error:'Invalid JSON body.'},{status:400});}
  return studioProxy(req,'/admin/slots',body);
}
export async function DELETE(req:Request) {
  const query=new URL(req.url).searchParams;const id=query.get('id');
  if(!id) return NextResponse.json({error:'id is required.'},{status:400});
  const extra=new URLSearchParams();
  if(query.get('free')==='1')extra.set('free','true');
  if(query.get('expectedBooking'))extra.set('expectedBooking',query.get('expectedBooking')!);
  return studioProxy(req,'/admin/slots/'+encodeURIComponent(id)+'?'+extra);
}
