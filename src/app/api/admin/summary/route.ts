import { studioProxy } from '@/lib/admin/studio-proxy';
export const dynamic='force-dynamic';
/** Authoritative summary omits every section the current user cannot read. */
export async function GET(req:Request) {return studioProxy(req,'/admin/summary');}
