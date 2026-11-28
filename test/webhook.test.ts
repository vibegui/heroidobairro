import { afterEach, expect, mock, test } from "bun:test";
import app from "../src/index.ts";
import { verifySignature, waitDispatched } from "../src/tyxter.ts";
import { fakeD1, SECRET, sign } from "./helpers.ts";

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
	expect(list.result.tools.map((t: any) => t.name).sort()).toEqual(["abacatepay", "buy_credits", "credits", "deals", "generate_site", "get_conversation", "get_site", "grant_credits", "list_conversations", "nearby_leads", "payments_overview", "proposal", "sales_kit", "send_message", "status", "tyxter"]);
});

test("waitDispatched: polls until the message leaves the queue, bounded", async () => {
	const env = { TYXTER_API_KEY: "tx_sandbox_x" };
	const seq = ["accepted", "queued", "sent"];
	let gets = 0;
	globalThis.fetch = mock(async () => new Response(JSON.stringify({ status: seq[Math.min(gets++, 2)] }))) as any;
	expect(await waitDispatched(env, "m1", 1000, 1)).toBe("sent");
	expect(gets).toBe(3);

	globalThis.fetch = mock(async () => new Response(JSON.stringify({ status: "queued" }))) as any;
	expect(await waitDispatched(env, "m2", 30, 5)).toBe("queued"); // gives up, caller sends anyway
});
