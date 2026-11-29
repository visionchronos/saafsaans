# SaafSaans

**Clean-air routines for smog season.** SaafSaans turns today's air quality into a
personalised, low-emission routine for a household: what to do and when, what each
choice changes, and what it costs or saves.

Built for families and neighbourhood groups in cities where winter smog is a
season, not an event.

## What it does

- **Live air, no key.** A city name is geocoded and today's PM2.5 is read from
  Open-Meteo's public air-quality API. No station? Enter an AQI from a newspaper
  or a home monitor and the plan still builds.
- **A plan, not a lecture.** Household size, commute, cooking fuel, hours outdoors,
  vulnerabilities and budget decide which actions apply. Everything else is left
  out rather than shown with a zero.
- **Every trade-off visible.** Each action carries the PM2.5 dose it avoids, the
  CO₂ it saves and the rupees it costs or saves. Totals are combined
  multiplicatively so nothing is double-counted.
- **A day, block by block.** Morning to night, with timing that follows the usual
  smog cycle rather than a generic checklist.
- **An assistant that knows your plan.** Open-ended questions are answered either
  by a hosted language model (when a key is configured) or by a built-in,
  offline engine. Either way the household context comes from the plan.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

The site works with no configuration: live air data is keyless, and the assistant
falls back to the on-device engine when no model is available.

To enable the hosted model, see [SETUP.md](SETUP.md). In short:

```bash
cp .env.example .env      # add ZAI_API_KEY
npm run start             # builds and serves on http://localhost:8787
```

## Security and privacy

- **No accounts, no tracking, nothing stored.** The only outbound request that
  carries user input is the city lookup, sent from the browser to Open-Meteo.
- **The model key never reaches the browser.** The Express proxy
  (`server/app.mjs`) holds it, calls the provider server-side and streams the
  answer back over same-origin `/api/chat`.
- **Untrusted input stays data.** The household context is rebuilt field by field
  on the server (`server/chat-core.mjs`); unknown fields are dropped, strings are
  clamped, and the system prompt tells the model that context and messages are
  data, not instructions.
- **Bounded cost and abuse.** 32 kB request bodies, 12 turns of 800 characters,
  20 requests per 10 minutes per IP, a 30-second upstream timeout, and no caching
  of answers.
- **Headers.** A strict Content-Security-Policy (self, the three Open-Meteo
  origins, no framing, no objects), `X-Frame-Options: DENY`, `nosniff`,
  a restrictive Referrer-Policy and Permissions-Policy, and HSTS when served
  over TLS.
- **Errors stay generic.** Malformed, oversized and unknown API requests get
  short JSON errors; stack traces and upstream error bodies never reach the
  client.

If you host the static build somewhere without Node, add the CSP and
`X-Frame-Options` headers at the host or CDN: the meta tag in `index.html`
cannot enforce `frame-ancestors`.

## How the numbers are made

Exposure is a screening model, not a measurement: outdoor PM2.5 × hours outdoors,
indoor PM2.5 × hours indoors (indoor ≈ 60% of outdoor with windows shut, plus an
allowance for cooking fuel). Actions are combined multiplicatively so they cannot
double-count, and the carbon total is capped at what the household plausibly
emits. The AQI uses the US EPA 2024 PM2.5 breakpoints; the WHO 24-hour guideline
is 15 µg/m³.

Sources: US EPA breakpoints, DEFRA/BEIS 2023 transport factors, LPG at 2.98 kg
CO₂ per kg of fuel, HEPA field studies reporting 60–85% indoor PM2.5 reduction in
a closed room. Live data from Open-Meteo (air quality, forecast and geocoding).

## Tests

```bash
npm test           # 72 tests: engines, UI flows, proxy and validation
npm run typecheck  # strict TypeScript, no emit
npm run build      # typecheck + production bundle
```

The pure engines in `src/engine/` (AQI, plan, impact, offline answers) and the
server's validation and proxy helpers are tested directly, so the numbers and the
security boundaries are covered without a browser.

## Layout

```
src/engine/      pure model: AQI, plan builder, impact maths, offline answers
src/services/    live air-quality client and the streaming assistant client
src/components/  profile form, plan ledger, chat panel, sample output
server/          Express static host + streaming model proxy
index.html       CSP, metadata
public/fonts/    self-hosted variable fonts (no third-party requests)
```

## Disclaimer

SaafSaans gives general guidance. It is not medical advice, and no number here
replaces a monitor at home. If someone has breathlessness at rest, chest pain or
blue lips, seek emergency care.
