import { afterEach, expect, test } from "bun:test";
import { saveMessage, ensureSchema } from "../src/db.ts";
import { checkPendingDomains, domainCommand, domainHost, hostSlug, parseDomainCommand } from "../src/domains.ts";
import { FOLLOWUP_AFTER_MS, sendFollowups } from "../src/followup.ts";
import app from "../src/index.ts";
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

test("domainHost / parseDomainCommand", () => {
	expect(domainHost("padariaestrela.com.br")).toBe("www.padariaestrela.com.br");
	expect(domainHost("https://PadariaEstrela.com.br/")).toBe("www.padariaestrela.com.br");
	expect(domainHost("loja.padaria.com")).toBe("loja.padaria.com");
	expect(domainHost("padaria.com")).toBe("www.padaria.com");
	expect(domainHost("x.heroidobairro.com.br")).toBeUndefined();
	expect(domainHost("oi")).toBeUndefined();
	expect(parseDomainCommand("domínio padariaestrela.com.br")).toEqual({ kind: "set", host: "www.padariaestrela.com.br" });
	expect(parseDomainCommand("meu domínio tá ok?")).toEqual({ kind: "status" });
	expect(parseDomainCommand("oi tudo bem")).toBeUndefined();
});

test("domain: no config → says so, no charge; with config → hostname created, mapped, served; cron says when live", async () => {
	const { env, slug } = await setup();
	const bal = async () => (await env.DB.prepare("SELECT SUM(delta) b FROM credits WHERE contact = ?").bind(C).first()).b ?? 0;
	await env.DB.prepare("INSERT INTO credits (contact, delta, reason, ref, at) VALUES (?, 10, 'admin', 'x', 1)").bind(C).run();
	expect(await domainCommand(env, C, "domínio padariaestrela.com.br")).toContain("ainda não está disponível");
	expect(await bal()).toBe(10);

	const calls: { method: string; url: string; body?: any }[] = [];
	let status = "pending";
	globalThis.fetch = (async (url: string, init: RequestInit) => {
		calls.push({ method: init.method!, url: String(url), body: init.body ? JSON.parse(String(init.body)) : undefined });
		return Response.json({ success: true, result: { id: "ch_1", hostname: "www.padariaestrela.com.br", status, ssl: { status } } });
	}) as any;
	Object.assign(env, { CF_SAAS_TOKEN: "t", CF_ZONE_ID: "z" });
	const out = await domainCommand(env, C, "domínio padariaestrela.com.br");
	expect(out).toContain("*Nome:* www");
	expect(out).toContain("sites.heroidobairro.com.br");
	expect(calls[0]).toMatchObject({ method: "POST", url: "https://api.cloudflare.com/client/v4/zones/z/custom_hostnames", body: { hostname: "www.padariaestrela.com.br", ssl: { method: "http" } } });
	expect(await bal()).toBe(5);
	expect(await domainCommand(env, C, "domínio padariaestrela.com.br")).toContain("já está ligado"); // no second charge
	expect(await bal()).toBe(5);

	expect(await hostSlug(env, "www.padariaestrela.com.br")).toBe(slug);
	const res = await app.fetch(new Request("https://www.padariaestrela.com.br/"), env, { waitUntil() {}, passThroughOnException() {} } as any);
	expect(res.status).toBe(200);
	expect(await res.text()).toContain("Padaria Estrela");

	expect(await domainCommand(env, C, "meu domínio tá ok?")).toContain("ainda não está no ar");
	status = "active";
	await env.DB.prepare("UPDATE domains SET checked_at = 0").run();
	await saveMessage(env.DB, C, "in", "oi");
	expect(await checkPendingDomains(env)).toEqual([{ contact: C, text: expect.stringContaining("está no ar") }]);
	expect(await checkPendingDomains(env)).toEqual([]); // active now, not checked again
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
