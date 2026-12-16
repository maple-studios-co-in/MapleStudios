import { contentOrigin, isContentHost } from "@/lib/content-host";
import { canAccess, type PermissionAccount } from "./permissions";
export type StudioRole = "owner" | "admin" | "member";

export function canManageTeamOffers(account: PermissionAccount): boolean {
  return typeof account?.id === "string" && /^[a-f0-9]{24}$/i.test(account.id)
    && canAccess(account,"offers","read");
}

export function permitsStudio(role: StudioRole, path: string): boolean {
  if (role === "owner") return true;
  if (role === "member") return false;
  try {
    path = decodeURIComponent(path);
  } catch {
    return false;
  }
  return !path.includes("/doc/settings") && !path.includes("/audit");
}
export function sameOriginMutation(req: Request): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return true;
  const origin = req.headers.get("origin");
  try {
    // Proxy requests may carry an internal URL. Use the configured public
    // origin rather than trusting client-controlled forwarding headers.
    // Each address accepts changes from its own pages only: the two share a site, so cookies alone would not keep them apart.
    const host = req.headers.get("host") ?? "";
    const expected = new URL(isContentHost(host) ? contentOrigin(host) : process.env.MAPLE_PUBLIC_ORIGIN || req.url);
    return ["http:", "https:"].includes(expected.protocol) && origin === expected.origin;
  } catch {
    return false;
  }
}
export function sessionToken(cookie: string | null): string | undefined {
  return cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith("maple-session="))
    ?.slice("maple-session=".length);
}

export type CmsPermission = {resource:string;action:string};
const websiteCollections=['portfolio','video','blog','services','categories','testimonials','press','recommendations','careers'];
export function cmsResource(collection:string):string {
  if(websiteCollections.includes(collection))return 'website.'+collection;
  if(collection==='contacts')return 'inquiries';
  if(collection==='newsletter')return 'audience.newsletter';
  if(['seo','redirects','media','homepage','settings','site-copy'].includes(collection))return 'site.'+collection;
  if(['audit','dashboard'].includes(collection))return 'cms.'+collection;
  throw new Error('Unknown CMS resource.');
}
/** Exact actions including body-encoded publication, pinning and restore side effects. */
export function cmsPermissions(path:string,method:string,body:Record<string,unknown>={}):CmsPermission[]{
  const parts=decodeURIComponent(path).replace(/\/$/,'').split('/').slice(4);
  if(!parts.length)throw new Error('Unknown CMS route.');
  const methodAllowed=parts[0]==='upload'?parts.length===1&&method==='POST':parts[0]==='dashboard'?parts.length===1&&['GET','HEAD'].includes(method):parts[0]==='doc'?parts.length===2&&['homepage','settings'].includes(parts[1])&&['GET','HEAD','PUT'].includes(method):parts[0]==='site-copy'?(parts.length===1&&['GET','HEAD','POST'].includes(method))||(parts.length===2&&parts[1]==='restore'&&method==='POST'):(parts.length===1&&['GET','HEAD','POST'].includes(method))||(parts.length===2&&parts[1]==='reorder'&&method==='POST')||(parts.length===2&&parts[1]!=='reorder'&&['GET','HEAD','PATCH','DELETE'].includes(method));
  if(!methodAllowed)throw new Error('Unmapped CMS route.');
  const key=parts[0]==='doc'?parts[1]:parts[0]==='upload'?'media':parts[0];
  const resource=cmsResource(key);
  const actions=['read'];
  if(!['GET','HEAD'].includes(method)){
    let action=method==='DELETE'?'delete':method==='POST'?'create':'update';
    if(parts[0]==='upload')action='upload';
    else if(parts.includes('reorder'))action='reorder';
    else if(parts.includes('restore'))action='restore';
    else if(['site-copy','doc'].includes(parts[0]))action='update';
    actions.push(action);
    if(body.status==='archived')actions.push('archive');
    if(key==='contacts'&&body.status==='replied')actions.push('reply');
    if((method==='POST'?body.status==='published'||body.published===true:('status' in body&&['draft','published'].includes(String(body.status)))||'published' in body)||parts[0]==='site-copy')actions.push('publish');
    if(['featured','reelHero','pinned'].some(k=>method==='POST'?body[k]===true:k in body))actions.push('feature');
    if(parts[0]==='video'&&body.reelHero===true)actions.push('update');
    if(key==='newsletter'&&(method==='POST'||'status' in body||'email' in body))actions.push('consent');
  }
  return [...new Set(actions)].map(action=>({resource,action}));
}
