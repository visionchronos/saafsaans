import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ChatPanel from './ChatPanel';
import { buildPlan } from '../engine/plan';
import { buildReading } from '../engine/aqi';
import { DEFAULT_PROFILE, sanitizeProfile } from '../engine/profile';

const plan = buildPlan(
  sanitizeProfile({ ...DEFAULT_PROFILE, city: 'Delhi' }),
  buildReading({ pm25: 180, stationLabel: 'Delhi (live)', origin: 'live' }),
);

function sse(payload: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ChatPanel', () => {
  it('streams a model answer and labels the source', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return Promise.resolve(new Response(JSON.stringify({ configured: true, model: 'glm-4-flash' })));
      }
      return Promise.resolve(
        new Response(sse('data: {"delta":"A fitted N95 cuts "}\n\ndata: {"delta":"most of the walk."}\n\n'), {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ChatPanel plan={plan} />);
    expect(await screen.findByText(/live model · glm-4-flash/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/ask about your air-quality plan/i), {
      target: { value: 'mask for the school run?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^ask$/i }));

    expect(await screen.findByText(/a fitted n95 cuts most of the walk/i)).toBeTruthy();

    const chatCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/chat'));
    const body = JSON.parse(String(chatCall?.[1]?.body));
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'mask for the school run?' });
    expect(body.context.city).toBe('Delhi');
  });

  it('falls back to the on-device engine when the model key is missing', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return Promise.resolve(new Response(JSON.stringify({ configured: false, model: null })));
      }
      return Promise.resolve(new Response(JSON.stringify({ error: 'unconfigured' }), { status: 503 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ChatPanel plan={plan} />);
    expect(await screen.findByText(/on-device engine/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/ask about your air-quality plan/i), {
      target: { value: 'is it safe to run outside?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^ask$/i }));

    expect(await screen.findByText(/move the session indoors|good enough to be outside/i)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/chat'))).toBe(false);
  });

  it('keeps the question answerable after the model fails mid-stream', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return Promise.resolve(new Response(JSON.stringify({ configured: true, model: 'glm-4-flash' })));
      }
      return Promise.resolve(new Response(sse('data: {"error":"The model connection dropped."}\n\n'), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ChatPanel plan={plan} />);
    await screen.findByText(/live model/i);

    fireEvent.change(screen.getByLabelText(/ask about your air-quality plan/i), {
      target: { value: 'what is the cheapest option?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^ask$/i }));

    await waitFor(() => expect(screen.getByText(/on-device engine instead/i)).toBeTruthy());
    expect((screen.getByRole('button', { name: /^ask$/i }) as HTMLButtonElement).disabled).toBe(false);
  });
});
