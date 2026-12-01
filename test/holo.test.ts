import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema } from "../src/db.ts";
import { CARD_ASK, makeCard, PHOTO_TTL_MS, photoMime, savePhoto } from "../src/make.ts";
import type { Outbound } from "../src/reply.ts";
import { routed } from "../src/router.ts";
import { latestDeal } from "../src/sales.ts";
import { cleanCard, holoOgHtml, renderCard, templateCard } from "../src/site/holo.ts";
import { inboundImage } from "../src/tyxter.ts";
import { fakeD1, toolReply } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const CARD = {
	preset: "carinho",
	layout: "foto",
	occasion: "Feliz Natal",
	title: "Mãe, <b>obrigado</b> por tudo",
	message: "Que a sua ceia seja cheia de abraço.",
	to: "Mãe",
	from: "Gui",
	blocks: [{ type: "highlight", text: "R$ 50 de presente" }, { type: "list", items: ["Sábado", "", "19h"] }, { type: "nope", text: "x" }],
};

/** R2 with bytes + metadata, enough for photos. */
function r2() {
	const store = new Map<string, { body: any; httpMetadata?: any; customMetadata?: any }>();
	const get = async (k: string) => {
		const o = store.get(k);
		if (!o) return null;
		const bytes = typeof o.body === "string" ? new TextEncoder().encode(o.body) : o.body;
		return { ...o, httpEtag: "e", json: async () => JSON.parse(o.body), text: async () => String(o.body), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
	};
	return { store, get, head: async (k: string) => (store.has(k) ? {} : null), put: async (k: string, body: any, opts: any = {}) => void store.set(k, { body, ...opts }), delete: async (k: string) => void store.delete(k) } as any;
}

async function setup() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const SITES = r2();
	return { env: { DB, SITES, OPENROUTER_API_KEY: "k", TYXTER_API_KEY: "t" } as any, store: SITES.store as Map<string, any> };
}

/** OpenRouter: the router prompt gets `intent`, the card prompt gets CARD. Tyxter media: a signed URL, then `file`. */
function mock(intent: unknown, file: Uint8Array = JPEG) {
	const cardCalls: any[] = [];
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		if (String(url).includes("/download-url")) return Response.json({ download_url: "https://api.tyxter.com/v1/media/blobs/tok" });
		if (String(url).includes("/media/blobs/")) return new Response(file);
		const body = JSON.parse(String(init!.body));
		if (body.tools) return toolReply(intent);
		if ((body.messages[0].content as string).includes("Você escreve o texto de um cartão")) {
			cardCalls.push(body);
			return Response.json({ choices: [{ message: { content: JSON.stringify(CARD) } }] });
		}
		return toolReply(intent);
	}) as any;
	return cardCalls;
}

const collect = () => {
	const out: Outbound[] = [];
	return { out, send: async (m: Outbound) => void out.push(m), texts: () => out.map((m) => ("text" in m ? m.text : "")) };
};

test("cleanCard: Natal in the ask wins the preset, known blocks only, livre needs blocks", () => {
	const c = cleanCard(CARD, "faz um cartão de natal pra minha mãe")!;
	expect(c.preset).toBe("natal");
	expect(c.blocks).toEqual([{ type: "highlight", text: "R$ 50 de presente" }, { type: "list", items: ["Sábado", "19h"] }]);
	expect(cleanCard(CARD, "aniversário")!.preset).toBe("carinho");
	expect(cleanCard({ ...CARD, preset: "rosa" })!.preset).toBe("carinho");
	expect(cleanCard({ ...CARD, layout: "livre", blocks: [] })!.layout).toBe("foto");
	expect(cleanCard({ title: "" })).toBeNull();
});

test("templateCard: offline preset + 'pra minha mãe' → Para Mãe", () => {
	expect(templateCard("cartão de natal pra minha mãe")).toMatchObject({ preset: "natal", to: "Mãe", occasion: "Feliz Natal" });
	expect(templateCard("convite da festa").preset).toBe("festa");
	expect(templateCard("parabéns pro Zé").preset).toBe("aniversario");
});

test("renderCard: escaped, cover + iOS permission on tap, no share button, noindex + selo only in preview, snow only on Natal", () => {
	const c = cleanCard(CARD, "natal")!;
	const html = renderCard({ ...c, preview: true, url: "https://x.heroidobairro.com.br", image: "https://x.heroidobairro.com.br/og.jpg" });
	expect(html).toContain("&lt;b&gt;obrigado&lt;/b&gt;");
	expect(html).not.toContain("<b>obrigado");
	expect(html).toContain('class="cover"');
	expect(html).toContain("requestPermission");
	expect(html).toContain("deviceorientation");
	expect(html).not.toContain("wa.me"); // the page is the link people already got on WhatsApp
	expect(html).toContain('content="noindex,nofollow"');
	expect(html).toContain('class="hb-pill"');
	expect(html).toContain('class="snow"');
	expect(html).toContain('property="og:image" content="https://x.heroidobairro.com.br/og.jpg"');
	expect(html).toContain("@media print");
	expect(html).toContain('content:"\\2726'); // a raw "✦" in String.raw came out as "u2726" under Bun
	expect(html).toContain('<span class="glyph"'); // no photo: the preset's art
	const official = renderCard({ ...cleanCard(CARD, "obrigado")!, preview: false, photo: "https://x/photo.jpg" });
	expect(official).not.toContain("noindex");
	expect(official).not.toContain('class="hb-pill"');
	expect(official).not.toContain('class="snow"');
	expect(official).toContain('<img src="https://x/photo.jpg"');
});

test("og card: the card tilted with the photo inlined, Para <to> beside it", () => {
	const og = holoOgHtml(cleanCard(CARD, "natal")!, "data:image/jpeg;base64,AAA");
	expect(og).toContain("width:1200px;height:630px");
	expect(og).toContain('src="data:image/jpeg;base64,AAA"');
	expect(og).toContain("Para Mãe");
	expect(og).toContain("--rx:6deg");
});

test("router make_card: card in R2, 1 credit, a 'Cartão' deal, link + tip", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 2, "promo_builders_day", C);
	const calls = mock({ action: "make_card", feedback: "cartão de natal pra minha mãe, assinado Gui" });
	const o = collect();
	const text = "faz um cartão de natal pra minha mãe";
	// no photo yet: one question first, nothing spent
	expect(await routed(env, text, [{ id: 1, contact: C, direction: "in", text, at: 1 }], o.send, { contact: C, charge: true })).toBe(true);
	expect(o.texts()[0]).toContain("me manda uma foto");
	expect(calls).toHaveLength(0);
	expect(await balance(env.DB, C)).toBe(2);
	// "pode fazer": the card, from the first ask + the answer
	const history = [
		{ id: 1, contact: C, direction: "in" as const, text: `${text}, assinado Gui`, at: 1 },
		{ id: 2, contact: C, direction: "out" as const, text: o.texts()[0], at: 2 },
		{ id: 3, contact: C, direction: "in" as const, text: "pode fazer", at: 3 },
	];
	expect(await routed(env, "pode fazer", history, o.send, { contact: C, charge: true })).toBe(true);
	expect(calls[0].messages[1].content).toContain("assinado Gui");
	expect(calls[0].messages[1].content).toContain("pode fazer");
	const key = [...store.keys()].find((k) => k.endsWith("/holo.json"))!;
	expect(key).toMatch(/^sites\/feliz-natal-mae-[0-9a-f]{4}\/holo\.json$/);
	const card = JSON.parse(store.get(key).body);
	expect(card).toMatchObject({ preset: "natal", preview: true });
	expect(card.photo).toBeUndefined();
	expect(store.get(key.replace("holo.json", "index.html")).customMetadata).toMatchObject({ preview: "1", source: "card" });
	const slug = key.split("/")[1];
	expect(o.texts().at(-1)).toContain(`https://${slug}.heroidobairro.com.br`);
	expect(o.texts().at(-1)).toContain("como eu vendo?");
	expect(await balance(env.DB, C)).toBe(1);
	const deal = await latestDeal(env.DB, C);
	expect(deal?.slug).toBe(slug);
	expect(JSON.parse(deal!.data!).category).toBe("Cartão");
});

test("a photo first, the ask after: the photo goes on the card; stale photos and non-images don't", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	mock({});
	expect(await savePhoto(env, C, { kind: "image", asset_id: "mda_1" })).toBe(true);
	const o = collect();
	await makeCard(env, "cartão de natal pra minha mãe", o.send, { contact: C, charge: true });
	expect(o.texts()[0]).toContain("com a sua foto");
	const photoKey = [...store.keys()].find((k) => k.endsWith("/photo.jpg") && k.startsWith("sites/"))!;
	expect(store.get(photoKey).httpMetadata.contentType).toBe("image/jpeg");
	const slug = photoKey.split("/")[1];
	expect(JSON.parse(store.get(`sites/${slug}/holo.json`).body).photo).toBe(`https://${slug}.heroidobairro.com.br/photo.jpg`);
	// used once: the next card has no photo
	expect(store.has(`inbox/${C.replace(/\D/g, "")}/photo`)).toBe(false);
	const n = collect();
	await makeCard(env, "cartão de aniversário", n.send, { contact: C, charge: true });
	expect(n.texts()[0]).not.toContain("com a sua foto");
	expect(await savePhoto(env, C, { kind: "image", asset_id: "mda_1b" })).toBe(true);

	// older than the TTL: ignored
	store.get(`inbox/${C.replace(/\D/g, "")}/photo`).customMetadata.at = String(Date.now() - PHOTO_TTL_MS - 1);
	const p = collect();
	await makeCard(env, "cartão de aniversário", p.send, { contact: C, charge: true });
	expect(p.texts()[0]).not.toContain("com a sua foto");

	mock({}, new TextEncoder().encode("PK\x03\x04"));
	expect(await savePhoto(env, C, { kind: "image", asset_id: "mda_2" })).toBe(false);
});

test("no credits: nothing generated", async () => {
	const { env, store } = await setup();
	mock({ action: "make_card" });
	const o = collect();
	await routed(env, "cartão holográfico pra minha vó", [{ id: 1, contact: C, direction: "in", text: "cartão holográfico pra minha vó", at: 1 }], o.send, { contact: C, charge: true });
	expect(o.texts()[0]).toContain("os seus acabaram");
	expect(store.size).toBe(0);
});

test("photoMime + inboundImage", () => {
	expect(photoMime(JPEG)).toBe("image/jpeg");
	expect(photoMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
	expect(photoMime(new TextEncoder().encode("%PDF"))).toBeUndefined();
	expect(inboundImage({ type: "media", media: { kind: "image", asset_id: "a" } })).toMatchObject({ asset_id: "a" });
	expect(inboundImage({ type: "media", media: { kind: "document" } })).toBeUndefined();
});

test("Gui's invite: the event link is read, then 'sim, e aqui está o esquilo' redoes the card on the same link with the photo", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	const page = `<html><head><title>RSVP to bbq on us | Partiful</title><meta name="description" content="Before 2026 wraps up, we're bringing MAYA founders together."></head><body><h1>bbq on us</h1><p>Friday, Dec 4 12:30pm BRT. Hosted by Monica. 12:30pm: Precision Leadership Masterclass. 2pm: BBQ and time with fellow founders.</p></body></html>`;
	let intent: unknown = { action: "make_card", feedback: "convite pra esse evento com o endereço Rua Inglaterra, 426" };
	const cardCalls = mock({});
	const base = globalThis.fetch;
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		if (String(url).startsWith("https://partiful.com/")) return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
		// the router call gets the current intent; the card prompt and Tyxter go to mock()
		if (String(url).includes("tyxter") || String(init?.body).includes("Você escreve o texto de um cartão")) return base(url, init);
		return toolReply(intent);
	}) as any;

	const ask = "https://partiful.com/e/UK6K01foYdEv1xjrICKP faz um cartao de convite pra esse evento e bota o endereco Rua Inglaterra, 426";
	const history = [{ id: 1, contact: C, direction: "in" as "in" | "out", text: ask, at: 1 }];
	const o = collect();
	expect(await routed(env, ask, history, o.send, { contact: C, charge: true })).toBe(true); // "me manda uma foto…"
	history.push({ id: 11, contact: C, direction: "out", text: o.texts().at(-1)!, at: 1 }, { id: 12, contact: C, direction: "in", text: "pode fazer", at: 1 });
	expect(await routed(env, "pode fazer", history, o.send, { contact: C, charge: true })).toBe(true);
	expect(cardCalls[0].messages[1].content).toContain("Friday, Dec 4");
	const key = [...store.keys()].find((k) => k.endsWith("/holo.json"))!;
	const slug = key.split("/")[1];
	expect(JSON.parse(store.get(key).body).photo).toBeUndefined();

	// he sends the squirrel and says yes to our question: the same card, redone with the photo
	expect(await savePhoto(env, C, { kind: "image", asset_id: "mda_3" })).toBe(true);
	intent = { action: "edit_site", feedback: "sim, e aqui está o esquilo" };
	const said = "Me manda o que falta pra eu refazer o cartão: título, data, hora e local, e a foto do esquilo churrasqueiro.";
	const photoMsg = "[imagem: um esquilo de chapéu de cowboy ao lado de uma churrasqueira] sim, e aqui esta o esquilo";
	history.push({ id: 2, contact: C, direction: "out", text: o.texts().at(-1)!, at: 2 }, { id: 3, contact: C, direction: "out", text: said, at: 3 }, { id: 4, contact: C, direction: "in", text: photoMsg, at: 4 });
	const p = collect();
	expect(await routed(env, photoMsg, history, p.send, { contact: C, charge: true })).toBe(true);
	expect(p.texts().join("\n")).not.toContain("Não consegui");
	expect(p.texts().at(-1)).toContain(`Pronto, atualizei o cartão com a sua foto: https://${slug}.heroidobairro.com.br`);
	const edit = cardCalls.at(-1).messages[1].content;
	expect(edit).toContain("Cartão atual");
	expect(edit).toContain("esquilo churrasqueiro");
	const card = JSON.parse(store.get(key).body);
	expect(card.photo).toStartWith(`https://${slug}.heroidobairro.com.br/photo.jpg?v=`);
	expect(card.url).toBe(`https://${slug}.heroidobairro.com.br`);
	expect(store.get(`sites/${slug}/photo.jpg`).httpMetadata.contentType).toBe("image/jpeg");
	expect(store.has(`inbox/${C.replace(/\D/g, "")}/photo`)).toBe(false);
	expect([...store.keys()].filter((k) => k.endsWith("/holo.json"))).toHaveLength(1); // no new card, no new charge
	expect(await balance(env.DB, C)).toBe(2);
	// an invite full of info ("livre") still shows the photo he sent
	expect(renderCard({ ...card, layout: "livre", blocks: [{ type: "highlight", text: "Sexta, 4/12" }] })).toContain('<div class="photo">');
});

test("Rafael's card: a grid screenshot right after the card goes on THAT card, one photo cut out of the grid, no new charge", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	const { encode: encodeJpeg, decode: decodeJpeg } = await import("jpeg-js");
	// a 600x400 "Instagram grid": 3 columns x 2 rows under a 40px header
	const W = 600, H = 400;
	const grid = new Uint8Array(W * H * 4).fill(255);
	const grey = new Uint8Array(encodeJpeg({ data: grid, width: W, height: H }, 90).data);
	const cardCalls = mock({});
	const base = globalThis.fetch;
	let intent: unknown = { action: "make_card", feedback: "cartão de amor pra Marcela, minha mulher" };
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const body = String(init?.body ?? "");
		if (String(url).includes("/media/blobs/")) return new Response(grey);
		if (body.includes("print com várias fotos em grade"))
			return Response.json({ choices: [{ message: { content: JSON.stringify({ esquerda: 0, direita: 1, topo: 0.1, base: 1, linhas: 2, colunas: 3, linha: 1, coluna: 2 }) } }] });
		if (String(url).includes("tyxter") || body.includes("Você escreve o texto de um cartão")) return base(url, init);
		return toolReply(intent);
	}) as any;

	// the card, made after "pode fazer"
	const ask = "oi quero fazer um cartao de amor para a marcela, minha mulher, me ajuda?";
	const history: any[] = [{ id: 1, contact: C, direction: "in", text: ask, at: 1 }];
	const o = collect();
	await routed(env, ask, history, o.send, { contact: C, charge: true });
	history.push({ id: 2, contact: C, direction: "out", text: o.texts().at(-1), at: 2 }, { id: 3, contact: C, direction: "in", text: "pode fazer", at: 3 });
	await routed(env, "pode fazer", history, o.send, { contact: C, charge: true });
	expect(o.texts().at(-1)).toContain("Me manda a foto que eu ponho nesse cartão");
	const key = [...store.keys()].find((k) => k.endsWith("/holo.json"))!;
	const slug = key.split("/")[1];
	expect(await balance(env.DB, C)).toBe(2);

	// he sends a screenshot of her Instagram grid: no router call, the same card, the middle photo of the first row
	expect(await savePhoto(env, C, { kind: "image", asset_id: "mda_9" })).toBe(true);
	intent = { action: "make_card" }; // what the router said in production: must not be asked
	const shot = "[imagem: É uma grade de fotos do Instagram, com pessoas em jantares e festas.] varias fotos do instagram dela, comigo e com outras pessoas";
	history.push({ id: 4, contact: C, direction: "out", text: o.texts().at(-1), at: 4 }, { id: 5, contact: C, direction: "in", text: shot, at: 5 });
	const p = collect();
	await routed(env, shot, history, p.send, { contact: C, charge: true });
	expect(p.texts().at(-1)).toContain(`Pronto, atualizei o cartão com a sua foto: https://${slug}.heroidobairro.com.br`);
	expect(p.texts().at(-1)).toContain("Escolhi uma foto do print");
	expect([...store.keys()].filter((k) => k.endsWith("/holo.json"))).toHaveLength(1);
	expect(await balance(env.DB, C)).toBe(2);
	const cut = decodeJpeg(store.get(`sites/${slug}/photo.jpg`).body);
	expect(cut.width).toBeLessThan(200); // one cell (200x180 minus the gutter), not the 600x400 screenshot
	expect(cut.height).toBeLessThan(180);
	expect(cardCalls.at(-1).messages[1].content).toContain("Cartão atual");
});

test("the agent already asked about a photo itself: 'pode fazer' makes the card, no second question", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 2, "promo_builders_day", C);
	mock({ action: "make_card", feedback: "cartão de amor pra Marcela" });
	const history = [
		{ id: 1, contact: C, direction: "in" as const, text: "quero um cartão de amor pra marcela", at: 1 },
		{ id: 2, contact: C, direction: "out" as const, text: "Que lindo! Quer escrever alguma mensagem? Se quiser, manda uma foto dos dois que eu ponho no cartão.", at: 2 },
		{ id: 3, contact: C, direction: "in" as const, text: "pode fazer sem foto", at: 3 },
	];
	const o = collect();
	expect(await routed(env, "pode fazer sem foto", history, o.send, { contact: C, charge: true })).toBe(true);
	expect(o.texts().join("\n")).not.toContain(CARD_ASK);
	expect([...store.keys()].some((k) => k.endsWith("/holo.json"))).toBe(true);
});
