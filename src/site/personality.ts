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
	/**
	 * Other variants that keep the direction's character, and extra sections it can take when the data
	 * allows. grammarFor() rotates them per business, so two sites of one direction don't share a layout.
	 */
	alts?: { variants: Record<string, string[]>; extra: string[] };
	/** Phone contact bar: pill (floating, default) · full (edge to edge, flat) · fab (one round WhatsApp button). */
	mbar?: "pill" | "full" | "fab";
}

// Noise for paper texture, as a data URI (tiny, no request).
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.2 0 0 0 0 0.15 0 0 0 0 0.1 0 0 0 .07 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

// One azulejo tile (44px): a cross of quarter circles and a dot, on a two-tone diamond. Used as a frame and a band.
// Ink on white like a real azulejo: a central flower (dot + ring), quarter rings at the corners that
// join into circles across tiles, and the two diagonals.
const TILE =
	"radial-gradient(circle,var(--primary) 0 12%,transparent 12.5% 20%,var(--primary) 20.5% 25%,transparent 25.5%),radial-gradient(circle at 0 0,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),radial-gradient(circle at 100% 0,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),radial-gradient(circle at 0 100%,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),radial-gradient(circle at 100% 100%,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),linear-gradient(45deg,transparent 48.5%,color-mix(in srgb,var(--primary) 55%,var(--surface)) 49% 51%,transparent 51.5%),linear-gradient(-45deg,transparent 48.5%,color-mix(in srgb,var(--primary) 55%,var(--surface)) 49% 51%,transparent 51.5%),var(--surface)";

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
		alts: { variants: { Hero: ["type"], Services: ["columns"], About: ["split"], Gallery: ["mosaic", "film"], Reviews: ["carousel"], Cta: ["ticket"], LocationHours: ["poster"], Footer: ["big"], Stats: ["strip"], Faq: ["columns"], Divider: ["ornament"] }, extra: ["Stats", "Faq", "Divider"] },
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
		alts: { variants: { Hero: ["board", "poster"], Services: ["tags", "board"], Gallery: ["feed"], Reviews: ["chat"], LocationHours: ["route"], Badges: ["tags"], Faq: ["chat"], Divider: ["zigzag"] }, extra: ["Badges", "Faq", "Divider"] },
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
		alts: { variants: { Hero: ["board", "ticket"], Services: ["board"], Gallery: ["film", "grid"], Reviews: ["chat", "spotlight"], LocationHours: ["route"], Footer: ["big"], Schedule: ["board"], Badges: ["stamps"], Divider: ["zigzag"] }, extra: ["Schedule", "Badges", "Divider"] },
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
		alts: { variants: { Hero: ["frame"], Services: ["list"], About: ["centered"], Gallery: ["collage"], Reviews: ["cards"], Timeline: ["years"], Faq: ["accordion"], Badges: ["stamps"], Divider: ["ornament"] }, extra: ["Timeline", "Faq", "Badges", "Divider"] },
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
		alts: { variants: { Hero: ["type", "ticket"], Services: ["cards", "columns"], Reviews: ["carousel"], Cta: ["card"], LocationHours: ["route"], Stats: ["strip", "big"], Timeline: ["steps"], Faq: ["accordion", "columns"] }, extra: ["Stats", "Timeline", "Faq"] },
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
		alts: { variants: { Hero: ["type", "ticket"], Services: ["big", "board"], Gallery: ["film"], Reviews: ["carousel"], LocationHours: ["poster"], Footer: ["big"], Schedule: ["list", "board"], Badges: ["row"] }, extra: ["Schedule", "Badges"] },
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
		alts: { variants: { Hero: ["frame", "card"], Services: ["tiles"], About: ["split"], Gallery: ["mosaic", "feed"], Reviews: ["carousel", "chat"], Team: ["signature", "cards"], Faq: ["accordion"], Divider: ["ornament", "dots"] }, extra: ["Team", "Faq", "Divider"] },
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
.p-cartaz .hd{border-bottom:3px solid var(--text)}
.p-cartaz .hd:not(.hd-bar){background:var(--bg)}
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
		alts: { variants: { Hero: ["type"], Services: ["tags", "board"], Gallery: ["feed"], Reviews: ["carousel"], Cta: ["ticket"], LocationHours: ["poster"], Footer: ["big"], Badges: ["tags", "stamps"], Stats: ["stamps"] }, extra: ["Badges", "Stats"] },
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
		alts: { variants: { Hero: ["board", "frame"], Services: ["board", "tags"], Gallery: ["film"], Reviews: ["wall", "chat"], LocationHours: ["poster"], Footer: ["big"], Divider: ["dots", "zigzag"], Schedule: ["board"], Badges: ["stamps"] }, extra: ["Divider", "Schedule", "Badges"] },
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
		alts: { variants: { Hero: ["type"], Services: ["board"], Marquee: ["band"], Gallery: ["film", "feed"], Reviews: ["carousel", "chat"], LocationHours: ["poster"], Schedule: ["week", "board"], Badges: ["row"] }, extra: ["Schedule", "Badges"] },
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
		alts: { variants: { Hero: ["type"], Services: ["tags"], Gallery: ["feed"], Reviews: ["chat"], Team: ["signature", "cards"], Faq: ["chat", "accordion"], Divider: ["stitch", "dots"] }, extra: ["Team", "Faq", "Divider"] },
	},
	// ---- Brazilian street and print cultures (docs/vocab/README.md): each with its own hero, ornament and phone bar.
	azulejo: {
		label: "Azulejo",
		fits: "restaurante português, padaria portuguesa, bacalhoaria, adega, cantina, casa de pastel de nata, peixaria, mercearia antiga, casa de chá",
		heading: ["Bodoni Moda", "Rozha One"],
		body: ["Jost", "Mulish"],
		palette: { background: "#f7f9fd", surface: "#ffffff", text: "#0c1a3a", muted: "#45506b", primary: "#1f4fb3", accent: "#d9a43a", tint: 0.02 },
		radius: 2,
		spacing: "normal",
		weight: 700,
		vars: `--h-lh:1;--h-tr:-.01em;--h1:clamp(48px,7.4vw,96px);--h2:clamp(34px,4.8vw,60px);--btn-r:2px;--img-r:2px;--card-r:2px;--shadow:none;--card-bd:2px solid var(--primary);--frame-bg:${TILE};--frame-size:56px 56px`,
		css: `
.p-azulejo .hd{border-bottom:3px solid var(--primary)}
.p-azulejo .sec h2,.p-azulejo .hero:not(.hero-photo) h1{color:var(--primary-ink)}
.p-azulejo .hero-title,.p-azulejo .ab-statement,.p-azulejo .rv blockquote{font-style:italic}
.p-azulejo .btn{text-transform:uppercase;letter-spacing:.12em;font-size:14px;font-weight:500}
.p-azulejo .btn-ghost,.p-azulejo .hd-cta{border-color:var(--primary);color:var(--primary-ink)}
.p-azulejo .hero-frame .hero-img,.p-azulejo .ab-img,.p-azulejo .ab-banner{outline:2px solid var(--primary);outline-offset:6px}
.p-azulejo .sec-tint{background:var(--surface)}
.p-azulejo .ct-band{background:${TILE};background-size:64px 64px}
.p-azulejo .ct-band .ct-box{padding:var(--s6) var(--s5);background:var(--surface);color:var(--text);border-radius:var(--card-r)}
.p-azulejo .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast)}
.p-azulejo .ct-band .btn-ghost{color:var(--primary-ink)}
.p-azulejo .ft-brand{border-top:6px double var(--primary-contrast)}
.p-azulejo .fq-cols dt{color:var(--primary-ink);font-style:italic}
@media (min-width:860px){.p-azulejo .ct-band .ct-box{padding:var(--s7)}}
`,
		voice: "Casa portuguesa de bairro: cortês e direta, com o nome do prato e da casa, sem pressa. Pode usar \"da casa\", \"ao balcão\" e \"de segunda a sábado\"; nada de português de Portugal forçado.",
		layout: {
			order: ["Hero", "Divider", "Services", "About", "Gallery", "Reviews", "Faq", "Cta", "LocationHours"],
			variants: { Header: "centered", Hero: "frame", Divider: "tiles", Services: "tiles", About: "centered", Gallery: "mosaic", Reviews: "spotlight", Faq: "columns", Cta: "band", LocationHours: "map", Footer: "brand" },
		},
		alts: { variants: { Hero: ["card"], Services: ["menu"], About: ["split"], Gallery: ["grid"], Reviews: ["cards"], Faq: ["accordion"], Cta: ["ticket"], LocationHours: ["poster"], Timeline: ["years"], Schedule: ["list"] }, extra: ["Timeline", "Schedule"] },
	},
	cordel: {
		label: "Cordel",
		fits: "comida nordestina, casa do norte, tapiocaria, forró, sebo, livraria, artesanato, barbearia de bairro, feira nordestina, bar de música ao vivo",
		heading: ["Holtwood One SC", "Alfa Slab One"],
		body: ["Courier Prime", "Old Standard TT"],
		palette: { background: "#f3efe6", surface: "#fbf8f1", text: "#141210", muted: "#4a4540", primary: "#b3241c", accent: "#141210", tint: 0.09 },
		radius: 0,
		spacing: "normal",
		weight: 400,
		vars: "--h-case:uppercase;--h-lh:1.04;--h-tr:.01em;--h1:clamp(38px,6.2vw,80px);--h2:clamp(28px,4.2vw,52px);--btn-r:0;--img-r:0;--card-r:0;--shadow:none;--card-bd:2px solid var(--text);--frame-bg:var(--text)",
		css: `
body.p-cordel{background-image:${GRAIN}}
.p-cordel .hero-img,.p-cordel .gl-items img,.p-cordel .ab-img,.p-cordel .ab-banner,.p-cordel .hero-pic,.p-cordel .hero-bg,.p-cordel .hero-pill{filter:grayscale(1) contrast(1.45) brightness(1.06);mix-blend-mode:multiply}
.p-cordel .hero-frame .hero-panel{background:var(--bg);border:3px solid var(--text);outline:2px solid var(--text);outline-offset:-10px}
.p-cordel .hero-frame .hero-img{border:3px solid var(--text)}
.p-cordel .hero:not(.hero-photo) h1,.p-cordel .sec h2{color:var(--text)}
.p-cordel .hero-title{font-style:italic}
.p-cordel .btn{border:2px solid var(--text);box-shadow:3px 3px 0 var(--text);font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.p-cordel .btn-ghost,.p-cordel .hd-cta{background:var(--bg);color:var(--text)}
.p-cordel .sec+.sec,.p-cordel .sec+.ct,.p-cordel .ct+.sec{border-top:2px solid var(--text)}
.p-cordel .sec-tint{background:transparent}
.p-cordel .ct-band{background:var(--text);color:var(--bg)}
.p-cordel .ct-band .btn-main{background:var(--primary);color:var(--primary-contrast);border-color:var(--bg);box-shadow:3px 3px 0 var(--bg)}
.p-cordel .rv blockquote{font-family:var(--font-body);font-weight:700;letter-spacing:0;text-transform:none}
.p-cordel .tl-line li::before{border-radius:0;rotate:45deg;background:var(--text)}
.p-cordel .dv-ornament::before,.p-cordel .dv-ornament::after{border-top:3px double var(--text)}
`,
		voice: "Cordelista de feira: anuncia a casa como quem vende o folheto, com ritmo de verso e uma rima leve só quando sair natural (o título do Hero pode rimar). Sempre fato concreto, nunca rima forçada nem sotaque de novela.",
		layout: {
			order: ["Hero", "Divider", "Services", "Timeline", "Gallery", "Reviews", "Schedule", "Cta", "LocationHours"],
			variants: { Header: "centered", Hero: "frame", Divider: "ornament", Services: "list", Timeline: "line", Gallery: "grid", Reviews: "spotlight", Schedule: "list", Cta: "band", LocationHours: "poster", Footer: "dark" },
		},
		alts: { variants: { Services: ["menu", "columns"], Timeline: ["years"], Gallery: ["film"], Reviews: ["chat"], Cta: ["ticket"], LocationHours: ["route"], Faq: ["chat"], Badges: ["stamps"] }, extra: ["Faq", "Badges"] },
	},
	tropicalia: {
		label: "Tropicália",
		fits: "açaí, casa de suco, lanchonete de praia, loja de discos, bar de samba, roda de samba, hostel, loja de estampa, brechó colorido, sorveteria, ateliê de arte",
		heading: ["Bagel Fat One", "Shrikhand"],
		body: ["Bricolage Grotesque", "Figtree"],
		palette: { background: "#ffd23f", surface: "#fff4c2", text: "#1d1506", muted: "#4d3d12", primary: "#e2361b", accent: "#0d7a4e", tint: 0.03 },
		radius: 28,
		spacing: "normal",
		weight: 400,
		vars: "--h-lh:.96;--h-tr:-.01em;--h1:clamp(52px,8.4vw,96px);--btn-r:999px;--img-r:28px;--card-r:28px;--shadow:none;--card-bd:3px solid var(--text);--poster-k:.8",
		css: `
.p-tropicalia .hero-type,.p-tropicalia .hero-poster{background:repeating-conic-gradient(from -90deg at 50% 125%,var(--bg) 0 7.5deg,color-mix(in srgb,var(--primary) 14%,var(--bg)) 7.5deg 15deg);color:var(--text)}
.p-tropicalia .hero:not(.hero-photo) h1{color:var(--primary-ink)}
.p-tropicalia .hero-pill{outline:4px solid var(--text);outline-offset:-1px}
.p-tropicalia .hero-row{border-top:3px solid var(--text)}
.p-tropicalia .btn{border:3px solid var(--text);font-weight:700}
.p-tropicalia .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-tropicalia .btn-ghost,.p-tropicalia .hd-cta{background:var(--surface);color:var(--text)}
.p-tropicalia .hd{border-bottom:3px solid var(--text)}
.p-tropicalia .hd:not(.hd-bar){background:var(--bg)}
.p-tropicalia .sec-tint{background:var(--surface)}
.p-tropicalia .gl-items img{border:3px solid var(--text)}
.p-tropicalia .gl-feed .gl-items{gap:var(--s2)}
.p-tropicalia .gl-feed img{border-radius:var(--img-r)}
.p-tropicalia .ct-band{background:var(--accent);color:var(--accent-contrast)}
.p-tropicalia .ct-band .btn-main{background:var(--bg);color:var(--text)}
.p-tropicalia .dv-wave{background:var(--accent)}
.p-tropicalia .rv-carousel li{border:3px solid var(--text)}
.p-tropicalia .ft-big{background:var(--primary)}
`,
		voice: "Alegria de rua com sol: frases curtas e coloridas, verbo na frente, um jogo de palavras quando couber, sempre com o produto concreto. Nada de \"good vibes\" nem inglês.",
		layout: {
			order: ["Hero", "Marquee", "Services", "Divider", "Gallery", "Badges", "Reviews", "Cta", "LocationHours"],
			variants: { Header: "simple", Hero: "type", Marquee: "tape", Services: "tags", Divider: "wave", Gallery: "feed", Badges: "stamps", Reviews: "carousel", Cta: "band", LocationHours: "map", Footer: "big" },
		},
		alts: { variants: { Hero: ["poster"], Services: ["big"], Gallery: ["collage"], Reviews: ["wall", "chat"], Badges: ["tags"], Divider: ["zigzag"], LocationHours: ["poster"], Footer: ["brand"], Schedule: ["week"] }, extra: ["Schedule"] },
		mbar: "fab",
	},
	jornal: {
		label: "Jornal de bairro",
		fits: "banca, papelaria, sebo, livraria, despachante, contabilidade, material de construção, farmácia de bairro, mercadinho, mercado, assistência técnica, escola de idiomas, lavanderia",
		heading: ["Oswald", "Anton"],
		body: ["Source Serif 4", "Old Standard TT"],
		palette: { background: "#f2f1ec", surface: "#fbfaf6", text: "#111111", muted: "#4a4a46", primary: "#d0121b", accent: "#ffd400", tint: 0 },
		radius: 0,
		spacing: "compact",
		weight: 600,
		vars: "--h-case:uppercase;--h-lh:.95;--h-tr:-.005em;--h1:clamp(48px,8vw,104px);--h2:clamp(32px,4.8vw,60px);--btn-r:0;--img-r:0;--card-r:0;--shadow:none;--card-bd:1.5px solid var(--text)",
		css: `
.p-jornal .sec h2{max-width:none;padding-bottom:var(--s2);border-bottom:3px solid var(--text)}
.p-jornal .sec+.sec,.p-jornal .sec+.ct,.p-jornal .ct+.sec{border-top:1px solid var(--text)}
.p-jornal .btn{font-family:var(--font-heading);text-transform:uppercase;letter-spacing:.05em;font-weight:500;font-size:17px}
.p-jornal .btn-ghost,.p-jornal .hd-cta{border-color:var(--text)}
.p-jornal .hero-cover h1{color:var(--primary-ink)}
.p-jornal .gl-items img,.p-jornal .hero-fig img{filter:grayscale(.2) contrast(1.05)}
.p-jornal .ab .prose:first-of-type::first-letter{float:left;margin:.08em .1em 0 0;font:var(--h-w) 4.4em/.78 var(--font-heading);color:var(--primary-ink)}
.p-jornal .sec-tint{background:var(--surface)}
.p-jornal .ct-band{background:var(--accent);color:var(--accent-contrast)}
.p-jornal .ct-band .btn-main{background:var(--text);color:var(--bg)}
.p-jornal .st-strip .st-items{border-block:3px solid var(--text)}
.p-jornal .st dd{color:var(--primary-ink)}
.p-jornal .rv blockquote{font-family:var(--font-body);font-style:italic;font-weight:400}
.p-jornal .sv-columns h3{font-family:var(--font-heading);font-weight:var(--h-w)}
`,
		voice: "Manchete de jornal de bairro: o fato na frente, em terceira pessoa, como notícia boa (\"Pão sai do forno a cada hora na Tijuca\"). Subtítulo é o lide: o quê, onde, como pedir. Zero adjetivo.",
		layout: {
			order: ["Hero", "Stats", "Services", "About", "Gallery", "Reviews", "Faq", "Cta", "LocationHours"],
			variants: { Header: "masthead", Hero: "cover", Stats: "strip", Services: "columns", About: "split", Gallery: "grid", Reviews: "cards", Faq: "columns", Cta: "ticket", LocationHours: "route", Footer: "light" },
		},
		alts: { variants: { Hero: ["type"], Services: ["list"], Stats: ["stamps"], Reviews: ["spotlight"], Faq: ["accordion"], Cta: ["band"], LocationHours: ["poster"], Footer: ["big"], Timeline: ["years"] }, extra: ["Timeline"] },
		mbar: "full",
	},
	calcadao: {
		label: "Calçadão",
		fits: "quiosque de praia, barraca, bar de praia, escola de surf, aluguel de bike, loja de biquíni, açaí de praia, sorveteria, pousada, hostel, peixaria, restaurante de frutos do mar",
		heading: ["Lilita One", "Bagel Fat One"],
		body: ["Mulish", "Nunito"],
		palette: { background: "#fbfdfd", surface: "#eaf4f6", text: "#08202b", muted: "#3f5761", primary: "#0a7aa1", accent: "#ff7a2f", tint: 0.03 },
		radius: 18,
		spacing: "airy",
		weight: 400,
		vars: "--h-lh:1;--h-tr:0;--h1:clamp(48px,7.4vw,96px);--btn-r:999px;--img-r:18px;--card-r:18px;--shadow:0 24px 40px -30px var(--scrim);--card-bd:0",
		css: `
.p-calcadao .hero:not(.hero-photo) h1,.p-calcadao .sec h2{color:var(--primary-ink)}
.p-calcadao .btn-main{background:var(--accent);color:var(--accent-contrast)}
.p-calcadao .hd-cta{border-color:var(--primary)}
.p-calcadao .sec-tint{background:var(--surface)}
.p-calcadao .hero-map .hero-copy{border-radius:28px}
.p-calcadao .sv-cards li{padding:var(--s5);border:0;border-radius:var(--card-r);background:var(--surface)}
.p-calcadao .sv-cards .sv-items{gap:var(--s3)}
.p-calcadao .gl-film .gl-items{background-color:var(--primary)}
.p-calcadao .ct-chat{background:var(--surface)}
.p-calcadao .ft-brand{background:var(--text);color:var(--bg)}
`,
		voice: "Papo de quiosque no fim de tarde: leve, solar, com o nome da praia, do posto e do que sai gelado. Frases curtas, nada de gíria de surfista forçada.",
		layout: {
			order: ["Hero", "Divider", "Services", "Gallery", "Badges", "Reviews", "Cta", "LocationHours"],
			variants: { Header: "simple", Hero: "map", Divider: "calcadao", Services: "cards", Gallery: "film", Badges: "row", Reviews: "chat", Cta: "chat", LocationHours: "route", Footer: "brand" },
		},
		alts: { variants: { Hero: ["photo"], Divider: ["wave"], Services: ["tags"], Gallery: ["feed", "strip"], Reviews: ["carousel"], Cta: ["band"], LocationHours: ["map"], Faq: ["chat"], Schedule: ["week"] }, extra: ["Faq", "Schedule"] },
	},
	consultorio: {
		label: "Consultório",
		fits: "clínica, consultório, dentista, veterinário, pet shop, fisioterapia, psicologia, laboratório, ótica, farmácia de manipulação, escola, curso, autoescola, estúdio de pilates",
		heading: ["Lexend", "Familjen Grotesk"],
		body: ["Atkinson Hyperlegible", "Mulish"],
		palette: { background: "#f3f7f6", surface: "#ffffff", text: "#0f211d", muted: "#475a55", primary: "#0f7a68", accent: "#f0a24b", tint: 0.02 },
		radius: 16,
		spacing: "airy",
		weight: 600,
		vars: "--h-lh:1.05;--h-tr:-.025em;--h1:clamp(44px,6.4vw,84px);--h2:clamp(30px,4vw,50px);--btn-r:12px;--img-r:16px;--card-r:16px;--shadow:0 20px 40px -32px var(--scrim);--card-bd:1px solid var(--line)",
		css: `
.p-consultorio .hd:not(.hd-bar){background:var(--surface)}
.p-consultorio .hero-ticket{background:var(--surface)}
.p-consultorio .sec-tint{background:var(--surface)}
.p-consultorio .sv-list li{padding-inline:var(--s4);border:0;border-radius:var(--card-r);background:var(--surface);margin-bottom:var(--s2)}
.p-consultorio .sv-list li:last-child{border-bottom:0}
.p-consultorio .tl-steps li{padding:var(--s5);border:var(--card-bd);border-radius:var(--card-r);background:var(--surface)}
.p-consultorio .fq-acc{padding:0 var(--s5);border:var(--card-bd);border-radius:var(--card-r);background:var(--surface)}
.p-consultorio .fq-acc details:last-child{border-bottom:0}
.p-consultorio .st-big dd{color:var(--primary-ink)}
.p-consultorio .ct-card .ct-box{background:var(--primary);color:var(--primary-contrast);border:0}
.p-consultorio .ct-card .btn-main{background:var(--primary-contrast);color:var(--primary)}
.p-consultorio .ct-card .btn-ghost{color:var(--primary-contrast)}
`,
		voice: "Recepção que trata bem: clara e calma, frases completas e curtas. Diz o que faz, como marcar e o que levar. Sem jargão, sem promessa de resultado, sem \"cuidar de você\".",
		layout: {
			order: ["Hero", "Badges", "Services", "Timeline", "Stats", "Team", "Reviews", "Faq", "Cta", "LocationHours"],
			variants: { Header: "simple", Hero: "ticket", Badges: "row", Services: "list", Timeline: "steps", Stats: "big", Team: "cards", Reviews: "carousel", Faq: "accordion", Cta: "card", LocationHours: "map", Footer: "light" },
		},
		alts: { variants: { Services: ["cards"], Stats: ["strip"], Team: ["list"], Reviews: ["cards", "chat"], Faq: ["chat"], LocationHours: ["route"] }, extra: [] },
		mbar: "full",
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
	"Bodoni Moda": "Bodoni+Moda:ital,opsz,wght@0,6..96,500;0,6..96,700;1,6..96,500",
	"Rozha One": "Rozha+One",
	Jost: "Jost:wght@400;500;600;700",
	Mulish: "Mulish:wght@400;500;600;700",
	"Holtwood One SC": "Holtwood+One+SC",
	"Courier Prime": "Courier+Prime:ital,wght@0,400;0,700;1,400",
	"Old Standard TT": "Old+Standard+TT:ital,wght@0,400;0,700;1,400",
	"Bagel Fat One": "Bagel+Fat+One",
	Oswald: "Oswald:wght@500;600;700",
	"Source Serif 4": "Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400",
	"Lilita One": "Lilita+One",
	Lexend: "Lexend:wght@400;500;600;700",
	"Atkinson Hyperlegible": "Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400",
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
export const SINGLE_WEIGHT = new Set(["Instrument Serif", "Gloock", "DM Serif Display", "Young Serif", "Anton", "Alfa Slab One", "Shrikhand", "Archivo Black", "Dela Gothic One", "Ultra", "Rye", "Bungee", "Righteous", "Caprasimo", "Rozha One", "Holtwood One SC", "Bagel Fat One", "Lilita One"]);

/**
 * How wide each heading font sets, relative to an average display face: the poster hero sizes the name
 * so its longest word fits the line (Hero.tsx --fit × --poster-k). Wide slabs < 1, condensed > 1.
 */
export const POSTER_K: Record<string, number> = {
	Ultra: 0.66, Rye: 0.72, "Alfa Slab One": 0.7, "Dela Gothic One": 0.72, Shrikhand: 0.78, Bungee: 0.76, Unbounded: 0.76, "Archivo Black": 0.82, Syne: 0.8, Caprasimo: 0.84,
	Righteous: 0.92, "Young Serif": 0.88, Gloock: 0.92, Fredoka: 0.95, Anton: 1.3, "Big Shoulders Display": 1.35, "Instrument Serif": 1.2, "Cormorant Garamond": 1.2,
};

/** Fallback stack per heading font, so the page looks right before (or without) the webfont. */
const SERIF = new Set(["Fraunces", "Playfair Display", "Lora", "Instrument Serif", "Gloock", "DM Serif Display", "Young Serif", "Cormorant Garamond", "Alfa Slab One", "Shrikhand", "Ultra", "Rye", "Caprasimo", "Bodoni Moda", "Rozha One", "Holtwood One SC"]);
const CONDENSED = new Set(["Anton", "Big Shoulders Display", "Oswald"]);
export const fallbackFor = (font: string) =>
	CONDENSED.has(font) ? '"Arial Narrow",Impact,sans-serif' : SERIF.has(font) ? "Georgia,serif" : "system-ui,-apple-system,sans-serif";

/**
 * The quiet directions (type and paper do the work) vs the expressive ones (color fields, poster type,
 * collage, glow). Reviewing the owner's 10 sites on 30/nov, the quiet one lost 8 times out of 10 when the
 * two versions shared a register (moderno 0/2, classico 0/2, noturno 0/1): the second version now
 * comes from the other register, so the hero always compares two different energies.
 */
export const QUIET = new Set<PersonalityName>(["editorial", "classico", "moderno", "noturno", "delicado", "jornal", "consultorio"]);

/** A direction's layout grammar, widened (the literal types of PERSONALITIES don't index by string). */
export const layoutOf = (n: PersonalityName): Personality["layout"] => PERSONALITIES[n].layout;

/**
 * The direction's grammar for one business: each section's variant rotated among the default and its
 * alts, and one or two of its extra sections added before the Cta, all keyed by the business name
 * (stable: the same shop always gets the same layout; two shops of one direction get different ones).
 */
export function grammarFor(n: PersonalityName, key: string): Personality["layout"] {
	const base = layoutOf(n);
	const alts = (PERSONALITIES[n] as Personality).alts;
	if (!alts) return base;
	const hash = (s: string) => {
		let h = 7;
		for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
		return h;
	};
	const variants: Record<string, string> = {};
	for (const sec of new Set([...Object.keys(base.variants), ...Object.keys(alts.variants)])) {
		const pool = [...new Set([base.variants[sec], ...(alts.variants[sec] ?? [])].filter((x): x is string => !!x))];
		variants[sec] = pool[hash(`${key}·${sec}`) % pool.length]!;
	}
	const extra = alts.extra.filter((x) => !base.order.includes(x));
	const h = hash(key);
	const picked = extra.length ? [...extra.slice(h % extra.length), ...extra.slice(0, h % extra.length)].slice(0, 1 + (h % 2)) : [];
	const cta = base.order.indexOf("Cta");
	const order = cta < 0 ? [...base.order, ...picked] : [...base.order.slice(0, cta), ...picked, ...base.order.slice(cta)];
	return { order, variants };
}
