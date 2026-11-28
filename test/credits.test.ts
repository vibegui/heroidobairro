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

/** Tyxter mock: POST /v1/payments → link_pending (or ready at once), GET /v1/payments/{id} → the Pix code; sends → msg ids. */
function mockTyxter(opts: { ready?: boolean; refusePix?: boolean } = {}) {
	const calls: { url: string; method: string; body: any }[] = [];
	let n = 0;
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		const method = init?.method ?? "GET";
		const body = init?.body ? JSON.parse(init.body) : undefined;
		calls.push({ url: u, method, body });
		if (u.endsWith("/v1/payments") && method === "POST") {
			if (opts.refusePix && body.provider_options) return Response.json({ error: { code: "payment_provider_options_unsupported", message: "no" } }, { status: 400 });
			const id = `pay_${++n}`;
			const hosted = !body.provider_options;
			return Response.json({ id, status: opts.ready ? "link_generated" : "link_pending", payment_link_url: opts.ready && hosted ? `https://pay.example/${id}` : null, pix_copy_paste: opts.ready && !hosted ? `00020101PIX${id}` : null });
		}
		const get = /\/v1\/payments\/(pay_\d+)$/.exec(u);
		if (get) return Response.json({ id: get[1], status: "link_generated", payment_link_url: null, pix_copy_paste: `00020101PIX${get[1]}` });
		return Response.json({ id: `msg_${calls.length}`, status: "sent" }); // Tyxter send / message read
	}) as any;
	return calls;
}

const TX = { TYXTER_API_KEY: "tx_test", TYXTER_PHONE_NUMBER_ID: "cm_phone" };

test("buyCredits: Tyxter transparent Pix, polled until the code exists, saved, a fresh pending one reused", async () => {
	const DB = await db();
	const calls = mockTyxter();
	const env = { DB, ...TX } as any;
	const c = await buyCredits(env, C, "5", 1);
	expect(c).toMatchObject({ id: "pay_1", credits: 2, amount: 500, pix_code: "00020101PIXpay_1", url: null });
	const create = calls.find((x) => x.method === "POST" && x.url.endsWith("/v1/payments"))!;
	expect(create.url).toBe("https://api.tyxter.com/v1/payments");
	expect(create.body).toMatchObject({ amount_brl_centavos: 500, metadata: { contact: C, package: "5" }, provider_options: { abacate_pay: { charge_type: "pix" } } });
	expect(create.body.description).toContain("2 créditos");
	expect(calls.filter((x) => x.url.endsWith("/v1/payments/pay_1")).length).toBe(1);
	const before = calls.length;
	expect((await buyCredits(env, C, "5", 1)).pix_code).toBe(c.pix_code); // reuse: no new call
	expect(calls.length).toBe(before);
	expect(DB.raw.prepare("SELECT id, contact, package, credits, amount, status, pix_code FROM payments").all()).toEqual([
		{ id: "pay_1", contact: C, package: "5", credits: 2, amount: 500, status: "pending", pix_code: "00020101PIXpay_1" },
	]);
});

test("buyCredits: provider refuses transparent Pix → hosted link", async () => {
	const DB = await db();
	const calls = mockTyxter({ ready: true, refusePix: true });
	const c = await buyCredits({ DB, ...TX } as any, C, "10", 1);
	expect(c).toMatchObject({ url: "https://pay.example/pay_1", pix_code: null, credits: 5 });
	expect(calls.filter((x) => x.method === "POST" && x.url.endsWith("/v1/payments")).map((x) => !!x.body.provider_options)).toEqual([true, false]);
});

test("tyxter payment.paid: credits once (retries and resends ignored), less than the price ignored, then WhatsApp", async () => {
	const DB = await db();
	const calls = mockTyxter({ ready: true });
	const env = { DB, ...TX, TYXTER_WEBHOOK_SIGNING_SECRET: SECRET } as any;
	await grant(DB, C, 3, "admin");
	const { id } = await buyCredits(env, C, "10", 1);
	const post = async (envelope: string, data: object) => {
		const raw = JSON.stringify({ id: envelope, type: "payment.paid", occurred_at: new Date().toISOString(), data: { id, object: "payment_request", status: "paid", amount_brl: "10.00", currency: "BRL", ...data } });
		const headers = await sign(raw);
		headers.set("tyxter-webhook-id", envelope);
		const waits: Promise<unknown>[] = [];
		const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
		const res = await app.fetch(new Request("https://x/tyxter/webhook", { method: "POST", headers, body: raw }), env, ctx as any);
		await Promise.all(waits);
		return res.status;
	};

	expect(await post("evt_a", { amount_brl: "9.99" })).toBe(200); // underpaid: nothing
	expect(await balance(DB, C)).toBe(3);
	expect(await post("evt_b", {})).toBe(200);
	expect(await post("evt_b", {})).toBe(200); // retry
	expect(await post("evt_c", {})).toBe(200); // resend, new envelope
	expect(await post("evt_d", { id: "pay_not_ours" })).toBe(200);

	expect(await balance(DB, C)).toBe(8);
	expect(DB.raw.prepare("SELECT status FROM payments").get()).toEqual({ status: "paid" });
	const sends = calls.filter((c) => c.method === "POST" && c.url.endsWith("/v1/messages"));
	expect(sends.length).toBe(1);
	expect(sends[0].body.message.text.body).toBe("Pix confirmado! +5 créditos. Saldo: 8");
});

test("whatsapp: promo on first message, 'saldo' and 'comprar 5' answered before the agent", async () => {
	const DB = fakeD1();
	const calls = mockTyxter({ ready: true });
	const env = { DB, TYXTER_API_KEY: "tx_sandbox_x", TYXTER_WEBHOOK_SIGNING_SECRET: SECRET, TYXTER_PHONE_NUMBER_ID: "cm_phone" };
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
	expect(out[1]).toContain("*2 créditos por R$ 5*");
	expect(out[2]).toBeUndefined(); // one native message, not the code as text
	const order = calls.find((c) => c.method === "POST" && c.url.endsWith("/v1/messages") && c.body.message.type === "interactive")?.body.message.interactive;
	expect(order.type).toBe("order_details"); // WhatsApp shows "Copiar código Pix"
	expect(order.action.parameters.payment_settings[0].pix_dynamic_code.code).toBe("00020101PIXpay_1");
	expect(order.action.parameters.total_amount).toEqual({ value: 500, offset: 100 });
	expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/v1/payments"))).toBe(true);
	expect(await balance(DB, C)).toBe(10);
	expect(DB.raw.prepare("SELECT name FROM contacts").get()).toEqual({ name: "Ana" });
});

test("reconcilePending: credits a pending Pix that AbacatePay reports PAID (Tyxter missed it)", async () => {
	const DB = fakeD1();
	const { reconcilePending } = await import("../src/credits.ts");
	await ensureSchema(DB);
	DB.raw.prepare(`INSERT INTO payments (id, contact, package, credits, amount, status, at) VALUES ('pay_9', '+5521999990000', '10', 5, 1000, 'pending', ?)`).run(Date.now());
	globalThis.fetch = (async (url: any) => {
		const u = String(url);
		if (u.includes("/v1/payments/pay_9")) return Response.json({ status: "link_generated", provider_payment_id: "pix_char_X" });
		if (u.includes("/v2/transparents/check?id=pix_char_X")) return Response.json({ success: true, data: { status: "PAID" }, error: null });
		return Response.json({});
	}) as any;
	const done = await reconcilePending({ DB, TYXTER_API_KEY: "tx_sandbox_x", ABACATEPAY_API_KEY: "k" } as any);
	expect(done).toEqual([{ contact: "+5521999990000", text: "Pix confirmado! +5 créditos. Saldo: 5" }]);
	expect(await reconcilePending({ DB, TYXTER_API_KEY: "tx_sandbox_x", ABACATEPAY_API_KEY: "k" } as any)).toEqual([]); // once
});
