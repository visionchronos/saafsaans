// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createApp } from './app.mjs';

async function listen(app) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { server, base: `http://127.0.0.1:${port}` };
}

function sseResponse(chunks) {
  const frames = chunks.map((chunk) => `data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`);
  return new Response(`${frames.join('')}data: [DONE]\n\n`, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

const body = (messages) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ messages, context: { city: 'Delhi', air: { aqiUs: 220, pm25: 170 } } }),
});

describe('chat proxy', () => {
  it('reports an unconfigured server without leaking anything', async () => {
    const { server, base } = await listen(createApp({ apiKey: '' }));
    try {
      const health = await fetch(`${base}/api/health`).then((r) => r.json());
      expect(health).toEqual({ configured: false, model: null });

      const response = await fetch(`${base}/api/chat`, body([{ role: 'user', content: 'hi' }]));
      expect(response.status).toBe(503);
      expect((await response.json()).error).toBe('unconfigured');
    } finally {
      server.close();
    }
  });

  it('sets the security headers and hides the stack on bad payloads', async () => {
    const { server, base } = await listen(createApp({ apiKey: 'test-key' }));
    try {
      const health = await fetch(`${base}/api/health`);
      expect(health.headers.get('x-frame-options')).toBe('DENY');
      expect(health.headers.get('x-content-type-options')).toBe('nosniff');
      expect(health.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(health.headers.get('permissions-policy')).toContain('camera=()');

      const oversized = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'a'.repeat(40000) }] }),
      });
      expect(oversized.status).toBe(413);
      expect(oversized.headers.get('content-type')).toContain('application/json');
      const payload = await oversized.json();
      expect(payload.error).toBe('payload_too_large');
      expect(JSON.stringify(payload)).not.toMatch(/node_modules|readStream|\/workspace|\.mjs/);

      const unknown = await fetch(`${base}/api/nope`);
      expect(unknown.status).toBe(404);
      expect((await unknown.json()).error).toBe('not_found');
    } finally {
      server.close();
    }
  });

  it('rejects a request with no usable conversation', async () => {
    const { server, base } = await listen(createApp({ apiKey: 'test-key' }));
    try {
      const response = await fetch(`${base}/api/chat`, body([{ role: 'system', content: 'x' }]));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe('invalid_request');
    } finally {
      server.close();
    }
  });

  it('streams model deltas through to the browser', async () => {
    let captured;
    const fakeFetch = async (url, init) => {
      captured = { url, init };
      return sseResponse(['Wear a fitted ', 'N95 on the walk.']);
    };
    const { server, base } = await listen(createApp({ apiKey: 'test-key', fetchImpl: fakeFetch, model: 'glm-4-flash' }));
    try {
      const response = await fetch(`${base}/api/chat`, body([{ role: 'user', content: 'mask for school?' }]));
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      expect(response.headers.get('cache-control')).toContain('no-store');

      const raw = await response.text();
      expect(raw).toContain('"delta":"Wear a fitted "');
      expect(raw).toContain('"delta":"N95 on the walk."');
      expect(raw).toContain('"done":true');
    } finally {
      server.close();
    }

    // The upstream call must not be cancelled by the request-body stream ending.
    expect(captured.init.signal.aborted).toBe(false);

    // The system prompt and key go upstream, never to the client.
    expect(captured.url).toContain('/chat/completions');
    expect(captured.init.headers.authorization).toBe('Bearer test-key');
    const upstream = JSON.parse(captured.init.body);
    expect(upstream.stream).toBe(true);
    expect(upstream.messages[0].role).toBe('system');
    expect(upstream.messages[0].content).toContain('HOUSEHOLD CONTEXT');
    expect(upstream.messages[0].content).toContain('Delhi');
    expect(upstream.messages.at(-1)).toEqual({ role: 'user', content: 'mask for school?' });
  });

  it('turns an upstream failure into an error event the client can fall back on', async () => {
    const fakeFetch = async () => new Response('nope', { status: 500 });
    const { server, base } = await listen(createApp({ apiKey: 'test-key', fetchImpl: fakeFetch }));
    try {
      const raw = await fetch(`${base}/api/chat`, body([{ role: 'user', content: 'hi' }])).then((r) => r.text());
      expect(raw).toContain('"error"');
      expect(raw).toMatch(/on-device instead/);
    } finally {
      server.close();
    }
  });

  it('rate-limits this paid endpoint', async () => {
    const fakeFetch = async () => sseResponse(['ok']);
    const { server, base } = await listen(
      createApp({ apiKey: 'test-key', fetchImpl: fakeFetch, rateLimit: { max: 1, windowMs: 60_000 } }),
    );
    try {
      const first = await fetch(`${base}/api/chat`, body([{ role: 'user', content: 'one' }]));
      await first.text();
      const second = await fetch(`${base}/api/chat`, body([{ role: 'user', content: 'two' }]));
      expect(second.status).toBe(429);
      expect(second.headers.get('retry-after')).toBeTruthy();
    } finally {
      server.close();
    }
  });
});
