// Business → deco page JSON → static HTML in R2. ONE model call picks sections + variants, writes the
// copy and picks theme tokens; every fact (phone, address, hours, photos, rating, quotes) comes from the
// data, never from the model.
import { grant, spend } from "../credits.ts";
import type { Env } from "../db.ts";
import type { Business } from "../places.ts";
import { type ChatMessage, complete } from "../llm.ts";
import { grammarFor, layoutOf, PERSONALITIES, PERSONALITY_NAMES, type PersonalityName, QUIET } from "./personality.ts";
import { hexToOklch } from "./color.ts";
import { formatAddress, groupHours, prettyTime } from "./hours.ts";
import { normalizeTheme, type Page, renderPage } from "./render.ts";
import type { SiteContent } from "../sitecheck.ts";
import { trusted } from "./ui.tsx";
import { isSafeText } from "./safe.ts";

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
	quotes?: { text: string; author?: string; date?: string; rating?: number; photo?: string; uri?: string }[];
	/** Free text from the hero or the owner: what they sell, prices, story. */
	info?: string;
	// ---- The shop's own brand (src/brand.ts reads it from the Instagram and the facade).
	/** Brand colors read from the logo/facade/posts, strongest first (#rrggbb). Win over the model's. */
	brandColors?: string[];
	/** The logo is black/white: brandColors[0] is its ink. */
	brandMono?: boolean;
	/** The Instagram profile picture, https (served from R2). Shown in the header only if it is a logo. */
	logoUrl?: string;
	/** Heuristic (few colors, flat background); the model's own yes/no wins when it answers. */
	logoLooksLikeLogo?: boolean;
	/** Newest Instagram posts (https), after Google's photos. */
	instagramPosts?: string[];
	instagramFollowers?: number;
	instagramBio?: string;
	/** The business's current own site (Firecrawl, src/sitecheck.ts): its text is the copy's first source, its photos come after the rest. */
	currentSite?: SiteContent;
}

const NAMES = ["Header", "Hero", "Services", "About", "Gallery", "Reviews", "LocationHours", "Cta", "Marquee", "Stats", "Faq", "Timeline", "Team", "Schedule", "Badges", "Divider", "Footer", "Custom"] as const;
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
	Header: obj({ variant: variant("simple", "centered", "bar", "masthead"), ctaLabel: str }),
	Hero: obj(
		{ variant: variant("photo", "split", "centered", "minimal", "card", "poster", "collage", "type", "board", "ticket", "cover", "map", "frame"), eyebrow: str, title: str, subtitle: str, ctaLabel: str },
		["title"],
	),
	Services: obj(
		{ variant: variant("cards", "list", "icons", "menu", "big", "board", "tags", "columns", "tiles"), title: str, items: arr(obj({ title: str, description: str, price: str }, ["title"])) },
		["items"],
	),
	About: obj({ variant: variant("split", "centered", "highlights"), title: str, text: str, highlights: arr(str) }, ["text"]),
	Gallery: obj({ variant: variant("mosaic", "grid", "strip", "collage", "feed", "film"), title: str }),
	Reviews: obj({ variant: variant("cards", "spotlight", "score", "wall", "carousel", "chat"), title: str }),
	LocationHours: obj({ variant: variant("map", "cards", "banner", "poster", "route"), title: str }),
	Cta: obj({ variant: variant("band", "card", "split", "ticket", "chat"), title: str, text: str, ctaLabel: str }, ["title"]),
	Marquee: obj({ variant: variant("band", "outline", "tape"), items: arr({ type: "string", max: 40 }) }, ["items"]),
	// The sections below carry facts: generate.ts builds or checks every number, name and day (ground()).
	Stats: obj({ variant: variant("strip", "big", "stamps"), title: str }),
	Faq: obj({ variant: variant("accordion", "columns", "chat"), title: str, items: arr(obj({ q: str, a: str }, ["q", "a"])) }),
	Timeline: obj({ variant: variant("line", "steps", "years"), title: str, items: arr(obj({ when: str, title: str, text: str }, ["title"])) }, ["items"]),
	Team: obj({ variant: variant("list", "cards", "signature"), title: str, items: arr(obj({ name: str, role: str, text: str }, ["name"])) }, ["items"]),
	Schedule: obj({ variant: variant("board", "list", "week"), title: str, items: arr(obj({ day: str, title: str, time: str }, ["day", "title"])) }, ["items"]),
	Badges: obj({ variant: variant("row", "stamps", "tags"), items: arr({ type: "string", max: 32 }) }),
	Divider: obj({ variant: variant("wave", "zigzag", "tiles", "dots", "calcadao", "stitch", "ornament") }),
	Footer: obj({ variant: variant("dark", "light", "brand", "big"), tagline: str }),
	Custom: obj({ html: long, css: long }, ["html"]),
};

const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu;

const ARROW_RE = /\s*(?:[\u2190-\u21FF\u27F0-\u27FF\u2900-\u297F\u2B00-\u2BFF]|->|=>)\s*/gu;

/** Strip the tells of generated copy: emoji (they render differently on every phone and read as
 * template), em dashes (a clause break becomes a period, an aside a comma), "~" and arrows. */
export function tidy(v: string): string {
	return v
		.replace(EMOJI_RE, "")
		.replace(ARROW_RE, ", ")
		.replace(/~\s*(?=\d)/g, "cerca de ")
		.replace(/~/g, "")
		.replace(/\s+[—–]\s+([^—–]+?)\s+[—–]\s+/g, ", $1, ")
		.replace(/\s*—\s*$/g, "")
		.replace(/([^\s.!?:,])\s+[—–]\s+(\S)/g, (_, a: string, b: string) => `${a}. ${b.toUpperCase()}`)
		.replace(/\s*—\s*/g, ", ")
		.replace(/[ \t]{2,}/g, " ")
		.replace(/^[,\s]+|[,\s]+$/g, "")
		.replace(/,\s*([.,])/g, "$1");
}

/** Drop unknown keys and wrong types; undefined when a required field is missing. */
function clean(v: unknown, s: Schema): unknown {
	if (s.type === "string") {
		if (typeof v !== "string" || (s.enum && !s.enum.includes(v))) return undefined;
		const t = s.enum || s === long ? v.trim() : tidy(v);
		return t ? t.slice(0, s.max ?? 600) : undefined;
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
	const https = (u?: string) => (u && ownImage(u) ? u : undefined);
	const photos = [...new Set([b.photoUrl, ...(b.photos ?? []), ...(b.instagramPosts ?? []), ...(b.currentSite?.photos ?? [])].map(https).filter((u): u is string => !!u))];
	const mobile = b.phone && /^(55)?\d{2}9\d{8}$/.test(b.phone.replace(/\D/g, "")) ? b.phone : undefined;
	const hours = (b.hours ?? [])
		.map((h) => {
			if (typeof h !== "string") return h.days && h.time ? { days: h.days, time: h.time } : undefined;
			const i = h.indexOf(": ");
			return i > 0 ? { days: cap(h.slice(0, i)), time: h.slice(i + 2) } : undefined;
		})
		.filter((h): h is { days: string; time: string } => !!h);
	const grouped = groupHours(hours);
	return {
		name: b.name.trim(),
		category: b.category,
		neighborhood: b.neighborhood,
		address: formatAddress(b.address),
		phone: b.phone?.trim() || undefined,
		whatsapp: b.whatsapp?.trim() || mobile,
		instagram: b.instagram?.trim() || undefined,
		mapsUrl: https(b.mapsUrl),
		rating: b.rating,
		reviews: b.reviews,
		hours: grouped.length ? grouped : undefined,
		photos,
		quotes: b.quotes?.filter((q) => q?.text?.trim() && isSafeText(q.text) && isSafeText(q.author)).slice(0, 6),
		logo: undefined as string | undefined,
		followers: b.instagramFollowers,
		// Google's per-day lines (7 of them): how many days it opens. Fewer lines: unknown.
		openDays: hours.length === 7 ? hours.filter((h) => !/fechad/i.test(h.time)).length : undefined,
		h24: hours.some((h) => /24\s*h|24 horas/i.test(h.time)),
	};
}

// ---- grounding: the fact-carrying sections (Stats, Faq, Timeline, Team, Schedule, Badges) never say
// anything the data doesn't. Numbers must appear in the data; names, days and events in the owner's words.
const fmt1 = (n: number) => n.toFixed(1).replace(".", ",");
const deaccent = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** The owner's own words: what they told the hero, their old site, their Instagram bio. */
const ownWords = (b: SiteInput) => [b.info, b.currentSite?.text, b.instagramBio].filter(Boolean).join("\n");
/** Own words + the review quotes (customers name the staff and the karaokê night). */
const saidAbout = (b: SiteInput) => [ownWords(b), ...(b.quotes ?? []).map((q) => q.text)].join("\n");
/** Every number in `t` appears in `src` (as written, or with the other decimal mark). */
const numbersIn = (t: string, src: string) => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).every((n) => src.includes(n) || src.includes(n.replace(",", ".")) || src.includes(n.replace(".", ",")));
/** A word of 4+ letters of `t` appears in `src` (accents and case ignored). */
const sharesWord = (t: string, src: string) => {
	const s = deaccent(src);
	return deaccent(t).split(/[^a-z0-9]+/).some((w) => w.length >= 4 && s.includes(w));
};

/** Q&A written from the facts only: hours, Sunday, address, contact, Instagram. */
function faqFromFacts(f: Facts): { q: string; a: string }[] {
	const out: { q: string; a: string }[] = [];
	if (f.hours?.length) {
		out.push({ q: "Qual é o horário?", a: `${f.hours.map((h) => `${h.days}: ${prettyTime(h.time)}`).join(". ")}.` });
		const sun = f.hours.find((h) => /dom|todos os dias/i.test(h.days));
		if (sun) out.push({ q: "Abre no domingo?", a: /fechad/i.test(sun.time) ? "Não, domingo fica fechado." : `Abre, ${prettyTime(sun.time).replace(/^(\d)/, "das $1")}.` });
	}
	if (f.address) out.push({ q: "Onde fica?", a: `${f.address}.` });
	if (f.whatsapp) out.push({ q: "Dá pra falar pelo WhatsApp?", a: `Dá, no ${f.whatsapp}.${f.phone && f.phone !== f.whatsapp ? ` Ou ligue no ${f.phone}.` : ""}` });
	else if (f.phone) out.push({ q: "Qual é o telefone?", a: `${f.phone}.` });
	if (f.instagram) out.push({ q: "Tem Instagram?", a: `Tem: @${f.instagram.replace(/^@/, "")}.` });
	return out;
}

/** Seals the data proves: rating, review count, 24 hours, WhatsApp. */
function badgesFromFacts(f: Facts): string[] {
	return [
		trusted(f.rating, f.reviews) ? `Nota ${fmt1(f.rating!)} no Google` : undefined,
		f.reviews && f.reviews >= 100 ? `${f.reviews.toLocaleString("pt-BR")} avaliações` : undefined,
		f.h24 ? "Aberto 24 horas" : undefined,
		f.whatsapp ? "Atende no WhatsApp" : undefined,
	].filter((x): x is string => !!x);
}

/** A fact section's copy checked against the data; undefined = drop the section. */
function ground(n: Name, copy: Record<string, any>, b: SiteInput, f: Facts): Record<string, any> | undefined {
	const own = ownWords(b);
	const said = saidAbout(b);
	const data = [said, JSON.stringify(f.hours ?? []), f.address, f.rating && fmt1(f.rating), f.reviews && String(f.reviews), f.reviews?.toLocaleString("pt-BR")].filter(Boolean).join("\n");
	const items = (copy.items ?? []) as Record<string, string>[];
	const text = (x: Record<string, string>) => Object.values(x).join(" ");
	if (n === "Faq") {
		// The model's questions only from the owner's own words, then the ones the facts answer.
		const mine = own ? items.filter((x) => numbersIn(text(x), own) && sharesWord(x.a, own)).slice(0, 3) : [];
		const all = [...mine, ...faqFromFacts(f).filter((x) => !mine.some((m) => deaccent(m.q) === deaccent(x.q)))].slice(0, 6);
		return all.length >= 2 ? { ...copy, items: all } : undefined;
	}
	if (n === "Badges") {
		const mine = items.map(String).filter((x) => x.split(/\s+/).length <= 4 && numbersIn(x, data));
		const all = [...new Set([...badgesFromFacts(f), ...mine])].slice(0, 5);
		return all.length >= 2 ? { ...copy, items: all } : undefined;
	}
	if (n === "Timeline") {
		// A story needs the owner's words; "steps" (how to order) is copy, but its numbers must be real.
		if (copy.variant !== "steps" && !own) return undefined;
		const kept = items.filter((x) => numbersIn(text(x), copy.variant === "steps" ? data : own));
		return kept.length >= 2 ? { ...copy, items: kept } : undefined;
	}
	if (n === "Team") {
		// Every word of the name (honorifics aside) must be in the data: "Dona Rosa" needs "Rosa", "Dona Maria" can't ride on it.
		const s = deaccent(said);
		const named = (name: string) => {
			const ws = deaccent(name).split(/[^a-z]+/).filter((w) => w.length >= 3 && !/^(seu|dona|dra?|tia|tio|mestre|chef)$/.test(w));
			return ws.length > 0 && ws.every((w) => new RegExp(`\\b${w}\\b`).test(s));
		};
		const kept = items.filter((x) => named(x.name) && numbersIn(text(x), said));
		return kept.length ? { ...copy, items: kept } : undefined;
	}
	if (n === "Schedule") {
		const kept = items.filter((x) => sharesWord(x.day, said) && sharesWord(x.title, said) && numbersIn(text(x), data));
		return kept.length ? { ...copy, items: kept } : undefined;
	}
	return copy;
}

/** The brand's colors (algorithm, src/site/brand.ts) over the model's: primary = strongest, accent = a clearly different hue. */
export function brandTheme(input: SiteInput): { primary?: string; accent?: string } {
	// A black-and-white logo: its dark ink is the brand (a white "ink" is not).
	if (input.brandMono) {
		const ink = input.brandColors?.[0];
		return ink && /^#[0-9a-f]{6}$/i.test(ink) && hexToOklch(ink)[0] < 0.5 ? { primary: ink } : {};
	}
	// Only colors that read as a brand: muddy beiges, grays and near-whites from a photo of the counter
	// (chroma < 0.11, or almost white/black) made sites khaki. Then the model's pick wins.
	const [primary, ...rest] = (input.brandColors ?? []).filter((c) => {
		if (!/^#[0-9a-f]{6}$/i.test(c)) return false;
		const [L, C] = hexToOklch(c);
		return C >= 0.11 && L > 0.2 && L < 0.92;
	});
	if (!primary) return {};
	const [, , H] = hexToOklch(primary);
	const accent = rest.find((c) => {
		const [, , h] = hexToOklch(c);
		return Math.abs(Math.atan2(Math.sin(h - H), Math.cos(h - H))) > 0.6;
	});
	return accent ? { primary, accent } : { primary };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** An image a page may show: https, or one of our own assets (/assets/…, the lab's examples). */
const ownImage = (u: string) => /^https:\/\//.test(u) || /^\/assets\/[\w./-]+$/.test(u);

const FACTS: Record<Name, (f: Facts) => Record<string, unknown> | null> = {
	Header: (f) => ({ name: f.name, logo: f.logo, whatsapp: f.whatsapp, phone: f.phone }),
	Hero: (f) => ({ name: f.name, photo: f.photos[0], photo2: f.photos[2] ?? f.photos[1], whatsapp: f.whatsapp, phone: f.phone, mapsUrl: f.mapsUrl, rating: f.rating, reviews: f.reviews, address: f.address, hours: f.hours }),
	Services: () => ({}),
	About: (f) => ({ photo: f.photos[1] }),
	Gallery: (f) => (f.photos.length >= 5 ? { photos: f.photos.slice(2, 11).map((src) => ({ src, alt: f.name })), instagram: f.instagram } : null),
	Reviews: (f) => (trusted(f.rating, f.reviews) || f.quotes?.length ? { rating: f.rating, reviews: f.reviews, mapsUrl: f.mapsUrl, quotes: f.quotes } : null),
	LocationHours: (f) =>
		f.address || f.hours || f.mapsUrl // a phone alone already lives in the header, the CTA and the bar
			? { address: f.address, mapsUrl: f.mapsUrl, hours: f.hours, phone: f.phone, whatsapp: f.whatsapp }
			: null,
	Marquee: () => ({}),
	Stats: (f) => {
		const items = [
			trusted(f.rating, f.reviews) ? { value: fmt1(f.rating!), label: "nota no Google" } : undefined,
			f.reviews && f.reviews >= 20 ? { value: f.reviews.toLocaleString("pt-BR"), label: "avaliações no Google" } : undefined,
			f.h24 ? { value: "24h", label: "aberto direto" } : f.openDays ? { value: String(f.openDays), label: f.openDays === 1 ? "dia aberto por semana" : "dias abertos por semana" } : undefined,
			f.followers && f.followers >= 300 ? { value: f.followers >= 10_000 ? `${fmt1(f.followers / 1000)} mil` : f.followers.toLocaleString("pt-BR"), label: "seguidores no Instagram" } : undefined,
		].filter((x) => !!x);
		return items.length >= 2 ? { items } : null;
	},
	Faq: () => ({}),
	Timeline: () => ({}),
	Team: () => ({}),
	Schedule: () => ({}),
	Badges: () => ({}),
	Divider: () => ({}),
	Cta: (f) => (f.whatsapp || f.phone || f.mapsUrl ? { name: f.name, whatsapp: f.whatsapp, phone: f.phone, mapsUrl: f.mapsUrl } : null),
	Footer: (f) => ({ name: f.name, address: f.address, phone: f.phone, whatsapp: f.whatsapp, instagram: f.instagram, preview: true }),
	Custom: () => ({}),
};

type Block = Page["sections"][number];
type Draft = {
	theme?: unknown;
	seo?: { title?: unknown; description?: unknown };
	sections?: unknown;
	/** The model's look at the profile picture: is it a logo? */
	logo?: unknown;
};

/**
 * Model draft (or template) + facts → a valid preview page. Keeps the draft's order and variants;
 * drops unknown sections/props and sections without data; Header first, Hero next, Footer last.
 */
export function assemble(input: SiteInput, draft: Draft): Page {
	const f = facts(input);
	const isLogo = typeof draft.logo === "boolean" ? draft.logo : !!input.logoLooksLikeLogo;
	if (isLogo && input.logoUrl && ownImage(input.logoUrl)) f.logo = input.logoUrl;
	const raw: any[] = Array.isArray(draft.sections) ? draft.sections.filter((x) => x && typeof x === "object").slice(0, 14) : [];
	// The direction's layout grammar fills the variants the draft left out.
	const persona = normalizeTheme(draft.theme && typeof draft.theme === "object" ? draft.theme : {}).personality;
	const grammar = persona ? grammarFor(persona, input.name).variants : {};
	const build = (n: Name, from: any = {}): Block | null => {
		const fact = FACTS[n](f);
		if (!fact) return null;
		const v = typeof from?.variant === "string" ? from.variant : grammar[n];
		let copy = clean({ ...from, ...(v && { variant: v }) }, COPY[n]) as Record<string, any> | undefined;
		if (n === "Services" && copy) copy.items = copy.items.map((s: any) => (s.price && !priceInData(s.price, input) ? { ...s, price: undefined } : s));
		if (!copy && n === "Hero") copy = { title: f.name, ...(clean({ variant: v }, obj({ variant: (COPY.Hero as any).properties.variant })) as object) };
		if (copy) copy = ground(n, copy, input, f);
		if (!copy) return null; // Services/About/Cta/Custom without content, or a fact section the data can't back
		if (!f.whatsapp) delete copy.ctaLabel; // button labels are written for WhatsApp
		// Section titles are labels ("Cardápio", "Onde fica"); a sentence falls back to the section default.
		if (n !== "Hero" && n !== "Cta" && typeof copy.title === "string" && copy.title.split(/\s+/).length > 4) delete copy.title;
		const props = Object.fromEntries(Object.entries({ ...copy, ...fact }).filter(([, v]) => v !== undefined && v !== null));
		return { __resolveType: type(n), ...props };
	};
	const first = (n: Name) => raw.find((s) => s.__resolveType === type(n));

	const body: Block[] = [];
	const seen = new Set<Name>();
	let customs = 0;
	let dividers = 0;
	for (const s of raw) {
		const n = nameOf(s.__resolveType);
		if (!n || n === "Header" || n === "Footer") continue;
		if (n !== "Cta" && n !== "Custom" && n !== "Divider" && seen.has(n)) continue; // one of each, except CTAs/Custom/Dividers
		if (n === "Custom" && ++customs > 2) continue;
		if (n === "Divider" && ++dividers > 3) continue;
		const block = build(n, s);
		if (block) body.push(block);
		seen.add(n);
	}
	const heroAt = body.findIndex((b) => b.__resolveType === type("Hero"));
	const hero = heroAt >= 0 ? body.splice(heroAt, 1)[0]! : build("Hero")!;
	// With a photo the first screen leads with it (Valls: "split" read empty): a banner (photo, card), the
	// poster (name huge over the brand color, photo under it) or the collage.
	if (hero.photo && !["card", "poster", "collage", "type", "board", "ticket", "cover", "map", "frame"].includes(hero.variant as string)) hero.variant = "photo";
	if (hero.variant !== "collage") delete hero.photo2;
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
		theme: normalizeTheme({ ...(draft.theme && typeof draft.theme === "object" ? draft.theme : {}), ...brandTheme(input) }),
		sections,
	};
}

/** A price stays only if its number is in the free-text info we were given or on the current site. */
const priceInData = (price: string, b: SiteInput) => {
	const n = price.match(/\d+(?:[.,]\d+)?/)?.[0];
	return !!n && [b.info, b.currentSite?.text].some((t) => t?.includes(n));
};

// ---- offline template: no key, or the model failed. Each kind has a few personalities and color
// pairs; the business name picks one (stable hash), so two padarias don't come out the same.
type Kind = {
	re: RegExp;
	looks: { personality: PersonalityName; primary: string; accent: string }[];
	v: Partial<Record<Name, string>>[];
	title: (n: string, where: string, h24: boolean) => string;
	services: (h24: boolean) => { title: string; description: string }[];
	cta: string;
	ctaLabel: string;
	menu?: boolean; // Services titled "Cardápio" whatever the layout
	aboutTitle?: string;
};
// Variant sets shared by kinds with the same shape of page.
const V_FOOD: Partial<Record<Name, string>>[] = [
	{ Header: "simple", Hero: "photo", Services: "menu", About: "split", Gallery: "grid", Reviews: "score", Cta: "band", LocationHours: "map", Footer: "dark" },
	{ Header: "bar", Hero: "card", Services: "cards", About: "centered", Gallery: "strip", Reviews: "cards", Cta: "split", LocationHours: "banner", Footer: "brand" },
];
const V_SHOP: Partial<Record<Name, string>>[] = [
	{ Header: "simple", Hero: "split", Services: "list", About: "split", Gallery: "grid", Reviews: "cards", Cta: "band", LocationHours: "map", Footer: "dark" },
	{ Header: "centered", Hero: "photo", Services: "menu", About: "centered", Gallery: "grid", Reviews: "spotlight", Cta: "card", LocationHours: "cards", Footer: "light" },
];
const V_TRADE: Partial<Record<Name, string>>[] = [
	{ Header: "bar", Hero: "minimal", Services: "icons", About: "highlights", Gallery: "grid", Reviews: "score", Cta: "split", LocationHours: "banner", Footer: "light" },
	{ Header: "simple", Hero: "centered", Services: "list", About: "highlights", Gallery: "grid", Reviews: "cards", Cta: "band", LocationHours: "cards", Footer: "dark" },
];
const V_CARE: Partial<Record<Name, string>>[] = [
	{ Header: "centered", Hero: "split", Services: "list", About: "centered", Gallery: "strip", Reviews: "spotlight", Cta: "card", LocationHours: "cards", Footer: "light" },
	{ Header: "simple", Hero: "photo", Services: "cards", About: "split", Gallery: "grid", Reviews: "cards", Cta: "band", LocationHours: "map", Footer: "dark" },
];
const list = (...xs: [string, string][]) => xs.map(([title, description]) => ({ title, description }));
// Order matters: the first kind whose regex matches category and name wins.
const KINDS: Kind[] = [
	{
		re: /chave|chaveir|fechadur|locksmith/i,
		looks: [
			{ personality: "moderno", primary: "#1d3a8a", accent: "#f7c518" },
			{ personality: "feira", primary: "#0d0d0d", accent: "#ffd400" },
			{ personality: "cartaz", primary: "#ffd400", accent: "#1636ff" },
		],
		v: V_TRADE,
		title: (_n, _w, h24) => (h24 ? "Chaveiro 24 horas" : "Cópia de chave na hora"),
		services: (h24) =>
			list(
				["Cópia de chaves", "Chave comum e tetra, feita na hora."],
				["Abertura de portas", h24 ? "A gente vai até você a qualquer hora, inclusive de madrugada." : "A gente vai até você e abre sem estragar a porta."],
				["Troca de fechadura", "Fechadura nova instalada no mesmo dia."],
			),
		cta: "Chame pelo WhatsApp e diga onde você está",
		ctaLabel: "Chamar chaveiro",
	},
	{
		re: /oficina|mec[aâ]n|autom|carro|\bcar\b|pneu|borrach|funilar|lanternag/i,
		looks: [
			{ personality: "moderno", primary: "#1f3cff", accent: "#ff5a1f" },
			{ personality: "feira", primary: "#1d3a8a", accent: "#f7c518" },
			{ personality: "moderno", primary: "#0d0d0d", accent: "#ffd400" },
			{ personality: "letreiro", primary: "#1d3a8a", accent: "#f5b700" },
			{ personality: "cartaz", primary: "#ff3d00", accent: "#111111" },
		],
		v: V_TRADE,
		title: () => "Conserto com preço combinado antes",
		services: () =>
			list(
				["Revisão e troca de óleo", "Com hora marcada, enquanto você espera ou volta depois."],
				["Freio, suspensão e motor", "A gente olha e explica o problema antes de mexer."],
				["Pneu e borracharia", "Conserto, troca e calibragem."],
			),
		cta: "Mande uma foto do problema pelo WhatsApp",
		ctaLabel: "Pedir orçamento",
	},
	{
		re: /bicicl|bike|\bmotos?\b|celular|inform[aá]t|eletr[oô]nic|el[eé]tric|assist[eê]ncia|conserto|repair|ferrag/i,
		looks: [
			{ personality: "moderno", primary: "#1f3cff", accent: "#ff5a1f" },
			{ personality: "moderno", primary: "#0d0d0d", accent: "#ffd400" },
			{ personality: "cartaz", primary: "#1636ff", accent: "#ffd400" },
			{ personality: "jornal", primary: "#d0121b", accent: "#ffd400" },
		],
		v: V_TRADE,
		title: () => "Conserto com orçamento antes",
		services: () =>
			list(
				["Orçamento", "Traga o aparelho ou mande uma foto. A gente diz o que tem e quanto fica."],
				["Conserto", "Prazo combinado na hora."],
				["Peças e acessórios", "Pergunte se tem antes de vir."],
			),
		cta: "Mande uma foto pelo WhatsApp e receba o orçamento",
		ctaLabel: "Pedir orçamento",
	},
	{
		re: /cl[ií]nic|consult[oó]r|dentist|odonto|veterin|\bpet\b|pet ?shop|fisioter|psic[oó]l|laborat|[oó]tica|farm[aá]cia|escola|curso|autoescola|pilates|educa/i,
		looks: [
			{ personality: "consultorio", primary: "#0f7a68", accent: "#f0a24b" },
			{ personality: "consultorio", primary: "#2a5bd7", accent: "#f2b134" },
			{ personality: "moderno", primary: "#1f3cff", accent: "#ff5a1f" },
			{ personality: "caderno", primary: "#2f8f6a", accent: "#e4572e" },
		],
		v: V_CARE,
		title: () => "Atendimento com hora marcada",
		services: () => list(["Consulta", "Marque o dia e o horário pelo WhatsApp."], ["Atendimento no balcão", "Pode vir tirar a dúvida pessoalmente."], ["Retorno", "Combine o retorno na saída."]),
		cta: "Marque seu horário pelo WhatsApp",
		ctaLabel: "Agendar horário",
	},
	{
		re: /mercad|supermerc|mercearia|papel|banca|livr|sebo|despach|contab|material de constr|lavand|armaz/i,
		looks: [
			{ personality: "jornal", primary: "#d0121b", accent: "#ffd400" },
			{ personality: "jornal", primary: "#0b4fa8", accent: "#ffd400" },
			{ personality: "feira", primary: "#df3a1b", accent: "#ffc21a" },
			{ personality: "classico", primary: "#1f5a43", accent: "#d39b3a" },
		],
		v: V_SHOP,
		title: () => "Tudo do dia a dia, no bairro",
		services: () => list(["No balcão", "Pode vir olhar com calma."], ["Pedido pelo WhatsApp", "Pergunte se tem antes de vir."], ["Separar pra retirar", "A gente separa e você passa pra pegar."]),
		cta: "Pergunte pelo WhatsApp se tem",
		ctaLabel: "Chamar no WhatsApp",
	},
	{
		re: /quiosque|praia|surf|biqu[ií]ni|pousada|hostel|frutos do mar|peixar|pescad/i,
		looks: [
			{ personality: "calcadao", primary: "#0a7aa1", accent: "#ff7a2f" },
			{ personality: "calcadao", primary: "#0e8a6a", accent: "#ffb020" },
			{ personality: "azulejo", primary: "#1f4fb3", accent: "#d9a43a" },
			{ personality: "tropicalia", primary: "#e2361b", accent: "#0d7a4e" },
		],
		v: V_FOOD,
		title: () => "Pé na areia e coisa gelada",
		services: () => list(["Do mar", "Pergunte o que chegou hoje."], ["Bebida gelada", "Água de coco, cerveja e suco."], ["Pedido pelo WhatsApp", "Diga onde você está que a gente avisa."]),
		cta: "Chame pelo WhatsApp e diga onde você está",
		ctaLabel: "Pedir no WhatsApp",
		menu: true,
	},
	{
		re: /nordest|casa do norte|tapioc|forr[oó]|bai[aã]o|sertanej|cuscuz|carne de sol|acaraj/i,
		looks: [
			{ personality: "cordel", primary: "#b3241c", accent: "#141210" },
			{ personality: "cordel", primary: "#1d6b3a", accent: "#141210" },
			{ personality: "letreiro", primary: "#c8201e", accent: "#f5b700" },
			{ personality: "feira", primary: "#df3a1b", accent: "#ffc21a" },
		],
		v: V_FOOD,
		title: () => "Comida do Norte feita na hora",
		services: () => list(["Pratos do dia", "Pergunte o que saiu hoje."], ["Para levar", "Peça e retire no balcão."], ["Entrega no bairro", "Combine o pedido pelo WhatsApp."]),
		cta: "Peça pelo WhatsApp e retire no balcão",
		ctaLabel: "Pedir no WhatsApp",
		menu: true,
	},
	{
		re: /portugu|bacalh|adega|pastel de nata|lusit|tasca/i,
		looks: [
			{ personality: "azulejo", primary: "#1f4fb3", accent: "#d9a43a" },
			{ personality: "azulejo", primary: "#14366f", accent: "#e0b04a" },
			{ personality: "classico", primary: "#7a3414", accent: "#cf9a3a" },
			{ personality: "editorial", primary: "#1b1917", accent: "#c2512e" },
		],
		v: V_FOOD,
		title: () => "Bacalhau, vinho e balcão de casa portuguesa",
		services: () => list(["Pratos da casa", "Pergunte o que saiu hoje."], ["Ao balcão", "Petisco e vinho em taça."], ["Encomendas", "Combine pelo WhatsApp."]),
		cta: "Reserve a mesa pelo WhatsApp",
		ctaLabel: "Reservar mesa",
		menu: true,
	},
	{
		re: /\bbar\b|boteco|botequim|choper|chopp|\bpub\b|cervej|casa noturna|balada|karaok|espetinho|casa de show/i,
		looks: [
			{ personality: "boteco", primary: "#0d6a48", accent: "#f2c230" },
			{ personality: "boteco", primary: "#a3201f", accent: "#f6c544" },
			{ personality: "noturno", primary: "#d9a35a", accent: "#ff5b3a" },
			{ personality: "neon", primary: "#ff2e88", accent: "#2de2ff" },
			{ personality: "letreiro", primary: "#c8201e", accent: "#f5b700" },
			{ personality: "cordel", primary: "#b3241c", accent: "#141210" },
			{ personality: "tropicalia", primary: "#e2361b", accent: "#0d7a4e" },
		],
		v: [
			{ Header: "simple", Hero: "photo", Services: "menu", About: "centered", Gallery: "strip", Reviews: "cards", Cta: "band", LocationHours: "map", Footer: "dark" },
			{ Header: "bar", Hero: "card", Services: "menu", About: "split", Gallery: "grid", Reviews: "spotlight", Cta: "split", LocationHours: "banner", Footer: "brand" },
		],
		title: () => "Cerveja gelada e petisco na calçada",
		services: () => list(["Chope e cerveja", "Gelada, no copo americano."], ["Petiscos", "Pastel, bolinho e porção pra dividir."], ["Jogo na TV", "Os jogos do campeonato, com som."]),
		cta: "Reserve a mesa pelo WhatsApp",
		ctaLabel: "Reservar mesa",
		menu: true,
		aboutTitle: "O bar",
	},
	{
		re: /a[cç]a[ií]|sorvet|gelat|picol/i,
		looks: [
			{ personality: "feira", primary: "#5b1a7a", accent: "#ffcc1a" },
			{ personality: "feira", primary: "#d9285c", accent: "#ffd23a" },
			{ personality: "cartaz", primary: "#6a1b9a", accent: "#ffd400" },
			{ personality: "letreiro", primary: "#5b1a7a", accent: "#f5b700" },
			{ personality: "tropicalia", primary: "#7a1f8a", accent: "#0d7a4e" },
			{ personality: "calcadao", primary: "#5b1a7a", accent: "#ff7a2f" },
		],
		v: V_FOOD,
		title: () => "Açaí montado do seu jeito",
		services: () => list(["Copo e tigela", "Escolha o tamanho."], ["Adicionais", "Fruta, granola, leite em pó e o que mais tiver no balcão."], ["Para levar", "Peça pelo WhatsApp e retire sem fila."]),
		cta: "Peça pelo WhatsApp e retire sem fila",
		ctaLabel: "Pedir no WhatsApp",
		menu: true,
	},
	{
		re: /doce|confeit|\bbolos?\b|brigadeir|cake/i,
		looks: [
			{ personality: "delicado", primary: "#a4566a", accent: "#e4bfb3" },
			{ personality: "classico", primary: "#7a3414", accent: "#cf9a3a" },
			{ personality: "caderno", primary: "#d9466f", accent: "#2f8f6a" },
			{ personality: "azulejo", primary: "#1f4fb3", accent: "#d9a43a" },
		],
		v: V_SHOP,
		title: () => "Bolo e doce de festa sob encomenda",
		services: () => list(["Bolos", "Para aniversário e para o café da tarde."], ["Doces de festa", "Brigadeiro, beijinho e o que mais você pedir, por cento."], ["Encomendas", "Combine sabor, tamanho e data pelo WhatsApp."]),
		cta: "Encomende pelo WhatsApp com a data da festa",
		ctaLabel: "Encomendar",
		menu: true,
	},
	{
		re: /padar|\bp[aã]o\b|bakery|caf[eé]|cafeter/i,
		looks: [
			{ personality: "classico", primary: "#7a3414", accent: "#cf9a3a" },
			{ personality: "delicado", primary: "#a4566a", accent: "#e4bfb3" },
			{ personality: "editorial", primary: "#1d1a17", accent: "#b4442c" },
			{ personality: "caderno", primary: "#c0562b", accent: "#2f6f8f" },
			{ personality: "letreiro", primary: "#b3261e", accent: "#f2b134" },
			{ personality: "azulejo", primary: "#1f4fb3", accent: "#d9a43a" },
			{ personality: "jornal", primary: "#c0141c", accent: "#ffd400" },
		],
		v: V_SHOP,
		title: () => "Pão quente saindo o dia todo",
		services: () => list(["Do forno", "Pão e salgado saindo ao longo do dia."], ["Café no balcão", "Coado ou expresso, com pão na chapa."], ["Encomendas", "Bolos e salgados para festa."]),
		cta: "Encomende pelo WhatsApp",
		ctaLabel: "Encomendar",
		menu: true,
	},
	{
		re: /lanch|hamb[uú]rg|burger|esf[ií]h|pastel|cachorro.quente|hot.?dog|salgad/i,
		looks: [
			{ personality: "cartaz", primary: "#e8231b", accent: "#ffd400" },
			{ personality: "neon", primary: "#ff5a1f", accent: "#ffd400" },
			{ personality: "letreiro", primary: "#c8201e", accent: "#f5b700" },
			{ personality: "feira", primary: "#df3a1b", accent: "#ffc21a" },
			{ personality: "tropicalia", primary: "#e2361b", accent: "#0d7a4e" },
		],
		v: V_FOOD,
		title: () => "Lanche feito na hora",
		services: () => list(["Lanches", "Montados na chapa, na hora."], ["Porções", "Pra dividir com a mesa."], ["Delivery", "Peça pelo WhatsApp e receba em casa."]),
		cta: "Peça pelo WhatsApp e receba em casa",
		ctaLabel: "Pedir no WhatsApp",
		menu: true,
	},
	{
		re: /restaur|pizz|cantina|trattoria|bistr|lanch|hamburg|comida|food|sushi|churrasc|quiosque|marmit|self.?service/i,
		looks: [
			{ personality: "feira", primary: "#df3a1b", accent: "#ffc21a" },
			{ personality: "editorial", primary: "#1b1917", accent: "#c2512e" },
			{ personality: "boteco", primary: "#0e5a6f", accent: "#f4b23e" },
			{ personality: "letreiro", primary: "#c8201e", accent: "#f5b700" },
			{ personality: "cartaz", primary: "#ff3d00", accent: "#1636ff" },
			{ personality: "azulejo", primary: "#1f4fb3", accent: "#d9a43a" },
			{ personality: "cordel", primary: "#b3241c", accent: "#141210" },
		],
		v: V_FOOD,
		title: () => "Comida feita na hora",
		services: () => list(["Pratos do dia", "Pergunte o que saiu hoje."], ["Para levar", "Peça e retire no balcão."], ["Entrega no bairro", "Combine o pedido pelo WhatsApp."]),
		cta: "Peça pelo WhatsApp e retire no balcão",
		ctaLabel: "Pedir no WhatsApp",
		menu: true,
	},
	{
		re: /barb/i,
		looks: [
			{ personality: "noturno", primary: "#c9a26a", accent: "#e2553c" },
			{ personality: "boteco", primary: "#1f1f1f", accent: "#d6a240" },
			{ personality: "cartaz", primary: "#111111", accent: "#e2553c" },
			{ personality: "neon", primary: "#2de2ff", accent: "#ff2e88" },
		],
		v: V_CARE,
		title: () => "Corte e barba com hora marcada",
		services: () => list(["Corte", "Máquina ou tesoura, do jeito que você pedir."], ["Barba", "Com toalha quente e navalha."], ["Corte e barba", "Os dois na mesma cadeira."]),
		cta: "Marque seu horário pelo WhatsApp",
		ctaLabel: "Agendar horário",
	},
	{
		re: /sal[aã]o|beleza|est[eé]tica|manicure|unha|cabel|hair|nail|beauty|\bspa\b|massag|sobrancelh/i,
		looks: [
			{ personality: "delicado", primary: "#8e4a5e", accent: "#e8c6ba" },
			{ personality: "editorial", primary: "#2a2023", accent: "#b98a72" },
			{ personality: "caderno", primary: "#b84a6a", accent: "#2f8f6a" },
			{ personality: "consultorio", primary: "#8e4a5e", accent: "#e8c6ba" },
		],
		v: V_CARE,
		title: () => "Corte e cor com hora marcada",
		services: () => list(["Corte", "Com lavagem e finalização."], ["Cor e tratamento", "A gente avalia o cabelo antes de começar."], ["Mão e pé", "Manicure e pedicure no mesmo horário."]),
		cta: "Marque seu horário pelo WhatsApp",
		ctaLabel: "Agendar horário",
	},
	{
		re: /roupa|moda|vestu|boutique|brech[oó]|ateli|fashion|cal[cç]ad/i,
		looks: [
			{ personality: "moderno", primary: "#1a1a1a", accent: "#c25b2e" },
			{ personality: "editorial", primary: "#1c1a17", accent: "#8a6a4a" },
			{ personality: "cartaz", primary: "#111111", accent: "#ff3d00" },
			{ personality: "tropicalia", primary: "#e2361b", accent: "#0d7a4e" },
		],
		v: V_SHOP,
		title: () => "Roupa nova toda semana",
		services: () => list(["Peças novas", "Chegam toda semana. Pergunte o que tem no seu tamanho."], ["Provador", "Venha experimentar sem compromisso."], ["Separar peça", "Mande a foto da peça que a gente separa no seu tamanho."]),
		cta: "Mande a foto da peça pelo WhatsApp",
		ctaLabel: "Chamar no WhatsApp",
	},
];
const SHOP: Kind = {
	re: /./,
	looks: [
		{ personality: "editorial", primary: "#1c1a17", accent: "#c25b2e" },
		{ personality: "classico", primary: "#1f5a43", accent: "#d39b3a" },
		{ personality: "moderno", primary: "#1a1a1a", accent: "#ff5a1f" },
		{ personality: "cartaz", primary: "#1636ff", accent: "#ffd400" },
		{ personality: "caderno", primary: "#e4572e", accent: "#2f8f6a" },
		{ personality: "jornal", primary: "#d0121b", accent: "#ffd400" },
	],
	v: [
		{ Header: "simple", Hero: "card", Services: "cards", About: "split", Gallery: "grid", Reviews: "cards", Cta: "band", LocationHours: "map", Footer: "dark" },
		{ Header: "centered", Hero: "split", Services: "list", About: "centered", Gallery: "mosaic", Reviews: "spotlight", Cta: "card", LocationHours: "cards", Footer: "light" },
	],
	title: (n, where) => `${n}${where}`,
	services: () => list(["Atendimento no balcão", "Pode vir olhar com calma."], ["Pedido pelo WhatsApp", "Pergunte se tem antes de vir."], ["Entrega no bairro", "Combine pelo WhatsApp."]),
	cta: "Fale com a gente pelo WhatsApp",
	ctaLabel: "Chamar no WhatsApp",
};

/** The kind by category first ("Doce Tentação" is a hamburgueria, not a doceria), then by name. */
const kindOf = (input: SiteInput): Kind =>
	(input.category && KINDS.find((x) => x.re.test(input.category!))) || KINDS.find((x) => x.re.test(input.name)) || SHOP;

/** Stable small hash of a string (same name, same look). */
const pick = <T,>(xs: T[], key: string): T => {
	let h = 7;
	for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
	return xs[h % xs.length]!;
};

export function template(input: SiteInput, opts: { avoid?: PersonalityName | PersonalityName[] } = {}): Page {
	const k = kindOf(input);
	const avoid = [opts.avoid ?? []].flat();
	const looks = k.looks.filter((l) => !avoid.includes(l.personality));
	const look = pick(looks.length ? looks : [...SHOP.looks.filter((l) => !avoid.includes(l.personality))], input.name);
	const v = pick(k.v, `${input.name}·v`);
	const where = input.neighborhood ? ` em ${input.neighborhood}` : "";
	const f = facts(input);
	const h24 = !!f.hours?.some((h) => /24\s*h|24 horas/i.test(h.time));
	// Copy is written for WhatsApp; with only a landline it talks about calling instead.
	const say = (t: string) =>
		f.whatsapp
			? t
			: t
					.replace(/Mande uma foto do problema pelo WhatsApp/g, "Ligue e conte o problema")
					.replace(/Mande uma foto pelo WhatsApp e receba o orçamento/g, "Ligue e peça o orçamento")
					.replace(/Mande a foto da peça pelo WhatsApp/g, "Ligue e pergunte pela peça")
					.replace(/Chame pelo WhatsApp e diga onde você está/g, "Ligue e diga onde você está")
					.replace(/pelo WhatsApp/g, "por telefone")
					.replace(/no WhatsApp/g, "por telefone")
					.replace(/WhatsApp/g, "telefone");
	const ctaLabel = f.whatsapp ? k.ctaLabel : "Ligar";
	// The look's direction brings its layout grammar (variants + order); the kind's set is the fallback.
	const grammar = grammarFor(look.personality, input.name);
	const block = (n: Name, props: Record<string, unknown> = {}) => ({ __resolveType: type(n), variant: grammar.variants[n] ?? v[n], ...props });
	// "A casa" only with something real to say (the owner's own words); a generic paragraph is filler.
	const info = input.info?.trim();
	// A sign-like band of what the place is, only from facts we have (kind's promise, category, bairro, 24h).
	const marquee = [k === SHOP ? undefined : k.title(input.name, "", h24), input.category, input.neighborhood, h24 ? "Aberto 24 horas" : undefined].filter(
		(x): x is string => !!x && x.length <= 40,
	);
	const body = [
		block("Hero", {
			eyebrow: [input.category, input.neighborhood].filter(Boolean).join(" · "),
			title: k === SHOP ? input.name : k.title(input.name, where, h24),
			ctaLabel,
		}),
		block("Services", { ...(k.menu && { title: "Cardápio" }), items: k.services(h24).map((x) => ({ title: say(x.title), description: say(x.description) })) }),
		...(info ? [block("About", { ...(k.aboutTitle && { title: k.aboutTitle }), text: info.slice(0, 600) })] : []),
		block("Gallery"),
		block("Reviews"),
		block("Cta", { title: say(k.cta), ctaLabel }),
		block("LocationHours"),
		...(grammar.order.includes("Marquee") && marquee.length >= 2 ? [block("Marquee", { items: marquee })] : []),
		// Fact-only sections of the direction's grammar (assemble drops them when the data can't fill them).
		...(["Stats", "Faq", "Badges", "Divider"] as const).filter((n) => grammar.order.includes(n)).map((n) => block(n)),
	];
	const at = (b: { __resolveType: string }) => {
		const i = grammar.order.indexOf(nameOf(b.__resolveType) ?? "");
		return i < 0 ? 99 : i;
	};
	return assemble(input, {
		theme: look,
		sections: [block("Header", { ctaLabel }), ...body.sort((a, b) => at(a) - at(b)), block("Footer", { tagline: [input.category, input.neighborhood].filter(Boolean).join(" · ") })],
	});
}

// ---- the model call
const grammarText = (l: { order: string[]; variants: Record<string, string> }) => l.order.map((x) => (l.variants[x] ? `${x}:${l.variants[x]}` : x)).join(" > ");
const PERSONAS = PERSONALITY_NAMES.map((n) => {
	const p = PERSONALITIES[n];
	const grammar = grammarText(layoutOf(n));
	return `- ${n} (${p.label}): combina com ${p.fits}. Voz: ${p.voice} Gramática: ${grammar}. Fontes de título: ${p.heading.join(", ")}. Corpo: ${p.body.join(", ")}.`;
}).join("\n");

/**
 * Three directions that fit this business, rotated by its name: what the prompt offers first, so two
 * padarias don't both get the model's favorite. Same kinds (and order) as the offline template.
 */
export function suggestDirections(input: SiteInput, shift = 0): PersonalityName[] {
	const k = kindOf(input);
	const all = [...new Set(k.looks.map((l) => l.personality))];
	let h = 7;
	for (const ch of input.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
	const start = (h + shift) % all.length;
	return [...all.slice(start), ...all.slice(0, start)].slice(0, 3);
}

/**
 * The second version's suggestions: same kind, but the other register first (QUIET vs expressive) from
 * the first version's likely direction, so A and B are two different energies, not neighbours.
 */
export function secondDirections(input: SiteInput): PersonalityName[] {
	const first = suggestDirections(input)[0]!;
	const k = kindOf(input);
	const all = [...new Set([...suggestDirections(input, 1), ...k.looks.map((l) => l.personality)])].filter((n) => n !== first);
	const other = all.filter((n) => QUIET.has(n) !== QUIET.has(first));
	return [...other, ...all.filter((n) => !other.includes(n))].slice(0, 3);
}

export const SYSTEM = `Você monta o site de um pequeno negócio de bairro no Brasil a partir de uma biblioteca de seções prontas.
Seu trabalho: escolher a personalidade visual e as cores, as seções e variantes, e escrever o texto. Devolva SÓ um objeto JSON, sem markdown:
{"theme":{"personality":"<${PERSONALITY_NAMES.join("|")}>","primary":"#rrggbb","accent":"#rrggbb","fontHeading":"(uma da lista da personalidade)","fontBody":"(uma da lista da personalidade)"},
 "seo":{"title":"até 60 caracteres","description":"até 155 caracteres"},
 "sections":[{"__resolveType":"site/sections/<Nome>.tsx","variant":"…", ...props}],
 "logo":true|false (só quando vier a foto de perfil)}

Direções de arte (o campo "personality"). Cada uma é um mundo visual inteiro: papel, tinta, par tipográfico, cantos, tratamento de foto, VOZ do texto e uma GRAMÁTICA de página (ordem das seções e variantes que ela pede). Você escolhe a direção e a cor da marca; siga a voz dela no texto. A gramática abaixo é a base; nos dados vem a gramática de cada direção sugerida PARA ESTE negócio (variantes rodadas, pra dois sites da mesma direção não saírem iguais): use essa como ponto de partida e troque uma ou outra variante quando os dados pedirem:
${PERSONAS}

Como escolher a direção (isto é o que faz o site parecer daquele lugar e não de um template):
- Leia os fatos: a categoria, o bairro, as fotos (salão de noite com luz colorida? balcão de padaria antiga? fachada pintada à mão?), o que os depoimentos elogiam (karaokê, preço, atendimento, o doce), as cores da marca e a bio do Instagram.
- Nos dados vem "Direções sugeridas": comece por elas, na ordem. Só escolha outra se as imagens ou os depoimentos pedirem claramente. Nunca use classico, boteco ou feira por reflexo: são as mais repetidas.
- A direção decide a primeira dobra: cartaz, letreiro e neon pedem Hero "poster" (o nome gigante); caderno e delicado pedem "collage"; editorial, boteco e noturno ficam bem com "photo"; classico com "card"; azulejo e cordel com "frame"; tropicalia com "type"; jornal com "cover"; calcadao com "map"; consultorio com "ticket". "board" (quadro de letras de lanchonete) serve a qualquer lanchonete, pastelaria ou hamburgueria.
- Fotos de comida nordestina, xilogravura ou chita puxam cordel; azulejo, bacalhau ou pastel de nata puxam azulejo; praia, quiosque ou calçadão puxam calcadao; cor de sol, disco de vinil e estampa puxam tropicalia; banca, papelaria, mercado e serviço de balcão puxam jornal; jaleco, consultório, bicho e sala de espera puxam consultorio.

Cores: primary é a cor da marca (pegue das fotos, da fachada ou do tipo de negócio; evite roxo genérico). accent é a segunda cor, pra botões e destaques; precisa contrastar com a primary. O sistema ajusta o contraste.
Uma padaria pode ser caderno, letreiro ou editorial; um bar pode ser neon, letreiro ou boteco. Dois negócios do mesmo tipo NÃO devem parecer iguais.

Quando vierem imagens da marca (a foto de perfil do Instagram, a fachada, posts), elas mandam: o site tem de parecer a loja que está nelas.
- Escolha a direção pelo que você VÊ: letreiro pintado à mão puxa letreiro; azulejo e mesa de bar puxam boteco; logo serifado fino e tons claros puxam delicado ou editorial; letra condensada e cor chapada puxam cartaz ou feira; logo geométrico e limpo puxa moderno; luz colorida, palco, telão ou neon puxam neon; embalagem kraft, letra cursiva e doce caseiro puxam caderno.
- Escolha fontHeading e fontBody da lista da personalidade pelo tipo de letra do logo ou do letreiro (serifa, condensada, grotesca, cursiva).
- As cores o sistema tira das imagens; mesmo assim devolva primary e accent (servem quando a leitura falha).
- Some "logo": true no JSON se a primeira imagem (a foto de perfil) for de fato um logo ou a marca da loja; false se for foto de comida, de pessoa, da fachada ou qualquer outra coisa.

Seções, na ordem que você quiser (Header e Footer o sistema põe nas pontas; o Hero vem logo depois do Header). Props que você escreve (JSON Schema):
${JSON.stringify(Object.fromEntries(NAMES.map((n) => [type(n), COPY[n]])))}

Variantes:
- Header: simple (barra fixa) · centered (nome centralizado) · bar (barra na cor da marca) · masthead (cabeçalho de jornal, entre fios)
- Hero: photo (foto em tela cheia) · card (foto com cartão por cima) · poster (o NOME gigante sobre um campo da cor da marca, foto inclinada embaixo, nota como selo; funciona sem foto) · collage (nome grande ao lado de duas fotos sobrepostas e inclinadas) · type (o nome de ponta a ponta com a foto em pílula entre as palavras) · board (quadro de letras de lanchonete, letra branca no feltro preto) · ticket (ingresso picotado: nome no corpo, nota, endereço e "aberto agora" no canhoto) · cover (capa de jornal: nome como manchete, fios, título como chamada, foto com o endereço de legenda; sem foto vira manchete em duas colunas) · map (o mapa da rua em tela cheia com um cartão; precisa de endereço) · frame (tudo centralizado numa moldura que a direção desenha: azulejo, xilogravura) · centered (sem foto, cor ou textura) · minimal (só tipografia). photo, card e collage só se houver foto.
- Services: cards (grade) · list (linhas, preço à direita) · icons (igual a cards) · menu (cardápio com pontilhado, bom pra comida) · big (cada item em letra enorme, como placa; bom com 3 a 5 itens de nome curto) · board (quadro de letras de lanchonete) · tags (etiquetas de preço penduradas, de feira) · columns (classificados de jornal em colunas) · tiles (ladrilhos quadrados com ornamento nos cantos)
- About: split (texto e foto) · centered (frase de abertura grande) · highlights (texto e destaques em blocos)
- Gallery (precisa de 5 fotos ou mais): mosaic · grid · strip (carrossel) · collage (fotos com borda branca, inclinadas, como coladas na parede) · feed (perfil do Instagram: @ e grade quadrada de 3 colunas; bom quando há Instagram) · film (tira de filme com furinhos, de lado)
- Reviews (precisa de nota boa ou depoimentos): cards · spotlight (um depoimento grande) · score (nota em destaque) · wall (depoimentos como bilhetes de tamanhos e cores diferentes, nota como selo) · carousel (cartões que deslizam de lado) · chat (cada depoimento como balão de WhatsApp)
- Marquee {items}: faixa que corre de lado entre seções, com 3 a 5 frases de 1 a 4 palavras, TODAS fatos dos dados (o que vende, o bairro, o horário, o que os depoimentos elogiam). Ex.: ["Karaokê toda noite", "Jogo no telão", "Largo do Mountela", "Aberto até 1h"]. band (na cor da marca) · outline (letra gigante vazada) · tape (fita inclinada). No máximo 1.
- LocationHours: map · cards · banner (mapa largo) · poster (endereço em letra enorme, como placa de rua, botões Google Maps e Waze) · route (mapa largo e botões grandes de Google Maps e Waze)
- Cta (chamada entre seções, no máximo 2): band · card · split · ticket (cupom picotado) · chat (o título como mensagem de WhatsApp da loja, o botão como resposta)
- Footer: dark · light · brand · big (o nome gigante de ponta a ponta)
Seções que carregam fatos (o sistema confere tudo; o que não estiver nos dados some, e a seção sem itens é descartada):
- Stats {variant, title?}: números da casa (nota, avaliações, dias abertos, seguidores). O SISTEMA escreve os números: você só escolhe a variante. strip (linha com fios) · big (número enorme por linha) · stamps (carimbos redondos)
- Faq {variant, title?, items?}: perguntas de quem vai visitar. O sistema já responde horário, domingo, endereço, WhatsApp e Instagram a partir dos dados. Só escreva items {q, a} se a resposta estiver no texto do dono (info ou site antigo); nunca invente forma de pagamento, estacionamento, entrega ou preço. accordion (abre e fecha) · columns (todas abertas) · chat (pergunta e resposta como conversa de WhatsApp)
- Timeline {variant, items:[{when, title, text}]}: line ou years = a história da casa, SÓ com o que o dono contou (ano de fundação, mudança, reforma); steps = como pedir ou agendar em 3 ou 4 passos curtos (sem prazo nem número inventado).
- Team {variant, items:[{name, role, text}]}: quem faz. SÓ nomes que aparecem no texto do dono, no site antigo ou nos depoimentos (ex.: "a Cida me atendeu"). list · cards · signature (uma pessoa, frase dela grande, nome como assinatura)
- Schedule {variant, items:[{day, title, time}]}: programação da semana (karaokê na quinta, samba no sábado, feijoada na quarta), SÓ se os dados ou os depoimentos disserem o dia e o evento. board (quadro-negro) · list · week (um bloco por dia)
- Badges {variant, items?}: selos curtos (até 4 palavras). O sistema já põe nota, 24 horas e WhatsApp; você pode somar 1 ou 2 fatos dos dados ("Massa feita aqui", "Desde 1987" só se 1987 estiver nos dados). row · stamps (carimbos) · tags (etiquetas)
- Divider {variant}: um respiro decorativo entre seções, sem texto (no máximo 2): wave · zigzag · tiles (faixa de azulejo) · dots · calcadao (ondas do calçadão de Copacabana) · stitch (costura) · ornament (fio com losango). Use o da direção.
- Custom {html, css}: evite. Quase tudo cabe nas seções acima (perguntas, agenda, história, números, selos). Só (no máximo 1) quando os dados pedem algo que a biblioteca não tem de jeito nenhum (ex.: tabela de tamanhos e preços). html sem script, style, iframes, formulários nem atributos on* ou style. css aninhado (seletores relativos, sem #id) usando SÓ variáveis: var(--primary) var(--primary-contrast) var(--accent) var(--accent-contrast) var(--bg) var(--surface) var(--text) var(--muted) var(--line) var(--tint) var(--radius) var(--space) var(--font-heading) var(--font-body). Cores literais são removidas.

Quando vier o "Site antigo do negócio" (o texto do site que o dono já tem; nos dados, currentSite), ele é a fonte principal do conteúdo: o novo site é uma versão melhor dele, não outro negócio.
- Reaproveite o que está lá: os serviços e produtos de verdade (com os nomes que o dono usa), o cardápio, os preços, a história, as especialidades, os diferenciais e o jeito que o dono apresenta a casa. Ano de fundação, nomes e números que estiverem no texto podem ser usados: são do dono.
- Reescreva no estilo abaixo (curto, concreto); não cole parágrafos inteiros nem o slogan antigo se ele for clichê.
- Ignore o que não é conteúdo: menu do site, aviso de cookies, "em construção", rodapé, créditos de quem fez o site, links e textos de outro negócio.
- Se o site antigo contradizer os dados do Google (telefone, endereço, horário), valem os dados do Google: o sistema já os preenche.

Telefone, WhatsApp, endereço, horários, fotos, nota e depoimentos o sistema preenche a partir dos dados: NÃO escreva esses campos. Seção sem os dados que precisa é descartada.

Como escrever (o texto é o que mais denuncia site feito por IA; leia em voz alta antes de devolver):
- Português do Brasil falado, como o dono fala com o cliente no balcão. Frase curta, fato concreto.
- Títulos de seção: curtos e funcionais, até 3 palavras, dizendo o que a seção é. Use: "Cardápio", "Serviços", "A casa" (ou "A padaria", "O salão"), "Fotos", "Avaliações", "Onde fica", "Horário", "Fale com a gente". Título com mais de 4 palavras é descartado.
- Título do Hero: até 7 palavras, a coisa concreta que o negócio faz bem, dito como o dono diria. Ruim: "Sabor que encanta". Ruim: "Seu horário, sem pressa". Bom: "Pão quente saindo o dia todo". Bom: "Corte e cor com hora marcada".
- subtitle do Hero: uma frase com fatos dos dados (o que vende, pra quem, como pedir). Sem adjetivo vazio. Ruim: "Uma experiência única de sabor e tradição". Bom: "Pastel, chope e porção pra dividir, na esquina da praça".
- eyebrow do Hero: o tipo de negócio e o bairro (ex.: "Padaria · Méier"). Nas outras seções, não escreva eyebrow.
- Proibido: travessão (—), "~", setas (→), emoji (nem como ícone ou enfeite), ponto de exclamação, pergunta retórica ("Bateu fome?"), frase espelhada ("Não é só X, é Y"; "Avaliação antes, resultado combinado"), trio de adjetivos ("fresco, caseiro e gostoso"), inglês no meio da frase, e as palavras "experiência", "qualidade", "excelência", "paixão", "carinho", "tradição", "o melhor da região".
- Botões (ctaLabel): verbo e objeto, como "Pedir no WhatsApp", "Reservar mesa", "Encomendar bolo", "Agendar horário", "Pedir orçamento", "Ligar", "Como chegar".
- Cta: title é uma instrução com fato ("Bolo pra sábado: encomende até quinta"), não uma pergunta nem um slogan.
- Services: 3 a 6 itens reais pro tipo de negócio (os do site antigo, quando houver), com descrição de uma linha. Preço só se estiver nos dados ou no site antigo.
- About: 2 parágrafos curtos (separe com \\n\\n). Nunca invente história, ano de fundação, nomes, prêmios ou números: só o que estiver nos dados ou no site antigo.
- highlights: até 4, de 1 a 3 palavras, sem fato inventado.
- Ritmo: alterne seções claras e coloridas; não repita a variante de Cta. A ordem das seções é sua: siga a gramática da direção, não a ordem desta lista.
- Vocabulário: um bom site usa 7 a 10 seções e pelo menos uma seção ou variante que só faz sentido naquele negócio (o quadro de letras da lanchonete, o carimbo do jornal, a agenda do bar). Não monte sempre Hero, Services, Gallery, Reviews, Cta, LocationHours.`;

/**
 * The brand images for the model, in order: profile picture, facade, up to 2 posts. Our own R2
 * images (the /m/ route) go as data URLs, so the model never has to reach our domain.
 */
async function brandImages(env: Env, input: SiteInput): Promise<string[]> {
	const urls = [input.logoUrl, input.photoUrl ?? input.photos?.[0], ...(input.instagramPosts ?? []).slice(0, 2)].filter((u): u is string => !!u && /^https:\/\//.test(u));
	const own = new RegExp(`^https://[^/]*${SITE_DOMAIN.replaceAll(".", "\\.")}/m/([a-z0-9]{8,40})/([a-z0-9.-]{1,40})$`);
	const out = await Promise.all(
		[...new Set(urls)].map(async (u) => {
			const m = own.exec(u);
			if (!m) return u;
			const obj = await env.SITES?.get(`brands/${m[1]}/${m[2]}`).catch(() => null);
			if (!obj) return undefined;
			const bytes = new Uint8Array(await obj.arrayBuffer());
			let bin = "";
			for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
			return `data:${obj.httpMetadata?.contentType ?? "image/jpeg"};base64,${btoa(bin)}`;
		}),
	);
	return out.filter((u): u is string => !!u);
}

/** A redo: the hero disliked the last two (`avoid` = their directions) and said what he wants (`brief`). */
export interface Redo {
	avoid: PersonalityName[];
	brief: string;
}

async function draftWithModel(env: Env, input: SiteInput, second = false, redo?: Redo): Promise<Draft> {
	const images = input.logoUrl || input.instagramPosts?.length ? await brandImages(env, input).catch(() => []) : [];
	const { currentSite, ...data } = input;
	const old = currentSite
		? `\n\nSite antigo do negócio (${currentSite.url}), o texto da página:\n${[currentSite.title, currentSite.description].filter(Boolean).join("\n")}\n${currentSite.text}`
		: "";
	// The second version starts from the other register (secondDirections), so the two come out different.
	let picks = second ? secondDirections(input) : suggestDirections(input);
	if (redo) {
		// New directions only: what's left of the suggestions, then any other (A from the start, B from the end).
		const rest = [...picks, ...PERSONALITY_NAMES].filter((n, i, a) => !redo.avoid.includes(n) && a.indexOf(n) === i);
		picks = second ? rest.reverse() : rest; // all of them: his words pick the direction, not our order
	}
	const suggested = picks.map((n) => `- ${n}: ${grammarText(grammarFor(n, input.name))}`).join("\n");
	const facts = `Dados do negócio:\n${JSON.stringify(data, null, 1)}${old}\n\nDireções sugeridas pra este negócio, nesta ordem, cada uma com a gramática DESTE negócio (use essa, não a base):\n${suggested}${second ? "\n\nEsta é a SEGUNDA versão do site: o herói vai escolher entre duas. Use a primeira direção sugerida (ela tem outra energia que a primeira versão) e um Hero diferente do óbvio." : ""}${redo ? `\n\nO herói NÃO gostou das duas versões anteriores e pediu um site novo, do zero. O que ele disse (siga, é o mais importante; um site citado é só inspiração, não copie): ${redo.brief.slice(0, 1500)}\nNÃO use ${redo.avoid.join(" nem ")}: ele já viu essas e não gostou.\nEscolha, entre as direções acima, a que MAIS combina com o que ele pediu (ex.: "moderna e limpa" → a mais minimalista e contemporânea; "mais tradicional" → a mais clássica), não a primeira da lista.${second ? " Esta é a segunda das duas novas: outra direção que também atenda o pedido, diferente da primeira." : ""}` : ""}`;
	const user = images.length
		? [
				{ type: "text", text: `${facts}\n\nImagens da marca, nesta ordem: ${input.logoUrl ? "foto de perfil do Instagram, " : ""}fachada ou foto do Google${input.instagramPosts?.length ? ", posts recentes" : ""}.` },
				...images.map((url) => ({ type: "image_url", image_url: { url } })),
			]
		: facts;
	const text =
		(await complete(env, [{ role: "system", content: SYSTEM }, { role: "user", content: user as ChatMessage["content"] }], { maxTokens: 4000, timeoutMs: 40_000 })) ?? "";
	const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
	return JSON.parse(json);
}

type Generated = { page: Page; source: "ai" | "template"; draft?: Draft };

/** ONE model call (40s cap); without a key, or if it fails, the offline template. `second`: the B version. */
export async function generatePage(env: Env, input: SiteInput, opts: { second?: boolean; redo?: Redo } = {}): Promise<Generated> {
	const offline = () => template(input, { avoid: opts.redo?.avoid });
	if (!env.OPENROUTER_API_KEY) return { page: offline(), source: "template" };
	try {
		const draft = await draftWithModel(env, input, opts.second, opts.redo);
		return { page: assemble(input, draft), source: "ai", draft };
	} catch (err) {
		console.error("site generation fell back to template", { name: input.name, err: String(err) });
		return { page: offline(), source: "template" };
	}
}

/**
 * The same page in another direction than `avoid` (no model call): the draft's copy re-laid with the
 * next suggested direction's grammar (its variants dropped, its fonts reset); a template page → the
 * template with another look.
 */
export function restyle(input: SiteInput, g: Generated, avoid: PersonalityName, also: PersonalityName[] = []): Page {
	if (!g.draft) return template(input, { avoid: [avoid, ...also] });
	const pool = [...suggestDirections(input), ...secondDirections(input), ...PERSONALITY_NAMES].filter((n) => n !== avoid && !also.includes(n));
	const to = pool.find((n) => QUIET.has(n) !== QUIET.has(avoid)) ?? pool[0]!; // the other register first
	const theme = g.draft.theme && typeof g.draft.theme === "object" ? (g.draft.theme as Record<string, unknown>) : {};
	const sections = Array.isArray(g.draft.sections) ? g.draft.sections.map((x: any) => (x && typeof x === "object" && x.__resolveType !== type("Custom") ? { ...x, variant: undefined } : x)) : [];
	return assemble(input, { ...g.draft, theme: { ...theme, personality: to, fontHeading: undefined, fontBody: undefined }, sections });
}

// ---- storage + publish
export const SITE_DOMAIN = "heroidobairro.com.br";
/** Subdomains that are never a site. */
export const RESERVED = new Set(["www", "app", "api", "admin", "mail", "mcp", "dev", "sites"]);

export const slugify = (s: string) =>
	s
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48)
		.replace(/-+$/, "") || "site";

export const siteKey = (slug: string, file: "pages-home.json" | "index.html" | "input.json") => `sites/${slug}/${file}`;

/** Absolute base URL of a site: its subdomain, or `<origin>/s/<slug>` off the main domain (dev, workers.dev). */
export const siteBase = (slug: string, origin?: string) =>
	origin && !new URL(origin).hostname.endsWith(SITE_DOMAIN) ? `${origin}/s/${slug}` : `https://${slug}.${SITE_DOMAIN}`;

/** `base`, or base + a short random suffix when it's reserved or taken (a site or its -v2 already lives there). */
async function freeSlug(env: Env, base: string): Promise<string> {
	const taken = async (x: string) => RESERVED.has(x) || !!(await env.SITES!.head(siteKey(x, "index.html")));
	return (await taken(base)) || (await taken(versionSlug(base))) ? `${base}-${crypto.randomUUID().slice(0, 4)}` : base;
}

/** Where version 2 of `<slug>` lives while the hero chooses. ≤ 51 chars (slugify caps at 48). */
export const versionSlug = (slug: string) => `${slug}-v2`;

export type Published = { slug: string; url: string; preview_url: string; source: "ai" | "template"; sections: string[]; personality?: PersonalityName };

/** Page → R2 (pages-home.json, index.html, input.json), its og:image pointing at our own card. */
export async function storeSite(env: Env, slug: string, page: Page, input: SiteInput, source: string, origin?: string): Promise<Published> {
	// The link preview is our own card (og.ts), not the Places photo: that URL expires.
	page.seo.image = `${siteBase(slug, origin)}/og.jpg`;
	const meta = { customMetadata: { preview: page.seo.noIndexing ? "1" : "0", source } };
	await Promise.all([
		env.SITES!.put(siteKey(slug, "pages-home.json"), JSON.stringify(page, null, 2), { httpMetadata: { contentType: "application/json" }, ...meta }),
		env.SITES!.put(siteKey(slug, "index.html"), await renderPage(page), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...meta }),
		// The facts the page was built from: edit.ts re-assembles from them, so an edit can't invent a phone or a review.
		env.SITES!.put(siteKey(slug, "input.json"), JSON.stringify(input), { httpMetadata: { contentType: "application/json" } }),
	]);
	return {
		slug,
		url: `https://${slug}.${SITE_DOMAIN}`,
		preview_url: `${origin ?? `https://${SITE_DOMAIN}`}/s/${slug}`,
		source: source === "ai" ? "ai" : "template",
		sections: page.sections.map((x) => x.__resolveType.replace(/^site\/sections\/|\.tsx$/g, "")),
		personality: page.theme?.personality,
	};
}

/**
 * Generate, render and store a preview site. Pass `slug` to overwrite an existing one;
 * otherwise a new slug (suffixed when taken). `origin` builds the /s/<slug> preview link.
 */
export async function generateAndPublish(env: Env, input: SiteInput, opts: { slug?: string; origin?: string; contact?: string } = {}): Promise<Published> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const slug = opts.slug ? slugify(opts.slug) : await freeSlug(env, slugify(input.name));
	// With a contact: 1 credit per generation (throws NoCredits at 0), given back if publishing fails.
	if (opts.contact) await spend(env.DB, opts.contact, slug);
	try {
		const { page, source } = await generatePage(env, input);
		if (opts.slug) await env.SITES.delete(`sites/${slug}/og.jpg`); // overwritten: the old card is stale
		return await storeSite(env, slug, page, input, source, opts.origin);
	} catch (err) {
		if (opts.contact) await grant(env.DB, opts.contact, 1, "refund", slug);
		throw err;
	}
}

/**
 * Two versions of the site in two different art directions, 1 credit total: A at `<slug>`, B at
 * `<slug>-v2`, generated in parallel (two model calls; B starts from the next suggested direction,
 * and if the model still lands on A's, B is re-laid in another one without a new call). If one of
 * them fails, the other goes alone as A (b undefined); both failing refunds and throws.
 */
export async function generateTwoAndPublish(env: Env, input: SiteInput, opts: { origin?: string; contact?: string; slug?: string; redo?: Redo } = {}): Promise<{ a: Published; b?: Published }> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const slug = opts.slug ?? (await freeSlug(env, slugify(input.name))); // a redo goes over the same two links
	const ref = opts.redo ? `${slug}:redo:${Date.now()}` : slug;
	if (opts.contact) await spend(env.DB, opts.contact, ref);
	try {
		const seen = opts.redo?.avoid ?? [];
		// A redo never lands on a direction he already turned down (the model may pick one anyway): re-laid, no new call.
		const fresh = (g: Generated): Generated => {
			const p = g.page.theme?.personality as PersonalityName | undefined;
			return p && seen.includes(p) ? { ...g, page: restyle(input, g, p, seen) } : g;
		};
		const [ga, gb] = (await Promise.allSettled([generatePage(env, input, { redo: opts.redo }), generatePage(env, input, { second: true, redo: opts.redo })])).map((r) =>
			r.status === "fulfilled" ? { ...r, value: fresh(r.value) } : r,
		) as PromiseSettledResult<Generated>[];
		const one = ga.status === "fulfilled" ? ga.value : gb.status === "fulfilled" ? gb.value : undefined;
		if (!one) throw (ga as PromiseRejectedResult).reason;
		const a = await storeSite(env, slug, one.page, input, one.source, opts.origin);
		if (ga.status !== "fulfilled" || gb.status !== "fulfilled") return { a };
		const pa = ga.value.page.theme?.personality;
		const pageB = pa && gb.value.page.theme?.personality === pa ? restyle(input, gb.value, pa, opts.redo?.avoid) : gb.value.page;
		const b = await storeSite(env, versionSlug(slug), pageB, input, gb.value.source, opts.origin).catch((err) => {
			console.error("version 2 failed to publish, A goes alone", { slug, err: String(err) });
			return undefined;
		});
		return { a, b };
	} catch (err) {
		if (opts.contact) await grant(env.DB, opts.contact, 1, "refund", ref);
		throw err;
	}
}
