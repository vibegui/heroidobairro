import { afterEach, describe, expect, mock, test } from "bun:test";
import { allow, geoRoute, lojasRoute, parseOsm } from "../src/mapa.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const C = { lat: -22.9668, lon: -43.1795 };
const el = (name: string, tags: Record<string, string> = {}, dLat = 0.001) => ({ lat: C.lat + dLat, lon: C.lon, tags: { name, ...tags } });
let ip = 0;
const req = (path: string, origin?: string) =>
	new Request(`https://heroidobairro.com.br${path}`, { headers: { "cf-connecting-ip": `10.0.0.${++ip}`, ...(origin ? { origin } : {}) } });

describe("parseOsm", () => {
	test("só lojas sem site, sem redes, dentro do raio, da mais perto pra mais longe", () => {
		const out = parseOsm(
			[
				el("Padaria Estrela", { shop: "bakery", opening_hours: "Mo-Sa 06:00-20:00" }, 0.002),
				el("Café da Esquina", { amenity: "cafe", phone: "+55 21 0000-0000" }, 0.001),
				el("Com Site", { shop: "clothes", website: "https://x.com" }),
				el("Com Instagram", { shop: "clothes", "contact:instagram": "x" }),
				el("McDonald's Copacabana", { amenity: "fast_food" }),
				el("Rede Qualquer", { shop: "supermarket", brand: "Rede" }),
				el("Longe Demais", { shop: "bakery" }, 0.02),
				{ lat: C.lat, lon: C.lon, tags: { shop: "bakery" } }, // sem nome
			],
			C.lat,
			C.lon,
			600,
		);
		expect(out.map((l) => l.n)).toEqual(["Café da Esquina", "Padaria Estrela"]);
		expect(out[0]).toMatchObject({ c: "Café", p: 1 });
		expect(out[1]).toMatchObject({ c: "Padaria", h: 1 });
		expect(out[0].d).toBeLessThan(out[1].d);
	});

	test("usa o centro de ways e relations", () => {
		const out = parseOsm([{ center: { lat: C.lat, lon: C.lon }, tags: { name: "Salão", shop: "hairdresser" } }], C.lat, C.lon, 600);
		expect(out).toHaveLength(1);
	});
});

describe("GET /api/lojas", () => {
	test("primeiro espelho que responde ganha; os que falham não derrubam", async () => {
		globalThis.fetch = mock(async (url: any) => {
			if (String(url).includes("overpass-api.de")) return new Response("busy", { status: 504 });
			return Response.json({ elements: [el("Padaria Estrela", { shop: "bakery" })] });
		}) as any;
		const res = await lojasRoute(req(`/api/lojas?lat=${C.lat}&lon=${C.lon}&r=600`), {});
		expect(res.status).toBe(200);
		const j = (await res.json()) as any;
		expect(j.shops.map((s: any) => s.n)).toEqual(["Padaria Estrela"]);
		expect(j.r).toBe(600);
		expect(res.headers.get("cache-control")).toContain("max-age=86400");
	});

	test("todos os espelhos fora → 502 (o navegador cai pro fallback)", async () => {
		globalThis.fetch = mock(async () => new Response("down", { status: 503 })) as any;
		const res = await lojasRoute(req(`/api/lojas?lat=${C.lat}&lon=${C.lon}`), {});
		expect(res.status).toBe(502);
	});

	test("valida lat/lon e limita o raio", async () => {
		expect((await lojasRoute(req("/api/lojas?lat=abc&lon=1"), {})).status).toBe(400);
		let query = "";
		globalThis.fetch = mock(async (_u: any, init: any) => {
			query = decodeURIComponent(String(init.body));
			return Response.json({ elements: [] });
		}) as any;
		await lojasRoute(req(`/api/lojas?lat=${C.lat}&lon=${C.lon}&r=99999`), {});
		expect(query).toContain("around:1000,");
	});

	test("CORS só pro próprio domínio", async () => {
		globalThis.fetch = mock(async () => Response.json({ elements: [] })) as any;
		const ok = await lojasRoute(req(`/api/lojas?lat=${C.lat}&lon=${C.lon}`, "https://heroidobairro.com.br"), {});
		expect(ok.headers.get("access-control-allow-origin")).toBe("https://heroidobairro.com.br");
		const no = await lojasRoute(req(`/api/lojas?lat=${C.lat}&lon=${C.lon}`, "https://evil.example"), {});
		expect(no.headers.get("access-control-allow-origin")).toBeNull();
	});
});

describe("GET /api/geo", () => {
	test("CEP → ViaCEP → Nominatim, com o bairro como rótulo", async () => {
		const urls: string[] = [];
		globalThis.fetch = mock(async (url: any) => {
			const u = String(url);
			urls.push(u);
			if (u.includes("viacep")) return Response.json({ logradouro: "Avenida Atlântica", bairro: "Copacabana", localidade: "Rio de Janeiro", uf: "RJ" });
			return Response.json([{ lat: "-22.9768", lon: "-43.1881" }]);
		}) as any;
		const res = await geoRoute(req("/api/geo?q=22021-001"), {});
		expect(await res.json()).toEqual({ lat: -22.9768, lon: -43.1881, label: "Copacabana" });
		expect(urls[0]).toContain("viacep.com.br/ws/22021001");
		expect(urls.some((u) => u.includes("nominatim"))).toBe(true);
	});

	test("bairro digitado → Nominatim; não achou → lat null (200, não 404)", async () => {
		globalThis.fetch = mock(async () => Response.json([])) as any;
		const res = await geoRoute(req("/api/geo?q=Lugar Que Não Existe"), {});
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ lat: null });
	});
});

test("limite de 30 por minuto por IP", () => {
	const now = 1_000_000;
	for (let i = 0; i < 30; i++) expect(allow("1.2.3.4", now)).toBe(true);
	expect(allow("1.2.3.4", now)).toBe(false);
	expect(allow("1.2.3.4", now + 61_000)).toBe(true);
});
