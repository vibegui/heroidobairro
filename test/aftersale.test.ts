import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema } from "../src/db.ts";
import { expirePublications, publishWork, YEAR_MS } from "../src/publish.ts";
import { FOLLOWUP_AFTER_MS, sendFollowups } from "../src/followup.ts";
import { AFTER_SALE, afterSite, parseCommand, salesCommand } from "../src/sales.ts";
import { generateAndPublish, siteKey } from "../src/site/generate.ts";
import { fakeD1, fakeR2 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});
const C = "+5521999990000";
const biz = { name: "Padaria Estrela", category: "Padaria", phone: "(21) 99999-0000", address: "R. A, 1 - Tijuca", rating: 4.6, reviews: 212 };

async function setup(extra: Record<string, unknown> = {}) {
	const DB = fakeD1();
	await ensureSchema(DB);
	const SITES = fakeR2();
	const site = await generateAndPublish({ DB, SITES } as any, biz as any, {});
	await afterSite({ DB } as any, C, biz as any, { slug: site.slug });
	return { env: { DB, SITES, ...extra } as any, SITES, slug: site.slug };
}

test("como publico / tirar a faixa → the post-sale answer, from the same source as the checklist", async () => {
	for (const t of ["como publico o site?", "Como coloco no ar?", "como tiro a faixa", "tira a faixa", "como deixo oficial?"]) expect(parseCommand(t)).toEqual({ kind: "publish" });
	expect(parseCommand("a faixa é bonita")).toBeUndefined();
	const { env } = await setup();
	const faq = await salesCommand(env, C, "como publico?");
	expect(faq).toContain("fechei <valor>");
	expect(faq).toContain("20 créditos");
	expect(faq).not.toContain("equipe");
});

test("fechei publishes (20 credits): no preview ribbon, no noindex", async () => {
	const { env, SITES, slug } = await setup();
	await grant(env.DB, C, 25, "admin");
	expect(SITES.store.get(siteKey(slug, "index.html"))).toContain("noindex");
	const out = await salesCommand(env, C, "fechei 300");
	expect(out).toContain("já é oficial");
	expect(out).toContain(AFTER_SALE.google);
	expect(JSON.parse(SITES.store.get(siteKey(slug, "pages-home.json"))!).seo.noIndexing).toBe(false);
	expect(SITES.store.get(siteKey(slug, "index.html"))).not.toContain("noindex");
	expect(await balance(env.DB, C)).toBe(5);
});

test("fechei without 20 credits: the deal closes, the site stays a preview, nothing charged", async () => {
	const { env, SITES, slug } = await setup();
	await grant(env.DB, C, 3, "admin");
	const out = await salesCommand(env, C, "fechei 300");
	expect(out).toContain("Fechou");
	expect(out).toContain("me manda *publicar*");
	expect(SITES.store.get(siteKey(slug, "index.html"))).toContain("noindex");
	expect(await balance(env.DB, C)).toBe(3);
});

test("publicar: site for a year (20), again only in the last 30 days, then the cron puts the ribbon back", async () => {
	expect(parseCommand("Publicar")).toEqual({ kind: "publish_now" });
	expect(parseCommand("publica o site!")).toEqual({ kind: "publish_now" });
	expect(parseCommand("como publico?")).toEqual({ kind: "publish" });
	const { env, SITES, slug } = await setup();
	expect(await salesCommand(env, C, "publicar")).toContain("o seu saldo não dá");
	await grant(env.DB, C, 45, "admin");
	const now = Date.now();
	const r = await publishWork(env, C, slug, now);
	expect(r).toMatchObject({ ok: true, kind: "site", price: 20, until: now + YEAR_MS });
	expect(SITES.store.get(siteKey(slug, "index.html"))).not.toContain("noindex");
	expect(await publishWork(env, C, slug, now + 1000)).toMatchObject({ ok: false, reason: "already" });
	expect(await balance(env.DB, C)).toBe(25);
	// renewing in the last month adds a year to the end, not to today
	const late = now + YEAR_MS - 10 * 86400_000;
	expect(await publishWork(env, C, slug, late)).toMatchObject({ ok: true, until: now + 2 * YEAR_MS });
	expect(await balance(env.DB, C)).toBe(5);
	expect(await expirePublications(env, now + 2 * YEAR_MS - 1)).toBe(0);
	expect(await expirePublications(env, now + 2 * YEAR_MS)).toBe(1);
	expect(SITES.store.get(siteKey(slug, "index.html"))).toContain("noindex");
	expect(await expirePublications(env, now + 3 * YEAR_MS)).toBe(0); // once
});

test("publicar slides: 1 credit, selo off, no expiry", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	const SITES = fakeR2();
	const env = { DB, SITES } as any;
	const deck = { title: "Pitch", slides: [{ template: "title", heading: "Oi" }], preview: true };
	SITES.store.set("sites/pitch/deck.json", JSON.stringify(deck));
	await grant(DB, C, 1, "admin");
	expect(await publishWork(env, C, "pitch")).toMatchObject({ ok: true, kind: "slides", price: 1 });
	expect(SITES.store.get("sites/pitch/index.html")).not.toContain("Prévia");
	expect(await publishWork(env, C, "pitch")).toMatchObject({ ok: false, reason: "already" });
	expect(await balance(DB, C)).toBe(0);
});

test("follow-up: one nudge ~20h after the site, only if quiet and inside the 24h window, never twice", async () => {
	const { env } = await setup({ TYXTER_API_KEY: "tx", TYXTER_PHONE_NUMBER_ID: "p" });
	const sent: string[] = [];
	globalThis.fetch = (async (_url: string, init: RequestInit) => {
		if (init.body) sent.push(JSON.parse(String(init.body)).message.text.body);
		return Response.json({ id: "m", status: "sent" });
	}) as any;
	const now = Date.now();
	const siteAt = now - FOLLOWUP_AFTER_MS - 60_000;
	await env.DB.prepare("UPDATE deals SET updated_at = ?").bind(siteAt).run();
	await env.DB.prepare("INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', 'faz o 1', ?)").bind(C, siteAt - 30_000).run();
	expect(await sendFollowups(env, now - 3_600_000)).toBe(0); // too early
	expect(await sendFollowups(env, now)).toBe(1);
	expect(sent[0]).toContain("Bora levar o site da *Padaria Estrela* pro dono");
	expect(await sendFollowups(env, now + 60_000)).toBe(0); // once per deal

	// wrote after the site → never nudged
	const other = await setup();
	await other.env.DB.prepare("UPDATE deals SET updated_at = ?").bind(siteAt).run();
	await other.env.DB.prepare("INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', 'valeu', ?)").bind(C, siteAt + 60_000).run();
	expect(await sendFollowups(other.env, now)).toBe(0);
});
