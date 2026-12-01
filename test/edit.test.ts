import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import type { Outbound } from "../src/reply.ts";
import { ROUTER_MODEL, routed, withPhoto } from "../src/router.ts";
import { afterSite } from "../src/sales.ts";
import { editsLeft } from "../src/site/edit.ts";
import { generateAndPublish } from "../src/site/generate.ts";
import { fakeD1, fakeR2, toolReply } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
const biz = { name: "Padaria Estrela", category: "Padaria", phone: "(21) 99999-0000", address: "R. A, 1 - Tijuca", rating: 4.6, reviews: 212 };

async function setup() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const SITES = fakeR2();
	const site = await generateAndPublish({ DB, SITES } as any, biz as any, {}); // template (no key)
	await afterSite({ DB } as any, C, biz as any, { slug: site.slug });
	return { env: { DB, SITES, OPENROUTER_API_KEY: "k" } as any, store: SITES.store, slug: site.slug };
}

/** Router call → `intent`; the edit call (heavy model) → `edit`. */
let intentNow: unknown; // what the agent calls; a test can switch it mid-conversation
function mockLLM(intent: unknown, edit: unknown) {
	intentNow = intent;
	const editCalls: any[] = [];
	globalThis.fetch = (async (_url: string, init: RequestInit) => {
		const body = JSON.parse(String(init.body));
		if (body.tools) return toolReply(intentNow);
		editCalls.push(body);
		return Response.json({ choices: [{ message: { content: typeof edit === "string" ? edit : JSON.stringify(edit) } }] });
	}) as any;
	return editCalls;
}

const run = async (env: any, text: string) => {
	const out: Outbound[] = [];
	const history: Message[] = [{ id: 1, contact: C, direction: "in", text, at: 1 }];
	const handled = await routed(env, text, history, async (m) => void out.push(m), { contact: C, charge: true });
	return { handled, texts: out.map((m) => ("text" in m ? m.text : "")) };
};

test("edit_site: republishes the same slug, keeps facts, saves a version; desfaz restores it", async () => {
	const { env, store, slug } = await setup();
	const before = store.get(`sites/${slug}/index.html`)!;
	const old = JSON.parse(store.get(`sites/${slug}/pages-home.json`)!);
	const edited = {
		theme: { personality: "moderno", primary: "#1d3a8a", accent: "#f7c518" },
		seo: { title: "Padaria Estrela" },
		sections: [
			{ __resolveType: "site/sections/Hero.tsx", variant: "minimal", title: "Pão quente o dia todo", phone: "(11) 0000-0000" }, // a fact it may not write
			{ __resolveType: "site/sections/LocationHours.tsx", variant: "map" },
		],
		changes: "Troquei a cor pra azul e tirei as avaliações.",
	};
	const calls = mockLLM({ action: "edit_site", feedback: "muda a cor pra azul e tira as avaliações" }, edited);
	const r = await run(env, "muda a cor pra azul e tira as avaliações");
	expect(r.handled).toBe(true);
	expect(r.texts[0]).toContain("Ajustando o site");
	expect(r.texts[1]).toContain(`Pronto, atualizei: https://${slug}.heroidobairro.com.br`);
	expect(r.texts[1]).toContain("Troquei a cor pra azul");
	expect(calls[0].messages[1].content).toContain("muda a cor pra azul");

	const after = store.get(`sites/${slug}/index.html`)!;
	expect(after).not.toBe(before);
	expect(after).toContain("Pão quente o dia todo");
	expect(after).toContain("#1d3a8a");
	expect(after).not.toContain("(11) 0000-0000");
	const page = JSON.parse(store.get(`sites/${slug}/pages-home.json`)!);
	expect(page.sections.some((s: any) => s.__resolveType.includes("Reviews"))).toBe(false);
	expect(page.sections.find((s: any) => s.__resolveType.includes("Hero")).phone).toBe(biz.phone);
	expect(page.seo.noIndexing).toBe(true);
	const versions = [...store.keys()].filter((k) => k.startsWith(`sites/${slug}/versions/`));
	expect(versions).toHaveLength(1);
	expect(JSON.parse(store.get(versions[0]!)!)).toEqual(old);

	mockLLM({ action: "undo_site" }, "{}");
	const u = await run(env, "desfaz");
	expect(u.texts[0]).toContain("Voltei como tava");
	expect(JSON.parse(store.get(`sites/${slug}/pages-home.json`)!)).toEqual(old);
	expect([...store.keys()].some((k) => k.startsWith(`sites/${slug}/versions/`))).toBe(false);
	expect((await run(env, "desfaz")).texts[0]).toContain("Não tem mudança pra desfazer");
});

test("edit_site: invalid JSON from the model keeps the site as it was, no version", async () => {
	const { env, store, slug } = await setup();
	const before = store.get(`sites/${slug}/index.html`)!;
	mockLLM({ action: "edit_site", feedback: "deixa mais moderno" }, "isso não é json");
	const r = await run(env, "deixa mais moderno");
	expect(r.handled).toBe(true);
	expect(r.texts[1]).toContain("o site continua como tava");
	expect(store.get(`sites/${slug}/index.html`)).toBe(before);
	expect([...store.keys()].some((k) => k.includes("/versions/"))).toBe(false);
});

test("edit_site without any site → asks for the location, no model edit", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	const calls = mockLLM({ action: "edit_site", feedback: "muda a cor" }, "{}");
	const r = await run({ DB, SITES: fakeR2(), OPENROUTER_API_KEY: "k" }, "muda a cor");
	expect(r.texts[0]).toContain("Ainda não fiz nenhum site");
	expect(calls).toHaveLength(0);
});

test("quota: 5 free edits (undo free), hint at 2 left, offer at 0, 'sim' spends 1 credit → 5 more and runs the edit", async () => {
	const { env, slug } = await setup();
	const edited = { theme: { primary: "#1d3a8a" }, sections: [{ __resolveType: "site/sections/Hero.tsx", title: "Pão quente" }], changes: "Mudei." };
	const calls = mockLLM({ action: "edit_site", feedback: "muda" }, edited);
	const texts: string[] = [];
	for (let i = 0; i < 5; i++) texts.push((await run(env, "muda o título")).texts[1]!);
	expect(texts[2]).toContain("ainda dá pra ajustar mais 2 vezes");
	expect(texts.filter((t) => t.includes("mais 2 vezes"))).toHaveLength(1);
	mockLLM({ action: "undo_site" }, "{}");
	expect((await run(env, "desfaz")).texts[0]).toContain("Voltei"); // undo doesn't count
	const later = mockLLM({ action: "edit_site", feedback: "muda" }, edited);
	const offer = await run(env, "tira as avaliações");
	expect(offer.texts).toEqual([expect.stringContaining("As edições inclusas desse site (*Padaria Estrela*) acabaram. Quer usar 1 crédito pra liberar mais 5?")]);
	expect(calls).toHaveLength(5);
	expect(later).toHaveLength(0);

	// "sim" with no credits → the packages (the agent reads it as yes to the offer)
	intentNow = { action: "unlock_edits" };
	const history = (t: string): Message[] => [
		{ id: 1, contact: C, direction: "in", text: "tira as avaliações", at: 1 },
		{ id: 2, contact: C, direction: "out", text: offer.texts[0]!, at: 2 },
		{ id: 3, contact: C, direction: "in", text: t, at: 3 },
	];
	const yes = async () => {
		const out: Outbound[] = [];
		await routed(env, "sim", history("sim"), async (m) => void out.push(m), { contact: C, charge: true });
		return out.map((m) => ("text" in m ? m.text : ""));
	};
	expect((await yes())[0]).toContain("sem créditos");
	await grant(env.DB, C, 1, "admin", "t");
	const after = await yes();
	expect(after[0]).toContain("Liberei mais 5 edições");
	expect(after[2]).toContain("Pronto, atualizei");
	expect(later.at(-1).messages[1].content).toContain("Pedido: tira as avaliações");
	expect(await balance(env.DB, C)).toBe(0);
	expect(await editsLeft(env.DB, slug)).toBe(4);
});

test("edit_site: the model changed nothing (missing data) → asks for it, no 'atualizei', no edit used, site untouched", async () => {
	const { env, store, slug } = await setup();
	const before = store.get(`sites/${slug}/index.html`)!;
	const page = JSON.parse(store.get(`sites/${slug}/pages-home.json`)!);
	mockLLM({ action: "edit_site", feedback: "põe o preço do pão" }, { ...page, changes: "Ainda não mudei nada porque faltam informações: qual é o preço do pão?" });
	const r = await run(env, "põe o preço do pão");
	expect(r.texts[1]).not.toContain("atualizei");
	expect(r.texts[1]).toContain("qual é o preço do pão?");
	expect(store.get(`sites/${slug}/index.html`)).toBe(before);
	expect(await editsLeft(env.DB, slug)).toBe(5);
});

test("edit_site from a menu photo: the photo goes with the ask, its prices stay (and stay for the next edit)", async () => {
	const { env, store, slug } = await setup();
	const photo = "[imagem: Cardápio em lousa: Pão francês R$ 0,90; Sonho de creme R$ 7,50.] coloca esses preços no site";
	const edited = {
		theme: { personality: "moderno", primary: "#1d3a8a", accent: "#f7c518" },
		sections: [
			{ __resolveType: "site/sections/Hero.tsx", variant: "minimal", title: "Padaria Estrela" },
			{ __resolveType: "site/sections/Services.tsx", variant: "menu", title: "Cardápio", items: [{ title: "Pão francês", price: "R$ 0,90" }, { title: "Sonho de creme", price: "R$ 7,50" }, { title: "Bolo", price: "R$ 99,00" }] },
		],
		changes: "Coloquei o cardápio com os preços.",
		mudou: true,
	};
	const calls = mockLLM({ action: "edit_site", feedback: "coloca esses preços no site" }, edited);
	const out: Outbound[] = [];
	const history: Message[] = [{ id: 1, contact: C, direction: "in", text: photo, at: 1 }];
	expect(await routed(env, photo, history, async (m) => void out.push(m), { contact: C, charge: true })).toBe(true);
	expect(calls[0].messages[1].content).toContain(`Foto que ele mandou: ${photo}`);
	const items = JSON.parse(store.get(`sites/${slug}/pages-home.json`)!).sections.find((s: any) => s.__resolveType.includes("Services")).items;
	expect(items.map((i: any) => i.price)).toEqual(["R$ 0,90", "R$ 7,50", undefined]); // R$ 99 is in no data: dropped
	expect(JSON.parse(store.get(`sites/${slug}/input.json`)!).info).toContain("R$ 0,90");
});

test("withPhoto: only a photo from the last few messages joins the ask", () => {
	const m = (direction: "in" | "out", text: string, id: number): Message => ({ id, contact: C, direction, text, at: id });
	const photo = "[imagem: cardápio, Pão R$ 1,00]";
	expect(withPhoto("sim", [m("in", photo, 1), m("out", "Quer que eu coloque no site?", 2), m("in", "sim", 3)])).toBe(`sim\nFoto que ele mandou: ${photo}`);
	expect(withPhoto("muda a cor", [m("in", photo, 1), m("out", "a", 2), m("in", "b", 3), m("out", "c", 4), m("in", "muda a cor", 5)])).toBe("muda a cor");
});
