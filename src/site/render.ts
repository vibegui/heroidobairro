// deco page block JSON → one static HTML string. No client JS. The theme becomes CSS custom
// properties once, here; sections only ever use var(--…), and only the CSS of the sections used ships.
import * as About from "./sections/About.tsx";
import * as Cta from "./sections/Cta.tsx";
import * as Badges from "./sections/Badges.tsx";
import * as Custom from "./sections/Custom.tsx";
import * as Divider from "./sections/Divider.tsx";
import * as Faq from "./sections/Faq.tsx";
import * as Schedule from "./sections/Schedule.tsx";
import * as Stats from "./sections/Stats.tsx";
import * as Team from "./sections/Team.tsx";
import * as Timeline from "./sections/Timeline.tsx";
import * as Footer from "./sections/Footer.tsx";
import * as Gallery from "./sections/Gallery.tsx";
import * as Header from "./sections/Header.tsx";
import * as Hero from "./sections/Hero.tsx";
import * as LocationHours from "./sections/LocationHours.tsx";
import * as Marquee from "./sections/Marquee.tsx";
import * as Reviews from "./sections/Reviews.tsx";
import * as Services from "./sections/Services.tsx";
import { shiftL } from "./color.ts";
import { OPEN_SCRIPT } from "./hours.ts";
import { FONT_SPECS, fallbackFor, PERSONALITIES, type Personality, type PersonalityName, POSTER_K, SINGLE_WEIGHT } from "./personality.ts";
import { mapsSearch, PhoneIcon, PinIcon, STICKER_CSS, telLink, WhatsIcon, waLink } from "./ui.tsx";
import { PILL_CSS, pillHtml } from "./pill.ts";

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
	"site/sections/Marquee.tsx": Marquee,
	"site/sections/Stats.tsx": Stats,
	"site/sections/Faq.tsx": Faq,
	"site/sections/Timeline.tsx": Timeline,
	"site/sections/Team.tsx": Team,
	"site/sections/Schedule.tsx": Schedule,
	"site/sections/Badges.tsx": Badges,
	"site/sections/Divider.tsx": Divider,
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
	const raw = hex(t.background, DEFAULT_THEME.background);
	// A mid-tone page can't hold 7:1 text in any color: push it toward light or dark first (hue kept).
	const background = ensureContrast(raw, [luminance(raw) < 0.18 ? "#f4f1ec" : "#1a1714"], 8);
	const dark = luminance(background) < 0.3;
	let text = hex(t.text, dark ? "#f4f1ec" : DEFAULT_THEME.text);
	if (contrast(text, background) < 7) text = dark ? "#f4f1ec" : "#1a1714";
	let muted = hex(t.muted, "");
	if (!muted || contrast(muted, background) < 4.5) muted = dark ? "#b9b2a8" : "#5f574f";
	const primary = hex(t.primary, DEFAULT_THEME.primary);
	let primaryContrast = hex(t.primaryContrast, "");
	if (!primaryContrast || contrast(primaryContrast, primary) < 4.5) primaryContrast = onColor(primary);
	const radius = Number(t.radius);
	return guard({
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
	});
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
	// Move only the lightness (OKLCH) until it reads on the paper: the brand's hue and chroma stay.
	for (let i = 0; i < 20 && contrast(primary, pal.background) < 3.2; i++) primary = shiftL(primary, dark ? 1 : -1);
	let accent = hex(t.accent, pal.accent);
	if (contrast(accent, primary) < 1.6) accent = pal.accent;
	const background = mix(pal.background, primary, pal.tint);
	return guard({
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
	});
}

/**
 * Every text/background pair the CSS uses, made readable (WCAG AA: 4.5 text, 3 UI) by moving only
 * the lightness (OKLCH), so brand colors keep their hue. Text ≥7 and muted ≥4.5 on every surface
 * text sits on (page, cards, --tint); primary ≥3 on the page (buttons, focus ring); the pair's
 * contrast color ≥4.5 on primary/accent.
 */
function guard(t: Theme): Theme {
	const surfaces = [t.background, t.surface, tintOf(t)];
	const primary = ensureContrast(t.primary, [t.background, t.surface], 3);
	const primaryContrast = t.primaryContrast && contrast(t.primaryContrast, primary) >= 4.5 ? t.primaryContrast : onColor(primary);
	return { ...t, primary, primaryContrast, text: ensureContrast(t.text, surfaces, 7), muted: ensureContrast(t.muted, surfaces, 4.5) };
}

/** --tint (7% primary on the page), as the browser's color-mix computes it. */
const tintOf = (t: Theme) => mix(t.background, t.primary, 0.07);

/** Lightness of `fg` moved (hue kept) until it reaches `min` on every bg; black/white as a last resort. */
export function ensureContrast(fg: string, bgs: string[], min: number): string {
	const worst = (c: string) => Math.min(...bgs.map((b) => contrast(c, b)));
	const dir = worst("#ffffff") > worst("#000000") ? 1 : -1;
	let c = fg;
	for (let i = 0; i < 25 && worst(c) < min; i++) c = shiftL(c, dir);
	return worst(c) >= min ? c : dir > 0 ? "#ffffff" : "#000000";
}

/** The derived vars the CSS uses, each checked for contrast (see test/contrast.test.ts). */
export function derivedColors(t: Theme) {
	// --wash: accent over the page, as a section background under --text/--muted (feira, delicado).
	let share = 0.4;
	let wash = mix(t.background, t.accent, share);
	while (share > 0 && (contrast(t.text, wash) < 7 || contrast(t.muted, wash) < 4.5)) wash = mix(t.background, t.accent, (share -= 0.05));
	return {
		accentContrast: onColor(t.accent),
		wash,
		// accent as text: on the page/cards (--accent-ink) and on an ink-colored board (--accent-on-text)
		accentInk: ensureContrast(mix(t.text, t.accent, 0.55), [t.background, t.surface, tintOf(t)], 4.5),
		accentOnText: ensureContrast(t.accent, [t.text], 4.5),
		primaryInk: ensureContrast(t.primary, [t.background, t.surface, tintOf(t)], 4.5),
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
	const d = derivedColors(t);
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
	const mbarStyle = (persona as Personality | undefined)?.mbar;
	const bodyClass = [persona ? `p-${t.personality}` : "", bar ? "has-mbar" : "", page.seo.noIndexing ? "hb-prev" : "", bar && mbarStyle && mbarStyle !== "pill" ? `mbar-${mbarStyle}` : ""].filter(Boolean).join(" ");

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
${seo.image ? `<meta property="og:image" content="${esc(seo.image)}">\n${seo.image.endsWith("/og.jpg") ? `<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="${esc(page.name)}">\n` : ""}<meta name="twitter:card" content="summary_large_image">\n` : ""}<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(favicon(page.name, t.primary, t.primaryContrast!))}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(fonts)}">
<script type="application/ld+json">${jsonLd(page, f)}</script>
<style>
:root{--primary:${t.primary};--primary-contrast:${t.primaryContrast};--accent:${t.accent};--accent-contrast:${d.accentContrast};--accent-ink:${d.accentInk};--primary-ink:${d.primaryInk};--accent-on-text:${d.accentOnText};--wash:${d.wash};--bg:${t.background};--surface:${t.surface};--text:${t.text};--muted:${t.muted};--radius:${t.radius}px;--space:${SPACING[t.spacing]}px;--font-heading:"${t.fontHeading}",${fallbackFor(t.fontHeading)};--font-body:"${t.fontBody}",system-ui,-apple-system,sans-serif;--h-w:${weight};--poster-k:${POSTER_K[t.fontHeading] ?? 0.86};color-scheme:${dark ? "dark" : "light"}}
${BASE}${STICKER_CSS}${persona ? `:root{${persona.vars}}${persona.css}` : ""}
${[...used].map((k) => SECTIONS[k].css).join("")}${page.seo.noIndexing ? PILL_CSS : ""}
</style>
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
${parts.join("\n")}
${bar}${page.seo.noIndexing ? pillHtml() : ""}${f.hours ? `<script>${OPEN_SCRIPT}</script>` : ""}
</body>
</html>`;
}

// Derived tokens + fixed ones (photo scrim, the Herói ribbon) live here, once; then the shared primitives.
// Spacing: one scale, all multiples of --space (7/8/9.5px by personality density), named by size:
// --s1 .5 · --s2 1 · --s3 1.5 · --s4 2 · --s5 3 · --s6 4 · --s7 6 · --s8 8 · --s9 12 · --s10 16.
// Every section uses the same gutter (--gutter), the same max width and the same vertical rhythm (--sec-y).
const BASE = `
:root{--s1:calc(var(--space)*.5);--s2:var(--space);--s3:calc(var(--space)*1.5);--s4:calc(var(--space)*2);--s5:calc(var(--space)*3);--s6:calc(var(--space)*4);--s7:calc(var(--space)*6);--s8:calc(var(--space)*8);--s9:calc(var(--space)*12);--s10:calc(var(--space)*16);--gutter:20px;--maxw:1200px;--sec-y:var(--s8)}
:root{--h-lh:1.04;--h-tr:-.015em;--h-case:none;--h1:clamp(44px,7.4vw,96px);--h2:clamp(30px,4.4vw,56px);--h3:clamp(20px,2vw,23px);--btn-r:999px;--img-r:calc(var(--radius)*1.2);--card-r:var(--radius);--shadow:0 24px 48px -28px var(--scrim);--card-bg:var(--surface);--card-bd:1px solid var(--line)}
:root{--line:color-mix(in srgb,var(--text) 14%,transparent);--line-strong:color-mix(in srgb,var(--text) 32%,transparent);--tint:color-mix(in srgb,var(--primary) 7%,var(--bg));--on-photo:#fff;--scrim:rgb(14 11 8/.8);--hb-yellow:#ffd400;--hb-yellow-2:#ffc700;--hb-ink:#111;--logo-bg:#fff;--ok:#1f9d55}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--text)}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{font:400 17px/1.6 var(--font-body);-webkit-font-smoothing:antialiased;overflow-x:clip;font-variant-numeric:lining-nums}
::selection{background:color-mix(in srgb,var(--primary) 26%,transparent);color:var(--text)}
img{display:block;max-width:100%}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:.2em}
:focus-visible{outline:2px solid var(--primary);outline-offset:3px}
h1,h2,h3{margin:0;font-family:var(--font-heading);font-weight:var(--h-w);line-height:var(--h-lh);letter-spacing:var(--h-tr);text-wrap:balance}
h1,h2{text-transform:var(--h-case)}
h3{font-size:var(--h3);line-height:1.2}
@media (max-width:480px){h1,h2{overflow-wrap:break-word}}
p,li,blockquote{text-wrap:pretty}
.wrap{max-width:calc(var(--maxw) + var(--gutter)*2);margin:0 auto;padding:0 var(--gutter)}
.sec{padding:var(--sec-y) 0}
.sec-tint{background:var(--tint)}
.sec-tint+.sec-tint{padding-top:0}
.sec h2{max-width:18ch;margin-bottom:var(--s6);font-size:var(--h2)}
.lead{margin:var(--s4) 0 0;font-size:clamp(18px,2vw,20px);line-height:1.5;max-width:44ch}
.prose{max-width:62ch;margin:0 0 var(--s4);font-size:clamp(17px,1.7vw,18px)}
.prose:last-child{margin-bottom:0}
.muted{color:var(--muted)}
.ico{flex:none;display:block}
.actions{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s3)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--s2);min-height:48px;padding:0 var(--s5);border:1.5px solid transparent;border-radius:var(--btn-r);background:var(--primary);color:var(--primary-contrast);font:600 16px/1 var(--font-body);text-decoration:none;white-space:nowrap;transition:transform .2s cubic-bezier(.2,.8,.2,1),background-color .2s}
.btn .ico{width:1.2em;height:1.2em}
.btn:hover{transform:translateY(-1px)}
.btn:active{transform:translateY(0)}
.btn-sm{min-height:40px;padding:0 var(--s4);font-size:15px}
.btn-ghost{background:transparent;color:inherit;border-color:currentColor}
.link{display:inline-flex;align-items:center;gap:var(--s1);font-weight:600;text-decoration:underline;text-underline-offset:.25em}
.rating-line{margin:0;color:var(--muted);font-size:15px}
.rating-line b{color:var(--text);font-weight:700}
.hb-ribbon{margin:0;padding:var(--s3) var(--gutter) calc(var(--s3) + env(safe-area-inset-bottom));text-align:center;background:repeating-linear-gradient(-45deg,var(--hb-yellow) 0 18px,var(--hb-yellow-2) 18px 36px);color:var(--hb-ink);font:700 14px var(--font-body)}
.hb-ribbon a{text-decoration:none}
.open-now{display:inline-flex;align-items:center;gap:var(--s2);font-weight:600}
.open-now::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor;opacity:.35}
.open-now.is-open::before{opacity:1;background:var(--ok)}
.mbar{position:fixed;left:var(--s3);right:var(--s3);bottom:calc(var(--s3) + env(safe-area-inset-bottom));z-index:30;display:flex;gap:var(--s1);padding:var(--s1);border-radius:calc(min(var(--radius),16px) + 10px);background:var(--surface);color:var(--text);border:1px solid var(--line);box-shadow:0 14px 34px -14px var(--scrim)}
.mbar a{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:52px;border-radius:calc(min(var(--radius),16px) + 6px);font:600 12px/1.1 var(--font-body);text-decoration:none}
.mbar a .ico{width:20px;height:20px}
.mbar a.mbar-main{flex:2.2;flex-direction:row;gap:var(--s2);background:var(--primary);color:var(--primary-contrast);font-size:16px}
.mbar{transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .2s}
.mbar.is-away{transform:translateY(calc(100% + 24px));opacity:0;pointer-events:none}
body.has-mbar{padding-bottom:84px}
.mbar-full .mbar{left:0;right:0;bottom:0;padding:var(--s1) var(--s2) calc(var(--s1) + env(safe-area-inset-bottom));border:0;border-top:1px solid var(--line);border-radius:0;box-shadow:0 -10px 30px -20px var(--scrim)}
.mbar-full .mbar a,.mbar-full .mbar a.mbar-main{border-radius:min(var(--radius),12px)}
body.mbar-full.has-mbar{padding-bottom:calc(68px + env(safe-area-inset-bottom))}
.mbar-fab .mbar{left:auto;padding:0;border:0;background:transparent;box-shadow:none}
.mbar-fab .mbar a:not(.mbar-main){display:none}
.mbar-fab .mbar a.mbar-main{flex:none;width:62px;height:62px;padding:0;border-radius:50%;font-size:0;box-shadow:0 14px 30px -10px var(--scrim),0 0 0 3px var(--bg)}
.mbar-fab .mbar a.mbar-main .ico{width:28px;height:28px}
body.mbar-fab.has-mbar{padding-bottom:0}
body.has-mbar.hb-prev{--hb-lift:72px}body.mbar-full.has-mbar.hb-prev{--hb-lift:64px}body.mbar-fab.has-mbar.hb-prev{--hb-lift:76px}body.hb-prev:has(.mbar.is-away){--hb-lift:0px}
@media (min-width:760px){body.has-mbar.hb-prev{--hb-lift:0px}:root{--gutter:40px;--sec-y:var(--s9)}.mbar{display:none}body.has-mbar{padding-bottom:0}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.btn,.mbar{transition:none}}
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
	return links.length ? `<nav class="mbar" aria-label="Contato rápido">${links.join("")}</nav>\n<script>${MBAR_SCRIPT}</script>\n` : "";
}

// The bar would sit on the hero's own buttons and address: it stays away while the hero is on screen
// and slides in after. Without JS (or IntersectionObserver) it is simply always there.
const MBAR_SCRIPT = `(function(){var b=document.querySelector(".mbar"),h=document.getElementById("top");if(!b||!h||!("IntersectionObserver" in window))return;b.classList.add("is-away");new IntersectionObserver(function(e){b.classList.toggle("is-away",e[0].isIntersecting)},{rootMargin:"0px 0px -35% 0px"}).observe(h)})()`;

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
export const contrast = (a: string, b: string) => {
	const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
	return (x! + 0.05) / (y! + 0.05);
};
/** Black or white, whichever reads better on `hex`. */
export const onColor = (hex: string) => {
	const best = contrast("#111111", hex) >= contrast("#ffffff", hex) ? "#111111" : "#ffffff";
	return contrast(best, hex) >= 4.5 ? best : "#000000"; // mid tones: pure black always clears 4.5
};

const favicon = (name: string, bg: string, fg: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${bg}"/><text x="32" y="44" font-family="Georgia,serif" font-size="36" font-weight="700" text-anchor="middle" fill="${fg}">${esc(name.trim().charAt(0).toUpperCase())}</text></svg>`;
