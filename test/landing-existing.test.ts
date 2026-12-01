import { afterEach, expect, test } from "bun:test";
import { encode as encodePng } from "fast-png";
import { grant } from "../src/credits.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { DID_YOU_MEAN } from "../src/make.ts";
import type { Outbound } from "../src/reply.ts";
import { routed } from "../src/router.ts";
import { fakeD1, fakeR2, toolReply } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990001";
const ASK = "Quero fazer a pagina da Equipe Filhos do Rento de Corrida, que fica na lagoa e no flamengo, no Rio de Janeiro";
const png = encodePng({ width: 8, height: 8, data: new Uint8Array(8 * 8 * 4).fill(200), channels: 4, depth: 8 });
const PROFILE = {
	username: "filhosdovento",
	fullName: "Equipe Filhos do Vento | Assessoria Esportiva",
	biography: "Assessoria esportiva · corrida na Lagoa e no Aterro do Flamengo",
	businessCategoryName: "Sports team",
	followersCount: 5200,
	private: false,
	profilePicUrlHD: "https://cdn.test/pic.png",
	latestPosts: [{ timestamp: "2026-11-20T10:00:00Z", displayUrl: "https://cdn.test/p.png", caption: "Treino de sábado na Lagoa" }],
};

/** OpenRouter: the router (json), the web lookup (json + web plugin), the generator (bad JSON → offline template); Apify; images. */
let named = "Equipe Filhos do Rento de Corrida"; // the name the agent passes to make_landing
function mock(existing: unknown) {
	named = "Equipe Filhos do Rento de Corrida";
	const calls = { lookups: 0, apify: 0 };
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const u = String(url);
		if (u.includes("api.apify.com")) {
			calls.apify++;
			return Response.json([PROFILE]);
		}
		if (u.startsWith("https://cdn.test/")) return new Response(png, { headers: { "content-type": "image/png" } });
		const body = JSON.parse(String(init?.body ?? "{}"));
		if (body.plugins?.some((p: { id: string }) => p.id === "web")) {
			calls.lookups++;
			return Response.json({ choices: [{ message: { content: JSON.stringify(existing) } }] });
		}
		if (body.tools) return toolReply({ action: "make_landing", query: named, feedback: ASK });
		return Response.json({ choices: [{ message: { content: "sem json" } }] });
	}) as any;
	return calls;
}

async function setup() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const r2 = fakeR2();
	await grant(DB, C, 3, "promo_builders_day", C);
	return { DB, SITES: r2, OPENROUTER_API_KEY: "k", APIFY_API_TOKEN: "a" } as any;
}

const run = async (env: any, text: string, history: Message[]) => {
	const out: Outbound[] = [];
	await routed(env, text, history, async (m) => void out.push(m), { contact: C, charge: true });
	return out.map((m) => ("text" in m ? m.text : ""));
};
const msg = (id: number, direction: "in" | "out", text: string): Message => ({ id, contact: C, direction, text, at: id });

test("a mistyped existing business: asks 'você quis dizer?', spends nothing; 'sim' makes it from the Instagram found", async () => {
	const env = await setup();
	const calls = mock({ exists: true, name: "Equipe Filhos do Vento | Assessoria Esportiva", instagram: "filhosdovento", same: false });
	const first = await run(env, ASK, [msg(1, "in", ASK)]);
	expect(first).toHaveLength(1);
	expect(first[0]).toStartWith(DID_YOU_MEAN);
	expect(first[0]).toContain("*Equipe Filhos do Vento*");
	expect(first[0]).toContain("instagram.com/filhosdovento");
	expect(calls.apify).toBe(0);

	named = "Equipe Filhos do Vento"; // "sim" to our suggestion: the agent passes the name we suggested
	const second = await run(env, "sim", [msg(1, "in", ASK), msg(2, "out", first[0]!), msg(3, "in", "sim")]);
	expect(calls.apify).toBe(1);
	expect(second[0]).toContain("Instagram @filhosdovento");
	expect(second.at(-1)).toContain("Equipe Filhos do Vento");
	expect(second.join("\n")).not.toContain("Rento");
	expect(second.at(-1)).toContain("*Equipe Filhos do Vento*"); // the name, not "| Assessoria Esportiva"
});

test("the exact name exists with an Instagram: the page reads it, no question", async () => {
	const env = await setup();
	const calls = mock({ exists: true, name: "Equipe Filhos do Rento de Corrida", instagram: "filhosdovento", same: true });
	const out = await run(env, ASK, [msg(1, "in", ASK)]);
	expect(out.some((t) => t.startsWith(DID_YOU_MEAN))).toBe(false);
	expect(calls.apify).toBe(1);
	expect(out.at(-1)).toContain("Fiz com o que tá no Instagram @filhosdovento");
});

test("nothing online (a party, a new project): the page as before; a failed lookup too", async () => {
	for (const existing of [{ exists: false, same: false }, "não é json"]) {
		const env = await setup();
		const calls = mock(existing);
		const out = await run(env, ASK, [msg(1, "in", ASK)]);
		expect(calls.lookups).toBe(1);
		expect(calls.apify).toBe(0);
		expect(out.at(-1)).toContain("tá no ar");
	}
});

test("right after we asked, a new name isn't looked up again (no loop)", async () => {
	const env = await setup();
	const calls = mock({ exists: true, name: "Outra Coisa", same: false });
	const asked = `${DID_YOU_MEAN} *Equipe Filhos do Vento*? Achei na internet com um nome parecido.`;
	const out = await run(env, "não, é Filhos do Rento mesmo", [msg(1, "in", ASK), msg(2, "out", asked), msg(3, "in", "não, é Filhos do Rento mesmo")]);
	expect(calls.lookups).toBe(0);
	expect(out.at(-1)).toContain("tá no ar");
});
