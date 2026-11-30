import { afterEach, describe, expect, mock, test } from "bun:test";
import { buildingOf, geocodeText, ghostLevel, namesMatch, pickPhoto, sameName, searchNearby } from "../src/places.ts";

const photo = (name: string, author: string) => ({ name, authorAttributions: [{ displayName: author }] });

describe("pickPhoto", () => {
	test("prefers the photo uploaded by the business itself", () => {
		const photos = [photo("p/1", "Maria Silva"), photo("p/2", "Elza Pontes Coiffeur"), photo("p/3", "João")];
		expect(pickPhoto(photos, "Elza Pontes Coiffeur")).toBe("p/2");
	});

	test("matches ignoring case and accents", () => {
		expect(pickPhoto([photo("p/1", "Ana"), photo("p/2", "padaria são joão")], "Padaria São João ")).toBe("p/2");
	});

	test("falls back to Google's first photo", () => {
		expect(pickPhoto([photo("p/1", "Ana"), photo("p/2", "Bia")], "Salão X")).toBe("p/1");
		expect(pickPhoto([{ name: "p/1" }], undefined)).toBe("p/1");
	});

	test("no photos, no photo", () => {
		expect(pickPhoto(undefined, "X")).toBeUndefined();
		expect(pickPhoto([], "X")).toBeUndefined();
	});
});

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

test("google places down → OpenStreetMap", async () => {
	const urls: string[] = [];
	globalThis.fetch = mock(async (url: any) => {
		const u = String(url);
		urls.push(u);
		if (u.includes("places.googleapis.com")) return new Response("quota", { status: 429 });
		return Response.json({ elements: [{ lat: -22.925, lon: -43.2311, tags: { name: "Padaria da Esquina", shop: "bakery" } }] });
	}) as any;
	const found = await searchNearby({ GOOGLE_PLACES_API_KEY: "k" }, -22.9249, -43.2311);
	expect(found.map((b) => b.name)).toEqual(["Padaria da Esquina"]);
	expect(urls[0]).toContain("places.googleapis.com");
	expect(urls.some((u) => u.includes("overpass"))).toBe(true);
});

test("geocodeText: CEP, address or neighbourhood → coordinates; businesses and chatter don't count", async () => {
	const queries: string[] = [];
	const answer: Record<string, object> = {
		"18111-160": { location: { latitude: -23.5366, longitude: -47.4417 }, types: ["postal_code"], formattedAddress: "R. Florêncio Vasques - Vila Vasques, Votorantim - SP, 18111-160, Brasil" },
		"ipanema": { location: { latitude: -22.98, longitude: -43.2 }, types: ["sublocality_level_1", "political"], formattedAddress: "Ipanema, Rio de Janeiro - RJ" },
		"o que é isso aqui": { location: { latitude: -22.9, longitude: -43.2 }, types: ["locality", "political"], formattedAddress: "Rio de Janeiro, RJ, Brasil" },
		"Botafogo, Rio": { location: { latitude: -22.95, longitude: -43.18 }, types: ["sublocality_level_1", "political"], formattedAddress: "Botafogo, Rio de Janeiro - RJ, Brasil" },
		"quero ajudar uma padaria": { location: { latitude: -22.91, longitude: -43.18 }, types: ["bakery", "establishment"] },
	};
	globalThis.fetch = mock(async (_url: any, init: any) => {
		const q = JSON.parse(init.body).textQuery;
		queries.push(q);
		return Response.json(answer[q] ? { places: [answer[q]] } : {});
	}) as any;
	const env = { GOOGLE_PLACES_API_KEY: "k" };
	expect(await geocodeText(env, "18111160")).toEqual({ latitude: -23.5366, longitude: -47.4417, address: "R. Florêncio Vasques - Vila Vasques, Votorantim - SP, 18111-160" });
	expect(await geocodeText(env, "meu cep é 18.111-160")).toEqual({ latitude: -23.5366, longitude: -47.4417, address: "R. Florêncio Vasques - Vila Vasques, Votorantim - SP, 18111-160" });
	expect(await geocodeText(env, "moro em ipanema")).toEqual({ latitude: -22.98, longitude: -43.2, address: "Ipanema, Rio de Janeiro - RJ" });
	expect(await geocodeText(env, "quero ajudar uma padaria")).toBeUndefined(); // a bakery, not a place
	expect(await geocodeText(env, "o que é isso aqui?")).toBeUndefined(); // Google's guess shares no word with the text
	expect(await geocodeText(env, "oi, tô em Botafogo, Rio")).toEqual({ latitude: -22.95, longitude: -43.18, address: "Botafogo, Rio de Janeiro - RJ" });
	expect(await geocodeText(env, "oi tudo bem")).toBeUndefined(); // only a greeting: not even searched
	expect(await geocodeText(env, "3")).toBeUndefined(); // too short to search
	expect(queries).toEqual(["18111-160", "18111-160", "ipanema", "quero ajudar uma padaria", "o que é isso aqui", "Botafogo, Rio"]);
	expect(await geocodeText({}, "18111160")).toBeUndefined(); // no key
});

test("namesMatch: a distinctive word of the name asked; kind words don't count", () => {
	expect(namesMatch("Gajos d'Ouro", "Gajos d'Ouro")).toBe(true);
	expect(namesMatch("Bar do Mineiro", "Bar do Mineiro Santa Teresa")).toBe(true);
	expect(namesMatch("padaria do zé", "Padaria do Zé")).toBe(true);
	expect(namesMatch("Padaria Zxqwerty do Seu Ondulino", "Requint Padaria & Confeitaria")).toBe(false);
	expect(namesMatch("Padaria do Zé", "Padaria Império")).toBe(false);
	expect(namesMatch("a padaria", "Padaria Império")).toBe(true); // nothing distinctive asked: Google decides
});

test("searchNearby: a listing pinned to the very point searched (0 m, no address of its own) is left out", async () => {
	globalThis.fetch = mock(async (url: any) => {
		if (String(url).endsWith("places:searchNearby"))
			return Response.json({
				places: [
					{ displayName: { text: "Fantasma" }, location: { latitude: -22.95, longitude: -43.18 } },
					{ displayName: { text: "Padaria Real" }, location: { latitude: -22.951, longitude: -43.18 }, nationalPhoneNumber: "(21) 2222-0000" },
				],
			});
		return Response.json({});
	}) as any;
	expect((await searchNearby({ GOOGLE_PLACES_API_KEY: "k" }, -22.95, -43.18)).map((b) => b.name)).toEqual(["Padaria Real"]);
});

test("ghostLevel: a review saying it closed or no sign of life → out; old reviews or no phone → last", () => {
	const now = Date.parse("2026-11-28T00:00:00Z");
	const phone = "(21) 2222-0000";
	const review = (publishTime: string, text = "bom") => ({ publishTime, rating: 5, text: { text } });
	const recent = review("2026-10-01T00:00:00Z");
	expect(ghostLevel({ nationalPhoneNumber: phone, reviews: [recent] }, now)).toBe(0);
	expect(ghostLevel({ nationalPhoneNumber: phone, reviews: [recent, review("2026-09-01T00:00:00Z", "O salão fechou as portas, uma pena")] }, now)).toBe(2);
	expect(ghostLevel({ nationalPhoneNumber: phone, reviews: [review("2026-09-01T00:00:00Z", "Não existe mais nesse endereço")] }, now)).toBe(2);
	expect(ghostLevel({ nationalPhoneNumber: phone, reviews: [review("2026-09-01T00:00:00Z", "Estava fechado no domingo, voltei na segunda")] }, now)).toBe(0);
	expect(ghostLevel({}, now)).toBe(2); // no reviews, photos or phone
	expect(ghostLevel({ nationalPhoneNumber: phone, reviews: [review("2023-01-10T00:00:00Z"), review("2024-06-01T00:00:00Z")] }, now)).toBe(1);
	expect(ghostLevel({ userRatingCount: 7, reviews: [review("2026-10-01T00:00:00Z", "Comida do chef, só para convidados")] }, now)).toBe(1); // no phone: someone's home
});

test("searchNearby: a closed one is left out, a doubtful one goes after the live ones", async () => {
	const at = (text: string, days: number) => [{ publishTime: new Date(Date.now() - days * 86400_000).toISOString(), rating: 4, text: { text } }];
	globalThis.fetch = mock(async (url: any) => {
		if (String(url).endsWith("places:searchNearby"))
			return Response.json({
				places: [
					{ displayName: { text: "Salão Fechado" }, location: { latitude: -22.9501, longitude: -43.18 }, reviews: at("fechou definitivamente", 60), userRatingCount: 9, nationalPhoneNumber: "1" },
					{ displayName: { text: "Faz Tempo" }, location: { latitude: -22.9502, longitude: -43.18 }, reviews: at("ótimo", 1000), userRatingCount: 40, nationalPhoneNumber: "2" },
					{ displayName: { text: "Padaria Viva" }, location: { latitude: -22.952, longitude: -43.18 }, reviews: at("ótimo", 30), userRatingCount: 25, nationalPhoneNumber: "3" },
				],
			});
		return Response.json({});
	}) as any;
	expect((await searchNearby({ GOOGLE_PLACES_API_KEY: "k" }, -22.95, -43.18)).map((b) => b.name)).toEqual(["Padaria Viva", "Faz Tempo"]);
});

test("buildingOf: street + number, whatever comes around it", () => {
	expect(buildingOf("Galeria Vitrine de Ipanema - R. Visc. de Pirajá, 580 - Lj 319 - Ipanema, Rio de Janeiro")).toBe("visc de piraja 580");
	expect(buildingOf("Galeria Vitrine de Ipanema, R. Visc. de Pirajá, 580 - Loja 221 - Ipanema")).toBe("visc de piraja 580");
	expect(buildingOf("Primeiro piso, R. Visc. de Pirajá, 580 - Ipanema, Rio de Janeiro")).toBe("visc de piraja 580");
	expect(buildingOf("R. Visc. de Pirajá 547, galeria Ipanema, 2000 - Lj 107")).toBe("visc de piraja 547");
	expect(buildingOf("Rua 7 de Setembro, 10 - Centro")).toBe("7 de setembro 10");
	expect(buildingOf("Av. Ataulfo de Paiva, 375 - Loja A - Leblon")).toBe("ataulfo de paiva 375");
	expect(buildingOf("Rio Bread - Leblon")).toBeUndefined();
	expect(buildingOf(undefined)).toBeUndefined();
});

test("searchNearby: the loved ones without a site first (reviews × rating, less the farther), one per building", async () => {
	const recent = [{ publishTime: new Date(Date.now() - 30 * 86400_000).toISOString(), rating: 5, text: { text: "ótimo" } }];
	const place = (name: string, lat: number, address: string, extra = {}) => ({
		displayName: { text: name }, location: { latitude: lat, longitude: -43.18 }, shortFormattedAddress: address,
		nationalPhoneNumber: "(21) 2222-0000", reviews: recent, photos: [{ name: `places/${name}/photos/1` }], ...extra,
	});
	globalThis.fetch = mock(async (url: any) => {
		const u = String(url);
		if (u.endsWith("places:searchNearby"))
			return Response.json({
				places: [
					place("Loja da Galeria", -22.9501, "Galeria X - R. Visc. de Pirajá, 580 - Lj 1", { userRatingCount: 8, rating: 4.5 }),
					place("Salão da Galeria", -22.9501, "Galeria X, R. Visc. de Pirajá, 580 - Lj 2", { userRatingCount: 22, rating: 4.7 }),
					place("Outra da Galeria", -22.9502, "R. Visc. de Pirajá, 580 - Lj 3", { userRatingCount: 300, rating: 4.9, websiteUri: "https://x" }),
					place("Padaria Famosa", -22.957, "R. Visc. de Pirajá, 325 - Ipanema", { userRatingCount: 3000, rating: 4.2 }),
					place("Barbearia", -22.9508, "R. Barão da Torre, 521 - Ipanema", { userRatingCount: 60, rating: 4.8 }),
				],
			});
		if (u.includes("/media?")) return Response.json({ photoUri: `https://lh3.googleusercontent.com/${u.split("/")[5]}` });
		return Response.json({});
	}) as any;
	expect((await searchNearby({ GOOGLE_PLACES_API_KEY: "k" }, -22.95, -43.18)).map((b) => b.name)).toEqual(["Padaria Famosa", "Barbearia", "Salão da Galeria"]);
});

test("searchNearby: one popularity search per group of trades; a place in two groups once, a group down doesn't matter", async () => {
	const bodies: any[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("places:searchNearby")) {
			const body = JSON.parse(init.body);
			bodies.push(body);
			if (body.includedTypes.includes("laundry")) return new Response("boom", { status: 500 });
			const cafe = { id: "cafe", displayName: { text: "Café da Esquina" }, location: { latitude: -22.951, longitude: -43.18 }, nationalPhoneNumber: "1", userRatingCount: 50, rating: 4.5 };
			const salon = { id: `salon-${bodies.length}`, displayName: { text: `Salão ${bodies.length}` }, location: { latitude: -22.952, longitude: -43.18 }, nationalPhoneNumber: "2", userRatingCount: 5, rating: 5 };
			return Response.json({ places: body.includedTypes.includes("bakery") ? [cafe, salon] : body.includedTypes.includes("cafe") ? [cafe] : [] });
		}
		return Response.json({});
	}) as any;
	const found = await searchNearby({ GOOGLE_PLACES_API_KEY: "k" }, -22.95, -43.18);
	expect(bodies.length).toBe(3);
	expect(bodies.every((b) => b.rankPreference === "POPULARITY")).toBe(true);
	expect(found.map((b) => b.name)).toEqual(["Café da Esquina", expect.stringMatching(/^Salão/)]);
});

test("searchNearby: chains, associations and churches out; < 20 reviews only as fillers", async () => {
	const near = (name: string, reviews: number, extra: object = {}) => ({ displayName: { text: name }, location: { latitude: -22.9505, longitude: -43.18 }, userRatingCount: reviews, rating: 4.5, nationalPhoneNumber: "1", websiteUri: "https://x.com.br", reviews: [{ publishTime: new Date().toISOString(), rating: 5, text: { text: "bom" } }], ...extra });
	globalThis.fetch = mock(async (url: any) => {
		if (String(url).endsWith("places:searchNearby"))
			return Response.json({
				places: [
					near("Vans Outlet", 900),
					near("Instituto Chão", 300),
					near("Paróquia São José", 200, { types: ["church"] }),
					near("McDonald's", 2000),
					near("Espaço Festa Feliz", 4, { shortFormattedAddress: "R. B, 2" }),
					near("Padaria do Zé", 150, { shortFormattedAddress: "R. C, 3" }),
				],
			});
		return Response.json({});
	}) as any;
	expect((await searchNearby({ GOOGLE_PLACES_API_KEY: "k" }, -22.95, -43.18)).map((b) => b.name)).toEqual(["Padaria do Zé", "Espaço Festa Feliz"]);
});

test("sameName: exact distinctive words, both ways", () => {
	expect(sameName("mercado imperial", "Mercado Imperial do Cosme Velho")).toBe(false);
	expect(sameName("Mais1 Café", "Mais1 Café")).toBe(true);
	expect(sameName("padaria do zé", "Padaria do Zé")).toBe(true);
	expect(sameName("padaria", "Padaria Império")).toBe(false);
});
