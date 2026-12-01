import { afterEach, expect, mock, test } from "bun:test";
import type { Business } from "../src/places.ts";
import { checkSite, classify, findInstagram, fromApify, fromModel, instagramHandle, plainRaioX, raioX } from "../src/raiox.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

test("classify the Google 'website'", () => {
	expect(classify(undefined).kind).toBe("none");
	expect(classify("https://www.instagram.com/padariadoze/")).toMatchObject({ kind: "social", host: "instagram.com" });
	expect(classify("https://linktr.ee/x").kind).toBe("social");
	expect(classify("https://www.trinks.com/studio-kelly").kind).toBe("booking");
	expect(classify("https://www.ifood.com.br/delivery/rio/x").kind).toBe("delivery");
	expect(classify("https://padariadoze.com.br").kind).toBe("own");
});

test("instagram handle from a URL or a page", () => {
	expect(instagramHandle("https://www.instagram.com/padaria.doze/")).toBe("padaria.doze");
	expect(instagramHandle('<a href="https://instagram.com/p/Cx1">post</a> <a href="https://www.instagram.com/handredstudio">ig</a>')).toBe("handredstudio");
	expect(instagramHandle("nada aqui")).toBeUndefined();
});

test("checkSite fetches own sites: https, mobile, WhatsApp, Instagram", async () => {
	globalThis.fetch = mock(async () => {
		const res = new Response('<html><head><title> Padaria do Zé </title><meta name="viewport" content="width=device-width"></head><a href="https://wa.me/5521">zap</a><a href="https://instagram.com/padariadoze">ig</a></html>');
		Object.defineProperty(res, "url", { value: "https://padariadoze.com.br/" });
		return res;
	}) as any;
	expect(await checkSite("http://padariadoze.com.br")).toEqual({
		site: { kind: "own", url: "http://padariadoze.com.br", host: "padariadoze.com.br", ok: true, https: true, mobile: true, whatsapp: true, title: "Padaria do Zé" },
		instagram: "padariadoze",
	});

	globalThis.fetch = mock(async () => {
		throw new Error("down");
	}) as any;
	expect((await checkSite("https://fora.com.br")).site.ok).toBe(false);
	expect(await checkSite("https://instagram.com/soinsta")).toEqual({ site: { kind: "social", url: "https://instagram.com/soinsta", host: "instagram.com" }, instagram: "soinsta" });
});

test("plain raio-x picks the strongest front from the facts", () => {
	const b: Business = { name: "Salão da Ana", distanceM: 100, rating: 3.9, reviews: 40, photoCount: 6, ownerPhotos: 1 };
	const own = { kind: "own" as const, host: "salaodaana.com.br", ok: true, https: true, mobile: false, whatsapp: false };
	const complaint = { ...b, reviewSamples: [{ rating: 2, text: "demora demais" }, { rating: 5, text: "ótimo" }] };
	expect(plainRaioX(complaint, 0, own, { handle: "salaodaana", via: "site" })).toBe(
		[
			"*1. Salão da Ana*",
			"🎨 *Identidade visual*\n- 6 fotos no Google\n- 1 postada pelo próprio negócio",
			"🌐 *Site*\n- site próprio (salaodaana.com.br)\n- não adaptado ao celular\n- sem botão de WhatsApp",
			"📸 *Instagram*\n- https://instagram.com/salaodaana\n- link no site do negócio",
			"⭐ *Avaliações*\n- 3,9 (40 avaliações)\n- 1 reclamação entre as avaliações em destaque",
			"👉 *Oportunidade*\n- *Site*: o site atual não se adapta ao celular e não tem botão de WhatsApp",
		].join("\n\n"),
	);
	expect(plainRaioX(b, 1, { kind: "none" })).toEndWith("- *Site*: endereço, horário, fotos e WhatsApp num lugar só");
	expect(plainRaioX(b, 2, own)).toEndWith("- *Site*: o site atual não se adapta ao celular e não tem botão de WhatsApp");
});

test("model JSON → layout; off-shape → undefined (plain fallback)", () => {
	const json = JSON.stringify({
		identidade: ["painel com logo KiSucos", "paredes amarelas."],
		site: ["não tem site"],
		instagram: ["não encontrado"],
		avaliacoes: ["4,0 (16 avaliações)", "elogiam: pratos fartos", "reclamam: cobrança errada"],
		oportunidade: { vertente: "Site", porque: "sem site, ninguém acha o cardápio." },
	});
	expect(fromModel(2, "KiSucos", "Aqui está:\n```json\n" + json + "\n```")).toBe(
		[
			"*3. KiSucos*",
			"🎨 *Identidade visual*\n- painel com logo KiSucos\n- paredes amarelas",
			"🌐 *Site*\n- não tem site",
			"📸 *Instagram*\n- não encontrado",
			"⭐ *Avaliações*\n- 4,0 (16 avaliações)\n- elogiam: pratos fartos\n- reclamam: cobrança errada",
			"👉 *Oportunidade*\n- *Site*: sem site, ninguém acha o cardápio",
		].join("\n\n"),
	);
	expect(fromModel(0, "X", "não é json")).toBeUndefined();
	expect(fromModel(0, "X", JSON.stringify({ ...JSON.parse(json), oportunidade: { vertente: "Posts", porque: "sem Instagram" } }))).toEndWith("- *Site*: sem Instagram"); // the pitch is always the site
	expect(fromModel(0, "X", JSON.stringify({ ...JSON.parse(json), oportunidade: undefined }))).toBeUndefined();
	expect(fromModel(0, "X", JSON.stringify({ ...JSON.parse(json), site: [] }))).toBeUndefined();
});

test("findInstagram: web search via OpenRouter, handle out of the answer", async () => {
	let body: any;
	globalThis.fetch = mock(async (_url: any, init: any) => {
		body = JSON.parse(init.body);
		return Response.json({ choices: [{ message: { content: "https://www.instagram.com/palmrj/" } }] });
	}) as any;
	const env = { DB: {} as any, OPENROUTER_API_KEY: "k" };
	const b: Business = { name: "PALM Nail Bar Ipanema", distanceM: 40, address: "R. Visconde de Pirajá, 351 - Ipanema" };
	expect(await findInstagram(env, b)).toBe("palmrj");
	expect(body.model).toBe("anthropic/claude-haiku-5.5");
	expect(body.plugins).toEqual([{ id: "web", max_results: 5 }]);
	expect(body.messages.at(-1).content).toBe("instagram PALM Nail Bar Ipanema R. Visconde de Pirajá, 351 - Ipanema");

	globalThis.fetch = mock(async () => Response.json({ choices: [{ message: { content: "nenhum" } }] })) as any;
	expect(await findInstagram(env, b)).toBeUndefined();
	globalThis.fetch = mock(async () => new Response("down", { status: 502 })) as any;
	expect(await findInstagram(env, b)).toBeUndefined();
	expect(await findInstagram({ DB: {} as any }, b)).toBeUndefined(); // no key, no search
});

test("raio-x: handle from the site skips the search; no site → searched, marked as such", async () => {
	const calls: string[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		calls.push(u);
		if (u.startsWith("https://openrouter.ai")) {
			const req = JSON.parse(init.body);
			if (req.plugins) return Response.json({ choices: [{ message: { content: "https://instagram.com/achado.na.busca" } }] });
			return Response.json({ choices: [{ message: { content: "não é json" } }] }); // → plain fallback
		}
		return new Response('<a href="https://instagram.com/do.site">ig</a>'); // the business's site
	}) as any;
	const env = { DB: {} as any, OPENROUTER_API_KEY: "k" };

	const withSite = await raioX(env, { name: "Com Site", distanceM: 10, website: "https://comsite.com.br" }, 0);
	expect(withSite).toContain("📸 *Instagram*\n- https://instagram.com/do.site\n- link no site do negócio");
	expect(calls.filter((u) => u.startsWith("https://openrouter.ai")).length).toBe(1); // only the raio-x, no search

	calls.length = 0;
	const noSite = await raioX(env, { name: "Sem Site", distanceM: 10 }, 1);
	expect(noSite).toContain("📸 *Instagram*\n- https://instagram.com/achado.na.busca\n- achado na busca na web, vale conferir");
	expect(calls.filter((u) => u.startsWith("https://openrouter.ai")).length).toBe(2); // search + raio-x
});

const NOW = Date.parse("2026-11-28T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

test("Apify profile item → followers, posts, how recent, images", () => {
	const item = {
		username: "padaria",
		followersCount: 48_000,
		postsCount: 3524,
		private: false,
		profilePicUrl: "https://cdn/p.jpg",
		profilePicUrlHD: "https://cdn/p-hd.jpg",
		latestPosts: [
			{ timestamp: ago(90), displayUrl: "https://cdn/pinned.jpg" }, // pinned: first in the feed, not the newest
			{ timestamp: ago(3), displayUrl: "https://cdn/new.jpg" },
			{ timestamp: ago(20), displayUrl: "https://cdn/mid.jpg" },
			{ timestamp: null, displayUrl: "https://cdn/child.jpg" },
		],
	};
	expect(fromApify(item, NOW)).toEqual({
		followers: 48_000,
		posts: 3524,
		private: undefined,
		lastPostDays: 3,
		postsLast30d: 2,
		photo: "https://cdn/p-hd.jpg",
		postImages: ["https://cdn/new.jpg", "https://cdn/mid.jpg"],
	});
	expect(fromApify({ error: "not_found", username: "x" })).toBeUndefined();
	expect(fromApify(undefined)).toBeUndefined();
	expect(fromApify({ username: "fechado", private: true, postsCount: 10, latestPosts: [] }, NOW)).toMatchObject({ private: true, lastPostDays: undefined });
});

test("plain raio-x: never Posts or identity, the site is the pitch (a good own site says the gain is small)", () => {
	const b: Business = { name: "Bar do Zé", distanceM: 50, rating: 4.5, reviews: 10, website: "https://bardoze.com.br" };
	const own = { kind: "own" as const, host: "bardoze.com.br", ok: true, https: true, mobile: true, whatsapp: true };
	const quiet = plainRaioX(b, 0, own, { handle: "bardoze", via: "site", followers: 1200, posts: 40, lastPostDays: 45, photo: "data:x" });
	expect(quiet).toContain("📸 *Instagram*\n- https://instagram.com/bardoze\n- 1.200 seguidores · 40 posts\n- último post há 45 dias\n- link no site do negócio");
	expect(quiet).toContain("- tem foto de perfil no Instagram");
	expect(quiet).toEndWith("- *Site*: já tem um site bom; aqui o ganho é menor");
	const none = { kind: "none" as const };
	expect(plainRaioX({ ...b, website: undefined }, 0, none, { handle: "bardoze", via: "site", lastPostDays: 45 })).toEndWith("- *Site*: endereço, horário, fotos e WhatsApp num lugar só");
	expect(quiet).not.toContain("*Posts*");
});

test("raio-x reads the profile via Apify (with APIFY_API_TOKEN): counts in the card, images to the model as data: URLs", async () => {
	let raioxReq: any;
	let apify: { url: string; auth: string; body: any } | undefined;
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.startsWith("https://openrouter.ai")) {
			raioxReq = JSON.parse(init.body);
			return Response.json({ choices: [{ message: { content: "não é json" } }] });
		}
		if (u.startsWith("https://api.apify.com")) {
			apify = { url: u, auth: init.headers.authorization, body: JSON.parse(init.body) };
			const recent = new Date(Date.now() - 2 * 86_400_000).toISOString();
			return Response.json(
				[{ username: "do.site", followersCount: 1200, postsCount: 8, profilePicUrl: "https://cdn/p.jpg", latestPosts: [{ timestamp: recent, displayUrl: "https://cdn/post.jpg" }] }],
				{ status: 201 },
			);
		}
		if (u.startsWith("https://cdn/")) return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } });
		return new Response('<a href="https://instagram.com/do.site">ig</a>');
	}) as any;
	const b: Business = { name: "Com Site", distanceM: 10, website: "https://comsite.com.br", photoCount: 2 };
	const out = await raioX({ DB: {} as any, OPENROUTER_API_KEY: "k", APIFY_API_TOKEN: "apify_t" }, b, 0);
	expect(apify).toEqual({
		url: "https://api.apify.com/v2/acts/apify~instagram-profile-scraper/run-sync-get-dataset-items?timeout=20&maxTotalChargeUsd=0.01",
		auth: "Bearer apify_t", // the token never goes in the URL
		body: { usernames: ["do.site"] },
	});
	expect(out).toContain("📸 *Instagram*\n- https://instagram.com/do.site\n- 1.200 seguidores · 8 posts\n- último post há 2 dias\n- link no site do negócio");
	const user = raioxReq.messages.at(-1).content;
	expect(user.slice(1)).toEqual([
		{ type: "image_url", image_url: { url: "data:image/jpeg;base64,AQID" } },
		{ type: "image_url", image_url: { url: "data:image/jpeg;base64,AQID" } },
	]);
	expect(JSON.parse(user[0].text).instagram).toMatchObject({ seguidores: 1200, posts: 8, dias_desde_o_ultimo_post: 2, imagens: "as 2 últimas imagens: foto de perfil, capa do 1º post mais recente" });

	apify = undefined;
	await raioX({ DB: {} as any, OPENROUTER_API_KEY: "k" }, b, 0);
	expect(apify).toBeUndefined(); // no token, no Apify
});

test("fromModel: the opportunity only cites what the card shows", () => {
	const base = { identidade: ["logo"], site: ["site próprio"], avaliacoes: ["4,5 (100 avaliações)"] };
	const good = { kind: "own" as const, ok: true, https: true, mobile: true, whatsapp: true };
	const site = fromModel(0, "Padaria", JSON.stringify({ ...base, oportunidade: { vertente: "Site", porque: "site desatualizado" } }), undefined, undefined, good);
	expect(site).toEndWith("- *Site*: já tem um site bom; aqui o ganho é menor"); // a good own site: honest about it
	const insta = fromModel(0, "Padaria", JSON.stringify({ ...base, oportunidade: { vertente: "Identidade visual", porque: "clientes chegam pelo Instagram" } }));
	expect(insta).toEndWith("- *Site*: sem Instagram, quem procura no Google só acha telefone e horário"); // no Instagram found: the claim goes
	expect(plainRaioX({ name: "X", rating: 3, reviews: 9, reviewSamples: [{ rating: 1, text: "ruim" }, { rating: 2, text: "ruim" }] } as any, 0, { kind: "none" })).toContain("2 reclamações entre");
});
