// The 30/nov self-critique (deco.chat epic ad98c04f): each case replays the conversation that went wrong.
import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { pendingChoice } from "../src/choice.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { superseded } from "../src/index.ts";
import { brandName, saveNearby } from "../src/pick.ts";
import { plainRaioX } from "../src/raiox.ts";
import type { Outbound } from "../src/reply.ts";
import { routed, saidSinceChoice } from "../src/router.ts";
import { generateTwoAndPublish } from "../src/site/generate.ts";
import { fakeD1, toolReply } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});
const C = "+5521999990000";

function r2() {
	const store = new Map<string, string>();
	return {
		store,
		SITES: {
			head: async (k: string) => (store.has(k) ? {} : null),
			put: async (k: string, body: string) => void store.set(k, body),
			get: async (k: string) => (store.has(k) ? { text: async () => store.get(k)!, json: async () => JSON.parse(store.get(k)!), arrayBuffer: async () => new ArrayBuffer(0) } : null),
			delete: async (k: string | string[]) => void [k].flat().forEach((x) => store.delete(x)),
			list: async ({ prefix }: { prefix: string }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
		} as any,
	};
}

const m = (id: number, direction: "in" | "out", text: string): Message => ({ id, contact: C, direction, text, at: id });

test("Gabriel: 'ficou muito ruim' asks; the brief after it (or 'refaz do zero') redoes both versions, free, in new directions, max 2", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	await grant(DB, C, 2, "promo_builders_day", C);
	const { SITES, store } = r2();
	const env = { DB, SITES } as any;
	const biz = { name: "La Bela Padaria e Confeitaria", category: "Padaria", whatsapp: "21999998888", placeId: "p1" } as any;
	await saveNearby(DB, C, [biz]);
	// the two versions, as after the pick
	const { a, b } = await generateTwoAndPublish(env, biz, { contact: C });
	await DB.prepare(`INSERT INTO site_choices (contact, slug, slug_b, dir_a, dir_b, category, business, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
		.bind(C, a.slug, b!.slug, a.personality, b!.personality, "Padaria", JSON.stringify(biz), Date.now())
		.run();
	expect(await balance(DB, C)).toBe(1);
	const list = m(1, "out", "Qual das duas você gostou mais? A que você escolher vira o site, e aí eu monto a proposta pro dono.");

	// the brief after "ficou muito ruim": everything he said since the list (the agent calls redo_versions)
	const brief = "- mais moderna e limpa\n- use essa como inspiração, não copie https://www.donadeola.com.br/";
	const history = [list, m(2, "in", "ficou muito ruim"), m(3, "out", "Poxa! Me conta o que pegou?"), m(4, "in", brief)];
	expect(saidSinceChoice(brief, history)).toBe(`ficou muito ruim\n${brief}`);
	expect(saidSinceChoice("refaça do zero", [list, m(5, "in", "refaça do zero")])).toBe("refaça do zero");
	globalThis.fetch = (async (_u: string, init: RequestInit) => {
		const body = JSON.parse(String(init.body));
		return body.tools ? toolReply({ action: "redo_versions" }) : Response.json({ choices: [{ message: { content: "sem json" } }] });
	}) as any;
	env.OPENROUTER_API_KEY = "k";

	const out: Outbound[] = [];
	const send = async (o: Outbound) => void out.push(o);
	const texts = () => out.map((o) => ("text" in o ? o.text : ""));
	expect(await routed(env, brief, history, send, { contact: C, charge: true })).toBe(true);
	expect(texts()[0]).toContain("refazer o site de *La Bela Padaria e Confeitaria* do zero");
	expect(texts().join("\n")).not.toContain("qual das duas versões ficou melhor: 1 ou 2? Aí eu ajusto"); // no CHOOSE_FIRST loop
	const c = (await pendingChoice(DB, C))!;
	expect(c.slug).toBe(a.slug); // same two links
	expect([c.dir_a, c.dir_b]).not.toContain(a.personality); // new directions
	expect([c.dir_a, c.dir_b]).not.toContain(b!.personality);
	expect(await balance(DB, C)).toBe(1); // free
	expect(store.has(`sites/${a.slug}/index.html`) && store.has(`sites/${b!.slug}/index.html`)).toBe(true);

	// twice more: the 3rd is refused, he picks and adjusts instead
	out.length = 0;
	await routed(env, "refaz do zero", [list, m(7, "in", "refaz do zero")], send, { contact: C, charge: true });
	out.length = 0;
	await routed(env, "refaz do zero", [list, m(8, "in", "refaz do zero")], send, { contact: C, charge: true });
	expect(texts()[0]).toContain("Já refiz o site");
});

test("bursts: the older of two messages seconds apart is superseded (the newer one answers both)", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	const env = { DB } as any;
	const add = (t: string) => DB.prepare(`INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', ?, ?)`).bind(C, t, Date.now()).run();
	await add("A foto no hero nao ficou tao legal");
	const first = superseded(env, C, "A foto no hero nao ficou tao legal", 30);
	await add("Ficou pequeno");
	expect(await first).toBe(true);
	expect(await superseded(env, C, "Ficou pequeno", 30)).toBe(false);
	expect(await superseded(env, C, "A foto no hero nao ficou tao legal", 0)).toBe(false); // off outside the queue
});

test("Places names lose the SEO tail; the raio-x pitch is always the site, never posts", () => {
	expect(brandName("BIG BOX 211 Asa Norte: Adega, Açougue, Hortifruti, Brasília DF")).toBe("BIG BOX 211 Asa Norte");
	expect(brandName("Aldeia do Bispo - Padaria Artesanal")).toBe("Aldeia do Bispo");
	expect(brandName("Bar do Zé")).toBe("Bar do Zé");
	const card = plainRaioX({ name: "Bar", distanceM: 10, rating: 4.5, reviews: 9 } as any, 0, { kind: "own", host: "bar.com", ok: true, https: true, mobile: true, whatsapp: true } as any);
	expect(card).not.toContain("*Posts*");
	expect(card).not.toMatch(/Oportunidade\*\n- \*Identidade/);
});
