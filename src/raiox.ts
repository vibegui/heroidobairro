// Raio-x of one nearby business across the 4 fronts: visual identity (Google
// photos + the Instagram profile picture and newest posts, read by the model), website (classified +
// fetched), Instagram (handle from the site link or page, else a web search; then the profile via
// Apify: followers, posts, how recent) and Google reviews (up to 5 samples). An own site is also read
// by Firecrawl (src/sitecheck.ts): a 0–10 score from a checklist + 3 concrete problems in the 🌐 section.
// Facts are gathered in code; the model only writes the bullets (JSON), the layout is ours.

import { trackCall } from "./usage.ts";
import type { Env } from "./db.ts";
import { type ChatMessage, complete } from "./llm.ts";
import type { Business } from "./places.ts";
import { pageExcerpt, type Scrape, type SiteCheck, type SiteContent, scoreLine, scoreSite, scrapeSite, siteContent, withProblems } from "./sitecheck.ts";

export type SiteKind = "none" | "social" | "booking" | "delivery" | "own";

export interface Site {
	kind: SiteKind;
	url?: string;
	host?: string;
	ok?: boolean; // answered < 400
	https?: boolean;
	mobile?: boolean; // has a viewport meta
	whatsapp?: boolean; // links to WhatsApp
	title?: string;
}

const HOSTS: [SiteKind, RegExp][] = [
	["social", /(^|\.)(instagram\.com|facebook\.com|fb\.com|linktr\.ee|linktree\.com|wa\.me|whatsapp\.com|tiktok\.com|beacons\.ai|bio\.link|linkbio\.co)$/],
	["booking", /(^|\.)(trinks\.com|booksy\.com|avec\.app|salaovip\.com\.br|simplesagenda\.com\.br|agendor\.com\.br|appbarber\.com\.br|gendo\.app|calendly\.com)$/],
	["delivery", /(^|\.)(ifood\.com\.br|goomer\.app|anota\.ai|menudino\.com|aiqfome\.com|rappi\.com\.br|cardapioweb\.com|deliverydireto\.com\.br|ola\.click)$/],
];

const NOT_HANDLES = new Set(["p", "reel", "reels", "explore", "accounts", "stories", "sharer", "tv", "direct", "share"]);

/** `@handle` from an instagram.com URL or any text with one. */
export function instagramHandle(text?: string): string | undefined {
	for (const m of (text ?? "").matchAll(/instagram\.com\/([A-Za-z0-9_.]{2,30})/gi)) {
		const h = m[1].replace(/\.+$/, "");
		if (!NOT_HANDLES.has(h.toLowerCase())) return h;
	}
}

export function classify(url?: string): Site {
	if (!url) return { kind: "none" };
	let host = "";
	try {
		host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
	} catch {
		return { kind: "none" };
	}
	const kind = HOSTS.find(([, re]) => re.test(host))?.[0] ?? "own";
	return { kind, url, host };
}

/** Classify the Google "website", fetch it when it's a real page, and look for the Instagram handle. */
export async function checkSite(url?: string): Promise<{ site: Site; instagram?: string }> {
	const site = classify(url);
	let instagram = instagramHandle(url);
	if (site.kind === "own" || site.kind === "booking" || site.kind === "delivery") {
		try {
			const res = await fetch(site.url!, {
				redirect: "follow",
				signal: AbortSignal.timeout(5_000),
				headers: { "user-agent": "Mozilla/5.0 (compatible; HeroiDoBairro/1.0; +https://heroidobairro.com.br)" },
			});
			const html = (await res.text()).slice(0, 300_000);
			site.ok = res.status < 400;
			site.https = new URL(res.url || site.url!).protocol === "https:";
			site.mobile = /<meta[^>]+name=["']?viewport/i.test(html);
			site.whatsapp = /wa\.me\/|api\.whatsapp\.com|whatsapp:\/\//i.test(html);
			site.title = /<title[^>]*>([^<]{1,120})/i.exec(html)?.[1]?.trim();
			instagram ??= instagramHandle(html);
		} catch {
			site.ok = false;
		}
	}
	return { site, instagram };
}

/** Where the handle came from: the business's own site (sure) or a web search (likely, worth checking). */
export interface Instagram extends InstagramProfile {
	handle: string;
	via: "site" | "busca";
}

/** The profile as Apify's instagram-profile-scraper reads it (Instagram blocks Cloudflare's IPs, so we can't ourselves). */
export interface InstagramProfile {
	followers?: number;
	posts?: number;
	private?: boolean;
	lastPostDays?: number; // days since the newest post
	postsLast30d?: number; // among the latest 12
	photo?: string; // profile picture, usually the logo (data: URL once downloaded)
	postImages?: string[]; // covers of the 2 newest posts (data: URLs once downloaded)
	bio?: string; // the profile's biography (for the site's copy)
	// For a landing made from the profile (src/make.ts): who it is and what the posts say.
	fullName?: string;
	category?: string; // businessCategoryName ("Personal Trainer"), business accounts only
	externalUrl?: string; // the link in bio (often a link-in-bio page that lists the services)
	captions?: string[]; // newest first
}

const DAY = 86_400_000;

/** One item of the actor's dataset → our profile. Undefined for "not found" items and the like. */
export function fromApify(item: any, now = Date.now(), maxImages = 2): InstagramProfile | undefined {
	if (!item || typeof item.username !== "string" || item.error) return;
	const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
	const latest = (Array.isArray(item.latestPosts) ? item.latestPosts : [])
		.map((p: any) => ({ at: Date.parse(p?.timestamp), img: typeof p?.displayUrl === "string" ? p.displayUrl : undefined, caption: typeof p?.caption === "string" ? p.caption.trim().slice(0, 400) : "" }))
		.filter((p: { at: number }) => Number.isFinite(p.at))
		.sort((a: { at: number }, b: { at: number }) => b.at - a.at); // pinned posts come first in the feed, not newest
	const pic = item.profilePicUrlHD || item.profilePicUrl;
	return {
		followers: num(item.followersCount),
		posts: num(item.postsCount),
		private: item.private === true || undefined,
		lastPostDays: latest.length ? Math.max(0, Math.floor((now - latest[0].at) / DAY)) : undefined,
		postsLast30d: latest.length ? latest.filter((p: { at: number }) => now - p.at <= 30 * DAY).length : undefined,
		photo: typeof pic === "string" ? pic : undefined,
		postImages: latest.flatMap((p: { img?: string }) => (p.img ? [p.img] : [])).slice(0, maxImages),
		...(typeof item.biography === "string" && item.biography.trim() && { bio: item.biography.trim().slice(0, 300) }),
		...(typeof item.fullName === "string" && item.fullName.trim() && { fullName: item.fullName.trim().slice(0, 80) }),
		...(typeof item.businessCategoryName === "string" && item.businessCategoryName.trim() && { category: item.businessCategoryName.trim() }),
		...(typeof item.externalUrl === "string" && /^https?:\/\//.test(item.externalUrl) && { externalUrl: item.externalUrl }),
		...(latest.some((p: { caption: string }) => p.caption) && { captions: latest.map((p: { caption: string }) => p.caption).filter(Boolean).slice(0, 8) }),
	};
}

const APIFY_ACTOR = "apify~instagram-profile-scraper"; // ~US$ 0,0026 per profile

/**
 * The public profile via Apify (APIFY_API_TOKEN), its images downloaded here so the model never
 * has to fetch a URL it might not reach (that would fail the whole raio-x). Best effort:
 * undefined without a token, on a missing profile, a timeout or any failure.
 */
/** `timeoutS`: the raio-x waits 20s (a list is waiting); a landing the hero asked for can wait longer (~1 in 5 runs takes >20s). */
export async function instagramProfile(env: Env, handle: string, maxImages = 2, timeoutS = 20): Promise<InstagramProfile | undefined> {
	if (!env.APIFY_API_TOKEN) return;
	try {
		const res = await fetch(`https://api.apify.com/v2/acts/${APIFY_ACTOR}/run-sync-get-dataset-items?timeout=${timeoutS}&maxTotalChargeUsd=0.01`, {
			method: "POST",
			headers: { authorization: `Bearer ${env.APIFY_API_TOKEN}`, "content-type": "application/json" },
			body: JSON.stringify({ usernames: [handle] }),
			signal: AbortSignal.timeout((timeoutS + 5) * 1000),
		});
		if (!res.ok) throw new Error(`apify ${res.status}`);
		await trackCall(env, "apify.instagram"); // run-sync returns only the items, not the run's usageTotalUsd
		const items = await res.json();
		const profile = fromApify(Array.isArray(items) ? items[0] : undefined, Date.now(), maxImages);
		if (!profile) return;
		const [photo, ...posts] = await Promise.all([profile.photo, ...(profile.postImages ?? [])].map((u) => (u ? dataUrl(u) : undefined)));
		return { ...profile, photo, postImages: posts.filter((u): u is string => !!u) };
	} catch (err) {
		console.error("instagram profile failed", { handle, err: String(err) });
	}
}

async function dataUrl(url: string): Promise<string | undefined> {
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(4_000) });
		const type = res.headers.get("content-type") ?? "";
		if (!res.ok || !/^image\/(jpeg|png|webp)/.test(type)) return;
		const bytes = new Uint8Array(await res.arrayBuffer());
		if (bytes.length > 1_500_000) return;
		let bin = "";
		for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
		return `data:${type.split(";")[0]};base64,${btoa(bin)}`;
	} catch {
		return;
	}
}

const thousands = (n: number) =>
	n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".0", "").replace(".", ",")} mi` : n >= 1e4 ? `${Math.round(n / 1e3)} mil` : n.toLocaleString("pt-BR");

// Cheap and fast: it only has to pick a URL out of search results.
const SEARCH_MODEL = "anthropic/claude-haiku-5.5";

const SEARCH_PROMPT = `Você recebe resultados de uma busca na web por um comércio de bairro.
Responda só com a URL instagram.com do perfil oficial desse negócio, copiada exatamente de um dos resultados, e só se o nome (e o bairro, se houver) baterem claramente.
Perfis de outros lugares com nome parecido não servem. Se não houver um perfil claro, responda apenas: nenhum`;

/**
 * The Instagram of a business without one on its site: OpenRouter's web search
 * (plugin "web", ~US$ 0,01) and a small model picking the profile out of the results.
 * Best effort: undefined on "nenhum", no key or any failure.
 */
export async function findInstagram(env: Env, b: Business): Promise<string | undefined> {
	if (!env.OPENROUTER_API_KEY) return;
	try {
		const where = b.address ? ` ${b.address}` : "";
		const out = await complete(
			env,
			[
				{ role: "system", content: SEARCH_PROMPT },
				{ role: "user", content: `instagram ${b.name}${where}` }, // the plugin searches the last user message
			],
			{ model: SEARCH_MODEL, plugins: [{ id: "web", max_results: 5 }], maxTokens: 1_000, timeoutMs: 7_000 },
		);
		return instagramHandle(out ?? undefined);
	} catch (err) {
		console.error("instagram search failed", { name: b.name, err: String(err) });
	}
}

function instagramBullets(ig?: Instagram): string[] {
	if (!ig) return ["não encontrado"];
	const counts = [
		ig.followers !== undefined && `${thousands(ig.followers)} seguidores`,
		ig.posts !== undefined && `${thousands(ig.posts)} post${ig.posts === 1 ? "" : "s"}`,
	].filter(Boolean);
	const recency = ig.private
		? "perfil fechado"
		: ig.lastPostDays === undefined
			? undefined
			: ig.lastPostDays === 0
				? "postou hoje"
				: `último post há ${ig.lastPostDays} dia${ig.lastPostDays > 1 ? "s" : ""}`;
	return [
		`https://instagram.com/${ig.handle}`, // a link: the hero opens it to check
		...(counts.length ? [counts.join(" · ")] : []),
		...(recency ? [recency] : []),
		ig.via === "site" ? "link no site do negócio" : "achado na busca na web, vale conferir",
	];
}

/** Profile read and quiet for a month (or nothing posted): Posts is the case. */
const stale = (ig: Instagram) => ig.posts === 0 || (ig.lastPostDays ?? 0) > 30;

/** Low-rated samples (≤ 3★): what clients complain about. */
const complaints = (b: Business) => (b.reviewSamples ?? []).filter((r) => r.rating <= 3);

function siteLine(site: Site): string {
	switch (site.kind) {
		case "none":
			return "sem site";
		case "social":
			return `só link de rede social (${site.host})`;
		case "booking":
			return `só página de agendamento (${site.host})`;
		case "delivery":
			return `só cardápio de delivery (${site.host})`;
		case "own": {
			if (site.ok === undefined) return `site próprio (${site.host})`; // not fetched (quickRaioX)
			if (!site.ok) return `site próprio (${site.host}) fora do ar`;
			const gaps = [!site.https && "sem HTTPS", !site.mobile && "não adaptado ao celular", !site.whatsapp && "sem botão de WhatsApp"].filter(Boolean);
			return `site próprio (${site.host})${gaps.length ? `, ${gaps.join(", ")}` : ""}`;
		}
	}
}

/** 🌐 with a critique: "site próprio · nota 4/10 (host)" and its problems; else the plain line. */
function siteBullets(site: Site, check?: SiteCheck): string[] {
	if (!check) return siteLine(site).split(", ");
	return [check.checks.online ? `site próprio, ${scoreLine(check)}` : `site próprio (${check.host}), nota 0/10`, ...check.problems];
}

/** Own site scored 5 or less: the new site is a strong case. */
const weakSite = (check?: SiteCheck) => !!check && check.score <= 5;

/**
 * The raio-x from Google's data alone, nothing fetched: when the full one isn't ready in time
 * (reply.ts, so the cards and the list still fit waitUntil). The Instagram wasn't looked for.
 */
export function quickRaioX(b: Business, i: number): string {
	const handle = instagramHandle(b.website);
	return plainRaioX(b, i, classify(b.website), handle ? { handle, via: "site" } : undefined, !handle);
}

/** The raio-x from facts alone: used without OPENROUTER_API_KEY and when the model fails. `igUnchecked`: no Instagram search ran. */
export function plainRaioX(b: Business, i: number, site: Site, instagram?: Instagram, igUnchecked = false, check?: SiteCheck): string {
	const photos = b.photoCount
		? [`${b.photoCount} fotos no Google`, b.ownerPhotos ? `${b.ownerPhotos} ${b.ownerPhotos > 1 ? "postadas" : "postada"} pelo próprio negócio` : "todas de clientes"]
		: ["sem fotos no Google"];
	if (instagram?.photo) photos.push("tem foto de perfil no Instagram");
	const bad = complaints(b);
	const reviews = b.rating
		? [
				`${b.rating.toFixed(1).replace(".", ",")} (${b.reviews ?? 0} avaliações)`,
				...(bad.length ? [`${bad.length} ${bad.length > 1 ? "reclamações" : "reclamação"} entre as avaliações em destaque`] : []),
			]
		: ["sem avaliações no Google"];
	const pick =
		site.kind === "none" || site.kind === "social"
			? ["Site", "endereço, horário, fotos e WhatsApp num lugar só"]
			: weakSite(check)
				? ["Site", `o site atual tira nota ${check!.score}/10`]
				: notSite(instagram, igUnchecked, site, check);
	return raioXText(i, b.name, [
		["🎨", "Identidade visual", photos],
		["🌐", "Site", siteBullets(site, check)],
		// Nobody looked (the quick card): no 📸 at all, rather than "não deu tempo de procurar" on most cards.
		...(igUnchecked ? [] : [["📸", "Instagram", instagramBullets(instagram)] as [string, string, string[]]]),
		["⭐", "Avaliações", reviews],
		["👉", "Oportunidade", [`*${pick[0]}*: ${pick[1]}`]],
	]);
}

/**
 * The pitch is always the site (it's what we make: no posts, no logo). Without a site problem: what the site does
 * that the Instagram or the Google card doesn't. A good own site: say so, the gain here is small.
 */
function notSite(instagram?: Instagram, igUnchecked = false, site?: Site, check?: SiteCheck): [string, string] {
	if (goodSite(site, check)) return ["Site", "já tem um site bom; aqui o ganho é menor"];
	const gaps = site?.kind === "own" && site.ok ? [!site.mobile && "não se adapta ao celular", !site.whatsapp && "não tem botão de WhatsApp"].filter(Boolean) : [];
	if (gaps.length) return ["Site", `o site atual ${gaps.join(" e ")}`];
	if (!instagram && !igUnchecked) return ["Site", "sem Instagram, quem procura no Google só acha telefone e horário"];
	if (instagram && stale(instagram)) return ["Site", "Instagram parado; o site mostra fotos, horário e WhatsApp sempre atualizados"];
	return ["Site", "um endereço oficial, com fotos, horário e WhatsApp num lugar só"];
}

/** An own site that already works (checklist ≥ 8, or HTTPS + phone + WhatsApp when unscored): Site isn't the pitch. */
export const goodSite = (site?: Site, check?: SiteCheck) =>
	check ? check.checks.online && check.score >= 8 : site?.kind === "own" && !!site.ok && !!site.https && !!site.mobile && !!site.whatsapp;

/** "porque" that claims an Instagram we didn't find ("clientes chegam pelo Instagram" next to "📸 não encontrado"). */
const claimsInstagram = (why: string) => /\binsta(gram)?\b/i.test(why) && !/\b(sem|nao|não|nenhum|falta|ausente|parado|inexistente)\b/i.test(why);

/** WhatsApp layout: bold title, then each front as an emoji + bold heading with bullets, a blank line between. */
export function raioXText(i: number, name: string, sections: [emoji: string, title: string, bullets: string[]][]): string {
	return [`*${i + 1}. ${name}*`, ...sections.map(([e, t, items]) => [`${e} *${t}*`, ...items.map((x) => `- ${x}`)].join("\n"))].join("\n\n");
}

const PROMPT = `Você faz o raio-x de um comércio de bairro para o herói, a pessoa que vai ajudar esse negócio com IA.
Recebe fatos coletados (site, Instagram, nota e avaliações do Google), algumas fotos do negócio no Google e, quando houver, imagens do Instagram (as últimas, descritas em instagram.imagens nos fatos).

Responda em JSON, nada antes nem depois:
{"identidade": [...], "site": [...], "site_problemas": [...], "avaliacoes": [...], "oportunidade": {"vertente": "...", "porque": "..."}}

Cada lista tem de 1 a 3 tópicos curtos (até 10 palavras cada), sem ponto final:
- identidade: o que as fotos mostram de logo, letreiro, fachada, cores e embalagem. Concreto. Com imagens do Instagram, diga se a foto de perfil é um logo e se ela e os posts mantêm o letreiro e as cores da loja (ou se são genéricos, borrados, cada um de um jeito). Sem fotos, diga isso.
- site: o fato do site, sem contradizer os fatos (ex.: "não tem site", "só telefone e horário no Google").
- site_problemas: só quando houver site.critica nos fatos (o site atual lido por nós, com o print dele no celular como última imagem): exatamente 3 problemas concretos que o cliente encontra nesse site, do mais grave pro menos, até 12 palavras cada. Use o texto da página, o print e o checklist (não contradiga o checklist: se ele diz que tem WhatsApp, não diga que falta). Exemplos do tom: "cardápio só em PDF, ruim de ler no celular", "letra miúda e cinza sobre fundo branco", "o primeiro botão leva pro Facebook". Sem site.critica, devolva [].
- avaliacoes: primeiro "nota (quantidade avaliações)", depois "elogiam: ..." e "reclamam: ..." (das avaliações dadas; omita o que não houver).
- oportunidade: a vertente é SEMPRE "Site" (é o que o herói entrega: a gente não faz posts nem logo). "porque" em até 15 palavras: o que o site resolve pra ESTE negócio, com os fatos (sem site; site fraco, com a nota; Instagram parado ou inexistente, e o site mostra fotos, horário e WhatsApp mesmo assim; muitas avaliações e nenhuma página oficial). Site próprio com nota 8 ou mais (ou com HTTPS, celular e WhatsApp): "porque" diz que já tem um site bom e o ganho é menor. Com instagram null, não diga que o negócio tem Instagram nem que clientes chegam por ele. O "porque" só cita fatos dados.

Regras: só use os fatos e o que está visível nas fotos. Não invente nomes, números, posts nem reclamações. Português do Brasil, direto, decimais com vírgula (4,6).`;



const jsonOf = (raw: string): any => {
	try {
		return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
	} catch {
		return undefined;
	}
};

/** The model's JSON → the WhatsApp layout. Undefined when it's not the expected shape. `check`: 🌐 is ours (score + problems). */
export function fromModel(i: number, name: string, raw: string, instagram?: Instagram, check?: SiteCheck, site?: Site): string | undefined {
	try {
		const j = jsonOf(raw);
		if (!j) return;
		const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().replace(/\.$/, "")) : []);
		const sections: [string, string, string[]][] = [
			["🎨", "Identidade visual", list(j.identidade)],
			["🌐", "Site", check ? siteBullets({ kind: "own" }, check) : list(j.site)],
			["📸", "Instagram", instagramBullets(instagram)], // ours: the model doesn't get to rephrase where it came from
			["⭐", "Avaliações", list(j.avaliacoes)],
		];
		let v = "Site"; // always: whatever the model says, the pitch is what we make
		if (sections.some(([, , xs]) => !xs.length) || !j.oportunidade) return;
		let why = typeof j.oportunidade.porque === "string" ? j.oportunidade.porque.trim().replace(/\.$/, "") : "";
		// The opportunity cites only what the card shows: a good own site isn't a Site pitch, no Instagram isn't "chegam pelo Instagram".
		if (goodSite(site, check)) [v, why] = notSite(instagram, false, site, check);
		else if (!instagram && claimsInstagram(why)) [v, why] = notSite(undefined, false, site, check);
		return raioXText(i, name, [...sections, ["👉", "Oportunidade", [why ? `*${v}*: ${why}` : `*${v}*`]]]);
	} catch {
		return;
	}
}

/** One business. Never throws: falls back to the plain version. */
export async function raioX(env: Env, b: Business, i: number): Promise<string> {
	return (await raioXWithInstagram(env, b, i)).text;
}

export interface RaioX {
	text: string;
	instagram?: Instagram;
	/** The current site's critique (own sites, with FIRECRAWL_API_KEY): saved with the brand for the proposal. */
	siteCheck?: SiteCheck;
	/** What the current site says (text, photos, WhatsApp): saved with the brand, the new site reuses it. */
	siteContent?: SiteContent;
}

/** The raio-x, the Instagram it read (for src/brand.ts: the site uses the same logo, colors and posts) and the site critique. */
export async function raioXWithInstagram(env: Env, b: Business, i: number): Promise<RaioX> {
	// No site to read the handle from → the web search starts right away, alongside.
	const early = b.website ? undefined : findInstagram(env, b);
	// An own site is read by Firecrawl alongside the Instagram path (it's the slow one: ≤14s).
	const scraping: Promise<Scrape | undefined> = classify(b.website).kind === "own" ? scrapeSite(env, b.website!) : Promise.resolve(undefined);
	const { site, instagram: onSite } = await checkSite(b.website);
	const found = onSite ?? (await (early ?? findInstagram(env, b)));
	const shooting = scraping.then((s) => (s?.screenshot ? dataUrl(s.screenshot) : undefined)); // the print, downloaded as it lands
	const [profile, scrape, print] = await Promise.all([found ? instagramProfile(env, found) : undefined, scraping, shooting]);
	const instagram: Instagram | undefined = found ? { handle: found, via: onSite ? "site" : "busca", ...profile } : undefined;
	const check: SiteCheck | undefined = scrape && { ...scoreSite(scrape), at: Date.now() };
	const content = scrape && check && siteContent(scrape, check);
	if (!env.OPENROUTER_API_KEY) return { text: plainRaioX(b, i, site, instagram, false, check), instagram, siteCheck: check, siteContent: content };
	const shot = check?.checks.online ? print : undefined;

	const igImages = [instagram?.photo, ...(instagram?.postImages ?? [])].filter((u): u is string => !!u);
	const facts = {
		numero: i + 1,
		nome: b.name,
		categoria: b.category,
		distancia_m: b.distanceM,
		site: {
			resumo: siteLine(site),
			...site,
			...(check &&
				scrape && {
					critica: {
						nota: check.score,
						checklist: check.checks,
						problemas_do_checklist: check.problems,
						titulo: scrape.title ?? null,
						descricao: scrape.description ?? null,
						print_no_celular: shot ? "a última imagem" : null,
						texto_da_pagina: pageExcerpt(scrape),
					},
				}),
		},
		instagram: instagram
			? {
					perfil: `@${instagram.handle}`,
					origem: instagram.via === "site" ? "site do negócio" : "busca na web",
					seguidores: instagram.followers ?? null,
					posts: instagram.posts ?? null,
					perfil_fechado: instagram.private ?? false,
					dias_desde_o_ultimo_post: instagram.lastPostDays ?? null,
					posts_ultimos_30_dias: instagram.postsLast30d ?? null,
					imagens: igImages.length ? `as ${igImages.length} últimas imagens: ${[instagram.photo && "foto de perfil", ...(instagram.postImages ?? []).map((_, k) => `capa do ${k + 1}º post mais recente`)].filter(Boolean).join(", ")}` : null,
				}
			: null,
		fotos_no_google: b.photoCount ?? 0,
		fotos_postadas_pelo_dono: b.ownerPhotos ?? 0,
		nota: b.rating ?? null,
		avaliacoes: b.reviews ?? 0,
		avaliacoes_em_destaque: (b.reviewSamples ?? []).map((r) => ({ nota: r.rating, quando: r.when, texto: r.text.slice(0, 500) })),
		telefone_no_google: !!b.phone,
		horario_no_google: !!b.hasHours,
	};
	const messages: ChatMessage[] = [
		{ role: "system", content: PROMPT },
		{
			role: "user",
			content: [
				{ type: "text", text: JSON.stringify(facts) },
				...[...(b.photos ?? []).slice(0, 3), ...igImages, ...(shot ? [shot] : [])].map((url) => ({ type: "image_url" as const, image_url: { url } })),
			],
		},
	];
	try {
		const text = await complete(env, messages, { maxTokens: 2_000, timeoutMs: 15_000 }); // thinking counts against max_tokens
		const siteCheck = check && text ? withProblems(check, jsonOf(text)?.site_problemas) : check;
		const out = text && fromModel(i, b.name, text, instagram, siteCheck, site);
		if (out) return { text: out, instagram, siteCheck, siteContent: content };
		console.warn("raio-x off format", { name: b.name, text: text?.slice(0, 300) });
	} catch (err) {
		console.error("raio-x model failed", { name: b.name, err: String(err) });
	}
	return { text: plainRaioX(b, i, site, instagram, false, check), instagram, siteCheck: check, siteContent: content };
}
