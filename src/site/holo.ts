// Holographic card: the hero asks for a card ("cartão de Natal pra minha mãe", "convite do aniversário",
// "cartão-presente da loja") → ONE model call writes the copy as JSON → one static HTML page in R2, served at
// <slug>.heroidobairro.com.br like a site. The foil effect is copied and trimmed from holocard
// (~/Projects/holocard src/core/card.ts, MIT): gradient-only layers (foil, lines, glare, sparkle) driven by
// CSS variables, pointer tilt on desktop, drag on touch, the gyroscope after a tap (iOS asks permission
// only from a user gesture: the "Toque pra abrir" cover IS that gesture).
import { grant, spend } from "../credits.ts";
import type { Env } from "../db.ts";
import { complete } from "../llm.ts";
import { RESERVED, SITE_DOMAIN, siteBase, slugify, tidy } from "./generate.ts";
import { PILL_CSS, pillHtml } from "./pill.ts";

export const PRESETS = ["natal", "aniversario", "festa", "carinho"] as const;
export type Preset = (typeof PRESETS)[number];
export type Block = { type: "heading" | "text" | "highlight"; text: string } | { type: "list"; items: string[] };

export interface Card {
	preset: Preset;
	/** foto: the default (photo or art on top, then the copy). livre: content blocks fill the card. */
	layout: "foto" | "livre";
	occasion?: string;
	title: string;
	message?: string;
	to?: string;
	from?: string;
	blocks: Block[];
	/** Absolute URL of the hero's photo (sites/<slug>/photo.jpg); none → the preset's art. */
	photo?: string;
	preview: boolean;
	/** The page's own URL (og:url) and og:image. */
	url?: string;
	image?: string;
}

/** The request mentions Christmas → the Natal preset, whatever the model said. */
export const isNatal = (ask: string) => /natal|natalin|papai noel|boas festas|ceia|noite feliz/i.test(ask);

// ---- validation: the model's JSON → a Card we can render, or null.
const s = (v: unknown, max: number) => (typeof v === "string" && tidy(v) ? tidy(v).slice(0, max) : undefined);

function block(v: any): Block | undefined {
	if (v?.type === "list") {
		const items = Array.isArray(v.items) ? v.items.map((x: unknown) => s(x, 90)).filter(Boolean).slice(0, 6) : [];
		return items.length ? { type: "list", items } : undefined;
	}
	const text = s(v?.text, v?.type === "text" ? 240 : 80);
	return text && ["heading", "text", "highlight"].includes(v?.type) ? { type: v.type, text } : undefined;
}

export function cleanCard(raw: unknown, ask = ""): Omit<Card, "preview"> | null {
	const r = raw as any;
	const title = s(r?.title, 60);
	if (!title) return null;
	const blocks = Array.isArray(r?.blocks) ? r.blocks.map(block).filter(Boolean).slice(0, 6) : [];
	return {
		preset: isNatal(ask) ? "natal" : PRESETS.includes(r?.preset) ? r.preset : "carinho",
		layout: r?.layout === "livre" && blocks.length ? "livre" : "foto",
		occasion: s(r?.occasion, 40),
		title,
		message: s(r?.message, 320),
		to: s(r?.to, 40),
		from: s(r?.from, 60),
		blocks,
	};
}

// ---- generation

const PROMPT = `Você escreve o texto de um cartão holográfico (um link que a pessoa abre no celular e mexe pra ver o brilho), em português do Brasil, a partir do pedido do usuário.
Responda SÓ um objeto JSON:
{"preset": "natal"|"aniversario"|"festa"|"carinho", "layout": "foto"|"livre", "occasion": "...", "title": "...", "message": "...", "to": "...", "from": "...", "blocks": [{"type": "heading"|"text"|"highlight", "text": "..."} | {"type": "list", "items": ["..."]}]}

- preset: natal (Natal, fim de ano), aniversario, festa (convite, evento, inauguração, promoção de loja), carinho (mãe, amor, obrigado, saudade, o resto).
- occasion: 2 a 4 palavras no topo ("Feliz Natal", "Convite", "Cartão-presente").
- title: curto e caloroso, até 40 letras.
- message: 1 a 3 frases, no tom de quem manda (carinhoso pra família, simpático e direto pra cliente de loja).
- to / from: SÓ se o pedido disser pra quem e de quem ("mãe", "Padaria Pão Quente"). Senão deixe vazio.
- blocks: só pra informação que o pedido trouxe: data, hora, local, valor, código, validade, itens. Ex.: highlight "R$ 50 de presente", list ["Sábado, 20/12", "19h", "Rua X, 10"]. Sem informação, []. Nunca repita a message num block.
- layout: "livre" quando é um convite ou cartão-presente cheio de informação (blocks); "foto" no resto.
- Nomes, datas, lugares, preços e números vêm SÓ do pedido. Não invente.
- Sem emoji, sem travessão, sem aspas.`;

export interface CardSource {
	/** What the hero asked, in their words. */
	ask: string;
	/** The hero's photo (pending-photo bytes, see make.ts). */
	photo?: { bytes: Uint8Array; mime: string };
}

/** ONE model call → the card, or null when there is no key or the model fails. */
async function cardFromModel(env: Env, ask: string): Promise<Omit<Card, "preview"> | null> {
	if (!env.OPENROUTER_API_KEY) return null;
	try {
		const out = await complete(env, [{ role: "system", content: PROMPT }, { role: "user", content: `Pedido: ${ask.slice(0, 4000)}` }], { maxTokens: 2500, timeoutMs: 60_000, json: true });
		const card = out && cleanCard(JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)), ask);
		if (card) return card;
		console.error("card: model output unusable", { out: out?.slice(0, 300) });
	} catch (err) {
		console.error("card: model failed", { err: String(err) });
	}
	return null;
}

/** The card from the request. Without a key or when the model fails: a plain card from the request. */
export async function generateCard(env: Env, ask: string): Promise<Omit<Card, "preview">> {
	return (await cardFromModel(env, ask)) ?? templateCard(ask);
}

const DEFAULTS: Record<Preset, { occasion: string; title: string; message: string }> = {
	natal: { occasion: "Feliz Natal", title: "Um Natal cheio de luz", message: "Que a sua casa fique cheia de abraço, mesa farta e gente querida. Boas festas!" },
	aniversario: { occasion: "Feliz aniversário", title: "Hoje o dia é seu", message: "Que o novo ano venha cheio de histórias boas e risadas altas." },
	festa: { occasion: "Convite", title: "Você é nosso convidado", message: "Vai ser muito bom ter você com a gente." },
	carinho: { occasion: "Com carinho", title: "Pra você", message: "Um lembrete brilhante de que você é muito especial." },
};

/** Offline: the preset from the words, its default copy, "pra minha mãe" → to "Mãe". */
export function templateCard(ask: string): Omit<Card, "preview"> {
	const preset: Preset = isNatal(ask) ? "natal" : /anivers|parab[eé]ns/i.test(ask) ? "aniversario" : /convite|festa|evento|inaugura/i.test(ask) ? "festa" : "carinho";
	const to = /\bpr[ao]?\s+(?:a\s+|o\s+)?(?:minha|meu|nossa|nosso)\s+([\p{L}]+)/iu.exec(ask)?.[1];
	return { preset, layout: "foto", ...DEFAULTS[preset], to: to && to[0].toUpperCase() + to.slice(1).toLowerCase(), blocks: [] };
}

/** Generates and publishes: 1 credit with a contact (refunded if anything fails). */
export async function publishCard(env: Env, src: CardSource, opts: { contact?: string; origin?: string; slug?: string } = {}) {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const charge = opts.contact ? `card:${crypto.randomUUID().slice(0, 8)}` : undefined;
	if (opts.contact) await spend(env.DB, opts.contact, charge!);
	try {
		const made = await generateCard(env, src.ask);
		let slug = opts.slug ? slugify(opts.slug) : slugify([made.occasion, made.to].filter(Boolean).join(" ") || made.title).slice(0, 44).replace(/-+$/, "") || "cartao";
		// Cards repeat ("feliz-natal-mae"): always a short suffix, so nobody lands on someone else's card.
		if (!opts.slug) slug = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
		if (RESERVED.has(slug)) throw new Error("reserved slug");
		const base = siteBase(slug, opts.origin);
		const meta = { customMetadata: { preview: "1", source: "card" } };
		if (src.photo) await env.SITES.put(`sites/${slug}/photo.jpg`, src.photo.bytes, { httpMetadata: { contentType: src.photo.mime }, ...meta });
		const card: Card = { ...made, preview: true, url: base, image: `${base}/og.jpg`, ...(src.photo && { photo: `${base}/photo.jpg` }) };
		await Promise.all([
			env.SITES.put(`sites/${slug}/holo.json`, JSON.stringify(card, null, 2), { httpMetadata: { contentType: "application/json" }, ...meta }),
			env.SITES.put(`sites/${slug}/index.html`, renderCard(card), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...meta }),
		]);
		return { slug, card, url: base };
	} catch (err) {
		if (opts.contact) await grant(env.DB, opts.contact, 1, "refund", charge!);
		throw err;
	}
}

const cardMeta = { customMetadata: { preview: "1", source: "card" } };

/**
 * The hero asked a change to a card he made ("põe o endereço", "usa essa foto"): same link, the copy redone from
 * the current card + the ask, the new photo if he sent one. Undefined when the model failed (the card stays).
 */
export async function editCard(env: Env, slug: string, ask: string, photo?: { bytes: Uint8Array; mime: string }): Promise<Card | undefined> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const obj = await env.SITES.get(`sites/${slug}/holo.json`);
	if (!obj) throw new Error(`card ${slug} not found`);
	const old = (await obj.json()) as Card;
	const { preview, url, image, photo: oldPhoto, ...copy } = old;
	const made = await cardFromModel(env, `Cartão atual: ${JSON.stringify(copy)}\nRefaça o cartão com esta mudança, o resto fica igual: ${ask}`);
	if (!made) return;
	if (photo) await env.SITES.put(`sites/${slug}/photo.jpg`, photo.bytes, { httpMetadata: { contentType: photo.mime }, ...cardMeta });
	const card: Card = { ...made, preview, url, image, ...(photo ? { photo: `${url}/photo.jpg?v=${Date.now()}` } : oldPhoto && { photo: oldPhoto }) };
	await Promise.all([
		env.SITES.put(`sites/${slug}/holo.json`, JSON.stringify(card, null, 2), { httpMetadata: { contentType: "application/json" }, ...cardMeta }),
		env.SITES.put(`sites/${slug}/index.html`, renderCard(card), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...cardMeta }),
	]);
	return card;
}

// ---- render

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Per preset: page background, card paper, ink, accent, frame metal, the copy pattern and the art glyph. */
const LOOK: Record<Preset, { vars: string; theme: string; glyph: string }> = {
	natal: {
		theme: "#123524",
		glyph: "✶",
		vars: "--page:radial-gradient(circle at 20% 10%,oklch(.42 .1 155),transparent 40%),radial-gradient(circle at 85% 90%,oklch(.38 .14 25),transparent 42%),oklch(.2 .05 160);--paper:oklch(.975 .02 85);--soft:oklch(.93 .04 85);--ink:oklch(.24 .05 160);--muted:oklch(.38 .06 150);--accent:oklch(.52 .19 27);--art:radial-gradient(circle at 50% 18%,oklch(.86 .12 90/.7),transparent 30%),linear-gradient(180deg,oklch(.24 .07 255),oklch(.3 .08 160));--frame:linear-gradient(135deg,oklch(.7 .13 78),oklch(.95 .12 92) 18%,oklch(.58 .11 68) 43%,oklch(.92 .11 88) 66%,oklch(.52 .1 63))",
	},
	aniversario: {
		theme: "#3a1630",
		glyph: "✦",
		vars: "--page:radial-gradient(circle at 18% 12%,oklch(.56 .14 76),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.49 .19 353),transparent 38%),oklch(.16 .035 345);--paper:oklch(.985 .02 88);--soft:oklch(.94 .07 86);--ink:oklch(.2 .03 345);--muted:oklch(.4 .05 345);--accent:oklch(.64 .22 353);--art:linear-gradient(135deg,oklch(.87 .12 350),oklch(.88 .12 86));--frame:var(--holo)",
	},
	festa: {
		theme: "#1c1433",
		glyph: "✺",
		vars: "--page:radial-gradient(circle at 18% 12%,oklch(.49 .17 305),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.45 .12 204),transparent 38%),oklch(.13 .03 310);--paper:oklch(.98 .018 305);--soft:oklch(.92 .065 305);--ink:oklch(.18 .03 305);--muted:oklch(.4 .06 305);--accent:oklch(.55 .2 305);--art:linear-gradient(135deg,oklch(.5 .2 305),oklch(.7 .13 205));--frame:linear-gradient(145deg,oklch(.09 .02 305),oklch(.4 .14 305),oklch(.06 .01 305))",
	},
	carinho: {
		theme: "#2b1521",
		glyph: "♥",
		vars: "--page:radial-gradient(circle at 18% 12%,oklch(.49 .19 353),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.45 .12 204),transparent 38%),oklch(.13 .025 345);--paper:oklch(.985 .008 345);--soft:oklch(.93 .055 353);--ink:oklch(.19 .025 345);--muted:oklch(.4 .05 345);--accent:oklch(.6 .21 353);--art:linear-gradient(135deg,oklch(.87 .12 350),oklch(.85 .11 205));--frame:linear-gradient(135deg,oklch(.98 .025 330),oklch(.94 .045 210) 24%,white 46%,oklch(.95 .05 110) 68%,oklch(.97 .035 310))",
	},
};

// From holocard's CARD_STYLES: stage, card, frame, faces, foil/lines/glare/sparkle layers, coarse-pointer and
// reduced-motion fallbacks. Dropped: the flip, editable copy, templates/accents (one look per preset here).
const CSS = String.raw`*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--page);color-scheme:dark}
body{min-height:100svh;display:grid;place-items:center;align-content:center;gap:18px;padding:max(16px,env(safe-area-inset-top)) 16px max(20px,env(safe-area-inset-bottom));font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow-x:hidden}
:root{--holo:repeating-linear-gradient(125deg,oklch(.76 .18 25/.58) 0%,oklch(.88 .15 88/.58) 8%,oklch(.85 .17 145/.58) 16%,oklch(.85 .13 195/.58) 24%,oklch(.72 .16 265/.58) 32%,oklch(.76 .2 320/.58) 40%,oklch(.76 .18 25/.58) 48%)}
.stage{--w:min(92vw,440px,calc((100svh - 84px)*5/7));position:relative;perspective:1100px;width:var(--w);min-width:250px;touch-action:none}
.holo-card{--mx:50%;--my:50%;--posx:50%;--posy:50%;--active:0;--rx:0deg;--ry:0deg;--r:clamp(20px,5vw,30px);position:relative;display:grid;width:100%;min-height:max(calc(var(--w)*1.4),min(calc(100svh - 84px),calc(var(--w)*1.78)));border-radius:var(--r);padding:3px;transform-style:preserve-3d;transform:rotateX(var(--rx)) rotateY(var(--ry));will-change:transform;background:var(--frame);background-size:260% 260%;background-position:var(--posx) var(--posy);box-shadow:0 45px 90px -34px oklch(.04 .02 345/.85),0 14px 34px -18px oklch(.04 .02 345/.55);color:var(--ink)}
.face{position:relative;display:grid;grid-template-rows:minmax(calc(var(--w)*.62),1fr) auto;overflow:hidden;border-radius:calc(var(--r) - 3px);background:radial-gradient(120% 85% at 28% 0%,white 0 18%,transparent 58%),linear-gradient(155deg,color-mix(in oklch,var(--soft) 42%,var(--paper)),var(--soft))}
.livre .face{grid-template-rows:1fr;align-content:center}
.face::before{content:"";position:absolute;inset:52% 0 0;z-index:1;pointer-events:none;opacity:.32;background-image:radial-gradient(circle,color-mix(in oklch,var(--accent) 70%,white) 0 1px,transparent 1.5px),radial-gradient(circle,color-mix(in oklch,var(--accent) 45%,transparent) 0 2px,transparent 2.5px);background-position:0 0,17px 11px;background-size:37px 43px,53px 61px}
.livre .face::before{inset:0}
.photo{position:relative;margin:clamp(10px,3vw,14px) clamp(10px,3vw,14px) 0;overflow:hidden;border-radius:clamp(14px,3vw,20px);background:var(--art);isolation:isolate;display:grid;place-items:center}
.photo img{position:absolute;inset:0;z-index:1;width:100%;height:100%;display:block;object-fit:cover;object-position:50% 30%}
.photo img.fill{position:absolute;inset:-12%;z-index:0;width:124%;height:124%;object-fit:cover;filter:blur(18px) saturate(1.2);opacity:.85}
.glyph{font-size:clamp(4rem,22vw,8rem);line-height:1;color:oklch(.97 .05 90);text-shadow:0 0 30px oklch(.9 .12 90/.8)}
.copy{position:relative;z-index:4;display:flex;flex-direction:column;min-height:0;overflow:hidden;padding:clamp(16px,5vw,26px)}
.livre .copy{justify-content:center;text-align:center;align-items:center}
.occasion{margin:0 0 6px;color:var(--accent);font-size:var(--occasion-size,.82rem);font-weight:750;letter-spacing:.08em;text-transform:uppercase}
.to{margin:0 0 4px;color:var(--muted);font-size:var(--message-size,1.05rem);font-weight:650}
h1{margin:0;font-family:ui-rounded,"SF Pro Rounded",system-ui,sans-serif;font-size:var(--title-size,2.4rem);font-weight:760;letter-spacing:-.035em;line-height:1;text-wrap:balance;overflow-wrap:anywhere}
.message,.b-text{margin:.6em 0 0;color:color-mix(in oklch,var(--ink) 82%,transparent);font-size:var(--message-size,1.05rem);line-height:1.38;text-wrap:pretty}
.b-heading{margin:.8em 0 0;font-size:calc(var(--message-size,1.05rem)*1.1);font-weight:760}
.b-highlight{margin:.7em 0 0;padding:.35em .8em;border-radius:12px;background:var(--accent);color:white;font-size:calc(var(--message-size,1.05rem)*1.25);font-weight:800}
.b-list{margin:.6em 0 0;padding:0;list-style:none;display:grid;gap:.25em;font-size:var(--message-size,1.05rem);font-weight:650}
.b-list li::before{content:"\2726  ";color:var(--accent)}
.from{align-self:flex-end;margin:auto 0 0;padding-top:10px;color:var(--muted);font-size:var(--message-size,1.05rem);font-weight:750;text-align:right}
.livre .from{align-self:center;text-align:center}
.foil,.lines,.glare,.photo-foil,.sparkle,.snow{position:absolute;inset:0;z-index:5;pointer-events:none}
.foil{background-image:var(--holo);background-size:260% 260%;background-position:var(--posx) var(--posy);mix-blend-mode:overlay;opacity:calc(.22 + var(--active)*.52);-webkit-mask-image:radial-gradient(circle at var(--mx) var(--my),#000 0%,#0005 32%,transparent 62%);mask-image:radial-gradient(circle at var(--mx) var(--my),#000 0%,#0005 32%,transparent 62%)}
.lines{background-image:repeating-linear-gradient(100deg,transparent 0 3px,white 3px 4px);background-size:200% 100%;background-position:var(--posx) 0;mix-blend-mode:overlay;opacity:calc(var(--active)*.24)}
.glare{background:radial-gradient(circle at var(--mx) var(--my),white,transparent 43%);mix-blend-mode:soft-light;opacity:calc(var(--active)*.9)}
.photo-foil{background-image:var(--holo);background-size:220% 220%;background-position:var(--posx) var(--posy);mix-blend-mode:color-dodge;opacity:calc(.1 + var(--active)*.45)}
.sparkle{background-image:radial-gradient(circle at 20% 35%,white 0,transparent 1px),radial-gradient(circle at 68% 12%,oklch(.9 .08 220) 0,transparent 1px),radial-gradient(circle at 82% 74%,oklch(.94 .09 85) 0,transparent 1px);background-size:47px 61px,71px 53px,59px 79px;background-position:var(--posx) var(--posy),calc(100% - var(--posx)) var(--posy),var(--posx) calc(100% - var(--posy));mix-blend-mode:color-dodge;opacity:calc(.1 + var(--active)*.75)}
.snow{z-index:6;background-image:radial-gradient(circle,white 0 1.6px,transparent 2.2px),radial-gradient(circle,oklch(1 0 0/.8) 0 1px,transparent 1.6px),radial-gradient(circle,oklch(1 0 0/.65) 0 2.2px,transparent 2.8px);background-size:60px 70px,43px 51px,97px 89px;animation:snow 14s linear infinite;opacity:.85}
@keyframes snow{from{background-position:0 0,20px 0,40px 0}to{background-position:30px 700px,-20px 500px,60px 900px}}
.cover{position:absolute;inset:0;z-index:20;display:grid;place-items:center;align-content:center;gap:10px;width:100%;border:0;border-radius:clamp(20px,5vw,30px);background:radial-gradient(circle at 50% 30%,oklch(1 0 0/.35),transparent 45%),var(--holo),var(--frame);background-blend-mode:screen,overlay,normal;background-size:100% 100%,260% 260%,100% 100%;color:white;font:inherit;text-align:center;text-shadow:0 2px 14px oklch(.05 0 0/.5);cursor:pointer;animation:cover 6s ease-in-out infinite;transition:opacity .5s ease,transform .5s ease;-webkit-tap-highlight-color:transparent}
.cover strong{font-size:clamp(1.6rem,7vw,2.3rem);line-height:1;letter-spacing:-.03em;padding:0 12%}
.cover small{font-size:.95rem;font-weight:650}
.cover.open{opacity:0;transform:scale(1.06);pointer-events:none}
.cover:focus-visible{outline:3px solid white;outline-offset:5px}
@keyframes cover{0%,100%{background-position:0 0,30% 40%,0 0}50%{background-position:0 0,70% 60%,0 0}}
.motion{display:none;margin:0;padding:9px 14px;border:1px solid oklch(1 0 0/.6);border-radius:12px;background:oklch(.15 .02 345/.75);color:white;font:inherit;font-size:.85rem;font-weight:700}
.motion.show{display:block}
.actions{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
.hint{margin:0;font:600 11px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:oklch(1 0 0/.55)}
.hint a{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;color:inherit;text-decoration:none}
.hint a:hover,.hint a:focus-visible{color:white}
.hint b{font-weight:800;color:oklch(1 0 0/.8)}
@media (pointer:coarse){.foil,.lines,.glare,.photo-foil,.sparkle{mix-blend-mode:normal}.lines{opacity:calc(var(--active)*.14)}.photo-foil{opacity:calc(.12 + var(--active)*.32)}}
@media (hover:none){.photo-foil,.sparkle{animation:idle 7s ease-in-out infinite}}
@keyframes idle{0%,100%{background-position:35% 45%}50%{background-position:70% 58%}}
@media (prefers-reduced-motion:reduce){.holo-card{transform:none!important}.photo-foil,.sparkle,.snow,.cover{animation:none}.glare,.lines{display:none}}
@media print{html,body{background:white}body{display:block;padding:0}.stage{--w:120mm;width:120mm;margin:10mm auto}.holo-card{transform:none!important;box-shadow:none}.cover,.actions,.motion,.hint,.snow,.glare,.lines{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;

// From holocard's INTERACTION_SCRIPT: eased tilt (rAF, no overshoot), light follows the tilt, fine pointer
// hovers, touch drags, deviceorientation relative to how the phone was held when it started, permission
// asked on the cover tap (iOS 13+), a "Ativar movimento" button if that tap was refused or skipped.
const JS = String.raw`(()=>{
const card=document.querySelector(".holo-card"),stage=document.querySelector(".stage"),cover=document.querySelector(".cover"),motion=document.querySelector(".motion"),copy=document.querySelector(".copy");
if(!card)return;
const fit=()=>{if(!copy)return;let k=1;const set=()=>{card.style.setProperty("--title-size",(2.4*k).toFixed(2)+"rem");card.style.setProperty("--message-size",(1.05*k).toFixed(2)+"rem");card.style.setProperty("--occasion-size",(.82*k).toFixed(2)+"rem")};set();while(copy.scrollHeight>copy.clientHeight+1&&k>.5){k-=.04;set()}};
fit();addEventListener("resize",fit);document.fonts&&document.fonts.ready.then(fit);
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches,fine=matchMedia("(hover: hover) and (pointer: fine)").matches;
const st={rx:0,ry:0,tx:0,ty:0,raf:0,drag:false,sx:0,sy:0,b0:null,g0:null,gyro:false,on:false};
const light=(rx,ry)=>{const x=Math.max(0,Math.min(100,50+ry/14*48)),y=Math.max(0,Math.min(100,50-rx/14*48)),a=Math.min(1,(Math.abs(rx)+Math.abs(ry))/18);
card.style.setProperty("--mx",x.toFixed(1)+"%");card.style.setProperty("--my",y.toFixed(1)+"%");card.style.setProperty("--posx",(20+x*.6).toFixed(1)+"%");card.style.setProperty("--posy",(20+y*.6).toFixed(1)+"%");card.style.setProperty("--active",a.toFixed(2))};
const tick=()=>{st.rx+=(st.tx-st.rx)*.12;st.ry+=(st.ty-st.ry)*.12;card.style.setProperty("--rx",st.rx.toFixed(3)+"deg");card.style.setProperty("--ry",st.ry.toFixed(3)+"deg");light(st.rx,st.ry);
st.raf=Math.abs(st.tx-st.rx)>.02||Math.abs(st.ty-st.ry)>.02?requestAnimationFrame(tick):0};
const tilt=(rx,ry)=>{if(reduce)return;st.tx=Math.max(-14,Math.min(14,rx));st.ty=Math.max(-14,Math.min(14,ry));if(!st.raf)st.raf=requestAnimationFrame(tick)};
window.holoTilt=tilt;
stage.addEventListener("pointermove",e=>{const b=card.getBoundingClientRect();
if(fine&&e.buttons===0)return tilt((.5-(e.clientY-b.top)/b.height)*28,((e.clientX-b.left)/b.width-.5)*28);
if(st.drag&&!st.gyro)tilt((-(e.clientY-st.sy)/b.height)*28,((e.clientX-st.sx)/b.width)*28)});
stage.addEventListener("pointerdown",e=>{if(fine||st.gyro)return;st.drag=true;st.sx=e.clientX;st.sy=e.clientY});
const end=()=>{st.drag=false;if(!st.gyro)tilt(0,0)};
stage.addEventListener("pointerup",end);stage.addEventListener("pointercancel",end);stage.addEventListener("pointerleave",()=>fine&&tilt(0,0));
const orient=e=>{if(e.beta==null||e.gamma==null)return;if(st.b0==null){st.b0=e.beta;st.g0=e.gamma}st.gyro=true;tilt(-(e.beta-st.b0)*.45,(e.gamma-st.g0)*.45)};
const listen=()=>{if(st.on)return;st.on=true;addEventListener("deviceorientation",orient);motion.classList.remove("show")};
const ask=async()=>{const O=window.DeviceOrientationEvent;if(reduce||st.on||!O)return;
if(typeof O.requestPermission!=="function")return listen();
try{if(await O.requestPermission()==="granted")return listen()}catch{}motion.classList.add("show")};
motion.addEventListener("click",ask);
cover&&cover.addEventListener("click",()=>{cover.classList.add("open");cover.setAttribute("aria-hidden","true");cover.tabIndex=-1;ask();setTimeout(()=>{cover.hidden=true;fit()},600)});
if(!cover)ask();
})();`;

function blockHtml(b: Block): string {
	if (b.type === "list") return `<ul class="b-list">${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
	return b.type === "heading" ? `<h2 class="b-heading">${esc(b.text)}</h2>` : `<p class="b-${b.type}">${esc(b.text)}</p>`;
}

/** The card itself (no page): the og card reuses it with fixed light variables. */
export function cardMarkup(card: Omit<Card, "preview">, style = ""): string {
	const look = LOOK[card.preset];
	const layout = card.photo ? "foto" : card.layout; // the hero's photo always shows, even on a card full of info
	const art = card.photo ? `<img class="fill" src="${esc(card.photo)}" alt="" aria-hidden="true"><img src="${esc(card.photo)}" alt="">` : `<span class="glyph" aria-hidden="true">${look.glyph}</span>`;
	return `<div class="holo-card${layout === "livre" ? " livre" : ""}" style="${look.vars}${style}" role="img" aria-label="${esc([card.occasion, card.title, card.message].filter(Boolean).join(". "))}">
<div class="face">
${layout === "foto" ? `<div class="photo">${art}<span class="photo-foil" aria-hidden="true"></span><span class="sparkle" aria-hidden="true"></span></div>` : ""}
<div class="copy">
${card.occasion ? `<p class="occasion">${esc(card.occasion)}</p>` : ""}${card.to ? `<p class="to">Para ${esc(card.to)}</p>` : ""}
<h1>${esc(card.title)}</h1>
${card.message ? `<p class="message">${esc(card.message)}</p>` : ""}
${card.blocks.map(blockHtml).join("\n")}
${card.from ? `<p class="from">${esc(card.from)}</p>` : ""}
</div>
<span class="foil" aria-hidden="true"></span><span class="lines" aria-hidden="true"></span><span class="glare" aria-hidden="true"></span>${card.preset === "natal" ? '<span class="snow" aria-hidden="true"></span>' : ""}
</div>
</div>`;
}

export function renderCard(card: Card): string {
	const look = LOOK[card.preset];
	const description = [card.to && `Para ${card.to}`, card.message].filter(Boolean).join(". ").slice(0, 180);
	return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(card.title)}</title>
${card.preview ? '<meta name="robots" content="noindex,nofollow">\n' : ""}<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(card.occasion ? `${card.occasion} · ${card.title}` : card.title)}">
<meta property="og:description" content="${esc(description)}">
${card.image ? `<meta property="og:image" content="${esc(card.image)}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">\n` : ""}${card.url ? `<meta property="og:url" content="${esc(card.url)}">\n` : ""}<meta name="theme-color" content="${look.theme}">
<style>:root{${look.vars}}
${CSS}</style>
</head>
<body>
<main class="stage">
${cardMarkup(card)}
<button class="cover" type="button" aria-label="Abrir o cartão"><strong>Tem um cartão pra você</strong><small>Toque pra abrir ✦</small></button>
</main>
<button class="motion" type="button">Ativar movimento</button>
${card.preview ? `<style>${PILL_CSS}</style>${pillHtml()}` : ""}
<noscript><style>.cover{display:none}</style></noscript>
<script>${JS}</script>
</body>
</html>`;
}

/** The link-preview card (og.ts screenshots it at 1200×630): the card tilted with the light on, the title beside it. */
export function holoOgHtml(card: Omit<Card, "preview">, photo?: string): string {
	const look = LOOK[card.preset];
	const c = { ...card, photo };
	const tilted = ";--rx:6deg;--ry:-12deg;--mx:30%;--my:28%;--posx:38%;--posy:37%;--active:.75";
	const domain = card.url?.replace(/^https?:\/\//, "") ?? SITE_DOMAIN;
	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>:root{${look.vars}}
${CSS}
html,body{width:1200px;height:630px;overflow:hidden}
body{display:flex;align-items:center;justify-content:flex-start;gap:64px;padding:0 90px}
.stage{--w:340px;width:340px;min-width:0;flex:none;touch-action:auto}
.side{color:white;max-width:620px}
.side p{margin:0;font-size:28px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;opacity:.85}
.side h2{margin:14px 0 26px;font:780 76px/1 ui-rounded,system-ui,sans-serif;letter-spacing:-.035em;text-wrap:balance}
.side b{display:block;margin:-8px 0 26px;font-size:34px;font-weight:700}
.side span{display:inline-block;padding:12px 22px;border-radius:14px;background:oklch(1 0 0/.16);font-size:26px;font-weight:700}
.side small{display:block;margin-top:28px;font-size:22px;opacity:.7}
.snow{animation:none}
</style></head><body>
<div class="stage">${cardMarkup(c, tilted)}</div>
<div class="side">${card.occasion ? `<p>${esc(card.occasion)}</p>` : ""}<h2>${esc(card.title)}</h2>${card.to ? `<b>Para ${esc(card.to)}</b>` : ""}<span>Abra e mexa o celular ✦</span><small>${esc(domain)}</small></div>
<script>${JS}</script>
</body></html>`;
}
