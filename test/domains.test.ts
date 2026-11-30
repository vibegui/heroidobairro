import { afterEach, expect, test } from "bun:test";
import { grant } from "../src/credits.ts";
import { ensureSchema } from "../src/db.ts";
import { checkPendingDomains, domainHost, hostSite, parseDomainCommand } from "../src/domains.ts";
import worker from "../src/index.ts";
import { expirePublications, publishWork, YEAR_MS } from "../src/publish.ts";
import { afterSite, parseCommand, salesCommand } from "../src/sales.ts";
import { generateAndPublish } from "../src/site/generate.ts";
import { fakeD1, fakeR2 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});
const C = "+5521999990000";
const OTHER = "+5521988880000";
const SAAS = { CF_SAAS_TOKEN: "t", CF_ZONE_ID: "z" };

/** The Cloudflare custom hostnames API, in memory. `ssl` is what GET answers next. */
function mockCloudflare() {
	const cf = { calls: [] as string[], hostnames: new Map<string, string>(), ssl: "pending_validation" };
	globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
		const u = String(url);
		if (!u.startsWith("https://api.cloudflare.com/client/v4/zones/z/custom_hostnames")) throw new Error(`unexpected fetch ${u}`);
		const method = init.method ?? "GET";
		cf.calls.push(`${method} ${u.slice(u.indexOf("custom_hostnames"))}`);
		if (method === "POST") {
			const { hostname } = JSON.parse(String(init.body));
			const id = `ch_${cf.hostnames.size + 1}`;
			cf.hostnames.set(id, hostname);
			return Response.json({ success: true, result: { id, hostname, status: "pending", ssl: { status: "initializing" } } });
		}
		const id = u.split("/").pop()!;
		if (method === "DELETE") return cf.hostnames.delete(id), Response.json({ success: true, result: { id } });
		const active = cf.ssl === "active";
		return Response.json({ success: true, result: { id, hostname: cf.hostnames.get(id), status: active ? "active" : "pending", ssl: { status: cf.ssl } } });
	}) as any;
	return cf;
}

async function setup(extra: Record<string, unknown> = SAAS, contact = C, name = "Padaria do João") {
	const DB = fakeD1();
	await ensureSchema(DB);
	const SITES = fakeR2();
	const env = { DB, SITES, ...extra } as any;
	return { env, ...(await addSite(env, contact, name)) };
}

async function addSite(env: any, contact: string, name: string) {
	const biz = { name, category: "Padaria", phone: "(21) 99999-0000", address: "R. A, 1 - Tijuca", rating: 4.6, reviews: 212 };
	const site = await generateAndPublish(env, biz as any, {});
	await afterSite(env, contact, biz as any, { slug: site.slug });
	return { slug: site.slug };
}

const publish = async (env: any, contact: string, slug: string, now = Date.now()) => {
	await grant(env.DB, contact, 20, "admin");
	expect(await publishWork(env, contact, slug, now)).toMatchObject({ ok: true });
};

test("hostnames: www added to a bare domain, our zone and junk refused", () => {
	expect(domainHost("PadariaDoJoao.com.br")).toBe("www.padariadojoao.com.br");
	expect(domainHost("https://padariadojoao.com.br/contato")).toBe("www.padariadojoao.com.br");
	expect(domainHost("joao.com")).toBe("www.joao.com");
	expect(domainHost("loja.joao.com.br")).toBe("loja.joao.com.br");
	expect(domainHost("padariadojoao.com.br.")).toBe("www.padariadojoao.com.br");
	for (const bad of ["heroidobairro.com.br", "x.heroidobairro.com.br", "a.workers.dev", "localhost", "1.2.3.4", "foo_bar.com", "-x.com.br"]) expect(domainHost(bad)).toBeUndefined();
});

test("commands: set, status, how; reached through the sales commands", () => {
	expect(parseDomainCommand("meu domínio é padariadojoao.com.br")).toEqual({ kind: "set", host: "www.padariadojoao.com.br" });
	expect(parseDomainCommand("Domínio: padariadojoao.com.br!")).toEqual({ kind: "set", host: "www.padariadojoao.com.br" });
	expect(parseDomainCommand("meu domínio tá ok?")).toEqual({ kind: "status" });
	expect(parseDomainCommand("quero usar meu domínio")).toEqual({ kind: "how" });
	expect(parseDomainCommand("padariadojoao.com.br")).toBeUndefined();
	expect(parseCommand("meu domínio é padariadojoao.com.br")).toEqual({ kind: "domain", domain: { kind: "set", host: "www.padariadojoao.com.br" } });
});

test("no CF_SAAS_TOKEN: 'está chegando', nothing created", async () => {
	const { env, slug } = await setup({});
	const cf = mockCloudflare();
	await publish(env, C, slug);
	const out = await salesCommand(env, C, "meu domínio é padariadojoao.com.br");
	expect(out).toContain("está chegando");
	expect(out).toContain(`https://${slug}.heroidobairro.com.br`);
	expect(cf.calls).toEqual([]);
});

test("only a published site gets a domain", async () => {
	const { env } = await setup();
	const cf = mockCloudflare();
	const out = await salesCommand(env, C, "meu domínio é padariadojoao.com.br");
	expect(out).toContain("me manda *publicar*");
	expect(cf.calls).toEqual([]);
});

test("attach → CNAME instructions → status pending → active; cron tells the hero once", async () => {
	const { env, slug } = await setup();
	const cf = mockCloudflare();
	await publish(env, C, slug);
	const out = await salesCommand(env, C, "meu domínio é padariadojoao.com.br");
	expect(out).toContain("Liguei *www.padariadojoao.com.br*");
	expect(out).toContain("*Nome:* www");
	expect(out).toContain("*Valor:* sites.heroidobairro.com.br");
	expect(out).toContain("padariadojoao.com.br) pra https://www.padariadojoao.com.br");
	expect(cf.calls).toEqual(["POST custom_hostnames"]);

	expect(await salesCommand(env, C, "meu domínio tá ok?")).toContain("⏳ *www.padariadojoao.com.br* ainda não está no ar (esperando o registro CNAME aparecer)");
	cf.ssl = "active";
	expect(await salesCommand(env, C, "meu domínio tá ok?")).toContain("✅ *www.padariadojoao.com.br* está no ar");

	// cron: a pending one goes live → one message inside the 24h window
	await env.DB.prepare(`UPDATE domains SET status = 'pending', checked_at = 0`).run();
	await env.DB.prepare("INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', 'oi', ?)").bind(C, Date.now()).run();
	expect((await checkPendingDomains(env)).map((d) => d.text)).toEqual(["✅ O domínio *www.padariadojoao.com.br* está no ar: https://www.padariadojoao.com.br\nManda pro dono ver!"]);
	expect(await checkPendingDomains(env)).toEqual([]);
});

test("no hijacking; one domain per site; a pending typo can be swapped", async () => {
	const { env, slug } = await setup();
	const cf = mockCloudflare();
	await publish(env, C, slug);
	const other = await addSite(env, OTHER, "Bar do Zé");
	await publish(env, OTHER, other.slug);
	await salesCommand(env, C, "meu domínio é padariadojoao.com.br");

	expect(await salesCommand(env, OTHER, "meu domínio é padariadojoao.com.br")).toContain("já está ligado a outro site");
	expect(await salesCommand(env, C, "meu domínio é padariadojoao.com")).toContain("Acabei de ligar"); // swap too soon
	await env.DB.prepare(`UPDATE domains SET at = at - 3600000`).run();
	expect(await salesCommand(env, C, "meu domínio é padariadojoao.com")).toContain("Liguei *www.padariadojoao.com*");
	expect([...cf.hostnames.values()]).toEqual(["www.padariadojoao.com"]);

	await env.DB.prepare(`UPDATE domains SET status = 'active'`).run();
	expect(await salesCommand(env, C, "meu domínio é joao.com.br")).toContain("É um domínio por site");
	// squatting: a pending hostname nobody pointed at us in 3 days is freed for the next one who asks
	await env.DB.prepare(`UPDATE domains SET status = 'pending', at = at - 4 * 86400000`).run();
	expect(await salesCommand(env, OTHER, "meu domínio é padariadojoao.com")).toContain("Liguei *www.padariadojoao.com*");
	expect((await env.DB.prepare(`SELECT contact FROM domains`).all()).results).toEqual([{ contact: OTHER }]);
});

test("the owner's domain serves the site while published, 302s to the subdomain after expiry, back on renewal", async () => {
	const { env, slug } = await setup();
	mockCloudflare();
	const now = Date.now();
	await publish(env, C, slug, now);
	await salesCommand(env, C, "meu domínio é padariadojoao.com.br");
	const ctx = { waitUntil() {}, passThroughOnException() {} };

	const live = await worker.fetch(new Request("https://www.padariadojoao.com.br/"), env, ctx as any);
	expect(live.status).toBe(200);
	expect(await live.text()).toContain("Padaria do João");
	expect((await worker.fetch(new Request("https://unknown.example.com/health"), env, ctx as any)).status).toBe(200); // unmapped host: the normal app

	await expirePublications(env, now + YEAR_MS);
	expect(await hostSite(env, "www.padariadojoao.com.br", now + YEAR_MS + 61_000)).toEqual({ slug, live: false });
	expect(await salesCommand(env, C, "meu domínio tá ok?")).toContain("venceu");
	await grant(env.DB, C, 20, "admin");
	expect(await publishWork(env, C, slug, now + YEAR_MS + 1000)).toMatchObject({ ok: true });
	expect(await hostSite(env, "www.padariadojoao.com.br", now + YEAR_MS + 122_000)).toEqual({ slug, live: true });
});

test("expired: the request redirects to <slug>.heroidobairro.com.br, path kept", async () => {
	const { env, slug } = await setup();
	mockCloudflare();
	await publish(env, C, slug);
	await salesCommand(env, C, "meu domínio é velha.com.br");
	await env.DB.prepare(`UPDATE publications SET until = 1, expired_at = 1`).run();
	const res = await worker.fetch(new Request("https://www.velha.com.br/og.jpg?x=1"), env, { waitUntil() {} } as any);
	expect(res.status).toBe(302);
	expect(res.headers.get("location")).toBe(`https://${slug}.heroidobairro.com.br/og.jpg?x=1`);
});
