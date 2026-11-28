import { expect, test } from "bun:test";
import { ensureSchema } from "../src/db.ts";
import { listHeroes, listSites } from "../src/mcp.ts";
import { fakeD1 } from "./helpers.ts";

const now = Date.now();
const HERO = "+5521987656556";

/** Just R2's list(), with the uploaded time and customMetadata our queries read. */
const fakeR2 = (objs: { key: string; at: number; preview: string }[]) =>
	({ list: async () => ({ objects: objs.map((o) => ({ key: o.key, uploaded: new Date(o.at), customMetadata: { preview: o.preview } })) }) }) as any;

async function seed() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const run = (sql: string, ...a: unknown[]) => DB.raw.prepare(sql).run(...a);
	run(`INSERT INTO contacts (phone, name, last_at) VALUES (?, 'Ana', ?), ('+5521900000001', NULL, ?)`, HERO, now - 60_000, now - 3_600_000);
	run(`INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', 'oi', ?), (?, 'in', 'fechei 300', ?), ('+5521900000001', 'in', 'olá', ?)`, HERO, now - 2 * 86_400_000, HERO, now - 60_000, now - 3_600_000);
	run(`INSERT INTO credits (contact, delta, reason, ref, at) VALUES (?, 10, 'promo_builders_day', NULL, ?), (?, -1, 'site_generated', 'padaria', ?), (?, -1, 'site_generated', 'bar', ?), (?, 1, 'refund', 'bar', ?)`,
		HERO, now - 2 * 86_400_000, HERO, now - 600_000, HERO, now - 300_000, HERO, now - 299_000);
	run(`INSERT INTO deals (contact, business, slug, status, price, data, updated_at) VALUES (?, 'Padaria Real', 'padaria', 'fechado', 300, '{"name":"Padaria Real","category":"Padaria"}', ?), (?, 'Bar do Zé', 'bar', 'objecao', 200, NULL, ?)`,
		HERO, now - 30_000, HERO, now - 100_000);
	const SITES = fakeR2([
		{ key: "sites/padaria/index.html", at: now - 600_000, preview: "1" },
		{ key: "sites/padaria/pages-home.json", at: now - 600_000, preview: "1" },
		{ key: "sites/mcp-site/index.html", at: now - 10 * 86_400_000, preview: "0" },
	]);
	return { DB, SITES } as any;
}

test("list_sites: newest first, hero, preview flag, net credits, chart", async () => {
	const { sites, activity } = await listSites(await seed(), "1d");
	expect(sites.map((s) => s.slug)).toEqual(["padaria", "mcp-site"]);
	expect(sites[0]).toMatchObject({ name: "Padaria Real", category: "Padaria", contact: HERO, hero: "Ana", preview: true, credits: 1, deal: "fechado", url: "https://padaria.heroidobairro.com.br" });
	expect(sites[1]).toMatchObject({ name: "mcp-site", contact: null, hero: null, preview: false, credits: 0 });
	expect(activity.sites.total).toBe(1); // the 10-day-old one is outside 1d
});

test("list_heroes: per-hero rollup, sorted by activity, period KPIs", async () => {
	const { heroes, kpis, activity } = await listHeroes(await seed(), "1d");
	expect(heroes.map((h) => h.contact)).toEqual([HERO, "+5521900000001"]);
	expect(heroes[0]).toMatchObject({ name: "Ana", balance: 9, sites: 2, closed: 300, first_at: now - 2 * 86_400_000, last_text: "fechei 300", activity_at: now - 30_000 });
	expect(heroes[0].deals).toEqual({ site_pronto: 0, abordado: 0, objecao: 1, fechado: 1, perdido: 0 });
	expect(heroes[1]).toMatchObject({ balance: 0, sites: 0, closed: 0 });
	expect(kpis).toEqual({ heroes: 2, sites: 2, closed: 1, revenue: 300 });
	expect(activity.revenue.total).toBe(300);
});
