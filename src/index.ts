import { Hono } from "hono";
import { mcpAuthorized } from "./auth.ts";
import { creditsCommand, grantPromo, notify, onPaymentPaid, reconcilePending } from "./credits.ts";
import { type Env, ensureSchema, firstDelivery, getConversation, saveMessage, setName } from "./db.ts";
import { dev } from "./dev.ts";
import { fetchLocation, isLocation, locationText } from "./location.ts";
import { handleMcp } from "./mcp.ts";
import { geoRoute, lojasRoute } from "./mapa.ts";
import { proposalCommand, proposalKey } from "./proposal.ts";
import { salesCommand } from "./sales.ts";
import { asText, type Outbound, reply, type Send } from "./reply.ts";
import { RESERVED, SITE_DOMAIN, siteKey } from "./site/generate.ts";
import { inboundText, markRead, sendDocument, sendImage, sendList, sendText, toE164, tyxter, verifySignature, waitDispatched } from "./tyxter.ts";

const app = new Hono<{ Bindings: Env }>();

// Generated sites: <slug>.heroidobairro.com.br (needs the wildcard route), or /s/<slug> on any host.
const SITE_HOST = new RegExp(`^([a-z0-9-]+)\\.${SITE_DOMAIN.replaceAll(".", "\\.")}$`);
app.use("*", async (c, next) => {
	const slug = SITE_HOST.exec(new URL(c.req.url).hostname)?.[1];
	if (!slug || RESERVED.has(slug)) return next();
	if (c.req.path === "/") return serveSite(c.env, slug);
	const proposal = /^\/p\/([^/]+)$/.exec(c.req.path)?.[1];
	return proposal ? serveProposal(c.env, slug, proposal) : notFound();
});
app.get("/s/:slug", (c) => serveSite(c.env, c.req.param("slug")));
app.get("/s/:slug/p/:file", (c) => serveProposal(c.env, c.req.param("slug"), c.req.param("file")));

/** The proposal (src/proposal.ts): <slug>/p/<token> (page) or <token>.pdf. Never indexed. */
async function serveProposal(env: Env, slug: string, file: string) {
	const m = /^([a-f0-9]{12})(\.pdf)?$/.exec(file);
	const obj = m && /^[a-z0-9-]{1,60}$/.test(slug) ? await env.SITES?.get(proposalKey(slug, m[1], m[2] ? "pdf" : "html")) : null;
	if (!obj) return notFound();
	return new Response(obj.body, {
		headers: {
			"content-type": m![2] ? "application/pdf" : "text/html; charset=utf-8",
			"cache-control": "private, max-age=300",
			"x-robots-tag": "noindex, nofollow",
			etag: obj.httpEtag,
		},
	});
}

async function serveSite(env: Env, slug: string) {
	const obj = /^[a-z0-9-]{1,60}$/.test(slug) ? await env.SITES?.get(siteKey(slug, "index.html")) : null;
	if (!obj) return notFound();
	const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", etag: obj.httpEtag });
	if (obj.customMetadata?.preview !== "0") headers.set("x-robots-tag", "noindex, nofollow");
	return new Response(obj.body, { headers });
}

const notFound = () =>
	new Response(
		`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Site não encontrado</title><body style="margin:0;min-height:100svh;display:grid;place-items:center;background:#fff8e7;color:#111;font:500 18px/1.5 system-ui,sans-serif;text-align:center;padding:24px"><div><h1 style="font-size:40px;margin:0 0 8px">Esse site ainda não existe</h1><p>Quer fazer um pro comércio do seu bairro? <a href="https://${SITE_DOMAIN}">Vire um Herói do Bairro</a>.</p></div></body></html>`,
		{ status: 404, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } },
	);

// GET / on the main hosts: the landing in public/ (the Worker runs first on "/", see wrangler.jsonc).
// The rest of public/ is served by wrangler "assets" before the Worker.
app.get("/", (c) => (c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound()));

// Mapa da landing: lojas sem site num raio e CEP/bairro → coordenadas (src/mapa.ts).
const execCtx = (c: { readonly executionCtx: { waitUntil(p: Promise<unknown>): void } }) => {
	try {
		return c.executionCtx;
	} catch {
		return undefined; // testes sem ExecutionContext
	}
};
app.get("/api/lojas", (c) => lojasRoute(c.req.raw, c.env, execCtx(c)));
app.get("/api/geo", (c) => geoRoute(c.req.raw, c.env, execCtx(c)));

app.get("/health", (c) =>
	c.json({
		ok: true,
		tyxter: !!c.env.TYXTER_API_KEY && !!c.env.TYXTER_WEBHOOK_SIGNING_SECRET,
		mcpAuth: !!c.env.MCP_AUTH_TOKEN,
	}),
);

// Agent playground for local dev (404 unless DEV_CHAT=1 on localhost).
app.route("/dev", dev);

// Tyxter: answer 2xx fast (10s deadline, never redirects), at-least-once delivery,
// 20 consecutive failures disable the endpoint. So: verify, dedupe, ack, work in waitUntil.
app.post("/tyxter/webhook", async (c) => {
	const raw = await c.req.text(); // HMAC covers the exact bytes
	if (!(await verifySignature(raw, c.req.raw.headers, c.env.TYXTER_WEBHOOK_SIGNING_SECRET))) {
		return c.text("bad signature", 401);
	}
	let event: any;
	try {
		event = JSON.parse(raw);
	} catch {
		return c.text("bad json", 400);
	}
	if (event?.type === "payment.paid") {
		// Our "comprar N" Pix (src/credits.ts). Credits granted before the 2xx (a failure gets retried), once per payment id.
		await ensureSchema(c.env.DB);
		const done = await onPaymentPaid(c.env, event.data);
		if (done) c.executionCtx.waitUntil(notify(c.env, done.contact, done.text));
		return c.text("ok");
	}
	const data = event?.type === "message.received" ? event.data : undefined;
	if (!data?.sender?.id) return c.text("ok"); // test probes, status events, withheld sender

	await ensureSchema(c.env.DB);
	if (!(await firstDelivery(c.env.DB, c.req.header("tyxter-webhook-id") ?? data.message_id))) {
		return c.text("ok");
	}

	const contact = toE164(data.sender.id);
	const name = [data.sender.profile_name, data.metadata?.name].find((n) => typeof n === "string" && n.trim()) as string | undefined;
	if (!name) c.executionCtx.waitUntil(learnName(c.env, contact, data.message_id));
	if (isLocation(data.content)) {
		// Coordinates need a message read + reverse geocode: do it after the ack.
		c.executionCtx.waitUntil(
			describeLocation(c.env, data).then(async (text) => {
				await saveMessage(c.env.DB, contact, "in", text, name);
				await respond(c.env, contact, text, data.message_id);
			}),
		);
		return c.text("ok");
	}
	const text = inboundText(data.content);
	await saveMessage(c.env.DB, contact, "in", text, name);
	await grantPromo(c.env, contact); // once per contact (insert-or-ignore)

	// "saldo", "comprar 10", "kit", "ele disse: …", "fechei 300", "proposta"…: answered here (src/credits.ts,
	// src/sales.ts, src/proposal.ts), the agent never sees them.
	c.executionCtx.waitUntil(
		creditsCommand(c.env, contact, text)
			.then((answer) => answer ?? salesCommand(c.env, contact, text))
			.then(async (answer) => {
				if (answer) return notify(c.env, contact, answer);
				if (await proposalCommand(c.env, contact, text, outbox(c.env, contact).send)) return;
				return respond(c.env, contact, text, data.message_id);
			})
			.catch((err) => console.error("command failed", { contact, err: String(err) })),
	);
	return c.text("ok");
});

/**
 * The webhook doesn't carry the WhatsApp profile name; GET /v1/messages/{id} does (sender.profile_name).
 * One read per inbound message, only while the contact has no name.
 */
async function learnName(env: Env, contact: string, messageId: string) {
	try {
		const { results } = await env.DB.prepare(`SELECT name FROM contacts WHERE phone = ?`).bind(contact).all<{ name: string | null }>();
		if (results[0]?.name) return;
		const msg = await tyxter<{ sender?: { profile_name?: string | null } }>(env, "GET", `/v1/messages/${encodeURIComponent(messageId)}`);
		const name = msg.sender?.profile_name?.trim();
		if (name) await setName(env.DB, contact, name);
	} catch (err) {
		console.error("profile name read failed", { err: String(err) });
	}
}

async function describeLocation(env: Env, data: any): Promise<string> {
	try {
		const loc = await fetchLocation(env, data.message_id, data);
		if (loc) return await locationText(loc);
	} catch (err) {
		console.error("location read failed", { err: String(err) });
	}
	return "[localização enviada, mas não deu pra ler as coordenadas]";
}

async function respond(env: Env, contact: string, text: string, messageId: string) {
	try {
		await markRead(env, messageId).catch(() => {}); // cosmetic
		// One at a time, as they're ready. Tyxter only enqueues and doesn't keep the order
		// (a raio-x text overtook the text before it on WhatsApp, not just images), so every
		// send waits for the previous one to leave the queue. The timing log shows whether
		// the ~13-message location flow still fits waitUntil's ~30s.
		// History keeps the caption for images, the question + options for lists.
		const started = Date.now();
		const out = outbox(env, contact);
		await reply(env, text, await getConversation(env.DB, contact, 30), out.send, { contact, charge: true });
		console.log("reply done", { sends: out.sends, ms: Date.now() - started, waitedMs: out.waited });
	} catch (err) {
		console.error("reply failed", { contact, err: String(err) });
	}
}

/** WhatsApp sends to one contact, in order: each waits for the previous to leave Tyxter's queue. Saved to history. */
function outbox(env: Env, contact: string) {
	let prev = "";
	const out = {
		sends: 0,
		waited: 0,
		send: (async (m) => {
			if (prev) {
				const w = Date.now();
				await waitDispatched(env, prev);
				out.waited += Date.now() - w;
			}
			const sent =
				"image" in m ? await sendImage(env, contact, m.image, m.caption)
				: "document" in m ? await sendDocument(env, contact, m.document, m.filename, m.caption)
				: "list" in m ? await sendPick(env, contact, m)
				: await sendText(env, contact, m.text);
			prev = sent?.id ?? "";
			out.sends++;
			await saveMessage(env.DB, contact, "out", asText(m));
		}) as Send,
	};
	return out;
}

/** A list, or the same question as plain text if Tyxter/Meta refuse it (the reply then comes typed). */
async function sendPick(env: Env, contact: string, m: Extract<Outbound, { list: unknown }>) {
	try {
		return await sendList(env, contact, m.list.body, m.list.button, m.list.rows);
	} catch (err) {
		console.error("list send failed, sending text", { err: String(err) });
		return sendText(env, contact, `${asText(m)}\n\nMe manda o número 👆`);
	}
}

// MCP gate: deco.chat identity JWT (email in ADMIN_EMAILS) or MCP_AUTH_TOKEN. Fails closed.
app.all("/mcp", async (c) => {
	if (!(await mcpAuthorized(c.req.raw, c.env))) return c.json({ error: "unauthorized" }, 401);
	return handleMcp(c.req.raw, c.env);
});

export default {
	fetch: app.fetch,
	/** Every minute: credit Pix payments whose payment.paid never arrived. */
	async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
		ctx.waitUntil(ensureSchema(env.DB).then(() => reconcilePending(env)).then((done) => Promise.all(done.map((d) => notify(env, d.contact, d.text)))));
	},
};
