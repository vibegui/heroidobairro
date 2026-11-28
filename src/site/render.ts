// deco page block JSON → one static HTML string. No client JS; CSS inline; theme via CSS variables.
import About from "./sections/About.tsx";
import Footer from "./sections/Footer.tsx";
import Gallery from "./sections/Gallery.tsx";
import Header from "./sections/Header.tsx";
import Hero from "./sections/Hero.tsx";
import LocationHours from "./sections/LocationHours.tsx";
import Reviews from "./sections/Reviews.tsx";
import Services from "./sections/Services.tsx";

export const SECTIONS: Record<string, (props: any) => unknown> = {
	"site/sections/Header.tsx": Header,
	"site/sections/Hero.tsx": Hero,
	"site/sections/Services.tsx": Services,
	"site/sections/About.tsx": About,
	"site/sections/Gallery.tsx": Gallery,
	"site/sections/Reviews.tsx": Reviews,
	"site/sections/LocationHours.tsx": LocationHours,
	"site/sections/Footer.tsx": Footer,
};

export interface Theme {
	primary: string;
	accent: string;
	background: string;
	/** Heading font, one of FONTS. */
	font: string;
}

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
	theme?: Theme;
	sections: ({ __resolveType: string } & Record<string, unknown>)[];
}

/** Heading fonts the model may pick (Google Fonts). Body is always Inter. */
export const FONTS = ["Fraunces", "Playfair Display", "DM Serif Display", "Bricolage Grotesque", "Poppins", "Outfit", "Space Grotesk"];
export const DEFAULT_THEME: Theme = { primary: "#1f6f4a", accent: "#f2b134", background: "#fbf8f2", font: "Fraunces" };

export function renderPage(page: Page): string {
	const t = { ...DEFAULT_THEME, ...page.theme };
	const font = FONTS.includes(t.font) ? t.font : DEFAULT_THEME.font;
	const dark = luminance(t.background) < 0.4;
	const body = page.sections
		.map(({ __resolveType, ...props }) => {
			const Section = SECTIONS[__resolveType];
			if (!Section) return ""; // unknown section: skipped
			// The "não oficial" ribbon follows noindex, whatever the block says.
			return String(Section(__resolveType.endsWith("/Footer.tsx") ? { ...props, preview: page.seo.noIndexing } : props));
		})
		.join("\n");
	const { seo } = page;
	const fontsUrl = `https://fonts.googleapis.com/css2?family=${font.replaceAll(" ", "+")}:wght@600;700&family=Inter:wght@400;500;600&display=swap`;

	return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(seo.title)}</title>
<meta name="description" content="${esc(seo.description)}">
${seo.noIndexing ? '<meta name="robots" content="noindex,nofollow">\n' : ""}<meta name="theme-color" content="${esc(t.background)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(seo.title)}">
<meta property="og:description" content="${esc(seo.description)}">
${seo.image ? `<meta property="og:image" content="${esc(seo.image)}">\n<meta name="twitter:card" content="summary_large_image">\n` : ""}<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(favicon(page.name, t.primary, onColor(t.primary)))}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(fontsUrl)}">
<style>
:root{--primary:${t.primary};--on-primary:${onColor(t.primary)};--accent:${t.accent};--on-accent:${onColor(t.accent)};--bg:${t.background};--ink:${dark ? "#f6f3ee" : "#1c1917"};--font-h:"${font}",Georgia,serif;color-scheme:${dark ? "dark" : "light"}}
${CSS}
</style>
</head>
<body>
${body}
</body>
</html>`;
}

const CSS = `
:root{--muted:color-mix(in srgb,var(--ink) 66%,var(--bg));--line:color-mix(in srgb,var(--ink) 12%,transparent);--card:color-mix(in srgb,var(--ink) 4%,var(--bg));--alt:color-mix(in srgb,var(--primary) 7%,var(--bg));--r:20px;--font-b:Inter,system-ui,-apple-system,sans-serif}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink)}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{font:400 17px/1.6 var(--font-b);-webkit-font-smoothing:antialiased;overflow-x:clip}
img{display:block;max-width:100%}
a{color:inherit}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:6px}
h1,h2,h3{font-family:var(--font-h);font-weight:700;line-height:1.08;margin:0;letter-spacing:-.01em;text-wrap:balance}
.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
.eyebrow{margin:0 0 10px;font-size:13px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--primary)}
.muted{color:var(--muted);margin:4px 0 0}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:0 24px;border-radius:999px;background:var(--primary);color:var(--on-primary);font-weight:600;font-size:17px;text-decoration:none;border:2px solid transparent;transition:transform .15s,box-shadow .15s;box-shadow:0 8px 24px -10px var(--primary)}
.btn:hover{transform:translateY(-2px)}
.btn-sm{min-height:42px;padding:0 16px;font-size:15px;box-shadow:none}
.btn-ghost{background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.55);box-shadow:none;backdrop-filter:blur(6px)}
.btn-outline{background:transparent;color:var(--ink);border-color:var(--line);box-shadow:none;margin-top:22px}
.top{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:saturate(1.4) blur(12px);-webkit-backdrop-filter:saturate(1.4) blur(12px);border-bottom:1px solid var(--line)}
.top-in{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:64px}
.logo{display:flex;align-items:center;gap:10px;font:700 19px/1.1 var(--font-h);text-decoration:none;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mark{flex:none;width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--primary);color:var(--on-primary);font-size:19px}
@media (max-width:420px){.top .btn-sm span{display:none}.top .btn-sm{width:42px;padding:0}}
.hero{position:relative;overflow:hidden;isolation:isolate;background:radial-gradient(120% 90% at 100% 0%,color-mix(in srgb,var(--accent) 55%,transparent),transparent 60%),var(--primary);color:var(--on-primary);padding:72px 0 64px}
.hero.has-photo{color:#fff;min-height:min(86svh,760px);display:flex;align-items:flex-end;padding:120px 0 56px;background:#111}
.hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.hero.has-photo::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(0,0,0,.08) 0%,rgba(0,0,0,.35) 40%,rgba(0,0,0,.82) 100%)}
.hero.has-photo h1,.hero.has-photo .lead{text-shadow:0 2px 18px rgba(0,0,0,.5)}
.hero-letter{position:absolute;right:-.08em;bottom:-.32em;z-index:-1;font:700 clamp(280px,58vw,620px)/1 var(--font-h);opacity:.13;pointer-events:none}
.hero-in{width:100%}
.hero .eyebrow{color:inherit;opacity:.85}
.hero h1{font-size:clamp(42px,9vw,84px);max-width:15ch}
.lead{font-size:clamp(18px,2.2vw,21px);max-width:36ch;margin:18px 0 0;opacity:.92}
.actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:30px}
.hero .btn{background:var(--accent);color:var(--on-accent);box-shadow:0 10px 30px -10px rgba(0,0,0,.5)}
.hero .btn-ghost{background:rgba(255,255,255,.14);color:inherit;border-color:currentColor}
.rating-chip{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;margin:26px 0 0;padding:8px 14px;border-radius:999px;background:rgba(0,0,0,.28);color:#fff;font-size:15px;backdrop-filter:blur(8px)}
.rating-chip span{opacity:.85}
.stars{position:relative;display:inline-block;color:rgba(255,255,255,.35);letter-spacing:2px;line-height:1}
.stars::before{content:"★★★★★"}
.stars>i{position:absolute;inset:0 auto 0 0;width:var(--fill);overflow:hidden;color:#fbbf24;white-space:nowrap;font-style:normal}
.sec{padding:80px 0}
.sec-alt{background:var(--alt)}
.sec h2{font-size:clamp(32px,5vw,50px);max-width:20ch;margin-bottom:28px}
.cards{list-style:none;margin:0;padding:0;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}
.card{position:relative;display:flex;flex-direction:column;gap:8px;padding:26px 24px 24px;border-radius:var(--r);background:var(--bg);border:1px solid var(--line);box-shadow:0 1px 0 var(--line),0 14px 30px -22px rgba(0,0,0,.35)}
.sec-alt .card{background:var(--bg)}
.num{font:700 15px var(--font-h);color:var(--primary);opacity:.7}
.card h3{font-size:23px}
.card p{margin:0;color:var(--muted);font-size:16px;flex:1}
.price{align-self:flex-start;margin-top:8px;padding:5px 12px;border-radius:999px;background:var(--accent);color:var(--on-accent);font-weight:600;font-size:15px}
.about{display:grid;gap:36px}
.prose{font-size:clamp(17px,1.9vw,19px);max-width:60ch;margin:0 0 16px}
.chips{list-style:none;display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 0;padding:0}
.chips li{padding:8px 14px;border-radius:999px;background:var(--bg);border:1px solid var(--line);font-size:15px;font-weight:500}
.about-img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:calc(var(--r) + 8px);box-shadow:0 30px 60px -30px rgba(0,0,0,.5)}
.gallery{display:grid;gap:10px;grid-template-columns:repeat(2,1fr)}
.gallery img{width:100%;height:100%;aspect-ratio:1;object-fit:cover;border-radius:14px}
.gallery img:first-child{grid-column:span 2;aspect-ratio:16/10}
.score{display:flex;align-items:center;gap:18px;margin-bottom:28px}
.score>b{font:700 72px/1 var(--font-h);color:var(--primary)}
.score .stars{font-size:26px;color:var(--line);display:block;margin-bottom:6px}
.score small{color:var(--muted);font-size:15px}
.quotes{list-style:none;margin:0;padding:0;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
.quotes li{padding:26px;border-radius:var(--r);background:var(--bg);border:1px solid var(--line)}
.quotes blockquote{margin:0;font:600 19px/1.45 var(--font-h)}
.quotes cite{display:block;margin-top:14px;font-style:normal;color:var(--muted);font-size:15px}
.where{display:grid;gap:36px}
.facts{list-style:none;margin:0;padding:0;display:grid;gap:18px}
.facts li{display:flex;gap:14px;align-items:flex-start;font-size:18px}
.facts svg{flex:none;margin-top:3px;color:var(--primary)}
.hours{border-collapse:collapse;font-size:17px}
.hours th{text-align:left;font-weight:500;padding:0 22px 6px 0;color:var(--muted)}
.hours td{padding:0 0 6px;font-weight:600}
.map{width:100%;aspect-ratio:4/3;border:0;border-radius:var(--r);background:var(--card);box-shadow:0 20px 50px -30px rgba(0,0,0,.45)}
.foot{background:#141210;color:#efeae3;padding:56px 0 0}
.foot-in{display:grid;gap:24px}
.foot .muted{color:#a8a29e}
.foot-name{font:700 26px var(--font-h);margin:0}
.foot-links{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.foot-links a{text-decoration:none;color:#efeae3;opacity:.85}
.foot-links a:hover{opacity:1;text-decoration:underline}
.copy{margin-top:40px;padding-top:20px;padding-bottom:28px;border-top:1px solid #2c2925;font-size:14px;color:#8a837b}
.preview{margin:0;padding:14px 20px calc(14px + env(safe-area-inset-bottom));text-align:center;background:repeating-linear-gradient(-45deg,#ffd400 0 18px,#ffcc00 18px 36px);color:#111;font-weight:700;font-size:14px;letter-spacing:.02em}
.preview a{text-decoration:none}
@media (min-width:760px){
.wrap{padding:0 32px}
.sec{padding:110px 0}
.hero{padding:120px 0 110px}
.hero.has-photo{padding-bottom:90px}
.about-photo{grid-template-columns:1.15fr .85fr;align-items:center;gap:64px}
.where-map{grid-template-columns:1fr 1.1fr;align-items:center;gap:56px}
.gallery{grid-template-columns:repeat(3,1fr);gap:14px}
.gallery img:first-child{grid-row:span 2;grid-column:span 2;aspect-ratio:auto}
.foot-in{grid-template-columns:1fr auto;align-items:start}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.btn{transition:none}}
`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Relative luminance (0 dark … 1 light) of #rrggbb. */
export function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Text color that reads on top of `hex`. */
const onColor = (hex: string) => (luminance(hex) > 0.4 ? "#111111" : "#ffffff");

const favicon = (name: string, bg: string, fg: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${bg}"/><text x="32" y="44" font-family="Georgia,serif" font-size="36" font-weight="700" text-anchor="middle" fill="${fg}">${esc(name.trim().charAt(0).toUpperCase())}</text></svg>`;
