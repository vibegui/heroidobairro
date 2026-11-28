// Personalities: the few tokens that change a site's whole character (type, case, weight, radius,
// photo treatment, dividers, button, texture, shadows), on top of the same section library.
// A theme with a personality takes its paper/ink/fonts/radius/spacing from here and only its
// brand colors (primary, accent) from the model, so two padarias can still look nothing alike
// and none of them can come out ugly. Each one ships only its own CSS (render.ts).
//
// References that informed them are in docs/site-refs.md.

export interface Personality {
	label: string;
	/** Which businesses it suits (prompt + lab). */
	fits: string;
	/** Allowed heading fonts; the first is the default. */
	heading: string[];
	/** Allowed body fonts; the first is the default. */
	body: string[];
	/** Paper and ink. `tint` mixes a bit of the brand color into the paper so sites of the same personality differ. */
	palette: { background: string; surface: string; text: string; muted: string; primary: string; accent: string; tint: number };
	radius: number;
	spacing: "compact" | "normal" | "airy";
	/** Heading weight it wants (render.ts caps it to what the font has). */
	weight: number;
	/** CSS custom properties (tokens the sections read). */
	vars: string;
	/** Structural overrides, scoped with .p-<name>. Only vars and color-mix of vars. */
	css: string;
}

// Noise for paper texture, as a data URI (tiny, no request).
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.2 0 0 0 0 0.15 0 0 0 0 0.1 0 0 0 .07 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

export const PERSONALITIES = {
	editorial: {
		label: "Editorial",
		fits: "restaurante de chef, café de especialidade, loja de roupa, ateliê",
		heading: ["Instrument Serif", "Gloock", "DM Serif Display"],
		body: ["Inter", "Instrument Sans"],
		palette: { background: "#f6f4ef", surface: "#ffffff", text: "#141311", muted: "#5c5953", primary: "#141311", accent: "#b4442c", tint: 0.02 },
		radius: 0,
		spacing: "airy",
		weight: 400,
		vars: "--h-lh:.98;--h-tr:-.02em;--h1:clamp(52px,8.2vw,96px);--h2:clamp(36px,5vw,64px);--btn-r:0;--img-r:0;--card-r:0;--shadow:none;--card-bg:transparent",
		css: `
.p-editorial .btn{background:var(--text);color:var(--bg);font-weight:500}
.p-editorial .btn-ghost,.p-editorial .hd-cta{background:transparent;color:inherit;border-color:currentColor}
.p-editorial .sec+.sec,.p-editorial .sec+.ct,.p-editorial .ct+.sec{border-top:1px solid var(--line)}
.p-editorial .sec-tint{background:var(--bg)}
.p-editorial blockquote,.p-editorial .ab-statement,.p-editorial .hero-title{font-style:italic}
.p-editorial .hero-photo{display:grid;min-height:0;padding:0;background:var(--bg);color:var(--text)}
.p-editorial .hero-photo::after{display:none}
.p-editorial .hero-photo .hero-bg{position:relative;inset:auto;z-index:0;height:min(48svh,440px)}
.p-editorial .hero-photo .hero-in{padding-block:var(--s6) var(--s7)}
.p-editorial .hero-photo .btn-main{background:var(--text);color:var(--bg)}
.p-editorial .hero-photo .btn-ghost{color:var(--text)}
.p-editorial .hero-centered{background:var(--bg);color:var(--text);border-bottom:1px solid var(--line)}
.p-editorial .hero-centered .btn-main{background:var(--text);color:var(--bg)}
.p-editorial .ct-band{background:var(--text);color:var(--bg)}
.p-editorial .ct-band .btn-main{background:var(--bg);color:var(--text)}
@media (min-width:860px){
.p-editorial .hero-photo{grid-template-columns:minmax(0,.95fr) minmax(0,1.05fr);grid-template-rows:minmax(min(calc(100svh - 61px),960px),auto);min-height:0}
.p-editorial .hero-photo .hero-bg{grid-column:2;grid-row:1;height:100%}
.p-editorial .hero-photo .hero-in{grid-column:1;grid-row:1;align-self:center;width:100%;max-width:none;margin:0;padding:var(--s8) var(--s7) var(--s8) max(var(--gutter),calc((100vw - var(--maxw))/2))}
}
`,
	},
	feira: {
		label: "Feira",
		fits: "açaí, lanchonete, hortifruti, pastelaria, loja popular",
		heading: ["Anton", "Big Shoulders Display", "Archivo"],
		body: ["Figtree", "Work Sans", "Karla"],
		palette: { background: "#fff6e0", surface: "#ffffff", text: "#17130f", muted: "#584f45", primary: "#df3a1b", accent: "#ffc21a", tint: 0.04 },
		radius: 0,
		spacing: "normal",
		weight: 800,
		vars: "--h-case:uppercase;--h-lh:.92;--h-tr:.005em;--h1:clamp(52px,8.6vw,96px);--h2:clamp(40px,5.6vw,72px);--btn-r:999px;--img-r:0;--card-r:0;--shadow:8px 8px 0 var(--text);--card-bd:2.5px solid var(--text)",
		css: `
.p-feira .btn{border:2.5px solid var(--text);box-shadow:4px 4px 0 var(--text);font-weight:700}
.p-feira .btn:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--text)}
.p-feira .btn-ghost,.p-feira .hd-cta{background:var(--bg);color:var(--text)}
.p-feira .sec-tint{background:color-mix(in srgb,var(--accent) 34%,var(--bg))}
@media (min-width:860px){.p-feira .hero-photo::after{background:none}.p-feira .hero-photo .hero-copy{padding:var(--s6) var(--s5);background:var(--primary);color:var(--primary-contrast);border:2.5px solid var(--text);box-shadow:10px 10px 0 var(--text)}}
.p-feira .hero-photo .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-feira .hero-photo .btn-ghost{background:var(--bg);color:var(--text)}
.p-feira .hero-centered{background-color:var(--primary);background-image:radial-gradient(color-mix(in srgb,var(--primary-contrast) 20%,transparent) 1.6px,transparent 1.8px);background-size:20px 20px}
.p-feira .hero-centered .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-feira .hero-split{background:var(--accent)}
.p-feira .ct-band{background:var(--accent);color:var(--accent-contrast);border-block:2.5px solid var(--text)}
.p-feira .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-feira .sv-cards li{border-top:2.5px solid var(--text)}
.p-feira .sv-price{display:inline-block;align-self:flex-start;padding:2px 10px;background:var(--accent);color:var(--accent-contrast);border:2px solid var(--text);font:800 16px/1.3 var(--font-body)}
`,
	},
	boteco: {
		label: "Boteco",
		fits: "boteco, bar, botequim, pizzaria, restaurante popular, quiosque",
		heading: ["Alfa Slab One", "Young Serif", "Shrikhand"],
		body: ["Work Sans", "Karla", "Figtree"],
		palette: { background: "#faf4e8", surface: "#fffdf8", text: "#13221b", muted: "#4f5d56", primary: "#0d6a48", accent: "#f2c230", tint: 0.03 },
		radius: 4,
		spacing: "compact",
		weight: 400,
		vars: "--h-lh:1;--h-tr:0;--h1:clamp(46px,7.6vw,92px);--h2:clamp(34px,5vw,60px);--btn-r:4px;--img-r:4px;--card-r:4px;--shadow:none;--card-bd:2px solid var(--text)",
		css: `
.p-boteco .hd{border-bottom:0}
.p-boteco .hd::after{content:"";position:absolute;left:0;right:0;top:100%;height:6px;background:repeating-linear-gradient(90deg,var(--primary) 0 22px,var(--surface) 22px 44px)}
.p-boteco .btn{font-weight:700}
.p-boteco .hero-photo .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-boteco .sec-tint,.p-boteco .hero-split{background-color:var(--tint);background-image:conic-gradient(from 45deg,color-mix(in srgb,var(--primary) 8%,transparent) 25%,transparent 0 50%,color-mix(in srgb,var(--primary) 8%,transparent) 0 75%,transparent 0);background-size:44px 44px}
.p-boteco .hero-centered{background-image:conic-gradient(from 45deg,color-mix(in srgb,var(--primary-contrast) 9%,transparent) 25%,transparent 0 50%,color-mix(in srgb,var(--primary-contrast) 9%,transparent) 0 75%,transparent 0);background-size:56px 56px}
.p-boteco .sv-board{padding:var(--s7) var(--s5);background:var(--text);color:var(--bg);border-radius:var(--card-r);outline:2px solid color-mix(in srgb,var(--bg) 30%,transparent);outline-offset:-12px}
.p-boteco .sv-board .sv-dots{border-color:color-mix(in srgb,var(--bg) 40%,transparent)}
.p-boteco .sv-board .sv-price{color:var(--accent)}
.p-boteco .sv-board .sv-desc{color:color-mix(in srgb,var(--bg) 72%,transparent)}
.p-boteco .ct-band{border-top:6px solid var(--accent)}
@media (min-width:760px){.p-boteco .sv-board{padding:var(--s8)}}
`,
	},
	classico: {
		label: "Clássico de bairro",
		fits: "padaria, confeitaria tradicional, açougue, farmácia de bairro, armarinho",
		heading: ["Fraunces", "Lora", "Young Serif"],
		body: ["Nunito Sans", "Source Sans 3", "Karla"],
		palette: { background: "#f5eddf", surface: "#fffaf0", text: "#2a1c13", muted: "#6a5646", primary: "#7a3414", accent: "#cf9a3a", tint: 0.03 },
		radius: 6,
		spacing: "normal",
		weight: 600,
		vars: "--h-lh:1.04;--h-tr:-.015em;--btn-r:999px;--img-r:4px;--card-r:6px;--shadow:none;--card-bd:1px solid var(--line)",
		css: `
body.p-classico{background-image:${GRAIN}}
.p-classico .hero-img,.p-classico .ab-img,.p-classico .ab-banner{outline:1px solid var(--text);outline-offset:8px}
.p-classico .sec h2{position:relative;padding-bottom:var(--s4)}
.p-classico .sec h2::after{content:"";position:absolute;left:0;bottom:0;width:56px;border-bottom:3px double currentColor;opacity:.6}
.p-classico .hero-title,.p-classico .ab-statement{font-style:italic}
.p-classico .sv-list li{border-top-style:dashed}
.p-classico .hero-centered{background-color:var(--bg);background-image:${GRAIN};color:var(--text)}
.p-classico .hero-centered .hero-copy{padding:var(--s7) var(--s5);border:1px solid var(--text);outline:1px solid var(--text);outline-offset:6px}
.p-classico .hero-centered .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-classico .ct-band{background:var(--primary)}
`,
	},
	moderno: {
		label: "Moderno",
		fits: "oficina, assistência técnica, academia, clínica, coworking, ótica",
		heading: ["Familjen Grotesk", "Space Grotesk", "Inter Tight"],
		body: ["Inter", "IBM Plex Sans"],
		palette: { background: "#f3f3f1", surface: "#ffffff", text: "#0d0d0d", muted: "#5a5a57", primary: "#1f3cff", accent: "#ff5a1f", tint: 0.015 },
		radius: 2,
		spacing: "normal",
		weight: 600,
		vars: "--h-lh:.98;--h-tr:-.04em;--h1:clamp(50px,8.2vw,96px);--h2:clamp(36px,5vw,64px);--btn-r:2px;--img-r:2px;--card-r:0;--shadow:none;--card-bd:1px solid var(--line)",
		css: `
.p-moderno .btn{font-weight:500}
.p-moderno .sec+.sec{border-top:1px solid var(--line)}
.p-moderno .sv-cards .sv-items{gap:0;border-top:1px solid var(--line-strong);border-left:1px solid var(--line)}
.p-moderno .sv-cards li{padding:var(--s5);border:0;border-right:1px solid var(--line);border-bottom:1px solid var(--line);background:var(--surface)}
.p-moderno .hero-centered{background-color:var(--bg);color:var(--text);background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:64px 64px}
.p-moderno .hero-centered .btn-main{background:var(--primary);color:var(--primary-contrast)}
`,
	},
	noturno: {
		label: "Noturno",
		fits: "barbearia, bar de drinks, hamburgueria, tatuagem, casa de show",
		heading: ["Syne", "Unbounded", "DM Serif Display"],
		body: ["Manrope", "DM Sans"],
		palette: { background: "#0f0e0d", surface: "#191715", text: "#f2ede5", muted: "#a59c90", primary: "#d4a35a", accent: "#ff5b3a", tint: 0.05 },
		radius: 6,
		spacing: "normal",
		weight: 700,
		vars: "--h-case:uppercase;--h-lh:.98;--h-tr:-.01em;--h1:clamp(44px,7.4vw,92px);--btn-r:999px;--img-r:6px;--shadow:none;--card-bd:1px solid var(--line)",
		css: `
.p-noturno .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-noturno .hero-photo .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-noturno .hero-centered,.p-noturno .ct-band{background:var(--surface);color:var(--text);border-block:1px solid var(--line)}
.p-noturno .hero-centered .btn-main,.p-noturno .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-noturno .sec-tint{background:var(--surface)}
.p-noturno .sv-price{color:var(--primary)}
.p-noturno .ft-dark{background:var(--surface);color:var(--text)}
`,
	},
	delicado: {
		label: "Delicado",
		fits: "doceria, salão de beleza, estética, florista, ateliê de noivas",
		heading: ["Cormorant Garamond", "Playfair Display"],
		body: ["Karla", "Manrope", "Nunito Sans"],
		palette: { background: "#f8efe9", surface: "#fffaf6", text: "#3a2a2d", muted: "#7a6669", primary: "#a4566a", accent: "#e4bfb3", tint: 0.025 },
		radius: 14,
		spacing: "airy",
		weight: 500,
		vars: "--h-lh:1;--h-tr:-.01em;--h1:clamp(50px,8vw,96px);--h2:clamp(36px,5vw,62px);--btn-r:999px;--img-r:14px;--shadow:none;--card-bd:1px solid var(--line)",
		css: `
.p-delicado .hero h1,.p-delicado .hero-title,.p-delicado .ab-statement,.p-delicado blockquote{font-style:italic}
.p-delicado .hero-img,.p-delicado .ab-img{border-radius:999px 999px var(--img-r) var(--img-r)}
.p-delicado .btn-ghost{border-width:1px}
.p-delicado .hero-centered{background:color-mix(in srgb,var(--accent) 45%,var(--bg));color:var(--text)}
.p-delicado .hero-centered .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-delicado .sv-price{color:color-mix(in srgb,var(--primary) 78%,var(--text));font-style:italic}
.p-delicado .ct-band{background:color-mix(in srgb,var(--accent) 45%,var(--bg));color:var(--text)}
.p-delicado .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
`,
	},
} satisfies Record<string, Personality>;

export type PersonalityName = keyof typeof PERSONALITIES;
export const PERSONALITY_NAMES = Object.keys(PERSONALITIES) as PersonalityName[];

/** Google Fonts css2 `family=` value per font: only the weights/styles the personalities use. */
export const FONT_SPECS: Record<string, string> = {
	Fraunces: "Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700",
	"Playfair Display": "Playfair+Display:ital,wght@0,500;0,600;0,700;1,500",
	Lora: "Lora:wght@500;600;700",
	"Bricolage Grotesque": "Bricolage+Grotesque:wght@500;600;700;800",
	Poppins: "Poppins:wght@600;700",
	Outfit: "Outfit:wght@600;700",
	"Space Grotesk": "Space+Grotesk:wght@500;600;700",
	Archivo: "Archivo:wght@600;700;800;900",
	"Instrument Serif": "Instrument+Serif:ital@0;1",
	Gloock: "Gloock",
	"DM Serif Display": "DM+Serif+Display:ital@0;1",
	"Young Serif": "Young+Serif",
	Anton: "Anton",
	"Alfa Slab One": "Alfa+Slab+One",
	Shrikhand: "Shrikhand",
	"Big Shoulders Display": "Big+Shoulders+Display:wght@700;800;900",
	"Cormorant Garamond": "Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600",
	Syne: "Syne:wght@600;700;800",
	Unbounded: "Unbounded:wght@500;600;700",
	"Familjen Grotesk": "Familjen+Grotesk:wght@500;600;700",
	"Inter Tight": "Inter+Tight:wght@500;600;700",
	Inter: "Inter:wght@400;500;600;700",
	"DM Sans": "DM+Sans:wght@400;500;600;700",
	"Nunito Sans": "Nunito+Sans:wght@400;500;600;700",
	"Work Sans": "Work+Sans:wght@400;500;600;700",
	Manrope: "Manrope:wght@400;500;600;700",
	"Source Sans 3": "Source+Sans+3:wght@400;500;600;700",
	"Instrument Sans": "Instrument+Sans:wght@400;500;600;700",
	Figtree: "Figtree:wght@400;500;600;700;800",
	Karla: "Karla:wght@400;500;600;700",
	"IBM Plex Sans": "IBM+Plex+Sans:wght@400;500;600;700",
};

/** Fonts that only come in one weight: headings must use 400 or the browser fakes bold. */
export const SINGLE_WEIGHT = new Set(["Instrument Serif", "Gloock", "DM Serif Display", "Young Serif", "Anton", "Alfa Slab One", "Shrikhand"]);

/** Fallback stack per heading font, so the page looks right before (or without) the webfont. */
const SERIF = new Set(["Fraunces", "Playfair Display", "Lora", "Instrument Serif", "Gloock", "DM Serif Display", "Young Serif", "Cormorant Garamond", "Alfa Slab One", "Shrikhand"]);
const CONDENSED = new Set(["Anton", "Big Shoulders Display"]);
export const fallbackFor = (font: string) =>
	CONDENSED.has(font) ? '"Arial Narrow",Impact,sans-serif' : SERIF.has(font) ? "Georgia,serif" : "system-ui,-apple-system,sans-serif";
