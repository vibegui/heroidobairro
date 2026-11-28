import { afterEach, expect, mock, test } from "bun:test";
import { balance, buyCredits, grant, grantPromo, NoCredits, spend } from "../src/credits.ts";
import { ensureSchema } from "../src/db.ts";
import app from "../src/index.ts";
import { generateAndPublish } from "../src/site/generate.ts";
import { fakeD1, SECRET, sign } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
async function db() {
	const DB = fakeD1();
	await ensureSchema(DB);
	return DB;
}

test("ledger: purchase and promo are idempotent by (reason, ref), admin/spend are not", async () => {
	const DB = await db();
	expect(await grant(DB, C, 5, "purchase", "bill_1")).toBe(true);
	expect(await grant(DB, C, 5, "purchase", "bill_1")).toBe(false);
	expect(await grant(DB, C, 2, "admin")).toBe(true);
	expect(await grant(DB, C, 2, "admin")).toBe(true);
	expect(await balance(DB, C)).toBe(9);
});

test("promo: once per contact, PROMO_CREDITS=0 turns it off", async () => {
	const DB = await db();
	await grantPromo({ DB } as any, C);
	await grantPromo({ DB } as any, C);
	expect(await balance(DB, C)).toBe(10);
	await grantPromo({ DB, PROMO_CREDITS: "0" } as any, "+5511000000000");
	expect(await balance(DB, "+5511000000000")).toBe(0);
});

test("spend: fails at 0, never goes negative", async () => {
	const DB = await db();
	await expect(spend(DB, C, "padaria")).rejects.toBeInstanceOf(NoCredits);
	await grant(DB, C, 1, "admin");
	await spend(DB, C, "padaria");
	await expect(spend(DB, C, "padaria-2")).rejects.toBeInstanceOf(NoCredits);
	expect(await balance(DB, C)).toBe(0);
});

test("generateAndPublish with a contact: spends 1, refunds on failure, refuses at 0", async () => {
	const DB = await db();
	const SITES = { head: async () => null, put: async () => {} };
	await grant(DB, C, 1, "admin");
	await generateAndPublish({ DB, SITES } as any, { name: "Padaria" } as any, { contact: C });
	expect(await balance(DB, C)).toBe(0);
	await expect(generateAndPublish({ DB, SITES } as any, { name: "Padaria" } as any, { contact: C })).rejects.toThrow("Sem créditos");
	await grant(DB, C, 1, "admin");
	const broken = { head: async () => null, put: async () => Promise.reject(new Error("r2 down")) };
	await expect(generateAndPublish({ DB, SITES: broken } as any, { name: "Padaria" } as any, { contact: C })).rejects.toThrow("r2 down");
	expect(await balance(DB, C)).toBe(1);
});

function mockAbacate() {
	const calls: { url: string; body: any }[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		calls.push({ url: u, body: init?.body ? JSON.parse(init.body) : undefined });
		if (u.endsWith("/v2/checkouts/create")) return Response.json({ success: true, data: { id: `bill_${calls.length}`, url: `https://app.abacatepay.com/pay/bill_${calls.length}`, status: "PENDING" } });
		return Response.json({ id: "msg_out" }); // Tyxter send
	}) as any;
	return calls;
}

test("buy_credits: creates a Pix checkout for the package, saves it, reuses a fresh pending one", async () => {
	const DB = await db();
	const calls = mockAbacate();
	const env = { DB, ABACATEPAY_API_KEY: "abc_test" } as any;
	const c = await buyCredits(env, C, "5");
	expect(c).toMatchObject({ credits: 2, amount: 500, url: "https://app.abacatepay.com/pay/bill_1" });
	expect(calls[0].body).toMatchObject({ items: [{ id: "prod_3eQakdBNPenJYKQLrLPQAQxf", quantity: 1 }], methods: ["PIX"] });
	expect((await buyCredits(env, C, "5")).id).toBe(c.id);
	expect(calls.length).toBe(1);
	expect(DB.raw.prepare("SELECT contact, package, credits, amount, status FROM payments").all()).toEqual([{ contact: C, package: "5", credits: 2, amount: 500, status: "pending" }]);
});

async function abacateHeaders(raw: string, secret = "s3cret") {
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(
			"t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9",
		),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw))).toString("base64");
	return { "x-webhook-secret": secret, "x-webhook-signature": sig };
}

test("abacatepay webhook: paid → credits once (replay and resend ignored), then WhatsApp", async () => {
	const DB = await db();
	const calls = mockAbacate();
	const env = { DB, ABACATEPAY_API_KEY: "abc_test", ABACATEPAY_WEBHOOK_SECRET: "s3cret", TYXTER_API_KEY: "tx_test", TYXTER_PHONE_NUMBER_ID: "cm_phone" } as any;
	await grant(DB, C, 3, "admin");
	const { id } = await buyCredits(env, C, "10");
	const event = (logId: string) =>
		JSON.stringify({ id: logId, event: "checkout.completed", apiVersion: 2, devMode: false, data: { checkout: { id, status: "PAID", amount: 1000, paidAmount: 1000 } } });
	const post = async (raw: string, headers: Record<string, string>, query = "") => {
		const waits: Promise<unknown>[] = [];
		const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
		const res = await app.fetch(new Request(`https://x/abacatepay/webhook${query}`, { method: "POST", headers, body: raw }), env, ctx as any);
		await Promise.all(waits);
		return res.status;
	};

	const raw = event("log_1");
	expect(await post(raw, await abacateHeaders(raw, "wrong"))).toBe(401);
	expect(await post(raw, { ...(await abacateHeaders(raw)), "x-webhook-signature": "AAAA" })).toBe(401);
	expect(await post(raw, await abacateHeaders(raw))).toBe(200);
	expect(await post(raw, await abacateHeaders(raw))).toBe(200); // retry, same log id
	const resend = event("log_2"); // manual resend from the dashboard: new log id, same checkout
	const { "x-webhook-secret": _, ...sigOnly } = await abacateHeaders(resend);
	expect(await post(resend, sigOnly, "?webhookSecret=s3cret")).toBe(200);

	expect(await balance(DB, C)).toBe(8);
	expect(DB.raw.prepare("SELECT status FROM payments").get()).toEqual({ status: "paid" });
	const sends = calls.filter((c) => c.url.endsWith("/v1/messages"));
	expect(sends.length).toBe(1);
	expect(sends[0].body.message.text.body ?? JSON.stringify(sends[0].body)).toContain("Pix confirmado! +5 créditos. Saldo: 8");
});

test("whatsapp: promo on first message, 'saldo' and 'comprar 5' answered before the agent", async () => {
	const DB = fakeD1();
	const calls = mockAbacate();
	const env = { DB, TYXTER_API_KEY: "tx_sandbox_x", TYXTER_WEBHOOK_SIGNING_SECRET: SECRET, TYXTER_PHONE_NUMBER_ID: "cm_phone", ABACATEPAY_API_KEY: "abc_test" };
	let n = 0;
	const say = async (text: string) => {
		const body = JSON.stringify({
			type: "message.received",
			data: { message_id: `wamid_${++n}`, sender: { type: "phone", id: "5521999990000", profile_name: "Ana" }, recipient: { id: "cm_phone" }, content: { type: "text", text: { body: text } } },
		});
		const headers = await sign(body);
		headers.set("tyxter-webhook-id", `evt_${n}`);
		const waits: Promise<unknown>[] = [];
		const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
		await app.fetch(new Request("https://x/tyxter/webhook", { method: "POST", headers, body }), env, ctx as any);
		await Promise.all(waits);
	};
	await say("Saldo");
	await say("comprar 5");
	const out = DB.raw.prepare("SELECT text FROM messages WHERE direction = 'out' ORDER BY id").all().map((r: any) => r.text);
	expect(out[0]).toContain("Seu saldo: *10 créditos*");
	expect(out[1]).toContain("https://app.abacatepay.com/pay/bill_");
	expect(calls.some((c) => c.url.endsWith("/v2/checkouts/create"))).toBe(true);
	expect(await balance(DB, C)).toBe(10);
	expect(DB.raw.prepare("SELECT name FROM contacts").get()).toEqual({ name: "Ana" });
});
