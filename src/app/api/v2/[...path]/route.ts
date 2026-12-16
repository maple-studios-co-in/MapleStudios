import { canAccess } from "@/lib/admin/permissions";
import { NextResponse } from "next/server";
import { sessionToken, sameOriginMutation } from "@/lib/admin/access-policy";
import { MAX_SIGNED_OFFER_BYTES } from "@/lib/admin/offer-limits";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
const noStore = { "cache-control": "no-store" };

async function checkSignedUploadAccess(apiBase: string, uploadHeaders: Headers, personal:boolean) {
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
  if (!/^[a-f0-9]{24}$/i.test(admin.id) || !canAccess(admin,"offers","upload")) {
    return NextResponse.json(
      { error: "Signed offer upload permission is required.", code: "FORBIDDEN" },
      { status: 403, headers: noStore },
    );
  }
  if(!personal){const checked=await fetch(`${apiBase}/access/authorize`,{method:"POST",headers:new Headers({...Object.fromEntries(headers),"content-type":"application/json"}),body:JSON.stringify({resource:"offers",action:"upload"}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});if(!checked.ok)return new Response(checked.body,{status:checked.status,headers:{...noStore,"content-type":"application/json"}});}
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
  const normalizedPath = path.map((part) => part.toLowerCase());
  const [group, resource, , file] = normalizedPath;
  // Job applications enter only through /api/careers/apply, which checks that the vacancy is open.
  if (group === "careers") return NextResponse.json({ error: "Not found.", code: "NOT_FOUND" }, { status: 404, headers: noStore });
  const resume = group === "admin" && resource === "applications" && path.length === 4 && file === "resume";
  const personal = group === "team" && resource === "self";
  const personalUpload = personal && path.length === 5 && normalizedPath[2] === "offers" && normalizedPath[4] === "signed" && req.method === "PUT";
  const offers = group === "team" && resource === "offers";
  const offerDocument = (offers && path.length === 4 && (file === "pdf" || file === "signed")) || (personal && path.length === 5 && normalizedPath[2] === "offers" && ["pdf", "signed"].includes(normalizedPath[4]));
  const signedUpload = personalUpload || (offerDocument && file === "signed" && req.method === "PUT");
  const content = group === "content";
  const contentUpload = content && path.length === 6 && resource === "projects"
    && normalizedPath[3] === "items" && normalizedPath[5] === "assets" && req.method === "POST";
  const uploadSession = content && resource === "projects" && normalizedPath[3] === "items" && normalizedPath[5] === "uploads";
  const contentChunk = uploadSession && path.length === 9 && normalizedPath[7] === "chunks" && req.method === "PUT";
  const contentComplete = uploadSession && path.length === 8 && normalizedPath[7] === "complete" && req.method === "POST";
  // Claude's connection sends the same files by its own addresses: .../video/:upload/parts/:index/:sha256, .../video/:upload/complete and .../stills/:revision.
  const connector = content && resource === "connector";
  const connectorPart = connector && req.method === "PUT" && normalizedPath.at(-5) === "video" && normalizedPath.at(-3) === "parts";
  const connectorComplete = connector && req.method === "POST" && normalizedPath.at(-3) === "video" && normalizedPath.at(-1) === "complete";
  const connectorStill = connector && req.method === "POST" && normalizedPath.at(-2) === "stills";
  const sourceFile = content && resource === "projects" && path.length === 5 && normalizedPath[3] === "source-imports" && normalizedPath[4] === "file" && req.method === "POST";
  const sourceVisual = content && resource === "projects" && path.length === 6 && normalizedPath[3] === "ideas" && normalizedPath[5] === "references" && req.method === "POST";
  const sourceAsset = content && resource === "projects" && path.length === 6 && normalizedPath[3] === "source-imports" && normalizedPath[5] === "asset";
  const chunk = contentChunk || connectorPart;
  const streamedUpload = contentUpload || chunk || connectorStill || sourceFile || sourceVisual;
  const maxContentBytes = sourceFile ? 10 * 1024 * 1024 : chunk ? 8 * 1024 * 1024 : 25 * 1024 * 1024;
  const sizeError = sourceFile ? "The document exceeds 10 MiB." : chunk ? "The chunk exceeds 8 MiB." : "The asset exceeds 25 MiB.";
  const contentAsset = sourceAsset || (content && path.length === 5 && resource === "projects" && normalizedPath[3] === "assets");
  const copywriting = content && resource === "projects" && path.length === 6 && normalizedPath[3] === "items" && normalizedPath[5] === "copywriting" && req.method === "POST";
  const timeoutMs = copywriting ? 210000 : contentAsset && ["GET", "HEAD"].includes(req.method) ? 600000 : streamedUpload || contentComplete || connectorComplete ? 120000 : 30000;
  const errorHeaders = offers || personal || content ? noStore : undefined;
  const token = sessionToken(req.headers.get("cookie"));
  if (token && !sameOriginMutation(req))
    return NextResponse.json(
      { error: "Request origin was not accepted." },
      { status: 403, headers: errorHeaders },
    );
  const headers = new Headers();
  const requestHeaders = ["content-type", "x-forwarded-for", "user-agent"];
  if (signedUpload || streamedUpload) requestHeaders.push("content-encoding");
  if (contentChunk) requestHeaders.push("x-chunk-sha256");
  if (sourceFile || sourceVisual) requestHeaders.push("x-source-name", "x-source-mime", "x-source-metadata", "x-topic-revision");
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
  let uploadTooLarge = false;
  try {
    const apiBase = `${process.env.GROWTH_API_ORIGIN || "http://127.0.0.1:4006"}/api/v1`;
    if (signedUpload) {
      const denied = await checkSignedUploadAccess(apiBase, headers, personal);
      if (denied) return denied;
    }
    const uploadLength = req.headers.get("content-length");
    if (streamedUpload && uploadLength !== null && (!/^\d+$/.test(uploadLength) || !Number.isSafeInteger(Number(uploadLength)) || Number(uploadLength) < 1))
      return NextResponse.json({ error: "Invalid asset length.", code: "BAD_REQUEST" }, { status: 400, headers: noStore });
    if (streamedUpload && Number(uploadLength) > maxContentBytes)
      return NextResponse.json({ error: sizeError, code: "PAYLOAD_TOO_LARGE" }, { status: 413, headers: noStore });
    if (streamedUpload && uploadLength !== null) headers.set("content-length", uploadLength);
    let streamedBytes = 0;
    const contentBody = streamedUpload ? req.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        streamedBytes += chunk.byteLength;
        if (streamedBytes > maxContentBytes) {
          uploadTooLarge = true;
          controller.error(new Error(sizeError));
          return;
        }
        controller.enqueue(chunk);
      },
    })) : undefined;
    const body = streamedUpload ? contentBody : signedUpload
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
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(timeoutMs)]),
        ...(streamedUpload ? { duplex: "half" } : {}),
        redirect: "error",
      } as RequestInit,
    );
    const responseHeaders = new Headers({
      "content-type": response.headers.get("content-type") || "application/json",
      ...noStore,
    });
    const forwardedHeaders = ["content-disposition"];
    if (offerDocument || contentAsset || resume) {
      forwardedHeaders.push("x-content-type-options", "content-security-policy");
      if (!response.headers.has("content-encoding")) forwardedHeaders.push("content-length");
    }
    for (const name of forwardedHeaders) {
      const value = response.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    if (contentAsset) responseHeaders.set("cache-control", "private, no-store");
    return new Response(response.body, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch {
    if (uploadTooLarge)
      return NextResponse.json({ error: sizeError, code: "PAYLOAD_TOO_LARGE" }, { status: 413, headers: noStore });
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
