import { afterEach, expect, test } from "bun:test";
import { balance, grant } from "../src/credits.ts";
import { directionStats, pendingChoice } from "../src/choice.ts";
import { ensureSchema, type Message } from "../src/db.ts";
import { saveNearby } from "../src/pick.ts";
import type { Outbound } from "../src/reply.ts";
import { routed } from "../src/router.ts";
import { generateTwoAndPublish } from "../src/site/generate.ts";
import { replyText } from "../src/tyxter.ts";
import { fakeD1 } from "./helpers.ts";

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
		} as any,
	};
}

test("tap on the versions list → [escolheu a versão N]", () => {
	expect(replyText({ id: "versao:2", title: "2. Versão 2" })).toBe("[escolheu a versão 2]");
});

test("two versions: 1 credit, different directions; B failing to store → A alone; taken slug → suffix for both", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	await grant(DB, C, 2, "promo_builders_day", C);
	const { SITES, store } = r2();
	const biz = { name: "Bar do Zé", category: "Bar", whatsapp: "21999998888" } as any;
	const { a, b } = await generateTwoAndPublish({ DB, SITES } as any, biz, { contact: C });
	expect([a.slug, b?.slug]).toEqual(["bar-do-ze", "bar-do-ze-v2"]);
	expect(a.personality).not.toBe(b?.personality);
	expect(await balance(DB, C)).toBe(1);
	// Taken (its -v2 too): both get the same suffix.
	const again = await generateTwoAndPublish({ DB, SITES } as any, biz, {});
	expect(again.a.slug).toMatch(/^bar-do-ze-[a-f0-9]{4}$/);
	expect(again.b?.slug).toBe(`${again.a.slug}-v2`);
	// B's put fails: A goes alone.
	const put = SITES.put;
	SITES.put = async (k: string, v: string) => (k.includes("-v2/") ? Promise.reject(new Error("r2 down")) : put(k, v));
	const alone = await generateTwoAndPublish({ DB, SITES } as any, { ...biz, name: "Bar Luiz" }, {});
	expect(alone.b).toBeUndefined();
	expect(store.has("sites/bar-luiz/index.html")).toBe(true);
});

test("router: choose_version picks; an edit while choosing asks to choose first", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	await grant(DB, C, 2, "promo_builders_day", C);
	const { SITES, store } = r2();
	const env = { DB, SITES, OPENROUTER_API_KEY: "k" } as any;
	await saveNearby(DB, C, [{ name: "Bar do Zé", category: "Bar" }] as any);
	let intent: unknown = { action: "edit_site", feedback: "muda a cor pra azul" };
	globalThis.fetch = (async (_u: string, init: RequestInit) => {
		const body = JSON.parse(String(init.body));
		return Response.json({ choices: [{ message: { content: body.response_format ? JSON.stringify(intent) : "ok" } }] });
	}) as any;
	// The two versions + the pending choice, as a pick leaves them.
	const out: Outbound[] = [];
	const conv = (t: string): Message[] => [{ id: 1, contact: C, direction: "in", text: t, at: 1 }];
	const send = async (m: Outbound) => void out.push(m);
	const { reply } = await import("../src/reply.ts");
	await reply(env, "[escolheu o negócio 1: 1. Bar do Zé]", conv("[escolheu o negócio 1: 1. Bar do Zé]"), send, { contact: C, charge: true });
	expect(await pendingChoice(DB, C)).not.toBeNull();

	out.length = 0;
	expect(await routed(env, "muda a cor pra azul", conv("muda a cor pra azul"), send, { contact: C, charge: true })).toBe(true);
	expect(out).toEqual([{ text: expect.stringContaining("qual das duas versões") }]);

	out.length = 0;
	intent = { action: "choose_version", business_index: 2 };
	expect(await routed(env, "a de cor escura ficou mais a cara dele", conv("a de cor escura ficou mais a cara dele"), send, { contact: C, charge: true })).toBe(true);
	expect(out[0]).toEqual({ text: "Fechado, a *versão 2* virou o site de *Bar do Zé* ✅" });
	expect(await pendingChoice(DB, C)).toBeNull();
	expect(store.has("sites/bar-do-ze-v2/index.html")).toBe(false);
	const stats = await directionStats(DB);
	expect(stats.reduce((n, s) => n + s.won, 0)).toBe(1);
	expect(stats.reduce((n, s) => n + s.shown, 0)).toBe(2);
	expect(stats.every((s) => s.category === "Bar")).toBe(true);
});

test("sweep: ONE '1 ou 2?' after ~2h if quiet; after ~20h A is taken (auto, not a preference) and the followup is due", async () => {
	const { sweepChoices, NUDGE_AFTER_MS, AUTO_CHOOSE_AFTER_MS, saveChoice, directionStats } = await import("../src/choice.ts");
	const { sendFollowups } = await import("../src/followup.ts");
	const DB = fakeD1();
	await ensureSchema(DB);
	const { SITES, store } = r2();
	const sent: string[] = [];
	globalThis.fetch = (async (_u: string, init: RequestInit) => {
		const b = JSON.parse(String(init.body ?? "{}"));
		if (b.message?.text?.body) sent.push(b.message.text.body);
		return Response.json({ id: "m1", status: "sent" });
	}) as any;
	const env = { DB, SITES, TYXTER_API_KEY: "t", TYXTER_PHONE_NUMBER_ID: "p" } as any;
	const t0 = Date.now() - NUDGE_AFTER_MS - 60_000;
	(DB as any).raw.prepare("INSERT INTO messages (contact, direction, text, at) VALUES (?, 'in', 'faz o 1', ?)").run(C, t0 - 1000);
	const pub = (slug: string, personality: string) => ({ slug, url: "", preview_url: "", source: "template", sections: [], personality }) as any;
	store.set("sites/bar-do-ze-v2/index.html", "<b>");
	await saveChoice(DB, C, { name: "Bar do Zé", category: "Bar" } as any, pub("bar-do-ze", "letreiro"), pub("bar-do-ze-v2", "neon"));
	(DB as any).raw.prepare("UPDATE site_choices SET at = ?").run(t0);

	expect(await sweepChoices(env)).toEqual({ nudged: 1, auto: 0 });
	expect(sent.some((t) => t.startsWith("Qual das duas ficou melhor? 1 ou 2?"))).toBe(true);
	expect(await sweepChoices(env)).toEqual({ nudged: 0, auto: 0 }); // never twice

	// ~20h later, still no choice: A is the site, the -v2 is gone, the deal opens and the followup is due now.
	const late = t0 + AUTO_CHOOSE_AFTER_MS + 60_000;
	expect(await sweepChoices(env, late)).toEqual({ nudged: 0, auto: 1 });
	expect(await pendingChoice(DB, C)).toBeNull();
	expect(store.has("sites/bar-do-ze-v2/index.html")).toBe(false);
	expect(await directionStats(DB)).toEqual([]); // auto isn't a preference
	sent.length = 0;
	expect(await sendFollowups(env, late)).toBe(1);
	expect(sent[0]).toContain("Bora levar o site da *Bar do Zé* pro dono");
});
