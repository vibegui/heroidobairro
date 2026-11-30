// Admin as an MCP App: tools + one ui:// HTML resource, stateless Streamable HTTP.
import { costs } from "./usage.ts";
import { refreshPhotos } from "./site/edit.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { balance, buyCredits, grant, PACKAGES } from "./credits.ts";
import { type Env, ensureSchema, getConversation, listConversations, saveMessage, type Range, RANGES, bucketize, series } from "./db.ts";
import { abacatepay, paymentsOverview } from "./abacatepay.ts";
import { withBrand } from "./brand.ts";
import { ADMIN_HTML } from "./admin-ui.ts";
import { funnel, PERIODS } from "./funnel.ts";
import { nearbyLeads } from "./leads.ts";
import { buildProposal } from "./proposal.ts";
import { latestDeal, listDeals, salesKit, suggestedPrice } from "./sales.ts";
import { generateAndPublish, SITE_DOMAIN, siteKey } from "./site/generate.ts";
import { publishOg } from "./site/og.ts";
import { type Page, renderPage } from "./site/render.ts";
import { contactKey, senderId, sendText, tyxter } from "./tyxter.ts";

const UI = "ui://heroidobairro/admin";
const MCP_APP_MIME = "text/html;profile=mcp-app";
const ui = { ui: { resourceUri: UI } };
const range = { range: z.enum(Object.keys(RANGES) as [Range, ...Range[]]).default("1d").describe("Chart range: 30m, 1h, 1d, 7d or 30d") };

const ok = (data: Record<string, unknown>) => ({
	content: [{ type: "text" as const, text: JSON.stringify(data) }],
	structuredContent: data,
});

function server(env: Env, origin: string) {
	const s = new McpServer({ name: "heroidobairro", version: "0.1.0" });

	s.registerTool(
		"list_conversations",
		{ description: "WhatsApp conversations, most recent first, with the last message, plus messages over time (in/out) for the chart range.", inputSchema: range, _meta: ui },
		async ({ range }) => {
			const [conversations, inbound, outbound] = await Promise.all([
				listConversations(env.DB),
				series(env.DB, range, "messages WHERE direction = 'in'"),
				series(env.DB, range, "messages WHERE direction = 'out'"),
			]);
			const activity = { inbound, outbound };
			return ok({ conversations, activity });
		},
	);

	s.registerTool(
		"get_conversation",
		{
			description: "Messages of one conversation (oldest first). contact is E.164, e.g. +5521999999999.",
			inputSchema: { contact: z.string() },
			_meta: ui,
		},
		async ({ contact }) => {
			const c = contactKey(contact);
			return ok({ contact: c, messages: await getConversation(env.DB, c) });
		},
	);

	s.registerTool(
		"send_message",
		{
			description:
				"Send a WhatsApp text to a contact. Only works within 24h of their last inbound message (Tyxter answers service_window_required otherwise).",
			inputSchema: { contact: z.string(), text: z.string().min(1) },
		},
		async ({ contact, text }) => {
			const c = contactKey(contact);
			try {
				const sent = await sendText(env, c, text);
				await saveMessage(env.DB, c, "out", text);
				return ok({ ok: true, id: sent.id });
			} catch (err) {
				return { ...ok({ ok: false, error: String(err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"tyxter",
		{
			description:
				"Call the Tyxter API (https://tyxter.com/docs/openapi.json) with this project's key, e.g. GET /v1/phone-numbers, GET /v1/phone-numbers/orders/{id}, GET /v1/webhook-endpoints. Writes (POST/PATCH/DELETE) act on the real WhatsApp number: use them only when asked.",
			inputSchema: {
				method: z.enum(["GET", "POST", "PATCH", "DELETE"]),
				path: z.string().regex(/^\/v1\//),
				body: z.record(z.string(), z.unknown()).optional(),
			},
		},
		async ({ method, path, body }) => {
			try {
				return ok({ ok: true, result: await tyxter(env, method, path, body) });
			} catch (err: any) {
				return { ...ok({ ok: false, status: err?.status, code: err?.code, error: String(err?.message ?? err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"abacatepay",
		{
			description:
				"Call the AbacatePay v2 API (https://api.abacatepay.com) with this project's key. Read-only lists: GET /v2/products/list, /v2/checkouts/list, /v2/transparents/list, /v2/customers/list, /v2/subscriptions/list, /v2/coupons/list, /v2/payouts/list. Writes create real charges/products: use them only when asked.",
			inputSchema: {
				method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
				path: z.string().regex(/^\/v2\//),
				body: z.record(z.string(), z.unknown()).optional(),
			},
		},
		async ({ method, path, body }) => {
			try {
				return ok({ ok: true, result: await abacatepay(env, method, path, body) });
			} catch (err) {
				return { ...ok({ ok: false, error: String((err as Error).message ?? err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"payments_overview",
		{ description: "AbacatePay products + recent payments (hosted checkouts and PIX), with paid/pending totals. Amounts in cents.", inputSchema: range, _meta: ui },
		async ({ range }) => {
			try {
				const paid = "payments WHERE status = 'paid'";
				const [overview, count, revenue] = await Promise.all([paymentsOverview(env), series(env.DB, range, paid, "1", "paid_at"), series(env.DB, range, paid, "amount", "paid_at")]);
				return ok({ ...overview, activity: { count, revenue } });
			} catch (err) {
				return { ...ok({ ok: false, error: String((err as Error).message ?? err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"status",
		{ description: "Health of the integrations (Tyxter number + webhooks, keys present, sites count) and the cost of every paid API in the range: costs.byService (OpenRouter real, Places/Apify/Tyxter/AbacatePay at list price, Cloudflare from its analytics), Tyxter wallet balance.", inputSchema: range, _meta: ui },
		async ({ range }) => ok(await status(env, range)),
	);

	s.registerTool(
		"list_sites",
		{ description: "Generated sites, newest first: business, category, hero (contact), generated at, link, preview/official, credits spent; plus sites over time for the chart range.", inputSchema: range, _meta: ui },
		async ({ range }) => ok(await listSites(env, range)),
	);

	s.registerTool(
		"list_heroes",
		{ description: "Heroes (contacts who messaged), latest activity first: first seen, last message, credit balance, sites generated, deals per status, R$ closed; plus period KPIs and closed sales over time.", inputSchema: range, _meta: ui },
		async ({ range }) => ok(await listHeroes(env, range)),
	);

	s.registerTool(
		"funnel",
		{
			description:
				"Sales funnel for a period (24h, 7d, 30d, tudo): landing views/WhatsApp clicks (sessions), then the people whose first WhatsApp message is in the period, each counted up to the furthest stage reached (location → list → pick → site → proposal → kit → talked to the owner → closed), with % of previous/top, the biggest drop in plain Portuguese, side counts (lost deals, credits bought, site/proposal views) and a per-day (24h: per-hour) chart. Test traffic excluded.",
			inputSchema: { period: z.enum(PERIODS).default("7d").describe("24h, 7d, 30d or tudo") },
			_meta: ui,
		},
		async ({ period }) => ok(await funnel(env.DB, period)),
	);

	const hours = z.union([z.string(), z.object({ days: z.string(), time: z.string() })]);
	s.registerTool(
		"generate_site",
		{
			description:
				"Generate a preview website (noindex, 'não oficial' ribbon) for a local business and publish it. Only facts given here (phone, address, hours, photos, rating, quotes) appear on the site; the model writes the copy. Pass slug to regenerate an existing site in place. Returns {slug, url, preview_url}.",
			inputSchema: {
				business: z.object({
					name: z.string().min(1),
					category: z.string().optional(),
					neighborhood: z.string().optional(),
					address: z.string().optional(),
					phone: z.string().optional(),
					whatsapp: z.string().optional(),
					instagram: z.string().optional(),
					hours: z.array(hours).optional(),
					rating: z.number().optional(),
					reviews: z.number().optional(),
					website: z.string().optional(),
					mapsUrl: z.string().optional(),
					photoUrl: z.string().optional(),
					photos: z.array(z.string()).optional(),
					quotes: z.array(z.object({ text: z.string(), author: z.string().optional() })).optional(),
					info: z.string().optional().describe("Free text: what they sell, prices, story (from the hero or the owner)."),
				}),
				slug: z.string().optional(),
				contact: z.string().optional().describe("WhatsApp contact (E.164) paying 1 credit; fails when their balance is 0."),
			},
		},
		async ({ business, slug, contact }) => {
			try {
				const input = await withBrand(env, business, business);
				const site = await generateAndPublish(env, input, { slug, origin, contact: contact && contactKey(contact) });
				const og = await publishOg(env, site.slug);
				return ok({ ok: true, ...site, og_image: og ? `${site.url}/og.jpg` : null });
			} catch (err) {
				return { ...ok({ ok: false, error: String(err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"get_site",
		{ description: "The deco page block JSON (pages-home.json) of a generated site.", inputSchema: { slug: z.string() } },
		async ({ slug }) => {
			const obj = await env.SITES?.get(siteKey(slug, "pages-home.json"));
			if (!obj) return { ...ok({ ok: false, error: `no site ${slug}` }), isError: true };
			return ok({ ok: true, slug, page: await obj.json() });
		},
	);

	s.registerTool(
		"rerender_sites",
		{
			description:
				"Re-render stored sites' index.html from their pages-home.json with the current renderer (theme/contrast fixes), no model call, no credit. Drops og.jpg so the card is redrawn on the next request. No slugs = every site (max 500). refreshPhotos: true also refetches each site's Google photos (up to 10, banner first) and reviews (author, avatar, stars) by place id or name + address and re-assembles the page (copy/theme kept; ~1 Places call + 10 photo calls per site; max 30 sites per call, slugs required).",
			inputSchema: { slugs: z.array(z.string()).optional(), refreshPhotos: z.boolean().optional() },
		},
		async ({ slugs, refreshPhotos: refresh }) => {
			if (refresh) {
				if (!env.SITES) return { ...ok({ ok: false, error: "R2 binding SITES missing" }), isError: true };
				if (!slugs?.length || slugs.length > 30) return { ...ok({ ok: false, error: "refreshPhotos needs 1–30 slugs" }), isError: true };
				const done: { slug: string; photos: number; quotes: number; sections: string[] }[] = [];
				const failed: { slug: string; error: string }[] = [];
				for (const slug of slugs) {
					try {
						done.push({ slug, ...(await refreshPhotos(env, slug)) });
					} catch (err) {
						failed.push({ slug, error: String(err) });
					}
				}
				return ok({ ok: !failed.length, refreshed: done.length, done, failed });
			}
			if (!env.SITES) return { ...ok({ ok: false, error: "R2 binding SITES missing" }), isError: true };
			let list = slugs ?? [];
			if (!list.length) list = (await env.SITES.list({ prefix: "sites/", delimiter: "/", limit: 500 })).delimitedPrefixes.map((p) => p.split("/")[1]!);
			const done: string[] = [];
			const failed: { slug: string; error: string }[] = [];
			for (const slug of list) {
				try {
					const obj = await env.SITES.get(siteKey(slug, "pages-home.json"));
					if (!obj) throw new Error("no pages-home.json");
					const html = await renderPage((await obj.json()) as Page);
					await env.SITES.put(siteKey(slug, "index.html"), html, { httpMetadata: { contentType: "text/html; charset=utf-8" }, customMetadata: obj.customMetadata });
					await env.SITES.delete(`sites/${slug}/og.jpg`);
					done.push(slug);
				} catch (err) {
					failed.push({ slug, error: String(err) });
				}
			}
			return ok({ ok: !failed.length, rerendered: done.length, done, failed });
		},
	);

	const pkg = z.enum(Object.keys(PACKAGES) as [keyof typeof PACKAGES, ...(keyof typeof PACKAGES)[]]);
	s.registerTool(
		"buy_credits",
		{
			description: `Create a Pix for a credits package through Tyxter Payments (AbacatePay) (R$ → credits: ${Object.entries(PACKAGES).map(([k, p]) => `${k}→${p.credits}`).join(", ")}). Returns {url, pix_code}; credits are granted on Tyxter's payment.paid webhook.`,
			inputSchema: { contact: z.string(), package: pkg },
		},
		async ({ contact, package: p }) => {
			try {
				return ok({ ok: true, ...(await buyCredits(env, contactKey(contact), p)) });
			} catch (err) {
				return { ...ok({ ok: false, error: String((err as Error).message ?? err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"credits",
		{ description: "Credit balance of a contact (1 credit = 1 site) and their ledger, newest first.", inputSchema: { contact: z.string() } },
		async ({ contact }) => {
			const c = contactKey(contact);
			const { results } = await env.DB.prepare(`SELECT delta, reason, ref, at FROM credits WHERE contact = ? ORDER BY id DESC LIMIT 100`).bind(c).all();
			return ok({ contact: c, balance: await balance(env.DB, c), ledger: results });
		},
	);

	s.registerTool(
		"grant_credits",
		{
			description: "Admin: add (or remove, negative delta) credits for a contact.",
			inputSchema: { contact: z.string(), delta: z.number().int().refine((n) => n !== 0), reason: z.enum(["admin", "refund"]).default("admin") },
		},
		async ({ contact, delta, reason }) => {
			const c = contactKey(contact);
			await grant(env.DB, c, delta, reason);
			return ok({ ok: true, contact: c, balance: await balance(env.DB, c) });
		},
	);

	s.registerTool(
		"nearby_leads",
		{
			description:
				"Prospecting list: up to 20 local businesses around a point (Google Places), businesses WITHOUT a website first, then open now, then nearest. Use it to pick shops a hero can go sell a site to.",
			inputSchema: { latitude: z.number(), longitude: z.number(), radius: z.number().optional().describe("meters, 100–2000, default 500") },
		},
		async ({ latitude, longitude, radius }) => {
			try {
				return ok({ ok: true, leads: await nearbyLeads(env, latitude, longitude, radius) });
			} catch (err) {
				return { ...ok({ ok: false, error: String((err as Error).message ?? err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"deals",
		{ description: "Sales pipeline: deals (hero contact × business), newest first. Status site_pronto → abordado → objecao → fechado | perdido.", inputSchema: { contact: z.string().optional() } },
		async ({ contact }) => ok({ deals: (await listDeals(env.DB, contact && contactKey(contact))).map(({ data, ...d }) => d) }),
	);

	s.registerTool(
		"sales_kit",
		{
			description: "Sales kit for a business (approach, price R$100–1000, 4 objections, closing + Pix, follow-up), from the facts given only. slug = its generated site.",
			inputSchema: {
				business: z.object({
					name: z.string().min(1),
					category: z.string().optional(),
					address: z.string().optional(),
					phone: z.string().optional(),
					rating: z.number().optional(),
					reviews: z.number().optional(),
					website: z.string().optional(),
				}),
				slug: z.string().optional(),
			},
		},
		async ({ business, slug }) => ok({ price: suggestedPrice(business), kit: await salesKit(env, business, slug && `https://${slug}.${SITE_DOMAIN}`) }),
	);

	s.registerTool(
		"proposal",
		{
			description:
				"Proposal for a hero's latest deal: an A4 page (site preview, same-category places nearby from Google, why it matters, price, hero's contact) at <slug>.heroidobairro.com.br/p/<token>, plus a PDF when the BROWSER binding is there. Doesn't message anyone.",
			inputSchema: { contact: z.string().min(1).describe("hero's WhatsApp, E.164") },
		},
		async ({ contact }) => {
			const deal = await latestDeal(env.DB, contactKey(contact));
			if (!deal) return { ...ok({ ok: false, error: "no deal for this contact" }), isError: true };
			const { url, pdfUrl, data } = await buildProposal(env, deal);
			return ok({ ok: true, url, pdfUrl, price: data.price, rivals: data.rivals, copy: data.copy });
		},
	);

	s.registerResource("admin", UI, { mimeType: MCP_APP_MIME, description: "Admin: conversations, payments, status" }, async () => ({
		contents: [{ uri: UI, mimeType: MCP_APP_MIME, text: ADMIN_HTML }],
	}));

	return s;
}

/** One server + transport per request: the SDK transport is single-use. */
export async function handleMcp(req: Request, env: Env): Promise<Response> {
	await ensureSchema(env.DB);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	await server(env, new URL(req.url).origin).connect(transport);
	return transport.handleRequest(req);
}

const failed = (err: unknown) => ({ error: String((err as Error)?.message ?? err) });

async function status(env: Env, range: Range = "1d") {
	const [number, webhooks, sites, openrouter, outstanding, spent, generated, cost] = await Promise.all([
		(async () => {
			const id = await senderId(env);
			const { data } = await tyxter<{ data: { id: string; phone: string; status: string }[] }>(env, "GET", "/v1/phone-numbers");
			const n = data.find((x) => x.id === id);
			return { id, phone: n?.phone ?? null, status: n?.status ?? null };
		})().catch(failed),
		tyxter<{ data: { id: string; url: string; status: string }[] }>(env, "GET", "/v1/webhook-endpoints")
			.then(({ data }) => data.map(({ id, url, status }) => ({ id, url, status })))
			.catch(failed),
		// ponytail: counts up to 1000 sites (one list page), paginate if we ever get there.
		env.SITES ? env.SITES.list({ prefix: "sites/", delimiter: "/", limit: 1000 }).then((r) => r.delimitedPrefixes.length).catch(() => null) : null,
		env.OPENROUTER_API_KEY ? openrouterUsage(env.OPENROUTER_API_KEY).catch(failed) : null,
		env.DB.prepare(`SELECT COALESCE(SUM(delta), 0) AS n FROM credits`).all<{ n: number }>().then((r) => Number(r.results[0]?.n ?? 0)),
		series(env.DB, range, "credits WHERE reason = 'site_generated'", "-delta"),
		sitesGenerated(env, range),
		costs(env, range).catch(failed),
	]);
	return { costs: cost, number, webhooks, openrouter: !!env.OPENROUTER_API_KEY, openrouterUsage: openrouter, abacatepay: !!env.ABACATEPAY_API_KEY, sites, credits: { outstanding }, activity: { sites: generated, creditsSpent: spent } };
}

/** OpenRouter key usage in USD: {usage, limit (null = unlimited), limit_remaining}. */
async function openrouterUsage(key: string) {
	const res = await fetch("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${key}` } });
	if (!res.ok) throw new Error(`openrouter ${res.status}`);
	const { data } = (await res.json()) as { data: { usage: number; limit: number | null; limit_remaining: number | null } };
	return { usage: data.usage, limit: data.limit, limit_remaining: data.limit_remaining };
}

/** Sites (re)generated per window, from the R2 upload time of index.html. */
async function sitesGenerated(env: Env, range: Range) {
	if (!env.SITES) return bucketize(range, []);
	// ponytail: one list page (1000 objects ≈ 500 sites); paginate with the cursor past that.
	const { objects } = await env.SITES.list({ prefix: "sites/", limit: 1000 }).catch(() => ({ objects: [] as R2Object[] }));
	return bucketize(range, objects.filter((o) => o.key.endsWith("/index.html")).map((o) => [o.uploaded.getTime(), 1] as [number, number]));
}

/** Phones → names, one query (json_each: D1 caps bound params at 100). */
async function names(db: D1Database, phones: string[]) {
	const { results } = await db.prepare(`SELECT phone, name FROM contacts WHERE phone IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(phones)).all<{ phone: string; name: string | null }>();
	return new Map(results.map((r) => [r.phone, r.name]));
}

/** Every generated site (R2 index.html), newest first, joined with who paid for it and its deal. Capped at 200. */
export async function listSites(env: Env, range: Range) {
	// ponytail: one list page (1000 objects ≈ 500 sites), same ceiling as sitesGenerated; paginate with the cursor past that.
	const { objects } = env.SITES
		? await env.SITES.list({ prefix: "sites/", limit: 1000, include: ["customMetadata"] } as R2ListOptions).catch(() => ({ objects: [] as R2Object[] }))
		: { objects: [] as R2Object[] };
	const index = objects.filter((o) => o.key.endsWith("/index.html")).sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime());
	const [{ results: spent }, { results: deals }] = await Promise.all([
		// net credits per slug: the spend, minus a refund when publishing failed
		env.DB.prepare(
			`SELECT ref AS slug, MIN(CASE WHEN reason = 'site_generated' THEN contact END) AS contact, -SUM(delta) AS credits
			 FROM credits WHERE reason IN ('site_generated', 'refund') AND ref IS NOT NULL GROUP BY ref ORDER BY MAX(at) DESC LIMIT 200`,
		).all<{ slug: string; contact: string | null; credits: number }>(),
		env.DB.prepare(`SELECT contact, business, slug, status, data FROM deals ORDER BY updated_at DESC LIMIT 200`).all<{ contact: string; business: string; slug: string; status: string; data: string | null }>(),
	]);
	const bySlug = new Map(spent.map((r) => [r.slug, r]));
	const dealBy = new Map(deals.map((d) => [d.slug, d]));
	const sites = index.slice(0, 200).map((o) => {
		const slug = o.key.slice("sites/".length, -"/index.html".length);
		const deal = dealBy.get(slug);
		const credit = bySlug.get(slug);
		let category: string | null = null;
		try {
			category = deal?.data ? (JSON.parse(deal.data).category ?? null) : null;
		} catch {}
		return {
			slug,
			name: deal?.business ?? slug,
			category,
			contact: credit?.contact ?? deal?.contact ?? null,
			at: o.uploaded.getTime(),
			url: `https://${slug}.${SITE_DOMAIN}`,
			preview: o.customMetadata?.preview !== "0",
			credits: Number(credit?.credits ?? 0),
			deal: deal?.status ?? null,
		};
	});
	const who = await names(env.DB, [...new Set(sites.flatMap((s) => (s.contact ? [s.contact] : [])))]);
	return {
		sites: sites.map((s) => ({ ...s, hero: s.contact ? (who.get(s.contact) ?? null) : null })),
		activity: { sites: bucketize(range, index.map((o) => [o.uploaded.getTime(), 1] as [number, number])) },
	};
}

const STATUSES = ["site_pronto", "abordado", "objecao", "fechado", "perdido"] as const;

/** One row per contact (cap 200), by last activity (message, credit or deal), plus the period's KPIs. */
export async function listHeroes(env: Env, range: Range) {
	const db = env.DB;
	const since = Date.now() - RANGES[range].span;
	const closed = "deals WHERE status = 'fechado'";
	const [{ results: rows }, { results: dealRows }, kpi, sales, revenue] = await Promise.all([
		// every subquery hits an index: messages_contact_at, credits_contact
		db
			.prepare(
				`SELECT c.phone AS contact, c.name, c.last_at,
				   (SELECT MIN(at) FROM messages m WHERE m.contact = c.phone) AS first_at,
				   (SELECT text FROM messages m WHERE m.contact = c.phone ORDER BY at DESC, id DESC LIMIT 1) AS last_text,
				   (SELECT COALESCE(SUM(delta), 0) FROM credits k WHERE k.contact = c.phone) AS balance,
				   (SELECT COUNT(*) FROM credits k WHERE k.contact = c.phone AND k.reason = 'site_generated') AS sites,
				   (SELECT MAX(at) FROM credits k WHERE k.contact = c.phone) AS credit_at
				 FROM contacts c ORDER BY c.last_at DESC LIMIT 200`,
			)
			.all<{ contact: string; name: string | null; last_at: number; first_at: number | null; last_text: string | null; balance: number; sites: number; credit_at: number | null }>(),
		db
			.prepare(`SELECT contact, status, COUNT(*) AS n, COALESCE(SUM(price), 0) AS total, MAX(updated_at) AS at FROM deals GROUP BY contact, status LIMIT 1000`)
			.all<{ contact: string; status: string; n: number; total: number; at: number }>(),
		db
			.prepare(
				`SELECT (SELECT COUNT(DISTINCT contact) FROM messages WHERE direction = 'in' AND at > ?1) AS heroes,
				   (SELECT COUNT(*) FROM credits WHERE reason = 'site_generated' AND at > ?1) AS sites,
				   (SELECT COUNT(*) FROM deals WHERE status = 'fechado' AND updated_at > ?1) AS closed,
				   (SELECT COALESCE(SUM(price), 0) FROM deals WHERE status = 'fechado' AND updated_at > ?1) AS revenue`,
			)
			.bind(since)
			.all<{ heroes: number; sites: number; closed: number; revenue: number }>(),
		series(db, range, closed, "1", "updated_at"),
		series(db, range, closed, "COALESCE(price, 0)", "updated_at"),
	]);
	const deals = new Map<string, { counts: Record<string, number>; closed: number; at: number }>();
	for (const d of dealRows) {
		const h = deals.get(d.contact) ?? { counts: Object.fromEntries(STATUSES.map((s) => [s, 0])), closed: 0, at: 0 };
		h.counts[d.status] = Number(d.n);
		if (d.status === "fechado") h.closed = Number(d.total);
		h.at = Math.max(h.at, Number(d.at));
		deals.set(d.contact, h);
	}
	const heroes = rows
		.map((r) => {
			const d = deals.get(r.contact);
			return {
				contact: r.contact,
				name: r.name,
				first_at: r.first_at ?? r.last_at,
				last_at: r.last_at,
				last_text: r.last_text,
				balance: Number(r.balance),
				sites: Number(r.sites),
				deals: d?.counts ?? Object.fromEntries(STATUSES.map((s) => [s, 0])),
				closed: d?.closed ?? 0,
				activity_at: Math.max(r.last_at, Number(r.credit_at ?? 0), d?.at ?? 0),
			};
		})
		.sort((a, b) => b.activity_at - a.activity_at);
	const k = kpi.results[0];
	return {
		heroes,
		kpis: { heroes: Number(k?.heroes ?? 0), sites: Number(k?.sites ?? 0), closed: Number(k?.closed ?? 0), revenue: Number(k?.revenue ?? 0) },
		activity: { sales, revenue },
	};
}
