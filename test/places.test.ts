import { afterEach, describe, expect, mock, test } from "bun:test";
import { pickPhoto, searchNearby } from "../src/places.ts";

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
