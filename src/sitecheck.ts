// Critique of the business's current site (own sites only): Firecrawl renders it as a phone would
// (JS included, so Wix/WordPress builders read right) and returns the page as markdown + raw HTML +
// links + a phone screenshot. The score (0–10) is a checklist in code, so it's the same every time and
// we can say why; the 3 problems are written by the raio-x model from the page and the screenshot
// (src/raiox.ts), falling back to the checklist's own wording. Saved with the brand (src/brand.ts) so
// the proposal shows it next to the new site. Best effort: undefined without FIRECRAWL_API_KEY or on failure.
import type { Env } from "./db.ts";
import { trackCall } from "./usage.ts";

/** What Firecrawl gave us, trimmed to what we use. */
export interface Scrape {
	url: string; // final URL after redirects
	status: number;
	markdown: string;
	html: string;
	links: string[];
	screenshot?: string; // Firecrawl-hosted URL (expires): download it before handing it to a model
	title?: string;
	description?: string;
}

export type CheckId = "online" | "https" | "mobile" | "whatsapp" | "phone" | "address" | "hours" | "photos" | "content" | "fresh";

export interface SiteCheck {
	url: string;
	host: string;
	score: number; // 0–10, from the checklist
	/** 3 at most: the model's (concrete, from the page), else the checklist's. */
	problems: string[];
	/** Each check, passed or not (the proposal and the tests read it). */
	checks: Partial<Record<CheckId, boolean>>;
	title?: string;
	at: number;
}

// Weights sum to 10. "online" is the gate: a site that doesn't open scores 0.
const WEIGHTS: [Exclude<CheckId, "online">, number][] = [
	["mobile", 2],
	["https", 1.5],
	["whatsapp", 1.5],
	["phone", 1],
	["address", 1],
	["hours", 1],
	["photos", 1],
	["content", 0.5],
	["fresh", 0.5],
];

const PROBLEM: Record<CheckId, (s: Scrape, year?: number) => string> = {
	online: (s) => (s.status >= 400 ? `o site não abre (erro ${s.status})` : "o site está em construção ou sem conteúdo"),
	mobile: () => "não se adapta ao celular: o cliente precisa dar zoom",
	https: () => 'sem cadeado (HTTPS): o navegador avisa "não seguro"',
	whatsapp: () => "nenhum botão de WhatsApp: o cliente tem que copiar o número",
	phone: () => "o telefone não aparece na página",
	address: () => "o endereço não aparece na página",
	hours: () => "não mostra o horário de funcionamento",
	photos: () => "quase sem fotos do lugar ou dos produtos",
	content: () => "página quase vazia, pouco texto sobre o negócio",
	fresh: (_, year) => `parece abandonado: o rodapé ainda diz © ${year}`,
};

const PARKED = /em constru[cç][aã]o|under construction|coming soon|this domain (is|may be) for sale|domain for sale|dom[ií]nio (est[aá] )?[àa] venda|parked (free|domain)|site em manuten[cç][aã]o|account suspended|conta suspensa/i;
const PHONE = /\(?\b\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b|tel:/i;
const ADDRESS = /\b(rua|r\.|avenida|av\.|travessa|tv\.|estrada|estr\.|alameda|al\.|pra[cç]a|largo|rodovia|cep)\s|\b\d{5}-?\d{3}\b/i;
const HOURS = /hor[aá]rio|\b\d{1,2}\s?(h|:\d{2})\s?(às|as|a|-|–)\s?\d{1,2}\s?(h|:\d{2})|\b(seg|segunda)\b.{0,20}\b(sex|sexta|s[aá]b|s[aá]bado|dom)/i;
const WHATSAPP = /wa\.me\/|api\.whatsapp\.com|whatsapp:\/\/|chat\.whatsapp\.com|web\.whatsapp\.com/i;

/** The year in the newest "© 20xx" (or "copyright 20xx"), if any. */
export function copyrightYear(text: string): number | undefined {
	const years = [...text.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?((?:19|20)\d{2})/gi)].map((m) => Number(m[1]));
	return years.length ? Math.max(...years) : undefined;
}

/** The checklist → score + problems (ordered by weight). Pure: the tests drive it with fake scrapes. */
export function scoreSite(s: Scrape, now = Date.now()): Omit<SiteCheck, "at"> {
	let host = "";
	try {
		host = new URL(s.url).hostname.replace(/^www\./, "");
	} catch {}
	const text = s.markdown;
	const all = `${s.markdown}\n${s.html}\n${s.links.join("\n")}`;
	const online = s.status > 0 && s.status < 400 && !(PARKED.test(text) && text.length < 1_500) && text.trim().length >= 80;
	const base = { url: s.url, host, title: s.title };
	if (!online) return { ...base, score: 0, problems: [PROBLEM.online(s)], checks: { online: false } };

	const year = copyrightYear(`${text}\n${s.html.slice(-20_000)}`);
	const images = new Set([...text.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1])).size;
	const checks: SiteCheck["checks"] = {
		online: true,
		https: s.url.startsWith("https:"),
		mobile: /<meta[^>]+name=["']?viewport/i.test(s.html),
		whatsapp: WHATSAPP.test(all),
		phone: PHONE.test(text) || /href=["']tel:/i.test(s.html),
		address: ADDRESS.test(text) || /google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(all),
		hours: HOURS.test(text),
		photos: images >= 3,
		content: text.replace(/!\[[^\]]*\]\([^)]*\)|\[[^\]]*\]\([^)]*\)/g, "").trim().length >= 400,
		fresh: year === undefined || year >= new Date(now).getUTCFullYear() - 2,
	};
	const score = WEIGHTS.reduce((sum, [id, w]) => sum + (checks[id] ? w : 0), 0);
	const problems = WEIGHTS.filter(([id]) => !checks[id]).map(([id]) => PROBLEM[id](s, year));
	// floor: a 10 has nothing left to fix; 1 at least for a site that opens
	return { ...base, score: Math.max(1, Math.floor(score)), problems: problems.slice(0, 3), checks };
}

/** Firecrawl v2 scrape, as a phone (390 px). ~1 credit. Undefined without the key or on any failure. */
export async function scrapeSite(env: Env, url: string): Promise<Scrape | undefined> {
	if (!env.FIRECRAWL_API_KEY) return;
	try {
		const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
			method: "POST",
			headers: { authorization: `Bearer ${env.FIRECRAWL_API_KEY}`, "content-type": "application/json" },
			body: JSON.stringify({
				url,
				formats: ["markdown", "rawHtml", "links", { type: "screenshot", fullPage: false, viewport: { width: 390, height: 844 } }],
				mobile: true,
				onlyMainContent: false,
				blockAds: true,
				timeout: 12_000,
				location: { country: "BR", languages: ["pt-BR"] },
			}),
			signal: AbortSignal.timeout(14_000),
		});
		await trackCall(env, "firecrawl.scrape");
		const j = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string; data?: any };
		if (!res.ok || !j.success || !j.data) throw new Error(`firecrawl ${res.status}: ${String(j.error ?? "").slice(0, 200)}`);
		const d = j.data;
		const m = d.metadata ?? {};
		const str = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) && typeof v[0] === "string" ? v[0] : undefined);
		return {
			url: str(m.url) ?? str(m.sourceURL) ?? url,
			status: typeof m.statusCode === "number" ? m.statusCode : 200,
			markdown: String(d.markdown ?? "").slice(0, 60_000),
			html: String(d.rawHtml ?? d.html ?? "").slice(0, 300_000),
			links: Array.isArray(d.links) ? d.links.filter((l: unknown): l is string => typeof l === "string").slice(0, 300) : [],
			screenshot: str(d.screenshot),
			title: str(m.title)?.trim().slice(0, 120),
			description: str(m.description)?.trim().slice(0, 300),
		};
	} catch (err) {
		console.error("firecrawl scrape failed", { url, err: String(err) });
	}
}

/** Scrape + checklist, no model (the proposal of a business that never had a raio-x). */
export async function checkSiteQuality(env: Env, url: string): Promise<{ check: SiteCheck; scrape: Scrape } | undefined> {
	const scrape = await scrapeSite(env, url);
	return scrape && { scrape, check: { ...scoreSite(scrape), at: Date.now() } };
}

/** The model's problems (concrete, from the page) win; the checklist fills up to 3. */
export function withProblems(check: SiteCheck, fromModel: unknown): SiteCheck {
	const own = (Array.isArray(fromModel) ? fromModel : [])
		.filter((x): x is string => typeof x === "string" && !!x.trim())
		.map((x) => x.trim().replace(/\.$/, "").slice(0, 120));
	if (!own.length || !check.checks.online) return check;
	return { ...check, problems: [...own, ...check.problems.filter((p) => !own.includes(p))].slice(0, 3) };
}

/** "nota 4/10 (padariadoze.com.br)". */
export const scoreLine = (c: SiteCheck) => `nota ${c.score}/10 (${c.host || "site"})`;

/** The page for the raio-x model: markdown without image/link noise, cut short. */
export function pageExcerpt(s: Scrape, max = 2_500): string {
	return s.markdown
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "[imagem]")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\n{3,}/g, "\n\n")
		.trim()
		.slice(0, max);
}

/**
 * What the business already wrote on its own site, for the new one (src/site/generate.ts): the
 * page text (services, menu, prices, its story, in the owner's words), its photos and the WhatsApp
 * it links to. Only from a site that opens (the checklist's gate): a parked page has nothing to reuse.
 */
export interface SiteContent {
	url: string;
	title?: string;
	description?: string;
	/** The page as plain text (pageExcerpt), cut short. */
	text: string;
	/** https photos (jpg/png/webp), no logos/icons/tracking pixels; after Google's and Instagram's on the site. */
	photos?: string[];
	/** Digits (55…) from a wa.me / api.whatsapp.com link on the page. */
	whatsapp?: string;
}

const NOT_PHOTO = /logo|icon|favicon|sprite|pixel|avatar|badge|selo|placeholder|loading|spinner|whats|insta|facebook|tiktok|youtube|google|maps|payment|pagamento|cartao|bandeira|\b1x1\b/i;

/** The photos on the page: https, a real image extension, nothing that looks like a logo or an icon. */
export function sitePhotos(s: Scrape, max = 6): string[] {
	const urls = [...s.markdown.matchAll(/!\[[^\]]*\]\((https:\/\/[^)\s]+)/g)].map((m) => m[1]!);
	return [...new Set(urls)]
		.filter((u) => {
			try {
				const p = new URL(u).pathname;
				return /\.(jpe?g|png|webp)$/i.test(p) && !NOT_PHOTO.test(p);
			} catch {
				return false;
			}
		})
		.slice(0, max);
}

/** The WhatsApp the site links to, as digits with the country code (a Brazilian mobile only). */
export function siteWhatsapp(s: Scrape): string | undefined {
	const all = `${s.links.join("\n")}\n${s.html.slice(0, 300_000)}`;
	for (const m of all.matchAll(/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?(?:[^"'\s]*?&)?phone=|whatsapp:\/\/send\/?\?phone=)\+?(\d{10,13})/gi)) {
		const d = m[1]!.startsWith("55") ? m[1]! : `55${m[1]}`;
		if (/^55\d{2}9\d{8}$/.test(d)) return d;
	}
}

/** The scrape → what the new site may reuse. Undefined for a site that doesn't open or has no text. */
export function siteContent(s: Scrape, check: Pick<SiteCheck, "checks"> = scoreSite(s)): SiteContent | undefined {
	if (!check.checks.online) return;
	const text = pageExcerpt(s, 6_000);
	if (text.length < 80) return;
	const photos = sitePhotos(s);
	return {
		url: s.url,
		title: s.title,
		description: s.description,
		text,
		...(photos.length && { photos }),
		...(siteWhatsapp(s) && { whatsapp: siteWhatsapp(s) }),
	};
}

/**
 * A plain fetch of a simple page (a link-in-bio like keepo.bio or linktr.ee renders on the server) as a
 * Scrape, no Firecrawl: free and ~1s, where Firecrawl's browser timed out. Text with block tags as line breaks,
 * <img> as markdown images (so sitePhotos finds them), the hrefs as links. Undefined on any failure.
 */
export async function fetchScrape(url: string): Promise<Scrape | undefined> {
	try {
		const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(6_000), headers: { "user-agent": "Mozilla/5.0 (compatible; HeroiDoBairro/1.0; +https://heroidobairro.com.br)" } });
		if (!/text\/html/.test(res.headers.get("content-type") ?? "")) return;
		const html = (await res.text()).slice(0, 300_000);
		const decode = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
		const markdown = decode(
			html
				.replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, "")
				.replace(/<img\b[^>]*\bsrc=["'](https:\/\/[^"']+)["'][^>]*>/gi, "\n![]($1)\n")
				.replace(/<\/?(p|div|h[1-6]|li|br|section|header|footer|a|button)\b[^>]*>/gi, "\n")
				.replace(/<[^>]+>/g, " "),
		)
			.normalize("NFKC") // 𝐓𝐑𝐄𝐈𝐍𝐎 (Instagram-style bold letters) → TREINO
			.split("\n")
			.map((l) => l.replace(/\s+/g, " ").trim())
			.filter(Boolean)
			.join("\n");
		return {
			url: res.url || url,
			status: res.status,
			markdown: markdown.slice(0, 60_000),
			html,
			links: [...html.matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)].map((m) => decode(m[1]!)).slice(0, 300),
			title: decode(/<title[^>]*>([^<]{1,120})/i.exec(html)?.[1] ?? "").trim() || undefined,
		};
	} catch {
		return;
	}
}
