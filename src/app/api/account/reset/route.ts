import {forwardAccountLink} from '@/lib/admin/account-link-proxy';
export const dynamic='force-dynamic';
export const POST=(req:Request)=>forwardAccountLink(req,'/api/v1/auth/password-reset','Password reset is unavailable. Please try again shortly.');
