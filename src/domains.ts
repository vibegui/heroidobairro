// The owner's own domain on a published site (Cloudflare for SaaS custom hostnames). Included in publishing
// (PUBLISH_PRICE.site = 1 year online, indexed, own domain). The hero says "meu domínio é padariadojoao.com.br"
// → we create www.padariadojoao.com.br as a custom hostname on our zone (HTTP DCV), map it to the site's slug
// in D1 `domains`, and reply with the one DNS record the owner adds: CNAME www → sites.heroidobairro.com.br
// (our own name, the zone's fallback origin, so we can leave SaaS later without asking owners to change DNS).
// The apex redirects to www at the registrar. Once the CNAME is there Cloudflare validates and issues the
// certificate by itself; the Worker (route */* on the zone) serves the site when the Host is a mapped hostname
// (index.ts). Publication expired → the hostname stays, the Worker 302s it to <slug>.heroidobairro.com.br;
// renewing ("publicar") brings it back, nothing to redo. The cron tells the hero when a pending one goes live.
// Needs CF_SAAS_TOKEN + CF_ZONE_ID; without them it says "está chegando", nothing is created.
import { type Env, WINDOW_MS } from "./db.ts";
import { SITE_DOMAIN } from "./site/generate.ts";

/** The CNAME target: a proxied record on our zone, set as the Cloudflare for SaaS fallback origin (scripts/saas-setup.ts). */
export const FALLBACK_ORIGIN = `sites.${SITE_DOMAIN}`;
/** A pending hostname nobody pointed at us in this long is freed for whoever asks next (no squatting). */
const STALE_PENDING_MS = 3 * 86_400_000;
/** A not-yet-live domain can be swapped for another (a typo), at most once per this long. */
const SWAP_AFTER_MS = 10 * 60_000;

export interface DomainRow {
	host: string;
	slug: string;
	contact: string;
	cf_id: string;
	status: string;
	at: number;
	checked_at: number;
}

const norm = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

/**
 * "https://PadariaDoJoao.com.br/" → "www.padariadojoao.com.br". A bare registrable domain gets "www." (the
 * apex can't be a CNAME at registro.br; the owner redirects it to www there); a subdomain stays as it is.
 * ponytail: a short list of two-level suffixes (apexLen); a PSL if it ever matters.
 */
export function domainHost(input: string): string | undefined {
	const h = norm(input).replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/[.,!;:)]+$/, "");
	if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(h)) return;
	if (h === SITE_DOMAIN || h.endsWith(`.${SITE_DOMAIN}`) || /(^|\.)(workers\.dev|pages\.dev|cloudflare\.com)$/.test(h)) return;
	return h.split(".").length === apexLen(h) ? `www.${h}` : h;
}

/** Labels in the registrable domain: 3 under a two-level suffix (com.br, co.uk), else 2. */
const apexLen = (host: string) => (/\.(com|net|org|gov|edu|art|adv|eng|ind|inf|med|tur|blog|eco|co|ac|nom|app|dev|log|rio|sp)\.[a-z]{2}$/.test(host) ? 3 : 2);

/** The DNS record name the owner creates: the host minus the registrable domain ("www", "loja"). */
const recordName = (host: string) => host.split(".").slice(0, -apexLen(host)).join(".");
const apexOf = (host: string) => host.split(".").slice(-apexLen(host)).join(".");

export type DomainCommand = { kind: "set"; host: string } | { kind: "status" } | { kind: "how" };

/** "meu domínio é x.com.br", "domínio x.com.br" → set; "meu domínio tá ok?" → status; "quero usar meu domínio" → how. */
export function parseDomainCommand(text: string): DomainCommand | undefined {
	const t = norm(text);
	if (t.length > 120 || !/\bdominio\b/.test(t)) return;
	const token = t.split(" ").find((w) => w.includes(".") && domainHost(w));
	if (token) return { kind: "set", host: domainHost(token)! };
	if (/\b(ok|status|funcionando|funciona|ativo|pronto|no ar|ligado|deu certo|como (ta|esta))\b/.test(t)) return { kind: "status" };
	if (/\b(quero|queria|usar|colocar|ligar|conectar|tem|proprio)\b/.test(t)) return { kind: "how" };
}

const configured = (env: Env) => !!env.CF_SAAS_TOKEN && !!env.CF_ZONE_ID;
const subdomain = (slug: string) => `https://${slug}.${SITE_DOMAIN}`;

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

export const HOW = (host = "www.padariadojoao.com.br") =>
	`No painel onde o domínio foi registrado (registro.br → *DNS* → *Editar zona*, ou Hostinger, GoDaddy…), o dono cria:\n*Tipo:* CNAME\n*Nome:* ${recordName(host)}\n*Valor:* ${FALLBACK_ORIGIN}\n\nE redireciona o domínio sem www (${apexOf(host)}) pra https://${host}: no mesmo painel, a opção costuma se chamar "redirecionamento", "redirect" ou "encaminhamento".\n\nLeva de minutos a algumas horas. Eu te aviso aqui quando estiver no ar (ou me pergunta "meu domínio tá ok?").`;

const NOT_PUBLISHED = (slug: string) =>
	`Domínio próprio vem junto com a publicação do site (20 créditos, 1 ano no ar, no Google e no domínio do dono). Esse ainda está em ${subdomain(slug)} como prévia: me manda *publicar* e depois o domínio.`;

/** The hero's newest deal + whether its site is published now. */
async function latestSite(env: Env, contact: string, now: number) {
	return env.DB.prepare(
		`SELECT d.slug, d.business, p.until, p.expired_at FROM deals d LEFT JOIN publications p ON p.slug = d.slug WHERE d.contact = ? ORDER BY d.updated_at DESC, d.id DESC LIMIT 1`,
	)
		.bind(contact)
		.first<{ slug: string; business: string; until: number | null; expired_at: number | null }>()
		.then((r) => r && { ...r, live: !!r.until && !r.expired_at && r.until > now });
}

/** "meu domínio é x.com.br" for the hero's latest site: only a published one; one domain per site; no taking another's. */
export async function setupDomain(env: Env, contact: string, host: string, now = Date.now()): Promise<string> {
	const site = await latestSite(env, contact, now);
	if (!site) return "Primeiro a gente faz o site 🙂 Me manda sua localização (📎 → Localização) que eu acho os negócios aqui perto.";
	if (!configured(env)) return `Domínio próprio está chegando! Por enquanto o site fica em ${subdomain(site.slug)}`;
	if (!site.live) return NOT_PUBLISHED(site.slug);

	const taken = await env.DB.prepare(`SELECT * FROM domains WHERE host = ?`).bind(host).first<DomainRow>();
	if (taken?.slug === site.slug) return `*${host}* já está ligado ao site da *${site.business}*.\n\n${HOW(host)}`;
	if (taken) {
		// Someone else's: an active one is theirs; a pending one nobody pointed at us in 3 days is freed.
		if (taken.status === "active" || now - taken.at < STALE_PENDING_MS) return `*${host}* já está ligado a outro site. Confere o endereço com o dono?`;
		await release(env, taken);
	}
	const current = await env.DB.prepare(`SELECT * FROM domains WHERE slug = ?`).bind(site.slug).first<DomainRow>();
	if (current) {
		if (current.status === "active") return `O site da *${site.business}* já está no ar em *${current.host}*. É um domínio por site.`;
		if (now - current.at < SWAP_AFTER_MS) return `Acabei de ligar *${current.host}* nesse site. Se o endereço estava errado, me manda o certo daqui a uns minutos.`;
		await release(env, current); // a typo, not live yet: swap
	}
	try {
		const h = await cf<CfHostname>(env, "POST", "", { hostname: host, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } });
		await env.DB.prepare(`INSERT INTO domains (host, slug, contact, cf_id, status, at, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
			.bind(host, site.slug, contact, h.id, isLive(h) ? "active" : "pending", now, now)
			.run();
		hostCache.delete(host);
		return `Feito! Liguei *${host}* ao site da *${site.business}*. O domínio precisa ser do dono (registrado no nome dele).\n\n${HOW(host)}`;
	} catch (err) {
		console.error("custom hostname failed", { host, err: String(err) });
		return `Não consegui ligar *${host}* agora (${String((err as Error).message).slice(0, 120)}). Confere o endereço e me manda de novo?`;
	}
}

/** Drops a hostname at Cloudflare and here. */
async function release(env: Env, row: DomainRow) {
	await cf(env, "DELETE", `/${row.cf_id}`).catch((err) => console.error("custom hostname delete failed", { host: row.host, err: String(err) }));
	await env.DB.prepare(`DELETE FROM domains WHERE host = ?`).bind(row.host).run();
	hostCache.delete(row.host);
}

/** Asks Cloudflare and stores the status. One GET. */
async function refresh(env: Env, row: DomainRow): Promise<{ live: boolean; ssl?: string }> {
	const h = await cf<CfHostname>(env, "GET", `/${row.cf_id}`);
	const live = isLive(h);
	await env.DB.prepare(`UPDATE domains SET status = ?, checked_at = ? WHERE host = ?`).bind(live ? "active" : "pending", Date.now(), row.host).run();
	return { live, ssl: h.ssl?.status };
}

/** "meu domínio tá ok?": the hero's newest domain. */
export async function domainStatus(env: Env, contact: string, now = Date.now()): Promise<string> {
	const row = await env.DB.prepare(`SELECT * FROM domains WHERE contact = ? ORDER BY at DESC LIMIT 1`).bind(contact).first<DomainRow>();
	if (!row) return `Você ainda não ligou nenhum domínio. Com o site publicado, me manda "meu domínio é padariadojoao.com.br".`;
	if (!configured(env)) return `Domínio próprio está fora do ar por aqui agora. O site continua em ${subdomain(row.slug)}`;
	const pub = await env.DB.prepare(`SELECT until, expired_at FROM publications WHERE slug = ?`).bind(row.slug).first<{ until: number; expired_at: number | null }>();
	if (!pub || pub.expired_at || pub.until <= now) return `A publicação do site venceu, então *${row.host}* está levando pra ${subdomain(row.slug)}. Me manda *publicar* que ele volta.`;
	try {
		const s = await refresh(env, row);
		if (s.live) return `✅ *${row.host}* está no ar, com cadeado (HTTPS): https://${row.host}`;
		const cert = s.ssl === "pending_validation" ? "esperando o registro CNAME aparecer" : s.ssl ? `certificado: ${s.ssl.replaceAll("_", " ")}` : "esperando o registro CNAME";
		return `⏳ *${row.host}* ainda não está no ar (${cert}).\n\n${HOW(row.host)}`;
	} catch (err) {
		console.error("custom hostname status failed", { host: row.host, err: String(err) });
		return `Não consegui ver o status de *${row.host}* agora. Me pergunta de novo daqui a pouco?`;
	}
}

/** The domain command, from salesCommand (parseCommand → {kind: "domain"}). */
export async function domainCommand(env: Env, contact: string, cmd: DomainCommand): Promise<string> {
	if (cmd.kind === "set") return setupDomain(env, contact, cmd.host);
	if (cmd.kind === "status") return domainStatus(env, contact);
	return `Dá pra usar o domínio do dono (ex.: padariadojoao.com.br) no site publicado, sem custo a mais. Me manda "meu domínio é padariadojoao.com.br" que eu ligo e te passo o passo a passo pro dono:\n\n${HOW()}`;
}

/**
 * Cron: pending hostnames from the last 3 days, each checked at most every 10 min, 5 per run (budget: 5
 * Cloudflare reads a minute). Live → the hero hears it, if the 24h window is still open.
 */
export async function checkPendingDomains(env: Env, now = Date.now()): Promise<{ contact: string; text: string }[]> {
	if (!configured(env)) return [];
	const { results } = await env.DB.prepare(`SELECT * FROM domains WHERE status != 'active' AND at > ? AND checked_at < ? ORDER BY checked_at LIMIT 5`)
		.bind(now - STALE_PENDING_MS, now - 10 * 60_000)
		.all<DomainRow>();
	const out: { contact: string; text: string }[] = [];
	for (const row of results) {
		const { live } = await refresh(env, row).catch((err) => (console.error("custom hostname check failed", { host: row.host, err: String(err) }), { live: false }));
		if (!live) continue;
		const last = await env.DB.prepare(`SELECT MAX(at) AS at FROM messages WHERE contact = ? AND direction = 'in'`).bind(row.contact).first<{ at: number | null }>();
		if (now - Number(last?.at ?? 0) < WINDOW_MS) out.push({ contact: row.contact, text: `✅ O domínio *${row.host}* está no ar: https://${row.host}\nManda pro dono ver!` });
	}
	return out;
}

export type HostSite = { slug: string; live: boolean };
const hostCache = new Map<string, { site: { slug: string; until: number } | null; exp: number }>();

/**
 * Host → the site on an owner's domain, and whether its publication is live (else the Worker redirects it to
 * the subdomain). One D1 read per host per isolate per minute; misses are cached too (the zone-wide route sees
 * every host on the zone).
 */
export async function hostSite(env: Env, host: string, now = Date.now()): Promise<HostSite | null> {
	let hit = hostCache.get(host);
	if (!hit || hit.exp <= now) {
		let row: { slug: string; until: number | null; expired_at: number | null } | null = null;
		try {
			row = await env.DB.prepare(`SELECT d.slug, p.until, p.expired_at FROM domains d LEFT JOIN publications p ON p.slug = d.slug WHERE d.host = ?`)
				.bind(host)
				.first();
		} catch {} // no table yet: not a custom host
		if (hostCache.size > 1000) hostCache.clear();
		hit = { site: row && { slug: row.slug, until: row.expired_at ? 0 : Number(row.until ?? 0) }, exp: now + 60_000 };
		hostCache.set(host, hit);
	}
	return hit.site && { slug: hit.site.slug, live: hit.site.until > now };
}
