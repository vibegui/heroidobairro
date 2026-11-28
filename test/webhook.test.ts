import { Database } from "bun:sqlite";
import { afterEach, expect, mock, test } from "bun:test";
import app from "../src/index.ts";
import { verifySignature } from "../src/tyxter.ts";

const SECRET = "whsec_test";

/** Just enough of D1 over bun:sqlite for our queries. */
function fakeD1() {
	const db = new Database(":memory:");
	const prepare = (sql: string) => {
		let args: any[] = [];
		const stmt = {
			bind: (...a: any[]) => ((args = a), stmt),
			run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
			all: async () => ({ results: db.prepare(sql).all(...args) }),
		};
		return stmt;
	};
	return { prepare, batch: async (stmts: any[]) => Promise.all(stmts.map((s) => s.run())), raw: db } as any;
}

async function sign(body: string, ts = Math.floor(Date.now() / 1000)) {
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${body}`));
	const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
	return new Headers({ "tyxter-webhook-id": "evt_1", "tyxter-webhook-timestamp": String(ts), "tyxter-webhook-signature": hex });
}

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

test("verifySignature", async () => {
	const h = await sign("{}");
	expect(await verifySignature("{}", h, SECRET)).toBe(true);
	expect(await verifySignature("{ }", h, SECRET)).toBe(false); // body tampered
	expect(await verifySignature("{}", h, "other")).toBe(false);
	expect(await verifySignature("{}", h, undefined)).toBe(false); // fails closed
	expect(await verifySignature("{}", await sign("{}", 1), SECRET)).toBe(false); // stale
});

test("webhook: verify, store, reply, dedupe", async () => {
	const DB = fakeD1();
	const env = { DB, TYXTER_API_KEY: "tx_sandbox_x", TYXTER_WEBHOOK_SIGNING_SECRET: SECRET, TYXTER_PHONE_NUMBER_ID: "cm_phone" };
	const calls: { url: string; body: any }[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : undefined });
		return new Response(JSON.stringify({ id: "msg_out" }), { status: 200 });
	}) as any;

	const body = JSON.stringify({
		type: "message.received",
		data: { message_id: "wamid_1", sender: { type: "phone", id: "5521999990000" }, recipient: { id: "cm_phone" }, metadata: { name: "Ana" }, content: { type: "text", text: { body: "oi" } } },
	});
	const post = async (headers: Headers) => {
		const waits: Promise<unknown>[] = [];
		const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
		const res = await app.fetch(new Request("https://x/tyxter/webhook", { method: "POST", headers, body }), env, ctx as any);
		await Promise.all(waits);
		return res.status;
	};

	expect(await post(new Headers({ "tyxter-webhook-timestamp": "1", "tyxter-webhook-signature": "00" }))).toBe(401);
	expect(await post(await sign(body))).toBe(200);
	expect(await post(await sign(body))).toBe(200); // redelivery, same envelope id

	const rows = DB.raw.prepare("SELECT contact, direction, text FROM messages ORDER BY id").all();
	expect(rows).toEqual([
		{ contact: "+5521999990000", direction: "in", text: "oi" },
		{ contact: "+5521999990000", direction: "out", text: "Recebi: oi" },
	]);
	expect(DB.raw.prepare("SELECT name FROM contacts").get()).toEqual({ name: "Ana" });

	const send = calls.find((c) => c.url.endsWith("/v1/messages"));
	expect(send?.body.recipient.id).toBe("+5521999990000");
	expect(send?.body.sender.id).toBe("cm_phone");
	expect(calls.filter((c) => c.url.endsWith("/v1/messages")).length).toBe(1);

	// MCP: gated, and lists the admin tools.
	const mcp = (token?: string) =>
		app.fetch(
			new Request(`https://x/mcp${token ? `?token=${token}` : ""}`, {
				method: "POST",
				headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
				body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
			}),
			{ ...env, MCP_AUTH_TOKEN: "t0k" },
		);
	expect((await mcp()).status).toBe(401);
	const list = (await (await mcp("t0k")).json()) as any;
	expect(list.result.tools.map((t: any) => t.name).sort()).toEqual(["get_conversation", "list_conversations", "send_message"]);
});
