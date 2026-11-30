import { afterEach, expect, test } from "bun:test";
import { ensureSchema } from "../src/db.ts";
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
	expect(faq).toContain("decocms.com");
	expect(faq).not.toContain("equipe");
});

test("fechei removes the preview ribbon and the noindex (that IS the publish)", async () => {
	const { env, SITES, slug } = await setup();
	expect(SITES.store.get(siteKey(slug, "index.html"))).toContain("noindex");
	const out = await salesCommand(env, C, "fechei 300");
	expect(out).toContain("já é oficial");
	expect(out).toContain(AFTER_SALE.google);
	expect(JSON.parse(SITES.store.get(siteKey(slug, "pages-home.json"))!).seo.noIndexing).toBe(false);
	expect(SITES.store.get(siteKey(slug, "index.html"))).not.toContain("noindex");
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
	expect(sent[0]).toContain("mostrou o site pro dono da *Padaria Estrela*");
	expect(await sendFollowups(env, now + 60_000)).toBe(0); // once per deal

	// wrote after the site → never nudged
	const other = await setup();
	await other.env.DB.prepare("UPDATE deals SET updated_at = ?").bind(siteAt).run();
	await other.env.DB.prepare("INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', 'valeu', ?)").bind(C, siteAt + 60_000).run();
	expect(await sendFollowups(other.env, now)).toBe(0);
});
