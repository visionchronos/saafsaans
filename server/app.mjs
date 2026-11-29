import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSystemPrompt, clampContext, sanitizeMessages } from './chat-core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '..', 'dist');

export const DEFAULT_BASE_URL = 'https://api.z.ai/api/paas/v4';
export const DEFAULT_MODEL = 'glm-4-flash';

const UPSTREAM_TIMEOUT_MS = 30_000;

// The page carries the same policy in a meta tag for static hosting. Headers
// add the directives a meta tag cannot enforce (frame-ancestors, HSTS).
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' https://air-quality-api.open-meteo.com https://geocoding-api.open-meteo.com https://api.open-meteo.com",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "frame-src 'none'",
].join('; ');

function clientKey(req) {
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}

/**
 * The Express app: a streaming chat proxy plus the built static site.
 * The model key is read from the environment and never reaches the browser.
 */
export function createApp(options = {}) {
  const apiKey = options.apiKey ?? process.env.ZAI_API_KEY ?? '';
  const baseUrl = (options.baseUrl ?? process.env.ZAI_API_BASE ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model = options.model ?? process.env.ZAI_MODEL ?? DEFAULT_MODEL;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const rateLimit = { max: 20, windowMs: 10 * 60 * 1000, ...(options.rateLimit ?? {}) };
  const hits = new Map();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (_req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ configured: Boolean(apiKey), model: apiKey ? model : null });
  });

  app.post('/api/chat', async (req, res) => {
    if (!apiKey) {
      res.status(503).json({
        error: 'unconfigured',
        message: 'No model key is configured on the server. Set ZAI_API_KEY and restart.',
      });
      return;
    }

    // Simple fixed-window limiter: this endpoint costs money, so it is not open-ended.
    const key = clientKey(req);
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + rateLimit.windowMs });
    } else if (entry.count >= rateLimit.max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      res.status(429).json({ error: 'rate_limited', message: 'Too many questions in a short time. Try again in a few minutes.' });
      return;
    } else {
      entry.count += 1;
    }
    if (hits.size > 5000) hits.clear();

    const messages = sanitizeMessages(req.body?.messages);
    if (!messages) {
      res.status(400).json({ error: 'invalid_request', message: 'A messages array with at least one user turn is required.' });
      return;
    }
    const context = clampContext(req.body?.context);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const controller = new AbortController();
    // Listen on the response: `req`'s 'close' fires as soon as the request body
    // has been read, which would abort every upstream call immediately.
    const onClientGone = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClientGone);
    const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    const send = (payload) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const upstream = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'text/event-stream',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          stream: true,
          temperature: 0.4,
          max_tokens: 500,
          messages: [{ role: 'system', content: buildSystemPrompt(context) }, ...messages],
        }),
        signal: controller.signal,
      });

      if (!upstream.ok || !upstream.body) {
        console.error(`Model request failed with status ${upstream.status}`);
        send({ error: 'The model service is unavailable right now. Answering on-device instead.' });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          for (const line of frame.split('\n')) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (payload === '[DONE]') {
              send({ done: true });
              res.end();
              return;
            }
            let parsed;
            try {
              parsed = JSON.parse(payload);
            } catch {
              continue;
            }
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) send({ delta });
          }
        }
      }

      send({ done: true });
      res.end();
    } catch (error) {
      const aborted = controller.signal.aborted;
      if (!res.writableEnded) {
        send({
          error: aborted
            ? 'The answer stopped before it finished. Try again.'
            : 'The model connection dropped. Answering on-device instead.',
        });
        res.end();
      }
      if (!aborted) console.error('Chat proxy error:', error instanceof Error ? error.message : 'unknown');
    } finally {
      clearTimeout(timeout);
      res.off('close', onClientGone);
    }
  });

  // Never let Express's default error page reach the browser: its stack trace
  // exposes absolute paths. Errors stay generic and JSON on API routes.
  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const status = Number.isInteger(error?.status) ? error.status : 500;
    const api = req.path.startsWith('/api/');
    if (status === 413) {
      if (api) res.status(413).json({ error: 'payload_too_large', message: 'Request body is too large.' });
      else res.status(413).type('text/plain').send('Payload too large');
      return;
    }
    if (status === 400) {
      if (api) res.status(400).json({ error: 'invalid_json', message: 'Request body must be valid JSON.' });
      else res.status(400).type('text/plain').send('Bad request');
      return;
    }
    console.error('Request failed:', error instanceof Error ? error.message : 'unknown');
    if (api) res.status(status).json({ error: 'server_error', message: 'The server could not handle that request.' });
    else res.status(status).type('text/plain').send('Server error');
  });

  if (fs.existsSync(DIST)) {
    app.use(express.static(DIST, { index: false, maxAge: '1h' }));
    app.get('*', (req, res) => {
      // Never answer an unknown API route with the HTML shell: a caller asking
      // for JSON should get JSON, not a 200 page it cannot parse.
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'not_found', message: 'Unknown API route.' });
        return;
      }
      res.sendFile(path.join(DIST, 'index.html'));
    });
  }

  return app;
}
