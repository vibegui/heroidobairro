import { afterEach, expect, mock, test } from "bun:test";
import type { Message } from "../src/db.ts";
import { card } from "../src/places.ts";
import { asText, coordinates, FOUND_BY_NAME, IS_IT, type Outbound, PICK_ONE, pickList, reply, SEARCHING_DONE, type Who } from "../src/reply.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const env = { DB: {} as any, TYXTER_PHONE_NUMBER_ID: "cm_phone" };
/** reply() with the sends collected. */
const run = async (e: Parameters<typeof reply>[0], text: string, history: Message[], who?: Who) => {
	const out: Outbound[] = [];
	await reply(e, text, history, async (m) => void out.push(m), who);
	return out;
};
const msg = (id: number, direction: "in" | "out", text: string): Message => ({ id, contact: "+55", direction, text, at: id });

test("reply: echoes without OPENROUTER_API_KEY", async () => {
	expect(await run(env, "oi", [msg(1, "in", "oi")])).toEqual([{ text: "Recebi: oi" }]);
});

test("reply: calls OpenRouter with the conversation as turns", async () => {
	let sent: any;
	let headers: Headers | undefined;
	globalThis.fetch = mock(async (url: any, init: any) => {
		expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
		headers = new Headers(init.headers);
		sent = JSON.parse(init.body);
		return Response.json({ choices: [{ message: { role: "assistant", content: "  Bora! Qual negócio?  " } }] });
	}) as any;

	const history = [msg(1, "out", "template de boas-vindas"), msg(2, "in", "oi"), msg(3, "out", "Oi!"), msg(4, "in", "quero ajudar"), msg(5, "in", "a padaria")];
	expect(await run({ ...env, OPENROUTER_API_KEY: "sk-or-test" }, "a padaria", history)).toEqual([{ text: "Bora! Qual negócio?" }]);
	expect(headers?.get("authorization")).toBe("Bearer sk-or-test");
	expect(sent.model).toBe("anthropic/claude-haiku-5.5"); // the chat runs on the fast model
	expect(sent.messages[0].role).toBe("system");
	expect(sent.messages.slice(1)).toEqual([
		{ role: "user", content: "oi" },
		{ role: "assistant", content: "Oi!" },
		{ role: "user", content: "quero ajudar\na padaria" },
	]);
});

test("reply: OPENROUTER_CHAT_MODEL overrides, HTTP errors throw", async () => {
	let model = "";
	globalThis.fetch = mock(async (_url: any, init: any) => {
		model = JSON.parse(init.body).model;
		return new Response("rate limited", { status: 429 });
	}) as any;
	const e = { ...env, OPENROUTER_API_KEY: "k", OPENROUTER_CHAT_MODEL: "anthropic/claude-sonnet-5.5" };
	await expect(run(e, "oi", [msg(1, "in", "oi")])).rejects.toThrow("openrouter 429");
	expect(model).toBe("anthropic/claude-sonnet-5.5");
});

test("reply: a location greets, then one card per business (photo + title + raio-x): 5 fetched, 3 shown, photos first", async () => {
	const loc = "[localização enviada: Tijuca, Rio de Janeiro · Rua X · -22.92490, -43.23110]";
	expect(coordinates(loc)).toEqual({ latitude: -22.9249, longitude: -43.2311 });
	expect(coordinates("oi")).toBeUndefined();

	const place = (i: number, extra: object = {}) => ({
		displayName: { text: `Negócio ${i}` },
		primaryTypeDisplayName: { text: "Padaria" },
		location: { latitude: -22.9249 + i * 0.001, longitude: -43.2311 },
		rating: 4.5,
		userRatingCount: 10 * i,
		photos: [{ name: `places/p${i}/photos/f${i}` }],
		...extra,
	});
	const media: string[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u === "https://places.googleapis.com/v1/places:searchNearby") {
			expect(new Headers(init.headers).get("x-goog-api-key")).toBe("g-key");
			// #1 has a website, so it ranks last and falls out of the 5; #3 has no photo, so it loses its spot.
			return Response.json({ places: [place(1, { websiteUri: "https://x" }), place(2), place(3, { photos: undefined }), place(4), place(5), place(6)] });
		}
		if (u.includes("/media?")) {
			media.push(u.split("/")[5]);
			return Response.json({ photoUri: `https://lh3.googleusercontent.com/${u.split("/")[5]}` });
		}
		return Response.json({});
	}) as any;

	const out = await run({ ...env, GOOGLE_PLACES_API_KEY: "g-key" }, loc, [msg(1, "in", loc)]);
	expect(media.sort()).toEqual(["p2", "p4", "p5", "p6"]); // photos for the top 5 (p3 has none)
	expect(out[0]).toEqual({ text: `Recebi: ${loc}` }); // echo greeting: no OPENROUTER_API_KEY
	expect(out[1]).toEqual({ text: SEARCHING_DONE });
	const cards = out.slice(2, -1);
	expect(cards.map((m) => ("image" in m ? m.image : ""))).toEqual([
		"https://lh3.googleusercontent.com/p2",
		"https://lh3.googleusercontent.com/p4",
		"https://lh3.googleusercontent.com/p5",
	]);
	expect(cards.map((m) => asText(m).split("\n")[0])).toEqual(["*1. Negócio 2* · 220 m", "*2. Negócio 4* · 450 m", "*3. Negócio 5* · 560 m"]);
	const first = asText(cards[0]);
	expect(first).toStartWith("*1. Negócio 2* · 220 m\nPadaria\n\n🎨 *Identidade visual*");
	expect(first).toContain("⭐ *Avaliações*\n- 4,5 (20 avaliações)");
	expect(first).toContain("👉 *Oportunidade*");
	expect(out.at(-1)).toEqual({
		list: {
			body: PICK_ONE,
			button: "Escolher negócio",
			rows: [
				{ id: "negocio:1", title: "1. Negócio 2", description: "Padaria · 220 m" },
				{ id: "negocio:2", title: "2. Negócio 4", description: "Padaria · 450 m" },
				{ id: "negocio:3", title: "3. Negócio 5", description: "Padaria · 560 m" },
			],
		},
	});
	expect(JSON.stringify(out)).not.toContain("g-key"); // the key never reaches WhatsApp
});

test("card: fits a WhatsApp caption by trimming the longest sections, never the opportunity", () => {
	const b = { name: "Padaria", category: "Padaria", distanceM: 120 };
	const long = (n: number) => Array.from({ length: n }, (_, k) => `- tópico ${k} ${"x".repeat(60)}`).join("\n");
	const raio = ["*1. Padaria*", `🎨 *Identidade visual*\n${long(3)}`, `🌐 *Site*\n${long(3)}`, `📸 *Instagram*\n${long(2)}`, `⭐ *Avaliações*\n${long(3)}`, "👉 *Oportunidade*\n- *Site*: falta um"].join("\n\n");
	expect(card(b, 0, raio, Infinity)).toBe(raio.replace("*1. Padaria*", "*1. Padaria* · 120 m\nPadaria"));
	const cut = card(b, 0, raio, 600);
	expect(cut.length).toBeLessThanOrEqual(600);
	expect(cut).toEndWith("👉 *Oportunidade*\n- *Site*: falta um");
	for (const h of ["🎨 *Identidade visual*\n- tópico 0", "🌐 *Site*\n- tópico 0", "📸 *Instagram*\n- tópico 0", "⭐ *Avaliações*\n- tópico 0"]) expect(cut).toContain(h);
});

test("card: the Google Maps link under the title, never cut", () => {
	const b = { name: "Padaria", category: "Padaria", distanceM: 120, mapsUrl: "https://maps.google.com/?cid=1&g_mp=Cilnb29n" };
	const raio = ["*1. Padaria*", `⭐ *Avaliações*\n${"- muito bom\n".repeat(40).trim()}`, "👉 *Oportunidade*\n- *Site*: falta um"].join("\n\n");
	expect(card(b, 0, raio, 300)).toStartWith("*1. Padaria* · 120 m\nPadaria\n🗺️ https://maps.google.com/?cid=1\n\n⭐");
	expect(card({ name: "Padaria" }, 0, raio, Infinity)).not.toContain("🗺️"); // nothing to link
});

test("pick list: 24-char titles cut with …, history text keeps the options", () => {
	const m = pickList([{ name: "Restaurante Quintal do Sabor da Tijuca", category: "Restaurante self-service", distanceM: 20 }]);
	expect(m).toEqual({
		list: { body: PICK_ONE, button: "Escolher negócio", rows: [{ id: "negocio:1", title: "1. Restaurante Quintal…", description: "Restaurante self-service · 20 m" }] },
	});
	expect(asText(m)).toBe(`${PICK_ONE}\n1. Restaurante Quintal…`);
});

test("reply: a typed CEP runs the same flow as a shared location", async () => {
	let greetingAsked = "";
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("places:searchText")) return Response.json({ places: [{ location: { latitude: -23.5366, longitude: -47.4417 }, types: ["postal_code"], formattedAddress: "R. Florêncio Vasques - Vila Vasques, Votorantim - SP, 18111-160, Brasil" }] });
		if (u.startsWith("https://nominatim")) return Response.json({ address: { suburb: "Vila Vasques", city: "Votorantim", state: "São Paulo", road: "Rua Florêncio Vasques" } });
		if (u.endsWith("places:searchNearby")) return Response.json({ places: [{ displayName: { text: "Padaria Vasques" }, location: { latitude: -23.537, longitude: -47.4417 }, nationalPhoneNumber: "(15) 3333-0000" }] });
		if (u.startsWith("https://openrouter.ai")) {
			const body = JSON.parse(init.body);
			if (!body.plugins && body.messages[0].content.startsWith("Você é o assistente")) greetingAsked = body.messages.at(-1).content;
			return Response.json({ choices: [{ message: { content: "Que legal, você está na Vila Vasques! Vou procurar 🔎" } }] });
		}
		return Response.json({});
	}) as any;
	const e = { ...env, OPENROUTER_API_KEY: "k", GOOGLE_PLACES_API_KEY: "g" };
	const out = await run(e, "18111160", [msg(1, "out", "Me manda sua localização"), msg(2, "in", "18111160")]);
	expect(greetingAsked).toBe("[localização digitada: R. Florêncio Vasques - Vila Vasques, Votorantim - SP, 18111-160 · -23.53660, -47.44170]");
	expect(out[1]).toEqual({ text: SEARCHING_DONE });
	expect(asText(out[2]).split("\n")[0]).toBe("*1. Padaria Vasques* · 40 m");

	// After a search, typed text isn't taken as a new place (only a CEP would be).
	let searched = false;
	globalThis.fetch = mock(async (url: any) => {
		if (String(url).includes("places.googleapis.com")) searched = true;
		return Response.json({ choices: [{ message: { content: "Show!" } }] });
	}) as any;
	await run(e, "a padaria", [msg(1, "in", "18111160"), msg(2, "out", SEARCHING_DONE), msg(3, "in", "a padaria")]);
	expect(searched).toBe(false);
});

test("reply: a business named in the chat is searched by name (Gui: \"procura você aí\")", async () => {
	let textQuery = "";
	let bias: any;
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("places:searchText")) {
			const body = JSON.parse(init.body);
			if (body.pageSize === 1) return Response.json({ places: [] }); // the typed-location geocode: not a place
			textQuery = body.textQuery;
			bias = body.locationBias;
			return Response.json({
				places: [
					{ displayName: { text: "Ipanema" }, types: ["neighborhood", "political"], location: { latitude: -22.98, longitude: -43.2 } },
					{
						displayName: { text: "Gajos d'Ouro" },
						types: ["restaurant", "food", "point_of_interest", "establishment"],
						primaryTypeDisplayName: { text: "Restaurante" },
						shortFormattedAddress: "R. Visconde de Pirajá, 100 - Ipanema",
						location: { latitude: -22.984, longitude: -43.2 },
						photos: [{ name: "places/g/photos/1" }],
					},
				],
			});
		}
		if (u.includes("/media?")) return Response.json({ photoUri: "https://lh3.googleusercontent.com/g" });
		if (u.startsWith("https://openrouter.ai")) {
			const body = JSON.parse(init.body);
			const main = !body.plugins && body.messages[0].content.startsWith("Você é o assistente");
			return Response.json({ choices: [{ message: { content: main ? "Deixa comigo! Vou procurar 🔎\n[buscar negócio: Gajos d'Ouro, Ipanema, Rio de Janeiro]" : "não é json" } }] });
		}
		return Response.json({});
	}) as any;
	const e = { ...env, OPENROUTER_API_KEY: "k", GOOGLE_PLACES_API_KEY: "g" };
	const history = [msg(1, "in", "quero ajudar o Gajos d'Ouro em Ipanema"), msg(2, "out", "Qual é o endereço?"), msg(3, "in", "Procura voce ai")];
	const out = await run(e, "Procura voce ai", history);

	expect(textQuery).toBe("Gajos d'Ouro, Ipanema, Rio de Janeiro");
	expect(bias).toBeUndefined(); // no location yet
	expect(out[0]).toEqual({ text: "Deixa comigo! Vou procurar 🔎" }); // the marker never reaches WhatsApp
	expect(out[1]).toEqual({ text: FOUND_BY_NAME });
	expect(out[2]).toMatchObject({ image: "https://lh3.googleusercontent.com/g" });
	expect(asText(out[2])).toStartWith("*1. Gajos d'Ouro*\nRestaurante\n📍 R. Visconde de Pirajá, 100 - Ipanema\n\n🎨");
	expect(out[3]).toEqual({
		list: { body: IS_IT, button: "Escolher negócio", rows: [{ id: "negocio:1", title: "1. Gajos d'Ouro", description: "Restaurante · R. Visconde de Pirajá, 100 - Ipanema" }] },
	});
	expect(out).toHaveLength(4);
	expect(JSON.stringify(out)).not.toContain("buscar negócio");
});

test("reply: by name near the shared location; nothing found goes back to the agent", async () => {
	let bias: any;
	let note = "";
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("places:searchText")) {
			bias = JSON.parse(init.body).locationBias;
			return Response.json({ places: [] });
		}
		if (u.startsWith("https://openrouter.ai")) {
			const last = JSON.parse(init.body).messages.at(-1).content as string;
			if (last.includes("[busca: nada")) {
				note = last;
				return Response.json({ choices: [{ message: { content: "Não achei com esse nome 😕 Como aparece no Google Maps?" } }] });
			}
			return Response.json({ choices: [{ message: { content: "Vou procurar!\n[buscar negócio: Padaria do Zé, Tijuca]" } }] });
		}
		return Response.json({});
	}) as any;
	const loc = "[localização enviada: Tijuca, Rio de Janeiro · Rua X · -22.92490, -43.23110]";
	const e = { ...env, OPENROUTER_API_KEY: "k", GOOGLE_PLACES_API_KEY: "g" };
	const out = await run(e, "a padaria do zé", [msg(1, "in", loc), msg(2, "out", SEARCHING_DONE), msg(3, "in", "a padaria do zé")]);
	expect(bias).toEqual({ circle: { center: { latitude: -22.9249, longitude: -43.2311 }, radius: 20000 } });
	expect(note).toEndWith('[busca: nada encontrado para "Padaria do Zé, Tijuca"]');
	expect(out).toEqual([{ text: "Vou procurar!" }, { text: "Não achei com esse nome 😕 Como aparece no Google Maps?" }]);
});

test("reply: a raio-x that isn't ready by the deadline goes out quick, so the cards and the list still arrive", async () => {
	// Gui, 28/11 15:31: "café na Visconde de Pirajá" → "Achei! Vou ver as oportunidades" and then nothing:
	// the model's turn + the raio-x ran past waitUntil's ~30s and the worker was cut.
	const cafe = { displayName: { text: "Café da Galeria" }, types: ["cafe"], primaryTypeDisplayName: { text: "Café" }, shortFormattedAddress: "R. Visconde de Pirajá, 580 - Ipanema", rating: 4.6, userRatingCount: 120, location: { latitude: -22.9841, longitude: -43.205 } };
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("places:searchText")) return Response.json({ places: [cafe] });
		if (u.startsWith("https://openrouter.ai")) {
			const body = JSON.parse(init.body);
			if (!body.plugins && body.messages[0].content.startsWith("Você é o assistente")) return Response.json({ choices: [{ message: { content: "Bora! ☕\n[buscar tipo: café]" } }] });
			return new Promise<Response>((r) => setTimeout(() => r(Response.json({ choices: [{ message: { content: "x" } }] })), 300)); // the raio-x's Instagram search / model: way past the deadline
		}
		return Response.json({});
	}) as any;
	const loc = "[localização enviada: Ipanema, Rio de Janeiro · R. Visconde de Pirajá · -22.98400, -43.20500]";
	const out: Outbound[] = [];
	const e = { ...env, OPENROUTER_API_KEY: "k", GOOGLE_PLACES_API_KEY: "g" };
	await reply(e, "um café?", [msg(1, "in", loc), msg(2, "out", SEARCHING_DONE), msg(3, "in", "um café?")], async (m) => void out.push(m), undefined, 50);
	expect(out.map((m) => asText(m).split("\n")[0])).toEqual(["Bora! ☕", FOUND_BY_NAME, "*1. Café da Galeria* · 10 m", IS_IT]);
	const raio = asText(out[2]);
	expect(raio).not.toContain("📸"); // nobody looked: no Instagram section, not "não encontrado" nor "não deu tempo"
	expect(raio).toContain("👉 *Oportunidade*\n- *Site*");
	expect(raio).toContain("4,6 (120 avaliações)");
});

test("reply: a kind of business in a place (\"padarias no Leblon\") is searched by type, ranked like nearby", async () => {
	let body: any;
	const bakery = (n: string, extra = {}) => ({ displayName: { text: n }, types: ["bakery"], primaryTypeDisplayName: { text: "Padaria" }, shortFormattedAddress: `${n} - Leblon`, nationalPhoneNumber: "(21) 2222-0000", ...extra });
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("places:searchText")) {
			const b = JSON.parse(init.body);
			if (b.pageSize === 1) return Response.json({ places: [] });
			body = b;
			return Response.json({ places: [bakery("Com Site", { websiteUri: "https://x" }), bakery("Rio Bread"), bakery("Na Glória", { shortFormattedAddress: "R. do Catete, 22 - Glória, Rio de Janeiro" }), bakery("Pão do Leblon")] });
		}
		if (u.startsWith("https://openrouter.ai")) {
			const main = !JSON.parse(init.body).plugins && JSON.parse(init.body).messages[0].content.startsWith("Você é o assistente");
			return Response.json({ choices: [{ message: { content: main ? "Bora!\n[buscar tipo: padaria, Leblon, Rio de Janeiro]" : "x" } }] });
		}
		return Response.json({});
	}) as any;
	const out = await run({ ...env, OPENROUTER_API_KEY: "k", GOOGLE_PLACES_API_KEY: "g" }, "procura padarias no Leblon", [msg(1, "in", "procura padarias no Leblon")]);
	expect(body.textQuery).toBe("padaria, Leblon, Rio de Janeiro");
	expect(out[0]).toEqual({ text: "Bora!" });
	// No name filter by type, but the place asked counts (Glória out); the one with a website goes last.
	expect(out.slice(2, -1).map((m) => asText(m).split("\n")[0])).toEqual(["*1. Rio Bread*", "*2. Pão do Leblon*", "*3. Com Site*"]);
	expect(out.at(-1)).toMatchObject({ list: { body: PICK_ONE } });
});

test("mapsLink: the landing's Google Maps link gives the coordinates", async () => {
	const { mapsLink } = await import("../src/reply.ts");
	expect(mapsLink("Quero começar pela PEK 170: https://www.google.com/maps/search/?api=1&query=-22.966313,-43.179031")).toEqual({ latitude: -22.966313, longitude: -43.179031 });
	expect(mapsLink("oi")).toBeUndefined();
});

test("reply: a newer location supersedes a search still running (one list, not two)", async () => {
	const { fakeD1 } = await import("./helpers.ts");
	const { ensureSchema } = await import("../src/db.ts");
	const DB = fakeD1();
	await ensureSchema(DB);
	const t0 = Date.now();
	globalThis.fetch = mock(async () => {
		const delay = Date.now() - t0 < 15 ? 150 : 10; // the first search (all its mirrors) is the slow one
		await new Promise((r) => setTimeout(r, delay));
		return Response.json({ elements: [{ lat: -22.925, lon: -43.2311, tags: { name: `Padaria ${delay}`, shop: "bakery" } }] });
	}) as any;
	const e = { DB, TYXTER_PHONE_NUMBER_ID: "p" };
	const who = { contact: "+5521999990000", charge: false };
	const a = "[localização enviada: Tijuca, Rio de Janeiro · Rua X · -22.92490, -43.23110]";
	const b = "[localização digitada: Rua Y, Tijuca · -22.92500, -43.23120]";
	const first = run(e, a, [msg(1, "in", a)], who);
	await new Promise((r) => setTimeout(r, 20));
	const [outA, outB] = await Promise.all([first, run(e, b, [msg(1, "in", a), msg(2, "in", b)], who)]);
	expect(outA).toEqual([]); // superseded before it sent anything
	expect(outB.filter((m) => "list" in m)).toHaveLength(1);
});
