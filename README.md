# AI Frontend Cloner Agent

A React + Express + Playwright prototype that analyzes publicly accessible websites and asks the OpenAI Responses API to generate a new frontend. The generated code is previewed in a sandboxed iframe and can be adjusted through natural-language instructions.

## What works
- Source page analysis: screenshot, DOM, computed styles, visible text and assets.
- New React JSX/CSS generation using the OpenAI Responses API.
- Basic generated-code validation including JSX syntax parsing.
- Modification prompts and live iframe preview.
- Download of the generated React component and CSS as a JSON source bundle.
- Automated CI checks for syntax, public URL restrictions, generated JSX validity, and React build.
- Owner-only demo token and basic per-IP rate limiting for paid AI requests.

## Local setup

**Prerequisites:** Node.js 22.16+ (or another Vite 7-compatible runtime), npm, OpenAI API access with billing, and Chromium dependencies.

```bash
npm ci
npx playwright install chromium
cp .env.example .env
# Edit .env and set real OPENAI_API_KEY and a random CLONER_ACCESS_TOKEN.
npm run check
npm test
npm run build:client
npm run dev
```

Open http://localhost:5173 and paste the same `CLONER_ACCESS_TOKEN` into the private demo access-token field.

## Render deployment
A `render.yaml` blueprint is included. The service builds the React app and serves it using Express. Supply `OPENAI_API_KEY` and a **different random value of at least 16 characters** for `CLONER_ACCESS_TOKEN` in the hosting dashboard (never commit either). Update `CLIENT_ORIGIN` to the actual public service URL if the service name changes.

**Check Render plan and browser dependencies before relying on free hosting**; available plans and memory can change. OpenAI API usage has separate charges. Choose an API model ID your account can access, e.g. `gpt-4.1-mini`, and consider provider-side spend limits.

```bash
npm ci
npm run check
npm run build:client
npm start
```

Health check: `GET /api/health`.

## Safety limitations
This is an **owner-only demo**, not a secure public URL-fetching service. DNS checks, request route checks and browser sandboxing are defense in depth, **not** a substitute for network egress filtering against DNS rebinding and redirects. A production deployment needs an outbound network policy or isolated browser service and more robust abuse prevention. The in-memory limiter resets when a server restarts and is not shared across instances. Anyone with the demo access token can spend your API credits; rotate it if exposed. Do not submit private or authenticated pages.

Generated JSX is checked for parse errors, but not necessarily for runtime errors, and may use external resources. The sandboxed preview relies on CDN-hosted React/Babel and cannot guarantee the generated frontend is safe or pixel-perfect.

## Architecture
```text
React/Vite UI -> Express API -> Playwright screenshot+DOM analyzer
                            -> OpenAI Responses API -> JSX/CSS
                            -> Babel JSX syntax check -> iframe preview
                            -> text modification -> revised JSX/CSS
```

## Technical stack
React, Vite, Node.js, Express, Playwright, OpenAI SDK, Babel parser.

This is a learning/demo project; do not advertise it as a security-hardened production platform.
