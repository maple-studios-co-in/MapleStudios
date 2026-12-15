import { growthRequest, GrowthError } from "@/lib/growth-server";

const maxBytes = 2048;
const reply = (status: number) =>
  Response.json({ ok: status === 202 }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) return reply(415);
  if (Number(request.headers.get("content-length")) > maxBytes) return reply(413);
  const reader = request.body?.getReader();
  if (!reader) return reply(400);

  // Bound chunked requests before buffering. Never forward query parameters,
  // browser credentials or backend error details on this public endpoint.
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > maxBytes) {
        void reader.cancel().catch(() => {});
        return reply(413);
      }
      bytes.set(value, size);
      size += value.length;
    }
    const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
    await growthRequest("/waitlist", { method: "POST", body }, false);
    return reply(202);
  } catch (error) {
    if (error instanceof GrowthError) return reply(error.status);
    return reply(400);
  } finally {
    reader.releaseLock();
  }
}
