// Raio-x of one nearby business across the 4 fronts: visual identity (Google
// photos, read by the model), website (classified + fetched), Instagram (handle
// only: from the site link or page, else a web search) and Google reviews (up to 5 samples).
// Facts are gathered in code; the model only writes the bullets (JSON), the layout is ours.

import type { Env } from "./db.ts";
import { type ChatMessage, complete } from "./llm.ts";
import type { Business } from "./places.ts";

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
export interface Instagram {
	handle: string;
	via: "site" | "busca";
}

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

const instagramBullets = (ig?: Instagram) =>
	!ig ? ["não encontrado"] : ig.via === "site" ? [`@${ig.handle}`, "link no site do negócio"] : [`@${ig.handle}`, "achado na busca na web, vale conferir"];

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
			if (!site.ok) return `site próprio (${site.host}) fora do ar`;
			const gaps = [!site.https && "sem HTTPS", !site.mobile && "não adaptado ao celular", !site.whatsapp && "sem botão de WhatsApp"].filter(Boolean);
			return `site próprio (${site.host})${gaps.length ? `, ${gaps.join(", ")}` : ""}`;
		}
	}
}

/** The raio-x from facts alone: used without OPENROUTER_API_KEY and when the model fails. */
export function plainRaioX(b: Business, i: number, site: Site, instagram?: Instagram): string {
	const photos = b.photoCount
		? [`${b.photoCount} fotos no Google`, b.ownerPhotos ? `${b.ownerPhotos} ${b.ownerPhotos > 1 ? "postadas" : "postada"} pelo próprio negócio` : "todas de clientes"]
		: ["sem fotos no Google"];
	const bad = complaints(b);
	const reviews = b.rating
		? [
				`${b.rating.toFixed(1).replace(".", ",")} (${b.reviews ?? 0} avaliações)`,
				...(bad.length ? [`${bad.length} reclamação${bad.length > 1 ? "ões" : ""} entre as avaliações em destaque`] : []),
			]
		: ["sem avaliações no Google"];
	const pick =
		site.kind === "none" || site.kind === "social"
			? ["Site", "endereço, horário, fotos e WhatsApp num lugar só"]
			: bad.length
				? ["Sistema interno", "resolver o que os clientes reclamam"]
				: !instagram
					? ["Posts", "o negócio não aparece no Instagram"]
					: ["Identidade visual", "padronizar logo e cores"];
	return raioXText(i, b.name, [
		["🎨", "Identidade visual", photos],
		["🌐", "Site", siteLine(site).split(", ")],
		["📸", "Instagram", instagramBullets(instagram)],
		["⭐", "Avaliações", reviews],
		["👉", "Oportunidade", [`*${pick[0]}*: ${pick[1]}`]],
	]);
}

/** WhatsApp layout: bold title, then each front as an emoji + bold heading with bullets, a blank line between. */
export function raioXText(i: number, name: string, sections: [emoji: string, title: string, bullets: string[]][]): string {
	return [`*${i + 1}. ${name}*`, ...sections.map(([e, t, items]) => [`${e} *${t}*`, ...items.map((x) => `- ${x}`)].join("\n"))].join("\n\n");
}

const PROMPT = `Você faz o raio-x de um comércio de bairro para o herói, a pessoa que vai ajudar esse negócio com IA.
Recebe fatos coletados (site, Instagram, nota e avaliações do Google) e algumas fotos do negócio no Google.

Responda em JSON, nada antes nem depois:
{"identidade": [...], "site": [...], "avaliacoes": [...], "oportunidade": {"vertente": "...", "porque": "..."}}

Cada lista tem de 1 a 3 tópicos curtos (até 10 palavras cada), sem ponto final:
- identidade: o que as fotos mostram de logo, letreiro, fachada, cores e embalagem. Concreto. Sem fotos, diga isso.
- site: o fato do site, sem contradizer os fatos (ex.: "não tem site", "só telefone e horário no Google").
- avaliacoes: primeiro "nota (quantidade avaliações)", depois "elogiam: ..." e "reclamam: ..." (das avaliações dadas; omita o que não houver).
- oportunidade: a vertente é UMA de "Identidade visual", "Site", "Posts", "Sistema interno", a de caso mais forte; "porque" em até 15 palavras. O Instagram está nos fatos (perfil e origem; não sabemos a frequência de posts): sem perfil, Posts é um caso forte.

Regras: só use os fatos e o que está visível nas fotos. Não invente nomes, números, posts nem reclamações. Português do Brasil, direto, decimais com vírgula (4,6).`;

const VERTENTES = ["Identidade visual", "Site", "Posts", "Sistema interno"];

/** The model's JSON → the WhatsApp layout. Undefined when it's not the expected shape. */
export function fromModel(i: number, name: string, raw: string, instagram?: Instagram): string | undefined {
	try {
		const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
		const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().replace(/\.$/, "")) : []);
		const sections: [string, string, string[]][] = [
			["🎨", "Identidade visual", list(j.identidade)],
			["🌐", "Site", list(j.site)],
			["📸", "Instagram", instagramBullets(instagram)], // ours: the model doesn't get to rephrase where it came from
			["⭐", "Avaliações", list(j.avaliacoes)],
		];
		const v = j.oportunidade?.vertente;
		if (sections.some(([, , xs]) => !xs.length) || !VERTENTES.includes(v)) return;
		const why = typeof j.oportunidade.porque === "string" ? j.oportunidade.porque.trim().replace(/\.$/, "") : "";
		return raioXText(i, name, [...sections, ["👉", "Oportunidade", [why ? `*${v}*: ${why}` : `*${v}*`]]]);
	} catch {
		return;
	}
}

/** One business. Never throws: falls back to the plain version. */
export async function raioX(env: Env, b: Business, i: number): Promise<string> {
	// No site to read the handle from → the web search starts right away, alongside.
	const early = b.website ? undefined : findInstagram(env, b);
	const { site, instagram: onSite } = await checkSite(b.website);
	const found = onSite ?? (await (early ?? findInstagram(env, b)));
	const instagram: Instagram | undefined = found ? { handle: found, via: onSite ? "site" : "busca" } : undefined;
	if (!env.OPENROUTER_API_KEY) return plainRaioX(b, i, site, instagram);

	const facts = {
		numero: i + 1,
		nome: b.name,
		categoria: b.category,
		distancia_m: b.distanceM,
		site: { resumo: siteLine(site), ...site },
		instagram: instagram ? { perfil: `@${instagram.handle}`, origem: instagram.via === "site" ? "site do negócio" : "busca na web" } : null,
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
				...(b.photos ?? []).slice(0, 3).map((url) => ({ type: "image_url" as const, image_url: { url } })),
			],
		},
	];
	try {
		const text = await complete(env, messages, { maxTokens: 2_000, timeoutMs: 15_000 }); // thinking counts against max_tokens
		const out = text && fromModel(i, b.name, text, instagram);
		if (out) return out;
		console.warn("raio-x off format", { name: b.name, text: text?.slice(0, 300) });
	} catch (err) {
		console.error("raio-x model failed", { name: b.name, err: String(err) });
	}
	return plainRaioX(b, i, site, instagram);
}
