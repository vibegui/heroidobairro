import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { latestDeal } from "../src/sales.ts";
import { base64, deckMaterial, isPdf, makeDeckFromDocument, phoneIn } from "../src/make.ts";
import type { Outbound } from "../src/reply.ts";
import { routed } from "../src/router.ts";
import { cleanDeck, renderDeck, templateDeck } from "../src/site/deck.ts";
import { downloadMedia } from "../src/tyxter.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
const DECK = {
	title: "Plano da Padaria",
	theme: "escuro",
	accent: "#E85D04",
	slides: [
		{ template: "title", data: { heading: "Plano da Padaria", subheading: "2027 — o ano do pão" } },
		{ template: "bullets", data: { heading: "Por quê", items: ["Fila na porta", "<script>alert(1)</script>"] } },
		{ template: "kpis", data: { heading: "Números", kpis: [{ value: "212", label: "avaliações" }] } },
		{ template: "nope", data: { heading: "x" } },
		{ template: "bullets", data: { heading: "Sem itens", items: [] } },
		{ template: "closing", data: { heading: "Obrigado" } },
	],
};

test("cleanDeck keeps known templates with their required fields, drops the rest", () => {
	const d = cleanDeck(DECK)!;
	expect(d.slides.map((s) => s.template)).toEqual(["title", "bullets", "kpis", "closing"]);
	expect(d.accent).toBe("#e85d04");
	expect(d.theme).toBe("escuro");
	expect(cleanDeck({ title: "x", slides: [{ template: "title", data: { heading: "só um" } }] })).toBeNull();
	expect(cleanDeck({ ...DECK, theme: "rosa", accent: "red" })).toMatchObject({ theme: "claro", accent: "#5151cd" });
});

test("renderDeck: one section per slide, escaped text, noindex + selo only while preview, print one per page", () => {
	const d = cleanDeck(DECK)!;
	const html = renderDeck({ ...d, preview: true });
	expect(html.match(/<section class="slide"/g)).toHaveLength(4);
	expect(html).not.toContain("<script>alert");
	expect(html).toContain("&lt;script&gt;");
	expect(html).toContain('content="noindex,nofollow"');
	expect(html).toContain("Herói do Bairro");
	expect(html).toContain("@page");
	expect(html).not.toContain("<script");
	const official = renderDeck({ ...d, preview: false });
	expect(official).not.toContain("noindex");
	expect(official).not.toContain('class="hb-pill"');
});

test("templateDeck: offline deck from paragraphs", () => {
	const d = templateDeck("Meu projeto\n\nO problema. Ninguém acha a loja. Sem site.\n\nA solução\n- site\n- zap")!;
	expect(d.title).toBe("Meu projeto");
	expect(d.slides.map((s) => s.template)).toEqual(["title", "bullets", "bullets", "closing"]);
	expect(templateDeck("só uma linha")).toBeNull();
});

test("phoneIn, isPdf, base64, deckMaterial", () => {
	expect(phoneIn("chama no 21 99999-0000 ou (11) 3333-4444")).toBe("+5521999990000");
	expect(phoneIn("sem telefone")).toBeUndefined();
	expect(isPdf(new TextEncoder().encode("%PDF-1.7"))).toBe(true);
	expect(isPdf(new TextEncoder().encode("PK\x03\x04"))).toBe(false);
	expect(base64(new TextEncoder().encode("olá"))).toBe(btoa(String.fromCharCode(...new TextEncoder().encode("olá"))));
	const long = "x".repeat(300);
	const h: Message[] = [
		{ id: 1, contact: C, direction: "in", text: long, at: 1 },
		{ id: 2, contact: C, direction: "out", text: "y".repeat(300), at: 2 },
		{ id: 3, contact: C, direction: "in", text: "faz slides disso", at: 3 },
	];
	expect(deckMaterial("faz slides disso", h)).toBe(`${long}\n\nfaz slides disso`);
});

async function setup() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const store = new Map<string, string>();
	const SITES = {
		head: async (k: string) => (store.has(k) ? {} : null),
		put: async (k: string, body: string) => void store.set(k, body),
		get: async (k: string) => (store.has(k) ? { json: async () => JSON.parse(store.get(k)!), text: async () => store.get(k)! } : null),
		delete: async (k: string) => void store.delete(k),
	} as any;
	return { env: { DB, SITES, OPENROUTER_API_KEY: "k", TYXTER_API_KEY: "t" } as any, store };
}

/** OpenRouter: the router prompt gets `intent`, the deck prompt gets DECK. Tyxter media: a signed URL, then `file`. */
function mock(intent: unknown, file = new TextEncoder().encode("%PDF-1.4 hi")) {
	const deckCalls: any[] = [];
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		if (String(url).includes("/download-url")) return Response.json({ download_url: "https://api.tyxter.com/v1/media/blobs/tok", expires_at: "x" });
		if (String(url).includes("/media/blobs/")) return new Response(file);
		const body = JSON.parse(String(init!.body));
		const system = body.messages[0].content as string;
		if (system.includes("apresentação web")) {
			deckCalls.push(body);
			return Response.json({ choices: [{ message: { content: JSON.stringify(DECK) } }] });
		}
		return Response.json({ choices: [{ message: { content: JSON.stringify(intent) } }] });
	}) as any;
	return deckCalls;
}

const collect = () => {
	const out: Outbound[] = [];
	return { out, send: async (m: Outbound) => void out.push(m), texts: () => out.map((m) => ("text" in m ? m.text : "")) };
};

test("router make_deck: pasted text → deck in R2, 1 credit, a deal for the kit", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 2, "promo_builders_day", C);
	const calls = mock({ action: "make_deck", feedback: "slides curtos" });
	const o = collect();
	const text = "transforma isso numa apresentação";
	const h: Message[] = [
		{ id: 1, contact: C, direction: "in", text: "O plano da padaria pra 2027 é crescer. ".repeat(10), at: 1 },
		{ id: 2, contact: C, direction: "in", text, at: 2 },
	];
	expect(await routed(env, text, h, o.send, { contact: C, charge: true })).toBe(true);
	expect(calls[0].messages[1].content.at(-1).text).toContain("O plano da padaria");
	expect(store.get("sites/plano-da-padaria/index.html")).toContain('<section class="slide"');
	expect(JSON.parse(store.get("sites/plano-da-padaria/deck.json")!).slides).toHaveLength(4);
	expect(o.texts().at(-1)).toContain("https://plano-da-padaria.heroidobairro.com.br");
	expect(o.texts().at(-1)).toContain("4 slides");
	expect(await balance(env.DB, C)).toBe(1);
	expect((await latestDeal(env.DB, C))?.slug).toBe("plano-da-padaria");
});

test("a PDF on WhatsApp → downloaded via the signed URL, sent to the model as a file, deck published", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 1, "promo_builders_day", C);
	const calls = mock({});
	const o = collect();
	await makeDeckFromDocument(env, { kind: "document", asset_id: "mda_1", filename: "plano.pdf" }, "tom animado", o.send, { contact: C, charge: true });
	const parts = calls[0].messages[1].content;
	expect(parts[0]).toMatchObject({ type: "file", file: { filename: "plano.pdf" } });
	expect(parts[0].file.file_data.startsWith("data:application/pdf;base64,")).toBe(true);
	expect(parts[1].text).toContain("tom animado");
	expect(store.has("sites/plano-da-padaria/index.html")).toBe(true);
	expect(await balance(env.DB, C)).toBe(0);
});

test("not a PDF, or no credits: nothing generated, nothing spent", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 1, "promo_builders_day", C);
	mock({}, new TextEncoder().encode("PK\x03\x04 docx"));
	const o = collect();
	await makeDeckFromDocument(env, { kind: "document", asset_id: "mda_2", filename: "plano.docx" }, undefined, o.send, { contact: C, charge: true });
	expect(o.texts()[0]).toContain("Por enquanto eu leio PDF");
	expect(store.size).toBe(0);
	expect(await balance(env.DB, C)).toBe(1);

	const { env: broke } = await setup();
	mock({ action: "make_deck" });
	const p = collect();
	await routed(broke, "faz uns slides disso", [{ id: 0, contact: C, direction: "in", text: "O plano da padaria pra 2027 é crescer. ".repeat(10), at: 0 }, { id: 1, contact: C, direction: "in", text: "faz uns slides disso", at: 1 }], p.send, { contact: C, charge: true });
	expect(p.texts()[0]).toContain("os seus acabaram");
});

test("router make_landing: description → site with the WhatsApp from the text", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 1, "promo_builders_day", C);
	mock({ action: "make_landing", query: "Aulas de violão com Bia", feedback: "aula de violão em Botafogo, R$ 120, zap 21 98888-7777" });
	const o = collect();
	const text = "faz uma landing pro meu curso de violão";
	expect(await routed(env, text, [{ id: 1, contact: C, direction: "in", text, at: 1 }], o.send, { contact: C, charge: true })).toBe(true);
	const input = JSON.parse(store.get("sites/aulas-de-violao-com-bia/input.json")!);
	expect(input).toMatchObject({ category: "Landing page", whatsapp: "+5521988887777" });
	expect(o.texts().at(-1)).toContain("https://aulas-de-violao-com-bia.heroidobairro.com.br");
});

test("downloadMedia refuses files over the cap", async () => {
	mock({}, new Uint8Array(2000));
	await expect(downloadMedia({ TYXTER_API_KEY: "t" }, { asset_id: "mda_3" }, 1000)).rejects.toThrow("too large");
	await expect(downloadMedia({ TYXTER_API_KEY: "t" }, {}, 1000)).rejects.toThrow("no asset id");
});

test("webhook: a document is marked in the text and handed to the job", async () => {
	const { inboundDocument, inboundText } = await import("../src/tyxter.ts");
	const content = { type: "media", media: { kind: "document", filename: "pitch.pdf", caption: "slides curtos", asset_id: "mda_9" } };
	expect(inboundText(content)).toBe("[documento: pitch.pdf] slides curtos");
	expect(inboundDocument(content)).toMatchObject({ asset_id: "mda_9" });
	expect(inboundDocument({ type: "media", media: { kind: "image" } })).toBeUndefined();
});

test("phones: slides grow with their content (never cut) and KPIs go 2×2", () => {
	const html = renderDeck({ ...cleanDeck(DECK)!, preview: true });
	expect(html).toContain(".slide{min-height:100vh");
	expect(html).not.toMatch(/\.slide\{height:100/);
	expect(html).toContain('class="cols kpis"');
	expect(html).toMatch(/@media \(orientation:portrait\)[^@]*\.kpis\{display:grid;grid-template-columns:1fr 1fr\}/);
});

test("og card for slides: first slide only, full bleed, no selo; og:image meta when published", async () => {
	const { deckOgHtml } = await import("../src/site/deck.ts");
	const d = cleanDeck(DECK)!;
	const og = deckOgHtml({ ...d, preview: true });
	expect(og.match(/<section class="slide"/g)).toHaveLength(1);
	expect(og).not.toContain('class="hb-pill"');
	expect(renderDeck({ ...d, preview: true, image: "https://x.heroidobairro.com.br/og.jpg" })).toContain('property="og:image" content="https://x.heroidobairro.com.br/og.jpg"');
});

test("\"queria um one-pager, não slide\" right after a deck → convert: landing named after the deck, from its slides", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	mock({ action: "make_deck" });
	const o = collect();
	await routed(env, "faz slides disso", [{ id: 0, contact: C, direction: "in", text: "O plano da padaria pra 2027 é crescer. ".repeat(10), at: 0 }, { id: 1, contact: C, direction: "in", text: "faz slides disso", at: 1 }], o.send, { contact: C, charge: true });
	expect(store.has("sites/plano-da-padaria/deck.json")).toBe(true);
	const calls = mock({ action: "convert", format: "landing" });
	const p = collect();
	const text = "Ficou legal mas eu queria um one-pager nao um slide";
	expect(await routed(env, text, [{ id: 2, contact: C, direction: "in", text, at: 2 }], p.send, { contact: C, charge: true })).toBe(true);
	const input = JSON.parse(store.get("sites/plano-da-padaria-2/input.json") ?? store.get([...store.keys()].find((k) => k.endsWith("/input.json"))!)!);
	expect(input.name).toBe("Plano da Padaria");
	expect(input.category).toBe("Landing page");
	expect(input.info).toContain("Fila na porta");
	expect([...store.keys()].some((k) => k.startsWith("sites/ficou-legal"))).toBe(false);
	expect(p.texts()[0]).toContain("*Plano da Padaria*");
	void calls;
});

test("make_landing with no name asks for it, makes nothing, spends nothing", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 1, "promo_builders_day", C);
	mock({ action: "make_landing", feedback: "uma página" });
	const o = collect();
	await routed(env, "faz uma página", [{ id: 1, contact: C, direction: "in", text: "faz uma página", at: 1 }], o.send, { contact: C, charge: true });
	expect(o.texts()[0]).toContain("Me conta o nome");
	expect(store.size).toBe(0);
	expect(await balance(env.DB, C)).toBe(1);
});

test("\"faz slides\" with nothing to build from asks for the PDF or text, spends nothing", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 1, "promo_builders_day", C);
	mock({ action: "make_deck" });
	const o = collect();
	await routed(env, "faz uns slides", [{ id: 1, contact: C, direction: "in", text: "faz uns slides", at: 1 }], o.send, { contact: C, charge: true });
	expect(o.texts()[0]).toContain("Me manda o PDF");
	expect(store.size).toBe(0);
	expect(await balance(env.DB, C)).toBe(1);
});
