import { expect, it } from 'vitest';
import request from 'supertest';
import { symbols } from 'pino';
import { createApp } from '../app.js';
import { logger } from '../lib/logger.js';

it('omits webhook verification tokens, signature headers and OAuth callback codes from request logs', async () => {
  const output: string[] = [];
  const sink = logger as unknown as Record<symbol, unknown>;
  const stream = sink[symbols.streamSym], level = logger.level;
  sink[symbols.streamSym] = { write: (line: string) => { output.push(line); } };
  logger.level = 'info';
  try {
    const app = createApp();
    await request(app).get('/api/v1/webhooks/whatsapp?hub.verify_token=SYNTHETIC_PRIVATE_TOKEN').set('x-hub-signature-256', 'SYNTHETIC_PRIVATE_SIGNATURE');
    await request(app).get('/api/v1/connect/unknown/callback?code=SYNTHETIC_PRIVATE_CODE&state=SYNTHETIC_PRIVATE_STATE');
    const logs = output.join('');
    expect(logs).toContain('/api/v1/webhooks/whatsapp');
    expect(logs).toContain('/api/v1/connect/unknown/callback');
    expect(logs).not.toContain('SYNTHETIC_PRIVATE_');
  } finally {
    logger.level = level; sink[symbols.streamSym] = stream;
  }
});
