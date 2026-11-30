// The owner's own domain on a site (Cloudflare for SaaS custom hostnames). The hero says "domínio
// padariaestrela.com.br" → we create www.padariaestrela.com.br as a custom hostname on our zone (HTTP DCV),
// map it to the site's slug in D1 `domains`, and reply with the one DNS record the owner adds:
// CNAME www → sites.heroidobairro.com.br (the zone's fallback origin). Once the CNAME is there Cloudflare
// validates and issues the certificate by itself; the Worker (route */* on the zone) serves the site when the
// Host is a mapped hostname (index.ts). The cron checks pending ones and tells the hero when it is live.
// Needs CF_SAAS_TOKEN (SSL and Certificates: Edit on the zone) + CF_ZONE_ID; without them it says so, no charge.
import { grant, NoCredits, PACKAGE_LIST, spend } from "./credits.ts";
import { type Env, inWindow } from "./db.ts";
import { SITE_DOMAIN } from "./site/generate.ts";

/** One-time price of connecting a domain to a site (see the PR for the comparison). */
export const DOMAIN_CREDITS = 5;
/** The CNAME target: a proxied record on our zone, set as the Cloudflare for SaaS fallback origin. */
export const FALLBACK_ORIGIN = `sites.${SITE_DOMAIN}`;

export interface DomainRow {
	host: string;
	slug: string;
	contact: string;
	cf_id: string;
	status: string;
	at: number;
	checked_at: number;
}

const norm = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * "https://PadariaEstrela.com.br/" → "www.padariaestrela.com.br". A bare registrable domain gets "www."
 * (an apex can't be a CNAME at registro.br); a subdomain stays as it is.
 * ponytail: a short list of two-level suffixes (apexLen); a PSL if it ever matters.
 */
export function domainHost(input: string): string | undefined {
	const h = norm(input).replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
	if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(h)) return;
	if (h === SITE_DOMAIN || h.endsWith(`.${SITE_DOMAIN}`)) return;
	return h.split(".").length === apexLen(h) ? `www.${h}` : h;
}

/** Labels in the registrable domain: 3 under a two-level suffix (com.br, co.uk), else 2. */
const apexLen = (host: string) => (/\.(com|net|org|gov|edu|art|adv|eng|ind|inf|med|tur|blog|eco|co|ac)\.[a-z]{2}$/.test(host) ? 3 : 2);

/** The DNS record name the owner creates: the host minus the registrable domain ("www", "loja"). */
const recordName = (host: string) => host.split(".").slice(0, -apexLen(host)).join(".");

export type DomainCommand = { kind: "set"; host: string } | { kind: "status" };

/** "domínio padariaestrela.com.br", "quero usar o domínio x.com.br" → set; "meu domínio tá ok?" → status. */
export function parseDomainCommand(text: string): DomainCommand | undefined {
	const t = norm(text);
	if (!/\bdominio\b/.test(t)) return;
	const token = t.split(/\s+/).find((w) => w.includes(".") && domainHost(w));
	if (token && t.length < 120) return { kind: "set", host: domainHost(token)! };
	if (/\b(ok|status|funcionando|funciona|ativo|pronto|no ar|ligado|deu certo|como (ta|esta))\b|\?$/.test(t)) return { kind: "status" };
}

const configured = (env: Env) => !!env.CF_SAAS_TOKEN && !!env.CF_ZONE_ID;

/** Cloudflare custom hostnames API. Throws with Cloudflare's message. */
async function cf<T>(env: Env, method: string, path = "", body?: unknown): Promise<T> {
	const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames${path}`, {
		method,
		headers: { authorization: `Bearer ${env.CF_SAAS_TOKEN}`, ...(body ? { "content-type": "application/json" } : {}) },
		body: body ? JSON.stringify(body) : undefined,
		signal: AbortSignal.timeout(10_000),
	});
	const j = (await res.json().catch(() => ({}))) as { success?: boolean; result?: T; errors?: { code: number; message: string }[] };
	if (!j.success) throw Object.assign(new Error(j.errors?.[0]?.message ?? `cloudflare ${res.status}`), { code: j.errors?.[0]?.code });
	return j.result as T;
}

type CfHostname = { id: string; hostname: string; status: string; ssl?: { status?: string } };
const isLive = (h: CfHostname) => h.status === "active" && h.ssl?.status === "active";

const howTo = (host: string) =>
	`No painel do domínio (registro.br → *Editar zona*, ou onde ele estiver), o dono cria este registro:\n*Tipo:* CNAME\n*Nome:* ${recordName(host)}\n*Valor:* ${FALLBACK_ORIGIN}\n\nLeva de minutos a algumas horas. Eu te aviso aqui quando estiver no ar (ou me pergunta "meu domínio tá ok?").`;

/** "domínio x.com.br" for the hero's latest site: charge, create the hostname, map it, explain the DNS record. */
export async function setupDomain(env: Env, contact: string, host: string, opts: { charge?: boolean } = {}): Promise<string> {
	const charge = opts.charge ?? true;
	const { results } = await env.DB.prepare(`SELECT slug, business FROM deals WHERE contact = ? ORDER BY updated_at DESC, id DESC LIMIT 1`).bind(contact).all<{ slug: string; business: string }>();
	const deal = results[0];
	if (!deal) return "Primeiro a gente faz o site 🙂 Me manda sua localização (📎 → Localização) que eu acho os negócios aqui perto.";
	if (!configured(env)) return `Domínio próprio ainda não está disponível por aqui. Por enquanto o site fica em https://${deal.slug}.${SITE_DOMAIN}`;
	const taken = await env.DB.prepare(`SELECT * FROM domains WHERE host = ?`).bind(host).first<DomainRow>();
	if (taken && taken.contact !== contact) return `*${host}* já está ligado a outro site. Confere o endereço?`;
	if (taken) return `*${host}* já está ligado ao site *${taken.slug}*.\n\n${howTo(host)}`;
	const ref = `domain:${host}`;
	if (charge) {
		try {
			await spend(env.DB, contact, ref, "admin", DOMAIN_CREDITS);
		} catch (err) {
			if (!(err instanceof NoCredits)) throw err;
			return `Ligar um domínio custa ${DOMAIN_CREDITS} créditos, e seu saldo não dá. Pacotes (Pix):\n${PACKAGE_LIST}`;
		}
	}
	try {
		const h = await cf<CfHostname>(env, "POST", "", { hostname: host, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } });
		await env.DB.prepare(`INSERT INTO domains (host, slug, contact, cf_id, status, at, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
			.bind(host, deal.slug, contact, h.id, isLive(h) ? "active" : "pending", Date.now(), Date.now())
			.run();
		hostCache.delete(host);
		return `Feito! Liguei *${host}* ao site da *${deal.business}*${charge ? ` (${DOMAIN_CREDITS} créditos)` : ""}. O domínio precisa estar registrado no nome do dono.\n\n${howTo(host)}`;
	} catch (err) {
		console.error("custom hostname failed", { host, err: String(err) });
		if (charge) await grant(env.DB, contact, DOMAIN_CREDITS, "refund", ref);
		return `Não consegui ligar *${host}* agora (${String((err as Error).message).slice(0, 120)}). Nenhum crédito foi gasto. Confere o endereço e me manda de novo?`;
	}
}

/** Asks Cloudflare and stores the status. */
async function refresh(env: Env, row: DomainRow): Promise<boolean> {
	const h = await cf<CfHostname>(env, "GET", `/${row.cf_id}`);
	const live = isLive(h);
	await env.DB.prepare(`UPDATE domains SET status = ?, checked_at = ? WHERE host = ?`).bind(live ? "active" : h.status, Date.now(), row.host).run();
	return live;
}

/** "meu domínio tá ok?": the hero's newest domain. */
export async function domainStatus(env: Env, contact: string): Promise<string> {
	const row = await env.DB.prepare(`SELECT * FROM domains WHERE contact = ? ORDER BY at DESC LIMIT 1`).bind(contact).first<DomainRow>();
	if (!row) return `Você ainda não ligou nenhum domínio. Quando o dono tiver um (ex.: padariaestrela.com.br), me manda "domínio padariaestrela.com.br" (${DOMAIN_CREDITS} créditos).`;
	if (!configured(env)) return `Domínio próprio está fora do ar por aqui agora. O site continua em https://${row.slug}.${SITE_DOMAIN}`;
	try {
		if (await refresh(env, row)) return `✅ *${row.host}* está no ar: https://${row.host}`;
	} catch (err) {
		console.error("custom hostname status failed", { host: row.host, err: String(err) });
		return `Não consegui ver o status de *${row.host}* agora. Me pergunta de novo daqui a pouco?`;
	}
	return `⏳ *${row.host}* ainda não está no ar: o registro DNS não apareceu ainda.\n\n${howTo(row.host)}`;
}

/** WhatsApp command (webhook, before reply()). Null = not a domain command. */
export async function domainCommand(env: Env, contact: string, text: string): Promise<string | null> {
	const cmd = parseDomainCommand(text);
	if (!cmd) return null;
	return cmd.kind === "set" ? setupDomain(env, contact, cmd.host) : domainStatus(env, contact);
}

/**
 * Cron: pending hostnames from the last 3 days, each checked at most every 10 min, 5 per run (budget: 5
 * Cloudflare reads a minute). Live → the hero hears it, if the 24h window is still open.
 */
export async function checkPendingDomains(env: Env): Promise<{ contact: string; text: string }[]> {
	if (!configured(env)) return [];
	const now = Date.now();
	const { results } = await env.DB.prepare(`SELECT * FROM domains WHERE status != 'active' AND at > ? AND checked_at < ? ORDER BY checked_at LIMIT 5`)
		.bind(now - 3 * 86_400_000, now - 10 * 60_000)
		.all<DomainRow>();
	const out: { contact: string; text: string }[] = [];
	for (const row of results) {
		const live = await refresh(env, row).catch((err) => (console.error("custom hostname check failed", { host: row.host, err: String(err) }), false));
		if (live && (await inWindow(env.DB, row.contact))) out.push({ contact: row.contact, text: `✅ O domínio *${row.host}* está no ar: https://${row.host}\nManda pro dono ver!` });
	}
	return out;
}

const hostCache = new Map<string, { slug: string | null; exp: number }>();

/** Host → slug for a mapped custom hostname (60s per-isolate cache, misses too: the zone-wide route sees every host). */
export async function hostSlug(env: Env, host: string): Promise<string | null> {
	const hit = hostCache.get(host);
	if (hit && hit.exp > Date.now()) return hit.slug;
	let row: { slug: string } | null = null;
	try {
		row = await env.DB.prepare(`SELECT slug FROM domains WHERE host = ?`).bind(host).first<{ slug: string }>();
	} catch {} // no DB/table: not a custom host
	if (hostCache.size > 1000) hostCache.clear();
	hostCache.set(host, { slug: row?.slug ?? null, exp: Date.now() + 60_000 });
	return row?.slug ?? null;
}
