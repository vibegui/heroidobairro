// Business → deco page JSON → static HTML in R2. ONE model call picks sections + variants, writes the
// copy and picks theme tokens; every fact (phone, address, hours, photos, rating, quotes) comes from the
// data, never from the model.
import { grant, spend } from "../credits.ts";
import type { Env } from "../db.ts";
import type { Business } from "../places.ts";
import { DEFAULT_MODEL } from "../llm.ts";
import { BODY_FONTS, HEADING_FONTS, normalizeTheme, type Page, renderPage, SPACING, type Theme } from "./render.ts";

/** What we know about the place. A places.ts Business fits; the rest is optional extra data. */
export interface SiteInput extends Omit<Business, "distanceM"> {
	distanceM?: number;
	neighborhood?: string;
	address?: string;
	phone?: string;
	whatsapp?: string;
	instagram?: string;
	/** `{days, time}` or Google's "segunda-feira: 07:00–20:00" strings. */
	hours?: ({ days: string; time: string } | string)[];
	photos?: string[];
	/** Real review quotes only. */
	quotes?: { text: string; author?: string }[];
	/** Free text from the hero or the owner: what they sell, prices, story. */
	info?: string;
}

const NAMES = ["Header", "Hero", "Services", "About", "Gallery", "Reviews", "LocationHours", "Cta", "Footer", "Custom"] as const;
type Name = (typeof NAMES)[number];
const type = (n: Name) => `site/sections/${n}.tsx`;
const nameOf = (t: unknown) => NAMES.find((n) => type(n) === t);

// ---- schema of what the model may write (copy only), shown in the prompt and enforced on the output.
type Schema =
	| { type: "string"; enum?: readonly string[]; max?: number }
	| { type: "number" }
	| { type: "boolean" }
	| { type: "array"; items: Schema }
	| { type: "object"; properties: Record<string, Schema>; required?: string[] };
const str: Schema = { type: "string" };
const long: Schema = { type: "string", max: 12_000 };
const variant = (...v: string[]): Schema => ({ type: "string", enum: v });
const obj = (properties: Record<string, Schema>, required?: string[]): Schema => ({ type: "object", properties, required });
const arr = (items: Schema): Schema => ({ type: "array", items });

// Variants mirror each section's `variant` prop (separate enum per file keeps one block per type,
// so switching layout in the Site Editor keeps the content).
const COPY: Record<Name, Schema> = {
	Header: obj({ variant: variant("simple", "centered", "bar"), ctaLabel: str }),
	Hero: obj({ variant: variant("photo", "split", "centered", "minimal", "card"), eyebrow: str, title: str, subtitle: str, ctaLabel: str }, ["title"]),
	Services: obj(
		{ variant: variant("cards", "list", "icons", "menu"), eyebrow: str, title: str, items: arr(obj({ title: str, description: str, price: str, icon: str }, ["title"])) },
		["items"],
	),
	About: obj({ variant: variant("split", "centered", "highlights"), eyebrow: str, title: str, text: str, highlights: arr(str) }, ["text"]),
	Gallery: obj({ variant: variant("mosaic", "grid", "strip"), title: str }),
	Reviews: obj({ variant: variant("cards", "spotlight", "score"), title: str }),
	LocationHours: obj({ variant: variant("map", "cards", "banner"), title: str }),
	Cta: obj({ variant: variant("band", "card", "split"), title: str, text: str, ctaLabel: str }, ["title"]),
	Footer: obj({ variant: variant("dark", "light", "brand"), tagline: str }),
	Custom: obj({ html: long, css: long }, ["html"]),
};

/** Drop unknown keys and wrong types; undefined when a required field is missing. */
function clean(v: unknown, s: Schema): unknown {
	if (s.type === "string") {
		if (typeof v !== "string" || !v.trim() || (s.enum && !s.enum.includes(v))) return undefined;
		return v.trim().slice(0, s.max ?? 600);
	}
	if (s.type === "number") return typeof v === "number" && Number.isFinite(v) ? v : undefined;
	if (s.type === "boolean") return typeof v === "boolean" ? v : undefined;
	if (s.type === "array") {
		const out = Array.isArray(v) ? v.slice(0, 8).map((x) => clean(x, s.items)).filter((x) => x !== undefined) : [];
		return out.length ? out : undefined;
	}
	if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
	const out: Record<string, unknown> = {};
	for (const [k, ks] of Object.entries(s.properties)) {
		const x = clean((v as any)[k], ks);
		if (x !== undefined) out[k] = x;
	}
	return s.required?.some((k) => out[k] === undefined) ? undefined : out;
}

// ---- facts: straight from the input, per section. A section whose facts are missing is dropped.
type Facts = ReturnType<typeof facts>;
function facts(b: SiteInput) {
	const https = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);
	const photos = [...new Set([b.photoUrl, ...(b.photos ?? [])].map(https).filter((u): u is string => !!u))];
	const mobile = b.phone && /^(55)?\d{2}9\d{8}$/.test(b.phone.replace(/\D/g, "")) ? b.phone : undefined;
	const hours = (b.hours ?? [])
		.map((h) => {
			if (typeof h !== "string") return h.days && h.time ? { days: h.days, time: h.time } : undefined;
			const i = h.indexOf(": ");
			return i > 0 ? { days: cap(h.slice(0, i)), time: h.slice(i + 2) } : undefined;
		})
		.filter((h): h is { days: string; time: string } => !!h);
	return {
		name: b.name.trim(),
		category: b.category,
		neighborhood: b.neighborhood,
		address: b.address?.trim() || undefined,
		phone: b.phone?.trim() || undefined,
		whatsapp: b.whatsapp?.trim() || mobile,
		instagram: b.instagram?.trim() || undefined,
		mapsUrl: https(b.mapsUrl),
		rating: b.rating,
		reviews: b.reviews,
		hours: hours.length ? hours : undefined,
		photos,
		quotes: b.quotes?.filter((q) => q?.text?.trim()).slice(0, 6),
	};
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const FACTS: Record<Name, (f: Facts) => Record<string, unknown> | null> = {
	Header: (f) => ({ name: f.name, whatsapp: f.whatsapp, phone: f.phone }),
	Hero: (f) => ({ name: f.name, photo: f.photos[0], whatsapp: f.whatsapp, phone: f.phone, mapsUrl: f.mapsUrl, rating: f.rating, reviews: f.reviews, address: f.address, hours: f.hours }),
	Services: () => ({}),
	About: (f) => ({ photo: f.photos[1] }),
	Gallery: (f) => (f.photos.length >= 5 ? { photos: f.photos.slice(2, 8).map((src) => ({ src, alt: f.name })) } : null),
	Reviews: (f) => (f.rating || f.quotes?.length ? { rating: f.rating, reviews: f.reviews, mapsUrl: f.mapsUrl, quotes: f.quotes } : null),
	LocationHours: (f) =>
		f.address || f.hours || f.phone || f.mapsUrl
			? { address: f.address, mapsUrl: f.mapsUrl, hours: f.hours, phone: f.phone, whatsapp: f.whatsapp }
			: null,
	Cta: (f) => (f.whatsapp || f.phone || f.mapsUrl ? { name: f.name, whatsapp: f.whatsapp, phone: f.phone, mapsUrl: f.mapsUrl } : null),
	Footer: (f) => ({ name: f.name, address: f.address, phone: f.phone, whatsapp: f.whatsapp, instagram: f.instagram, preview: true }),
	Custom: () => ({}),
};

type Block = Page["sections"][number];
type Draft = { theme?: unknown; seo?: { title?: unknown; description?: unknown }; sections?: unknown };

/**
 * Model draft (or template) + facts → a valid preview page. Keeps the draft's order and variants;
 * drops unknown sections/props and sections without data; Header first, Hero next, Footer last.
 */
export function assemble(input: SiteInput, draft: Draft): Page {
	const f = facts(input);
	const raw: any[] = Array.isArray(draft.sections) ? draft.sections.filter((x) => x && typeof x === "object").slice(0, 14) : [];
	const build = (n: Name, from: any = {}): Block | null => {
		const fact = FACTS[n](f);
		if (!fact) return null;
		let copy = clean(from, COPY[n]) as Record<string, any> | undefined;
		if (n === "Services" && copy) copy.items = copy.items.map((s: any) => (s.price && !priceInData(s.price, input) ? { ...s, price: undefined } : s));
		if (!copy && n === "Hero") copy = { title: f.name, ...(clean(from, obj({ variant: (COPY.Hero as any).properties.variant })) as object) };
		if (!copy) return null; // Services/About/Cta/Custom without content
		if (!f.whatsapp) delete copy.ctaLabel; // button labels are written for WhatsApp
		const props = Object.fromEntries(Object.entries({ ...copy, ...fact }).filter(([, v]) => v !== undefined && v !== null));
		return { __resolveType: type(n), ...props };
	};
	const first = (n: Name) => raw.find((s) => s.__resolveType === type(n));

	const body: Block[] = [];
	const seen = new Set<Name>();
	let customs = 0;
	for (const s of raw) {
		const n = nameOf(s.__resolveType);
		if (!n || n === "Header" || n === "Footer") continue;
		if (n !== "Cta" && n !== "Custom" && seen.has(n)) continue; // one of each, except CTAs/Custom
		if (n === "Custom" && ++customs > 2) continue;
		const block = build(n, s);
		if (block) body.push(block);
		seen.add(n);
	}
	const heroAt = body.findIndex((b) => b.__resolveType === type("Hero"));
	const hero = heroAt >= 0 ? body.splice(heroAt, 1)[0]! : build("Hero")!;
	const sections = [build("Header", first("Header"))!, hero, ...body, build("Footer", first("Footer"))!];

	const seo = draft.seo ?? {};
	return {
		name: f.name,
		__resolveType: "website/pages/Page.tsx",
		path: "/",
		seo: {
			__resolveType: "website/sections/Seo/SeoV2.tsx",
			title: (typeof seo.title === "string" && seo.title.trim().slice(0, 70)) || [f.name, f.category].filter(Boolean).join(" · "),
			description:
				(typeof seo.description === "string" && seo.description.trim().slice(0, 160)) ||
				(hero.subtitle as string | undefined) ||
				`${f.name}${f.neighborhood ? ` em ${f.neighborhood}` : ""}.`,
			...(f.photos[0] && { image: f.photos[0] }),
			noIndexing: true,
		},
		theme: normalizeTheme(draft.theme),
		sections,
	};
}

/** A price stays only if its number is in the free-text info we were given. */
const priceInData = (price: string, b: SiteInput) => {
	const n = price.match(/\d+(?:[.,]\d+)?/)?.[0];
	return !!n && !!b.info?.includes(n);
};

// ---- offline template: no key, or the model failed. Each kind is a distinct combo of variants.
type Kind = {
	re: RegExp;
	theme: Theme;
	v: Partial<Record<Name, string>>;
	title: (n: string) => string;
	services: { title: string; description: string; icon: string }[];
	about: string;
	highlights: string[];
	cta: string;
};
const t = (x: Omit<Theme, "spacing"> & { spacing?: Theme["spacing"] }): Theme => ({ spacing: "normal", ...x });
const KINDS: Kind[] = [
	{
		re: /padar|caf|confeit|doce|bolo|pão|bakery|lanch|restaur|pizz|açaí|acai|sorvet|bar\b|comida|food|hamburg/i,
		theme: t({ primary: "#8a2e0f", accent: "#f2a93b", background: "#fdf7ef", surface: "#fffdf9", text: "#2a1a10", muted: "#6e5a4b", radius: 18, fontHeading: "Fraunces", fontBody: "Inter" }),
		v: { Header: "simple", Hero: "photo", Services: "menu", About: "split", Gallery: "mosaic", Reviews: "cards", Cta: "band", LocationHours: "map", Footer: "dark" },
		title: () => "O sabor do bairro, todo dia",
		services: [
			{ title: "Feito todo dia", description: "Fresquinho, do jeito que o bairro gosta.", icon: "🥖" },
			{ title: "Pra comer aqui ou levar", description: "Passa aqui ou pede pra viagem.", icon: "☕" },
			{ title: "Encomendas", description: "Fala com a gente e combina.", icon: "🎂" },
		],
		about: "Somos do bairro e atendemos o bairro.\n\nCada cliente que volta é o melhor elogio que a gente recebe.",
		highlights: ["Feito na hora", "Atendimento de bairro"],
		cta: "Bateu a fome? Chama a gente.",
	},
	{
		re: /sal[aã]o|barb|beleza|estética|estetica|manicure|unha|cabel|hair|nail|beauty|spa|massag/i,
		theme: t({ primary: "#6d2350", accent: "#e9a3bd", background: "#fcf6f7", surface: "#ffffff", text: "#24141d", muted: "#6f5964", radius: 26, fontHeading: "Playfair Display", fontBody: "DM Sans", spacing: "airy" }),
		v: { Header: "centered", Hero: "split", Services: "list", About: "centered", Gallery: "strip", Reviews: "spotlight", Cta: "card", LocationHours: "cards", Footer: "brand" },
		title: () => "Seu momento de cuidado, aqui do lado",
		services: [
			{ title: "Cabelo", description: "Corte, cor e tratamento com quem entende.", icon: "✂️" },
			{ title: "Unhas", description: "Mão e pé, com capricho em cada detalhe.", icon: "💅" },
			{ title: "Horário marcado", description: "Fala com a gente e reserva o seu.", icon: "📅" },
		],
		about: "Um espaço de bairro, com atendimento de quem conhece cada cliente pelo nome.",
		highlights: ["Sem pressa", "Atendimento acolhedor", "Pertinho de casa"],
		cta: "Bora marcar seu horário?",
	},
	{
		re: /oficina|mec[aâ]n|auto|car\b|bicicl|moto|pneu|chave|conserto|repair|elétric|eletric|ferrag/i,
		theme: t({ primary: "#1d3a8a", accent: "#f7c518", background: "#f5f6f9", surface: "#ffffff", text: "#101522", muted: "#555d70", radius: 6, fontHeading: "Space Grotesk", fontBody: "Inter", spacing: "compact" }),
		v: { Header: "bar", Hero: "minimal", Services: "icons", About: "highlights", Gallery: "grid", Reviews: "score", Cta: "split", LocationHours: "banner", Footer: "light" },
		title: () => "Resolvido, sem enrolação",
		services: [
			{ title: "Diagnóstico", description: "A gente olha, explica e só faz o que precisa.", icon: "🔍" },
			{ title: "Conserto", description: "Serviço bem feito, com prazo combinado.", icon: "🔧" },
			{ title: "Orçamento sem compromisso", description: "Manda uma foto do problema.", icon: "💬" },
		],
		about: "Serviço honesto, preço justo e a confiança de quem trabalha no bairro.",
		highlights: ["Preço combinado antes", "Explica tudo", "Prazo cumprido", "Gente do bairro"],
		cta: "Barulho estranho? Traz que a gente olha.",
	},
];
const SHOP: Kind = {
	re: /./,
	theme: t({ primary: "#1f6f4a", accent: "#f2b134", background: "#fbf8f2", surface: "#ffffff", text: "#1c1917", muted: "#6b6259", radius: 16, fontHeading: "Bricolage Grotesque", fontBody: "Inter" }),
	v: { Header: "simple", Hero: "card", Services: "cards", About: "split", Gallery: "grid", Reviews: "cards", Cta: "band", LocationHours: "map", Footer: "dark" },
	title: (n) => `${n}, pertinho de você`,
	services: [
		{ title: "Atendimento de perto", description: "Quem atende conhece o bairro e conhece você.", icon: "🤝" },
		{ title: "Variedade", description: "Passa aqui e confere o que chegou.", icon: "🛍️" },
		{ title: "Fala com a gente", description: "Tira a dúvida antes de vir.", icon: "💬" },
	],
	about: "Um comércio de bairro, feito por gente do bairro. Vem conhecer.",
	highlights: ["Gente do bairro"],
	cta: "Passa aqui ou fala com a gente",
};

export function template(input: SiteInput): Page {
	const k = KINDS.find((x) => x.re.test(`${input.category ?? ""} ${input.name}`)) ?? SHOP;
	const where = input.neighborhood ? ` em ${input.neighborhood}` : " no bairro";
	const block = (n: Name, props: Record<string, unknown> = {}) => ({ __resolveType: type(n), variant: k.v[n], ...props });
	return assemble(input, {
		theme: k.theme,
		sections: [
			block("Header"),
			block("Hero", {
				eyebrow: [input.category, input.neighborhood].filter(Boolean).join(" · "),
				title: k.title(input.name),
				subtitle: `${input.name}${where}. ${input.rating && input.rating >= 4.3 ? "Bem avaliado por quem é daqui." : "Vem fazer parte."}`,
			}),
			block("Services", { title: "O que você encontra aqui", items: k.services }),
			block("About", { title: `Conheça ${input.name}`, text: k.about, highlights: k.highlights }),
			block("Gallery"),
			block("Reviews"),
			block("Cta", { title: k.cta }),
			block("LocationHours"),
			block("Footer", { tagline: input.category }),
		],
	});
}

// ---- the model call
const SYSTEM = `Você monta o site de um pequeno negócio de bairro no Brasil a partir de uma biblioteca de seções prontas.
Seu trabalho: escolher seções e variantes, escrever o conteúdo e escolher o tema. Devolva SÓ um objeto JSON, sem markdown:
{"theme":{"primary":"#rrggbb","primaryContrast":"#rrggbb","accent":"#rrggbb","background":"#rrggbb","surface":"#rrggbb","text":"#rrggbb","muted":"#rrggbb","radius":0-28,"fontHeading":"<${HEADING_FONTS.join("|")}>","fontBody":"<${BODY_FONTS.join("|")}>","spacing":"<${Object.keys(SPACING).join("|")}>"},
 "seo":{"title":"até 60 caracteres","description":"até 155 caracteres"},
 "sections":[{"__resolveType":"site/sections/<Nome>.tsx","variant":"…", ...props}]}

Seções, na ordem que você quiser (Header e Footer o sistema põe nas pontas; o Hero vem logo depois do Header). Props que você escreve (JSON Schema):
${JSON.stringify(Object.fromEntries(NAMES.map((n) => [type(n), COPY[n]])))}

Variantes:
- Header: simple (barra fixa) · centered (nome centralizado, clássico) · bar (barra na cor da marca)
- Hero: photo (foto em tela cheia) · split (texto + foto) · card (foto com cartão por cima) · centered (cor da marca, sem foto) · minimal (tipografia grande). photo/split/card só se houver foto.
- Services: cards · list (linhas com preço) · icons (emoji em "icon") · menu (cardápio, ótimo pra comida)
- About: split (texto + foto) · centered (frase de abertura grande) · highlights (texto + destaques em blocos)
- Gallery (precisa de 5+ fotos): mosaic · grid · strip (carrossel)
- Reviews (precisa de nota ou depoimentos): cards · spotlight (um depoimento grande) · score (nota em destaque)
- LocationHours: map · cards · banner (mapa largo)
- Cta (chamada pra ação entre seções, 1 ou 2 no máximo): band · card · split
- Footer: dark · light · brand
- Custom {html, css}: raro (no máximo 1), só quando os dados pedem algo que a biblioteca não tem (ex.: tabela de tamanhos e preços). html sem script, style, iframes, formulários nem atributos on*/style. css aninhado (seletores relativos, sem #id) usando SÓ variáveis: var(--primary) var(--primary-contrast) var(--accent) var(--accent-contrast) var(--bg) var(--surface) var(--text) var(--muted) var(--line) var(--tint) var(--radius) var(--space) var(--font-heading) var(--font-body). Cores literais são removidas.

Telefone, WhatsApp, endereço, horários, fotos, nota e depoimentos o sistema preenche a partir dos dados: NÃO escreva esses campos. Seção sem os dados que precisa é descartada.

Regras de conteúdo:
- Português do Brasil, caloroso e direto, com a cara do bairro. Título do Hero curto (até 7 palavras).
- Services: 3 a 6 itens plausíveis pro tipo de negócio. Preço só se estiver nos dados.
- About: 2 parágrafos curtos (separe com \\n\\n). Nunca invente história, ano de fundação, nomes, prêmios ou números.
- highlights: até 4 frases de 1 a 3 palavras, sem fatos inventados.
- ctaLabel: texto de botão de WhatsApp (curto).
- Tema: combine com o tipo de negócio e com as fotos; background claro e text escuro com bom contraste; primaryContrast legível sobre primary; varie fontes, raio e espaçamento conforme a personalidade (oficina: raio pequeno; salão: raio grande, elegante).
- Escolha variantes que façam a página ter ritmo: alterne fundos claros e coloridos, não repita a mesma variante de Cta.`;

async function draftWithModel(env: Env, input: SiteInput): Promise<Draft> {
	const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
		method: "POST",
		signal: AbortSignal.timeout(40_000),
		headers: {
			authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
			"content-type": "application/json",
			"http-referer": "https://heroidobairro.com.br",
			"x-title": "Heroi do Bairro",
		},
		body: JSON.stringify({
			model: env.OPENROUTER_MODEL || DEFAULT_MODEL,
			max_tokens: 4000,
			reasoning: { effort: "low" },
			messages: [
				{ role: "system", content: SYSTEM },
				{ role: "user", content: `Dados do negócio:\n${JSON.stringify(input, null, 1)}` },
			],
		}),
	});
	if (!res.ok) throw new Error(`openrouter ${res.status}: ${(await res.text()).slice(0, 300)}`);
	const text = ((await res.json()) as any).choices?.[0]?.message?.content ?? "";
	const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
	return JSON.parse(json);
}

/** ONE model call (40s cap); without a key, or if it fails, the offline template. */
export async function generatePage(env: Env, input: SiteInput): Promise<{ page: Page; source: "ai" | "template" }> {
	if (!env.OPENROUTER_API_KEY) return { page: template(input), source: "template" };
	try {
		return { page: assemble(input, await draftWithModel(env, input)), source: "ai" };
	} catch (err) {
		console.error("site generation fell back to template", { name: input.name, err: String(err) });
		return { page: template(input), source: "template" };
	}
}

// ---- storage + publish
export const SITE_DOMAIN = "heroidobairro.com.br";
/** Subdomains that are never a site. */
export const RESERVED = new Set(["www", "app", "api", "admin", "mail", "mcp", "dev"]);

export const slugify = (s: string) =>
	s
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48)
		.replace(/-+$/, "") || "site";

export const siteKey = (slug: string, file: "pages-home.json" | "index.html") => `sites/${slug}/${file}`;

/**
 * Generate, render and store a preview site. Pass `slug` to overwrite an existing one;
 * otherwise a new slug (suffixed when taken). `origin` builds the /s/<slug> preview link.
 */
export async function generateAndPublish(env: Env, input: SiteInput, opts: { slug?: string; origin?: string; contact?: string } = {}) {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	let slug = opts.slug ? slugify(opts.slug) : slugify(input.name);
	if (!opts.slug && (RESERVED.has(slug) || (await env.SITES.head(siteKey(slug, "index.html"))))) {
		slug = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
	}
	// With a contact: 1 credit per generation (throws NoCredits at 0), given back if publishing fails.
	if (opts.contact) await spend(env.DB, opts.contact, slug);
	let page: Page;
	let source: "ai" | "template";
	try {
		({ page, source } = await generatePage(env, input));
		const meta = { customMetadata: { preview: page.seo.noIndexing ? "1" : "0", source } };
		await Promise.all([
			env.SITES.put(siteKey(slug, "pages-home.json"), JSON.stringify(page, null, 2), { httpMetadata: { contentType: "application/json" }, ...meta }),
			env.SITES.put(siteKey(slug, "index.html"), await renderPage(page), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...meta }),
		]);
	} catch (err) {
		if (opts.contact) await grant(env.DB, opts.contact, 1, "refund", slug);
		throw err;
	}
	return {
		slug,
		url: `https://${slug}.${SITE_DOMAIN}`,
		preview_url: `${opts.origin ?? `https://${SITE_DOMAIN}`}/s/${slug}`,
		source,
		sections: page.sections.map((s) => s.__resolveType.replace(/^site\/sections\/|\.tsx$/g, "")),
	};
}
