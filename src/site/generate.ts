// Business → deco page JSON → static HTML in R2. One model call writes the copy; every fact
// (phone, address, hours, photos, rating, reviews) comes from the data, never from the model.
import type { Env } from "../db.ts";
import type { Business } from "../places.ts";
import { DEFAULT_MODEL } from "../reply.ts";
import { DEFAULT_THEME, FONTS, type Page, renderPage, type Theme } from "./render.ts";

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

const ORDER = ["Header", "Hero", "Services", "About", "Gallery", "Reviews", "LocationHours", "Footer"] as const;
type Name = (typeof ORDER)[number];
const type = (n: Name) => `site/sections/${n}.tsx`;

// ---- schema of what the model may write (copy only), shown in the prompt and enforced on the output.
type Schema =
	| { type: "string" }
	| { type: "number" }
	| { type: "boolean" }
	| { type: "array"; items: Schema }
	| { type: "object"; properties: Record<string, Schema>; required?: string[] };
const str: Schema = { type: "string" };
const obj = (properties: Record<string, Schema>, required?: string[]): Schema => ({ type: "object", properties, required });
const arr = (items: Schema): Schema => ({ type: "array", items });

const COPY: Record<Name, Schema> = {
	Header: obj({ ctaLabel: str }),
	Hero: obj({ eyebrow: str, title: str, subtitle: str, ctaLabel: str }, ["title"]), // ctaLabel: WhatsApp button
	Services: obj({ eyebrow: str, title: str, items: arr(obj({ title: str, description: str, price: str }, ["title"])) }, ["items"]),
	About: obj({ eyebrow: str, title: str, text: str, highlights: arr(str) }, ["text"]),
	Gallery: obj({ title: str }),
	Reviews: obj({ title: str }),
	LocationHours: obj({ title: str }),
	Footer: obj({ tagline: str }),
};

/** Drop unknown keys and wrong types; undefined when a required field is missing. */
function clean(v: unknown, s: Schema): unknown {
	if (s.type === "string") return typeof v === "string" && v.trim() ? v.trim().slice(0, 600) : undefined;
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
	Hero: (f) => ({ name: f.name, photo: f.photos[0], whatsapp: f.whatsapp, phone: f.phone, mapsUrl: f.mapsUrl, rating: f.rating, reviews: f.reviews }),
	Services: () => ({}),
	About: (f) => ({ photo: f.photos[1] }),
	Gallery: (f) => (f.photos.length >= 5 ? { photos: f.photos.slice(2, 5).map((src) => ({ src, alt: f.name })) } : null),
	Reviews: (f) => (f.rating || f.quotes?.length ? { rating: f.rating, reviews: f.reviews, mapsUrl: f.mapsUrl, quotes: f.quotes } : null),
	LocationHours: (f) =>
		f.address || f.hours || f.phone || f.mapsUrl
			? { address: f.address, mapsUrl: f.mapsUrl, hours: f.hours, phone: f.phone, whatsapp: f.whatsapp }
			: null,
	Footer: (f) => ({ name: f.name, address: f.address, phone: f.phone, whatsapp: f.whatsapp, instagram: f.instagram, preview: true }),
};

type Draft = { theme?: unknown; seo?: { title?: unknown; description?: unknown }; sections?: unknown };

/** Model draft (or template) + facts → a valid preview page. */
export function assemble(input: SiteInput, draft: Draft): Page {
	const f = facts(input);
	const byType = new Map<string, any>();
	if (Array.isArray(draft.sections)) for (const s of draft.sections) if (s?.__resolveType) byType.set(s.__resolveType, s);

	const sections: Page["sections"] = [];
	for (const n of ORDER) {
		const fact = FACTS[n](f);
		if (!fact) continue;
		let copy = clean(byType.get(type(n)) ?? {}, COPY[n]) as Record<string, any> | undefined;
		if (n === "Services" && copy) copy.items = copy.items.map((s: any) => (s.price && !priceInData(s.price, input) ? { ...s, price: undefined } : s));
		if (!copy && n === "Hero") copy = { title: f.name };
		if (copy && !f.whatsapp) delete copy.ctaLabel; // button labels are written for WhatsApp
		if (!copy) continue; // Services/About without content
		const props = Object.fromEntries(Object.entries({ ...copy, ...fact }).filter(([, v]) => v !== undefined && v !== null));
		sections.push({ __resolveType: type(n), ...props });
	}

	const hero = sections.find((s) => s.__resolveType === type("Hero")) as any;
	const seo = draft.seo ?? {};
	return {
		name: f.name,
		__resolveType: "website/pages/Page.tsx",
		path: "/",
		seo: {
			__resolveType: "website/sections/Seo/SeoV2.tsx",
			title: (typeof seo.title === "string" && seo.title.trim().slice(0, 70)) || [f.name, f.category].filter(Boolean).join(" · "),
			description:
				(typeof seo.description === "string" && seo.description.trim().slice(0, 160)) || hero?.subtitle || `${f.name}${f.neighborhood ? ` em ${f.neighborhood}` : ""}.`,
			...(f.photos[0] && { image: f.photos[0] }),
			noIndexing: true,
		},
		theme: theme(draft.theme),
		sections,
	};
}

/** A price stays only if its number is in the free-text info we were given. */
const priceInData = (price: string, b: SiteInput) => {
	const n = price.match(/\d+(?:[.,]\d+)?/)?.[0];
	return !!n && !!b.info?.includes(n);
};

function theme(t: any): Theme {
	const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
	return {
		primary: hex(t?.primary, DEFAULT_THEME.primary),
		accent: hex(t?.accent, DEFAULT_THEME.accent),
		background: hex(t?.background, DEFAULT_THEME.background),
		font: FONTS.includes(t?.font) ? t.font : DEFAULT_THEME.font,
	};
}

// ---- offline template: no key, or the model failed.
const KINDS: { re: RegExp; theme: Theme; services: { title: string; description: string }[]; about: string; title: (n: string) => string }[] = [
	{
		re: /padar|caf|confeit|doce|bolo|pão|bakery|lanch|restaur|pizz|açaí|acai|sorvet|bar\b|comida|food|hamburg/i,
		theme: { primary: "#9a3412", accent: "#f59e0b", background: "#fdf8f1", font: "Fraunces" },
		services: [
			{ title: "Feito todo dia", description: "Fresquinho, do jeito que o bairro gosta." },
			{ title: "Pra comer aqui ou levar", description: "Passa aqui ou pede pra viagem." },
			{ title: "Encomendas", description: "Chama no WhatsApp e combina com a gente." },
		],
		about: "Somos do bairro e atendemos o bairro. Cada cliente que volta é o melhor elogio que a gente recebe.",
		title: () => "O sabor do bairro, todo dia",
	},
	{
		re: /sal[aã]o|barb|beleza|estética|estetica|manicure|unha|cabel|hair|nail|beauty|spa|massag/i,
		theme: { primary: "#7c2d5b", accent: "#f4a6c1", background: "#fcf7f8", font: "Playfair Display" },
		services: [
			{ title: "Cabelo", description: "Corte, cor e tratamento com quem entende." },
			{ title: "Cuidados", description: "Aquele tempo pra você, sem pressa." },
			{ title: "Horário marcado", description: "Fala com a gente e reserva o seu." },
		],
		about: "Um espaço de bairro, com atendimento de quem conhece cada cliente pelo nome.",
		title: () => "Seu momento de cuidado, aqui do lado",
	},
	{
		re: /oficina|mec[aâ]n|auto|car|bicicl|moto|pneu|chave|conserto|repair|elétric|eletric|ferrag/i,
		theme: { primary: "#1e3a8a", accent: "#facc15", background: "#f6f7fb", font: "Space Grotesk" },
		services: [
			{ title: "Diagnóstico", description: "A gente olha, explica e só faz o que precisa." },
			{ title: "Conserto", description: "Serviço bem feito, com prazo combinado." },
			{ title: "Orçamento sem compromisso", description: "Chama e manda uma foto do problema." },
		],
		about: "Serviço honesto, preço justo e a confiança de quem trabalha no bairro há tempo.",
		title: () => "Resolvido, sem enrolação",
	},
];
const SHOP = {
	theme: DEFAULT_THEME,
	services: [
		{ title: "Atendimento de perto", description: "Quem atende conhece o bairro e conhece você." },
		{ title: "Variedade", description: "Passa aqui e confere o que chegou." },
		{ title: "Fala com a gente", description: "Tirou a dúvida pelo WhatsApp, já separa pra você." },
	],
	about: "Um comércio de bairro, feito por gente do bairro. Vem conhecer.",
	title: (n: string) => `${n}, pertinho de você`,
};

export function template(input: SiteInput): Page {
	const kind = KINDS.find((k) => k.re.test(`${input.category ?? ""} ${input.name}`)) ?? SHOP;
	const where = input.neighborhood ? ` em ${input.neighborhood}` : " no bairro";
	return assemble(input, {
		theme: kind.theme,
		sections: [
			{ __resolveType: type("Hero"), eyebrow: [input.category, input.neighborhood].filter(Boolean).join(" · "), title: kind.title(input.name), subtitle: `${input.name}${where}. ${input.rating && input.rating >= 4.3 ? "Bem avaliado por quem é daqui." : "Vem fazer parte."}` },
			{ __resolveType: type("Services"), title: "O que você encontra aqui", items: kind.services },
			{ __resolveType: type("About"), title: `Conheça ${input.name}`, text: kind.about },
			{ __resolveType: type("Footer"), tagline: input.category },
		],
	});
}

// ---- the model call
const SYSTEM = `Você escreve o site de um pequeno negócio de bairro no Brasil. Devolva SÓ um objeto JSON, sem markdown:
{"theme":{"primary":"#rrggbb","accent":"#rrggbb","background":"#rrggbb","font":"<uma de ${JSON.stringify(FONTS)}>"},
 "seo":{"title":"até 60 caracteres","description":"até 155 caracteres"},
 "sections":[{"__resolveType":"site/sections/<Nome>.tsx", ...props}]}

Seções e props que você escreve (JSON Schema). Telefone, WhatsApp, endereço, horários, fotos, nota e avaliações o sistema preenche a partir dos dados: NÃO escreva esses campos.
${JSON.stringify(Object.fromEntries(ORDER.map((n) => [type(n), COPY[n]])))}

Regras:
- Português do Brasil, caloroso e direto, com a cara do bairro. Título do Hero curto (até 7 palavras), sem o nome do negócio repetido no subtítulo.
- Services: 3 a 6 itens plausíveis pra esse tipo de negócio. Preço só se estiver nos dados.
- About: 2 parágrafos curtos (separe com \\n\\n). Nunca invente história, ano de fundação, nomes de pessoas, prêmios ou números.
- highlights: até 4 frases de 1 a 3 palavras, sem fatos inventados (ex.: "Feito na hora").
- Cores: combinam com o tipo de negócio; background claro; primary escuro o bastante pra texto branco.
- Não invente telefone, endereço, horário, avaliação nem depoimento.`;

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
			max_tokens: 3000,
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
export async function generateAndPublish(env: Env, input: SiteInput, opts: { slug?: string; origin?: string } = {}) {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	let slug = opts.slug ? slugify(opts.slug) : slugify(input.name);
	if (!opts.slug && (RESERVED.has(slug) || (await env.SITES.head(siteKey(slug, "index.html"))))) {
		slug = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
	}
	const { page, source } = await generatePage(env, input);
	const meta = { customMetadata: { preview: page.seo.noIndexing ? "1" : "0", source } };
	await Promise.all([
		env.SITES.put(siteKey(slug, "pages-home.json"), JSON.stringify(page, null, 2), { httpMetadata: { contentType: "application/json" }, ...meta }),
		env.SITES.put(siteKey(slug, "index.html"), renderPage(page), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...meta }),
	]);
	return {
		slug,
		url: `https://${slug}.${SITE_DOMAIN}`,
		preview_url: `${opts.origin ?? `https://${SITE_DOMAIN}`}/s/${slug}`,
		source,
		sections: page.sections.map((s) => s.__resolveType.replace(/^site\/sections\/|\.tsx$/g, "")),
	};
}
