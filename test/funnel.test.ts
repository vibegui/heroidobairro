import { expect, test } from "bun:test";
import { ensureSchema, saveMessage } from "../src/db.ts";
import { beacon, biggestDrop, funnel, hashContact, record } from "../src/funnel.ts";
import app from "../src/index.ts";
import { fakeD1 } from "./helpers.ts";

const HERO = "+5521987656556";
async function env(extra: object = {}) {
	const DB = fakeD1();
	await ensureSchema(DB);
	return { DB, ...extra } as any;
}
const events = (e: any) => e.DB.raw.prepare(`SELECT * FROM events ORDER BY id`).all() as any[];
const post = (body: unknown, headers: Record<string, string> = { origin: "https://heroidobairro.com.br" }, url = "https://heroidobairro.com.br/e") =>
	new Request(url, { method: "POST", headers: { "content-type": "text/plain", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

test("beacon: same origin, allowlisted names, small bodies, utm/referrer kept, test flagged", async () => {
	const e = await env();
	expect((await beacon(new Request("https://heroidobairro.com.br/e"), e)).status).toBe(405);
	expect((await beacon(post({ n: "landing_view" }, { origin: "https://evil.example" }), e)).status).toBe(403);
	expect((await beacon(post({ n: "landing_view" }, {}), e)).status).toBe(403); // no Origin, no sec-fetch-site
	expect((await beacon(post({ n: "drop_table" }), e)).status).toBe(400);
	expect((await beacon(post("not json"), e)).status).toBe(400);
	expect((await beacon(post({ n: "landing_view", s: "x".repeat(2000) }), e)).status).toBe(413);
	expect(events(e)).toHaveLength(0);

	expect((await beacon(post({ n: "landing_view", s: "abc", u: "instagram", r: "https://l.instagram.com/x" }), e)).status).toBe(204);
	expect((await beacon(post({ n: "whatsapp_click", s: "abc", c: "hero" }, { "sec-fetch-site": "same-origin" }), e)).status).toBe(204);
	expect((await beacon(post({ n: "landing_view", s: "t1", u: "test" }), e)).status).toBe(204);
	const rows = events(e);
	expect(rows.map((r) => [r.name, r.session, r.test])).toEqual([["landing_view", "abc", 0], ["whatsapp_click", "abc", 0], ["landing_view", "t1", 1]]);
	expect(JSON.parse(rows[0].props)).toEqual({ utm: "instagram", ref: "l.instagram.com" });
	expect(JSON.parse(rows[1].props)).toEqual({ cta: "hero" });
});

test("beacon: rate limited per IP via the binding, fails open when the limiter throws", async () => {
	const keys: string[] = [];
	let n = 0;
	const e = await env({ EVENTS_LIMIT: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: ++n <= 2 }) } });
	const req = () => post({ n: "landing_view", s: "a" }, { origin: "https://heroidobairro.com.br", "cf-connecting-ip": "1.2.3.4" });
	expect([(await beacon(req(), e)).status, (await beacon(req(), e)).status, (await beacon(req(), e)).status]).toEqual([204, 204, 429]);
	expect(keys[0]).toBe("beacon:1.2.3.4");
	expect(events(e)).toHaveLength(2);
	const broken = await env({ EVENTS_LIMIT: { limit: async () => { throw new Error("down"); } } });
	expect((await beacon(req(), broken)).status).toBe(204);
});

test("/e is routed; sites and proposals record human views after the response, not bots", async () => {
	const SITES = { get: async (k: string) => (k.startsWith("sites/padaria/") ? { body: "<html>", httpEtag: "e", customMetadata: {} } : null) };
	const e = await env({ SITES });
	const waits: Promise<unknown>[] = [];
	const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} } as any;
	const ua = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" };
	expect((await app.fetch(post({ n: "landing_view", s: "z" }), e, ctx)).status).toBe(204);
	expect((await app.fetch(new Request("https://padaria.heroidobairro.com.br/?utm_source=zap", { headers: ua }), e, ctx)).status).toBe(200);
	expect((await app.fetch(new Request("https://padaria.heroidobairro.com.br/", { headers: { "user-agent": "WhatsApp/2.23.20.0" } }), e, ctx)).status).toBe(200);
	expect((await app.fetch(new Request("https://padaria.heroidobairro.com.br/p/0123456789ab", { headers: ua }), e, ctx)).status).toBe(200);
	expect((await app.fetch(new Request("https://x/s/nope", { headers: ua }), e, ctx)).status).toBe(404);
	await Promise.all(waits);
	expect(events(e).map((r) => [r.name, r.slug])).toEqual([["landing_view", null], ["site_view", "padaria"], ["proposal_view", "padaria"]]);
	expect(JSON.parse(events(e)[1].props)).toEqual({ utm: "zap" });
});

test("events never carry the phone; first message recorded once; /dev contact is test traffic", async () => {
	const e = await env();
	await saveMessage(e.DB, HERO, "in", "oi");
	await saveMessage(e.DB, HERO, "out", "olá!");
	await saveMessage(e.DB, HERO, "in", "tudo bem?");
	await record(e.DB, "site_generated", { contact: HERO, slug: "padaria" });
	await record(e.DB, "kit_asked", { contact: "dev" });
	const rows = events(e);
	expect(rows.map((r) => [r.name, r.test])).toEqual([["wa_first_message", 0], ["site_generated", 0], ["kit_asked", 1]]);
	expect(rows[0].contact_hash).toBe(await hashContact(HERO));
	expect(JSON.stringify(rows)).not.toContain("987656556");
});

test("funnel: cohort from history + events, furthest stage, biggest drop, test and old contacts excluded", async () => {
	const now = Date.parse("2026-11-29T21:00:00Z");
	const e = await env();
	const run = (sql: string, ...a: unknown[]) => e.DB.raw.prepare(sql).run(...a);
	const t = now - 3_600_000;
	const msg = (c: string, d: string, text: string, at = t) => run(`INSERT INTO messages (contact, direction, text, at) VALUES (?, ?, ?, ?)`, c, d, text, at);
	// A: the whole path up to the kit (history only); B: location + list; C: started only; D: site via a by-name search (no location)
	for (const c of ["+55A", "+55B", "+55C", "+55D", "+55OLD"]) run(`INSERT INTO contacts (phone, last_at) VALUES (?, ?)`, c, t);
	msg("+55A", "in", "Quero ser herói do meu bairro!");
	msg("+55A", "in", "[localização enviada: Glória, Rio · -22.9, -43.1]");
	msg("+55A", "out", "Qual desses você quer ajudar? 👇\n1. Padaria");
	msg("+55A", "in", "[escolheu o negócio 1: 1. Padaria]");
	run(`INSERT INTO credits (contact, delta, reason, ref, at) VALUES ('+55A', -1, 'site_generated', 'padaria', ?)`, t);
	msg("+55A", "out", "*Proposta pro dono de Padaria* 📄 (R$ 400). Encaminha pra ele 👆");
	msg("+55A", "out", "*1. Abordagem*\n- Oi!");
	msg("+55B", "in", "oi");
	msg("+55B", "in", "[localização enviada: Centro · -22.9, -43.1]");
	msg("+55B", "out", "É esse? Toca pra confirmar 👇\n1. Bar");
	msg("+55C", "in", "oi");
	msg("+55D", "in", "Quero começar pela Padaria X: https://www.google.com/maps/...");
	run(`INSERT INTO deals (contact, business, slug, status, updated_at) VALUES ('+55D', 'X', 'x', 'site_pronto', ?)`, t);
	msg("+55OLD", "in", "oi", now - 40 * 86_400_000); // started before the window
	msg("+55OLD", "out", "*1. Abordagem*");
	// Events: E only exists as events (after deploy) and closed; a test-flagged one is ignored; landing sessions
	const E = "+55E";
	await record(e.DB, "wa_first_message", { contact: E });
	await record(e.DB, "deal_fechado", { contact: E, slug: "e" });
	await record(e.DB, "wa_first_message", { contact: "+55T", test: true });
	for (const s of ["s1", "s1", "s2", "s3"]) await record(e.DB, "landing_view", { session: s });
	await record(e.DB, "whatsapp_click", { session: "s1" });
	await record(e.DB, "landing_view", { session: "tt", test: true });
	e.DB.raw.prepare(`UPDATE events SET ts = ?`).run(t);

	const f = await funnel(e.DB, "7d", now);
	expect(Object.fromEntries(f.stages.map((s) => [s.key, s.n]))).toEqual({ started: 5, location: 4, list: 4, picked: 3, site: 3, proposal: 2, kit: 2, approached: 1, closed: 1 });
	expect(f.stages[1]).toMatchObject({ ofTop: 0.8, ofPrev: 0.8 });
	expect(f.landing).toEqual({ views: 3, clicks: 1, rawViews: 4, rawClicks: 1 });
	expect(f.chart.step).toBe(86_400_000);
	expect(f.chart.series.started.at(-1)).toBe(5);
	expect(f.drop?.text).toContain("A maior perda:");

	const old = await funnel(e.DB, "tudo", now);
	expect(old.stages[0].n).toBe(6); // +55OLD counts in "tudo"
	expect((await funnel(e.DB, "24h", now + 2 * 86_400_000)).stages[0].n).toBe(0);
});

test("biggest drop weighs people and share: 4→0 over 9→4, plain text", () => {
	const st = [{ label: "receberam o site", n: 9 }, { label: "pediram o kit de venda", n: 4 }, { label: "voltaram contando que falaram com o dono", n: 0 }];
	expect(biggestDrop(st)).toEqual({ from: 1, to: 2, lost: 4, text: "A maior perda: 4 pediram o kit de venda, 0 voltaram contando que falaram com o dono." });
	expect(biggestDrop([{ label: "a", n: 50 }, { label: "b", n: 10 }, { label: "c", n: 10 }])?.from).toBe(0);
	expect(biggestDrop([{ label: "a", n: 3 }, { label: "b", n: 3 }])).toBeNull();
});
