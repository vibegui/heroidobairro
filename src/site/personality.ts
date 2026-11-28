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
		vars: "--h-lh:.96;--h-tr:-.02em;--h1:clamp(56px,10.5vw,152px);--h2:clamp(40px,6.2vw,80px);--btn-r:0;--img-r:0;--card-r:0;--shadow:none;--shadow-sm:none;--card-bg:transparent;--card-bd:0;--eb-tr:.2em;--eb-size:12px",
		css: `
.p-editorial .btn{min-height:50px;background:var(--text);color:var(--bg);font-weight:500;letter-spacing:.01em}
.p-editorial .btn-ghost{background:transparent;color:inherit;border-color:currentColor}
.p-editorial .sec+.sec,.p-editorial .sec+.ct,.p-editorial .ct+.sec{border-top:1px solid var(--line)}
.p-editorial .sec-tint{background:var(--bg)}
.p-editorial .sec h2{max-width:13ch}
.p-editorial blockquote,.p-editorial .ab-statement{font-style:italic}
.p-editorial .hero-photo{display:block;min-height:0;padding:0;background:var(--bg);color:var(--text)}
.p-editorial .hero-photo .hero-bg{position:relative;z-index:0;height:min(54svh,560px)}
.p-editorial .hero-photo::after{display:none}
.p-editorial .hero-photo .hero-in{padding-block:calc(var(--space)*6) calc(var(--space)*9)}
.p-editorial .hero-photo h1,.p-editorial .hero-photo .lead{text-shadow:none}
.p-editorial .hero-photo .eyebrow{color:var(--muted)}
.p-editorial .hero-photo .btn-main{background:var(--text);color:var(--bg)}
.p-editorial .hero-centered{background:var(--bg);color:var(--text);text-align:left;border-bottom:1px solid var(--line)}
.p-editorial .hero-centered h1,.p-editorial .hero-centered .lead{margin-inline:0}
.p-editorial .hero-centered .actions,.p-editorial .hero-centered .hero-facts{justify-content:flex-start}
.p-editorial .hero-centered .eyebrow{color:var(--muted)}
.p-editorial .hero-centered .btn-main{background:var(--text);color:var(--bg)}
.p-editorial .sv-cards li{padding:calc(var(--space)*3) 0 0;border-top:1px solid var(--text)}
.p-editorial .ct-band{background:var(--text);color:var(--bg)}
.p-editorial .ct-band .btn-main{background:var(--bg);color:var(--text)}
.p-editorial .chip-rating{background:none;padding:0;border-radius:0}
@media (min-width:860px){.p-editorial .hero-photo .hero-copy,.p-editorial .hero-centered .hero-copy{display:grid;grid-template-columns:1fr 1fr;column-gap:calc(var(--space)*8);align-items:end}.p-editorial .hero-copy>h1,.p-editorial .hero-copy>.eyebrow{grid-column:1/-1}.p-editorial .hero-copy>.lead{margin-top:calc(var(--space)*4)}}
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
		vars: "--h-case:uppercase;--h-lh:.9;--h-tr:.005em;--h1:clamp(54px,11vw,136px);--h2:clamp(42px,6.6vw,84px);--btn-r:999px;--img-r:0;--card-r:0;--shadow:7px 7px 0 var(--text);--shadow-sm:5px 5px 0 var(--text);--card-bd:2.5px solid var(--text);--eb-tr:.14em",
		css: `
.p-feira .btn{border:2.5px solid var(--text);box-shadow:4px 4px 0 var(--text);font-weight:800;text-transform:uppercase;letter-spacing:.04em;font-size:15px}
.p-feira .btn:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--text)}
.p-feira .btn-ghost{background:var(--bg);color:var(--text)}
.p-feira .chip-rating{rotate:-3deg;padding:9px 16px;border-radius:0;background:var(--accent);color:var(--accent-contrast);border:2.5px solid var(--text);box-shadow:4px 4px 0 var(--text);font-weight:700}
.p-feira .chip-rating .stars>i{color:var(--text)}
.p-feira .eyebrow{display:inline-block;padding:5px 10px;background:var(--text);color:var(--bg);font-weight:700}
.p-feira .sec-tint{background:color-mix(in srgb,var(--accent) 34%,var(--bg))}
.p-feira .hero-photo{align-items:flex-end}
.p-feira .hero-photo::after{background:none}
.p-feira .hero-photo .hero-copy{max-width:760px;padding:calc(var(--space)*4);background:var(--primary);color:var(--primary-contrast);border:2.5px solid var(--text);box-shadow:10px 10px 0 var(--text)}
.p-feira .hero-photo h1,.p-feira .hero-photo .lead{text-shadow:none}
.p-feira .hero-photo .eyebrow{background:var(--accent);color:var(--accent-contrast);opacity:1}
.p-feira .hero-photo .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-feira .hero-photo .btn-ghost{background:var(--bg);color:var(--text)}
.p-feira .hero-centered{background-color:var(--primary);background-image:radial-gradient(color-mix(in srgb,var(--primary-contrast) 22%,transparent) 1.6px,transparent 1.8px);background-size:20px 20px}
.p-feira .hero-centered .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-feira .hero-split{background:var(--accent)}
.p-feira .ct-band{background:var(--accent);color:var(--accent-contrast);border-block:2.5px solid var(--text)}
.p-feira .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-feira .sv-num,.p-feira .sv-icon{font-family:var(--font-heading)}
.p-feira .sv-list .sv-price,.p-feira .sv-menu .sv-price{padding:2px 10px;background:var(--accent);color:var(--accent-contrast);border:2px solid var(--text);font-family:var(--font-body);font-size:16px}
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
		vars: "--h-lh:1;--h-tr:0;--h1:clamp(46px,8.6vw,104px);--h2:clamp(34px,5.4vw,62px);--btn-r:4px;--img-r:4px;--card-r:4px;--shadow:none;--shadow-sm:none;--card-bd:2px solid var(--text);--eb-tr:.22em",
		css: `
.p-boteco .hd{position:sticky}
.p-boteco .hd::after{content:"";position:absolute;left:0;right:0;top:100%;height:14px;background:repeating-linear-gradient(90deg,var(--primary) 0 28px,var(--surface) 28px 56px);-webkit-mask:radial-gradient(14px 14px at 14px 0,#000 98%,transparent) 0 0/28px 14px repeat-x;mask:radial-gradient(14px 14px at 14px 0,#000 98%,transparent) 0 0/28px 14px repeat-x}
.p-boteco .btn{text-transform:uppercase;letter-spacing:.07em;font-weight:700;font-size:15px}
.p-boteco .eyebrow{display:inline-block;padding:5px 12px;background:var(--primary);color:var(--primary-contrast);font-weight:700}
.p-boteco .hero-photo .eyebrow,.p-boteco .hero-centered .eyebrow{background:var(--accent);color:var(--accent-contrast);opacity:1}
.p-boteco .sec-tint,.p-boteco .hero-split{background-color:var(--tint);background-image:conic-gradient(from 45deg,color-mix(in srgb,var(--primary) 9%,transparent) 25%,transparent 0 50%,color-mix(in srgb,var(--primary) 9%,transparent) 0 75%,transparent 0);background-size:44px 44px}
.p-boteco .hero-centered{background-image:conic-gradient(from 45deg,color-mix(in srgb,var(--primary-contrast) 9%,transparent) 25%,transparent 0 50%,color-mix(in srgb,var(--primary-contrast) 9%,transparent) 0 75%,transparent 0);background-size:56px 56px}
.p-boteco .sv-board{background:var(--text);color:var(--bg);border:0;outline:2px solid color-mix(in srgb,var(--bg) 30%,transparent);outline-offset:-14px}
.p-boteco .sv-board .eyebrow{background:var(--accent);color:var(--accent-contrast)}
.p-boteco .sv-board .sv-dots{border-color:color-mix(in srgb,var(--bg) 35%,transparent)}
.p-boteco .sv-board .sv-price{color:var(--accent)}
.p-boteco .sv-board .sv-desc{color:color-mix(in srgb,var(--bg) 70%,transparent)}
.p-boteco .ct-band{border-top:6px solid var(--accent)}
.p-boteco .chip-rating{border-radius:4px}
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
		vars: "--h-lh:1.04;--h-tr:-.015em;--btn-r:999px;--img-r:4px;--card-r:6px;--shadow:none;--shadow-sm:none;--card-bd:1px solid var(--line);--eb-case:none;--eb-tr:0;--eb-size:19px;--eb-font:var(--font-heading);--eb-style:italic",
		css: `
.p-classico body,body.p-classico{background-image:${GRAIN}}
.p-classico .hero-img,.p-classico .ab-img,.p-classico .ab-banner{outline:1px solid var(--text);outline-offset:9px}
.p-classico .sec h2{position:relative;padding-bottom:calc(var(--space)*2.5)}
.p-classico .sec h2::after{content:"";position:absolute;left:0;bottom:0;width:64px;border-bottom:3px double currentColor;opacity:.6}
.p-classico .ab-centered h2::after,.p-classico .rv-v-spotlight h2::after,.p-classico .sv-board h2::after{left:50%;translate:-50% 0}
.p-classico .sv-list li{border-bottom-style:dashed}
.p-classico .hero-centered{background-color:var(--bg);background-image:${GRAIN};color:var(--text)}
.p-classico .hero-centered .hero-in{max-width:880px;padding:calc(var(--space)*6) calc(var(--space)*3);border:1px solid var(--text);outline:1px solid var(--text);outline-offset:8px}
.p-classico .hero-centered .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-classico .hero-centered .eyebrow{color:var(--primary)}
.p-classico .ct-band{background:var(--primary)}
.p-classico .chip-rating{background:var(--surface);color:var(--text);border:1px solid var(--line)}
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
		vars: "--h-lh:.96;--h-tr:-.045em;--h1:clamp(50px,10vw,128px);--h2:clamp(38px,6vw,72px);--btn-r:2px;--img-r:2px;--card-r:0;--shadow:none;--shadow-sm:none;--card-bd:1px solid var(--line);--eb-tr:.08em",
		css: `
.p-moderno .btn{font-weight:500}
.p-moderno .sec+.sec{border-top:1px solid var(--line)}
.p-moderno .eyebrow::before{content:"";display:inline-block;width:9px;height:9px;margin-right:10px;background:var(--accent);vertical-align:1px}
.p-moderno .sv-cards .sv-items{gap:0;border-top:1px solid var(--line);border-left:1px solid var(--line)}
.p-moderno .sv-cards li{border:0;border-right:1px solid var(--line);border-bottom:1px solid var(--line);background:var(--surface)}
.p-moderno .sv-num{font:600 44px/1 var(--font-heading);letter-spacing:-.04em;color:var(--text)}
.p-moderno .hero-centered{background-color:var(--bg);color:var(--text);text-align:left;background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:64px 64px}
.p-moderno .hero-centered h1,.p-moderno .hero-centered .lead{margin-inline:0}
.p-moderno .hero-centered .actions,.p-moderno .hero-centered .hero-facts{justify-content:flex-start}
.p-moderno .hero-centered .eyebrow{color:var(--muted)}
.p-moderno .hero-centered .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-moderno .ct-band{text-align:left}
.p-moderno .ct-band h2,.p-moderno .ct-band .lead{margin-inline:0}
.p-moderno .ct-band .actions{justify-content:flex-start}
.p-moderno .chip-rating{border-radius:2px}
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
		vars: "--h-case:uppercase;--h-lh:.98;--h-tr:-.01em;--h1:clamp(46px,8.8vw,112px);--btn-r:999px;--img-r:6px;--shadow:none;--shadow-sm:none;--card-bd:1px solid var(--line);--eb-tr:.24em",
		css: `
.p-noturno .eyebrow{color:var(--primary)}
.p-noturno .btn-main,.p-noturno .hero .btn-main,.p-noturno .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast);box-shadow:0 0 0 1px var(--primary),0 12px 40px -12px var(--primary)}
.p-noturno .hero-photo::after{background:linear-gradient(180deg,color-mix(in srgb,var(--bg) 25%,transparent),color-mix(in srgb,var(--bg) 55%,transparent) 45%,var(--bg))}
.p-noturno .hero-centered,.p-noturno .ct-band{background:radial-gradient(70% 90% at 100% 0%,color-mix(in srgb,var(--primary) 26%,transparent),transparent 60%),var(--bg);color:var(--text)}
.p-noturno .hero-minimal h1{color:transparent;-webkit-text-stroke:1.5px var(--text)}
.p-noturno .sec-tint{background:var(--surface)}
.p-noturno .sv-num,.p-noturno .sv-list .sv-price,.p-noturno .sv-menu .sv-price{color:var(--primary)}
.p-noturno .ft-dark{background:var(--surface);color:var(--text)}
.p-noturno .chip-rating{background:color-mix(in srgb,var(--text) 10%,transparent)}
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
		vars: "--h-lh:1;--h-tr:-.01em;--h1:clamp(52px,9vw,116px);--h2:clamp(38px,5.6vw,66px);--btn-r:999px;--img-r:14px;--shadow:none;--shadow-sm:none;--card-bd:1px solid var(--line);--eb-case:none;--eb-tr:.01em;--eb-size:20px;--eb-font:var(--font-heading);--eb-style:italic",
		css: `
.p-delicado .hero h1,.p-delicado .ab-statement,.p-delicado blockquote{font-style:italic}
.p-delicado .hero-img,.p-delicado .ab-img{border-radius:999px 999px var(--img-r) var(--img-r)}
.p-delicado .btn-ghost{border-width:1px}
.p-delicado .hero-centered{background:radial-gradient(60% 70% at 50% 0%,color-mix(in srgb,var(--accent) 55%,transparent),transparent 70%),var(--bg);color:var(--text)}
.p-delicado .hero-centered .eyebrow{color:var(--primary)}
.p-delicado .hero-centered .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-delicado .sv-cards li{padding:calc(var(--space)*3) 0 0;background:none;border:0;border-top:1px solid var(--text);border-radius:0}
.p-delicado .sv-num{font:italic 500 22px var(--font-heading)}
.p-delicado .sv-cards .sv-price{background:none;color:var(--primary);padding:0;font:italic 600 21px var(--font-heading)}
.p-delicado .sv-list .sv-price,.p-delicado .sv-menu .sv-price{font:italic 600 22px var(--font-heading)}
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
