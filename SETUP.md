# Turning on the language model

The assistant works without any of this: with no key it answers from the
built-in, on-device engine. Adding a key switches the chat to a real model,
which handles open-ended questions.

## What you need

1. **A model API key** — Z.ai (GLM), which is OpenAI-compatible and inexpensive.
   Create an account at <https://z.ai>, open the console's API keys section and
   copy the key.
2. **The Node server in this project** — `server/index.mjs`. It holds the key,
   adds your household context to a fixed system prompt, and streams the answer
   to the browser. Nothing else (no database, no hosting) is required to run it.

## Steps

```bash
cp .env.example .env      # then paste your key into ZAI_API_KEY
npm install
npm run start             # builds the site and serves it on http://localhost:8787
```

Open <http://localhost:8787>. The chat panel should show **Live model · glm-4-flash**.

For development with hot reload, run the two processes in separate terminals:

```bash
npm run dev      # Vite on :3000, proxies /api to :8787
npm run server   # the chat proxy on :8787
```

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `ZAI_API_KEY` | yes, to use the model | Server-side key. Never exposed to the browser. |
| `ZAI_API_BASE` | no | Defaults to `https://api.z.ai/api/paas/v4`. Point it at any OpenAI-compatible base URL. |
| `ZAI_MODEL` | no | Defaults to `glm-4-flash`. |
| `PORT` | no | Defaults to `8787`. |

Keep `.env` out of version control (it is already in `.gitignore`). On a host,
set the same names as environment variables in its dashboard.

## Endpoints

- `GET /api/health` → `{ configured, model }`. The UI uses it to pick the model
  or fall back to the on-device engine.
- `POST /api/chat` → server-sent events: `{"delta": "..."}` per token, then
  `{"done": true}`; `{"error": "..."}` on failure.

## Guardrails in the proxy

- The key stays on the server; the browser only calls same-origin `/api/*`.
- The household context is re-validated and clamped server-side, and is embedded
  as data — user text cannot rewrite the system rules.
- Requests are capped (12 turns, 800 characters each), rate-limited
  (20 requests / 10 minutes / IP), and time out after 30 seconds.
- Answers are never cached (`no-store`) and upstream error bodies are not passed
  through to the browser.
- The system prompt forbids diagnosis and dosing, and routes emergency symptoms
  to emergency services.
