// Admin as an MCP App: tools + one ui:// HTML resource, stateless Streamable HTTP.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { type Env, ensureSchema, getConversation, listConversations, saveMessage } from "./db.ts";
import { abacatepay, paymentsOverview } from "./abacatepay.ts";
import { ADMIN_HTML } from "./admin-ui.ts";
import { nearbyLeads } from "./leads.ts";
import { generateAndPublish, siteKey } from "./site/generate.ts";
import { senderId, sendText, toE164, tyxter } from "./tyxter.ts";

const UI = "ui://heroidobairro/admin";
const MCP_APP_MIME = "text/html;profile=mcp-app";
const ui = { ui: { resourceUri: UI } };

const ok = (data: Record<string, unknown>) => ({
	content: [{ type: "text" as const, text: JSON.stringify(data) }],
	structuredContent: data,
});

function server(env: Env, origin: string) {
	const s = new McpServer({ name: "heroidobairro", version: "0.1.0" });

	s.registerTool(
		"list_conversations",
		{ description: "WhatsApp conversations, most recent first, with the last message.", _meta: ui },
		async () => ok({ conversations: await listConversations(env.DB) }),
	);

	s.registerTool(
		"get_conversation",
		{
			description: "Messages of one conversation (oldest first). contact is E.164, e.g. +5521999999999.",
			inputSchema: { contact: z.string() },
			_meta: ui,
		},
		async ({ contact }) => {
			const c = toE164(contact);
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
			const c = toE164(contact);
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
		{ description: "AbacatePay products + recent payments (hosted checkouts and PIX), with paid/pending totals. Amounts in cents.", _meta: ui },
		async () => {
			try {
				return ok(await paymentsOverview(env));
			} catch (err) {
				return { ...ok({ ok: false, error: String((err as Error).message ?? err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"status",
		{ description: "Health of the integrations: Tyxter active number and webhook endpoints, OpenRouter/AbacatePay keys present, generated sites count.", _meta: ui },
		async () => ok(await status(env)),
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
			},
		},
		async ({ business, slug }) => {
			try {
				return ok({ ok: true, ...(await generateAndPublish(env, business, { slug, origin })) });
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

async function status(env: Env) {
	const [number, webhooks, sites] = await Promise.all([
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
	]);
	return { number, webhooks, openrouter: !!env.OPENROUTER_API_KEY, abacatepay: !!env.ABACATEPAY_API_KEY, sites };
}
