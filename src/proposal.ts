// Proposal: after the site, a document the hero shows (or forwards) to the owner: "we made your site (X),
// the places around you have Y, it matters because Z, price F". Facts only from the deal's Business and a
// Google search of same-category places nearby; one OpenRouter call writes the headline and the "why"
// bullets (offline template otherwise). Stored in R2 next to the site, under an unguessable token
// (it carries the price and the hero's WhatsApp): sites/<slug>/p/<token>.html (+ .pdf with the BROWSER
// binding, Cloudflare Browser Rendering). Sent on its own right after the site (reply.ts); "proposta" on WhatsApp → the link, then the PDF.
import { record } from "./funnel.ts";
import { loadBrand } from "./brand.ts";
import type { Env } from "./db.ts";
import { complete } from "./llm.ts";
import { type Business, searchCompetitors } from "./places.ts";
import { classify } from "./raiox.ts";
import type { Send } from "./reply.ts";
import { type Deal, facts, latestDeal, NO_DEAL, RULES, type SalesBusiness, siteKind, suggestedPrice } from "./sales.ts";
import { normalizeTheme, onColor, type Page, type Theme } from "./site/render.ts";
import { SITE_DOMAIN, siteKey } from "./site/generate.ts";
import { checkSiteQuality, type SiteCheck } from "./sitecheck.ts";

export interface Rival {
	name: string;
	rating?: number;
	reviews?: number;
	site: "own" | "social" | "none";
}

export interface Copy {
	headline: string;
	why: string[];
}

export interface ProposalData {
	business: SalesBusiness;
	siteUrl: string;
	price: number;
	hero: { name?: string; phone?: string };
	rivals: Rival[];
	copy: Copy;
	/** What the generated site has, from its sections. */
	gains: string[];
	theme: Theme;
	at: number;
	/** The current site's critique (score + 3 problems), when it has an own site we could read. */
	siteCheck?: SiteCheck;
}

// ---- facts (code, never the model)

/** Up to 3 places to compare with: the ones with their own site first, then the most reviewed. */
export function pickRivals(found: Business[], max = 3): Rival[] {
	const order = { own: 0, social: 1, none: 2 };
	return found
		.map((b) => ({ name: b.name, rating: b.rating, reviews: b.reviews, site: siteKind(b.website) }))
		.sort((a, b) => order[a.site] - order[b.site] || (b.reviews ?? 0) - (a.reviews ?? 0))
		.slice(0, max);
}

const rivalLine = (r: Rival) =>
	`${r.name}: ${r.site === "own" ? "TEM site próprio" : r.site === "social" ? "só rede social/app, sem site próprio" : "sem site"}${r.rating != null ? `, nota ${r.rating}` : ""}${r.reviews != null ? ` com ${r.reviews} avaliações` : ""}`;

const SECTION_GAINS: Record<string, string> = {
	Hero: "Capa com foto de vocês e uma chamada clara",
	Services: "O que vocês vendem, organizado",
	About: "A história de vocês",
	Gallery: "Galeria de fotos",
	Reviews: "Avaliações reais dos clientes em destaque",
	LocationHours: "Endereço, mapa e horário",
	Cta: "Botão pra chamar no WhatsApp na hora",
};

/** The site's sections → what the owner gets, in page order. */
export function gainsOf(page?: Pick<Page, "sections">): string[] {
	const names = (page?.sections ?? []).map((s) => s.__resolveType.replace(/^site\/sections\/|\.tsx$/g, ""));
	const out = [...new Set(names.map((n) => SECTION_GAINS[n]).filter(Boolean))];
	return [...(out.length ? out : ["Endereço, horário e WhatsApp num lugar só"]), "Rápido no celular e pronto pro Google"];
}

// ---- copy

/** Offline copy: the same claims the model may make, straight from the facts. */
export function templateCopy(b: SalesBusiness, rivals: Rival[], check?: SiteCheck): Copy {
	const why: string[] = [];
	const kind = siteKind(b.website);
	const withSite = rivals.filter((r) => r.site === "own");
	if (withSite.length) why.push(`Aqui perto, ${list(withSite.map((r) => r.name))} já ${withSite.length > 1 ? "têm" : "tem"} site próprio. Quem pesquisa no Google compara.`);
	else if (rivals.length) why.push(`Dos ${rivals.length} concorrentes aqui perto que achamos no Google, nenhum tem site próprio: quem tiver primeiro sai na frente.`);
	if (b.reviews) why.push(`${b.reviews} pessoas já avaliaram vocês no Google${b.rating != null ? ` (nota ${String(b.rating).replace(".", ",")})` : ""}: tem gente procurando vocês todo dia.`);
	why.push(
		check && kind === "own"
			? check.checks.online
				? `O site de hoje tira nota ${check.score}/10 no celular: ${check.problems[0] ?? "dá pra melhorar"}.`
				: "Hoje o site de vocês não abre: quem clica no Google dá com a porta fechada."
			: kind === "none"
			? "Hoje quem procura vocês no Google não acha site, só o mapa. O site mostra tudo e leva direto pro WhatsApp."
			: kind === "social"
				? "Hoje o link no Google leva pra uma rede social, que não mostra endereço, horário e WhatsApp juntos."
				: "O site novo é rápido no celular e mostra horário, avaliações e WhatsApp num lugar só.",
	);
	if (why.length < 3) why.push("Cliente que acha fácil chama na hora: um cliente a mais por semana já paga o site.");
	return { headline: "Mais gente achando vocês no Google e chamando no WhatsApp", why: why.slice(0, 3) };
}

/** The critique as a fact line for the model. */
export const checkFact = (c: SiteCheck) =>
	c.checks.online ? `Site atual (${c.host}), lido no celular: nota ${c.score}/10; problemas: ${c.problems.join("; ")}` : `Site atual (${c.host}): não abre (${c.problems[0]})`;

export function copyPrompt(b: SalesBusiness, rivals: Rival[], price: number, check?: SiteCheck): string {
	return `Fatos do negócio:\n${[...facts(b), ...(check ? [checkFact(check)] : [])].map((f) => `- ${f}`).join("\n")}
Concorrentes da mesma categoria aqui perto (Google):\n${rivals.length ? rivals.map((r) => `- ${rivalLine(r)}`).join("\n") : "- nenhum encontrado"}
Preço do site: R$ ${price}.

Escreva o texto de uma PROPOSTA de uma página que o herói entrega pro dono:
- "headline": uma frase (até 90 caracteres) sobre o que o dono ganha com o site. Sem preço.
- "why": exatamente 3 motivos curtos (até 140 caracteres cada), do mais forte pro mais fraco, de por que o site importa AGORA pra esse negócio. Use os fatos e os concorrentes (pelo nome, se ajudar). Com site atual lido, um dos motivos cita a nota e um problema dele. Fale com o dono ("vocês").
Responda só JSON: {"headline":"…","why":["…","…","…"]}`;
}

export async function writeCopy(env: Env, b: SalesBusiness, rivals: Rival[], price: number, check?: SiteCheck): Promise<Copy> {
	const fallback = templateCopy(b, rivals, check);
	if (!env.OPENROUTER_API_KEY) return fallback;
	try {
		const text = (await complete(env, [{ role: "system", content: RULES }, { role: "user", content: copyPrompt(b, rivals, price, check) }], { maxTokens: 2500, timeoutMs: 18_000 })) ?? "";
		const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
		const clip = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().replace(/\*/g, "").slice(0, n) : undefined);
		const why = (Array.isArray(j.why) ? j.why : []).map((w: unknown) => clip(w, 200)).filter(Boolean) as string[];
		const headline = clip(j.headline, 120);
		return headline && why.length >= 2 ? { headline, why: why.slice(0, 3) } : fallback;
	} catch (err) {
		console.error("proposal copy fell back to template", { name: b.name, err: String(err) });
		return fallback;
	}
}

// ---- HTML (A4 pages, 794×1123 px; zoomed to fit a phone on screen, 1:1 in print/PDF)

const esc = (s: unknown) =>
	String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}`);

const brl = (n: number) => `R$ ${n.toLocaleString("pt-BR")}`;

export const formatDate = (ms: number) =>
	new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(ms);

/** +5521999990000 → (21) 99999-0000; anything else as is. */
export function formatPhone(e164?: string) {
	const m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(e164 ?? "");
	return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

const SITE_LABEL = { own: "Tem site", social: "Só rede social", none: "Sem site" } as const;

export function renderProposal(d: ProposalData): string {
	const b = d.business;
	const t = d.theme;
	const hero = d.hero.name?.trim() || "seu Herói do Bairro";
	const photo = b.photos?.[0] ?? b.photoUrl;
	const valid = formatDate(d.at + 7 * 86_400_000);
	const wa = d.hero.phone?.startsWith("+") ? `https://wa.me/${d.hero.phone.slice(1)}` : undefined;
	const kind = siteKind(b.website);
	const pages: string[] = [];

	pages.push(`<section class="page cover">
	<div class="cover-photo"${photo ? ` style="background-image:url('${esc(photo)}')"` : ""}>${photo ? "" : `<span>${esc(b.name.slice(0, 1))}</span>`}</div>
	<div class="cover-body">
		<p class="eyebrow">Proposta</p>
		<h1>${esc(b.name)}</h1>
		<p class="lead">${esc(d.copy.headline)}</p>
	</div>
	<footer><span>Preparada por <b>${esc(hero)}</b> · ${esc(formatDate(d.at))}</span><span>🦸 ${SITE_DOMAIN}</span></footer>
</section>`);

	pages.push(`<section class="page">
	<p class="eyebrow">1 · O que eu fiz</p>
	<h2>O site de vocês já está pronto</h2>
	<div class="split">
		<div class="phone"><div class="screen"${photo ? ` style="background-image:url('${esc(photo)}')"` : ""}><iframe src="${esc(d.siteUrl)}" title="Site de ${esc(b.name)}" loading="eager" scrolling="no"></iframe></div></div>
		<div>
			<p class="muted">Abre no celular:</p>
			<p class="url"><a href="${esc(d.siteUrl)}">${esc(d.siteUrl.replace(/^https?:\/\//, ""))}</a></p>
			<h3>O que tem nele</h3>
			<ul class="checks">${d.gains.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>
			<p class="note">É uma prévia. Só fica oficial (sem a faixa amarela) depois do seu "sim".</p>
		</div>
	</div>
</section>`);

	const stats = [
		b.rating != null ? [String(b.rating).replace(".", ","), "nota no Google"] : undefined,
		b.reviews != null ? [String(b.reviews), "avaliações no Google"] : undefined,
		d.siteCheck && kind === "own"
			? [`${d.siteCheck.score}/10`, "nota do site de hoje"]
			: [kind === "none" ? "Nenhum" : kind === "social" ? "Só rede social" : "Tem", "site próprio hoje"],
	].filter(Boolean) as string[][];
	pages.push(`<section class="page">
	<p class="eyebrow">2 · Por que importa</p>
	<h2>Quem procura vocês hoje</h2>
	<div class="stats">${stats.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>
	<ol class="why">${d.copy.why.map((w) => `<li>${esc(w)}</li>`).join("")}</ol>
</section>`);

	const c = d.siteCheck;
	if (c && kind === "own") {
		pages.push(`<section class="page">
	<p class="eyebrow">${pages.length} · O site de hoje</p>
	<h2>${c.checks.online ? `O site atual tira nota ${c.score}/10` : "O site atual não abre"}</h2>
	<div class="grade"><b>${c.score}<small>/10</small></b><span>${esc(c.host)}<br>aberto no celular, como o cliente vê</span></div>
	<h3>O que o cliente encontra hoje</h3>
	<ul class="crosses">${c.problems.map((p) => `<li>${esc(p.charAt(0).toUpperCase() + p.slice(1))}</li>`).join("")}</ul>
	<h3>No site novo</h3>
	<ul class="checks"><li>Feito pro celular, com cadeado (HTTPS)</li><li>Botão de WhatsApp, endereço, mapa e horário</li><li>Fotos e avaliações reais de vocês</li></ul>
	<p class="note">Nota de 0 a 10 pelo nosso checklist: celular, HTTPS, WhatsApp, telefone, endereço, horário, fotos, conteúdo e atualização. Lido em ${esc(formatDate(c.at))}.</p>
</section>`);
	}

	if (d.rivals.length) {
		const row = (r: Rival, you = false) =>
			`<tr${you ? ' class="you"' : ""}><td>${esc(you ? `${r.name} (hoje)` : r.name)}</td><td>${r.rating != null ? `★ ${esc(String(r.rating).replace(".", ","))}` : "–"}</td><td>${r.reviews ?? "–"}</td><td class="site-${r.site}">${SITE_LABEL[r.site]}</td></tr>`;
		const self: Rival = { name: b.name, rating: b.rating, reviews: b.reviews, site: kind };
		pages.push(`<section class="page">
	<p class="eyebrow">${pages.length} · Quem está perto</p>
	<h2>No Google, vocês estão lado a lado com eles</h2>
	<table><thead><tr><th>Negócio</th><th>Nota</th><th>Avaliações</th><th>Site</th></tr></thead>
	<tbody>${row(self, true)}${d.rivals.map((r) => row(r)).join("")}<tr class="new"><td>${esc(b.name)} (com o site novo)</td><td></td><td></td><td class="site-own">Tem site ✓</td></tr></tbody></table>
	<p class="note">Fonte: Google Maps, ${esc(formatDate(d.at))}. Mesma categoria, perto do endereço de vocês.</p>
</section>`);
	}

	const n = pages.length;
	pages.push(`<section class="page">
	<p class="eyebrow">${n} · Investimento</p>
	<h2>Quanto custa</h2>
	<div class="price"><b>${esc(brl(d.price))}</b><span>pagamento único, no Pix</span></div>
	<h3>Está incluso</h3>
	<ul class="checks">
		<li>Site publicado, sem a faixa de prévia</li>
		<li>Link do site no Perfil do Google de vocês</li>
		<li>Mudou preço, foto ou horário? É só me mandar</li>
	</ul>
	<h3>Próximos passos</h3>
	<ol class="steps"><li>Vocês dizem "sim"</li><li>Pix de ${esc(brl(d.price))} pra mim (${esc(hero)})</li><li>Site oficial no mesmo dia</li></ol>
	<div class="contact"><span>Fale comigo: <b>${esc(hero)}</b>${d.hero.phone ? ` · ${esc(formatPhone(d.hero.phone))}` : ""}</span>${wa ? `<a class="btn" href="${esc(wa)}">Chamar no WhatsApp</a>` : ""}</div>
	<p class="note">Proposta válida até ${esc(valid)}.</p>
</section>`);

	const total = pages.length;
	const body = pages.map((p, i) => (i ? p.replace("</section>", `\t<p class="folio">${esc(b.name)} · ${i + 1}/${total}</p>\n</section>`) : p)).join("\n");
	const family = (f: string, w: string) => `family=${f.replaceAll(" ", "+")}:wght@${w}`;
	const fonts = `https://fonts.googleapis.com/css2?${family(t.fontHeading, "600;700")}${t.fontBody === t.fontHeading ? "" : `&${family(t.fontBody, "400;600")}`}&display=swap`;

	return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Proposta · ${esc(b.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${fonts}">
<style>
:root{--p:${t.primary};--pc:${t.primaryContrast};--a:${t.accent};--ac:${onColor(t.accent)};--bg:${t.background};--s:${t.surface};--t:${t.text};--m:${t.muted};--r:${t.radius}px;--fh:"${t.fontHeading}",Georgia,serif;--fb:"${t.fontBody}",system-ui,sans-serif}
@page{size:794px 1123px;margin:0}
*{box-sizing:border-box}
html{background:#d9d6d0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;padding:16px 0;font:400 19px/1.5 var(--fb);color:var(--t)}
.page{position:relative;width:794px;height:1123px;margin:0 auto 16px;padding:72px 64px;background:var(--bg);overflow:hidden;zoom:var(--z,1);box-shadow:0 2px 12px rgba(0,0,0,.15)}
h1,h2,h3{font-family:var(--fh);line-height:1.1;margin:0}
h1{font-size:68px;margin:8px 0 20px}
h2{font-size:46px;margin:6px 0 36px}
h3{font-size:24px;margin:36px 0 12px}
a{color:var(--p)}
.eyebrow{margin:0;font:700 15px var(--fb);letter-spacing:.14em;text-transform:uppercase;color:var(--p)}
.lead{font-size:28px;line-height:1.3;margin:0;color:var(--t)}
.muted{color:var(--m);margin:0}
.note{color:var(--m);font-size:15px;margin-top:28px}
.folio{position:absolute;bottom:28px;left:64px;right:64px;margin:0;font-size:13px;color:var(--m);border-top:1px solid color-mix(in srgb,var(--t) 12%,transparent);padding-top:12px}
.cover{padding:0;display:flex;flex-direction:column}
.cover-photo{height:600px;background:var(--p) center/cover;position:relative;display:grid;place-items:center;color:var(--pc);font:700 220px var(--fh)}
.cover-photo::after{content:"";position:absolute;inset:auto 0 0;height:180px;background:linear-gradient(transparent,var(--bg))}
.cover-body{padding:0 64px;flex:1}
.cover footer{display:flex;justify-content:space-between;padding:28px 64px;font-size:15px;color:var(--m);border-top:6px solid var(--a)}
.split{display:grid;grid-template-columns:300px 1fr;gap:48px;align-items:start}
.phone{width:300px;height:620px;border-radius:44px;background:#111;padding:12px;box-shadow:0 18px 40px rgba(0,0,0,.25)}
.screen{width:276px;height:596px;border-radius:34px;overflow:hidden;background:var(--s) center/cover}
.screen iframe{width:390px;height:842px;border:0;transform:scale(.7077);transform-origin:0 0;background:var(--bg)}
.url{font:700 22px var(--fb);word-break:break-all;margin:4px 0 0}
.checks{list-style:none;padding:0;margin:0}
.checks li{padding:8px 0 8px 40px;position:relative}
.checks li::before{content:"✓";position:absolute;left:0;top:8px;width:28px;height:28px;border-radius:50%;background:var(--p);color:var(--pc);display:grid;place-items:center;font:700 15px/1 var(--fb)}
.stats{display:flex;gap:16px;margin-bottom:44px}
.stats div{flex:1;background:var(--s);border-radius:var(--r);padding:24px;border:1px solid color-mix(in srgb,var(--t) 10%,transparent)}
.stats b{display:block;font:700 44px/1.1 var(--fh);color:var(--p)}
.stats span{color:var(--m);font-size:16px}
.grade{display:flex;align-items:center;gap:28px;background:var(--s);border-radius:var(--r);padding:24px 32px;border:1px solid color-mix(in srgb,var(--t) 10%,transparent)}
.grade b{font:700 96px/1 var(--fh);color:var(--p)}
.grade small{font-size:40px;color:var(--m)}
.grade span{color:var(--m);font-size:18px}
.crosses{list-style:none;padding:0;margin:0}
.crosses li{padding:8px 0 8px 40px;position:relative}
.crosses li::before{content:"✗";position:absolute;left:0;top:8px;width:28px;height:28px;border-radius:50%;background:color-mix(in srgb,var(--t) 12%,transparent);color:var(--t);display:grid;place-items:center;font:700 15px/1 var(--fb)}
.why{list-style:none;counter-reset:w;padding:0;margin:0}
.why li{counter-increment:w;position:relative;padding:0 0 32px 76px;font-size:23px;line-height:1.4}
.why li::before{content:counter(w);position:absolute;left:0;top:-4px;width:52px;height:52px;border-radius:50%;background:var(--a);color:var(--ac);display:grid;place-items:center;font:700 26px/1 var(--fh)}
table{width:100%;border-collapse:collapse;font-size:18px;background:var(--s);border-radius:var(--r);overflow:hidden}
th{text-align:left;font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:var(--m);padding:14px 16px;border-bottom:2px solid color-mix(in srgb,var(--t) 15%,transparent)}
td{padding:16px;white-space:nowrap;border-bottom:1px solid color-mix(in srgb,var(--t) 8%,transparent)}
td:first-child{white-space:normal}
tr.you td{font-weight:700}
tr.new td{background:color-mix(in srgb,var(--p) 12%,transparent);font-weight:700}
.site-own{color:var(--p);font-weight:700}
.site-none,.site-social{color:var(--m)}
.price{background:var(--p);color:var(--pc);border-radius:var(--r);padding:36px 40px;display:flex;align-items:baseline;gap:20px}
.price b{font:700 84px/1 var(--fh)}
.price span{font-size:20px;opacity:.9}
.steps{margin:0;padding-left:28px}
.steps li{padding:4px 0}
.contact{margin-top:36px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 24px;border-radius:var(--r);background:var(--s);border:1px solid color-mix(in srgb,var(--t) 10%,transparent)}
.btn{background:var(--a);color:var(--ac);text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px;white-space:nowrap}
@media print{html{background:none}body{padding:0}.page{margin:0;box-shadow:none;zoom:1;break-after:page}}
</style>
<script>(function(){var f=function(){var z=Math.min(1,(innerWidth-16)/794);document.documentElement.style.setProperty("--z",String(z))};f();addEventListener("resize",f)})()</script>
</head>
<body>
${body}
</body>
</html>`;
}

// ---- PDF (Cloudflare Browser Rendering; skipped without the BROWSER binding)

export async function toPdf(env: Env, html: string): Promise<Uint8Array | undefined> {
	if (!env.BROWSER) return;
	const { default: puppeteer } = await import("@cloudflare/puppeteer");
	const browser = await puppeteer.launch(env.BROWSER as any);
	try {
		const page = await browser.newPage();
		await page.setContent(html, { waitUntil: "load", timeout: 15_000 });
		await page.waitForNetworkIdle({ idleTime: 500, timeout: 8_000 }).catch(() => {}); // the site iframe's photos and fonts
		return await page.pdf({ preferCSSPageSize: true, printBackground: true });
	} finally {
		await browser.close().catch(() => {});
	}
}

// ---- build + store

export type Prep = Pick<ProposalData, "rivals" | "copy" | "siteCheck">;

/**
 * The slow half of a proposal (Google search of rivals + one model call), from the Business alone, so
 * the pick can start it while the site is generated (the whole pick has to fit waitUntil's ~30s).
 * Never rejects: no rivals / the template copy instead.
 */
export async function proposalPrep(env: Env, b: SalesBusiness, price = suggestedPrice(b)): Promise<Prep> {
	const [found, siteCheck] = await Promise.all([
		searchCompetitors(env, b).catch((err) => (console.error("competitor search failed", { err: String(err) }), [] as Business[])),
		currentSiteCheck(env, b),
	]);
	const rivals = pickRivals(found);
	return { rivals, siteCheck, copy: await writeCopy(env, b, rivals, price, siteCheck) };
}

/** The raio-x's critique saved with the brand; never raio-x'd (MCP, an old deal) → read now, checklist only. */
async function currentSiteCheck(env: Env, b: SalesBusiness): Promise<SiteCheck | undefined> {
	if (classify(b.website).kind !== "own") return; // not booking/delivery pages: those aren't theirs to fix
	try {
		const saved = (await loadBrand(env, { name: b.name, address: b.address, mapsUrl: b.mapsUrl }))?.site;
		return saved ?? (await checkSiteQuality(env, b.website!))?.check;
	} catch (err) {
		console.error("site check for the proposal failed", { name: b.name, err: String(err) });
	}
}

export const proposalKey = (slug: string, token: string, ext: "html" | "pdf") => `sites/${slug}/p/${token}.${ext}`;

async function heroName(db: D1Database, contact: string) {
	const { results } = await db.prepare(`SELECT name FROM contacts WHERE phone = ?`).bind(contact).all<{ name: string | null }>();
	return results[0]?.name?.trim().split(/\s+/)[0] || undefined;
}

async function sitePage(env: Env, slug: string): Promise<Page | undefined> {
	try {
		const obj = await env.SITES?.get(siteKey(slug, "pages-home.json"));
		return obj ? ((await obj.json()) as Page) : undefined;
	} catch {
		return;
	}
}

/**
 * The deal → proposal page in R2 (+ PDF when BROWSER is bound). `origin` links the /s/<slug>/p/<token>
 * preview path instead of the subdomain (the playground). `onPage` fires once the page is stored,
 * before the PDF, so the link can go out first. `prep`: the rivals + copy, already started (see proposalPrep).
 */
export async function buildProposal(
	env: Env,
	deal: Deal,
	opts: { origin?: string; prep?: Promise<Prep>; onPage?: (url: string, data: ProposalData) => Promise<void> } = {},
): Promise<{ url: string; pdfUrl?: string; data: ProposalData }> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const b: SalesBusiness = deal.data ? JSON.parse(deal.data) : { name: deal.business };
	const price = deal.price ?? suggestedPrice(b);
	const base = opts.origin ? `${opts.origin}/s/${deal.slug}` : `https://${deal.slug}.${SITE_DOMAIN}`;
	const prep = opts.prep ?? proposalPrep(env, b, price);
	const [page, name] = await Promise.all([
		sitePage(env, deal.slug),
		heroName(env.DB, deal.contact).catch(() => undefined),
	]);
	const { rivals, copy, siteCheck } = await prep;
	const data: ProposalData = {
		business: b,
		siteUrl: base,
		price,
		hero: { name, phone: deal.contact.startsWith("+") ? deal.contact : undefined },
		rivals,
		copy,
		gains: gainsOf(page),
		theme: normalizeTheme(page?.theme),
		at: Date.now(),
		siteCheck,
	};
	const token = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
	const html = renderProposal(data);
	await env.SITES.put(proposalKey(deal.slug, token, "html"), html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
	const url = `${base}/p/${token}`;
	await opts.onPage?.(url, data);

	let pdfUrl: string | undefined;
	try {
		const pdf = await toPdf(env, html);
		if (pdf) {
			await env.SITES.put(proposalKey(deal.slug, token, "pdf"), pdf, { httpMetadata: { contentType: "application/pdf" } });
			pdfUrl = `${url}.pdf`;
		}
	} catch (err) {
		console.error("proposal pdf failed", { slug: deal.slug, err: String(err) });
	}
	return { url, pdfUrl, data };
}

// ---- WhatsApp

const norm = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[!?.]+$/, "").replace(/\s+/g, " ");

export const isProposalCommand = (text: string) =>
	/^((gera|gerar|faz|fazer|monta|montar|manda|mandar|quero)( a| uma)? )?proposta( em pdf| pdf| de venda)?$|^pdf( da proposta)?$/.test(norm(text));

const linkText = (url: string, d: ProposalData, pdf: boolean) =>
	`*Proposta pronta!* 📄\n${url}\n\nAbre no celular e mostra pro dono: o site${d.rivals.length ? ", quem está perto dele no Google" : ""}, por que importa e o preço (${brl(d.price)}).${pdf ? "" : "\n\nPra mandar em PDF: abre o link e usa *Compartilhar → Imprimir → Salvar PDF*."}`;

/**
 * The deal's proposal into the chat. `linkFirst` ("proposta" typed): the link as soon as the page is
 * stored, then the PDF. Otherwise (right after the site, see reply.ts) just the PDF with the link in its
 * caption, or the link when there is no PDF. `tip` goes at the end of the last message.
 */
export async function sendProposal(env: Env, deal: Deal, send: Send, opts: { origin?: string; prep?: Promise<Prep>; linkFirst?: boolean; tip?: string } = {}) {
	const tip = opts.tip ?? "";
	const pdfOnly = !opts.linkFirst && !!env.BROWSER;
	const { url, pdfUrl, data } = await buildProposal(env, deal, {
		origin: opts.origin,
		prep: opts.prep,
		onPage: pdfOnly ? undefined : (url, d) => send({ text: linkText(url, d, !!env.BROWSER) + (env.BROWSER ? "" : tip) }),
	});
	const filename = `Proposta - ${deal.business}.pdf`.slice(0, 120);
	if (pdfUrl && pdfOnly) await send({ document: pdfUrl, filename, caption: `*Proposta pro dono de ${deal.business}* 📄 (${brl(data.price)}). Encaminha pra ele 👆\n${url}${tip}` });
	else if (pdfUrl) await send({ document: pdfUrl, filename, caption: `Proposta · ${deal.business}. Encaminha pro dono 👆${tip}` });
	else if (pdfOnly) await send({ text: linkText(url, data, false) + tip }); // the PDF failed: the page still works
	await record(env.DB, "proposal_sent", { contact: deal.contact, slug: deal.slug, props: { pdf: !!pdfUrl } });
}

/** "proposta": the link as soon as the page is stored, then the PDF as a document. False = not this command. */
export async function proposalCommand(env: Env, contact: string, text: string, send: Send, opts: { origin?: string } = {}): Promise<boolean> {
	if (!isProposalCommand(text)) return false;
	const deal = await latestDeal(env.DB, contact);
	if (!deal) {
		await send({ text: NO_DEAL });
		return true;
	}
	await send({ text: `Montando a proposta pra *${deal.business}* 📄 Leva uns segundos…` });
	try {
		await sendProposal(env, deal, send, { origin: opts.origin, linkFirst: true });
	} catch (err) {
		console.error("proposal failed", { contact, err: String(err) });
		await send({ text: "Deu ruim pra montar a proposta agora 😕 Tenta de novo daqui a pouco?" });
	}
	return true;
}
