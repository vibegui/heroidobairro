// API do mapa da landing (#mapa em public/index.html):
//   GET /api/lojas?lat=&lon=&r=600 → lojas com nome e sem site num raio, pra pintar o mapa inteiro
//   GET /api/geo?q=               → CEP ou bairro → coordenadas
// O navegador chamava o Overpass público direto e ele cai toda hora; aqui a busca roda no
// servidor, em vários espelhos ao mesmo tempo, com cache de 24 h (Cache API) e um limite por IP.
// O mapa precisa de TODAS as lojas do raio (o Places devolve no máximo 20), então a fonte é o
// OpenStreetMap, a mesma do fallback do bot (searchOsm em places.ts).

import { cepIn, distance, geocodeText, osmLabel } from "./places.ts";

export interface Loja {
	n: string; // nome
	c: string; // categoria em português
	lat: number;
	lon: number;
	d: number; // metros do ponto buscado
	h?: 1; // tem horário no mapa
	p?: 1; // tem telefone no mapa
}

const MIRRORS = [
	"https://overpass-api.de/api/interpreter",
	"https://maps.mail.ru/osm/tools/overpass/api/interpreter",
	"https://overpass.private.coffee/api/interpreter",
];
const UA = "HeroiDoBairro/1.0 (+https://heroidobairro.com.br)";
const DAY = 86_400;
const ORIGINS = new Set(["https://heroidobairro.com.br", "https://www.heroidobairro.com.br", "https://builders-day-2026.deco-ceo.workers.dev"]);

// Redes e franquias: não são o "comércio do bairro" que a gente quer mostrar.
const WEB = ["website", "contact:website", "url", "contact:instagram", "instagram", "contact:facebook", "facebook"];
const CHAINS = [
	"mcdonald", "burger king", "bob's", "subway", "habib", "starbucks", "spoleto", "giraffas", "kfc", "domino", "pizza hut",
	"china in box", "casas bahia", "magazine luiza", "magalu", "americanas", "drogasil", "raia", "pacheco", "venancio",
	"drogaria são paulo", "boticário", "natura", "cacau show", "kopenhagen", "havaianas", "renner", "c&a", "riachuelo", "zara",
	"hering", "centauro", "itaú", "bradesco", "santander", "caixa", "banco do brasil", "carrefour", "pão de açúcar", "zona sul",
	"prezunic", "guanabara", "hortifruti", "mundial", "assaí", "chiquinho", "amor aos pedaços", "rei do mate",
	"casa do pão de queijo", "polis sucos", "bibi sucos", "cvc", "localiza", "óticas carol", "chilli beans", "ri happy",
	"kalunga", "ipiranga", "shell", "petrobras", "br mania", "oxxo",
];

/** Elementos do Overpass → lojas sem site, sem redes, dentro do raio, da mais perto pra mais longe. */
export function parseOsm(elements: any[], lat: number, lon: number, r: number): Loja[] {
	const out: Loja[] = [];
	for (const e of elements) {
		const t = e?.tags ?? {};
		if (!t.name || WEB.some((k) => t[k]) || t.brand || t["brand:wikidata"]) continue;
		const name = `${String(t.name).toLowerCase()} `;
		if (CHAINS.some((c) => name.includes(c))) continue;
		const la = e.lat ?? e.center?.lat;
		const lo = e.lon ?? e.center?.lon;
		if (typeof la !== "number" || typeof lo !== "number") continue;
		const d = distance(lat, lon, la, lo);
		if (d > r) continue;
		const loja: Loja = { n: t.name, c: osmLabel(t.amenity ?? t.shop ?? t.craft) ?? "Comércio", lat: la, lon: lo, d };
		if (t.opening_hours) loja.h = 1;
		if (t.phone || t["contact:phone"]) loja.p = 1;
		out.push(loja);
	}
	return out.sort((a, b) => a.d - b.d);
}

/** Pergunta a todos os espelhos ao mesmo tempo e fica com a primeira resposta boa. */
export async function lojasNear(lat: number, lon: number, r: number): Promise<Loja[]> {
	const around = `(around:${r},${lat},${lon})`;
	const query = `[out:json][timeout:20];(
		nwr["name"]["shop"]${around};
		nwr["name"]["amenity"~"^(cafe|restaurant|bar|fast_food|pharmacy|ice_cream)$"]${around};
		nwr["name"]["craft"]${around};
	);out center tags;`;
	const ask = async (url: string) => {
		const res = await fetch(url, {
			method: "POST",
			signal: AbortSignal.timeout(20_000),
			headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded", "user-agent": UA },
			body: `data=${encodeURIComponent(query)}`,
		});
		if (!res.ok) throw new Error(`overpass ${res.status}`);
		const elements = ((await res.json()) as { elements?: any[] }).elements;
		if (!Array.isArray(elements)) throw new Error("overpass: sem elements");
		return elements;
	};
	return parseOsm(await Promise.any(MIRRORS.map(ask)), lat, lon, r);
}

/** CEP ou bairro → coordenadas. Google (quando tem chave), senão ViaCEP + Nominatim. */
export async function geoLookup(env: { GOOGLE_PLACES_API_KEY?: string }, q: string): Promise<{ lat: number; lon: number; label: string } | null> {
	const text = q.trim().slice(0, 120);
	if (text.length < 3) return null;
	const cep = cepIn(text);
	let label = text.split(",")[0].trim();
	let query = text;
	if (cep) {
		const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(6_000), headers: { "user-agent": UA } });
		const v = res.ok ? ((await res.json()) as any) : null;
		if (!v || v.erro) return null;
		label = v.bairro || v.logradouro || v.localidade;
		query = [v.logradouro, v.bairro, v.localidade, v.uf].filter(Boolean).join(", ");
	}
	const google = await geocodeText(env, cep ? `${cep.slice(0, 5)}-${cep.slice(5)}` : text);
	if (google) return { lat: google.latitude, lon: google.longitude, label };
	const nominatim = async (q: string) => {
		const res = await fetch(
			`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(q)}`,
			{ signal: AbortSignal.timeout(8_000), headers: { "user-agent": UA } },
		);
		const j = res.ok ? ((await res.json()) as any[]) : [];
		return j[0] ? { lat: Number.parseFloat(j[0].lat), lon: Number.parseFloat(j[0].lon) } : null;
	};
	const hit = (await nominatim(query)) ?? (cep ? await nominatim(query.split(", ").slice(1).join(", ")) : null);
	return hit ? { ...hit, label } : null;
}

// Limite simples por IP, por isolate (barato; não é à prova de tudo, só segura abuso bobo).
const hits = new Map<string, { n: number; until: number }>();
export function allow(ip: string, now = Date.now(), max = 30): boolean {
	const h = hits.get(ip);
	if (!h || h.until < now) {
		if (hits.size > 5_000) hits.clear();
		hits.set(ip, { n: 1, until: now + 60_000 });
		return true;
	}
	return ++h.n <= max;
}

function json(body: unknown, req: Request, status = 200, maxAge = 0): Response {
	const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": maxAge ? `public, max-age=${maxAge}` : "no-store" });
	const origin = req.headers.get("origin");
	if (origin && ORIGINS.has(origin)) {
		headers.set("access-control-allow-origin", origin);
		headers.set("vary", "origin");
	}
	return new Response(JSON.stringify(body), { status, headers });
}

const cacheStore = (): Cache | undefined => (typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : undefined);

/** Cache API por chave normalizada (coordenada com 3 casas ≈ 100 m), 24 h. */
async function cached(key: string, ctx: { waitUntil(p: Promise<unknown>): void } | undefined, make: () => Promise<Response>): Promise<Response> {
	const cache = cacheStore();
	const req = new Request(`https://cache.heroidobairro.internal${key}`);
	const hit = await cache?.match(req);
	if (hit) return hit;
	const res = await make();
	if (cache && res.status === 200) {
		const put = cache.put(req, res.clone());
		ctx ? ctx.waitUntil(put) : await put;
	}
	return res;
}

const num = (v: string | null) => (v === null || v.trim() === "" ? Number.NaN : Number(v));

export async function lojasRoute(req: Request, env: { GOOGLE_PLACES_API_KEY?: string }, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
	const url = new URL(req.url);
	const lat = num(url.searchParams.get("lat"));
	const lon = num(url.searchParams.get("lon"));
	const r = Math.round(Math.min(1000, Math.max(100, num(url.searchParams.get("r")) || 600)));
	if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ error: "lat e lon" }, req, 400);
	if (!allow(req.headers.get("cf-connecting-ip") ?? "local")) return json({ error: "devagar" }, req, 429);
	const la = lat.toFixed(3);
	const lo = lon.toFixed(3);
	const res = await cached(`/lojas/${la},${lo},${r}`, ctx, async () => {
		try {
			const shops = await lojasNear(Number(la), Number(lo), r);
			return json({ center: [Number(la), Number(lo)], r, source: "osm", shops }, req, 200, DAY);
		} catch (err) {
			console.error("api/lojas: overpass", { err: String(err) });
			return json({ error: "fonte indisponível" }, req, 502);
		}
	});
	// A resposta do cache pode ter sido gravada pra outra origem: recalcula o CORS.
	return withCors(res, req);
}

export async function geoRoute(req: Request, env: { GOOGLE_PLACES_API_KEY?: string }, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
	const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
	if (q.length < 3 || q.length > 120) return json({ lat: null }, req);
	if (!allow(req.headers.get("cf-connecting-ip") ?? "local")) return json({ error: "devagar" }, req, 429);
	const key = `/geo/${encodeURIComponent(q.toLowerCase().replace(/\s+/g, " "))}`;
	const res = await cached(key, ctx, async () => {
		try {
			const hit = await geoLookup(env, q);
			return json(hit ?? { lat: null }, req, 200, DAY);
		} catch (err) {
			console.error("api/geo", { err: String(err) });
			return json({ error: "fonte indisponível" }, req, 502);
		}
	});
	return withCors(res, req);
}

function withCors(res: Response, req: Request): Response {
	const out = new Response(res.body, res);
	out.headers.delete("access-control-allow-origin");
	const origin = req.headers.get("origin");
	if (origin && ORIGINS.has(origin)) {
		out.headers.set("access-control-allow-origin", origin);
		out.headers.set("vary", "origin");
	}
	return out;
}
