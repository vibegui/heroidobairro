import { afterEach, expect, mock, test } from "bun:test";
import type { Message } from "../src/db.ts";
import { reply } from "../src/reply.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const env = { DB: {} as any, TYXTER_PHONE_NUMBER_ID: "cm_phone" };
const msg = (id: number, direction: "in" | "out", text: string): Message => ({ id, contact: "+55", direction, text, at: id });

test("reply: echoes without ANTHROPIC_API_KEY", async () => {
	expect(await reply(env, "oi", [msg(1, "in", "oi")])).toBe("Recebi: oi");
});

test("reply: calls Claude with the conversation as turns", async () => {
	let sent: any;
	globalThis.fetch = mock(async (url: any, init: any) => {
		expect(String(url)).toStartWith("https://api.anthropic.com/v1/messages");
		sent = JSON.parse(init.body);
		return Response.json({
			id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", stop_details: null,
			content: [{ type: "text", text: "  Bora! Qual negócio?  " }],
			usage: { input_tokens: 1, output_tokens: 1 },
		});
	}) as any;

	const history = [msg(1, "out", "template de boas-vindas"), msg(2, "in", "oi"), msg(3, "out", "Oi!"), msg(4, "in", "quero ajudar a padaria")];
	expect(await reply({ ...env, ANTHROPIC_API_KEY: "sk-test" }, "quero ajudar a padaria", history)).toBe("Bora! Qual negócio?");
	expect(sent.model).toBe("claude-opus-5-5");
	expect(sent.messages).toEqual([
		{ role: "user", content: "oi" },
		{ role: "assistant", content: "Oi!" },
		{ role: "user", content: "quero ajudar a padaria" },
	]);
});
