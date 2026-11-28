import { afterEach, expect, mock, test } from "bun:test";
import type { Business } from "../src/places.ts";
import { raioXWithInstagram } from "../src/raiox.ts";
import { copyrightYear, pageExcerpt, type Scrape, scoreSite, scrapeSite, siteContent, sitePhotos, siteWhatsapp, withProblems } from "../src/sitecheck.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const NOW = Date.parse("2026-11-28T12:00:00Z");
const LONG = "Pães artesanais, bolos e salgados feitos todo dia no forno a lenha desde 1987. ".repeat(8);

const good: Scrape = {
	url: "https://padariadoze.com.br/",
	status: 200,
	markdown: `# Padaria do Zé\n${LONG}\n![fachada](a.jpg) ![pão](b.jpg) ![bolo](c.jpg)\nRua das Flores, 10 - Tijuca\n(21) 99999-0000\nHorário: seg a sáb, 7h às 20h\n© 2026 Padaria do Zé`,
	html: '<meta name="viewport" content="width=device-width"><a href="https://wa.me/5521999990000">zap</a>',
	links: ["https://wa.me/5521999990000"],
};

test("checklist: a complete site scores 10 with no problems", () => {
	const c = scoreSite(good, NOW);
	expect(c.score).toBe(10);
	expect(c.problems).toEqual([]);
	expect(c.host).toBe("padariadoze.com.br");
});

test("checklist: the heaviest gaps come first, max 3, score from the weights", () => {
	const bad: Scrape = { url: "http://velha.com.br/", status: 200, markdown: `# Bar Velho\n${LONG}\n© 2015 Bar Velho`, html: "<p>oi</p>", links: [] };
	const c = scoreSite(bad, NOW);
	// passes only content (0,5) → 1 (floor for a site that opens)
	expect(c.score).toBe(1);
	expect(c.problems).toEqual(["não se adapta ao celular: o cliente precisa dar zoom", 'sem cadeado (HTTPS): o navegador avisa "não seguro"', "nenhum botão de WhatsApp: o cliente tem que copiar o número"]);
	expect(c.checks).toMatchObject({ online: true, mobile: false, https: false, whatsapp: false, fresh: false, content: true });

	const noFooter = scoreSite({ ...good, markdown: good.markdown.replace("© 2026 Padaria do Zé", "© 2019 Padaria do Zé") }, NOW);
	expect(noFooter.score).toBe(9); // 9,5 floors: a 10 has nothing left to fix
	expect(noFooter.problems).toEqual(["parece abandonado: o rodapé ainda diz © 2019"]);
});

test("checklist: not opening, parked or empty → 0", () => {
	expect(scoreSite({ ...good, status: 503 }, NOW)).toMatchObject({ score: 0, problems: ["o site não abre (erro 503)"], checks: { online: false } });
	expect(scoreSite({ ...good, markdown: "# Site em construção\nVolte em breve!" }, NOW).score).toBe(0);
	expect(scoreSite({ ...good, markdown: "oi" }, NOW).score).toBe(0);
});

test("copyright year: the newest one", () => {
	expect(copyrightYear("© 2018 - 2021 Loja")).toBe(2021);
	expect(copyrightYear("Copyright 2017. &copy; 2019")).toBe(2019);
	expect(copyrightYear("desde 1987")).toBeUndefined();
});

test("model problems win, the checklist fills up to 3; offline keeps its own", () => {
	const c = { ...scoreSite({ ...good, html: "" }, NOW), at: NOW };
	expect(withProblems(c, ["cardápio só em PDF.", "", 3]).problems).toEqual(["cardápio só em PDF", "não se adapta ao celular: o cliente precisa dar zoom"]);
	expect(withProblems(c, undefined)).toBe(c);
	const off = { ...scoreSite({ ...good, status: 404 }, NOW), at: NOW };
	expect(withProblems(off, ["a", "b", "c"]).problems).toEqual(["o site não abre (erro 404)"]);
});

test("page excerpt drops image and link URLs", () => {
	expect(pageExcerpt({ ...good, markdown: "![x](https://a/b.jpg) [Cardápio](https://c/d.pdf)\n\n\n\nfim" })).toBe("[imagem] Cardápio\n\nfim");
});

test("scrapeSite: Firecrawl v2 as a phone, key in the header; no key → no call; failure → undefined", async () => {
	let req: { url: string; auth: string; body: any } | undefined;
	globalThis.fetch = mock(async (url: any, init: any) => {
		req = { url: String(url), auth: init.headers.authorization, body: JSON.parse(init.body) };
		return Response.json({ success: true, data: { markdown: "# Oi", rawHtml: "<p>", links: ["https://wa.me/1"], screenshot: "https://fc/shot.png", metadata: { url: "https://x.com.br/", statusCode: 200, title: " Oi " } } });
	}) as any;
	const env = { DB: {} as any, FIRECRAWL_API_KEY: "fc-k" };
	expect(await scrapeSite(env, "http://x.com.br")).toEqual({ url: "https://x.com.br/", status: 200, markdown: "# Oi", html: "<p>", links: ["https://wa.me/1"], screenshot: "https://fc/shot.png", title: "Oi", description: undefined });
	expect(req).toMatchObject({ url: "https://api.firecrawl.dev/v2/scrape", auth: "Bearer fc-k", body: { url: "http://x.com.br", mobile: true } });

	globalThis.fetch = mock(async () => Response.json({ success: false, error: "boom" }, { status: 500 })) as any;
	expect(await scrapeSite(env, "http://x.com.br")).toBeUndefined();
	req = undefined;
	expect(await scrapeSite({ DB: {} as any }, "http://x.com.br")).toBeUndefined();
	expect(req).toBeUndefined();
});

test("raio-x with Firecrawl: 🌐 shows the score + the model's problems, the print goes to the model last", async () => {
	let raioxReq: any;
	const model = {
		identidade: ["letreiro vermelho na fachada"],
		site: ["tem site"],
		site_problemas: ["cardápio só em PDF", "letra miúda no celular", "foto da fachada borrada"],
		avaliacoes: ["4,6 (212 avaliações)"],
		oportunidade: { vertente: "Site", porque: "o site atual afasta quem chega pelo celular" },
	};
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.startsWith("https://api.firecrawl.dev"))
			return Response.json({ success: true, data: { markdown: `# Padaria\n${LONG}\nRua X, 1`, rawHtml: "<p></p>", links: [], screenshot: "https://fc/shot.png", metadata: { url: "http://padaria.com.br/", statusCode: 200 } } });
		if (u === "https://fc/shot.png") return new Response(new Uint8Array([9]), { headers: { "content-type": "image/png" } });
		if (u.startsWith("https://openrouter.ai")) {
			const body = JSON.parse(init.body);
			if (body.plugins) return Response.json({ choices: [{ message: { content: "nenhum" } }] });
			raioxReq = body;
			return Response.json({ choices: [{ message: { content: JSON.stringify(model) } }] });
		}
		return new Response("<html></html>"); // checkSite's own fetch
	}) as any;
	const b: Business = { name: "Padaria", distanceM: 50, website: "http://padaria.com.br" };
	const r = await raioXWithInstagram({ DB: {} as any, OPENROUTER_API_KEY: "k", FIRECRAWL_API_KEY: "fc" }, b, 0);
	// https ✗ mobile ✗ whatsapp ✗ phone ✗ address ✓ hours ✗ photos ✗ content ✓ fresh ✓ → 2
	expect(r.text).toContain("🌐 *Site*\n- site próprio, nota 2/10 (padaria.com.br)\n- cardápio só em PDF\n- letra miúda no celular\n- foto da fachada borrada");
	expect(r.siteCheck).toMatchObject({ score: 2, problems: model.site_problemas });
	const user = raioxReq.messages.at(-1).content;
	expect(user.at(-1)).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,CQ==" } });
	expect(JSON.parse(user[0].text).site.critica).toMatchObject({ nota: 2, print_no_celular: "a última imagem" });
});

test("raio-x with Firecrawl, no model: the checklist's problems, and a weak site is the opportunity", async () => {
	globalThis.fetch = mock(async (url: any) =>
		String(url).startsWith("https://api.firecrawl.dev")
			? Response.json({ success: true, data: { markdown: `# Bar\n${LONG}`, rawHtml: "", links: [], metadata: { url: "http://bar.com.br/", statusCode: 200 } } })
			: new Response("<html></html>"),
	) as any;
	const r = await raioXWithInstagram({ DB: {} as any, FIRECRAWL_API_KEY: "fc" }, { name: "Bar", distanceM: 5, website: "http://bar.com.br", rating: 4.5, reviews: 30 }, 0);
	expect(r.text).toContain("🌐 *Site*\n- site próprio, nota 1/10 (bar.com.br)\n- não se adapta ao celular");
	expect(r.text).toEndWith("- *Site*: o site atual tira nota 1/10");
});

test("siteContent: the page text, its real photos and its WhatsApp for the new site; nothing from a site that doesn't open", () => {
	const page: Scrape = {
		...good,
		title: "Padaria do Zé",
		description: "Pão na Tijuca",
		markdown: `${good.markdown}\n![](https://padariadoze.com.br/img/sonho.jpg) ![](https://padariadoze.com.br/img/logo.png) ![](https://padariadoze.com.br/icons/whatsapp.png) ![](https://padariadoze.com.br/a.svg) ![](http://padariadoze.com.br/b.jpg) ![](https://padariadoze.com.br/img/sonho.jpg)`,
		html: '<a href="https://api.whatsapp.com/send?text=oi&phone=21988887777">zap</a>',
		links: [],
	};
	expect(sitePhotos(page)).toEqual(["https://padariadoze.com.br/img/sonho.jpg"]);
	expect(siteWhatsapp(page)).toBe("5521988887777");
	expect(siteWhatsapp({ ...page, html: '<a href="https://wa.me/552133334444">fixo</a>' })).toBeUndefined(); // a landline isn't a WhatsApp
	const c = siteContent(page);
	expect(c).toMatchObject({ url: "https://padariadoze.com.br/", title: "Padaria do Zé", description: "Pão na Tijuca", whatsapp: "5521988887777", photos: ["https://padariadoze.com.br/img/sonho.jpg"] });
	expect(c!.text).toContain("forno a lenha desde 1987");
	expect(c!.text).not.toContain("](");
	expect(siteContent({ ...page, markdown: "# Em construção\nSite em construção", status: 200 })).toBeUndefined();
	expect(siteContent({ ...page, status: 404 })).toBeUndefined();
});
