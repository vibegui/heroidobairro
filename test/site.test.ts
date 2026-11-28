import { afterEach, expect, mock, test } from "bun:test";
import app from "../src/index.ts";
import { generateAndPublish, generatePage, type SiteInput, slugify, template } from "../src/site/generate.ts";
import { type Page, renderPage, SECTIONS } from "../src/site/render.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const padaria: SiteInput = {
	name: "Padaria Dois Irmãos",
	category: "Padaria",
	neighborhood: "Tijuca",
	rating: 4.6,
	reviews: 212,
	mapsUrl: "https://maps.google.com/?cid=1",
	photoUrl: "https://lh3.googleusercontent.com/p/1",
};

test("render: sections in order, unknown skipped, noindex + ribbon while preview", () => {
	const page: Page = {
		name: "Salão da Rô",
		__resolveType: "website/pages/Page.tsx",
		path: "/",
		seo: { __resolveType: "website/sections/Seo/SeoV2.tsx", title: "Salão da Rô · Méier", description: "Cabelo & unha <3", noIndexing: true },
		theme: { primary: "#7c2d5b", accent: "#f4a6c1", background: "#fcf7f8", font: "Playfair Display" },
		sections: [
			{ __resolveType: "site/sections/Header.tsx", name: "Salão da Rô", whatsapp: "(21) 99876-5432" },
			{ __resolveType: "site/sections/Hero.tsx", name: "Salão da Rô", title: "Seu cabelo, do seu jeito", whatsapp: "21998765432", rating: 4.8, reviews: 90 },
			{ __resolveType: "site/sections/Nope.tsx", title: "ignored" },
			{ __resolveType: "site/sections/Services.tsx", items: [{ title: "Escova", price: "R$ 50" }] },
			{ __resolveType: "site/sections/Footer.tsx", name: "Salão da Rô" },
		],
	};
	const html = renderPage(page);
	expect(html).toStartWith("<!doctype html>");
	expect(html).toContain('<meta name="robots" content="noindex,nofollow">');
	expect(html).toContain("Cabelo &amp; unha &lt;3"); // escaped
	expect(html).toContain("Seu cabelo, do seu jeito");
	expect(html).toContain("https://wa.me/5521998765432?text=");
	expect(html).toContain("R$ 50");
	expect(html).toContain("Playfair+Display");
	expect(html).toContain("Prévia feita por um Herói do Bairro · não oficial");
	expect(html).not.toContain("ignored");
	expect(html.indexOf("Seu cabelo")).toBeLessThan(html.indexOf("Escova"));

	const official = renderPage({ ...page, seo: { ...page.seo, noIndexing: false } });
	expect(official).not.toContain("noindex");
	expect(official).not.toContain("não oficial");
});

test("generate: offline template is a valid deco page with only the facts we have", async () => {
	const { page, source } = await generatePage({ DB: {} as any }, padaria);
	expect(source).toBe("template");
	expect(page.__resolveType).toBe("website/pages/Page.tsx");
	expect(page.seo.__resolveType).toBe("website/sections/Seo/SeoV2.tsx");
	expect(page.seo.noIndexing).toBe(true);
	const types = page.sections.map((s) => s.__resolveType);
	expect(types.every((t) => t in SECTIONS)).toBe(true);
	expect(types[0]).toBe("site/sections/Header.tsx");
	expect(types.at(-1)).toBe("site/sections/Footer.tsx");
	expect(types).toContain("site/sections/Reviews.tsx"); // has a rating
	expect(types).not.toContain("site/sections/Gallery.tsx"); // one photo only
	const json = JSON.stringify(page);
	expect(json).not.toContain('"phone"'); // never invented
	expect(json).not.toContain('"address"');
	expect(json).not.toContain('"hours"');
	expect(renderPage(page)).toContain("Padaria Dois Irmãos");
});

test("generate: model output is cleaned (unknown sections/props, invented facts and prices dropped)", async () => {
	globalThis.fetch = mock(async () =>
		Response.json({
			choices: [
				{
					message: {
						content: `Aqui está:\n${JSON.stringify({
							theme: { primary: "#123456", accent: "red", background: "#ffffff", font: "Comic Sans" },
							seo: { title: "Padaria Dois Irmãos · Tijuca" },
							sections: [
								{ __resolveType: "site/sections/Hero.tsx", title: "Pão quente às 7h", phone: "(21) 5555-5555", onclick: "x" },
								{ __resolveType: "site/sections/Services.tsx", items: [{ title: "Pão francês", price: "R$ 0,90" }, { title: "Bolo", price: "R$ 30" }] },
								{ __resolveType: "site/sections/Evil.tsx", html: "<script>" },
								{ __resolveType: "site/sections/LocationHours.tsx", address: "Rua Inventada, 1" },
							],
						})}`,
					},
				},
			],
		}),
	) as any;
	const { page, source } = await generatePage({ DB: {} as any, OPENROUTER_API_KEY: "k" }, { ...padaria, info: "bolo de cenoura R$ 30" });
	expect(source).toBe("ai");
	const json = JSON.stringify(page);
	expect(json).toContain("Pão quente às 7h");
	expect(json).not.toContain("5555");
	expect(json).not.toContain("onclick");
	expect(json).not.toContain("Evil");
	expect(json).not.toContain("Rua Inventada");
	expect(json).not.toContain("0,90"); // price not in the data
	expect(json).toContain("R$ 30"); // price in the data
	expect(page.theme).toEqual({ primary: "#123456", accent: "#f2b134", background: "#ffffff", font: "Fraunces" });
});

test("publish + serve: R2 keys, unique slug, subdomain and /s/<slug>", async () => {
	const store = new Map<string, { body: string; customMetadata?: Record<string, string> }>();
	const SITES = {
		head: async (k: string) => (store.has(k) ? {} : null),
		put: async (k: string, body: string, o: any) => void store.set(k, { body, customMetadata: o?.customMetadata }),
		get: async (k: string) => {
			const o = store.get(k);
			return o && { body: o.body, customMetadata: o.customMetadata, httpEtag: '"e"', json: async () => JSON.parse(o.body) };
		},
	} as any;
	const env = { DB: {} as any, SITES };

	expect(slugify("Açaí & Cia. do Zé!")).toBe("acai-cia-do-ze");
	const a = await generateAndPublish(env, padaria, { origin: "https://w.dev" });
	expect(a.slug).toBe("padaria-dois-irmaos");
	expect(a.url).toBe("https://padaria-dois-irmaos.heroidobairro.com.br");
	expect(a.preview_url).toBe("https://w.dev/s/padaria-dois-irmaos");
	expect(store.has("sites/padaria-dois-irmaos/pages-home.json")).toBe(true);
	const b = await generateAndPublish(env, padaria);
	expect(b.slug).toMatch(/^padaria-dois-irmaos-[0-9a-f]{4}$/);

	for (const url of ["https://padaria-dois-irmaos.heroidobairro.com.br/", "https://x.workers.dev/s/padaria-dois-irmaos"]) {
		const res = await app.fetch(new Request(url), env);
		expect(res.status).toBe(200);
		expect(res.headers.get("x-robots-tag")).toContain("noindex");
		expect(await res.text()).toContain("Padaria Dois Irmãos");
	}
	expect((await app.fetch(new Request("https://nada.heroidobairro.com.br/"), env)).status).toBe(404);
	expect((await app.fetch(new Request("https://x.dev/s/nada"), env)).status).toBe(404);
	// Reserved subdomains are the app, not a site.
	expect((await app.fetch(new Request("https://www.heroidobairro.com.br/health"), env)).status).toBe(200);
});

test("template picks a look by category", () => {
	expect(template({ name: "Barbearia do Zé", category: "Barbearia" }).theme?.font).toBe("Playfair Display");
	expect(template({ name: "Auto Center Silva", category: "Oficina" }).theme?.font).toBe("Space Grotesk");
});
