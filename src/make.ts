// Beyond the shop site: the hero can also make slides (from a PDF, a document or a pasted text) or a
// simple landing page from a description, and sell them like a site (same deal, kit and "fechei").
import { balance, NoCredits, PACKAGE_LIST } from "./credits.ts";
import type { Env, Message } from "./db.ts";
import type { Send, Who } from "./reply.ts";
import { afterSite, KIT_TIP, PUBLISH_PRICE } from "./sales.ts";
import { type DeckSource, publishDeck } from "./site/deck.ts";
import { brandInput, currentContent, saveBrand } from "./brand.ts";
import { instagramHandle, instagramProfile } from "./raiox.ts";
import { fetchScrape, type SiteContent, siteContent } from "./sitecheck.ts";
import { generateAndPublish, type SiteInput, siteBase } from "./site/generate.ts";
import { publishCard } from "./site/holo.ts";
import { publishOg } from "./site/og.ts";
import { decode as decodeJpeg, encode as encodeJpeg } from "jpeg-js";
import { downloadMedia } from "./tyxter.ts";
import { complete } from "./llm.ts";

const MAX_PDF_BYTES = 15_000_000;
const OUT_OF_CREDITS = (what: string) => `Pra montar ${what} precisa de 1 crédito, e os seus acabaram.\n\nPacotes (Pix):\n${PACKAGE_LIST}`;

async function hasCredit(env: Env, who: Who, what: string, send: Send) {
	if (!who.charge || (await balance(env.DB, who.contact)) >= 1) return true;
	await send({ text: OUT_OF_CREDITS(what) });
	return false;
}

const creditsLine = async (env: Env, who: Who) => {
	const left = who.charge ? await balance(env.DB, who.contact).catch(() => null) : null;
	return left === null ? "" : `\n\nUsou 1 crédito (saldo: ${left}).`;
};

async function failed(send: Send, err: unknown, what: string) {
	if (err instanceof NoCredits) return send({ text: err.message });
	console.error(`${what} failed`, { err: String(err) });
	await send({ text: `Deu ruim pra montar ${what} agora 😕 Me pede de novo daqui a pouco? (Nenhum crédito foi gasto.)` });
}

/** Slides from a text or a PDF → the link, a deal (so "como eu vendo?" and "fechei" work) and the kit tip. */
export async function makeDeck(env: Env, src: DeckSource, send: Send, who: Who): Promise<true> {
	if (!(await hasCredit(env, who, "a apresentação", send))) return true;
	await send({ text: `${src.pdf ? "Recebi o PDF!" : "Bora!"} Tô montando a apresentação 🎞️ Leva uns 30 segundos.` });
	try {
		const r = await publishDeck(env, src, { contact: who.charge ? who.contact : undefined, origin: who.origin });
		const og = publishOg(env, r.slug); // the first slide as the link preview card (never rejects)
		await afterSite(env, who.contact, { name: r.deck.title, category: "Apresentação" }, r);
		await send({
			text: `Pronto! 🎞️ *${r.deck.title}* virou apresentação (${r.slides} slides):\n${r.url}\n\nPassa com as setas, o espaço ou deslizando. Pra virar PDF é só imprimir. É uma prévia, com o selo do Herói. Pra tirar o selo, manda *publicar* (${PUBLISH_PRICE.slides} crédito).${await creditsLine(env, who)}${KIT_TIP}`,
		});
		await og;
	} catch (err) {
		await failed(send, err, "a apresentação");
	}
	return true;
}

/** A PDF sent on WhatsApp → slides. The caption, if any, is what the hero wants. Other documents: ask for a PDF or text. */
export async function makeDeckFromDocument(env: Env, media: any, caption: string | undefined, send: Send, who: Who): Promise<true> {
	let file: { bytes: Uint8Array; mime: string };
	try {
		file = await downloadMedia(env, media, MAX_PDF_BYTES);
	} catch (err) {
		console.error("document download failed", { err: String(err) });
		await send({ text: "Não consegui abrir esse arquivo 😕 Manda de novo, ou cola o texto aqui que eu monto a apresentação." });
		return true;
	}
	if (!isPdf(file.bytes)) {
		await send({ text: "Por enquanto eu leio PDF 📄 Exporta esse arquivo como PDF e me manda, ou cola o texto aqui que eu monto a apresentação." });
		return true;
	}
	return makeDeck(env, { pdf: { data: base64(file.bytes), filename: media?.filename }, ask: caption }, send, who);
}

/**
 * A landing page from a description: the site generator with the hero's text as the only facts. With an
 * `instagram` handle the profile is read first (Apify, ONE run: bio, name, captions, profile picture + 8 posts;
 * the link in bio scraped too) and becomes the page's facts and photos. A profile we can't read (no token,
 * Apify down, not found, private, empty) stops here and says so: never a generic page passed off as his.
 */
export async function makeLanding(env: Env, req: { name: string; description: string; instagram?: string; found?: boolean }, send: Send, who: Who): Promise<true> {
	if (!(await hasCredit(env, who, "a página", send))) return true;
	const ig = req.instagram?.replace(/^@/, "");
	await send({ text: ig ? `Bora! Tô lendo o Instagram @${ig} pra montar a página de *${req.name}* 🛠️ Leva uns 40 segundos.` : `Bora! Tô montando a página de *${req.name}* 🛠️ Leva uns 20 segundos.` });
	let input: SiteInput = { name: req.name, category: "Landing page", info: req.description, whatsapp: phoneIn(req.description) };
	let read = false;
	if (ig) {
		const fromIg = await instagramInput(env, ig, input);
		read = typeof fromIg !== "string";
		// A profile we found ourselves (web search) that can't be read: the page from what he wrote, as before.
		if (typeof fromIg !== "string") input = fromIg;
		else if (!req.found) return send({ text: fromIg }).then(() => true as const);
	}
	try {
		const r = await generateAndPublish(env, input, { contact: who.charge ? who.contact : undefined, origin: who.origin });
		await afterSite(env, who.contact, { name: input.name, category: "Landing page" }, r);
		await send({
			text: `Pronto! 🦸 A página de *${input.name}* tá no ar:\n${siteBase(r.slug, who.origin)}\n\n${read ? `Fiz com o que tá no Instagram @${ig}${input.currentSite ? " e no link da bio" : ""}: as fotos e os serviços são dele. ` : ""}É uma prévia, com a faixa "não oficial". Quer mudar algo? É só me pedir. Pra publicar (1 ano no ar, sem a faixa e no Google), manda *publicar* (${PUBLISH_PRICE.site} créditos).${await creditsLine(env, who)}${KIT_TIP}`,
		});
	} catch (err) {
		await failed(send, err, "a página");
	}
	return true;
}

export const DID_YOU_MEAN = "Antes de montar: você quis dizer";

export interface Existing {
	exists: boolean;
	name?: string;
	instagram?: string;
	same?: boolean; // every word of the name found is in the ask (no typo)
}

const EXISTING_PROMPT = `Alguém pediu uma página (landing) no WhatsApp. Pesquise na web se o assunto é um negócio, equipe, grupo, profissional ou projeto que JÁ EXISTE (site, Instagram, Google Maps, Facebook). O nome pedido pode ter erro de digitação ("Filhos do Rento" quando existe "Filhos do Vento" no mesmo lugar e ramo).
Responda SÓ um objeto JSON: {"exists": true|false, "name": "nome como aparece na internet", "instagram": "perfil sem @, ou null"}
- exists: true só se achou um resultado claro, do mesmo ramo e do mesmo lugar (se o pedido diz o lugar).
- Festa, aniversário, evento pessoal, curso ou projeto novo sem presença na internet: exists false.`;

/**
 * Does the page's subject already exist online (and did the hero mistype it)? One web-search model call
 * (OpenRouter's web plugin). Undefined on any failure: the landing goes on as before.
 */
export async function findExisting(env: Env, name: string, ask: string): Promise<Existing | undefined> {
	if (!env.OPENROUTER_API_KEY) return;
	try {
		const out = await complete(env, [{ role: "system", content: EXISTING_PROMPT }, { role: "user", content: `Nome pedido: ${name}\nPedido: ${ask}` }], {
			model: env.OPENROUTER_ROUTER_MODEL || "anthropic/claude-haiku-5.5",
			plugins: [{ id: "web", max_results: 5 }],
			maxTokens: 300,
			timeoutMs: 20_000,
			json: true,
		});
		const j = JSON.parse(out!.slice(out!.indexOf("{"), out!.lastIndexOf("}") + 1)) as Existing;
		const instagram = typeof j.instagram === "string" ? j.instagram.replace(/^@/, "").trim() || undefined : undefined;
		const found = typeof j.name === "string" ? shortName(j.name) : undefined;
		// Same name = every word of the name found is in what he wrote (the model's "same" alone let a typo through).
		const said = new Set(words(ask));
		return { exists: j.exists === true && !!found, name: found, instagram, same: !!found && words(found).every((w) => said.has(w)) };
	} catch (err) {
		console.error("existing lookup failed", { name, err: String(err) });
	}
}

/** "Você quis dizer X (instagram.com/x)?": the name found isn't the one asked. */
export const didYouMean = (e: Existing) =>
	`${DID_YOU_MEAN} *${e.name}*${e.instagram ? ` (instagram.com/${e.instagram})` : ""}? Achei na internet com um nome parecido. Se for, responde *sim* que eu monto a página com o que tem lá. Se não, me manda o nome certo.`;

const LANDING_PHOTOS = 8;

const COVER_PROMPT = (about: string, n: number) => `Estas são ${n} fotos dos posts do Instagram de: ${about}.
Qual é a melhor capa pro site dele? A que mostra o serviço ou o produto: a pessoa trabalhando, treinando ou correndo, o prato, a loja, o resultado. Bem iluminada, sem texto grande por cima.
Evite selfie com outra pessoa, ingresso, print, flyer, meme e foto escura.
Responda SÓ um JSON: {"capa": <número da foto, de 1 a ${n}>}`;

/** Which post image is the cover: one vision call over all of them. Undefined when it fails (keep the order). */
export async function pickCover(env: Env, images: string[], about: string): Promise<number | undefined> {
	if (images.length < 2) return;
	try {
		const out = await complete(
			env,
			[{ role: "user", content: [{ type: "text", text: COVER_PROMPT(about, images.length) }, ...images.map((url) => ({ type: "image_url" as const, image_url: { url } }))] }],
			{ model: env.OPENROUTER_VISION_MODEL || env.OPENROUTER_ROUTER_MODEL || "anthropic/claude-haiku-5.5", maxTokens: 2000, timeoutMs: 45_000, json: true },
		);
		const n = Number(JSON.parse(out!.slice(out!.indexOf("{"), out!.lastIndexOf("}") + 1)).capa);
		return Number.isInteger(n) && n >= 1 && n <= images.length ? n - 1 : undefined;
	} catch (err) {
		console.error("cover pick failed", { err: String(err) });
	}
}

/** The profile as the landing's facts and photos, or what to tell the hero when it can't be read. */
export async function instagramInput(env: Env, handle: string, base: SiteInput): Promise<SiteInput | string> {
	const ask = "Me conta em poucas palavras o que ele faz (serviços, onde atende, preço, contato) que eu monto a página com isso. (Nenhum crédito foi gasto.)";
	const p = await instagramProfile(env, handle, LANDING_PHOTOS, 55); // runs in the queue consumer: no 30s cap
	if (!p) return `Não consegui ler o Instagram @${handle} agora 😕 (não achei o perfil ou o Instagram não respondeu). ${ask}`;
	if (p.private) return `O Instagram @${handle} é fechado (privado), então não consigo ver o que tem lá 🔒 ${ask}`;
	if (!p.bio && !p.captions?.length && !p.postImages?.length) return `O Instagram @${handle} tá vazio pra mim (sem bio nem posts) 😕 ${ask}`;
	// The newest post is often a selfie or a ticket: the cover is the post that shows the service (post-0 is the hero).
	const cover = p.postImages && (await pickCover(env, p.postImages, [base.name, p.category, p.bio].filter(Boolean).join(" · ")));
	if (cover) p.postImages = [p.postImages![cover], ...p.postImages!.filter((_, i) => i !== cover)];
	const linkInBio = p.externalUrl && !/instagram\.com|wa\.me|whatsapp\.com/i.test(p.externalUrl) ? p.externalUrl : undefined;
	const shop = { name: base.name, mapsUrl: `https://instagram.com/${handle}` }; // brand key: one per handle
	const [brand, content] = await Promise.all([saveBrand(env, shop, { handle, via: "site", ...p }), linkInBio ? linkInBioContent(env, linkInBio) : undefined]);
	const full = p.fullName && shortName(p.fullName);
	const name = full && (base.name === handle || norm(full).includes(norm(base.name))) ? full : base.name; // "Vivaldo" → "Vivaldo Lucas"
	const info = [
		base.info,
		`Instagram @${handle}${p.fullName ? ` (${p.fullName})` : ""}${p.category ? `, categoria: ${p.category}` : ""}${p.followers ? `, ${p.followers} seguidores` : ""}.`,
		p.bio && `Bio: ${p.bio}`,
		p.captions?.length && `Legendas dos posts recentes (dele, as mais novas primeiro):\n${p.captions.map((c) => `- ${c}`).join("\n")}`,
	].filter(Boolean).join("\n\n");
	return {
		...base,
		...(brand ? brandInput({ ...brand, content }) : { instagram: handle, instagramBio: p.bio, instagramFollowers: p.followers, ...(content && { currentSite: content }) }),
		name,
		category: p.category ?? base.category,
		info,
		instagram: handle,
		whatsapp: base.whatsapp ?? content?.whatsapp,
	};
}

/** The link in bio's text and WhatsApp: a plain fetch first (link-in-bio pages render on the server), else Firecrawl. */
async function linkInBioContent(env: Env, url: string): Promise<SiteContent | undefined> {
	const plain = await fetchScrape(url);
	const c = (plain && siteContent(plain)) ?? (await currentContent(env, url));
	return c && { ...c, photos: undefined }; // its images are link thumbnails (e-book covers, banners), not his photos
}

/** "Equipe Filhos do Vento | Assessoria Esportiva" → "Equipe Filhos do Vento": the name, not the tagline. */
const shortName = (s: string) => s.split(/\s[|–-]\s/)[0]!.trim();

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** An Instagram handle in what the hero wrote: an instagram.com link or an "@perfil" (not an e-mail). */
export function handleIn(text: string): string | undefined {
	return instagramHandle(text) ?? /(?:^|[^\w@.])@([A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?)/.exec(text)?.[1];
}

// ---- holographic card (site/holo.ts). A photo sent on WhatsApp waits in R2 inbox/<contact>/photo for the
// next card asked within PHOTO_TTL_MS (photo with the ask as caption, or the photo first and the ask after).
const MAX_PHOTO_BYTES = 8_000_000;
export const PHOTO_TTL_MS = 6 * 3600_000;
const photoKey = (contact: string) => `inbox/${contact.replace(/\D/g, "")}/photo`;
export const CARD_TIP = `\n\n💡 Dá pra vender cartões assim pros comércios do bairro mandarem pros clientes no Natal. Quer o que falar com o dono? É só me pedir ("como eu vendo?").`;

/** jpeg / png / webp by their first bytes; anything else is not a photo we put on a card. */
export function photoMime(b: Uint8Array): string | undefined {
	if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
	if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
	if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
}

/** An inbound WhatsApp image → the contact's pending photo. False when it couldn't be read. */
export async function savePhoto(env: Env, contact: string, media: any): Promise<boolean> {
	try {
		const { bytes } = await downloadMedia(env, media, MAX_PHOTO_BYTES);
		const mime = photoMime(bytes);
		if (!mime || !env.SITES) return false;
		await env.SITES.put(photoKey(contact), bytes, { httpMetadata: { contentType: mime }, customMetadata: { at: String(Date.now()) } });
		return true;
	} catch (err) {
		console.error("photo download failed", { err: String(err) });
		return false;
	}
}

export async function pendingPhoto(env: Env, contact: string): Promise<{ bytes: Uint8Array; mime: string } | undefined> {
	const obj = await env.SITES?.get(photoKey(contact));
	if (!obj || Date.now() - Number(obj.customMetadata?.at ?? 0) > PHOTO_TTL_MS) return;
	return { bytes: new Uint8Array(await obj.arrayBuffer()), mime: obj.httpMetadata?.contentType ?? "image/jpeg" };
}

/** "[imagem: … uma grade de fotos do Instagram …]": a screenshot of many photos, not one photo. */
export const isGrid = (text: string) => /\[imagem:[^\]]*\b(grade|mosaico|colagem|v[áa]rias fotos)/i.test(text);

const GRID_PROMPT = (ask: string) => `Esta imagem é um print com várias fotos em grade (ex.: o perfil do Instagram). Vai virar um cartão: ${ask.slice(0, 600)}
Escolha UMA foto da grade pro cartão: a que mais combina com o pedido (o casal, a pessoa pra quem é o cartão), bonita e com rosto visível. Evite paisagem, prédio, documento e foto com texto.
Diga onde a grade está na imagem (frações de 0 a 1 da largura e da altura: esquerda, direita, topo, base, sem menu nem cabeçalho), quantas linhas e colunas ela tem, e a escolhida (linha e coluna contando de 1).
Responda SÓ um JSON: {"esquerda": 0.01, "direita": 0.99, "topo": 0.04, "base": 1, "linhas": 3, "colunas": 6, "linha": 1, "coluna": 4}`;

/**
 * A grid screenshot → the one photo that fits the card, cut out of it (one vision call says where the grid and the
 * cell are). The whole screenshot when it isn't a JPEG or the answer doesn't add up.
 * ponytail: uniform cells assumed (Instagram's grid); a free bounding box if other collages show up.
 */
export async function photoFromGrid(env: Env, photo: { bytes: Uint8Array; mime: string }, ask: string): Promise<{ bytes: Uint8Array; mime: string }> {
	if (photo.mime !== "image/jpeg") return photo;
	try {
		const out = await complete(
			env,
			[{ role: "user", content: [{ type: "text", text: GRID_PROMPT(ask) }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64(photo.bytes)}` } }] }],
			{ model: env.OPENROUTER_VISION_MODEL || env.OPENROUTER_ROUTER_MODEL || "anthropic/claude-haiku-5.5", maxTokens: 2000, timeoutMs: 45_000, json: true },
		);
		const g = JSON.parse(out!.slice(out!.indexOf("{"), out!.lastIndexOf("}") + 1));
		const [l, r, t, b, rows, cols, row, col] = [g.esquerda, g.direita, g.topo, g.base, g.linhas, g.colunas, g.linha, g.coluna].map(Number);
		if (!(l >= 0 && r <= 1 && l < r && t >= 0 && b <= 1 && t < b) || !(rows >= 1 && rows <= 10 && cols >= 1 && cols <= 8) || !(row >= 1 && row <= rows && col >= 1 && col <= cols)) return photo;
		const img = decodeJpeg(photo.bytes, { useTArray: true, maxMemoryUsageInMB: 256 });
		const cw = ((r - l) * img.width) / cols;
		const ch = ((b - t) * img.height) / rows;
		const pad = Math.round(Math.min(cw, ch) * 0.02); // the white gutter between cells
		const x0 = Math.round(l * img.width + (col - 1) * cw) + pad;
		const y0 = Math.round(t * img.height + (row - 1) * ch) + pad;
		const w = Math.min(Math.round(cw) - 2 * pad, img.width - x0);
		const h = Math.min(Math.round(ch) - 2 * pad, img.height - y0);
		if (w < 80 || h < 80) return photo;
		const data = new Uint8Array(w * h * 4);
		for (let y = 0; y < h; y++) data.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
		return { bytes: new Uint8Array(encodeJpeg({ data, width: w, height: h }, 90).data), mime: "image/jpeg" };
	} catch (err) {
		console.error("grid photo failed", { err: String(err) });
		return photo;
	}
}

/** The photo went on a card: it doesn't go on the next one too. */
export const usedPhoto = async (env: Env, contact: string) => void (await env.SITES?.delete(photoKey(contact)).catch(() => undefined));

/** A link in the request (an event page, a menu): its text goes with the ask, so the card has the date and place. */
export async function withLink(ask: string): Promise<string> {
	const link = /https?:\/\/[^\s<>"]+/.exec(ask)?.[0];
	if (!link || handleIn(link)) return ask;
	const page = await fetchScrape(link).then((s) => s && siteContent(s)).catch(() => undefined);
	if (!page) return ask;
	return `${ask}\n\nO que tem no link (${page.url}):\n${[page.title, page.description, page.text].filter(Boolean).join("\n").slice(0, 2500)}`;
}

export const FROM_GRID = "Escolhi uma foto do print pra ir no cartão. Quer outra? Abre ela e me manda só ela, que fica mais nítida.";

/** Asked before a card with no photo (no credit spent): his answer, whatever it is, makes the card. */
export const CARD_ASK = "Bora fazer esse cartão ✨";
export const cardAsk = () =>
	`${CARD_ASK} Pra ficar com a sua cara, me manda uma foto pra ir nele e, se quiser, uma frase ou lembrança especial. Sem foto? Responde *pode fazer* que eu faço só com o texto.`;

/** A holographic card from the hero's request (+ the pending photo) → the link, a deal "Cartão" and the tip. */
export async function makeCard(env: Env, ask: string, send: Send, who: Who): Promise<true> {
	if (!(await hasCredit(env, who, "o cartão", send))) return true;
	const pending = await pendingPhoto(env, who.contact).catch(() => undefined);
	await send({ text: `Bora! Tô fazendo o cartão holográfico${pending ? " com a sua foto" : ""} ✨ Leva uns 15 segundos.` });
	const photo = pending && isGrid(ask) ? await photoFromGrid(env, pending, ask) : pending;
	try {
		const r = await publishCard(env, { ask: await withLink(ask), photo }, { contact: who.charge ? who.contact : undefined, origin: who.origin });
		const og = publishOg(env, r.slug); // the card tilted as the link preview (never rejects)
		if (photo) await usedPhoto(env, who.contact);
		await afterSite(env, who.contact, { name: r.card.title, category: "Cartão" }, r);
		await send({
			text: `Pronto! ✨ *${r.card.title}* virou cartão holográfico:\n${r.url}\n\nAbre no celular, toca pra abrir e inclina o telefone: o brilho acompanha. Manda esse link no WhatsApp que ele chega com a capa do cartão.${photo ? (photo !== pending ? ` ${FROM_GRID}` : "") : " Quer com foto? Me manda a foto que eu ponho nesse cartão."} É uma prévia, com o selo do Herói. Pra tirar o selo, manda *publicar* (${PUBLISH_PRICE.card} crédito).${await creditsLine(env, who)}${CARD_TIP}`,
		});
		await og;
	} catch (err) {
		await failed(send, err, "o cartão");
	}
	return true;
}

/** The material for slides asked in text: this message plus the long texts pasted right before it. */
export function deckMaterial(text: string, history: Message[]): string {
	const pasted = history
		.slice(-6, -1)
		.filter((m) => m.direction === "in" && m.text.length > 200)
		.map((m) => m.text);
	return [...pasted, text].join("\n\n");
}

/** A Brazilian phone written in the description ("21 99999-0000", "(11) 3333-4444") → +55…, for the WhatsApp button. */
export function phoneIn(text: string): string | undefined {
	const m = /(?:\+?55[\s.-]?)?\(?(\d{2})\)?[\s.-]?(9?\d{4})[\s.-]?(\d{4})\b/.exec(text);
	return m ? `+55${m[1]}${m[2]}${m[3]}` : undefined;
}

export const isPdf = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF

export function base64(bytes: Uint8Array): string {
	let s = "";
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

/** The text of what we last made under `slug`, to remake it in another format: the slides' words, or the page's facts. */
export async function lastWork(env: Env, slug: string): Promise<string | undefined> {
	const deck = await env.SITES?.get(`sites/${slug}/deck.json`);
	if (deck) {
		const d = (await deck.json()) as { title: string; slides: Record<string, unknown>[] };
		const words = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(words) : v && typeof v === "object" ? Object.entries(v).filter(([k]) => k !== "template").flatMap(([, x]) => words(x)) : []);
		return [d.title, ...d.slides.map((s) => words(s).join(" · "))].join("\n");
	}
	const input = await env.SITES?.get(`sites/${slug}/input.json`);
	if (input) {
		const i = (await input.json()) as { name: string; category?: string; info?: string; address?: string; phone?: string; whatsapp?: string };
		return [i.name, i.category, i.info, i.address, i.whatsapp ?? i.phone].filter(Boolean).join("\n");
	}
}
