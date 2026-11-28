# AGENTS.md

Herói do Bairro (heroidobairro.com.br): WhatsApp agent built at Builders Day Rio 2026 (hackathon; all code written 2026-11-28). Worker name stays `builders-day-2026` (webhook URL is registered at Tyxter).
One Cloudflare Worker (Hono + D1). Inbound WhatsApp via Tyxter, admin as an MCP App.

## Map
- `src/index.ts` — routes: `GET /` (landing via ASSETS, or a generated site on `<slug>.` hosts), `GET /s/:slug`, `GET /health`, `POST /tyxter/webhook`, `/mcp` (gated by `src/auth.ts`)
- `src/auth.ts` — `/mcp` auth: deco.chat's `X-Vibebook-Identity` JWT (EdDSA, JWKS at chat.decocms.com, `aud` = this request's origin+path, email must be in the `ADMIN_EMAILS` var), else `MCP_AUTH_TOKEN`
- `src/reply.ts` — **the agent**: `reply(env, text, history, send)`: sends `Outbound` (text, image+caption or WhatsApp list) one at a time, in order. A location (shared, or typed: a CEP any time; an address/neighbourhood while none came yet, via `places.geocodeText`, geographic results only) runs: greeting ∥ nearby search → "achei uns negócios…" → one card per business, photo + title + raio-x as the caption (`places.card`, cut to 1024 chars; parallel, ~9s) → "qual desses?" as an interactive list (the Cloud API has no polls); a tap comes back as `[escolheu o negócio N: …]` (`tyxter.replyText`), and a refused list goes out as text. A business named in the chat is searched by name: the model ends its reply with `[buscar negócio: nome, bairro, cidade]` or, for a kind of business, `[buscar tipo: padaria, bairro, cidade]` (stripped before sending) → `places.searchByName` → the same cards (address instead of distance) → "é esse?"/"qual desses?", saved for the pick like the nearby ones. The pick (tap; or a typed number/name right after the list) → the model confirms ∥ `generateAndPublish` (1 credit, ~11s) → the link `https://<slug>.heroidobairro.com.br` (see `src/pick.ts`). OpenRouter chat completions (default `anthropic/claude-opus-5.5`, override with `OPENROUTER_MODEL`), plain `fetch`; echoes when `OPENROUTER_API_KEY` is unset.
- `src/pick.ts` — the pick → site: the list shown is kept per contact in D1 `nearby` (`saveNearby`/`loadNearby`), `pickedNumber` maps a tap/number/name back to it (a tap on an older list doesn't match), `siteInput` turns the Business into the generator's facts (Google hours, 4★+ review quotes)
- `src/dev.ts` — `/dev` playground: chat with `reply()` in the browser, no WhatsApp. 404 unless `DEV_CHAT=1` and the host is localhost
- `src/location.ts` — WhatsApp location: Tyxter sends it as `unknown`/`location`; coordinates come from `GET /v1/messages/{id}`, reverse geocoded with Nominatim into `[localização enviada: bairro, cidade · rua · lat, lng]` for the agent
- `src/places.ts` — nearby businesses for a location: Google Places (New) with `GOOGLE_PLACES_API_KEY` (photo via `skipHttpRedirect`, no key in the URL), else OpenStreetMap Overpass (mirrors raced). ranks no website first, then closest; photos for the top 5, shows 3, the ones with a photo first. `searchByName`: Places Text Search, businesses only, biased to the last location; by name the result must share a distinctive word with the name (`namesMatch`), by type ranked like nearby and kept to the neighbourhood asked. Nearby drops 0 m listings (no address of their own). `geocodeText` strips greetings/"tô em" (`placeIn`) and needs a word of the text in the address found (`sharesWord`), so chatter isn't a place
- `src/raiox.ts` — raio-x of each nearby business: 🎨 identity (Google photos + Instagram profile picture and 2 newest posts → vision), 🌐 site (classified none/social/booking/delivery/own, own ones fetched), 📸 Instagram (handle from the site link or page; else OpenRouter web search with Haiku 5.5, marked "achado na busca"; then the profile via Apify `instagram-profile-scraper` with `APIFY_API_TOKEN`: followers, posts, days since the last post, images downloaded as data: URLs. Instagram 429s Cloudflare IPs, so no direct fetch), ⭐ reviews (Google's 5 samples) → 👉 the strongest of the 4 fronts. Facts in code, the model returns bullets as JSON, the layout (bold heading + bullets, blank line between) is ours; plain fallback without the model
- `src/llm.ts` — `complete()`: one OpenRouter chat completion (text or images by URL). Thinking counts against `max_tokens`: don't go below ~2000
- `src/tyxter.ts` — Tyxter client (`sendText`, `markRead`), signature verify, E.164 fix
- `src/db.ts` — D1 schema (`ensureSchema`, `CREATE TABLE IF NOT EXISTS`) + queries
- `src/mcp.ts` — MCP server (stateless Streamable HTTP): `list_conversations`, `get_conversation`, `send_message`, `tyxter`, `abacatepay` (generic `/v2/` call), `payments_overview`, `status` (+ OpenRouter key usage, credits outstanding, 30m/1d/7d/30d activity), `generate_site`, `get_site`, and the `ui://heroidobairro/admin` resource
- `src/admin-ui.ts` — the admin MCP App (tabs Conversas / Pagamentos / Status; hand-rolled postMessage bridge, no external JS)
- `src/credits.ts` — **credits** (1 credit = 1 site): D1 ledger `credits` (balance = SUM(delta); unique (reason, ref) for `promo_builders_day` and `purchase`), `spend` is one atomic INSERT…SELECT that fails at 0. `PROMO_CREDITS` (var, default 10, "0" = off) once per contact on their first message. Packages R$5→2, R$10→5, R$50→30, R$100→70 (`PACKAGES`); `buyCredits` creates a Tyxter payment request (`POST /v1/payments`, AbacatePay connected in Tyxter; transparent Pix via `provider_options.abacate_pay.charge_type = "pix"`, hosted link if the provider refuses the option; no customer data; reuses a pending one <30 min) into `payments`, polls `GET /v1/payments/{id}` (≤10×1s) for `pix_copy_paste`, and the chat gets the intro + the Pix code as its own message (easy long-press copy). Paid arrives as `payment.paid` on `POST /tyxter/webhook` (the endpoint must subscribe to it; the key needs `payments:read` + `payments:write`): credits granted once per payment id, then "Pix confirmado!" on WhatsApp. WhatsApp commands `saldo`/`créditos`, `comprar`, `comprar 10` are answered in the Tyxter webhook before `reply()`. `generateAndPublish(…, {contact})` spends 1 (refund if publishing fails). MCP: `buy_credits`, `credits`, `grant_credits`
- `src/sales.ts` — **sales coach** (after the site, sell it): D1 `deals` (contact × slug; site_pronto → abordado/objecao → fechado|perdido; fechado is final). `afterSite` (called from reply.ts when a picked site is published) opens the deal and appends the suggested price (R$100–1000 by review count, in code). WhatsApp commands in the webhook pre-check after credits: `kit`/`como vendo` (ONE OpenRouter call: approach, price, 4 objections, closing + Pix to the hero's own key, 2-day follow-up; facts only from the Business; offline template), `ele disse: …`/`o dono disse …` (classify → next message, moves status), `fechei 300` (delivery checklist), `perdi` (next business from the last nearby list). Also in `/dev`. MCP: `deals`, `sales_kit`
- `src/proposal.ts` — **proposal** (after the site, a document for the owner): WhatsApp `proposta` (webhook, after the sales commands; also `/dev`) → the latest deal → same-category places near its address (`places.searchCompetitors`, Places Text Search, own site first) + ONE OpenRouter call for the headline and 3 "why now" bullets (facts only; offline template) → A4 HTML pages (cover, the site in a phone frame + what it has from its sections, why, rivals table, price + steps + the hero's WhatsApp) in R2 `sites/<slug>/p/<token>.html` (unguessable: it carries price and phone), served at `<slug>.heroidobairro.com.br/p/<token>` and `/s/<slug>/p/<token>`, never indexed. The link goes out first; with the `BROWSER` binding (Cloudflare Browser Rendering, `@cloudflare/puppeteer`) also `<token>.pdf`, sent as a WhatsApp document. Free (no credit). MCP: `proposal`
- `src/abacatepay.ts` — AbacatePay v2 client + `paymentsOverview` (products, checkouts, PIX transparents)
- `src/site/` — **site generator**. `sections/*.tsx` is the library: Header, Hero, Services, About, Gallery, Reviews, LocationHours, Cta, Footer, each with a `variant` enum prop (3–5 layouts; one block per type so switching layout in the Site Editor keeps the content), `Props` + JSDoc for blocks-cli, and its own `css` export using only theme variables (a test enforces no color literals). `Custom.tsx` {html, css} is the escape hatch: HTML sanitized with HTMLRewriter (no script/handlers/style attrs/non-Maps iframes), CSS scoped and stripped of color literals/url/@import. `render.ts`: theme object → CSS custom properties once (`normalizeTheme` fixes contrast/fonts/radius), page block → static HTML, no JS, `noindex` + "não oficial" ribbon while preview. `generate.ts`: `generateAndPublish(env, business, {slug?, origin?})` → ONE OpenRouter call picks sections, order, variants and theme tokens and writes the copy; facts (phone, address, hours, photos, rating, quotes) come only from the input; offline template per category when there is no key or the call fails. R2 `SITES`: `sites/<slug>/{pages-home.json,index.html}`, served at `<slug>.heroidobairro.com.br` and `/s/<slug>`. MCP: `generate_site`, `get_site`
- `scripts/tyxter-setup.ts` — list numbers/endpoints, register `<worker>/tyxter/webhook`

## Run
```sh
bun install
cp .dev.vars.example .dev.vars   # fill in
bun run dev                      # http://localhost:8787 (local D1); /dev = agent playground
bun run check && bun test        # both must stay green
```

## Deploy
```sh
bunx wrangler d1 create builders-day-2026          # paste database_id into wrangler.jsonc
bunx wrangler secret put TYXTER_API_KEY            # scopes incl. payments:read + payments:write (comprar N)
bunx wrangler secret put MCP_AUTH_TOKEN             # openssl rand -hex 32
bunx wrangler secret put OPENROUTER_API_KEY
bunx wrangler secret put GOOGLE_PLACES_API_KEY      # optional: photos + ratings in the nearby search
bunx wrangler secret put ABACATEPAY_API_KEY         # Pagamentos tab + buying credits
bunx wrangler secret put APIFY_API_TOKEN            # optional: Instagram profile in the raio-x
bunx wrangler r2 bucket create heroidobairro-sites   # generated sites
bun run deploy
TYXTER_API_KEY=... bun run tyxter:setup https://builders-day-2026.<sub>.workers.dev
bunx wrangler secret put TYXTER_WEBHOOK_SIGNING_SECRET   # value printed once by the step above
```
Schema is created on first request. Connect the MCP in deco.chat with plain `https://heroidobairro.com.br/mcp`:
its identity JWT authenticates anyone listed in `ADMIN_EMAILS` (wrangler.jsonc vars). Other clients:
`?token=<MCP_AUTH_TOKEN>`, `Authorization: Bearer` or `x-mcp-auth`.

## Rules
- Secrets never in git or logs. `/mcp` fails closed (no valid JWT for an admin email and no `MCP_AUTH_TOKEN` match → 401); the webhook fails closed without the signing secret.
- Webhook acks fast and works in `waitUntil` (Tyxter: 10s deadline, at-least-once, 20 failures disable the endpoint). Dedupe is by envelope id in `webhook_events`.
- Free-form sends only work inside the 24h window after the contact's last inbound message.
