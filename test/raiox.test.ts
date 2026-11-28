import { afterEach, expect, mock, test } from "bun:test";
import type { Business } from "../src/places.ts";
import { checkSite, classify, fromModel, instagramHandle, plainRaioX } from "../src/raiox.ts";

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
	expect(plainRaioX(complaint, 0, own, "salaodaana")).toBe(
		[
			"*1. Salão da Ana*",
			"🎨 *Identidade visual*\n- 6 fotos no Google\n- 1 postada pelo próprio negócio",
			"🌐 *Site*\n- site próprio (salaodaana.com.br)\n- não adaptado ao celular\n- sem botão de WhatsApp",
			"📸 *Instagram*\n- @salaodaana",
			"⭐ *Avaliações*\n- 3,9 (40 avaliações)\n- 1 reclamação entre as avaliações em destaque",
			"👉 *Oportunidade*\n- *Sistema interno*: resolver o que os clientes reclamam",
		].join("\n\n"),
	);
	expect(plainRaioX(b, 1, { kind: "none" })).toEndWith("- *Site*: endereço, horário, fotos e WhatsApp num lugar só");
	expect(plainRaioX(b, 2, own)).toEndWith("- *Posts*: o negócio não aparece no Instagram");
});

test("model JSON → layout; off-shape → undefined (plain fallback)", () => {
	const json = JSON.stringify({
		identidade: ["painel com logo KiSucos", "paredes amarelas."],
		site: ["não tem site"],
		instagram: ["não encontrado"],
		avaliacoes: ["4,0 (16 avaliações)", "elogiam: pratos fartos", "reclamam: cobrança errada"],
		oportunidade: { vertente: "Sistema interno", porque: "cobrança errada no caixa gerou 1 estrela." },
	});
	expect(fromModel(2, "KiSucos", "Aqui está:\n```json\n" + json + "\n```")).toBe(
		[
			"*3. KiSucos*",
			"🎨 *Identidade visual*\n- painel com logo KiSucos\n- paredes amarelas",
			"🌐 *Site*\n- não tem site",
			"📸 *Instagram*\n- não encontrado",
			"⭐ *Avaliações*\n- 4,0 (16 avaliações)\n- elogiam: pratos fartos\n- reclamam: cobrança errada",
			"👉 *Oportunidade*\n- *Sistema interno*: cobrança errada no caixa gerou 1 estrela",
		].join("\n\n"),
	);
	expect(fromModel(0, "X", "não é json")).toBeUndefined();
	expect(fromModel(0, "X", JSON.stringify({ ...JSON.parse(json), oportunidade: { vertente: "Marketing" } }))).toBeUndefined();
	expect(fromModel(0, "X", JSON.stringify({ ...JSON.parse(json), site: [] }))).toBeUndefined();
});
