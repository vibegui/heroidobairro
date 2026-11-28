import { Hono } from "hono";
import { type Env, ensureSchema, firstDelivery, getConversation, saveMessage } from "./db.ts";
import { dev } from "./dev.ts";
import { fetchLocation, isLocation, locationText } from "./location.ts";
import { handleMcp } from "./mcp.ts";
import { asText, type Outbound, reply } from "./reply.ts";
import { inboundText, markRead, sendImage, sendList, sendText, toE164, verifySignature, waitDispatched } from "./tyxter.ts";

const app = new Hono<{ Bindings: Env }>();

// GET / and the rest of the site: static files in public/ (wrangler "assets").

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
	const data = event?.type === "message.received" ? event.data : undefined;
	if (!data?.sender?.id) return c.text("ok"); // test probes, status events, withheld sender

	await ensureSchema(c.env.DB);
	if (!(await firstDelivery(c.env.DB, c.req.header("tyxter-webhook-id") ?? data.message_id))) {
		return c.text("ok");
	}

	const contact = toE164(data.sender.id);
	const name = typeof data.metadata?.name === "string" ? data.metadata.name : undefined;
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

	c.executionCtx.waitUntil(respond(c.env, contact, text, data.message_id));
	return c.text("ok");
});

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
		let prev = "";
		let sends = 0;
		let waited = 0;
		await reply(env, text, await getConversation(env.DB, contact, 30), async (m) => {
			if (prev) {
				const w = Date.now();
				await waitDispatched(env, prev);
				waited += Date.now() - w;
			}
			const sent = "image" in m ? await sendImage(env, contact, m.image, m.caption) : "list" in m ? await sendPick(env, contact, m) : await sendText(env, contact, m.text);
			prev = sent?.id ?? "";
			sends++;
			await saveMessage(env.DB, contact, "out", asText(m));
		});
		console.log("reply done", { sends, ms: Date.now() - started, waitedMs: waited });
	} catch (err) {
		console.error("reply failed", { contact, err: String(err) });
	}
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

// MCP gate. Token via `Authorization: Bearer`, `x-mcp-auth`, or `?token=` for
// clients (deco.chat) that only store a URL. Fails closed when unset.
app.all("/mcp", async (c) => {
	const expected = c.env.MCP_AUTH_TOKEN;
	const got =
		c.req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? c.req.header("x-mcp-auth") ?? c.req.query("token");
	if (!expected || !got || !same(got, expected)) return c.json({ error: "unauthorized" }, 401);
	return handleMcp(c.req.raw, c.env);
});

/** Constant-time string compare. */
function same(a: string, b: string) {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export default app;
