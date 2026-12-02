const maxBytes = 3 * 1024 * 1024;
const headers = { 'cache-control': 'no-store' };
const error = (status: number, message: string) => Response.json({ error: message }, { status, headers });

export async function proxyWhatsapp(req: Request): Promise<Response> {
  const target = new URL('/api/v1/webhooks/whatsapp', process.env.GROWTH_API_ORIGIN || 'http://127.0.0.1:4006');
  const outgoing = new Headers();
  let body: Uint8Array | undefined;
  if (req.method === 'GET') {
    const query = new URL(req.url).searchParams;
    for (const key of ['hub.mode', 'hub.challenge', 'hub.verify_token']) {
      const values = query.getAll(key);
      if (values.length > 1 || values.some(value => value.length > 512)) return error(400, 'Invalid verification parameters.');
      if (values.length) target.searchParams.set(key, values[0]);
    }
  } else {
    if (req.headers.get('content-encoding') && req.headers.get('content-encoding') !== 'identity') return error(415, 'Compressed webhooks are not accepted.');
    if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return error(415, 'Use application/json.');
    const length = req.headers.get('content-length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) return error(413, 'Webhook exceeds 3 MiB.');
    const reader = req.body?.getReader();
    if (!reader) return error(400, 'Missing webhook body.');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel(); return error(413, 'Webhook exceeds 3 MiB.'); }
        chunks.push(value);
      }
    } catch { return error(400, 'Unable to read webhook.'); }
    finally { reader.releaseLock(); }
    body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    outgoing.set('content-type', 'application/json');
    const signature = req.headers.get('x-hub-signature-256');
    if (signature) outgoing.set('x-hub-signature-256', signature);
  }
  try {
    const response = await fetch(target, {
      method: req.method, headers: outgoing, body: body as BodyInit | undefined,
      cache: 'no-store', redirect: 'error', signal: AbortSignal.any([req.signal, AbortSignal.timeout(20000)]),
    });
    return new Response(response.body, { status: response.status, headers: { ...headers, 'content-type': response.headers.get('content-type') || 'application/json' } });
  } catch { return error(503, 'WhatsApp receiver is temporarily unavailable.'); }
}
