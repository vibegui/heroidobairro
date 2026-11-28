import { Hono } from "hono";
import { type Env, ensureSchema, firstDelivery, getConversation, saveMessage } from "./db.ts";
import { handleMcp } from "./mcp.ts";
import { reply } from "./reply.ts";
import { inboundText, markRead, sendText, toE164, verifySignature } from "./tyxter.ts";

const app = new Hono<{ Bindings: Env }>();

app.get("/", (c) =>
	c.html(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Herói do Bairro</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem}</style></head>
<body><h1>Herói do Bairro</h1><p>heroidobairro.com.br · o agente no WhatsApp que acha os negócios do seu bairro sem presença digital e monta a solução pra você vender. Mensagens chegam via Tyxter em <code>/tyxter/webhook</code>; o admin é um MCP App em <code>/mcp</code>.</p></body></html>`),
);

app.get("/health", (c) =>
	c.json({
		ok: true,
		tyxter: !!c.env.TYXTER_API_KEY && !!c.env.TYXTER_WEBHOOK_SIGNING_SECRET,
		mcpAuth: !!c.env.MCP_AUTH_TOKEN,
	}),
);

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
	const text = inboundText(data.content);
	const name = typeof data.metadata?.name === "string" ? data.metadata.name : undefined;
	await saveMessage(c.env.DB, contact, "in", text, name);

	c.executionCtx.waitUntil(respond(c.env, contact, text, data.message_id));
	return c.text("ok");
});

async function respond(env: Env, contact: string, text: string, messageId: string) {
	try {
		await markRead(env, messageId).catch(() => {}); // cosmetic
		const answer = await reply(text, await getConversation(env.DB, contact, 30));
		if (!answer) return;
		await sendText(env, contact, answer);
		await saveMessage(env.DB, contact, "out", answer);
	} catch (err) {
		console.error("reply failed", { contact, err: String(err) });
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
