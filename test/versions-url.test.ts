import { expect, test } from "bun:test";
import { ensureSchema } from "../src/db.ts";
import app from "../src/index.ts";
import { fakeD1, fakeR2 } from "./helpers.ts";

const ctx = { waitUntil() {}, passThroughOnException() {} } as any;

test("versions on ONE domain: /home-1 and /home-2 while choosing; after the choice both and the old -v2 host go to /", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	const SITES = fakeR2();
	SITES.store.set("sites/padaria/index.html", "<p>versão A</p>");
	SITES.store.set("sites/padaria-v2/index.html", "<p>versão B</p>");
	await DB.prepare(`INSERT INTO site_choices (contact, slug, slug_b, dir_a, dir_b, category, business, at) VALUES ('+55', 'padaria', 'padaria-v2', 'moderno', 'cartaz', 'Padaria', '{}', 1)`).run();
	const env = { DB, SITES } as any;
	const get = (url: string) => app.fetch(new Request(url, { redirect: "manual" }), env, ctx);

	expect(await (await get("https://padaria.heroidobairro.com.br/home-1")).text()).toBe("<p>versão A</p>");
	expect(await (await get("https://padaria.heroidobairro.com.br/home-2")).text()).toBe("<p>versão B</p>");

	// he chose 2: B's files became <slug>, -v2 deleted (choice.ts applyChoice)
	SITES.store.set("sites/padaria/index.html", "<p>versão B</p>");
	SITES.store.delete("sites/padaria-v2/index.html");
	await DB.prepare(`UPDATE site_choices SET chosen = 2`).run();
	for (const p of ["/home-1", "/home-2"]) {
		const r = await get(`https://padaria.heroidobairro.com.br${p}`);
		expect(r.status).toBe(302);
		expect(r.headers.get("location")).toEndWith("/");
	}
	const old = await get("https://padaria-v2.heroidobairro.com.br/"); // a link shared before: no dead end
	expect(old.status).toBe(302);
	expect(old.headers.get("location")).toBe("https://padaria.heroidobairro.com.br/");
	expect(await (await get("https://padaria.heroidobairro.com.br/")).text()).toBe("<p>versão B</p>");
});
