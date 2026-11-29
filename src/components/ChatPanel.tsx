import { useEffect, useRef, useState } from 'react';
import { answerQuestion, STARTER_QUESTIONS } from '../engine/chat';
import { SEVERITY_LABEL } from '../engine/aqi';
import type { Plan } from '../engine/types';
import {
  AssistantError,
  fetchAssistantStatus,
  planContext,
  streamAssistant,
  type ChatTurn,
} from '../services/assistant';

interface Message {
  id: number;
  role: 'assistant' | 'user';
  text: string;
  pending?: boolean;
}

type Status = 'checking' | 'model' | 'local';

let messageId = 0;
const nextId = () => {
  messageId += 1;
  return messageId;
};

export default function ChatPanel({ plan }: { plan: Plan }) {
  const greeting = `Hello. Your household plan is built for ${plan.profile.city || 'your area'} at AQI ${plan.air.aqiUs} (${SEVERITY_LABEL[plan.air.severity]}). Ask me anything: a mask for the school run, a clean room on a tight budget, cooking smoke, or what the plan actually saves.`;

  const [messages, setMessages] = useState<Message[]>([{ id: nextId(), role: 'assistant', text: greeting }]);
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>(STARTER_QUESTIONS);
  const [status, setStatus] = useState<Status>('checking');
  const [model, setModel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const logRef = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);

  // Ask the server whether a model key is configured. Failing that (static
  // hosting, offline, no backend) the panel stays on the on-device engine.
  useEffect(() => {
    const controller = new AbortController();
    fetchAssistantStatus(controller.signal).then((result) => {
      setStatus(result.configured ? 'model' : 'local');
      setModel(result.model);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => () => active.current?.abort(), []);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  const finish = (id: number, text: string) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text, pending: false } : m)));

  const answerLocally = (question: string, id: number, reason: string | null) => {
    const reply = answerQuestion(question, plan);
    finish(id, reply.text);
    setSuggestions(reply.suggestions);
    if (reason) setNote(reason);
  };

  const askModel = async (question: string, turns: ChatTurn[], assistantId: number) => {
    const controller = new AbortController();
    active.current = controller;
    let answer = '';

    try {
      await streamAssistant(
        { messages: turns, context: planContext(plan) },
        {
          signal: controller.signal,
          onDelta: (delta) => {
            answer += delta;
            finish(assistantId, answer);
          },
        },
      );
      if (answer.trim().length === 0) {
        answerLocally(question, assistantId, 'The model returned nothing useful, so this answer comes from the on-device engine.');
      }
    } catch (error) {
      if (controller.signal.aborted) {
        if (answer.trim().length === 0) setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        else finish(assistantId, `${answer}\n\n[stopped]`);
        return;
      }
      const detail = error instanceof AssistantError ? error.message : 'The model could not be reached.';
      answerLocally(question, assistantId, `${detail} This answer comes from the on-device engine instead.`);
    } finally {
      active.current = null;
      setBusy(false);
    }
  };

  const send = (raw: string) => {
    const text = raw.trim().slice(0, 300);
    if (!text || busy) return;

    const turns: ChatTurn[] = messages
      .filter((message) => message.text.trim().length > 0 && !message.pending)
      .map((message) => ({ role: message.role, content: message.text.slice(0, 800) }));
    turns.push({ role: 'user', content: text });

    const assistantId = nextId();
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: 'user', text },
      { id: assistantId, role: 'assistant', text: '', pending: true },
    ]);
    setSuggestions([]);
    setInput('');

    if (status === 'model') {
      setBusy(true);
      setNote(null);
      void askModel(text, turns, assistantId);
      return;
    }
    answerLocally(text, assistantId, null);
  };

  const stop = () => active.current?.abort();

  const badge =
    status === 'checking'
      ? { text: 'Checking model…', className: 'badge' }
      : status === 'model'
        ? { text: `Live model${model ? ` · ${model}` : ''}`, className: 'badge badge-live' }
        : { text: 'On-device engine', className: 'badge badge-estimate' };

  return (
    <section className="block" aria-labelledby="chat-heading">
      <h2 id="chat-heading">Ask the assistant</h2>
      <p className="note">
        Open-ended questions, answered against your own plan and today’s reading. The model runs behind this page’s server, so the
        key never reaches the browser.
      </p>

      <div className="panel chat">
        <div className="chat-status">
          <span className={badge.className}>{badge.text}</span>
          {status === 'local' && (
            <span className="hint">
              No model key on the server, so answers come from the built-in engine covering air quality, health and emissions.
            </span>
          )}
        </div>

        <div
          className="chat-log"
          ref={logRef}
          role="log"
          aria-live={busy ? 'off' : 'polite'}
          aria-busy={busy}
          aria-label="Conversation with the air-quality assistant"
          tabIndex={0}
        >
          {messages.map((message) => (
            <div key={message.id} className={message.role === 'user' ? 'msg msg-user' : 'msg msg-assistant'}>
              <div className="msg-role">{message.role === 'user' ? 'You' : 'Assistant'}</div>
              {message.pending && message.text.length === 0 ? <p aria-hidden="true">Thinking…</p> : <p>{message.text}</p>}
            </div>
          ))}
        </div>

        <p className="sr-only" aria-live="polite">
          {busy ? 'The assistant is answering.' : ''}
        </p>

        {suggestions.length > 0 && (
          <ul className="suggestions" aria-label="Suggested questions">
            {suggestions.map((suggestion) => (
              <li key={suggestion}>
                <button type="button" className="chip-btn" onClick={() => send(suggestion)} disabled={busy}>
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        )}

        {note && (
          <p className="hint" role="status">
            {note}
          </p>
        )}

        <form
          className="chat-form"
          onSubmit={(event) => {
            event.preventDefault();
            send(input);
          }}
        >
          <label className="sr-only" htmlFor="chat-input">
            Ask about your air-quality plan
          </label>
          <input
            id="chat-input"
            type="text"
            maxLength={300}
            placeholder="e.g. is it a good week to visit my parents in Patna?"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            autoComplete="off"
            aria-describedby="chat-disclaimer"
          />
          {busy ? (
            <button type="button" className="btn btn-secondary" onClick={stop}>
              Stop
            </button>
          ) : (
            <button type="submit" className="btn">
              Ask
            </button>
          )}
        </form>
        <p className="hint" id="chat-disclaimer">
          Generated answers can be wrong. Not medical advice. For breathlessness at rest, chest pain or blue lips, contact
          emergency services.
        </p>
      </div>
    </section>
  );
}
