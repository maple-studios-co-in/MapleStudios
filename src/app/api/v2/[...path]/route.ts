import { NextResponse } from "next/server";
import { canManageTeamOffers, sessionToken, sameOriginMutation } from "@/lib/admin/access-policy";
import { MAX_SIGNED_OFFER_BYTES } from "@/lib/admin/offer-limits";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
const noStore = { "cache-control": "no-store" };

async function checkSignedUploadAccess(apiBase: string, uploadHeaders: Headers) {
  const unauthorized = () => NextResponse.json(
    { error: "Authentication required.", code: "UNAUTHORIZED" },
    { status: 401, headers: noStore },
  );
  if (!uploadHeaders.has("authorization") && !uploadHeaders.has("x-admin-key")) return unauthorized();

  const headers = new Headers(uploadHeaders);
  headers.delete("content-type");
  headers.delete("content-encoding");
  const identity = await fetch(`${apiBase}/auth/me`, {
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!identity.ok) {
    return new Response(identity.body, {
      status: identity.status,
      headers: { ...noStore, "content-type": identity.headers.get("content-type") || "application/json" },
    });
  }
  const { admin } = await identity.json();
  if (!admin) return unauthorized();
  if (!canManageTeamOffers(admin)) {
    return NextResponse.json(
      { error: "Use a personal owner or admin account to upload a signed offer.", code: "FORBIDDEN" },
      { status: 403, headers: noStore },
    );
  }
  return null;
}

async function signedPdfBody(req: Request) {
  if (Number(req.headers.get("content-length")) > MAX_SIGNED_OFFER_BYTES)
    return null;
  const reader = req.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_SIGNED_OFFER_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function proxy(req: Request, { params }: Context) {
  const { path } = await params;
  const [group, resource, , file] = path.map((part) => part.toLowerCase());
  const offers = group === "team" && resource === "offers";
  const offerDocument = offers && path.length === 4 && (file === "pdf" || file === "signed");
  const signedUpload = offerDocument && file === "signed" && req.method === "PUT";
  const errorHeaders = offers ? noStore : undefined;
  const token = sessionToken(req.headers.get("cookie"));
  if (token && !sameOriginMutation(req))
    return NextResponse.json(
      { error: "Request origin was not accepted." },
      { status: 403, headers: errorHeaders },
    );
  const headers = new Headers();
  const requestHeaders = ["content-type", "x-forwarded-for", "user-agent"];
  if (signedUpload) requestHeaders.push("content-encoding");
  for (const name of requestHeaders) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (token) headers.set("authorization", `Bearer ${token}`);
  else
    for (const name of ["authorization", "x-admin-key"]) {
      const value = req.headers.get(name);
      if (value) headers.set(name, value);
    }
  try {
    const apiBase = `${process.env.GROWTH_API_ORIGIN || "http://127.0.0.1:4006"}/api/v1`;
    if (signedUpload) {
      const denied = await checkSignedUploadAccess(apiBase, headers);
      if (denied) return denied;
    }
    const body = signedUpload
      ? await signedPdfBody(req)
      : ["GET", "HEAD"].includes(req.method)
        ? undefined
        : await req.arrayBuffer();
    if (body === null)
      return NextResponse.json(
        { error: "The signed PDF exceeds 2 MiB.", code: "PAYLOAD_TOO_LARGE" },
        { status: 413, headers: errorHeaders },
      );
    const response = await fetch(
      `${apiBase}/${path.map(encodeURIComponent).join("/")}${new URL(req.url).search}`,
      {
        method: req.method,
        headers,
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      },
    );
    const responseHeaders = new Headers({
      "content-type": response.headers.get("content-type") || "application/json",
      ...noStore,
    });
    const forwardedHeaders = ["content-disposition"];
    if (offerDocument) {
      forwardedHeaders.push("x-content-type-options", "content-security-policy");
      if (!response.headers.has("content-encoding")) forwardedHeaders.push("content-length");
    }
    for (const name of forwardedHeaders) {
      const value = response.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(response.body, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      { error: "The service is temporarily unavailable." },
      { status: 503, headers: errorHeaders },
    );
  }
}
export {
  proxy as GET,
  proxy as POST,
  proxy as PATCH,
  proxy as PUT,
  proxy as DELETE,
};
