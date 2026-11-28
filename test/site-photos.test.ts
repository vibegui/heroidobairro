import { afterEach, expect, mock, test } from "bun:test";
import { quotesOf, withSitePhotos } from "../src/pick.ts";
import { heroFirst, placeForSite, reviewsOf } from "../src/places.ts";
import Reviews from "../src/site/sections/Reviews.tsx";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const ph = (name: string, w: number, h: number, author = "Cliente") => ({ name, widthPx: w, heightPx: h, authorAttributions: [{ displayName: author }] });
const review = (rating: number, text: string, name = "Ana Souza") => ({
	rating,
	text: { text },
	relativePublishTimeDescription: "há 2 semanas",
	authorAttribution: { displayName: name, photoUri: "https://lh3.googleusercontent.com/a/x", uri: "https://www.google.com/maps/contrib/1" },
});

test("hero photo: the owner's landscape photo first, then the owner's, then any landscape", () => {
	const list = [ph("p/1", 600, 800), ph("p/2", 1200, 800), ph("p/3", 600, 900, "Pet Fun"), ph("p/4", 1600, 900, "Pet Fun")];
	expect(heroFirst(list, "Pet Fun").map((p) => p.name)).toEqual(["p/4", "p/1", "p/2", "p/3"]);
	expect(heroFirst(list.slice(0, 3), "Pet Fun")[0]!.name).toBe("p/3");
	expect(heroFirst(list.slice(0, 2), "Pet Fun")[0]!.name).toBe("p/2");
	expect(heroFirst([], "X")).toEqual([]);
});

test("reviews keep the public author data; only 4★+ become quotes", () => {
	const r = reviewsOf({ reviews: [review(5, "Ótimo!"), review(3, "Meh"), { rating: 5, text: { text: "Sem autor" }, authorAttribution: { photoUri: "//x" } }] });
	expect(r[0]).toEqual({ rating: 5, text: "Ótimo!", when: "há 2 semanas", author: "Ana Souza", authorPhoto: "https://lh3.googleusercontent.com/a/x", authorUri: "https://www.google.com/maps/contrib/1" });
	expect(r[2]!.authorPhoto).toBeUndefined(); // not https: dropped
	const q = quotesOf(r);
	expect(q.map((x) => x.text)).toEqual(["Ótimo!", "Sem autor"]);
	expect(q[0]).toMatchObject({ author: "Ana Souza", date: "há 2 semanas", rating: 5, photo: "https://lh3.googleusercontent.com/a/x" });
});

test("placeForSite: details by id, 10 photos max, banner at 1600 and the rest at 800", async () => {
	const urls: string[] = [];
	globalThis.fetch = mock(async (url: any) => {
		const u = String(url);
		urls.push(u);
		if (u.includes("/media?")) return Response.json({ photoUri: `https://lh3.googleusercontent.com/${u.match(/places\/abc\/photos\/(\w+)/)![1]}=w${u.match(/maxWidthPx=(\d+)/)![1]}` });
		return Response.json({
			id: "abc",
			displayName: { text: "Pet Fun" },
			photos: Array.from({ length: 12 }, (_, i) => ph(`places/abc/photos/p${i}`, i === 3 ? 1600 : 600, 900, i === 3 ? "Pet Fun" : "C")),
			reviews: [review(5, "Amo!")],
		});
	}) as any;
	const p = await placeForSite({ GOOGLE_PLACES_API_KEY: "k" }, { placeId: "abc", name: "Pet Fun" });
	expect(urls[0]).toStartWith("https://places.googleapis.com/v1/places/abc?");
	expect(p!.photos).toHaveLength(10);
	expect(p!.photos[0]).toBe("https://lh3.googleusercontent.com/p3=w1600");
	expect(p!.photos[1]).toBe("https://lh3.googleusercontent.com/p0=w800");
	expect(p!.reviewSamples[0]!.author).toBe("Ana Souza");
	expect(p!.photos.join(" ")).not.toContain("key=");
});

test("placeForSite without an id finds the place by name + address; a different name is no match", async () => {
	globalThis.fetch = mock(async (url: any, init: any) => {
		if (String(url).includes("searchText"))
			return Response.json({ places: [{ id: "zzz", displayName: { text: "Outro Lugar" }, photos: [ph("places/zzz/photos/a", 10, 10)] }] });
		return Response.json({ photoUri: "https://lh3.googleusercontent.com/a" });
	}) as any;
	expect(await placeForSite({ GOOGLE_PLACES_API_KEY: "k" }, { name: "Pet Fun", address: "Rua X, 1" })).toBeUndefined();
	expect(await placeForSite({}, { name: "Pet Fun" })).toBeUndefined(); // no key, no call
});

test("withSitePhotos keeps the card's data when Google fails", async () => {
	globalThis.fetch = mock(async () => new Response("down", { status: 500 })) as any;
	const b = { name: "Pet Fun", photos: ["https://a"], photoUrl: "https://a" };
	expect(await withSitePhotos({ GOOGLE_PLACES_API_KEY: "k" }, b)).toEqual(b);
});

test("Reviews renders avatar, name, accessible stars, time, clamp and the Google link", () => {
	const html = String(
		Reviews({
			rating: 4.8,
			reviews: 120,
			mapsUrl: "https://maps.google.com/?cid=1",
			quotes: [
				{ text: "x".repeat(300), author: "Ana Souza", date: "há 2 semanas", rating: 5, photo: "https://lh3.googleusercontent.com/a/x" },
				{ text: "Curto", author: "Bruno" },
			],
		}),
	);
	expect(html).toContain('aria-label="5 de 5 estrelas"');
	expect(html).toContain('loading="lazy"');
	expect(html).toContain("AS"); // initials under the photo
	expect(html).toContain("há 2 semanas");
	expect(html).toContain("ler mais");
	expect(html).toContain("ver no Google");
});
