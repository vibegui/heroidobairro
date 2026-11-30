import { afterEach, expect, test } from "bun:test";
import { fetchCaption } from "../src/tyxter.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});
const env = { TYXTER_API_KEY: "k", TYXTER_API_BASE_URL: "https://tyxter.test" };
const answer = (body: unknown) => {
	const urls: string[] = [];
	globalThis.fetch = (async (url: string) => {
		urls.push(String(url));
		return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
	}) as unknown as typeof fetch;
	return urls;
};

test("fetchCaption: the caption the webhook dropped, from the raw provider payload (30/nov photo)", async () => {
	const urls = answer({ id: "m1", payload: { type: "image", image: { id: "1", caption: " Faz um cartao de amor pra minha esposa Alexia " } } });
	expect(await fetchCaption(env, "m1")).toBe("Faz um cartao de amor pra minha esposa Alexia");
	expect(urls[0]).toBe("https://tyxter.test/v1/messages/m1");
});

test("fetchCaption: documents and audio by their type; none or blank is undefined", async () => {
	answer({ payload: { type: "document", document: { caption: "vira slide" } } });
	expect(await fetchCaption(env, "m2")).toBe("vira slide");
	answer({ payload: { type: "image", image: { id: "1" } } });
	expect(await fetchCaption(env, "m3")).toBeUndefined();
	answer({ payload: { type: "audio", audio: { caption: "  " } } });
	expect(await fetchCaption(env, "m4")).toBeUndefined();
	answer({});
	expect(await fetchCaption(env, "m5")).toBeUndefined();
});
