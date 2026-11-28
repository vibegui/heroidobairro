import { afterEach, expect, mock, test } from "bun:test";
import type { Message } from "../src/db.ts";
import { reply } from "../src/reply.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const env = { DB: {} as any, TYXTER_PHONE_NUMBER_ID: "cm_phone" };
const msg = (id: number, direction: "in" | "out", text: string): Message => ({ id, contact: "+55", direction, text, at: id });

test("reply: echoes without OPENROUTER_API_KEY", async () => {
	expect(await reply(env, "oi", [msg(1, "in", "oi")])).toBe("Recebi: oi");
});

test("reply: calls OpenRouter with the conversation as turns", async () => {
	let sent: any;
	let headers: Headers | undefined;
	globalThis.fetch = mock(async (url: any, init: any) => {
		expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
<<<<<<< Updated upstream
		headers = new Headers(init.headers);
		sent = JSON.parse(init.body);
		return Response.json({ choices: [{ message: { role: "assistant", content: "  Bora! Qual negócio?  " } }] });
	}) as any;

	const history = [msg(1, "out", "template de boas-vindas"), msg(2, "in", "oi"), msg(3, "out", "Oi!"), msg(4, "in", "quero ajudar"), msg(5, "in", "a padaria")];
	expect(await reply({ ...env, OPENROUTER_API_KEY: "sk-or-test" }, "a padaria", history)).toBe("Bora! Qual negócio?");
	expect(headers?.get("authorization")).toBe("Bearer sk-or-test");
	expect(sent.model).toBe("anthropic/claude-opus-5.5");
	expect(sent.messages[0].role).toBe("system");
=======
		sent = JSON.parse(init.body);
		return Response.json({ choices: [{ message: { content: "  Bora! Qual negócio?  " }, finish_reason: "stop" }] });
	}) as any;

	const history = [msg(1, "out", "template de boas-vindas"), msg(2, "in", "oi"), msg(3, "out", "Oi!"), msg(4, "in", "quero ajudar a padaria")];
	expect(await reply({ ...env, OPENROUTER_API_KEY: "sk-or-test" }, "quero ajudar a padaria", history)).toBe("Bora! Qual negócio?");
	expect(sent.model).toBe("anthropic/claude-opus-5.5");
>>>>>>> Stashed changes
	expect(sent.messages.slice(1)).toEqual([
		{ role: "user", content: "oi" },
		{ role: "assistant", content: "Oi!" },
		{ role: "user", content: "quero ajudar\na padaria" },
	]);
});

test("reply: OPENROUTER_MODEL overrides, HTTP errors throw", async () => {
	let model = "";
	globalThis.fetch = mock(async (_url: any, init: any) => {
		model = JSON.parse(init.body).model;
		return new Response("rate limited", { status: 429 });
	}) as any;
	const e = { ...env, OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "anthropic/claude-sonnet-5.5" };
	await expect(reply(e, "oi", [msg(1, "in", "oi")])).rejects.toThrow("openrouter 429");
	expect(model).toBe("anthropic/claude-sonnet-5.5");
});
