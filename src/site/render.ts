// deco page block JSON → one static HTML string. No client JS. The theme becomes CSS custom
// properties once, here; sections only ever use var(--…), and only the CSS of the sections used ships.
import * as About from "./sections/About.tsx";
import * as Cta from "./sections/Cta.tsx";
import * as Custom from "./sections/Custom.tsx";
import * as Footer from "./sections/Footer.tsx";
import * as Gallery from "./sections/Gallery.tsx";
import * as Header from "./sections/Header.tsx";
import * as Hero from "./sections/Hero.tsx";
import * as LocationHours from "./sections/LocationHours.tsx";
import * as Reviews from "./sections/Reviews.tsx";
import * as Services from "./sections/Services.tsx";
import { OPEN_SCRIPT } from "./hours.ts";
import { FONT_SPECS, fallbackFor, PERSONALITIES, type PersonalityName, SINGLE_WEIGHT } from "./personality.ts";
import { mapsSearch, PhoneIcon, PinIcon, telLink, WhatsIcon, waLink } from "./ui.tsx";

type Section = { default: (props: any) => unknown; css: string };
export const SECTIONS: Record<string, Section> = {
	"site/sections/Header.tsx": Header,
	"site/sections/Hero.tsx": Hero,
	"site/sections/Services.tsx": Services,
	"site/sections/About.tsx": About,
	"site/sections/Gallery.tsx": Gallery,
	"site/sections/Reviews.tsx": Reviews,
	"site/sections/LocationHours.tsx": LocationHours,
	"site/sections/Cta.tsx": Cta,
	"site/sections/Footer.tsx": Footer,
	"site/sections/Custom.tsx": Custom,
};

const uniq = (xs: string[]) => [...new Set(xs)];
const P = Object.values(PERSONALITIES);
export const HEADING_FONTS = uniq(["Fraunces", "Playfair Display", "Lora", "Bricolage Grotesque", "Poppins", "Outfit", "Space Grotesk", "Archivo", ...P.flatMap((p) => p.heading)]);
export const BODY_FONTS = uniq(["Inter", "DM Sans", "Nunito Sans", "Work Sans", "Manrope", "Source Sans 3", ...P.flatMap((p) => p.body)]);
export const SPACING = { compact: 7, normal: 8, airy: 9.5 } as const;

export interface Theme {
	primary: string;
	/** Text on primary; computed when missing or unreadable. */
	primaryContrast?: string;
	accent: string;
	background: string;
	surface: string;
	text: string;
	muted: string;
	/** px, 0–28 */
	radius: number;
	fontHeading: string;
	fontBody: string;
	spacing: keyof typeof SPACING;
	/** Sets paper, ink, type, radius and the structural style; the model only brings the brand colors. */
	personality?: PersonalityName;
}

export const DEFAULT_THEME: Theme = {
	primary: "#1f6f4a",
	accent: "#f2b134",
	background: "#fbf8f2",
	surface: "#ffffff",
	text: "#1c1917",
	muted: "#6b6259",
	radius: 18,
	fontHeading: "Fraunces",
	fontBody: "Inter",
	spacing: "normal",
};

/** A deco page block. `theme` is our extra top-level key (deco ignores unknown keys). */
export interface Page {
	name: string;
	__resolveType: "website/pages/Page.tsx";
	path: string;
	seo: {
		__resolveType: "website/sections/Seo/SeoV2.tsx";
		title: string;
		description: string;
		image?: string;
		noIndexing: boolean;
	};
	theme?: Partial<Theme>;
	sections: ({ __resolveType: string } & Record<string, unknown>)[];
}

/** Any input → a valid, readable theme (bad colors, fonts or contrast fall back). */
export function normalizeTheme(t: any = {}): Theme {
	const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
	if (t.personality && t.personality in PERSONALITIES) return withPersonality(t, t.personality as PersonalityName, hex);
	const background = hex(t.background, DEFAULT_THEME.background);
	const dark = luminance(background) < 0.3;
	let text = hex(t.text, dark ? "#f4f1ec" : DEFAULT_THEME.text);
	if (contrast(text, background) < 7) text = dark ? "#f4f1ec" : "#1a1714";
	let muted = hex(t.muted, "");
	if (!muted || contrast(muted, background) < 4.5) muted = dark ? "#b9b2a8" : "#5f574f";
	const primary = hex(t.primary, DEFAULT_THEME.primary);
	let primaryContrast = hex(t.primaryContrast, "");
	if (!primaryContrast || contrast(primaryContrast, primary) < 4.5) primaryContrast = onColor(primary);
	const radius = Number(t.radius);
	return {
		primary,
		primaryContrast,
		accent: hex(t.accent, DEFAULT_THEME.accent),
		background,
		surface: hex(t.surface, dark ? background : "#ffffff"),
		text,
		muted,
		radius: Number.isFinite(radius) ? Math.max(0, Math.min(28, Math.round(radius))) : DEFAULT_THEME.radius,
		fontHeading: HEADING_FONTS.includes(t.fontHeading) ? t.fontHeading : DEFAULT_THEME.fontHeading,
		fontBody: BODY_FONTS.includes(t.fontBody) ? t.fontBody : DEFAULT_THEME.fontBody,
		spacing: t.spacing in SPACING ? t.spacing : "normal",
	};
}

/**
 * Personality theme: paper, ink, fonts (from its short list), radius and spacing come from the
 * personality; primary/accent from the input. The paper takes a hint of the primary, and the
 * primary is pushed until it reads on the paper, so any brand color works.
 */
function withPersonality(t: any, name: PersonalityName, hex: (v: unknown, d: string) => string): Theme {
	const p = PERSONALITIES[name];
	const pal = p.palette;
	const dark = luminance(pal.background) < 0.3;
	let primary = hex(t.primary, pal.primary);
	for (let i = 0; i < 12 && contrast(primary, pal.background) < 3.2; i++) primary = mix(primary, pal.text, 0.18);
	let accent = hex(t.accent, pal.accent);
	if (contrast(accent, primary) < 1.6) accent = pal.accent;
	const background = mix(pal.background, primary, pal.tint);
	return {
		personality: name,
		primary,
		primaryContrast: onColor(primary),
		accent,
		background,
		surface: dark ? mix(pal.surface, primary, pal.tint) : pal.surface,
		text: pal.text,
		muted: pal.muted,
		radius: p.radius,
		fontHeading: (p.heading as string[]).includes(t.fontHeading) ? t.fontHeading : p.heading[0]!,
		fontBody: (p.body as string[]).includes(t.fontBody) ? t.fontBody : p.body[0]!,
		spacing: p.spacing,
	};
}

/** Mix two #rrggbb colors (t = share of b). */
export function mix(a: string, b: string, t: number): string {
	const c = (h: string, i: number) => Number.parseInt(h.slice(i, i + 2), 16);
	return `#${[1, 3, 5].map((i) => Math.round(c(a, i) * (1 - t) + c(b, i) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** Google Fonts URL for the two families, only the weights in use. */
function fontsUrl(heading: string, body: string): string {
	const spec = (f: string) => FONT_SPECS[f] ?? `${f.replaceAll(" ", "+")}:wght@400;600;700`;
	return `https://fonts.googleapis.com/css2?family=${spec(heading)}${body === heading ? "" : `&family=${spec(body)}`}&display=swap`;
}

export async function renderPage(page: Page): Promise<string> {
	const t = normalizeTheme(page.theme);
	const used = new Set<string>();
	const parts: string[] = [];
	for (const { __resolveType: type, ...props } of page.sections) {
		const mod = SECTIONS[type];
		if (!mod) continue; // unknown section: skipped
		let p: Record<string, unknown> = props;
		if (mod === Custom) p = { ...p, html: await Custom.sanitizeHtml(String(p.html ?? "")) };
		if (mod === Footer) p = { ...p, preview: page.seo.noIndexing }; // the ribbon follows noindex, whatever the block says
		try {
			const out = mod.default(p);
			if (out == null || out === false || out === "") continue; // a section can decide it has nothing worth showing
			parts.push(String(out));
			used.add(type);
		} catch (err) {
			console.error("section failed to render", { type, err: String(err) }); // bad props from an edit: skip it
		}
	}
	const { seo } = page;
	const f = pageFacts(page);
	const bar = mobileBar(f);
	const fonts = fontsUrl(t.fontHeading, t.fontBody);
	const dark = luminance(t.background) < 0.3;
	const persona = t.personality ? PERSONALITIES[t.personality] : undefined;
	const weight = SINGLE_WEIGHT.has(t.fontHeading) ? 400 : (persona?.weight ?? 700);
	const bodyClass = [persona ? `p-${t.personality}` : "", bar ? "has-mbar" : ""].filter(Boolean).join(" ");

	return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(seo.title)}</title>
<meta name="description" content="${esc(seo.description)}">
${seo.noIndexing ? '<meta name="robots" content="noindex,nofollow">\n' : ""}<meta name="theme-color" content="${t.background}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(seo.title)}">
<meta property="og:description" content="${esc(seo.description)}">
${seo.image ? `<meta property="og:image" content="${esc(seo.image)}">\n<meta name="twitter:card" content="summary_large_image">\n` : ""}<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(favicon(page.name, t.primary, t.primaryContrast!))}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(fonts)}">
<script type="application/ld+json">${jsonLd(page, f)}</script>
<style>
:root{--primary:${t.primary};--primary-contrast:${t.primaryContrast};--accent:${t.accent};--accent-contrast:${onColor(t.accent)};--bg:${t.background};--surface:${t.surface};--text:${t.text};--muted:${t.muted};--radius:${t.radius}px;--space:${SPACING[t.spacing]}px;--font-heading:"${t.fontHeading}",${fallbackFor(t.fontHeading)};--font-body:"${t.fontBody}",system-ui,-apple-system,sans-serif;--h-w:${weight};color-scheme:${dark ? "dark" : "light"}}
${BASE}${persona ? `:root{${persona.vars}}${persona.css}` : ""}
${[...used].map((k) => SECTIONS[k].css).join("")}
</style>
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
${parts.join("\n")}
${bar}${f.hours ? `<script>${OPEN_SCRIPT}</script>` : ""}
</body>
</html>`;
}

// Derived tokens + fixed ones (photo scrim, stars, the Herói ribbon) live here, once; then the shared primitives.
const BASE = `
:root{--h-lh:1.08;--h-tr:-.01em;--h-case:none;--h1:clamp(40px,8.6vw,80px);--h2:clamp(32px,5vw,50px);--btn-r:calc(var(--radius)*3);--img-r:calc(var(--radius)*1.4);--card-r:var(--radius);--shadow:0 30px 60px -32px var(--scrim);--shadow-sm:0 18px 36px -28px var(--scrim);--card-bg:var(--surface);--card-bd:1px solid var(--line);--eb-case:uppercase;--eb-tr:.12em;--eb-size:13px;--eb-font:var(--font-body);--eb-style:normal}
:root{--line:color-mix(in srgb,var(--text) 13%,transparent);--tint:color-mix(in srgb,var(--primary) 7%,var(--bg));--accent-ink:color-mix(in srgb,var(--accent) 55%,var(--text));--on-photo:#fff;--scrim:rgb(14 11 8/.8);--star:#f5a623;--hb-yellow:#ffd400;--hb-yellow-2:#ffc700;--hb-ink:#111;--ok:#1f9d55;--sec-y:calc(var(--space)*10)}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--text)}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{font:400 17px/1.6 var(--font-body);-webkit-font-smoothing:antialiased;overflow-x:clip}
img{display:block;max-width:100%}
a{color:inherit}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
h1,h2,h3{margin:0;font-family:var(--font-heading);font-weight:var(--h-w);line-height:var(--h-lh);letter-spacing:var(--h-tr);text-wrap:balance}
h1,h2{text-transform:var(--h-case)}
@media (max-width:480px){h1,h2{hyphens:auto;overflow-wrap:break-word}}
p,li,blockquote{text-wrap:pretty}
.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
.sec{padding:var(--sec-y) 0}
.sec-tint{background:var(--tint)}
.sec-tint+.sec-tint{padding-top:0}
.sec h2{max-width:20ch;margin-bottom:calc(var(--space)*3.5);font-size:var(--h2)}
.eyebrow{margin:0 0 calc(var(--space)*1.5);font:var(--eb-style) 600 var(--eb-size)/1.3 var(--eb-font);letter-spacing:var(--eb-tr);text-transform:var(--eb-case);color:var(--primary)}
.lead{margin:calc(var(--space)*2) 0 0;font-size:clamp(18px,2.2vw,21px);opacity:.92}
.prose{max-width:60ch;margin:0 0 calc(var(--space)*2);font-size:clamp(17px,1.9vw,19px)}
.chips{list-style:none;display:flex;flex-wrap:wrap;gap:var(--space);margin:calc(var(--space)*2.75) 0 0;padding:0}
.chips li{padding:8px 14px;border-radius:var(--btn-r);background:var(--card-bg);border:1px solid var(--line);font-size:15px;font-weight:500}
.actions{display:flex;flex-wrap:wrap;gap:calc(var(--space)*1.5)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:0 calc(var(--space)*3);border:2px solid transparent;border-radius:var(--btn-r);background:var(--primary);color:var(--primary-contrast);font:600 17px/1 var(--font-body);text-decoration:none;transition:transform .15s}
.btn:hover{transform:translateY(-2px)}
.btn-sm{min-height:44px;padding:0 calc(var(--space)*2);font-size:15px}
.btn-ghost{background:transparent;color:inherit;border-color:color-mix(in srgb,currentColor 55%,transparent)}
.btn-outline{margin-top:calc(var(--space)*3);background:transparent;color:var(--text);border-color:var(--line)}
.chip-rating{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;margin:calc(var(--space)*3) 0 0;padding:7px 14px;border-radius:99px;background:color-mix(in srgb,currentColor 11%,transparent);font-size:15px}
.chip-rating span{opacity:.8}
.stars{position:relative;display:inline-block;line-height:1;letter-spacing:2px;color:color-mix(in srgb,currentColor 25%,transparent)}
.stars::before{content:"★★★★★"}
.stars>i{position:absolute;inset:0 auto 0 0;width:var(--fill);overflow:hidden;white-space:nowrap;font-style:normal;color:var(--star)}
.hb-ribbon{margin:0;padding:14px 20px calc(14px + env(safe-area-inset-bottom));text-align:center;background:repeating-linear-gradient(-45deg,var(--hb-yellow) 0 18px,var(--hb-yellow-2) 18px 36px);color:var(--hb-ink);font:700 14px var(--font-body)}
.hb-ribbon a{text-decoration:none}
.open-now{display:inline-flex;align-items:center;gap:8px;font-weight:600}
.open-now::before{content:"";width:9px;height:9px;border-radius:50%;background:currentColor;opacity:.35}
.open-now.is-open::before{opacity:1;background:var(--ok)}
.mbar{position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:30;display:flex;gap:6px;padding:6px;border-radius:calc(var(--radius) * .7 + 10px);background:var(--surface);color:var(--text);border:1px solid var(--line);box-shadow:0 14px 34px -12px var(--scrim)}
.mbar a{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:52px;border-radius:calc(var(--radius) * .7 + 4px);font:600 13px/1.1 var(--font-body);text-decoration:none}
.mbar a.mbar-main{flex:2.2;flex-direction:row;gap:10px;background:var(--primary);color:var(--primary-contrast);font-size:16px}
body.has-mbar{padding-bottom:84px}
@media (min-width:760px){:root{--sec-y:calc(var(--space)*14)}.wrap{padding:0 32px}.mbar{display:none}body.has-mbar{padding-bottom:0}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.btn{transition:none}}
`;

type Facts = { name: string; whatsapp?: string; phone?: string; address?: string; mapsUrl?: string; rating?: number; reviews?: number; photo?: string; hours?: { days: string; time: string }[]; kind?: string };

/** The business facts spread over the sections (first one wins), for the bar, JSON-LD and the open-now script. */
function pageFacts(page: Page): Facts {
	const f: Record<string, unknown> = { name: page.name };
	for (const s of page.sections as Record<string, unknown>[]) {
		for (const k of ["whatsapp", "phone", "address", "mapsUrl", "rating", "reviews", "photo"]) if (f[k] == null && s[k] != null && s[k] !== "") f[k] = s[k];
		if (!f.hours && Array.isArray(s.hours) && s.hours.length) f.hours = s.hours;
		if (!f.kind && s.__resolveType === "site/sections/Hero.tsx" && typeof s.eyebrow === "string") f.kind = s.eyebrow;
	}
	return f as Facts;
}

/** Phone-only bottom bar: WhatsApp (or call) big, plus call and directions. Hidden from 760px up. */
function mobileBar(f: Facts): string {
	const links: string[] = [];
	const dir = f.mapsUrl || (f.address ? mapsSearch(f.address) : undefined);
	if (f.whatsapp) links.push(`<a class="mbar-main" href="${esc(waLink(f.whatsapp, f.name))}" target="_blank" rel="noopener">${WhatsIcon({ size: 22 })}WhatsApp</a>`);
	else if (f.phone) links.push(`<a class="mbar-main" href="${esc(telLink(f.phone))}">${PhoneIcon()}Ligar</a>`);
	if (f.whatsapp && f.phone) links.push(`<a href="${esc(telLink(f.phone))}">${PhoneIcon()}Ligar</a>`);
	if (dir) links.push(`<a href="${esc(dir)}" target="_blank" rel="noopener">${PinIcon()}Rotas</a>`);
	return links.length ? `<nav class="mbar" aria-label="Contato rápido">${links.join("")}</nav>\n` : "";
}

const SCHEMA_TYPES: [RegExp, string][] = [
	[/restaur|pizz|cantina|trattoria|bistr/i, "Restaurant"],
	[/padar|confeit|bakery/i, "Bakery"],
	[/caf[eé]/i, "CafeOrCoffeeShop"],
	[/\bbar\b|boteco|chopp/i, "BarOrPub"],
	[/barb/i, "BarberShop"],
	[/sal[aã]o|beleza|cabel|manicure|unha|est[eé]tica/i, "BeautySalon"],
	[/oficina|mec[aâ]n|auto/i, "AutoRepair"],
	[/chavei|serralh/i, "Locksmith"],
];

/** schema.org LocalBusiness from the facts: name, phone, address, rating, photo, map. No invented fields. */
function jsonLd(page: Page, f: Facts): string {
	const type = SCHEMA_TYPES.find(([re]) => re.test(`${f.kind ?? ""} ${page.seo.title}`))?.[1] ?? "LocalBusiness";
	const ld: Record<string, unknown> = { "@context": "https://schema.org", "@type": type, name: f.name, description: page.seo.description };
	if (f.photo || page.seo.image) ld.image = f.photo || page.seo.image;
	if (f.phone || f.whatsapp) ld.telephone = f.phone || f.whatsapp;
	if (f.address) ld.address = { "@type": "PostalAddress", streetAddress: f.address, addressCountry: "BR" };
	if (f.mapsUrl) ld.hasMap = f.mapsUrl;
	if (f.rating && f.reviews) ld.aggregateRating = { "@type": "AggregateRating", ratingValue: f.rating, reviewCount: f.reviews, bestRating: 5 };
	return JSON.stringify(ld).replace(/</g, "\\u003c");
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Relative luminance (0 dark … 1 light) of #rrggbb. */
export function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
	const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
	return (x! + 0.05) / (y! + 0.05);
};
/** Black or white, whichever reads better on `hex`. */
const onColor = (hex: string) => (contrast("#111111", hex) >= contrast("#ffffff", hex) ? "#111111" : "#ffffff");

const favicon = (name: string, bg: string, fg: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${bg}"/><text x="32" y="44" font-family="Georgia,serif" font-size="36" font-weight="700" text-anchor="middle" fill="${fg}">${esc(name.trim().charAt(0).toUpperCase())}</text></svg>`;
