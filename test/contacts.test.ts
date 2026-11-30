import { afterEach, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ensureSchema } from "../src/db.ts";
import app from "../src/index.ts";
import { contactKey } from "../src/tyxter.ts";
import { fakeD1, SECRET, sign } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

test("contactKey: BR mobiles get the 9th digit, nothing else changes", () => {
	expect(contactKey("558381811612")).toBe("+5583981811612");
	expect(contactKey("+558381811612")).toBe("+5583981811612");
	expect(contactKey("5583981811612")).toBe("+5583981811612");
	expect(contactKey("552133334444")).toBe("+552133334444"); // landline (starts 2-5)
	expect(contactKey("31638280608")).toBe("+31638280608");
	expect(contactKey("dev:abc")).toBe("dev:abc");
});

test("webhook: the same person with and without the 9 is one contact, one promo; replies go to the id they wrote from", async () => {
	const DB = fakeD1();
	const env = { DB, TYXTER_API_KEY: "tx", TYXTER_WEBHOOK_SIGNING_SECRET: SECRET, TYXTER_PHONE_NUMBER_ID: "cm_phone" };
	const sends: string[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		if (String(url).endsWith("/v1/messages") && init?.body) sends.push(JSON.parse(init.body).recipient.id);
		return new Response(JSON.stringify({ id: "m", status: "sent" }), { status: 200 });
	}) as any;
	const post = async (id: string, from: string, text: string) => {
		const body = JSON.stringify({ type: "message.received", data: { message_id: id, sender: { id: from }, content: { type: "text", text: { body: text } } } });
		const waits: Promise<unknown>[] = [];
		const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
		const h = await sign(body);
		h.set("tyxter-webhook-id", id);
		await app.fetch(new Request("https://x/tyxter/webhook", { method: "POST", headers: h, body }), env as any, ctx as any);
		await Promise.all(waits);
	};
	await post("w1", "558381811612", "Quero ser herói do meu bairro!");
	await post("w2", "5583981811612", "oi");
	expect(DB.raw.prepare("SELECT phone FROM contacts").all()).toEqual([{ phone: "+5583981811612" }]);
	expect(DB.raw.prepare("SELECT SUM(delta) b FROM credits").get()).toEqual({ b: 10 });
	expect(sends).toEqual(["+558381811612", "+5583981811612"]);
});

test("scripts/fix-2026-11-30.sql merges the twins and drops the duplicate promo", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	const db = DB.raw;
	const run = (sql: string, ...a: any[]) => db.prepare(sql).run(...a);
	for (const [p, at] of [["+558381811612", 1], ["+5583981811612", 2], ["+556299928732", 3], ["+5521999990000", 4]] as const) {
		run("INSERT INTO contacts (phone, name, last_at) VALUES (?, 'x', ?)", p, at);
		run("INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', 'oi', ?)", p, at);
		run("INSERT INTO credits (contact, delta, reason, ref, at) VALUES (?, 10, 'promo_builders_day', ?, ?)", p, p, at);
	}
	run("INSERT INTO credits (contact, delta, reason, ref, at) VALUES ('+5583981811612', -1, 'site_generated', 'ale', 5)");
	run("INSERT INTO deals (contact, business, slug, status, updated_at) VALUES ('+5583981811612', 'Ale', 'ale', 'site_pronto', 5)");
	run("INSERT INTO nearby (contact, businesses, at) VALUES ('+558381811612', '[]', 1), ('+5583981811612', '[1]', 2)");
	const sql = readFileSync(`${import.meta.dir}/../scripts/fix-2026-11-30.sql`, "utf8");
	db.exec(sql);
	db.exec(sql); // idempotent
	expect(db.prepare("SELECT phone FROM contacts ORDER BY phone").all().map((r: any) => r.phone)).toEqual(["+5521999990000", "+5562999928732", "+5583981811612"]);
	const bal = (c: string) => (db.prepare("SELECT SUM(delta) b FROM credits WHERE contact = ?").get(c) as any).b;
	expect(bal("+5583981811612")).toBe(9);
	expect(bal("+5562999928732")).toBe(10);
	expect(db.prepare("SELECT COUNT(*) n FROM messages WHERE contact = '+5583981811612'").get()).toEqual({ n: 2 });
	expect(db.prepare("SELECT businesses FROM nearby").all()).toEqual([{ businesses: "[1]" }]);
	expect(db.prepare("SELECT wa_id FROM wa_ids WHERE contact = '+5562999928732'").get()).toEqual({ wa_id: "+556299928732" });
	// the moved promo still blocks a second one under the new key
	expect(() => run("INSERT INTO credits (contact, delta, reason, ref, at) VALUES ('+5562999928732', 10, 'promo_builders_day', '+5562999928732', 9)")).toThrow();
});
