import { afterEach, describe, expect, mock, test } from "bun:test";
import { geocodeText, namesMatch, pickPhoto, searchNearby } from "../src/places.ts";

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
					{ displayName: { text: "Padaria Real" }, location: { latitude: -22.951, longitude: -43.18 } },
				],
			});
		return Response.json({});
	}) as any;
	expect((await searchNearby({ GOOGLE_PLACES_API_KEY: "k" }, -22.95, -43.18)).map((b) => b.name)).toEqual(["Padaria Real"]);
});
