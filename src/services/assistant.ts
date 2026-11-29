/** Client for the streaming chat proxy, with a strict no-secret contract. */

import type { Plan } from '../engine/types';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantStatus {
  configured: boolean;
  model: string | null;
}

export class AssistantError extends Error {
  readonly code: string;

  constructor(message: string, code = 'unknown') {
    super(message);
    this.name = 'AssistantError';
    this.code = code;
  }
}

/** Compact, bounded snapshot of the plan. The server re-validates all of it. */
export function planContext(plan: Plan) {
  return {
    city: plan.profile.city,
    householdSize: plan.profile.householdSize,
    budget: plan.profile.budget,
    commute: plan.profile.commute,
    commuteKmPerDay: plan.profile.commuteKmPerDay,
    cookingFuel: plan.profile.cookingFuel,
    outdoorHours: plan.profile.outdoorHours,
    vulnerableMembers: plan.vulnerableMembers,
    air: {
      aqiUs: plan.air.aqiUs,
      pm25: plan.air.pm25,
      severity: plan.air.severity,
      temperatureC: plan.air.temperatureC,
      windKph: plan.air.windKph,
      origin: plan.air.origin,
    },
    totals: plan.totals,
    actions: plan.actions.slice(0, 8).map((action) => ({
      title: action.title,
      benefit: action.benefit,
      steps: action.steps,
      exposureReduction: action.impact.exposureReduction,
    })),
  };
}

export async function fetchAssistantStatus(signal?: AbortSignal): Promise<AssistantStatus> {
  try {
    const response = await fetch('/api/health', {
      signal,
      headers: { accept: 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!response.ok) return { configured: false, model: null };
    const data = (await response.json()) as { configured?: unknown; model?: unknown };
    return {
      configured: data.configured === true,
      model: typeof data.model === 'string' ? data.model : null,
    };
  } catch {
    // No backend (static preview) or offline: stay on the local engine.
    return { configured: false, model: null };
  }
}

/**
 * Stream an answer. Returns the full text; `onDelta` receives each fragment.
 * Throws {@link AssistantError} for anything the caller should fall back on.
 */
export async function streamAssistant(
  request: { messages: ChatTurn[]; context: unknown },
  handlers: { onDelta: (delta: string) => void; signal?: AbortSignal },
): Promise<string> {
  let response: Response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(request),
      signal: handlers.signal,
      credentials: 'same-origin',
    });
  } catch (error) {
    throw new AssistantError(
      error instanceof DOMException && error.name === 'AbortError'
        ? 'The answer was stopped.'
        : 'The assistant is unreachable.',
      'network',
    );
  }

  if (!response.ok) {
    const detail = await response
      .json()
      .then((body: unknown) => (typeof (body as { message?: unknown })?.message === 'string' ? (body as { message: string }).message : ''))
      .catch(() => '');
    throw new AssistantError(detail || `The assistant returned ${response.status}.`, response.status === 503 ? 'unconfigured' : 'http');
  }
  if (!response.body) throw new AssistantError('The assistant returned no answer.', 'no-body');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const line = frame.split('\n').find((candidate) => candidate.startsWith('data:'));
      if (!line) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return full;

      let parsed: unknown;
      try {
        parsed = JSON.parse(payload);
      } catch {
        continue;
      }
      const record = parsed as { delta?: unknown; error?: unknown };
      if (typeof record.error === 'string') throw new AssistantError(record.error, 'upstream');
      if (typeof record.delta === 'string' && record.delta.length > 0) {
        full += record.delta;
        handlers.onDelta(record.delta);
      }
    }
  }

  if (full.length === 0) throw new AssistantError('The assistant returned an empty answer.', 'empty');
  return full;
}
