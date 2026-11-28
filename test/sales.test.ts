import { afterEach, expect, test } from "bun:test";
import { ensureSchema } from "../src/db.ts";
import { saveNearby } from "../src/pick.ts";
import { afterSite, facts, kitPrompt, latestDeal, parseCommand, salesCommand, suggestedPrice, transition } from "../src/sales.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
const padaria = { name: "Padaria Estrela", category: "Padaria", rating: 4.6, reviews: 212, distanceM: 100 };

async function env(extra: Record<string, unknown> = {}) {
	const DB = fakeD1();
	await ensureSchema(DB);
	return { DB, ...extra } as any;
}

/** OpenRouter mock: answers `content`, records the prompts. */
function mockLLM(content: string) {
	const prompts: string[] = [];
	globalThis.fetch = (async (_url: string, init: RequestInit) => {
		prompts.push(JSON.parse(String(init.body)).messages.map((m: any) => m.content).join("\n"));
		return Response.json({ choices: [{ message: { content } }] });
	}) as any;
	return prompts;
}

test("parseCommand", () => {
	expect(parseCommand("Kit")).toEqual({ kind: "kit" });
	expect(parseCommand("como vendo?")).toEqual({ kind: "kit" });
	expect(parseCommand("Ele disse: já tenho Instagram")).toEqual({ kind: "said", text: "já tenho Instagram" });
	expect(parseCommand("o dono disse que não tem dinheiro")).toEqual({ kind: "said", text: "que não tem dinheiro" });
	expect(parseCommand("fechei 300")).toEqual({ kind: "closed", price: 300 });
	expect(parseCommand("Fechei por R$ 450,00")).toEqual({ kind: "closed", price: 450 });
	expect(parseCommand("fechei!")).toEqual({ kind: "closed", price: undefined });
	expect(parseCommand("perdi")).toEqual({ kind: "lost" });
	expect(parseCommand("2")).toBeUndefined();
	expect(parseCommand("kit kat é bom")).toBeUndefined();
	expect(parseCommand("ele disse")).toBeUndefined();
});

test("transition: closed is final except a new close", () => {
	expect(transition("site_pronto", "abordado")).toBe("abordado");
	expect(transition("objecao", "perdido")).toBe("perdido");
	expect(transition("perdido", "fechado")).toBe("fechado");
	expect(transition("fechado", "objecao")).toBe("fechado");
	expect(transition("fechado", "perdido")).toBe("fechado");
});

test("price: R$100–1000, by reviews; existing own site halves it", () => {
	expect(suggestedPrice({ name: "x" })).toBe(150);
	expect(suggestedPrice(padaria)).toBe(500);
	expect(suggestedPrice({ name: "x", reviews: 2000, website: "https://x.com.br" })).toBe(400);
	expect(suggestedPrice({ name: "x", reviews: 2000, website: "https://instagram.com/x" })).toBe(800);
});

test("kit prompt carries the real facts and nothing it doesn't know", () => {
	const p = kitPrompt({ name: "Salão da Bia", reviews: 37, rating: 4.9 }, "https://salao-da-bia.heroidobairro.com.br");
	expect(p).toContain("nota 4.9 com 37 avaliações");
	expect(p).toContain("Site próprio: NÃO TEM");
	expect(p).toContain("https://salao-da-bia.heroidobairro.com.br");
	expect(p).not.toContain("Telefone"); // unknown → not mentioned
	expect(p).not.toContain("Horário");
	// every number in the facts block comes from the input
	const nums = facts({ name: "Salão da Bia", reviews: 37, rating: 4.9 }).join(" ").match(/\d+(?:\.\d+)?/g);
	expect(nums).toEqual(["4.9", "37"]);
	expect(facts({ name: "Sem dados" })).toContain("Google: sem nota/avaliações conhecidas");
});

test("site → deal → kit → objection → closed, over WhatsApp commands", async () => {
	const e = await env({ OPENROUTER_API_KEY: "k" });
	expect(await salesCommand(e, C, "kit")).toContain("localização"); // no deal yet

	expect(await afterSite(e, C, padaria, { slug: "padaria-estrela" })).toMatchObject({ slug: "padaria-estrela", price: 500 });
	expect((await latestDeal(e.DB, C))?.status).toBe("site_pronto");

	const prompts = mockLLM("*Abordagem* …");
	expect(await salesCommand(e, C, "como vendo")).toBe("*Abordagem* …");
	expect(prompts[0]).toContain("nota 4.6 com 212 avaliações");

	mockLLM(`{"kind":"objecao","objection":"já tenho Instagram","message":"O Insta mostra foto; o site te põe no Google."}`);
	const answer = await salesCommand(e, C, "ele disse: já tenho instagram");
	expect(answer).toContain("O Insta mostra foto");
	expect((await latestDeal(e.DB, C))?.status).toBe("objecao");

	const closed = await salesCommand(e, C, "fechei 350");
	expect(closed).toContain("R$ 350");
	expect(closed).toContain("Checklist de entrega");
	const d = await latestDeal(e.DB, C);
	expect([d?.status, d?.price]).toEqual(["fechado", 350]);

	mockLLM(`{"kind":"nao","message":"Tranquilo!"}`);
	await salesCommand(e, C, "ele disse: desisti");
	expect((await latestDeal(e.DB, C))?.status).toBe("fechado"); // closed stays closed
});

test("bad model JSON → safe fallback; perdi → next business from the list", async () => {
	const e = await env({ OPENROUTER_API_KEY: "k" });
	await afterSite(e, C, padaria, { slug: "padaria-estrela" });
	mockLLM("não sei");
	expect(await salesCommand(e, C, "o dono disse talvez")).toContain("Responde assim");

	await saveNearby(e.DB, C, [padaria, { name: "Barbearia do Zé", category: "Barbearia", distanceM: 200 }]);
	const lost = await salesCommand(e, C, "perdi");
	expect(lost).toContain("Barbearia do Zé");
	expect((await latestDeal(e.DB, C))?.status).toBe("perdido");
});

test("no key: template kit, facts only", async () => {
	const e = await env();
	await afterSite(e, C, padaria, { slug: "padaria-estrela" });
	const kit = (await salesCommand(e, C, "kit")) ?? "";
	for (const part of ["Abordagem", "Preço", "Objeções", "Fechamento", "Follow-up"]) expect(kit).toContain(part);
	expect(kit).toContain("212");
	expect(kit).toContain("R$ 500");
});
