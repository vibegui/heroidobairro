import { afterEach, expect, test } from "bun:test";
import { encode as encodePng } from "fast-png";
import { balance, grant } from "../src/credits.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { handleIn } from "../src/make.ts";
import { fromApify } from "../src/raiox.ts";
import type { Outbound } from "../src/reply.ts";
import { routed } from "../src/router.ts";
import { fakeD1, fakeR2 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = "+5521999990000";
const png = encodePng({ width: 8, height: 8, data: new Uint8Array(8 * 8 * 4).fill(200), channels: 4, depth: 8 });
const PROFILE = {
	username: "vivaldo.personal",
	fullName: "Vivaldo Lucas",
	biography: "Personal trainer · corrida e força · CREF 000000-G/RJ",
	businessCategoryName: "Personal Trainer",
	followersCount: 1114,
	postsCount: 67,
	private: false,
	profilePicUrlHD: "https://cdn.test/pic.png",
	externalUrl: "https://bio.test/vivs",
	latestPosts: Array.from({ length: 10 }, (_, i) => ({
		timestamp: new Date(Date.UTC(2026, 10, 20 - i)).toISOString(),
		displayUrl: `https://cdn.test/post-${i}.png`,
		caption: i === 0 ? "Treino de corrida pra iniciantes, aula experimental grátis" : `post ${i}`,
	})),
};

/** OpenRouter (router JSON → intent; the generator → bad JSON, so the offline template), Apify, the image CDN. */
function mock(intent: unknown, profile: unknown = PROFILE) {
	const calls = { apify: 0, apifyUrl: "" };
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const u = String(url);
		if (u.includes("api.apify.com")) {
			calls.apify++;
			calls.apifyUrl = u;
			return profile instanceof Response ? profile : Response.json([profile]);
		}
		if (u.startsWith("https://cdn.test/")) return new Response(png, { headers: { "content-type": "image/png" } });
		if (u.startsWith("https://bio.test/"))
			return new Response('<html><head><title>Vivaldo • Personal</title><style>x{}</style></head><body><h1>𝐏𝐞𝐫𝐬𝐨𝐧𝐚𝐥 𝐓𝐫𝐚𝐢𝐧𝐞𝐫</h1><p>Treino individualizado pra adolescentes, atletas e idosos. Consultoria online.</p><a href="https://api.whatsapp.com/send?phone=5521988887777">Seja meu aluno</a></body></html>', { headers: { "content-type": "text/html; charset=utf-8" } });
		const body = JSON.parse(String(init?.body ?? "{}"));
		if (body.response_format) return Response.json({ choices: [{ message: { content: JSON.stringify(intent) } }] });
		return Response.json({ choices: [{ message: { content: "sem json" } }] });
	}) as any;
	return calls;
}

async function setup() {
	const DB = fakeD1();
	await ensureSchema(DB);
	const r2 = fakeR2();
	await grant(DB, C, 3, "promo_builders_day", C);
	return { env: { DB, SITES: r2, OPENROUTER_API_KEY: "k", APIFY_API_TOKEN: "a" } as any, store: r2.store };
}

const run = async (env: any, text: string, history: Message[] = [{ id: 1, contact: C, direction: "in", text, at: 1 }]) => {
	const out: Outbound[] = [];
	await routed(env, text, history, async (m) => void out.push(m), { contact: C, charge: true });
	return out.map((m) => ("text" in m ? m.text : ""));
};

test("handleIn: instagram.com links and @handles, not e-mails", () => {
	expect(handleIn("https://www.instagram.com/_vilucas?hvrq=MWdsM2kwaHQ5NmFvMA==")).toBe("_vilucas");
	expect(handleIn("faz uma landing pro @vivaldo.personal.")).toBe("vivaldo.personal");
	expect(handleIn("manda pra bia@gmail.com")).toBeUndefined();
	expect(handleIn("faz uma landing com o insta dele")).toBeUndefined();
});

test("fromApify with more images keeps the landing's facts: name, category, link in bio, captions", () => {
	const p = fromApify({ ...PROFILE, externalUrl: "https://teamvivs.keepo.bio" }, Date.UTC(2026, 10, 21), 8)!;
	expect(p.postImages).toHaveLength(8);
	expect(p).toMatchObject({ fullName: "Vivaldo Lucas", category: "Personal Trainer", externalUrl: "https://teamvivs.keepo.bio" });
	expect(p.captions![0]).toContain("aula experimental");
});

test("landing from an Instagram: ONE Apify run, the profile's words and photos are the page's facts, 1 credit", async () => {
	const { env, store } = await setup();
	const calls = mock({ action: "make_landing", query: "Vivaldo", feedback: "landing pro Vivaldo, instagram.com/vivaldo.personal" });
	const texts = await run(env, "https://www.instagram.com/vivaldo.personal\n\nVc pode fazer uma landing page pro Vivaldo?");
	expect(calls.apify).toBe(1);
	expect(calls.apifyUrl).toContain("maxTotalChargeUsd=");
	expect(texts[0]).toContain("Tô lendo o Instagram @vivaldo.personal");
	const input = JSON.parse(store.get("sites/vivaldo-lucas/input.json")!);
	expect(input).toMatchObject({ name: "Vivaldo Lucas", category: "Personal Trainer", instagram: "vivaldo.personal", instagramFollowers: 1114 });
	expect(input.info).toContain("CREF 000000-G/RJ");
	expect(input.info).toContain("aula experimental grátis");
	expect(input.instagramPosts).toHaveLength(8);
	// The link in bio (plain fetch, no Firecrawl key here): its words, bold letters made plain, and its WhatsApp.
	expect(input.currentSite.text).toContain("Personal Trainer");
	expect(input.currentSite.text).toContain("adolescentes, atletas e idosos");
	expect(input.whatsapp).toBe("5521988887777");
	expect(input.instagramPosts[0]).toStartWith("https://heroidobairro.com.br/m/");
	const html = store.get("sites/vivaldo-lucas/index.html")!;
	expect(html).toContain("/m/"); // his photos on the page
	expect(texts.at(-1)).toContain("Fiz com o que tá no Instagram @vivaldo.personal");
	expect(await balance(env.DB, C)).toBe(2);
});

test("private, missing or failing Instagram: says so, asks for a description, no page, no credit", async () => {
	for (const [profile, says] of [
		[{ ...PROFILE, private: true, latestPosts: [] }, "é fechado"],
		[{ error: "not_found", username: "x" }, "Não consegui ler"],
		[new Response("down", { status: 502 }), "Não consegui ler"],
	] as const) {
		const { env, store } = await setup();
		mock({ action: "make_landing", query: "Vivaldo", feedback: "landing pro @vivaldo.personal" }, profile);
		const texts = await run(env, "faz uma landing pro @vivaldo.personal");
		expect(texts.at(-1)).toContain(says);
		expect(texts.at(-1)).toContain("Nenhum crédito foi gasto");
		expect([...store.keys()].some((k) => k.startsWith("sites/"))).toBe(false);
		expect(await balance(env.DB, C)).toBe(3);
	}
});

test("\"com o insta dele\" with no handle anywhere asks for it; the handle from a message before is used", async () => {
	const { env, store } = await setup();
	mock({ action: "make_landing", query: "Vivaldo", feedback: "faz uma landing com o insta dele" });
	expect((await run(env, "faz uma landing com o insta dele"))[0]).toContain("Me manda o @");
	expect(store.size).toBe(0);

	const calls = mock({ action: "make_landing", query: "Vivaldo", feedback: "faz uma landing com o insta dele" });
	const history: Message[] = [
		{ id: 1, contact: C, direction: "in", text: "@vivaldo.personal", at: 1 },
		{ id: 2, contact: C, direction: "out", text: "O que você quer fazer com esse perfil?", at: 2 },
		{ id: 3, contact: C, direction: "in", text: "faz uma landing com o insta dele", at: 3 },
	];
	await run(env, "faz uma landing com o insta dele", history);
	expect(calls.apify).toBe(1);
	expect(store.has("sites/vivaldo-lucas/input.json")).toBe(true);
});

test("the cover is picked by vision: the post that shows the service goes first (post-0 is the hero), a failure keeps the order", async () => {
	const { env, store } = await setup();
	const shade = (i: number) => encodePng({ width: 8, height: 8, data: new Uint8Array(8 * 8 * 4).fill(10 + i), channels: 4, depth: 8 });
	let capa: unknown = 4;
	const asked: any[] = [];
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const u = String(url);
		if (u.includes("api.apify.com")) return Response.json([{ ...PROFILE, externalUrl: undefined }]);
		const post = /post-(\d+)\.png$/.exec(u)?.[1];
		if (u.startsWith("https://cdn.test/")) return new Response(post ? shade(Number(post)) : png, { headers: { "content-type": "image/png" } });
		const body = JSON.parse(String(init?.body ?? "{}"));
		const first = body.messages[0].content;
		if (Array.isArray(first) && first[0].text.includes("melhor capa")) {
			asked.push(first);
			return Response.json({ choices: [{ message: { content: JSON.stringify({ capa }) } }] });
		}
		return Response.json({ choices: [{ message: { content: "sem json" } }] });
	}) as any;
	const { instagramInput } = await import("../src/make.ts");
	const base = { name: "Vivaldo", category: "Personal", info: "" } as any;

	await instagramInput(env, "vivaldo.personal", base);
	expect(asked[0].filter((c: any) => c.type === "image_url")).toHaveLength(8);
	expect(asked[0][0].text).toContain("Personal Trainer");
	const post0 = () => [...store.entries()].find(([k]) => /^brands\/.+\/post-0\./.test(k))![1];
	expect(post0()).toBe(String(shade(3))); // "capa": 4 → the 4th newest post
	expect([...store.entries()].find(([k]) => /\/post-3\./.test(k))![1]).toBe(String(shade(2)));

	capa = "nenhuma"; // unusable answer: newest first, as before
	store.clear();
	await instagramInput(env, "vivaldo.personal", base);
	expect(post0()).toBe(String(shade(0)));
});
