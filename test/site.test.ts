import { afterEach, expect, mock, test } from "bun:test";
import app from "../src/index.ts";
import { assemble, generateAndPublish, generatePage, type SiteInput, slugify, template, tidy } from "../src/site/generate.ts";
import { FIXTURES } from "../src/site/fixtures.ts";
import { formatAddress, groupHours, openStatus, prettyTime } from "../src/site/hours.ts";
import { labPage, VARIANTS as LAB_VARIANTS } from "../src/site/lab.ts";
import { ogFacts, ogHtml } from "../src/site/og.ts";
import { normalizeTheme, type Page, renderPage, SECTIONS } from "../src/site/render.ts";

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

test("render: sections in order, unknown skipped, noindex + ribbon while preview", async () => {
	const page: Page = {
		name: "Salão da Rô",
		__resolveType: "website/pages/Page.tsx",
		path: "/",
		seo: { __resolveType: "website/sections/Seo/SeoV2.tsx", title: "Salão da Rô · Méier", description: "Cabelo & unha <3", noIndexing: true },
		theme: { primary: "#7c2d5b", accent: "#f4a6c1", background: "#fcf7f8", fontHeading: "Playfair Display", radius: 40 },
		sections: [
			{ __resolveType: "site/sections/Header.tsx", name: "Salão da Rô", whatsapp: "(21) 99876-5432" },
			{ __resolveType: "site/sections/Hero.tsx", name: "Salão da Rô", title: "Seu cabelo, do seu jeito", whatsapp: "21998765432", rating: 4.8, reviews: 90 },
			{ __resolveType: "site/sections/Nope.tsx", title: "ignored" },
			{ __resolveType: "site/sections/Services.tsx", items: [{ title: "Escova", price: "R$ 50" }] },
			{ __resolveType: "site/sections/Footer.tsx", name: "Salão da Rô" },
		],
	};
	const html = await renderPage(page);
	expect(html).toStartWith("<!doctype html>");
	expect(html).toContain('<meta name="robots" content="noindex,nofollow">');
	expect(html).toContain("Cabelo &amp; unha &lt;3"); // escaped
	expect(html).toContain("Seu cabelo, do seu jeito");
	expect(html).toContain("https://wa.me/5521998765432?text=");
	expect(html).toContain("R$ 50");
	expect(html).toContain("Playfair+Display");
	expect(html).toContain("Prévia · não é o site oficial da loja");
	expect(html).not.toContain("ignored");
	expect(html.indexOf("Seu cabelo")).toBeLessThan(html.indexOf("Escova"));
	expect(html).toContain("--radius:28px"); // clamped
	expect(html).toContain("--primary-contrast:#ffffff"); // computed

	const official = await renderPage({ ...page, seo: { ...page.seo, noIndexing: false } });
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
	expect(await renderPage(page)).toContain("Padaria Dois Irmãos");
});

test("generate: model picks order + variants; output cleaned (unknown sections/props, invented facts/prices, bad theme)", async () => {
	let body: any;
	globalThis.fetch = mock(async (_u: any, init: any) => {
		body = JSON.parse(init.body);
		return Response.json({
			choices: [
				{
					message: {
						content: `Aqui está:\n${JSON.stringify({
							theme: { primary: "#123456", primaryContrast: "#123457", accent: "red", background: "#ffffff", text: "#fefefe", fontHeading: "Comic Sans", radius: 6, spacing: "airy" },
							seo: { title: "Padaria Dois Irmãos · Tijuca" },
							sections: [
								{ __resolveType: "site/sections/Services.tsx", variant: "menu", items: [{ title: "Pão francês", price: "R$ 0,90" }, { title: "Bolo", price: "R$ 30" }] },
								{ __resolveType: "site/sections/Hero.tsx", variant: "split", title: "Pão quente às 7h", phone: "(21) 5555-5555", onclick: "x" },
								{ __resolveType: "site/sections/Evil.tsx", html: "<script>" },
								{ __resolveType: "site/sections/Cta.tsx", variant: "nope", title: "Bora?" },
								{ __resolveType: "site/sections/LocationHours.tsx", address: "Rua Inventada, 1" },
								{ __resolveType: "site/sections/Custom.tsx", html: '<p onclick="steal()">Oi<script>x()</script></p><iframe src="https://evil.com"></iframe>', css: "p{color:var(--primary);background:#ff0000} .a{color:white}" },
							],
						})}`,
					},
				},
			],
		});
	}) as any;
	const { page, source } = await generatePage({ DB: {} as any, OPENROUTER_API_KEY: "k" }, { ...padaria, info: "bolo de cenoura R$ 30" });
	expect(source).toBe("ai");
	expect(body.max_tokens).toBeLessThanOrEqual(4000);
	const types = page.sections.map((s) => s.__resolveType.split("/").pop());
	expect(types).toEqual(["Header.tsx", "Hero.tsx", "Services.tsx", "Cta.tsx", "LocationHours.tsx", "Custom.tsx", "Footer.tsx"]); // model order, ends fixed
	const json = JSON.stringify(page);
	expect(json).toContain("Pão quente às 7h");
	expect(json).toContain('"variant":"photo"'); // the model asked split; with a photo the hero is a banner
	expect(json).not.toContain('"nope"');
	expect(json).not.toContain("5555");
	expect(json).not.toContain('"onclick"');
	expect(json).not.toContain("Evil");
	expect(json).not.toContain("Rua Inventada");
	expect(json).not.toContain("0,90"); // price not in the data
	expect(json).toContain("R$ 30"); // price in the data
	expect(page.theme).toMatchObject({ primary: "#123456", primaryContrast: "#ffffff", accent: "#f2b134", text: "#1a1714", fontHeading: "Fraunces", radius: 6, spacing: "airy" });

	const html = await renderPage(page);
	expect(html).toContain("<p>Oi</p>");
	expect(html).not.toContain("steal");
	expect(html).not.toContain("x()");
	expect(html).not.toContain("evil.com");
	expect(html).not.toContain("#ff0000");
	expect(html).toMatch(/#cx-\w+\{p\{color:var\(--primary\);\s*\}/);
});

test("library: every variant of every section renders; section CSS uses only theme variables", async () => {
	const photos = ["https://x/1.jpg", "https://x/2.jpg", "https://x/3.jpg", "https://x/4.jpg", "https://x/5.jpg", "https://x/6.jpg", "https://x/7.jpg"];
	const full = { ...padaria, info: "Pão francês saindo a cada hora desde 1998.", photos, address: "Rua A, 1", phone: "(21) 98765-4321", hours: ["segunda-feira: 07:00–20:00"], quotes: [{ text: "Ótimo", author: "Ana" }] };
	const base = template(full);
	const VARIANTS: Record<string, string[]> = {
		Header: ["simple", "centered", "bar", "masthead"],
		Hero: ["photo", "split", "centered", "minimal", "card", "poster", "collage", "type", "board", "ticket", "cover", "map", "frame"],
		Services: ["cards", "list", "icons", "menu", "big", "board", "tags", "columns", "tiles"],
		About: ["split", "centered", "highlights"],
		Gallery: ["mosaic", "grid", "strip", "collage", "feed", "film"],
		Reviews: ["cards", "spotlight", "score", "wall", "carousel", "chat"],
		LocationHours: ["map", "cards", "banner", "poster", "route"],
		Cta: ["band", "card", "split", "ticket", "chat"],
		Footer: ["dark", "light", "brand", "big"],
	};
	for (const [name, variants] of Object.entries(VARIANTS)) {
		const block = base.sections.find((s) => s.__resolveType === `site/sections/${name}.tsx`);
		expect(block).toBeDefined();
		for (const variant of variants) {
			const html = await renderPage({ ...base, sections: [{ ...block!, variant }] });
			expect(html).toMatch(/<body[ >]/);
			expect(html.split(/<body[^>]*>/)[1]!.length).toBeGreaterThan(100);
		}
	}
	for (const [type, mod] of Object.entries(SECTIONS)) {
		expect(`${type}: ${mod.css.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi) ?? "clean"}`).toBe(`${type}: clean`);
	}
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

test("template picks a personality by category, stable per name, varied across names", () => {
	const look = (name: string, category: string) => template({ name, category }).theme!;
	expect(["delicado", "noturno", "editorial"]).toContain(look("Barbearia do Zé", "Barbearia").personality!);
	expect(["moderno", "feira"]).toContain(look("Auto Center Silva", "Oficina").personality!);
	expect(look("Padaria Estrela", "Padaria")).toEqual(look("Padaria Estrela", "Padaria"));
	const padarias = ["Padaria Estrela", "Padaria Lamego", "Panificadora Ideal", "Pão de Ouro", "Padaria Real", "Padaria Nova"].map((n) => look(n, "Padaria").personality);
	expect(new Set(padarias).size).toBeGreaterThan(1);
});

test("personality: paper/ink/fonts from the personality, brand colors forced readable", async () => {
	const t = normalizeTheme({ personality: "editorial", primary: "#fff3a0", fontHeading: "Comic Sans", fontBody: "Karla", background: "#ff00ff" });
	expect(t.personality).toBe("editorial");
	expect(t.fontHeading).toBe("Instrument Serif"); // not in its list → its default
	expect(t.fontBody).toBe("Inter");
	expect(t.background).not.toBe("#ff00ff"); // the personality owns the paper
	expect(t.radius).toBe(0);
	const lum = (h: string) => Number.parseInt(h.slice(1, 3), 16) + Number.parseInt(h.slice(3, 5), 16) + Number.parseInt(h.slice(5, 7), 16);
	expect(lum(t.primary)).toBeLessThan(lum("#fff3a0")); // pale yellow pushed darker so it reads on the paper
	const dark = normalizeTheme({ personality: "noturno", primary: "#101010" });
	expect(lum(dark.primary)).toBeGreaterThan(lum("#101010")); // too dark on a dark paper → lighter
	const html = await renderPage({ ...FIXTURES.zeca.page });
	expect(html).toContain('class="p-boteco has-mbar hb-prev"');
	expect(html).toContain("family=Alfa+Slab+One&");
	expect(html).toContain("--h-w:400"); // single-weight font never faux-bold
	expect(html).toContain(".p-boteco .hd::after");
	expect(html).not.toContain(".p-noturno"); // only its own CSS ships
	// Legacy theme (no personality) still renders as before.
	expect(normalizeTheme({ primary: "#123456" }).personality).toBeUndefined();
});

test("edge cases: weak rating hidden, minimal store, landline only", async () => {
	const weak = await renderPage(FIXTURES.oficina.page);
	expect(weak).not.toContain("3,6");
	expect(weak).not.toContain('id="avaliacoes"');
	const min = FIXTURES.minima.page;
	// No "A casa" without the owner's own words; the chaveiro gets chaveiro copy, not the oficina's.
	// (A Marquee band or a Divider is the direction's grammar, from facts only; it doesn't count as content.)
	const kinds = min.sections.map((s) => s.__resolveType.split("/").pop()).filter((n) => n !== "Marquee.tsx" && n !== "Divider.tsx"); // decoration, not content
	expect(kinds).toEqual(["Header.tsx", "Hero.tsx", "Services.tsx", "Cta.tsx", "Footer.tsx"]);
	expect(JSON.stringify(min.sections)).toContain("Cópia de chaves");
	expect(JSON.stringify(min.sections)).not.toMatch(/oficina|Conserto com preço/i);
	const html = await renderPage(min);
	expect(html).toContain("tel:+552122334455");
	expect(html).not.toContain("wa.me");
	expect(html).toMatch(/class="mbar-main"[^>]*>.*Ligar/);
	expect(html).not.toContain('<img class="hero-bg"'); // no photo → no photo hero
	expect(html).not.toContain("WhatsApp"); // copy talks about calling
});

test("open now: PT-BR day ranges and times, overnight spans, next opening", () => {
	const hours = [
		{ days: "Segunda a sábado", time: "6h às 20h" },
		{ days: "Domingo", time: "Fechado" },
	];
	// 2026-11-30 is a Monday.
	const at = (d: number, h: number, m = 0) => new Date(2026, 10, 30 + d, h, m);
	expect(openStatus(hours, at(0, 10))).toMatchObject({ open: true, label: "Aberto agora · fecha às 20h" });
	expect(openStatus(hours, at(0, 5, 30))).toMatchObject({ open: false, label: "Fechado · abre às 6h" });
	expect(openStatus(hours, at(-2, 21))).toMatchObject({ open: false, label: "Fechado · abre seg às 6h" }); // Saturday night → Monday
	expect(openStatus([{ days: "Sexta e sábado", time: "12h à 0h" }], new Date(2026, 11, 5, 23, 30))).toMatchObject({ open: true, label: "Aberto agora · fecha à meia-noite" });
	// Saturday 1h30, still Friday's night: "17h às 2h".
	expect(openStatus([{ days: "Sexta e sábado", time: "17h às 2h" }], new Date(2026, 11, 5, 1, 30))).toMatchObject({ open: true, label: "Aberto agora · fecha às 2h" });
	expect(openStatus([{ days: "Todos os dias", time: "18h à 1h" }], at(0, 23))).toMatchObject({ open: true, label: "Aberto agora · fecha à 1h" });
	expect(openStatus([{ days: "Todos os dias", time: "Aberto 24h" }], at(0, 3))).toMatchObject({ open: true, label: "Aberto 24 horas" });
	expect(openStatus([{ days: "Seg a Sex", time: "7h às 12h" }], at(0, 9))).toMatchObject({ label: "Aberto agora · fecha ao meio-dia" });
	expect(openStatus([{ days: "segunda-feira", time: "07:00–20:00" }], at(0, 19, 59))!.open).toBe(true);
	expect(openStatus([{ days: "Seg a Sex", time: "9h às 12h, 14h às 18h" }], at(0, 13))).toMatchObject({ open: false, label: "Fechado · abre às 14h" });
	expect(openStatus([{ days: "Feriados", time: "sob consulta" }], at(0, 10))).toBeNull();
});

test("render: phone bar, JSON-LD and the open-now script only with hours", async () => {
	const html = await renderPage(FIXTURES.lamego.page);
	expect(html).toContain('<body class="p-classico has-mbar hb-prev">');
	expect(html).toContain('class="mbar-main"');
	expect(html).toContain('"@type":"Bakery"');
	expect(html).toContain('"aggregateRating":{"@type":"AggregateRating","ratingValue":4.6,"reviewCount":212');
	expect(html).toContain("data-open");
	expect(html).toContain("var openStatus=");
	const plain = await renderPage({ ...FIXTURES.lamego.page, sections: [{ __resolveType: "site/sections/Hero.tsx", name: "X", title: "Y" }] });
	expect(plain).not.toContain("var openStatus=");
	expect(plain).not.toContain('class="mbar"');
});

test("lab: every fixture renders whole and per section in every variant; gated", async () => {
	for (const name of Object.keys(FIXTURES)) {
		expect((await renderPage(labPage(name))).length).toBeGreaterThan(5000);
		for (const [section, variants] of Object.entries(LAB_VARIANTS))
			for (const v of variants) expect(await renderPage(labPage(name, "boteco", section, v))).toMatch(/<body[ >]/);
	}
	const res = await app.fetch(new Request("https://heroidobairro.com.br/lab/componentes"), { DB: {} } as any, { waitUntil() {}, passThroughOnException() {} } as any);
	expect(res.status).toBe(401);
});

test("model copy: no em dash, ~, arrows or emoji; sentence-long section titles fall back", () => {
	expect(tidy("Pão quente — direto do forno 🥖")).toBe("Pão quente. Direto do forno");
	expect(tidy("Pronto em ~20 min")).toBe("Pronto em cerca de 20 min");
	expect(tidy("Peça → retire")).toBe("Peça, retire");
	expect(tidy("Das 8–18h")).toBe("Das 8–18h");
	const page = assemble({ name: "Bar do Zé", address: "Rua A, 1", whatsapp: "21999998888", phone: "21999998888" } as SiteInput, {
		sections: [{ __resolveType: "site/sections/Services.tsx", title: "O que sai da nossa cozinha pra sua mesa", items: [{ title: "Pastel — de carne" }] }],
	});
	const sv = page.sections.find((s) => s.__resolveType === "site/sections/Services.tsx") as any;
	expect(sv.title).toBeUndefined();
	expect(sv.items[0].title).toBe("Pastel. De carne");
});

test("template copy: no rhetorical questions, exclamations or em dashes", () => {
	for (const category of ["Bar", "Padaria", "Restaurante", "Salão de beleza", "Barbearia", "Oficina", "Chaveiro", "Açaí", "Doceria", "Loja de roupas", "Assistência técnica", "Papelaria"]) {
		// FAQ questions are real questions (answered from the facts), not rhetorical ones.
		const text = JSON.stringify(template({ name: "Loja Teste", category, neighborhood: "Méier", address: "Rua A, 1", whatsapp: "21999998888" } as SiteInput).sections.filter((x) => x.__resolveType !== "site/sections/Faq.tsx"));
		expect(text).not.toMatch(/[?!—~→]/);
	}
});

test("og card: own preview image, from the page block, served from R2", async () => {
	const store = new Map<string, { body: any; customMetadata?: Record<string, string> }>();
	const SITES = {
		head: async (k: string) => (store.has(k) ? {} : null),
		put: async (k: string, body: any, o: any) => void store.set(k, { body, customMetadata: o?.customMetadata }),
		get: async (k: string) => {
			const o = store.get(k);
			return o && { body: o.body, customMetadata: o.customMetadata, httpEtag: '"e"', json: async () => JSON.parse(o.body) };
		},
	} as any;
	const env = { DB: {} as any, SITES };
	const site = await generateAndPublish(env, { ...padaria, photos: ["https://lh3.googleusercontent.com/p/1"] });
	const html = String(store.get(`sites/${site.slug}/index.html`)!.body);
	expect(html).toContain(`<meta property="og:image" content="https://${site.slug}.heroidobairro.com.br/og.jpg">`);
	expect(html).toContain('<meta property="og:image:width" content="1200">');
	expect(html).not.toContain('og:image" content="https://lh3'); // the Places URL expires

	const page = JSON.parse(store.get(`sites/${site.slug}/pages-home.json`)!.body) as Page;
	const facts = ogFacts(page, "padaria-dois-irmaos.heroidobairro.com.br");
	expect(facts).toMatchObject({ name: "Padaria Dois Irmãos", rating: 4.6, reviews: 212, photo: "https://lh3.googleusercontent.com/p/1" });
	expect(facts.tagline).toContain("Tijuca");
	const card = ogHtml({ ...facts, name: 'Bar <do> "Zé"' }, page.theme);
	expect(card).toContain("Bar &lt;do&gt; &quot;Zé&quot;");
	expect(card).toContain("4,6");
	expect(card).toContain("212 avaliações no Google");
	expect(card).toContain("padaria-dois-irmaos.heroidobairro.com.br");
	expect(ogHtml({ ...facts, rating: undefined, photo: undefined }, page.theme)).not.toContain("avaliações");

	// No card yet and no BROWSER: 404; once stored, both URLs serve it.
	expect((await app.fetch(new Request(`https://${site.slug}.heroidobairro.com.br/og.jpg`), env)).status).toBe(404);
	store.set(`sites/${site.slug}/og.jpg`, { body: new Uint8Array([0xff, 0xd8, 0xff]) });
	for (const url of [`https://${site.slug}.heroidobairro.com.br/og.jpg`, `https://x.workers.dev/s/${site.slug}/og.jpg`]) {
		const res = await app.fetch(new Request(url), env);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("image/jpeg");
	}
});

test("groupHours: Google's per-day lines become ranges, missing days of a full week are closed", () => {
	const g = (l: string[]) => l.map((s) => ({ days: s.split(": ")[0]!, time: s.split(": ")[1]! }));
	const week = ["segunda-feira: 08:00–18:00", "terça-feira: 08:00–18:00", "quarta-feira: 08:00–18:00", "quinta-feira: 08:00–18:00", "sexta-feira: 08:00–18:00"];
	expect(groupHours(g([...week, "sábado: 08:00–12:00", "domingo: Fechado"]))).toEqual([
		{ days: "Seg a sex", time: "08:00–18:00" },
		{ days: "Sáb", time: "08:00–12:00" },
		{ days: "Dom", time: "Fechado" },
	]);
	// Few days known: don't invent "Fechado" for the rest.
	expect(groupHours(g(["segunda-feira: 08:00–18:00", "sábado: 08:00–12:00"]))).toEqual([
		{ days: "Seg", time: "08:00–18:00" },
		{ days: "Sáb", time: "08:00–12:00" },
	]);
	// Already grouped labels pass through, and openStatus still reads the result.
	const pre = [
		{ days: "Segunda a quinta", time: "12h às 23h" },
		{ days: "Sexta e sábado", time: "12h à 0h" },
	];
	expect(groupHours(pre)).toEqual(pre);
	expect(openStatus(groupHours(g(week)), new Date(2026, 10, 25, 10, 0))?.open).toBe(true);
});

test("prettyTime: midnight and noon read as words, with a plain hyphen", () => {
	expect(prettyTime("12h à 0h")).toBe("12h à meia-noite");
	expect(prettyTime("08:00–12:00")).toBe("8h ao meio-dia");
});

test("formatAddress: street, number · neighborhood, without city, state, CEP or country", () => {
	expect(formatAddress("Av. Atlântica, 1702 - Copacabana, Rio de Janeiro - RJ, 22021-001, Brazil")).toBe("Av. Atlântica, 1702 · Copacabana");
	expect(formatAddress("Rua Dias da Cruz, 418 - Méier, Rio de Janeiro - RJ")).toBe("Rua Dias da Cruz, 418 · Méier");
	expect(formatAddress("Praça Edmundo Rêgo, 12 - Grajaú")).toBe("Praça Edmundo Rêgo, 12 · Grajaú");
	expect(formatAddress("")).toBeUndefined();
});

test("generate: the current site's text goes to the model as its own block; its prices and photos are reused", async () => {
	let body: any;
	globalThis.fetch = mock(async (_u: any, init: any) => {
		body = JSON.parse(init.body);
		return Response.json({
			choices: [
				{
					message: {
						content: JSON.stringify({
							sections: [
								{ __resolveType: "site/sections/Services.tsx", variant: "menu", items: [{ title: "Sonho de doce de leite", price: "R$ 7,50" }, { title: "Pão de queijo", price: "R$ 3" }] },
								{ __resolveType: "site/sections/Gallery.tsx", variant: "grid" },
							],
						}),
					},
				},
			],
		});
	}) as any;
	const photos = ["https://lh3.googleusercontent.com/p/2", "https://lh3.googleusercontent.com/p/3", "https://lh3.googleusercontent.com/p/4"];
	const currentSite = { url: "https://doisirmaos.com.br/", title: "Padaria Dois Irmãos", text: "Desde 1987 na Tijuca. Sonho de doce de leite R$ 7,50.", photos: ["https://doisirmaos.com.br/sonho.jpg"] };
	const { page } = await generatePage({ DB: {} as any, OPENROUTER_API_KEY: "k" }, { ...padaria, photos, currentSite });
	const prompt = body.messages[1].content as string;
	expect(prompt).toContain("Site antigo do negócio (https://doisirmaos.com.br/)");
	expect(prompt).toContain("Desde 1987 na Tijuca");
	expect(prompt.split("Site antigo")[0]).not.toContain("currentSite"); // not twice: out of the JSON
	expect(body.messages[0].content).toContain("fonte principal do conteúdo");
	const json = JSON.stringify(page);
	expect(json).toContain("R$ 7,50"); // on the current site
	expect(json).not.toContain("R$ 3\""); // nowhere
	// The site's photo comes after Google's 4: it's the 5th, so the gallery (5+) shows, ending with it.
	const gallery = page.sections.find((s) => s.__resolveType === "site/sections/Gallery.tsx") as any;
	expect(gallery.photos.at(-1).src).toBe("https://doisirmaos.com.br/sonho.jpg");
});

test("vocabulary: new sections render every variant; fact sections say only what the data says", async () => {
	const SAMPLES: Record<string, [string[], Record<string, unknown>]> = {
		Stats: [["strip", "big", "stamps"], { items: [{ value: "4,7", label: "nota no Google" }, { value: "212", label: "avaliações no Google" }] }],
		Faq: [["accordion", "columns", "chat"], { items: [{ q: "Qual é o horário?", a: "Seg a sex: 8h às 18h." }] }],
		Timeline: [["line", "steps", "years"], { items: [{ when: "1987", title: "Abriu" }, { when: "2010", title: "Reforma" }] }],
		Team: [["list", "cards", "signature"], { items: [{ name: "Cida", role: "cabeleireira", text: "Corto aqui há anos." }] }],
		Schedule: [["board", "list", "week"], { items: [{ day: "Quinta", title: "Karaokê", time: "20h" }] }],
		Badges: [["row", "stamps", "tags"], { items: ["Nota 4,7 no Google", "Atende no WhatsApp"] }],
		Divider: [["wave", "zigzag", "tiles", "dots", "calcadao", "stitch", "ornament"], {}],
	};
	const base = template({ ...padaria });
	for (const [name, [variants, props]] of Object.entries(SAMPLES))
		for (const variant of variants) {
			const html = await renderPage({ ...base, sections: [{ __resolveType: `site/sections/${name}.tsx`, variant, ...props }] });
			expect(html.split(/<body[^>]*>/)[1]!).toMatch(name === "Divider" ? /class="dv dv-/ : /<section/);
		}

	const input: SiteInput = {
		...padaria,
		address: "Rua Conde de Bonfim, 100 - Tijuca",
		whatsapp: "(21) 99876-5432",
		hours: ["segunda-feira: 07:00–20:00", "terça-feira: 07:00–20:00", "quarta-feira: 07:00–20:00", "quinta-feira: 07:00–20:00", "sexta-feira: 07:00–20:00", "sábado: 07:00–14:00", "domingo: Fechado"],
		info: "Aberta em 1987 pelo seu Manuel. Na quinta tem sonho recheado.",
		quotes: [{ text: "A Dona Rosa do caixa é um amor.", author: "Ana" }],
	};
	const page = assemble(input, {
		sections: [
			{ __resolveType: "site/sections/Stats.tsx", variant: "big", items: [{ value: "30 anos", label: "inventado" }] },
			{ __resolveType: "site/sections/Faq.tsx", items: [{ q: "Aceita cartão?", a: "Aceitamos todos os cartões." }, { q: "Quando abriu?", a: "Em 1987, com o seu Manuel." }] },
			{ __resolveType: "site/sections/Timeline.tsx", variant: "years", items: [{ when: "1987", title: "Seu Manuel abre a padaria" }, { when: "1999", title: "Inventado" }, { when: "Hoje", title: "Sonho na quinta" }] },
			{ __resolveType: "site/sections/Team.tsx", items: [{ name: "Seu Manuel", role: "fundador" }, { name: "Joaquim", role: "padeiro" }, { name: "Dona Rosa", role: "caixa" }] },
			{ __resolveType: "site/sections/Schedule.tsx", items: [{ day: "Quinta", title: "Sonho recheado" }, { day: "Sábado", title: "Feijoada", time: "12h" }] },
			{ __resolveType: "site/sections/Badges.tsx", items: ["Desde 1987", "Desde 1950", "Melhor pão do Rio"] },
			{ __resolveType: "site/sections/Divider.tsx", variant: "tiles" },
		],
	});
	const by = (n: string) => page.sections.find((x) => x.__resolveType === `site/sections/${n}.tsx`) as any;
	expect(by("Stats").items).toEqual([
		{ value: "4,6", label: "nota no Google" },
		{ value: "212", label: "avaliações no Google" },
		{ value: "6", label: "dias abertos por semana" },
	]); // from the data; the model's "30 anos" is gone
	const faq = JSON.stringify(by("Faq").items);
	expect(faq).not.toContain("cartão"); // not in the owner's words
	expect(faq).toContain("Em 1987, com o seu Manuel.");
	expect(faq).toContain("Seg a sex: 7h às 20h");
	expect(faq).toContain("Não, domingo fica fechado.");
	expect(faq).toContain("Rua Conde de Bonfim, 100 · Tijuca.");
	expect(by("Timeline").items.map((x: any) => x.when)).toEqual(["1987", "Hoje"]);
	expect(by("Team").items.map((x: any) => x.name)).toEqual(["Seu Manuel", "Dona Rosa"]); // Rosa is in a review
	expect(by("Schedule").items).toEqual([{ day: "Quinta", title: "Sonho recheado" }]);
	expect(by("Badges").items).toEqual(["Nota 4,6 no Google", "212 avaliações", "Atende no WhatsApp", "Desde 1987", "Melhor pão do Rio"]);
	expect(by("Divider").variant).toBe("tiles");
	// Without the owner's words a story, a team or an agenda can't exist.
	const bare = assemble(padaria, { sections: [{ __resolveType: "site/sections/Timeline.tsx", items: [{ when: "1987", title: "A" }, { when: "1990", title: "B" }] }, { __resolveType: "site/sections/Team.tsx", items: [{ name: "Zé" }] }, { __resolveType: "site/sections/Schedule.tsx", items: [{ day: "Sexta", title: "Samba" }] }] });
	expect(bare.sections.map((x) => x.__resolveType.split("/").pop())).toEqual(["Header.tsx", "Hero.tsx", "Footer.tsx"]);
	const html = await renderPage(page);
	expect(html).toContain('class="dv dv-tiles"');
});

test("vocabulary: the 6 new directions ship their fonts, grammar and phone bar", async () => {
	for (const [personality, hero, bar] of [
		["azulejo", "hero-frame", ""],
		["cordel", "hero-frame", ""],
		["tropicalia", "hero-type", "mbar-fab"],
		["jornal", "hero-cover", "mbar-full"],
		["calcadao", "hero-map", ""],
		["consultorio", "hero-ticket", "mbar-full"],
	] as const) {
		const page = assemble({ ...padaria, address: "Rua A, 1 - Tijuca", whatsapp: "(21) 99876-5432", photos: ["https://x/2.jpg", "https://x/3.jpg", "https://x/4.jpg", "https://x/5.jpg", "https://x/6.jpg"] }, { theme: { personality } });
		expect(page.theme?.personality).toBe(personality);
		const html = await renderPage(page);
		expect(html).toContain(`p-${personality}`);
		expect(html).toContain(`class="hero ${hero}`);
		if (bar) expect(html).toContain(bar);
	}
});
