// The hero's own page: "meu painel" on WhatsApp → a one-time link /h/<token> (30 min) → a session cookie
// (12h) → /h, server-rendered from a json-render spec (src/spec.ts). Tokens and sessions are stored only as
// SHA-256 hashes. Every query is filtered by the session's contact.
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { balance } from "./credits.ts";
import { type Env, ensureSchema } from "./db.ts";
import { type Deal, listDeals } from "./sales.ts";
import { SITE_DOMAIN, siteBase } from "./site/generate.ts";
import { esc, render, type Spec } from "./spec.ts";

export const LINK_TTL = 30 * 60_000;
export const SESSION_TTL = 12 * 3_600_000;
export const COOKIE = "hero_s";
const WHATSAPP = "5521923696556";

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const newToken = () => b64url(crypto.getRandomValues(new Uint8Array(32))); // 256 bits
export async function sha256(s: string) {
	const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
	return [...d].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// ---- WhatsApp

const norm = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[!?.]+$/, "").replace(/\s+/g, " ");
/** "meu painel", "minha área", "meus sites", "minhas propostas", "quais sites eu já fiz": the router skips the model. */
export const isPanelCommand = (text: string) =>
	/^(meu painel|painel|minha area|meus sites|minhas propostas|minhas vendas|quais sites (eu )?(ja )?fiz|que sites (eu )?(ja )?fiz)$/.test(norm(text));

/** A fresh one-time link for this contact. Off the main domain (dev, workers.dev) it points at `origin`. */
export async function panelLink(env: Env, contact: string, origin?: string, now = Date.now()) {
	await ensureSchema(env.DB);
	const token = newToken();
	await env.DB.batch([
		env.DB.prepare(`DELETE FROM hero_links WHERE expires_at < ?`).bind(now),
		env.DB.prepare(`DELETE FROM hero_sessions WHERE expires_at < ?`).bind(now),
		env.DB.prepare(`INSERT INTO hero_links (hash, contact, expires_at) VALUES (?, ?, ?)`).bind(await sha256(token), contact, now + LINK_TTL),
	]);
	const base = origin && !new URL(origin).hostname.endsWith(SITE_DOMAIN) ? origin : `https://${SITE_DOMAIN}`;
	return `${base}/h/${token}`;
}

export const panelText = (url: string) =>
	`Seu painel de herói 🦸 todos os sites que você fez, as propostas, as vendas e os créditos:\n${url}\n\nO link vale 30 min e abre uma vez só. Precisa de novo? Manda "meu painel".`;

// ---- tokens → session

/** Single use: one UPDATE marks it used and returns the contact, or null (unknown, used or expired). */
export async function redeem(db: D1Database, token: string, now = Date.now()): Promise<string | null> {
	const { results } = await db
		.prepare(`UPDATE hero_links SET used_at = ? WHERE hash = ? AND used_at IS NULL AND expires_at > ? RETURNING contact`)
		.bind(now, await sha256(token), now)
		.all<{ contact: string }>();
	return results[0]?.contact ?? null;
}

export async function newSession(db: D1Database, contact: string, now = Date.now()) {
	const token = newToken();
	await db.prepare(`INSERT INTO hero_sessions (hash, contact, expires_at) VALUES (?, ?, ?)`).bind(await sha256(token), contact, now + SESSION_TTL).run();
	return token;
}

export async function sessionContact(db: D1Database, token: string | undefined, now = Date.now()): Promise<string | null> {
	if (!token || token.length > 100) return null;
	const { results } = await db.prepare(`SELECT contact FROM hero_sessions WHERE hash = ? AND expires_at > ?`).bind(await sha256(token), now).all<{ contact: string }>();
	return results[0]?.contact ?? null;
}

// ---- data (every query: WHERE contact = the session's)

export interface PanelData {
	name: string | null;
	balance: number;
	deals: Deal[];
	proposals: Record<string, { token: string; at: number }[]>;
	credits: { delta: number; reason: string; ref: string | null; at: number }[];
	madeAt: number[];
	origin?: string;
	now: number;
}

const DAY = 86_400_000;
const SP = -3 * 3_600_000; // ponytail: fixed UTC-3 (Brazil has no DST since 2019); Intl if that changes
const PROPOSAL_DEALS = 10; // R2 lists per page view, at most

export async function loadPanel(env: Env, contact: string, origin?: string, now = Date.now()): Promise<PanelData> {
	const db = env.DB;
	const [nameRows, bal, deals, credits, made] = await Promise.all([
		db.prepare(`SELECT name FROM contacts WHERE phone = ?`).bind(contact).all<{ name: string | null }>(),
		balance(db, contact),
		listDeals(db, contact),
		db.prepare(`SELECT delta, reason, ref, at FROM credits WHERE contact = ? ORDER BY at DESC, id DESC LIMIT 20`).bind(contact).all<PanelData["credits"][number]>(),
		db.prepare(`SELECT at FROM credits WHERE contact = ? AND reason = 'site_generated' AND at > ? LIMIT 500`).bind(contact, now - 14 * DAY).all<{ at: number }>(),
	]);
	// Proposals live only in R2 (sites/<slug>/p/<token>.html): one list per deal, the 10 newest deals.
	const proposals: PanelData["proposals"] = {};
	if (env.SITES) {
		await Promise.all(
			deals.slice(0, PROPOSAL_DEALS).map(async (d) => {
				try {
					const { objects } = await env.SITES!.list({ prefix: `sites/${d.slug}/p/`, limit: 50 });
					const found = objects
						.map((o) => ({ m: /\/p\/([a-f0-9]{12})\.html$/.exec(o.key), at: o.uploaded.getTime() }))
						.filter((o) => o.m)
						.map((o) => ({ token: o.m![1], at: o.at }))
						.sort((a, b) => b.at - a.at)
						.slice(0, 3);
					if (found.length) proposals[d.slug] = found;
				} catch (err) {
					console.error("hero proposals list failed", { slug: d.slug, err: String(err) });
				}
			}),
		);
	}
	return { name: nameRows.results[0]?.name ?? null, balance: bal, deals, proposals, credits: credits.results, madeAt: made.results.map((r) => r.at), origin, now };
}

// ---- the page as a json-render spec

/** What the card's link opens: slides and landing pages are not shop sites. */
const CTA: Record<string, string> = { "Apresentação": "Abrir apresentação", "Landing page": "Abrir página", "Cartão": "Abrir cartão" };
const STATUS: Record<string, string> = { site_pronto: "Site pronto", abordado: "Abordado", objecao: "Objeção", fechado: "Fechado", perdido: "Perdido" };
const REASON: Record<string, string> = { promo_builders_day: "Bônus Builders Day", purchase: "Compra", site_generated: "Site gerado", refund: "Estorno", admin: "Ajuste" };
const brl = (n: number) => `R$ ${n.toLocaleString("pt-BR")}`;
const ddmm = (ms: number) => new Date(ms + SP).toISOString().slice(5, 10).split("-").reverse().join("/");
const dayOf = (ms: number) => Math.floor((ms + SP) / DAY);

export function panelSpec(d: PanelData): Spec {
	const el: Spec["elements"] = {};
	const add = (id: string, e: Spec["elements"][string]) => ((el[id] = e), id);
	const closed = d.deals.filter((x) => x.status === "fechado");
	const approached = d.deals.filter((x) => x.status !== "site_pronto");
	const sold = closed.reduce((s, x) => s + (x.price ?? 0), 0);
	const today = dayOf(d.now);
	const perDay = Array.from({ length: 14 }, (_, i) => today - 13 + i).map((day) => ({ label: ddmm(day * DAY - SP), value: d.madeAt.filter((t) => dayOf(t) === day).length }));

	const sections = [
		add("header", { type: "Header", props: { kicker: "Painel do herói", title: d.name ?? "Herói do Bairro", badge: `${d.balance} crédito${d.balance === 1 ? "" : "s"}` } }),
		add("stats", {
			type: "Grid",
			children: [
				add("s-made", { type: "Stat", props: { value: d.deals.length, label: "sites feitos" } }),
				add("s-appr", { type: "Stat", props: { value: approached.length, label: "abordados" } }),
				add("s-closed", { type: "Stat", props: { value: closed.length, label: "fechados" } }),
				add("s-sold", { type: "Stat", props: { value: brl(sold), label: "vendido" } }),
			],
		}),
	];

	if (d.deals.length) {
		sections.push(
			add("charts", {
				type: "Section",
				props: { title: "Seu ritmo" },
				children: [
					add("per-day", { type: "BarChart", props: { title: "Sites por dia, últimos 14 dias", bars: perDay } }),
					add("funnel", { type: "Funnel", props: { bars: [{ label: "Feitos", value: d.deals.length }, { label: "Abordados", value: approached.length }, { label: "Fechados", value: closed.length }] } }),
				],
			}),
		);
	}

	sections.push(
		add("sites", {
			type: "Section",
			props: { title: "Seus sites", subtitle: d.deals.length ? undefined : 'Nenhum ainda. Manda sua localização no WhatsApp que eu acho os negócios aí perto.' },
			children: d.deals.map((x, i) => {
				const b = x.data ? (JSON.parse(x.data) as { category?: string }) : {};
				const base = siteBase(x.slug, d.origin);
				return add(`site-${i}`, { type: "SiteCard", props: { title: x.business, kind: b.category, date: ddmm(x.updated_at), href: base, image: `${base}/og.jpg`, cta: CTA[b.category ?? ""], status: x.status, statusLabel: (x.status === "site_pronto" && b.category === "Apresentação" ? "Pronta" : x.status === "site_pronto" && b.category === "Cartão" ? "Pronto" : STATUS[x.status]) ?? x.status, price: x.price ? brl(x.price) : "" } });
			}),
		}),
	);

	const props = d.deals.flatMap((x) => (d.proposals[x.slug] ?? []).map((p) => ({ label: `Proposta · ${x.business}`, href: `${siteBase(x.slug, d.origin)}/p/${p.token}`, meta: ddmm(p.at) })));
	sections.push(
		add("proposals", {
			type: "Section",
			props: { title: "Propostas", subtitle: props.length ? undefined : 'Nenhuma ainda. Manda "proposta" no WhatsApp depois de fazer um site.' },
			children: props.length ? [add("proposal-list", { type: "LinkList", props: { items: props } })] : [],
		}),
		add("credits", {
			type: "Section",
			props: { title: "Créditos" },
			children: [
				add("credits-table", { type: "Table", props: { columns: ["Data", "O quê", ""], rows: d.credits.map((c) => [ddmm(c.at), `${REASON[c.reason] ?? c.reason}${c.reason === "site_generated" && c.ref ? ` · ${c.ref}` : ""}`, c.delta > 0 ? `+${c.delta}` : String(c.delta)]) } }),
				add("buy", { type: "Text", props: { muted: true, text: "1 crédito = 1 site. Pra comprar, manda “comprar 10” no WhatsApp:", href: `https://wa.me/${WHATSAPP}?text=comprar%2010`, link: "abrir WhatsApp" } }),
			],
		}),
	);
	add("page", { type: "Stack", children: sections });
	return { root: "page", elements: el };
}

// ---- HTML

const CSS = `:root{--y:#ffc116;--ink:#2b2300;--bg:#fff8e7;--card:#fff;--line:#eadfbf;--muted:#6b5f3a;--ok:#1a7948}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);color-scheme:light;font:500 16px/1.45 system-ui,-apple-system,sans-serif}
.stack{max-width:720px;margin:0 auto;padding:16px 16px 48px;display:flex;flex-direction:column;gap:20px}
.hd{display:flex;justify-content:space-between;align-items:center;gap:12px;background:var(--y);margin:-16px -16px 0;padding:24px 16px 20px}
.hd small{font-weight:700;text-transform:uppercase;letter-spacing:.06em;font-size:12px}.hd h1{margin:2px 0 0;font-size:28px;line-height:1.1;letter-spacing:-.02em}
.badge{background:var(--ink);color:var(--y);border-radius:999px;padding:8px 14px;font-weight:700;white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}@media(min-width:600px){.grid{grid-template-columns:repeat(4,1fr)}}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}.stat b{display:block;font-size:24px;line-height:1.1}.stat span{color:var(--muted);font-size:14px}
section h2{font-size:20px;margin:0 0 10px}.muted{color:var(--muted);margin:0}section>.muted{margin-bottom:8px}
.site{background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden;margin-bottom:12px}
.site img{display:block;width:100%;height:auto;aspect-ratio:1200/630;object-fit:cover;background:var(--line)}
.site .body{padding:12px 14px;display:flex;flex-direction:column;gap:4px}.site h3{margin:0;font-size:18px}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px}a{color:var(--ok);font-weight:700}
.pill{font-size:12px;font-weight:700;border-radius:999px;padding:3px 9px;white-space:nowrap;background:#eee;color:#333}
.pill.site_pronto{background:#e6f0ff;color:#1d4ed8}.pill.abordado{background:#fff1c2;color:#7a5600}.pill.objecao{background:#ffe4cc;color:#9a3d00}.pill.fechado{background:#d9f5e3;color:#14633a}.pill.perdido{background:#f1f1f1;color:#666}
.chart{margin:0 0 14px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}.chart svg{width:100%;height:auto;display:block}
.chart rect{fill:var(--y);stroke:var(--ink);stroke-width:1}.chart text{font-size:10px;fill:var(--ink);font-weight:700}
.chart figcaption{display:flex;justify-content:space-between;color:var(--muted);font-size:12px;margin-top:4px}
.funnel{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px}
.funnel div{display:grid;grid-template-columns:90px 1fr 36px;align-items:center;gap:8px}.funnel svg{width:100%;height:14px}.funnel rect{fill:var(--ok)}.funnel b{text-align:right}
.links{list-style:none;margin:0;padding:0;background:var(--card);border:1px solid var(--line);border-radius:14px}
.links li{display:flex;justify-content:space-between;gap:8px;padding:12px 14px;border-top:1px solid var(--line)}.links li:first-child{border-top:0}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;font-size:14px;margin-bottom:8px}
th,td{text-align:left;padding:8px 10px;border-top:1px solid var(--line)}th{border-top:0;color:var(--muted);font-weight:600}td:last-child{text-align:right;font-weight:700}`;

const shell = (title: string, body: string) =>
	`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#ffc116"><title>${esc(title)}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>${CSS}</style></head><body>${body}</body></html>`;

const HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" };

const expired = (status: number) =>
	new Response(
		shell("Link expirado", `<div class="stack" style="min-height:100svh;justify-content:center;text-align:center"><h1>Esse link expirou</h1><p>Os links do painel valem 30 minutos e abrem uma vez só. Manda <b>meu painel</b> no WhatsApp que eu te mando outro.</p><p><a href="https://wa.me/${WHATSAPP}?text=meu%20painel">Abrir WhatsApp</a></p></div>`),
		{ status, headers: HEADERS },
	);

// ---- routes (/h, /h/<token>)

export const hero = new Hono<{ Bindings: Env }>();

// Per IP: guessing tokens or hammering the page (D1 + up to 10 R2 lists) costs a 429. No binding (tests, local) = open.
hero.use("*", async (c, next) => {
	const ip = c.req.header("cf-connecting-ip") ?? "unknown";
	if (c.env.HERO_RATE_LIMIT && !(await c.env.HERO_RATE_LIMIT.limit({ key: ip })).success) return c.text("Muitas tentativas. Espera um minuto.", 429);
	await ensureSchema(c.env.DB);
	return next();
});

hero.get("/", async (c) => {
	const contact = await sessionContact(c.env.DB, getCookie(c, COOKIE));
	if (!contact) return expired(401);
	const origin = new URL(c.req.url).origin;
	const data = await loadPanel(c.env, contact, origin);
	return new Response(shell(`Painel · ${data.name ?? "Herói do Bairro"}`, render(panelSpec(data))), { headers: HEADERS });
});

hero.get("/:token", async (c) => {
	const token = c.req.param("token");
	const contact = /^[A-Za-z0-9_-]{43}$/.test(token) ? await redeem(c.env.DB, token) : null;
	if (!contact) return expired(410);
	setCookie(c, COOKIE, await newSession(c.env.DB, contact), { path: "/h", httpOnly: true, secure: true, sameSite: "Lax", maxAge: SESSION_TTL / 1000 });
	c.header("cache-control", "no-store");
	c.header("referrer-policy", "no-referrer");
	return c.redirect("/h", 303);
});
