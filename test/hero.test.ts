import { afterEach, expect, test } from "bun:test";
import { grant } from "../src/credits.ts";
import { ensureSchema } from "../src/db.ts";
import { COOKIE, LINK_TTL, panelLink, redeem, sha256 } from "../src/hero.ts";
import app from "../src/index.ts";
import type { Outbound } from "../src/reply.ts";
import { routed } from "../src/router.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const A = "+5521999990001";
const B = "+5521999990002";

async function setup(extra: Record<string, unknown> = {}) {
	const DB = fakeD1();
	await ensureSchema(DB);
	const deal = (contact: string, business: string, slug: string, status: string, price: number) =>
		DB.prepare(`INSERT INTO deals (contact, business, slug, status, price, data, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
			.bind(contact, business, slug, status, price, JSON.stringify({ name: business, category: "Padaria" }), Date.now())
			.run();
	await DB.prepare(`INSERT INTO contacts (phone, name, last_at) VALUES (?, 'Ana', 1), (?, 'Beto', 1)`).bind(A, B).run();
	await deal(A, "Padaria Estrela", "padaria-estrela", "fechado", 300);
	await deal(A, "Mais1 Café", "mais1-cafe", "abordado", 150);
	await deal(B, "Barbearia do Beto", "barbearia-do-beto", "site_pronto", 500);
	await grant(DB, A, 10, "promo_builders_day", A);
	await grant(DB, A, -1, "site_generated", "padaria-estrela");
	await grant(DB, B, 7, "promo_builders_day", B);
	const SITES = {
		list: async ({ prefix }: { prefix: string }) => ({
			objects: prefix === "sites/padaria-estrela/p/" ? [{ key: "sites/padaria-estrela/p/abcdef123456.html", uploaded: new Date() }, { key: "sites/padaria-estrela/p/abcdef123456.pdf", uploaded: new Date() }] : [],
		}),
	};
	return { DB, SITES, ...extra } as any;
}

const ctx = { waitUntil() {}, passThroughOnException() {} } as any;
const get = (env: any, path: string, cookie?: string, ip = "1.1.1.1") =>
	app.fetch(new Request(`https://heroidobairro.com.br${path}`, { headers: { "cf-connecting-ip": ip, ...(cookie && { cookie }) } }), env, ctx);
const tokenOf = (url: string) => url.split("/h/")[1];
const sessionCookie = (res: Response) => /hero_s=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1];

test("link: hashed in D1, opens once, sets a hardened cookie and redirects to /h", async () => {
	const env = await setup();
	const url = await panelLink(env, A);
	expect(url).toStartWith("https://heroidobairro.com.br/h/");
	const token = tokenOf(url);
	expect(token.length).toBe(43); // 256 bits
	const rows = env.DB.raw.prepare(`SELECT * FROM hero_links`).all();
	expect(rows[0].hash).toBe(await sha256(token));
	expect(JSON.stringify(rows)).not.toContain(token);

	const res = await get(env, `/h/${token}`);
	expect(res.status).toBe(303);
	expect(res.headers.get("location")).toBe("/h");
	const sc = res.headers.get("set-cookie")!;
	for (const flag of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/h", "Max-Age=43200"]) expect(sc).toContain(flag);
	const session = sessionCookie(res)!;
	expect(env.DB.raw.prepare(`SELECT hash FROM hero_sessions`).get().hash).toBe(await sha256(session));

	const again = await get(env, `/h/${token}`);
	expect(again.status).toBe(410);
	expect(await again.text()).toContain("meu painel");
});

test("link: expired after 30 min", async () => {
	const env = await setup();
	const t0 = Date.now();
	const token = tokenOf(await panelLink(env, A, undefined, t0));
	expect(await redeem(env.DB, token, t0 + LINK_TTL + 1)).toBeNull();
	expect(await redeem(env.DB, token, t0 + LINK_TTL - 1)).toBe(A);
	expect((await get(env, "/h/not-a-token")).status).toBe(410);
});

test("/h: no session or a bad cookie → the expired page", async () => {
	const env = await setup();
	expect((await get(env, "/h")).status).toBe(401);
	expect((await get(env, "/h", `${COOKIE}=forged`)).status).toBe(401);
});

test("/h: only the session's contact data", async () => {
	const env = await setup();
	const res = await get(env, `/h/${tokenOf(await panelLink(env, A))}`);
	const page = await get(env, "/h", `${COOKIE}=${sessionCookie(res)}`);
	expect(page.status).toBe(200);
	expect(page.headers.get("cache-control")).toBe("no-store");
	const html = await page.text();
	expect(html).toContain("Ana");
	expect(html).toContain("9 créditos");
	expect(html).toContain("Padaria Estrela");
	expect(html).toContain("Mais1 Café");
	expect(html).toContain("https://padaria-estrela.heroidobairro.com.br/og.jpg");
	expect(html).toContain("https://padaria-estrela.heroidobairro.com.br/p/abcdef123456");
	expect(html).toContain("R$ 300"); // sold
	expect(html).toContain("<svg");
	expect(html).not.toContain("Beto");
	expect(html).not.toContain("barbearia");

	const resB = await get(env, `/h/${tokenOf(await panelLink(env, B))}`);
	const htmlB = await (await get(env, "/h", `${COOKIE}=${sessionCookie(resB)}`)).text();
	expect(htmlB).toContain("Barbearia do Beto");
	expect(htmlB).toContain("7 créditos");
	expect(htmlB).not.toContain("Padaria Estrela");
	expect(htmlB).not.toContain("Ana");
});

test("/h/*: rate limited per IP", async () => {
	const hits = new Map<string, number>();
	const HERO_RATE_LIMIT = { limit: async ({ key }: { key: string }) => ({ success: (hits.set(key, (hits.get(key) ?? 0) + 1).get(key) ?? 0) <= 2 }) };
	const env = await setup({ HERO_RATE_LIMIT });
	expect((await get(env, "/h")).status).toBe(401);
	expect((await get(env, "/h/x")).status).toBe(410);
	expect((await get(env, "/h")).status).toBe(429);
	expect((await get(env, "/h", undefined, "2.2.2.2")).status).toBe(401);
});

test("WhatsApp: \"meus sites\" (shortcut, no model) and the router's hero_panel both send a link", async () => {
	const env = await setup({ OPENROUTER_API_KEY: "k" });
	let modelCalls = 0;
	globalThis.fetch = (async () => {
		modelCalls++;
		return Response.json({ choices: [{ message: { content: JSON.stringify({ action: "hero_panel" }) } }] });
	}) as any;
	const run = async (text: string) => {
		const out: Outbound[] = [];
		const handled = await routed(env, text, [{ id: 1, contact: A, direction: "in", text, at: 1 }], async (m) => void out.push(m), { contact: A, charge: true });
		return { handled, text: out.map((m) => ("text" in m ? m.text : "")).join("\n") };
	};
	const r1 = await run("Meus sites");
	expect(r1.handled).toBe(true);
	expect(r1.text).toMatch(/https:\/\/heroidobairro\.com\.br\/h\/[A-Za-z0-9_-]{43}/);
	expect(modelCalls).toBe(0);

	const r2 = await run("cadê aquelas propostas que eu fiz?");
	expect(r2.handled).toBe(true);
	expect(modelCalls).toBe(1);
	const token = /\/h\/([A-Za-z0-9_-]{43})/.exec(r2.text)![1];
	expect(await redeem(env.DB, token)).toBe(A);
});
