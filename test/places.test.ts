import { describe, expect, test } from "bun:test";
import { pickPhoto } from "../src/places";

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
