import { afterEach, expect, test } from "bun:test";
import { ensureSchema } from "../src/db.ts";
import { buildProposal, copyPrompt, formatPhone, gainsOf, isProposalCommand, pickRivals, proposalCommand, renderProposal, sendProposal, templateCopy } from "../src/proposal.ts";
import type { Outbound } from "../src/reply.ts";
import { afterSite, latestDeal } from "../src/sales.ts";
import { normalizeTheme } from "../src/site/render.ts";
import { saveBrand } from "../src/brand.ts";
import { proposalPrep } from "../src/proposal.ts";
import type { SiteCheck } from "../src/sitecheck.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
const padaria = { name: "Padaria Estrela", category: "Padaria", address: "R. Tal, 10 - Tijuca", rating: 4.6, reviews: 212 };

async function env(extra: Record<string, unknown> = {}) {
	const DB = fakeD1();
	await ensureSchema(DB);
	const store = new Map<string, unknown>();
	const SITES = {
		get: async (k: string) => (store.has(k) ? { json: async () => JSON.parse(String(store.get(k))), body: store.get(k), httpEtag: '"1"' } : null),
		put: async (k: string, v: unknown) => void store.set(k, v),
	};
	return { e: { DB, SITES, ...extra } as any, store };
}

test("isProposalCommand", () => {
	for (const t of ["proposta", "Proposta!", "gera a proposta", "manda proposta em pdf", "pdf", "quero uma proposta"]) expect(isProposalCommand(t)).toBe(true);
	for (const t of ["proposta de casamento kkk", "kit", "qual a proposta do herói?", "2"]) expect(isProposalCommand(t)).toBe(false);
});

test("rivals: own site first, then most reviewed, max 3", () => {
	const r = pickRivals([
		{ name: "A", reviews: 900 },
		{ name: "B", reviews: 10, website: "https://b.com.br" },
		{ name: "C", reviews: 50, website: "https://instagram.com/c" },
		{ name: "D", reviews: 300, website: "https://d.com.br" },
	]);
	expect(r.map((x) => [x.name, x.site])).toEqual([["D", "own"], ["B", "own"], ["C", "social"]]);
});

test("template copy: claims only from the facts", () => {
	const withSite = templateCopy(padaria, [{ name: "Padaria Bela", site: "own" }]);
	expect(withSite.why[0]).toContain("Padaria Bela já tem site próprio");
	expect(withSite.why[1]).toContain("212 pessoas");
	expect(withSite.why).toHaveLength(3);
	const none = templateCopy({ name: "Salão" }, [{ name: "X", site: "none" }]);
	expect(none.why[0]).toContain("nenhum tem site próprio");
	expect(none.why.join(" ")).not.toMatch(/\d{2,}/); // no reviews known → no numbers
	expect(copyPrompt(padaria, [], 500)).toContain("nenhum encontrado");
});

test("gains follow the site's sections", () => {
	const g = gainsOf({ sections: [{ __resolveType: "site/sections/Reviews.tsx" }, { __resolveType: "site/sections/Cta.tsx" }, { __resolveType: "site/sections/Footer.tsx" }] });
	expect(g).toEqual(["Avaliações reais dos clientes em destaque", "Botão pra chamar no WhatsApp na hora", "Rápido no celular e pronto pro Google"]);
});

test("render: escapes, price, rivals table only when there are rivals", () => {
	const base = {
		business: { ...padaria, name: "Bar <do Zé>" },
		siteUrl: "https://bar-do-ze.heroidobairro.com.br",
		price: 500,
		hero: { name: "Ana", phone: C },
		rivals: [{ name: "Bar Rival", rating: 4.8, reviews: 1200, site: "own" as const }],
		copy: { headline: "Mais gente achando vocês", why: ["um", "dois", "três"] },
		gains: ["Galeria de fotos"],
		theme: normalizeTheme(),
		at: Date.UTC(2026, 10, 28, 15),
	};
	const html = renderProposal(base);
	expect(html).toContain("Bar &lt;do Zé&gt;");
	expect(html).not.toContain("<do Zé>");
	expect(html).toContain("R$ 500");
	expect(html).toContain("Bar Rival");
	expect(html).toContain("https://wa.me/5521999990000");
	expect(html).toContain("(21) 99999-0000");
	expect(html).toContain("válida até 5 de dezembro de 2026");
	expect(html).toContain('name="robots" content="noindex');
	expect(renderProposal({ ...base, rivals: [] })).not.toContain("Quem está perto");
	expect(formatPhone("dev")).toBe("dev");
});

test("proposta over WhatsApp: no deal → hint; deal → link first, stored under a token; no PDF without BROWSER", async () => {
	const { e, store } = await env();
	const sent: Outbound[] = [];
	const send = async (m: Outbound) => void sent.push(m);
	expect(await proposalCommand(e, C, "oi", send)).toBe(false);
	expect(await proposalCommand(e, C, "proposta", send)).toBe(true);
	expect((sent[0] as any).text).toContain("localização");

	await afterSite(e, C, padaria, { slug: "padaria-estrela" });
	sent.length = 0;
	expect(await proposalCommand(e, C, "proposta", send)).toBe(true);
	expect(sent).toHaveLength(2);
	const link = /https:\/\/padaria-estrela\.heroidobairro\.com\.br\/p\/([a-f0-9]{12})/.exec((sent[1] as any).text);
	expect(link).toBeTruthy();
	expect((sent[1] as any).text).toContain("R$ 500");
	const html = String(store.get(`sites/padaria-estrela/p/${link![1]}.html`));
	expect(html).toContain("Padaria Estrela");
	expect(html).toContain("212 pessoas"); // template copy (no key)
	expect([...store.keys()].some((k) => k.endsWith(".pdf"))).toBe(false);
});

test("sendProposal after the site: one message; the PDF failing falls back to the link", async () => {
	const { e } = await env({ BROWSER: {} }); // a binding that can't launch: toPdf throws
	const deal = (await afterSite(e, C, padaria, { slug: "padaria-estrela" }))!;
	const sent: Outbound[] = [];
	await sendProposal(e, deal, async (m) => void sent.push(m), { tip: " TIP" });
	expect(sent).toHaveLength(1);
	expect((sent[0] as any).text).toMatch(/^\*Proposta pronta!\* 📄\nhttps:\/\/padaria-estrela\.heroidobairro\.com\.br\/p\/[a-f0-9]{12}\n/);
	expect((sent[0] as any).text).toContain("Salvar PDF");
	expect((sent[0] as any).text).toEndWith(" TIP");
});

test("buildProposal: Google rivals + model copy; bad JSON falls back to the template", async () => {
	const { e } = await env({ OPENROUTER_API_KEY: "k", GOOGLE_PLACES_API_KEY: "g" });
	await afterSite(e, C, padaria, { slug: "padaria-estrela" });
	const deal = (await latestDeal(e.DB, C))!;
	let llm = '{"headline":"Quem passa na Tijuca vai achar vocês","why":["a","b","c"]}';
	const prompts: string[] = [];
	globalThis.fetch = (async (url: string, init: RequestInit) => {
		if (String(url).includes("places.googleapis.com")) {
			expect(JSON.parse(String(init.body)).textQuery).toBe("Padaria perto de R. Tal, 10 - Tijuca");
			return Response.json({ places: [
				{ displayName: { text: "Padaria Estrela" } }, // itself: out
				{ displayName: { text: "Padaria Vizinha" }, rating: 4.7, userRatingCount: 800, websiteUri: "https://vizinha.com.br" },
			] });
		}
		prompts.push(String(init.body));
		return Response.json({ choices: [{ message: { content: llm } }] });
	}) as any;
	const { url, data } = await buildProposal(e, deal);
	expect(url).toStartWith("https://padaria-estrela.heroidobairro.com.br/p/");
	expect(data.rivals).toEqual([{ name: "Padaria Vizinha", rating: 4.7, reviews: 800, site: "own" }]);
	expect(data.copy.headline).toBe("Quem passa na Tijuca vai achar vocês");
	expect(prompts[0]).toContain("Padaria Vizinha: TEM site próprio, nota 4.7 com 800 avaliações");

	llm = "desculpa, não sei";
	const again = await buildProposal(e, deal);
	expect(again.data.copy.why[0]).toContain("Padaria Vizinha já tem site próprio");
});

const check: SiteCheck = {
	url: "http://padariaestrela.com.br/",
	host: "padariaestrela.com.br",
	score: 3,
	problems: ["cardápio só em PDF", "não se adapta ao celular: o cliente precisa dar zoom", "sem horário"],
	checks: { online: true, mobile: false },
	at: Date.UTC(2026, 10, 28, 15),
};
const withSite = { ...padaria, website: "http://padariaestrela.com.br" };

test("proposal with the current site's critique: its own page, the stat and the template copy cite it", () => {
	const copy = templateCopy(withSite, [], check);
	expect(copy.why).toContain("O site de hoje tira nota 3/10 no celular: cardápio só em PDF.");
	expect(copyPrompt(withSite, [], 500, check)).toContain("Site atual (padariaestrela.com.br), lido no celular: nota 3/10; problemas: cardápio só em PDF; não se adapta");
	const data = { business: withSite, siteUrl: "https://padaria-estrela.heroidobairro.com.br", price: 500, hero: {}, rivals: [{ name: "R", site: "own" as const }], copy, gains: [], theme: normalizeTheme(), at: check.at, siteCheck: check };
	const html = renderProposal(data);
	expect(html).toContain("O site atual tira nota 3/10");
	expect(html).toContain("<li>Cardápio só em PDF</li>");
	expect(html).toContain("nota do site de hoje");
	expect(html).toContain("3 · O site de hoje");
	expect(html).toContain("4 · Quem está perto");
	expect(renderProposal({ ...data, siteCheck: undefined })).not.toContain("· O site de hoje");
});

test("proposalPrep: the critique saved by the raio-x (with the brand) comes back, no new scrape", async () => {
	const { e } = await env({ FIRECRAWL_API_KEY: "fc" });
	const calls: string[] = [];
	globalThis.fetch = (async (url: string) => (calls.push(String(url)), new Response("nope", { status: 500 }))) as any;
	await saveBrand(e, withSite, undefined, check);
	const prep = await proposalPrep(e, withSite, 500);
	expect(prep.siteCheck).toEqual(check);
	expect(calls.some((u) => u.includes("firecrawl"))).toBe(false);
	expect(prep.copy.why.join(" ")).toContain("3/10");

	// never raio-x'd → read now (here Firecrawl fails: no critique, still a proposal)
	const other = await proposalPrep(e, { ...withSite, name: "Outra Padaria" }, 500);
	expect(other.siteCheck).toBeUndefined();
	expect(calls.some((u) => u.includes("firecrawl"))).toBe(true);
	// social / no site: never scraped
	calls.length = 0;
	await proposalPrep(e, { ...padaria, name: "Sem Site" }, 500);
	expect(calls.some((u) => u.includes("firecrawl"))).toBe(false);
});
