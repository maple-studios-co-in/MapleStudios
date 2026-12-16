import { NextResponse, type NextRequest } from "next/server";

import { findRedirect } from "@/lib/admin/cms/redirects";
import { isContentHost } from "@/lib/content-host";

/**
 * Redirects managed in the console (/admin/seo → Redirects).
 *
 * Node runtime so the table can be read from the store; the lookup itself is
 * an in-memory Map hit (see lib/admin/cms/redirects.ts). Anything unexpected
 * falls through to the page — this runs on every page request, so it must
 * never be the thing that breaks one.
 */
export const config = {
  runtime: "nodejs",
  matcher: [
    "/((?!_next/|api/|admin|favicon\\.ico).*)",
    // Retain the existing denial on the agency's catch-all API proxy.
    "/api/v2/:resource",
    // Also check APIs, the console and static files on the product host only. Content's own API is left out: all of it
    // is allowed there, and a request that passes through here is held in memory and cut at 10 MB, which would break uploads.
    { source: "/((?!api/v2/content/).*)", has: [{ type: "host", value: "content\\.(?:maplestudios\\.ai|localhost)\\.?" }] },
  ],
};

/**
 * The origin the visitor actually used. Next needs an absolute Location, but
 * its own request URL is the internal address nginx proxies to (and whether
 * Next turns that back into a relative path depends on how the server was
 * started). nginx passes the public Host and the scheme, so build on those; a
 * Host that isn't a plain hostname can't shape the redirect.
 */
function publicOrigin(req: NextRequest): string {
  const host = req.headers.get("host") ?? "";
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return req.nextUrl.origin;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return `${proto === "https" || proto === "http" ? proto : req.nextUrl.protocol.replace(":", "")}://${host}`;
}

const productAsset = /^\/(?:content-site\/(?:slide-0[1-5]\.svg|share\.png|icon\.svg)|brand\/maple-mark\.png|downloads\/maple-content-figma\.zip|fonts\/[\w-]+\.woff2)$/;
// What an invited person's workspace is made of. Every address is still checked for who is asking, here as on maplestudios.ai:
// this list only keeps clients, leads, staff, pay and the website's own console off the product's address.
const workspacePage = /^\/admin\/(?:content(?:\/[\w/-]*)?|connections|invites)$/;
const workspaceApi = /^\/api\/(?:admin\/session|account\/forgot|v2\/team\/notifications(?:\/[\w-]+)?)$/;
const workspaceRead = /^\/api\/v2\/(?:waitlist|business\/projects(?:\/[a-f\d]{24})?|admin\/social\/(?:accounts|posts))$/;

function productHost(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const read = req.method === "GET" || req.method === "HEAD";
  if ((read && path === "/") || (req.method === "POST" && path === "/api/waitlist")) {
    const url = req.nextUrl.clone();
    url.pathname = read ? "/content-site" : "/content-site/join";
    url.search = "";
    return NextResponse.rewrite(url);
  }
  if (read && /^\/admin(?:\/my-workspace)?\/?$/.test(path)) return NextResponse.redirect(new URL("/admin/content", publicOrigin(req)), 307);
  // An encoded slash, backslash or dot could name another address once the proxy decodes it.
  const plain = !/%(?:2e|2f|5c)/i.test(path);
  const allowed = plain && (workspaceApi.test(path) || (read && (path === "/privacy" || path === "/terms" || path.startsWith("/_next/static/")
    || productAsset.test(path) || workspacePage.test(path) || workspaceRead.test(path))));
  return allowed ? NextResponse.next() : new NextResponse(null, { status: 404 });
}

export async function middleware(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  if (isContentHost(host)) return productHost(req);

  // The catch-all proxy decodes path segments and Express ignores case.
  // Keep other API requests out of the CMS redirect lookup as before.
  if (req.nextUrl.pathname.startsWith("/api/v2/")) {
    let resource;
    try {
      resource = decodeURIComponent(req.nextUrl.pathname.slice("/api/v2/".length));
    } catch {
      return NextResponse.next();
    }
    // People ask for an invite on the product's own address. The owner reads the requests from the console.
    if (!/^waitlist\/?$/i.test(resource) || req.method === "GET") return NextResponse.next();
    return NextResponse.json(
      { error: "This endpoint has no registered access policy.", code: "FORBIDDEN", requestId: crypto.randomUUID() },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  // When Next binds to 127.0.0.1 it normalizes the rewrite origin to
  // localhost and proxies the request back to itself with the original Host.
  // Only accept those two destinations on that loopback hop.
  if (/^localhost(?::\d+)?$/.test(host) && isContentHost(req.headers.get("x-forwarded-host")) &&
    ((req.nextUrl.pathname === "/content-site" && ["GET", "HEAD"].includes(req.method)) ||
     (req.nextUrl.pathname === "/content-site/join" && req.method === "POST"))) return NextResponse.next();

  // The rewrite destinations and samples have no public agency routes.
  if (/^\/content-site(?:\/|$)/i.test(req.nextUrl.pathname)) return new NextResponse(null, { status: 404 });

  try {
    const hit = await findRedirect(req.nextUrl.pathname);
    if (!hit) return NextResponse.next();
    if (!hit.to.startsWith("/")) return NextResponse.redirect(hit.to, hit.code);
    // A target without its own query keeps the visitor's.
    const target = new URL(hit.to, publicOrigin(req));
    if (!hit.to.includes("?")) target.search = req.nextUrl.search;
    return NextResponse.redirect(target, hit.code);
  } catch {
    return NextResponse.next();
  }
}
