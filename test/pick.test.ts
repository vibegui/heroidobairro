import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { loadNearby, pickedNumber, saveNearby, siteInput } from "../src/pick.ts";
import type { Business } from "../src/places.ts";
import { asText, IS_IT, type Outbound, PICK_ONE, PROPOSAL_NEXT, reply, siteReady, type Who } from "../src/reply.ts";
import { CHOOSE, versionPicked } from "../src/choice.ts";
import { KIT_TIP, listDeals } from "../src/sales.ts";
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
		get: async (k: string) => (store.has(k) ? { text: async () => store.get(k)!, json: async () => JSON.parse(store.get(k)!), arrayBuffer: async () => new TextEncoder().encode(store.get(k)!).buffer } : null),
		delete: async (k: string | string[]) => void [k].flat().forEach((x) => store.delete(x)),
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

const S = "https://cantinho-da-angelica.heroidobairro.com.br";
const V2 = "https://cantinho-da-angelica-v2.heroidobairro.com.br";

test("pick → confirm, TWO versions in two directions (1 credit), their cards, then 1 ou 2?", async () => {
	const { env, store } = await setup();
	await saveNearby(env.DB, C, found);
	expect((await loadNearby(env.DB, C)).map((b) => b.name)).toEqual(found.map((b) => b.name));
	await grant(env.DB, C, 3, "promo_builders_day", C);

	const out = await run(env, "2", history("2"), who);
	expect(out).toHaveLength(5);
	const listText = asText(out[4]!); // before the matchers below (bun's toMatchObject writes the matchers into the object)
	expect(out[0]).toEqual({ text: "Recebi: 2" }); // the agent's confirmation (echo offline)
	expect(out[1]).toEqual({ text: expect.stringMatching(/^Fiz \*duas versões\* do site de \*Cantinho da Angélica\*.*Usou 1 crédito pelas duas \(saldo: 2\)\.$/s) });
	expect(out[2]).toEqual({ image: `${S}/og.jpg`, caption: expect.stringMatching(new RegExp(`^\\*Versão 1\\* · .+\\n${S}/home-1$`)) });
	expect(out[3]).toEqual({ image: `${V2}/og.jpg`, caption: expect.stringMatching(new RegExp(`^\\*Versão 2\\* · .+\\n${S}/home-2$`)) }); // one domain
	expect(out[4]).toMatchObject({ list: { body: expect.stringContaining(CHOOSE), rows: [{ id: "versao:1" }, { id: "versao:2" }] } });
	const dir = (slug: string) => JSON.parse(store.get(`sites/${slug}/pages-home.json`)!).theme.personality;
	expect(dir("cantinho-da-angelica")).not.toBe(dir("cantinho-da-angelica-v2")); // two different art directions
	expect(await balance(env.DB, C)).toBe(2);
	expect(await listDeals(env.DB, C)).toEqual([]); // no deal (no proposal) until they choose

	// "gostei mais da 2" right after the list: B becomes the site, B's keys are gone, then the deal + proposal.
	const b = store.get("sites/cantinho-da-angelica-v2/index.html")!;
	const h: Message[] = [...history("2"), { id: 3, contact: C, direction: "out", text: listText, at: 3 }, { id: 4, contact: C, direction: "in", text: "gostei mais da 2", at: 4 }];
	const chose = await run(env, "gostei mais da 2", h, who);
	expect(chose[0]).toEqual({ text: "Fechado, a *versão 2* virou o site de *Cantinho da Angélica* ✅" });
	expect(chose[1]).toEqual({ text: siteReady("Cantinho da Angélica", S) + PROPOSAL_NEXT });
	expect(chose[2]).toEqual({ text: expect.stringMatching(/^\*Proposta pronta!\* 📄\nhttps:\/\/cantinho-da-angelica\.heroidobairro\.com\.br\/p\/[a-f0-9]{12}\n/) }); // no PDF without BROWSER
	expect((chose[2] as { text: string }).text).toEndWith(KIT_TIP);
	expect(store.get("sites/cantinho-da-angelica/index.html")).toBe(b.replaceAll("cantinho-da-angelica-v2.", "cantinho-da-angelica."));
	expect([...store.keys()].some((k) => k.startsWith("sites/cantinho-da-angelica-v2/"))).toBe(false);
	expect((await listDeals(env.DB, C)).map((d) => d.slug)).toEqual(["cantinho-da-angelica"]);
	const row = (env.DB as any).raw.prepare("SELECT chosen, dir_a, dir_b, category FROM site_choices").get();
	expect(row).toMatchObject({ chosen: 2, category: "Restaurante" });
	expect(row.dir_a).not.toBe(row.dir_b);
	// Already chosen: "2" again is not a choice anymore.
	expect(await run(env, "2", [...h, { id: 5, contact: C, direction: "in", text: "2", at: 5 }], who)).toEqual([{ text: "Recebi: 2" }]);
});

test("versionPicked: a tap always, typed only right after the list or when it says versão", () => {
	expect(versionPicked("[escolheu a versão 2]", false)).toBe(2);
	for (const t of ["1", "a primeira", "gostei da 1", "fico com a um", "Primeira!"]) expect(versionPicked(t, true)).toBe(1);
	for (const t of ["2", "a segunda", "gostei mais da 2", "segundo"]) expect(versionPicked(t, true)).toBe(2);
	expect(versionPicked("2", false)).toBeUndefined();
	expect(versionPicked("a versão 2 tá linda", false)).toBe(2);
	expect(versionPicked("gostei das duas, a 1 e a 2", true)).toBeUndefined();
	expect(versionPicked("me explica a diferença", true)).toBeUndefined();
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
	const dev: Who = { contact: "dev", charge: false, origin: "http://localhost:8787" };
	const out = await run(env, "1", history("1"), dev);
	expect(out[2]).toMatchObject({ image: "http://localhost:8787/s/shell-helix-troca-de-oleo/og.jpg", caption: expect.stringContaining("http://localhost:8787/s/shell-helix-troca-de-oleo") });
	expect(out[3]).toMatchObject({ caption: expect.stringContaining("http://localhost:8787/s/shell-helix-troca-de-oleo-v2") });
	const chose = await run(env, "[escolheu a versão 1]", [], dev);
	expect(chose[1]).toEqual({ text: siteReady("Shell Helix Troca De Óleo", "http://localhost:8787/s/shell-helix-troca-de-oleo") + PROPOSAL_NEXT });
	expect((chose[2] as { text: string }).text).toContain("http://localhost:8787/s/shell-helix-troca-de-oleo/p/");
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
	expect(site.at(-1)).toMatchObject({ list: { rows: [{ id: "versao:1" }, { id: "versao:2" }] } });
	const chose = await run(env, "[escolheu a versão 1]", [], who);
	expect(chose.at(-2)).toEqual({ text: siteReady("Gajos d'Ouro", "https://gajos-d-ouro.heroidobairro.com.br") + PROPOSAL_NEXT });
	expect(chose.at(-1)).toMatchObject({ text: expect.stringContaining("*Proposta pronta!*") });
	expect([...store.keys()].some((k) => k.endsWith("/index.html"))).toBe(true);
});

test("pickedNumber: 'faz o <nome> tb' picks from the last list even after other messages", async () => {
	const { pickedNumber } = await import("../src/pick.ts");
	const found = [{ name: "Florir | Café Bistrô" }, { name: "Mais1 Café" }] as any;
	expect(pickedNumber("Muito legal, faz o mais1 cafe tb", found, false)).toBe(2);
	expect(pickedNumber("o mais1 café é bom?", found, false)).toBeUndefined();
	expect(pickedNumber("2", found, false)).toBeUndefined();
});
