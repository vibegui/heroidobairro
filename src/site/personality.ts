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
	/** How the copy talks in this direction (prompt). */
	voice: string;
	/**
	 * Layout grammar: the body order it wants (Header/Footer go at the ends anyway) and the variant per
	 * section. The model may break it; when it leaves a variant out, this one is used (generate.ts).
	 */
	layout: { order: string[]; variants: Record<string, string> };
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
		voice: "Seca e precisa, como cardápio de restaurante de chef: substantivos, pouco adjetivo, frases de quatro a oito palavras.",
		layout: { order: ["Hero", "About", "Services", "Gallery", "Reviews", "Cta", "LocationHours"], variants: { Header: "simple", Hero: "photo", Services: "list", About: "centered", Gallery: "strip", Reviews: "spotlight", Cta: "card", LocationHours: "cards", Footer: "light" } },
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
.p-feira .sec-tint{background:var(--wash)}
@media (min-width:860px){.p-feira .hero-photo::after{background:none}.p-feira .hero-photo .hero-copy{padding:var(--s6) var(--s5);background:var(--primary);color:var(--primary-contrast);border:2.5px solid var(--text);box-shadow:10px 10px 0 var(--text);text-shadow:none}}
.p-feira .hero-photo .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-feira .hero-photo .btn-ghost{background:var(--bg);color:var(--text)}
.p-feira .hero-centered{background-color:var(--primary);background-image:radial-gradient(color-mix(in srgb,var(--primary-contrast) 20%,transparent) 1.6px,transparent 1.8px);background-size:20px 20px}
.p-feira .hero-centered .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-feira .hero-split{background:var(--accent);color:var(--accent-contrast)}
.p-feira .ct-band{background:var(--accent);color:var(--accent-contrast);border-block:2.5px solid var(--text)}
.p-feira .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-feira .sv-cards li{border-top:2.5px solid var(--text)}
.p-feira .sv-price{display:inline-block;align-self:flex-start;padding:2px 10px;background:var(--accent);color:var(--accent-contrast);border:2px solid var(--text);font:800 16px/1.3 var(--font-body)}
`,
		voice: "Grito de feira: curto, no imperativo, com o preço e o produto na frente. Pode ter graça, nunca exclamação.",
		layout: { order: ["Hero", "Marquee", "Services", "Gallery", "Cta", "Reviews", "LocationHours"], variants: { Header: "bar", Hero: "card", Marquee: "band", Services: "big", Gallery: "grid", Reviews: "wall", Cta: "band", LocationHours: "banner", Footer: "brand" } },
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
.p-boteco .sv-board .sv-price{color:var(--accent-on-text)}
.p-boteco .sv-board .sv-desc{color:var(--bg)}
.p-boteco .ct-band{border-top:6px solid var(--accent)}
@media (min-width:760px){.p-boteco .sv-board{padding:var(--s8)}}
`,
		voice: "Papo de balcão de boteco carioca: informal, com gíria leve e concreta (chope, porção, saideira), nunca forçada.",
		layout: { order: ["Hero", "Services", "Marquee", "Gallery", "Reviews", "Cta", "LocationHours"], variants: { Header: "simple", Hero: "photo", Marquee: "tape", Services: "menu", Gallery: "strip", Reviews: "wall", Cta: "band", LocationHours: "map", Footer: "dark" } },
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
		voice: "Dono antigo de padaria de bairro: cordial, sem pressa, fala de horário, de fornada e de encomenda.",
		layout: { order: ["Hero", "Services", "About", "Gallery", "Reviews", "Cta", "LocationHours"], variants: { Header: "centered", Hero: "card", Services: "menu", About: "split", Gallery: "mosaic", Reviews: "spotlight", Cta: "card", LocationHours: "cards", Footer: "dark" } },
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
		voice: "Técnico e direto, como quem dá orçamento: o que faz, em quanto tempo, como pedir.",
		layout: { order: ["Hero", "Services", "About", "Reviews", "Gallery", "Cta", "LocationHours"], variants: { Header: "bar", Hero: "photo", Services: "list", About: "highlights", Gallery: "grid", Reviews: "score", Cta: "split", LocationHours: "banner", Footer: "light" } },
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
		voice: "Noite, pouca palavra: frases curtas e com ritmo, como letreiro de porta de bar.",
		layout: { order: ["Hero", "Marquee", "Services", "Gallery", "Reviews", "Cta", "LocationHours"], variants: { Header: "simple", Hero: "photo", Marquee: "outline", Services: "menu", Gallery: "strip", Reviews: "spotlight", Cta: "band", LocationHours: "map", Footer: "dark" } },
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
.p-delicado .hero-centered{background:var(--wash);color:var(--text)}
.p-delicado .hero-centered .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-delicado .sv-price{color:var(--primary-ink);font-style:italic}
.p-delicado .ct-band{background:var(--wash);color:var(--text)}
.p-delicado .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
`,
		voice: "Cuidadosa e próxima, como quem atende com hora marcada: fala do cliente, do detalhe e do tempo dele.",
		layout: { order: ["Hero", "About", "Services", "Gallery", "Reviews", "Cta", "LocationHours"], variants: { Header: "centered", Hero: "collage", Services: "list", About: "centered", Gallery: "collage", Reviews: "spotlight", Cta: "card", LocationHours: "cards", Footer: "light" } },
	},
	// ---- Directions with their own layout grammar (poster heroes, marquees, collages, review walls).
	cartaz: {
		label: "Cartaz",
		fits: "lanchonete, hamburgueria, açaí, loja popular, academia, estúdio, tudo que é barulhento e jovem",
		heading: ["Archivo Black", "Dela Gothic One", "Anton"],
		body: ["Archivo", "Figtree"],
		palette: { background: "#f2f2f0", surface: "#ffffff", text: "#0a0a0a", muted: "#474747", primary: "#ff3d00", accent: "#1636ff", tint: 0 },
		radius: 0,
		spacing: "normal",
		weight: 400,
		vars: "--h-case:uppercase;--h-lh:.9;--h-tr:-.01em;--h1:clamp(56px,9vw,112px);--h2:clamp(40px,6.4vw,88px);--btn-r:0;--img-r:0;--card-r:0;--shadow:none;--card-bd:3px solid var(--text)",
		css: `
.p-cartaz .hd{border-bottom:3px solid var(--text);background:var(--bg)}
.p-cartaz .btn{border:3px solid currentColor;text-transform:uppercase;letter-spacing:.04em;font-weight:800}
.p-cartaz .btn-ghost,.p-cartaz .hd-cta{background:transparent;color:inherit}
.p-cartaz .sec+.sec,.p-cartaz .sec+.ct,.p-cartaz .ct+.sec{border-top:3px solid var(--text)}
.p-cartaz .sec h2{max-width:none}
.p-cartaz .sec-tint{background:var(--bg)}
.p-cartaz .hero-poster .hero-pic{rotate:0deg;outline:0;border:3px solid var(--primary-contrast)}
.p-cartaz .hero-poster .sticker{rotate:8deg;border-radius:0;clip-path:polygon(50% 0,61% 12%,76% 6%,80% 22%,96% 26%,90% 41%,100% 54%,88% 64%,92% 80%,76% 82%,68% 97%,54% 88%,40% 100%,32% 86%,15% 90%,14% 74%,0 66%,10% 52%,2% 36%,18% 30%,20% 12%,36% 14%);box-shadow:none;width:clamp(124px,13vw,168px)}
.p-cartaz .ct-band{background:var(--accent);color:var(--accent-contrast)}
.p-cartaz .ct-band .btn-main{background:var(--accent-contrast);color:var(--accent)}
.p-cartaz .rv-wall li{rotate:0deg}
.p-cartaz .gl-items img{filter:contrast(1.06) saturate(1.1)}
`,
		voice: "Cartaz de rua: frases curtas, no imperativo, com o produto e o horário na frente. Zero adjetivo vazio, pode ter graça seca.",
		layout: { order: ["Hero", "Marquee", "Services", "Gallery", "Reviews", "Cta", "LocationHours"], variants: { Header: "simple", Hero: "poster", Marquee: "band", Services: "big", Gallery: "grid", Reviews: "wall", Cta: "band", LocationHours: "banner", Footer: "dark" } },
	},
	letreiro: {
		label: "Letreiro pintado",
		fits: "lanchonete antiga, pastelaria, bar de esquina, sorveteria, borracharia, armarinho, tudo com fachada pintada à mão",
		heading: ["Ultra", "Rye", "Shrikhand"],
		body: ["Karla", "Work Sans"],
		palette: { background: "#f6f6f2", surface: "#ffffff", text: "#1b1410", muted: "#5a4d45", primary: "#c8201e", accent: "#f5b700", tint: 0.04 },
		radius: 6,
		spacing: "normal",
		weight: 400,
		vars: "--h-lh:1;--h-tr:.005em;--h1:clamp(48px,8vw,100px);--h2:clamp(34px,5vw,64px);--btn-r:6px;--img-r:6px;--card-r:6px;--shadow:none;--card-bd:2px solid var(--text)",
		css: `
.p-letreiro .hd{border-bottom:0}
.p-letreiro .hd::after{content:"";position:absolute;left:0;right:0;top:100%;height:12px;background:radial-gradient(circle at 12px 0,var(--primary) 11px,transparent 12px) 0 0/24px 12px repeat-x}
.p-letreiro .sec h2{color:var(--primary-ink);text-shadow:.05em .05em 0 var(--accent)}
.p-letreiro .hero-poster h1,.p-letreiro .hero-collage h1,.p-letreiro .hero-minimal h1{text-shadow:.05em .05em 0 var(--accent)}
.p-letreiro .hero-poster{border-bottom:6px solid var(--accent)}
.p-letreiro .btn{border:2px solid var(--text);box-shadow:3px 3px 0 var(--text);font-weight:700}
.p-letreiro .btn-ghost,.p-letreiro .hd-cta,.p-letreiro .hero .btn-ghost{background:var(--surface);color:var(--text)}
.p-letreiro .rv blockquote,.p-letreiro .ab-statement{font-family:var(--font-body);font-weight:700;letter-spacing:0}
.p-letreiro .sv-board{padding:var(--s7) var(--s5);background:var(--surface);border:3px solid var(--text);outline:3px solid var(--primary);outline-offset:-11px;border-radius:var(--card-r)}
.p-letreiro .sv-board h2{text-align:center;max-width:none}
.p-letreiro .sv-price{color:var(--primary-ink)}
.p-letreiro .sec-tint{background:var(--wash)}
.p-letreiro .ct-band{background:var(--primary);color:var(--primary-contrast);border-block:6px solid var(--accent)}
.p-letreiro .ct-band .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-letreiro .mq-band{background:var(--accent);color:var(--accent-contrast);border-block:3px solid var(--text)}
@media (min-width:760px){.p-letreiro .sv-board{padding:var(--s8)}}
`,
		voice: "Placa de comércio antigo: o nome da coisa e o preço, sem rodeio, com o orgulho de quem pinta a fachada à mão. Pode usar \"desde\" e \"o legítimo\" só quando o fato estiver nos dados.",
		layout: { order: ["Hero", "Services", "Marquee", "Gallery", "Reviews", "Cta", "LocationHours"], variants: { Header: "bar", Hero: "poster", Marquee: "band", Services: "menu", Gallery: "mosaic", Reviews: "spotlight", Cta: "band", LocationHours: "cards", Footer: "dark" } },
	},
	neon: {
		label: "Neon",
		fits: "karaokê, bar de noite, casa de show, tabacaria, hamburgueria noturna, game, tatuagem, balada",
		heading: ["Bungee", "Righteous", "Unbounded"],
		body: ["Chivo", "Manrope"],
		palette: { background: "#0b0a12", surface: "#16141f", text: "#f4f2ff", muted: "#aba7c4", primary: "#ff2e88", accent: "#2de2ff", tint: 0.05 },
		radius: 14,
		spacing: "normal",
		weight: 400,
		vars: "--h-case:uppercase;--h-lh:1.02;--h-tr:0;--h1:clamp(44px,7.6vw,96px);--btn-r:999px;--img-r:14px;--card-r:14px;--shadow:none;--card-bd:1px solid var(--line)",
		css: `
body.p-neon{background-image:radial-gradient(90% 40% at 50% 0,color-mix(in srgb,var(--primary) 10%,transparent),transparent 70%)}
.p-neon h1,.p-neon .sec h2{text-shadow:0 0 .04em var(--text),0 0 .3em var(--primary),0 0 .8em color-mix(in srgb,var(--primary) 55%,transparent)}
.p-neon .rv blockquote,.p-neon .ab-statement{font-family:var(--font-body);font-weight:600;text-transform:none}
.p-neon .btn-main{background:var(--primary);color:var(--primary-contrast);box-shadow:0 0 28px -6px var(--primary)}
.p-neon .hero-poster{background:transparent;color:var(--text)}
.p-neon .hero-poster .btn-ghost{color:var(--text)}
.p-neon .hero-poster .hero-pic{outline:2px solid var(--primary);rotate:-1.5deg;box-shadow:0 0 60px -10px var(--primary)}
.p-neon .hero-poster .sticker{box-shadow:0 0 0 3px var(--accent),0 0 30px var(--accent)}
.p-neon .mq-band{background:var(--surface);color:var(--text);border-block:1px solid color-mix(in srgb,var(--primary) 60%,transparent)}
.p-neon .mq-band li::after{background:var(--accent);box-shadow:0 0 10px var(--accent)}
.p-neon .mq-outline{background:transparent}
.p-neon .mq-outline .mq-run li{-webkit-text-stroke-color:var(--accent);filter:drop-shadow(0 0 10px color-mix(in srgb,var(--accent) 70%,transparent))}
.p-neon .sv-big .sv-items,.p-neon .sv-big li{border-color:var(--line-strong)}
.p-neon .sec-tint,.p-neon .ft-dark{background:var(--surface);color:var(--text)}
.p-neon .ct-band{background:var(--surface);color:var(--text);border-block:1px solid var(--primary)}
.p-neon .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-neon .gl-items img{box-shadow:0 0 0 1px var(--line)}
@media (prefers-reduced-motion:no-preference){.p-neon .hero h1{animation:neon-on 1.6s cubic-bezier(.2,.8,.2,1) both}@keyframes neon-on{0%{opacity:.25}12%{opacity:1}18%{opacity:.4}26%,100%{opacity:1}}}
`,
		voice: "Noite e microfone: frases curtas que chamam a turma, ditas como locutor de karaokê. Nada de \"venha viver\".",
		layout: { order: ["Hero", "Marquee", "Gallery", "Services", "Reviews", "Cta", "LocationHours"], variants: { Header: "simple", Hero: "poster", Marquee: "outline", Services: "big", Gallery: "strip", Reviews: "wall", Cta: "band", LocationHours: "map", Footer: "dark" } },
	},
	caderno: {
		label: "Feito à mão",
		fits: "doceria caseira, confeitaria de encomenda, café pequeno, brechó, ateliê, pet shop, quitanda, negócio de família",
		heading: ["Caprasimo", "Fredoka"],
		body: ["Nunito", "Figtree"],
		palette: { background: "#f5f4f0", surface: "#ffffff", text: "#2a211b", muted: "#62574f", primary: "#e4572e", accent: "#2f8f6a", tint: 0.05 },
		radius: 14,
		spacing: "normal",
		weight: 400,
		vars: "--h-lh:1.02;--h-tr:-.01em;--btn-r:14px;--img-r:6px;--card-r:14px;--shadow:0 18px 34px -22px var(--scrim);--card-bd:2px solid var(--text)",
		css: `
.p-caderno .btn{border:2px solid var(--text);box-shadow:3px 4px 0 var(--text);font-weight:800;rotate:-1deg}
.p-caderno .btn:hover{rotate:0deg}
.p-caderno .btn-ghost,.p-caderno .hd-cta,.p-caderno .hero .btn-ghost{background:var(--surface);color:var(--text)}
.p-caderno .sec h2{position:relative;isolation:isolate;width:fit-content}
.p-caderno .sec h2::after{content:"";position:absolute;left:-.12em;right:-.2em;bottom:-.04em;height:.36em;z-index:-1;background:color-mix(in srgb,var(--accent) 30%,transparent);border-radius:40% 60% 50% 45%;rotate:-1.5deg}
.p-caderno .hero-pics::before{content:"";position:absolute;z-index:3;top:-14px;left:58%;width:132px;height:32px;translate:-50%;rotate:-5deg;background:color-mix(in srgb,var(--accent) 40%,transparent)}
.p-caderno .sec-tint{background:var(--wash)}
.p-caderno .sv-list li,.p-caderno .sv-cards li{border-top:2px dashed var(--line-strong)}
.p-caderno .sv-price{color:var(--primary-ink)}
.p-caderno .ct-band{background:var(--primary);color:var(--primary-contrast)}
.p-caderno .ct-band .btn-main{background:var(--surface);color:var(--text)}
.p-caderno .mq-tape{background:var(--surface);color:var(--text);border-block:2px dashed var(--line-strong)}
.p-caderno .rv-wall li{box-shadow:var(--shadow)}
@media (prefers-reduced-motion:reduce){.p-caderno .btn{rotate:none}}
`,
		voice: "Conversa de quem faz tudo em casa: primeira pessoa do plural, calor sem melação, fala da fornada, da encomenda e do prazo.",
		layout: { order: ["Hero", "Services", "Gallery", "Marquee", "About", "Reviews", "Cta", "LocationHours"], variants: { Header: "centered", Hero: "collage", Marquee: "tape", Services: "list", About: "centered", Gallery: "collage", Reviews: "wall", Cta: "band", LocationHours: "cards", Footer: "light" } },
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
	Archivo: "Archivo:wght@400;500;600;700;800;900",
	"Archivo Black": "Archivo+Black",
	"Dela Gothic One": "Dela+Gothic+One",
	Ultra: "Ultra",
	Rye: "Rye",
	Bungee: "Bungee",
	Righteous: "Righteous",
	Chivo: "Chivo:wght@400;500;600;700",
	Caprasimo: "Caprasimo",
	Fredoka: "Fredoka:wght@500;600;700",
	Nunito: "Nunito:wght@400;500;600;700;800",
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
export const SINGLE_WEIGHT = new Set(["Instrument Serif", "Gloock", "DM Serif Display", "Young Serif", "Anton", "Alfa Slab One", "Shrikhand", "Archivo Black", "Dela Gothic One", "Ultra", "Rye", "Bungee", "Righteous", "Caprasimo"]);

/**
 * How wide each heading font sets, relative to an average display face: the poster hero sizes the name
 * so its longest word fits the line (Hero.tsx --fit × --poster-k). Wide slabs < 1, condensed > 1.
 */
export const POSTER_K: Record<string, number> = {
	Ultra: 0.66, Rye: 0.72, "Alfa Slab One": 0.7, "Dela Gothic One": 0.72, Shrikhand: 0.78, Bungee: 0.76, Unbounded: 0.76, "Archivo Black": 0.82, Syne: 0.8, Caprasimo: 0.84,
	Righteous: 0.92, "Young Serif": 0.88, Gloock: 0.92, Fredoka: 0.95, Anton: 1.3, "Big Shoulders Display": 1.35, "Instrument Serif": 1.2, "Cormorant Garamond": 1.2,
};

/** Fallback stack per heading font, so the page looks right before (or without) the webfont. */
const SERIF = new Set(["Fraunces", "Playfair Display", "Lora", "Instrument Serif", "Gloock", "DM Serif Display", "Young Serif", "Cormorant Garamond", "Alfa Slab One", "Shrikhand", "Ultra", "Rye", "Caprasimo"]);
const CONDENSED = new Set(["Anton", "Big Shoulders Display"]);
export const fallbackFor = (font: string) =>
	CONDENSED.has(font) ? '"Arial Narrow",Impact,sans-serif' : SERIF.has(font) ? "Georgia,serif" : "system-ui,-apple-system,sans-serif";

/** A direction's layout grammar, widened (the literal types of PERSONALITIES don't index by string). */
export const layoutOf = (n: PersonalityName): Personality["layout"] => PERSONALITIES[n].layout;
