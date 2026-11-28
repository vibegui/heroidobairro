import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { loadNearby, pickedNumber, pointing, quotedPick, saveNearby, siteInput } from "../src/pick.ts";
import type { Business } from "../src/places.ts";
import { asText, IS_IT, type Outbound, PICK_ONE, PROPOSAL_NEXT, reply, siteReady, type Who } from "../src/reply.ts";
import { KIT_TIP } from "../src/sales.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const found: Business[] = [
	{ name: "Shell Helix Troca De Óleo", category: "Mecânica", distanceM: 100 },
	{
		name: "Cantinho da Angélica",
		category: "Restaurante",
		distanceM: 170,
		phone: "(21) 99999-0000",
		photoUrl: "https://lh3.googleusercontent.com/a",
		photos: ["https://lh3.googleusercontent.com/a"],
		openingHours: ["segunda-feira: 11:00–15:00"],
		reviewSamples: [
			{ rating: 5, text: " Comida caseira maravilhosa " },
			{ rating: 2, text: "Demorou" },
		],
	},
	{ name: "Bar", distanceM: 210 },
];

test("quotedPick: \"esse\" as a WhatsApp reply on a card is that card's tap", () => {
	const card = "*2. Cantinho da Angélica* · 170 m";
	for (const t of ["Esse", "esse aí", "Quero esse!", "faz essa", "👍", "esse mesmo"]) expect(quotedPick(t, card, found)).toBe("[escolheu o negócio 2: Cantinho da Angélica]");
	expect(pickedNumber(quotedPick("Esse", card, found)!, found, false)).toBe(2); // the tap path takes it
	// An older card: found by name on the saved list, not by its number.
	expect(quotedPick("esse", "*1. Cantinho da Angélica*", found)).toBe("[escolheu o negócio 2: Cantinho da Angélica]");
	for (const t of ["esse não", "me fala mais desse", "quanto custa?"]) expect(quotedPick(t, card, found)).toBeUndefined();
	expect(quotedPick("esse", "Achei uns negócios aqui perto 👇", found)).toBeUndefined(); // not a card
	expect(pointing("[escolheu o negócio 2: X]")).toBe(false);
});

test("pickedNumber: a tap always, a typed number or name only right after the list", () => {
	expect(pickedNumber("[escolheu o negócio 2: 2. Cantinho da Angélica]", found, false)).toBe(2);
	expect(pickedNumber("[escolheu o negócio 1: 1. Shell Helix Troca De…]", found, false)).toBe(1); // title cut at 24
	expect(pickedNumber("[escolheu o negócio 2: 2. Padaria do Zé]", found, false)).toBeUndefined(); // an older list
	expect(pickedNumber("[escolheu o negócio 9: 9. X]", found, true)).toBeUndefined();
	for (const t of ["2", "o 2", "quero o 2", "Número 2", "opção 2"]) expect(pickedNumber(t, found, true)).toBe(2);
	expect(pickedNumber("2", found, false)).toBeUndefined();
	expect(pickedNumber("4", found, true)).toBeUndefined();
	expect(pickedNumber("quero o cantinho da angelica", found, true)).toBe(2);
	expect(pickedNumber("Angélica", found, true)).toBe(2);
	expect(pickedNumber("o bar", found, true)).toBe(3);
	expect(pickedNumber("barato?", found, true)).toBeUndefined();
	expect(pickedNumber("me fala mais do segundo", found, true)).toBeUndefined();
});

test("siteInput: facts only, Google's hours, good review quotes", () => {
	expect(siteInput(found[1])).toMatchObject({
		name: "Cantinho da Angélica",
		phone: "(21) 99999-0000",
		hours: ["segunda-feira: 11:00–15:00"],
		quotes: [{ text: "Comida caseira maravilhosa" }],
	});
});

async function setup() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const store = new Map<string, string>();
	const SITES = {
		head: async (k: string) => (store.has(k) ? {} : null),
		put: async (k: string, body: string) => void store.set(k, body),
	} as any;
	return { env: { DB, SITES, TYXTER_PHONE_NUMBER_ID: "cm_phone" }, store };
}
const C = "+5521999990000";
const who: Who = { contact: C, charge: true };
const history = (pick: string): Message[] => [
	{ id: 1, contact: C, direction: "out", text: `${PICK_ONE}\n1. Shell\n2. Cantinho da Angélica`, at: 1 },
	{ id: 2, contact: C, direction: "in", text: pick, at: 2 },
];
const run = async (env: any, text: string, h: Message[], w?: Who) => {
	const out: Outbound[] = [];
	await reply(env, text, h, async (m) => void out.push(m), w);
	return out;
};

test("pick → confirm, generate the site (1 credit), send the link", async () => {
	const { env, store } = await setup();
	await saveNearby(env.DB, C, found);
	expect((await loadNearby(env.DB, C)).map((b) => b.name)).toEqual(found.map((b) => b.name));
	await grant(env.DB, C, 3, "promo_builders_day", C);

	const out = await run(env, "2", history("2"), who);
	expect(out).toEqual([
		{ text: "Recebi: 2" }, // the agent's confirmation (echo offline)
		{ text: `${siteReady("Cantinho da Angélica", "https://cantinho-da-angelica.heroidobairro.com.br")}\n\nUsou 1 crédito (saldo: 2).${PROPOSAL_NEXT}` },
		{ text: expect.stringMatching(/^\*Proposta pronta!\* 📄\nhttps:\/\/cantinho-da-angelica\.heroidobairro\.com\.br\/p\/[a-f0-9]{12}\n/) }, // on its own, no PDF without BROWSER
	]);
	expect((out[2] as { text: string }).text).toEndWith(KIT_TIP);
	expect(store.has("sites/cantinho-da-angelica/index.html")).toBe(true);
	expect([...store.keys()].some((k) => /^sites\/cantinho-da-angelica\/p\/[a-f0-9]{12}\.html$/.test(k))).toBe(true);
	expect(await balance(env.DB, C)).toBe(2);
});

test("pick without credits: packages, no site", async () => {
	const { env, store } = await setup();
	await saveNearby(env.DB, C, found);
	const tap = "[escolheu o negócio 2: 2. Cantinho da Angélica]";
	const out = await run(env, tap, history(tap), who);
	expect(out).toHaveLength(1);
	expect((out[0] as { text: string }).text).toContain("comprar 10");
	expect(store.size).toBe(0);
});

test("not a pick: the agent answers; a tap without a stored list asks for the location again", async () => {
	const { env } = await setup();
	expect(await run(env, "2", history("2"), who)).toEqual([{ text: "Recebi: 2" }]); // nothing stored: the agent
	const tap = "[escolheu o negócio 2: 2. Cantinho da Angélica]";
	expect((await run(env, tap, history(tap), who))[0]).toMatchObject({ text: expect.stringContaining("localização de novo") });
	await saveNearby(env.DB, C, found);
	expect(await run(env, "me fala mais do segundo", history("me fala mais do segundo"), who)).toEqual([{ text: "Recebi: me fala mais do segundo" }]);
});

test("playground: no charge, link to /s/<slug> on the local origin", async () => {
	const { env } = await setup();
	await saveNearby(env.DB, "dev", found);
	const out = await run(env, "1", history("1"), { contact: "dev", charge: false, origin: "http://localhost:8787" });
	expect(out[1]).toEqual({ text: siteReady("Shell Helix Troca De Óleo", "http://localhost:8787/s/shell-helix-troca-de-oleo") + PROPOSAL_NEXT });
	expect((out[2] as { text: string }).text).toContain("http://localhost:8787/s/shell-helix-troca-de-oleo/p/");
});

test("pickedNumber: one result (\"É esse?\"): a yes picks it, only right after it", () => {
	const one = [{ name: "Gajos d'Ouro" }] as any;
	for (const t of ["sim", "Sim!", "é esse", "isso mesmo", "esse mesmo", "pode ser"]) expect(pickedNumber(t, one, true)).toBe(1);
	expect(pickedNumber("sim", one, false)).toBeUndefined();
	expect(pickedNumber("não", one, true)).toBeUndefined();
	expect(pickedNumber("sim", [{ name: "A" }, { name: "B" }] as any, true)).toBeUndefined();
});

test("found by name → \"É esse?\" → \"sim\" makes the site", async () => {
	const { env, store } = await setup();
	await grant(env.DB, C, 3, "promo_builders_day", C);
	globalThis.fetch = (async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("places:searchText")) {
			if (JSON.parse(init.body).pageSize === 1) return Response.json({ places: [] }); // not a typed location
			return Response.json({ places: [{ displayName: { text: "Gajos d'Ouro" }, types: ["restaurant"], shortFormattedAddress: "R. Aníbal de Mendonça, 31 - Ipanema" }] });
		}
		if (u.startsWith("https://openrouter.ai")) return Response.json({ choices: [{ message: { content: "Vou procurar!\n[buscar negócio: Gajos d'Ouro, Ipanema]" } }] });
		return Response.json({});
	}) as any;
	const ask: Message = { id: 1, contact: C, direction: "in", text: "Procura voce ai", at: 1 };
	const out = await run({ ...env, OPENROUTER_API_KEY: "k", GOOGLE_PLACES_API_KEY: "g" }, ask.text, [ask], who);
	const list = out.at(-1)!;
	expect(list).toMatchObject({ list: { body: IS_IT } });
	expect((await loadNearby(env.DB, C)).map((b) => b.name)).toEqual(["Gajos d'Ouro"]);

	globalThis.fetch = realFetch;
	const h: Message[] = [ask, { id: 2, contact: C, direction: "out", text: asText(list), at: 2 }, { id: 3, contact: C, direction: "in", text: "sim", at: 3 }];
	const site = await run(env, "sim", h, who);
	expect(site.at(-2)).toEqual({ text: `${siteReady("Gajos d'Ouro", "https://gajos-d-ouro.heroidobairro.com.br")}\n\nUsou 1 crédito (saldo: 2).${PROPOSAL_NEXT}` });
	expect(site.at(-1)).toMatchObject({ text: expect.stringContaining("*Proposta pronta!*") });
	expect([...store.keys()].some((k) => k.endsWith("/index.html"))).toBe(true);
});

test("pickedNumber: 'faz o <nome> tb' picks from the last list even after other messages", async () => {
	const { pickedNumber } = await import("../src/pick.ts");
	const found = [{ name: "Florir | Café Bistrô" }, { name: "Mais1 Café" }] as any;
	expect(pickedNumber("Muito legal, faz o mais1 cafe tb", found, false)).toBe(2);
	expect(pickedNumber("o mais1 café é bom?", found, false)).toBeUndefined();
	expect(pickedNumber("2", found, false)).toBeUndefined();
});
