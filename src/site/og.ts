// The link preview (og:image) of a generated site: a 1200×630 card in the site's own colors and fonts
// (name, kind · neighbourhood, Google rating, the first photo), screenshotted with Browser Rendering into
// R2 sites/<slug>/og.jpg. Made right after publishing, while the Places photo URL is still fresh (they
// expire); a site without one gets it on the first request (index.ts), from its pages-home.json.
import type { Env } from "../db.ts";
import { SITE_DOMAIN } from "./generate.ts";
import { normalizeTheme, onColor, type Page } from "./render.ts";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const ogKey = (slug: string) => `sites/${slug}/og.jpg`;

export interface OgFacts {
	name: string;
	/** "Padaria · Tijuca" */
	tagline?: string;
	rating?: number;
	reviews?: number;
	photo?: string;
	/** Shown at the bottom, e.g. "padaria-x.heroidobairro.com.br" */
	domain: string;
}

const HERO = "site/sections/Hero.tsx";
const FOOTER = "site/sections/Footer.tsx";
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

/** What the card shows, from the stored page block (so edits in the Site Editor carry over). */
export function ogFacts(page: Page, domain: string): OgFacts {
	const hero = page.sections.find((s) => s.__resolveType === HERO) ?? {};
	const footer = page.sections.find((s) => s.__resolveType === FOOTER) ?? {};
	const rating = num((hero as any).rating);
	return {
		name: str((hero as any).name) ?? page.name,
		tagline: str((hero as any).eyebrow) ?? str((footer as any).tagline),
		rating: rating && Math.min(5, rating),
		reviews: rating ? num((hero as any).reviews) : undefined,
		photo: str((hero as any).photo)?.startsWith("https://") ? str((hero as any).photo) : undefined,
		domain,
	};
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fmt = (n: number) => n.toFixed(1).replace(".", ",");
const count = (n: number) => n.toLocaleString("pt-BR");

/** The card as a standalone page, OG_WIDTH × OG_HEIGHT. A dead photo URL (expired) falls back to the initial. */
export function ogHtml(f: OgFacts, theme: Page["theme"]): string {
	const t = normalizeTheme(theme);
	const ink = t.primaryContrast!;
	// The gradient moves away from the text color, so contrast only grows.
	const deep = `color-mix(in srgb,${t.primary} 62%,${ink === "#ffffff" ? "#000" : "#fff"})`;
	const glow = ink === "#ffffff" ? 70 : 28; // on a light primary a strong accent glow turns muddy
	const len = f.name.length;
	const size = len <= 12 ? 112 : len <= 20 ? 92 : len <= 32 ? 74 : 60;
	const family = (n: string, w: string) => `family=${n.replaceAll(" ", "+")}:wght@${w}`;
	const fonts = `https://fonts.googleapis.com/css2?${family(t.fontHeading, "700")}${t.fontBody === t.fontHeading ? "" : `&${family(t.fontBody, "500;600")}`}&display=block`;
	const fill = f.rating ? Math.max(0, Math.min(100, (f.rating / 5) * 100)) : 0;
	const initial = esc(f.name.trim().charAt(0).toUpperCase());

	return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<link rel="stylesheet" href="${esc(fonts)}">
<style>
*{box-sizing:border-box;margin:0}
html,body{width:${OG_WIDTH}px;height:${OG_HEIGHT}px;overflow:hidden}
body{position:relative;display:flex;align-items:center;gap:56px;padding:64px 72px;color:${ink};font:500 28px/1.3 "${t.fontBody}",system-ui,sans-serif;-webkit-font-smoothing:antialiased;
background:radial-gradient(circle at 88% 8%,color-mix(in srgb,${t.accent} ${glow}%,transparent),transparent 46%),radial-gradient(circle at 6% 104%,color-mix(in srgb,${t.accent} ${Math.round(glow / 2)}%,transparent),transparent 40%),linear-gradient(135deg,${t.primary},${deep})}
body::before{content:"";position:absolute;inset:0;background:repeating-radial-gradient(circle at 100% 100%,transparent 0 38px,color-mix(in srgb,${ink} 5%,transparent) 38px 40px);pointer-events:none}
.copy{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;height:100%}
.tag{display:inline-flex;align-self:flex-start;padding:10px 20px;border-radius:99px;background:color-mix(in srgb,${ink} 14%,transparent);font-weight:600;font-size:24px;letter-spacing:.06em;text-transform:uppercase}
h1{margin:auto 0 0;font:700 ${size}px/1.02 "${t.fontHeading}",Georgia,serif;letter-spacing:-.02em;text-wrap:balance;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.rating{display:inline-flex;align-items:center;gap:14px;align-self:flex-start;margin-top:30px;padding:14px 24px;border-radius:20px;background:${t.surface};color:${t.text};box-shadow:0 10px 30px rgb(0 0 0/.18)}
.rating b{font-size:34px;font-weight:700}
.rating span{color:${t.muted};font-size:24px}
.stars{position:relative;font-size:32px;letter-spacing:3px;line-height:1;color:color-mix(in srgb,${t.text} 18%,transparent)}
.stars::before{content:"★★★★★"}
.stars i{position:absolute;inset:0 auto 0 0;width:${fill}%;overflow:hidden;white-space:nowrap;font-style:normal;color:#f5a623}
.domain{margin-top:auto;padding-top:26px;font-size:24px;font-weight:600;opacity:.82}
.photo{position:relative;flex:none;display:block;width:400px;height:480px;object-fit:cover;border-radius:${Math.max(18, t.radius * 1.4)}px;border:10px solid ${t.surface};background:${t.surface};box-shadow:0 24px 60px rgb(0 0 0/.32);transform:rotate(2.5deg)}
.has-photo .letter,.no-photo .photo{display:none}
.letter{position:relative;flex:none;display:grid;place-items:center;width:340px;height:340px;border-radius:50%;background:${t.accent};color:${onColor(t.accent)};font:700 200px/1 "${t.fontHeading}",Georgia,serif;box-shadow:0 24px 60px rgb(0 0 0/.25)}
</style></head>
<body class="${f.photo ? "has-photo" : "no-photo"}">
<div class="copy">
${f.tagline ? `<p class="tag">${esc(f.tagline)}</p>` : ""}
<h1>${esc(f.name)}</h1>
${f.rating ? `<p class="rating"><span class="stars"><i>★★★★★</i></span><b>${fmt(f.rating)}</b>${f.reviews ? `<span>${count(f.reviews)} avaliações no Google</span>` : ""}</p>` : ""}
<p class="domain">${esc(f.domain)}</p>
</div>
${f.photo ? `<img class="photo" src="${esc(f.photo)}" alt="" onerror="document.body.className='no-photo'">` : ""}<div class="letter">${initial}</div>
</body></html>`;
}

import { type Deck, deckOgHtml } from "./deck.ts";
import { type Card, holoOgHtml } from "./holo.ts";
import { base64 } from "../make.ts";

/** HTML → JPEG with Browser Rendering. Undefined without the BROWSER binding. */
export async function screenshot(env: Env, html: string): Promise<Uint8Array | undefined> {
	if (!env.BROWSER) return;
	const { default: puppeteer } = await import("@cloudflare/puppeteer");
	const browser = await puppeteer.launch(env.BROWSER as any);
	try {
		const page = await browser.newPage();
		await page.setViewport({ width: OG_WIDTH, height: OG_HEIGHT, deviceScaleFactor: 1 });
		await page.setContent(html, { waitUntil: "load", timeout: 10_000 });
		await page.waitForNetworkIdle({ idleTime: 300, timeout: 6_000 }).catch(() => {}); // the photo and the fonts
		await page.evaluate("document.fonts.ready").catch(() => {});
		return (await page.screenshot({ type: "jpeg", quality: 86 })) as Uint8Array;
	} finally {
		await browser.close().catch(() => {});
	}
}

/**
 * The site's card into R2 from its stored page. Never throws: no browser, no page or a failed render
 * just leave the site without its own preview image (index.ts tries again on the first request).
 */
export async function publishOg(env: Env, slug: string): Promise<Uint8Array | undefined> {
	try {
		if (!env.BROWSER) return;
		const obj = await env.SITES?.get(`sites/${slug}/pages-home.json`);
		let html: string | undefined;
		if (obj) {
			const page = (await obj.json()) as Page;
			html = ogHtml(ogFacts(page, `${slug}.${SITE_DOMAIN}`), page.theme);
		} else {
			// Slides (deck.ts): the card is the first slide.
			const deck = await env.SITES?.get(`sites/${slug}/deck.json`);
			if (deck) html = deckOgHtml((await deck.json()) as Deck);
			// Holographic cards (holo.ts): the card tilted, its photo inlined (no fetch from the browser).
			const holo = deck ? null : await env.SITES?.get(`sites/${slug}/holo.json`);
			if (holo) {
				const photo = await env.SITES?.get(`sites/${slug}/photo.jpg`);
				const src = photo ? `data:${photo.httpMetadata?.contentType ?? "image/jpeg"};base64,${base64(new Uint8Array(await photo.arrayBuffer()))}` : undefined;
				html = holoOgHtml((await holo.json()) as Card, src);
			}
		}
		if (!html) return;
		const jpg = await screenshot(env, html);
		if (jpg) await env.SITES!.put(ogKey(slug), jpg, { httpMetadata: { contentType: "image/jpeg" } });
		return jpg;
	} catch (err) {
		console.error("og image failed", { slug, err: String(err) });
	}
}
