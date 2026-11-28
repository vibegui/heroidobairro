import { expect, test } from "bun:test";
import app from "../src/index.ts";
import { fakeD1 } from "./helpers.ts";

const env = { DB: {} as any, TYXTER_PHONE_NUMBER_ID: "cm_phone" };
const get = (url: string, e: object) => app.fetch(new Request(url), e as any, { waitUntil() {}, passThroughOnException() {} } as any);

test("dev playground: fails closed", async () => {
	expect((await get("http://localhost:8787/dev", env)).status).toBe(404); // no DEV_CHAT
	expect((await get("https://heroidobairro.com.br/dev", { ...env, DEV_CHAT: "1" })).status).toBe(404); // not local
	expect((await get("http://localhost:8787/dev", { ...env, DEV_CHAT: "1" })).status).toBe(200);
});

test("dev playground: replies with the whole conversation", async () => {
	const res = await app.fetch(
		new Request("http://localhost:8787/dev/reply", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ history: [{ direction: "in", text: "oi" }] }),
		}),
		{ ...env, DB: fakeD1(), DEV_CHAT: "1" } as any,
	);
	expect(await res.json()).toMatchObject({ messages: [{ text: "Recebi: oi" }], model: "eco (sem OPENROUTER_API_KEY)" });
});
