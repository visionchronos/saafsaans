import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistantError, fetchAssistantStatus, planContext, streamAssistant } from './assistant';
import { buildPlan } from '../engine/plan';
import { buildReading } from '../engine/aqi';
import { DEFAULT_PROFILE, sanitizeProfile } from '../engine/profile';

function sseStream(frames: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
}

const plan = buildPlan(
  sanitizeProfile({ ...DEFAULT_PROFILE, city: 'Kanpur', cookingFuel: 'biomass' }),
  buildReading({ pm25: 200, stationLabel: 'Kanpur (live)', origin: 'live' }),
);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('streamAssistant', () => {
  it('reassembles deltas across split frames', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            sseStream([
              'data: {"delta":"A fitted mask "}\n\n',
              'data: {"delta":"helps on the walk.',
              '"}\n\ndata: {"done":true}\n\n',
            ]),
            { status: 200, headers: { 'content-type': 'text/event-stream' } },
          ),
        ),
      ),
    );

    const tokens: string[] = [];
    const text = await streamAssistant(
      { messages: [{ role: 'user', content: 'mask?' }], context: planContext(plan) },
      { onDelta: (delta) => tokens.push(delta) },
    );
    expect(text).toBe('A fitted mask helps on the walk.');
    expect(tokens.join('')).toBe(text);
  });

  it('sends the conversation and context as JSON to the proxy', async () => {
    const spy = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(new Response(sseStream(['data: {"delta":"ok"}\n\n']), { status: 200 })),
    );
    vi.stubGlobal('fetch', spy);

    await streamAssistant(
      { messages: [{ role: 'user', content: 'hello' }], context: { city: 'Delhi' } },
      { onDelta: () => undefined },
    );

    const [url, init] = spy.mock.calls[0] as [RequestInfo | URL, RequestInit];
    expect(url).toBe('/api/chat');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      messages: [{ role: 'user', content: 'hello' }],
      context: { city: 'Delhi' },
    });
    // The browser never holds or sends a model key.
    expect(JSON.stringify(init)).not.toMatch(/authorization|bearer|api[-_]?key/i);
  });

  it('surfaces an unconfigured server as a typed error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'unconfigured', message: 'No model key is configured on the server.' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          }),
        ),
      ),
    );

    await expect(
      streamAssistant({ messages: [{ role: 'user', content: 'hi' }], context: {} }, { onDelta: () => undefined }),
    ).rejects.toMatchObject({ name: 'AssistantError', code: 'unconfigured' });
  });

  it('throws rather than returning a silent empty answer', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(sseStream(['data: {"done":true}\n\n']), { status: 200 }))));
    const error = await streamAssistant(
      { messages: [{ role: 'user', content: 'hi' }], context: {} },
      { onDelta: () => undefined },
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AssistantError);
    expect((error as AssistantError).code).toBe('empty');
  });

  it('propagates a mid-stream error frame', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            sseStream(['data: {"delta":"part"}\n\n', 'data: {"error":"The model connection dropped."}\n\n']),
            { status: 200 },
          ),
        ),
      ),
    );
    await expect(
      streamAssistant({ messages: [{ role: 'user', content: 'hi' }], context: {} }, { onDelta: () => undefined }),
    ).rejects.toMatchObject({ code: 'upstream' });
  });
});

describe('fetchAssistantStatus', () => {
  it('reads the configuration flag', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ configured: true, model: 'glm-4-flash' })))));
    await expect(fetchAssistantStatus()).resolves.toEqual({ configured: true, model: 'glm-4-flash' });
  });

  it('falls back to the local engine when there is no backend', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(fetchAssistantStatus()).resolves.toEqual({ configured: false, model: null });
  });
});

describe('planContext', () => {
  it('sends a bounded, useful snapshot and no personal identifiers', () => {
    const context = planContext(plan);
    expect(context.city).toBe('Kanpur');
    expect(context.air.aqiUs).toBeGreaterThan(100);
    expect(context.actions.length).toBeLessThanOrEqual(8);
    expect(context.actions[0]?.title).toBeTruthy();
    expect(JSON.stringify(context)).not.toMatch(/localhost|token|secret/i);
  });
});
