import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { loadNearby, saveNearby } from "../src/pick.ts";
import type { Outbound } from "../src/reply.ts";
import { IS_IT, PICK_ONE, reply } from "../src/reply.ts";
import { ROUTER_MODEL, routed } from "../src/router.ts";
import { afterSite } from "../src/sales.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
const found = [
	{ name: "Padaria Estrela", category: "Padaria", distanceM: 100, reviews: 212, rating: 4.6 },
	{ name: "Mais1 Café", category: "Cafeteria", distanceM: 150 },
];

async function setup() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const store = new Map<string, string>();
	const SITES = { head: async (k: string) => (store.has(k) ? {} : null), put: async (k: string, body: string) => void store.set(k, body) } as any;
	await saveNearby(DB, C, found as any);
	return { env: { DB, SITES, OPENROUTER_API_KEY: "k", TYXTER_PHONE_NUMBER_ID: "cm_phone" } as any, store };
}

/** OpenRouter mock: the router call (JSON mode) gets `intent`; every other model call gets `other`. */
function mockLLM(intent: unknown, other = "ok") {
	const routerCalls: any[] = [];
	globalThis.fetch = (async (_url: string, init: RequestInit) => {
		const body = JSON.parse(String(init.body));
		if (body.response_format) {
			routerCalls.push(body);
			if (intent instanceof Error) throw intent;
			return Response.json({ choices: [{ message: { content: typeof intent === "string" ? intent : JSON.stringify(intent) } }] });
		}
		return Response.json({ choices: [{ message: { content: other } }] });
	}) as any;
	return routerCalls;
}

const conv = (...texts: [string, string][]): Message[] => texts.map(([d, t], i) => ({ id: i + 1, contact: C, direction: d as "in" | "out", text: t, at: i }));
const run = async (env: any, text: string, history: Message[]) => {
	const out: Outbound[] = [];
	const handled = await routed(env, text, history, async (m) => void out.push(m), { contact: C, charge: true });
	return { handled, out, texts: out.map((m) => ("text" in m ? m.text : "")) };
};

test("make_site by name, messages after the list: generates the site (1 credit)", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	const calls = mockLLM({ action: "make_site", business_index: 2 }, "Bora!");
	const text = "fiz o da padaria, agora faz aquele café também";
	const r = await run(env, text, conv(["out", `${PICK_ONE}\n1. Padaria Estrela\n2. Mais1 Café`], ["in", "legal"], ["out", "Show!"], ["in", text]));
	expect(r.handled).toBe(true);
	expect(calls[0].model).toBe(ROUTER_MODEL);
	expect(calls[0].messages[1].content).toContain("2. Mais1 Café (Cafeteria)");
	expect(r.texts.some((t) => t.includes("*duas versões* do site de *Mais1 Café*"))).toBe(true);
	expect(store.has("sites/mais1-cafe/index.html") && store.has("sites/mais1-cafe-v2/index.html")).toBe(true);
	expect(await balance(env.DB, C)).toBe(2);
});

test("kit: \"como eu vendo isso pro dono?\" → the sales kit", async () => {
	const { env } = await setup();
	await afterSite(env, C, found[0], { slug: "padaria-estrela" });
	mockLLM({ action: "kit" }, "*Abordagem* KIT");
	const r = await run(env, "como eu vendo isso pro dono?", conv(["in", "como eu vendo isso pro dono?"]));
	expect(r).toMatchObject({ handled: true, texts: ["*Abordagem* KIT"] });
});

test("proposal: \"me manda a proposta\" → the proposal link", async () => {
	const { env } = await setup();
	await afterSite(env, C, found[0], { slug: "padaria-estrela" });
	mockLLM({ action: "proposal" }, "{}");
	const r = await run(env, "me manda a proposta", conv(["in", "me manda a proposta"]));
	expect(r.handled).toBe(true);
	expect(r.texts[0]).toContain("Montando a proposta pra *Padaria Estrela*");
	expect(r.texts[1]).toContain("https://padaria-estrela.heroidobairro.com.br/p/");
});

test("buy: \"compra 10 créditos pra mim\" → the Pix for package 10", async () => {
	const { env } = await setup();
	await env.DB.prepare(`INSERT INTO payments (id, contact, package, credits, amount, status, url, pix_code, at) VALUES ('p1', ?, '10', 5, 1000, 'pending', 'https://pay/p1', NULL, ?)`)
		.bind(C, Date.now())
		.run();
	mockLLM({ action: "buy", package: 10 });
	const r = await run(env, "compra 10 créditos pra mim", conv(["in", "compra 10 créditos pra mim"]));
	expect(r.handled).toBe(true);
	expect(r.texts[0]).toContain("*5 créditos por R$ 10*");
	expect(r.texts[0]).toContain("https://pay/p1");
});

test("fallbacks: router error, bad JSON, chat, no key, or a shortcut → false (the old flow answers)", async () => {
	const { env } = await setup();
	const h = conv(["in", "oi"]);
	mockLLM(new Error("timeout"));
	expect((await run(env, "oi", h)).handled).toBe(false);
	mockLLM("não sei");
	expect((await run(env, "oi", h)).handled).toBe(false);
	mockLLM({ action: "chat" });
	expect((await run(env, "oi", h)).handled).toBe(false);
	mockLLM({ action: "make_site", business_index: 9 }); // not on the list
	expect((await run(env, "faz o 9", h)).handled).toBe(false);
	const calls = mockLLM({ action: "kit" });
	for (const t of ["saldo", "comprar 10", "kit", "proposta", "[escolheu o negócio 1: 1. Padaria Estrela]", "22290-160"]) expect((await run(env, t, h)).handled).toBe(false);
	expect(calls).toHaveLength(0); // shortcuts never call the router
	expect((await run({ ...env, OPENROUTER_API_KEY: undefined }, "como eu vendo?", h)).handled).toBe(false);
});

// Production (Gui): list Florir + Mais1 Café → Florir picked by name (a one-item by-name list replaced the
// saved one) → "Faz o mais1 cafe" found nothing and the chat model said "já estou montando" while nothing ran.
const place = (name: string) => ({
	displayName: { text: name },
	types: ["cafe", "food", "point_of_interest", "establishment"],
	primaryTypeDisplayName: { text: "Cafeteria" },
	shortFormattedAddress: "R. A, 1 - Tijuca",
	location: { latitude: -22.92, longitude: -43.23 },
});
function mockAll(intent: unknown, places: string[]) {
	const queries: string[] = [];
	globalThis.fetch = (async (url: any, init: any) => {
		const u = String(url);
		const body = init?.body ? JSON.parse(String(init.body)) : {};
		if (u.endsWith("places:searchText")) {
			if (body.pageSize === 1) return Response.json({ places: [] });
			queries.push(body.textQuery);
			return Response.json({ places: places.map(place) });
		}
		if (u.startsWith("https://openrouter.ai")) {
			const content = body.response_format ? JSON.stringify(intent) : "ok";
			return Response.json({ choices: [{ message: { content } }] });
		}
		return Response.json({});
	}) as any;
	return queries;
}
const LOC = "[localização enviada: Tijuca, Rio de Janeiro · R. A · -22.92490, -43.23110]";

test("prod: a by-name search keeps the old list, so 'Faz o mais1 cafe' later still makes the site", async () => {
	const { env, store } = await setup();
	await saveNearby(env.DB, C, [{ name: "Florir", distanceM: 50 }, { name: "Mais1 Café", category: "Cafeteria", distanceM: 80 }] as any);
	await grant(env.DB, C, 3, "promo_builders_day", C);
	mockAll({ action: "search_name", query: "Florir" }, ["Florir"]);
	const e = { ...env, GOOGLE_PLACES_API_KEY: "g" };
	await run(e, "acha a florir pra mim", conv(["in", LOC], ["in", "acha a florir pra mim"]));
	expect((await loadNearby(env.DB, C)).map((b) => b.name)).toEqual(["Florir", "Mais1 Café"]); // merged, new first

	// "Faz o mais1 cafe": the shortcut (action + a listed name) picks it, no router, and the site is made.
	const calls = mockLLM({ action: "chat" }, "Bora!");
	const out: Outbound[] = [];
	await reply(e, "Faz o mais1 cafe", conv(["in", LOC], ["out", "Pronto! 🦸 *Florir* já tem site no ar"], ["in", "Faz o mais1 cafe"]), async (m) => void out.push(m), { contact: C, charge: true });
	expect(calls).toHaveLength(0);
	expect(out.some((m) => "text" in m && m.text.includes("*duas versões* do site de *Mais1 Café*"))).toBe(true);
	expect(store.has("sites/mais1-cafe/index.html") && store.has("sites/mais1-cafe-v2/index.html")).toBe(true);
});

test("prod: make_site for a business NOT on the list → searched by name near the location → the site, no list to tap", async () => {
	const { env, store } = await setup();
	await saveNearby(env.DB, C, [{ name: "Florir", distanceM: 50 }] as any);
	await grant(env.DB, C, 3, "promo_builders_day", C);
	const queries = mockAll({ action: "make_site", query: "Mais1 Café" }, ["Mais1 Café"]);
	const r = await run({ ...env, GOOGLE_PLACES_API_KEY: "g" }, "faz aquele café da esquina, o mais1", conv(["in", LOC], ["in", "faz aquele café da esquina, o mais1"]));
	expect(r.handled).toBe(true);
	expect(queries[0]).toBe("Mais1 Café"); // the proposal's rivals search waits for the choice
	expect(r.out.some((m) => "list" in m && m.list.rows[0]!.id.startsWith("negocio:"))).toBe(false); // straight to the site (the list is the versions')
	expect(r.texts.some((t) => t.includes("*duas versões* do site de *Mais1 Café*"))).toBe(true);
	expect(store.has("sites/mais1-cafe/index.html") && store.has("sites/mais1-cafe-v2/index.html")).toBe(true);
	expect((await loadNearby(env.DB, C)).map((b) => b.name)).toEqual(["Mais1 Café", "Florir"]);
});

test("prod: make_site with a fuzzy match ('mercado imperial' → 'Mercado Imperial do Cosme Velho') asks 'é esse?' first", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	mockAll({ action: "make_site", query: "mercado imperial" }, ["Mercado Imperial do Cosme Velho"]);
	const r = await run({ ...env, GOOGLE_PLACES_API_KEY: "g" }, "Queria montar algo pro mercado imperial", conv(["in", LOC], ["in", "Queria montar algo pro mercado imperial"]));
	expect(r.out.some((m) => "list" in m && m.list.body === IS_IT)).toBe(true);
	expect(r.texts.some((t) => t.includes("já tem site no ar"))).toBe(false);
	expect(store.has("sites/mercado-imperial-do-cosme-velho/index.html")).toBe(false);
});

test("honesty: the chat model only hears 'being generated' when a site really is", async () => {
	const { env } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	const prompts: string[] = [];
	globalThis.fetch = (async (url: any, init: any) => {
		if (String(url).startsWith("https://openrouter.ai")) prompts.push(JSON.parse(String(init.body)).messages.map((m: any) => m.content).join("\n"));
		return Response.json({ choices: [{ message: { content: "ok" } }] });
	}) as any;
	await reply(env, "2", conv(["out", `${PICK_ONE}\n1. Padaria Estrela\n2. Mais1 Café`], ["in", "2"]), async () => {}, { contact: C, charge: true });
	expect(prompts[0]).toContain("NUNCA diga \"já estou montando\"");
	expect(prompts.some((p) => p.includes("[sistema: o site de Mais1 Café está sendo gerado agora]"))).toBe(true);
	prompts.length = 0;
	await reply(env, "oi", conv(["in", "oi"]), async () => {}, { contact: C, charge: true });
	expect(prompts.some((p) => p.includes("Mais1 Café está sendo gerado"))).toBe(false);
});
