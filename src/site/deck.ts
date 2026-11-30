// Slideshow: a PDF, a document or a text the hero sends → ONE model call writes the deck as JSON
// ({template, data} per slide, the shape of Studio's `slides` skill) → one static HTML page in R2, served at
// <slug>.heroidobairro.com.br like a site. No JS: the slides are full-screen blocks with scroll snap (arrows,
// space, PgDn and swipe move one slide), a 16:9 canvas sized in container units, and @page prints one slide
// per page (Ctrl+P → PDF).
import { grant, spend } from "../credits.ts";
import type { Env } from "../db.ts";
import { type ChatMessage, complete } from "../llm.ts";
import { SITE_DOMAIN, RESERVED, siteBase, slugify, tidy } from "./generate.ts";
import { PILL_CSS, pillHtml } from "./pill.ts";

export type Slide =
	| { template: "title"; eyebrow?: string; heading: string; subheading?: string; meta?: string }
	| { template: "section"; number?: string; heading: string; subheading?: string }
	| { template: "bullets"; eyebrow?: string; heading: string; intro?: string; items: string[] }
	| { template: "two-column"; eyebrow?: string; heading: string; left: Column; right: Column }
	| { template: "kpis"; eyebrow?: string; heading: string; kpis: { value: string; label: string }[] }
	| { template: "timeline"; eyebrow?: string; heading: string; steps: { label?: string; title: string; description?: string }[] }
	| { template: "quote"; quote: string; author?: string }
	| { template: "closing"; heading: string; subheading?: string; contact?: string };
interface Column {
	title: string;
	text: string;
}

export const THEMES = ["claro", "escuro", "vibrante"] as const;
export interface Deck {
	title: string;
	theme: (typeof THEMES)[number];
	/** #rrggbb */
	accent: string;
	slides: Slide[];
	preview: boolean;
	/** og:image (the first slide as a card, og.ts). */
	image?: string;
}

const MAX_SLIDES = 16;
const DEFAULT_ACCENT = "#5151cd";

// ---- validation: the model's JSON → a Deck we can render, or null.
const s = (v: unknown, max = 220) => (typeof v === "string" && tidy(v) ? tidy(v).slice(0, max) : undefined);
const list = <T>(v: unknown, f: (x: any) => T | undefined, max = 6) =>
	Array.isArray(v) ? v.map(f).filter((x): x is T => x !== undefined).slice(0, max) : [];
const col = (v: any): Column | undefined => (s(v?.title, 80) && s(v?.text, 500) ? { title: s(v.title, 80)!, text: s(v.text, 500)! } : undefined);

function slide(v: any): Slide | undefined {
	const d = v?.data ?? v ?? {};
	const heading = s(d.heading, 140);
	switch (v?.template) {
		case "title":
			return heading ? { template: "title", heading, eyebrow: s(d.eyebrow, 60), subheading: s(d.subheading), meta: s(d.meta, 100) } : undefined;
		case "section":
			return heading ? { template: "section", heading, number: s(d.number, 4), subheading: s(d.subheading) } : undefined;
		case "bullets": {
			const items = list(d.items, (x) => s(x, 200));
			return heading && items.length ? { template: "bullets", heading, eyebrow: s(d.eyebrow, 60), intro: s(d.intro, 260), items } : undefined;
		}
		case "two-column": {
			const left = col(d.left);
			const right = col(d.right);
			return heading && left && right ? { template: "two-column", heading, eyebrow: s(d.eyebrow, 60), left, right } : undefined;
		}
		case "kpis": {
			const kpis = list(d.kpis, (k) => (s(k?.value, 16) && s(k?.label, 80) ? { value: s(k.value, 16)!, label: s(k.label, 80)! } : undefined), 4);
			return heading && kpis.length ? { template: "kpis", heading, eyebrow: s(d.eyebrow, 60), kpis } : undefined;
		}
		case "timeline": {
			const steps = list(d.steps, (x) => (s(x?.title, 80) ? { title: s(x.title, 80)!, label: s(x.label, 30), description: s(x.description, 200) } : undefined), 5);
			return heading && steps.length ? { template: "timeline", heading, eyebrow: s(d.eyebrow, 60), steps } : undefined;
		}
		case "quote": {
			const quote = s(d.quote, 320);
			return quote ? { template: "quote", quote, author: s(d.author, 80) } : undefined;
		}
		case "closing":
			return heading ? { template: "closing", heading, subheading: s(d.subheading), contact: s(d.contact, 120) } : undefined;
	}
}

/** The model's output → a Deck; null when there is no title or fewer than 2 slides. */
export function cleanDeck(raw: unknown): Omit<Deck, "preview"> | null {
	const r = raw as any;
	const slides = list(r?.slides, slide, MAX_SLIDES);
	const title = s(r?.title, 120) ?? (slides[0] && "heading" in slides[0] ? slides[0].heading : undefined);
	if (!title || slides.length < 2) return null;
	return {
		title,
		theme: THEMES.includes(r?.theme) ? r.theme : "claro",
		accent: /^#[0-9a-f]{6}$/i.test(r?.accent ?? "") ? r.accent.toLowerCase() : DEFAULT_ACCENT,
		slides,
	};
}

// ---- generation

const PROMPT = `Você transforma o material que o usuário mandou (PDF, documento ou texto) numa apresentação web em português do Brasil.
Responda SÓ um objeto JSON:
{"title": "...", "theme": "claro"|"escuro"|"vibrante", "accent": "#rrggbb", "slides": [{"template": "...", "data": {...}}]}

Templates e o "data" de cada um:
- title: {eyebrow?, heading, subheading?, meta?}  (sempre o primeiro slide)
- section: {number?, heading, subheading?}  (abre uma parte)
- bullets: {eyebrow?, heading, intro?, items: [3 a 5 frases curtas]}
- two-column: {eyebrow?, heading, left: {title, text}, right: {title, text}}  (comparação, antes/depois)
- kpis: {eyebrow?, heading, kpis: [2 a 4 {value, label}]}  (só números que estão no material)
- timeline: {eyebrow?, heading, steps: [3 a 5 {label?, title, description?}]}
- quote: {quote, author?}  (só citação que está no material)
- closing: {heading, subheading?, contact?}  (sempre o último slide)

Regras:
- 6 a 12 slides. Um assunto por slide, frases curtas, sem parágrafo longo.
- Fatos, números, nomes e citações vêm SÓ do material. Não invente dado.
- Siga o pedido do usuário (tom, tamanho, foco) quando ele disser.
- accent: a cor da marca se o material mostrar uma; senão uma cor que combine com o assunto.
- theme: "escuro" pra palco/pitch, "vibrante" pra evento/festa, "claro" no resto.
- Sem emoji, sem travessão.`;

export interface DeckSource {
	/** Pasted text or the hero's description. */
	text?: string;
	/** A PDF, base64 (no data: prefix). */
	pdf?: { data: string; filename?: string };
	/** What the hero asked ("slides curtos pro meu pitch"). */
	ask?: string;
}

/** ONE model call → the deck. Without a key or when the model fails: a plain deck from the text (none from a PDF). */
export async function generateDeck(env: Env, src: DeckSource): Promise<Omit<Deck, "preview">> {
	if (env.OPENROUTER_API_KEY) {
		const parts: Exclude<ChatMessage["content"], string> = [];
		if (src.pdf) parts.push({ type: "file", file: { filename: src.pdf.filename || "documento.pdf", file_data: `data:application/pdf;base64,${src.pdf.data}` } });
		parts.push({ type: "text", text: [src.ask && `Pedido do usuário: ${src.ask}`, src.text && `Material:\n${src.text.slice(0, 30_000)}`].filter(Boolean).join("\n\n") || "Faça a apresentação do PDF." });
		try {
			const out = await complete(env, [{ role: "system", content: PROMPT }, { role: "user", content: parts }], { maxTokens: 8000, timeoutMs: 120_000, json: true });
			const deck = out && cleanDeck(JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)));
			if (deck) return deck;
			console.error("deck: model output unusable", { out: out?.slice(0, 300) });
		} catch (err) {
			console.error("deck: model failed", { err: String(err) });
		}
	}
	const deck = templateDeck(src.text ?? "");
	if (!deck) throw new Error("deck: nothing to build from");
	return deck;
}

/** Offline: first line is the title, each paragraph a slide (first sentence heading, rest bullets). */
export function templateDeck(text: string): Omit<Deck, "preview"> | null {
	const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
	const [first, ...rest] = paras;
	if (!first || !rest.length) return null;
	const slides: Slide[] = [{ template: "title", heading: first.split("\n")[0].slice(0, 140) }];
	for (const p of rest.slice(0, MAX_SLIDES - 2)) {
		const lines = p.split(/\n|(?<=[.!?])\s+/).map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
		const [heading, ...items] = lines;
		slides.push(items.length ? { template: "bullets", heading: heading.slice(0, 140), items: items.slice(0, 5).map((i) => i.slice(0, 200)) } : { template: "section", heading: heading.slice(0, 140) });
	}
	slides.push({ template: "closing", heading: "Obrigado" });
	return cleanDeck({ title: slides[0].template === "title" ? slides[0].heading : first, slides });
}

/** Generates and publishes: 1 credit with a contact (refunded if anything fails). */
export async function publishDeck(env: Env, src: DeckSource, opts: { contact?: string; origin?: string; slug?: string } = {}) {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const charge = opts.contact ? `deck:${crypto.randomUUID().slice(0, 8)}` : undefined;
	if (opts.contact) await spend(env.DB, opts.contact, charge!);
	try {
		const made = await generateDeck(env, src);
		let slug = opts.slug ? slugify(opts.slug) : slugify(made.title).slice(0, 50).replace(/-+$/, "") || "slides";
		if (!opts.slug && (RESERVED.has(slug) || (await env.SITES.head(`sites/${slug}/index.html`)))) slug = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
		const deck: Deck = { ...made, preview: true, image: `${siteBase(slug, opts.origin)}/og.jpg` };
		const meta = { customMetadata: { preview: "1", source: "deck" } };
		await Promise.all([
			env.SITES.put(`sites/${slug}/deck.json`, JSON.stringify(deck, null, 2), { httpMetadata: { contentType: "application/json" }, ...meta }),
			env.SITES.put(`sites/${slug}/index.html`, renderDeck(deck), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...meta }),
		]);
		return { slug, deck, url: siteBase(slug, opts.origin), slides: deck.slides.length };
	} catch (err) {
		if (opts.contact) await grant(env.DB, opts.contact, 1, "refund", charge!);
		throw err;
	}
}

// ---- render

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const opt = (v: string | undefined, html: (v: string) => string) => (v ? html(esc(v)) : "");

function slideHtml(sl: Slide): string {
	const eyebrow = "eyebrow" in sl ? opt(sl.eyebrow, (v) => `<p class="eyebrow">${v}</p>`) : "";
	switch (sl.template) {
		case "title":
			return `<div class="center">${eyebrow}<h1>${esc(sl.heading)}</h1>${opt(sl.subheading, (v) => `<p class="sub">${v}</p>`)}${opt(sl.meta, (v) => `<p class="meta">${v}</p>`)}</div>`;
		case "section":
			return `<div class="center">${opt(sl.number, (v) => `<p class="num">${v}</p>`)}<h1>${esc(sl.heading)}</h1>${opt(sl.subheading, (v) => `<p class="sub">${v}</p>`)}</div>`;
		case "bullets":
			return `${eyebrow}<h2>${esc(sl.heading)}</h2>${opt(sl.intro, (v) => `<p class="intro">${v}</p>`)}<ul class="items">${sl.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
		case "two-column":
			return `${eyebrow}<h2>${esc(sl.heading)}</h2><div class="cols">${[sl.left, sl.right].map((c) => `<div class="card"><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p></div>`).join("")}</div>`;
		case "kpis":
			return `${eyebrow}<h2>${esc(sl.heading)}</h2><div class="cols kpis">${sl.kpis.map((k) => `<div class="card kpi"><p class="value">${esc(k.value)}</p><p>${esc(k.label)}</p></div>`).join("")}</div>`;
		case "timeline":
			return `${eyebrow}<h2>${esc(sl.heading)}</h2><ol class="cols steps">${sl.steps.map((st) => `<li>${opt(st.label, (v) => `<p class="label">${v}</p>`)}<h3>${esc(st.title)}</h3>${opt(st.description, (v) => `<p>${v}</p>`)}</li>`).join("")}</ol>`;
		case "quote":
			return `<figure class="center"><blockquote>“${esc(sl.quote)}”</blockquote>${opt(sl.author, (v) => `<figcaption>${v}</figcaption>`)}</figure>`;
		case "closing":
			return `<div class="center"><h1>${esc(sl.heading)}</h1>${opt(sl.subheading, (v) => `<p class="sub">${v}</p>`)}${opt(sl.contact, (v) => `<p class="meta">${v}</p>`)}</div>`;
	}
}

// ponytail: three fixed palettes + one accent, no contrast correction; reuse render.ts normalizeTheme if accents turn out unreadable.
const PALETTES: Record<Deck["theme"], string> = {
	claro: "--bg:#f7f7f9;--surface:#fff;--text:#1a1a21;--muted:#62626e;--hi:var(--accent)",
	escuro: "--bg:#0f0f13;--surface:#1b1b22;--text:#f3f3f5;--muted:#a3a3b0;--hi:var(--accent)",
	vibrante: "--bg:var(--accent);--surface:rgb(255 255 255/.14);--text:#fff;--muted:rgb(255 255 255/.82);--hi:#fff",
};

// One unit --u: 1/100 of the 16:9 canvas width (container units), so the canvas scales like a picture. Phones in
// portrait get a full-height slide and a bigger unit instead (the 16:9 canvas would be a strip of 7px text).
const CSS = `*{box-sizing:border-box}html{scroll-snap-type:y mandatory;background:var(--bg)}body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;counter-reset:slide}
.slide{min-height:100vh;min-height:100svh;scroll-snap-align:start;scroll-snap-stop:always;display:grid;place-items:center;overflow:hidden}
.canvas{position:relative;width:min(100vw,177.78vh);width:min(100vw,177.78svh);aspect-ratio:16/9;container-type:inline-size;padding:6.5cqw 7.8cqw;display:flex;flex-direction:column;justify-content:center;--u:1cqw;counter-increment:slide;background:radial-gradient(60% 70% at 92% -10%,color-mix(in srgb,var(--hi) 16%,transparent),transparent 70%),var(--bg)}
.canvas::after{content:counter(slide);position:absolute;right:3cqw;bottom:2.4cqw;font-size:calc(var(--u)*1.1);color:var(--muted)}
h1,h2,h3,p,ul,ol,blockquote,figure{margin:0}
h1{font-size:calc(var(--u)*6.4);line-height:1.04;letter-spacing:-.025em;font-weight:750;text-wrap:balance}
h2{font-size:calc(var(--u)*4.2);line-height:1.08;letter-spacing:-.02em;font-weight:720;margin-bottom:calc(var(--u)*2.6);text-wrap:balance}
h3{font-size:calc(var(--u)*2);line-height:1.15;margin-bottom:calc(var(--u)*.8)}
p,li{font-size:calc(var(--u)*1.75);line-height:1.4}
.eyebrow,.label,.num{font-size:calc(var(--u)*1.3);font-weight:650;letter-spacing:.14em;text-transform:uppercase;color:var(--hi);margin-bottom:calc(var(--u)*1.4)}
.num{font-size:calc(var(--u)*5);letter-spacing:0}
.sub{margin-top:calc(var(--u)*2);font-size:calc(var(--u)*2.3);color:var(--muted);text-wrap:balance}
.meta{margin-top:calc(var(--u)*3);color:var(--muted)}
.intro{color:var(--muted);margin:calc(var(--u)*-1.4) 0 calc(var(--u)*2.2)}
.center{display:flex;flex-direction:column;align-items:center;text-align:center;margin:auto 0}
.items{list-style:none;padding:0;display:grid;gap:calc(var(--u)*1.3)}
.items li{padding-left:calc(var(--u)*2.4);position:relative}
.items li::before{content:"";position:absolute;left:0;top:.55em;width:calc(var(--u)*.9);height:calc(var(--u)*.9);border-radius:50%;background:var(--hi)}
.cols{display:flex;gap:calc(var(--u)*2.2);padding:0;list-style:none}.cols>*{flex:1 1 0;min-width:0}
.card{background:var(--surface);border-radius:calc(var(--u)*1.4);padding:calc(var(--u)*2.4);box-shadow:0 calc(var(--u)*.3) calc(var(--u)*2) rgb(0 0 0/.07)}
.card p{color:var(--muted)}
.kpi .value{font-size:calc(var(--u)*5.2);font-weight:780;line-height:1;color:var(--hi);margin-bottom:calc(var(--u)*1)}
.steps li{border-top:calc(var(--u)*.35) solid var(--hi);padding-top:calc(var(--u)*1.6)}.steps li p:not(.label){color:var(--muted)}
blockquote{font-size:calc(var(--u)*3.6);line-height:1.25;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
figcaption{margin-top:calc(var(--u)*2.4);font-size:calc(var(--u)*1.8);color:var(--muted)}
.hint{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);margin:0;padding:6px 14px;border-radius:99px;background:#ffd400;color:#111;font:700 13px system-ui,sans-serif;z-index:9;white-space:nowrap}
.hint a{color:inherit}
@media (orientation:portrait) and (max-width:820px){.canvas{width:100vw;min-height:100vh;min-height:100svh;aspect-ratio:auto;padding:12vw 7vw 16vw;--u:2.3vw;container-type:normal}.kpis{display:grid;grid-template-columns:1fr 1fr}.kpi .value{font-size:calc(var(--u)*3.6)}.kpis .card{padding:calc(var(--u)*1.8)}.kpis .card p:not(.value){font-size:calc(var(--u)*1.85);line-height:1.3}.slide{scroll-snap-stop:normal}h1{font-size:calc(var(--u)*5.2)}h2{font-size:calc(var(--u)*3.6)}p,li{font-size:calc(var(--u)*2.15)}.cols{flex-direction:column;gap:calc(var(--u)*1.6)}}
@media print{@page{size:1600px 900px;margin:0}html{scroll-snap-type:none}.slide{height:900px;width:1600px;break-after:page}.canvas{width:1600px;height:900px}.hint{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;

export function renderDeck(deck: Deck): string {
	return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(deck.title)}</title>
${deck.preview ? '<meta name="robots" content="noindex,nofollow">\n' : ""}<meta property="og:type" content="website">
<meta property="og:title" content="${esc(deck.title)}">
${deck.image ? `<meta property="og:image" content="${esc(deck.image)}">\n<meta name="twitter:card" content="summary_large_image">\n` : ""}
<meta name="theme-color" content="${deck.theme === "vibrante" ? deck.accent : deck.theme === "escuro" ? "#0f0f13" : "#f7f7f9"}">
<style>:root{--accent:${deck.accent};${PALETTES[deck.theme]};color-scheme:${deck.theme === "claro" ? "light" : "dark"}}
${CSS}</style>
</head>
<body${deck.preview ? ' class="hb-prev"' : ""}>
${deck.slides.map((sl, i) => `<section class="slide" id="${i + 1}"><div class="canvas">${slideHtml(sl)}</div></section>`).join("\n")}
${deck.preview ? `<style>${PILL_CSS}@media (orientation:portrait) and (max-width:820px){.hb-prev .canvas{padding-bottom:calc(16vw + 64px)}}</style>${pillHtml()}` : ""}
</body>
</html>`;
}

/** The link-preview card for slides: the first slide alone, no selo (og.ts screenshots it at 1200×630). */
export function deckOgHtml(deck: Deck): string {
	return renderDeck({ ...deck, slides: deck.slides.slice(0, 1), preview: false, image: undefined }).replace("</style>", ".slide,.canvas{width:100vw;height:100vh;min-height:0;aspect-ratio:auto}.canvas::after{display:none}</style>");
}
