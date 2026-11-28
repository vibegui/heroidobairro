# AGENTS.md

Herói do Bairro (heroidobairro.com.br): WhatsApp agent built at Builders Day Rio 2026 (hackathon; all code written 2026-11-28). Worker name stays `builders-day-2026` (webhook URL is registered at Tyxter).
One Cloudflare Worker (Hono + D1). Inbound WhatsApp via Tyxter, admin as an MCP App.

## Map
- `src/index.ts` — routes: `GET /`, `GET /health`, `POST /tyxter/webhook`, `/mcp` (token-gated)
<<<<<<< Updated upstream
- `src/reply.ts` — **the agent**: `reply(env, text, history)`. OpenRouter chat completions (default `anthropic/claude-opus-5.5`, override with `OPENROUTER_MODEL`), plain `fetch`; echoes when `OPENROUTER_API_KEY` is unset.
=======
- `src/reply.ts` — **the agent**: `reply(env, text, history)`. OpenRouter chat completions (model = `LLM_MODEL` var, default `anthropic/claude-opus-5.5`, reasoning effort low); echoes when `OPENROUTER_API_KEY` is unset.
>>>>>>> Stashed changes
- `src/tyxter.ts` — Tyxter client (`sendText`, `markRead`), signature verify, E.164 fix
- `src/db.ts` — D1 schema (`ensureSchema`, `CREATE TABLE IF NOT EXISTS`) + queries
- `src/mcp.ts` — MCP server (stateless Streamable HTTP): `list_conversations`, `get_conversation`, `send_message`, and the `ui://heroidobairro/admin` HTML (hand-rolled MCP Apps postMessage bridge)
- `scripts/tyxter-setup.ts` — list numbers/endpoints, register `<worker>/tyxter/webhook`

## Run
```sh
bun install
cp .dev.vars.example .dev.vars   # fill in
bun run dev                      # http://localhost:8787 (local D1)
bun run check && bun test        # both must stay green
```

## Deploy
```sh
bunx wrangler d1 create builders-day-2026          # paste database_id into wrangler.jsonc
bunx wrangler secret put TYXTER_API_KEY
bunx wrangler secret put MCP_AUTH_TOKEN             # openssl rand -hex 32
bunx wrangler secret put OPENROUTER_API_KEY
bun run deploy
TYXTER_API_KEY=... bun run tyxter:setup https://builders-day-2026.<sub>.workers.dev
bunx wrangler secret put TYXTER_WEBHOOK_SIGNING_SECRET   # value printed once by the step above
```
Schema is created on first request. Connect the MCP in deco.chat with
`https://<worker>/mcp?token=<MCP_AUTH_TOKEN>` (or `Authorization: Bearer`).

## Rules
- Secrets never in git or logs. `/mcp` fails closed without `MCP_AUTH_TOKEN`; the webhook fails closed without the signing secret.
- Webhook acks fast and works in `waitUntil` (Tyxter: 10s deadline, at-least-once, 20 failures disable the endpoint). Dedupe is by envelope id in `webhook_events`.
- Free-form sends only work inside the 24h window after the contact's last inbound message.
