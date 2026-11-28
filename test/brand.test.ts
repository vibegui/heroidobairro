import { afterEach, expect, test } from "bun:test";
import { encode as encodePng } from "fast-png";
import { encode as encodeJpeg } from "jpeg-js";
import { brandKey, brandInput, loadBrand, saveBrand, withBrand } from "../src/brand.ts";
import { ensureSchema } from "../src/db.ts";
import { decodeImage, looksLikeLogo, type Pixels, paletteFrom, readBrand } from "../src/site/brand.ts";
import { hexToOklch } from "../src/site/color.ts";
import { assemble, brandTheme, type SiteInput, template } from "../src/site/generate.ts";
import { normalizeTheme, renderPage } from "../src/site/render.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

/** w×h RGBA image painted by `f(x, y) → [r, g, b, a?]`. */
function paint(w: number, h: number, f: (x: number, y: number) => number[]): Pixels {
	const data = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const [r, g, b, a = 255] = f(x, y);
			data.set([r!, g!, b!, a], (y * w + x) * 4);
		}
	return { width: w, height: h, data };
}

const RED = [200, 30, 40];
const WHITE = [255, 255, 255];
const BLACK = [20, 20, 20];
const YELLOW = [245, 195, 30];
// A round red badge on white with a yellow bar: a typical shop logo.
const logo = paint(96, 96, (x, y) => {
	const d = Math.hypot(x - 48, y - 48);
	if (d < 38 && Math.abs(y - 48) < 6) return YELLOW;
	return d < 38 ? RED : WHITE;
});
const pngBytes = (px: Pixels) => encodePng({ width: px.width, height: px.height, data: px.data, channels: 4, depth: 8 });
const dataUrl = (bytes: Uint8Array, type: string) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
const hue = (hex: string) => (hexToOklch(hex)[2] * 180) / Math.PI;

test("palette: a red-and-white logo → red first, yellow as a second hue, white dropped", () => {
	const p = paletteFrom([{ px: logo, kind: "logo" }]);
	expect(p.mono).toBe(false);
	expect(p.colors.length).toBeGreaterThanOrEqual(2);
	const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(p.colors[0]!.slice(i, i + 2), 16));
	expect(r!).toBeGreaterThan(150);
	expect(g!).toBeLessThan(80);
	expect(b!).toBeLessThan(90);
	expect(p.colors.some((c) => Math.abs(hue(c) - hue("#f5c31e")) < 15)).toBe(true);
	expect(p.colors.every((c) => hexToOklch(c)[1] > 0.04)).toBe(true); // no white/gray in the brand colors
});

test("palette: a black-and-white logo is a monochrome brand with a dark ink", () => {
	const bw = paint(80, 80, (x, y) => (Math.abs(x - 40) < 18 && Math.abs(y - 40) < 18 ? BLACK : WHITE));
	const p = paletteFrom([{ px: bw, kind: "logo" }]);
	expect(p.mono).toBe(true);
	expect(p.colors).toEqual([]);
	expect(hexToOklch(p.ink!)[0]).toBeLessThan(0.35);
	expect(brandTheme({ name: "X", brandColors: [p.ink!], brandMono: true })).toEqual({ primary: p.ink });
});

test("palette: transparent PNG background ignored; logo heuristic; JPEG and PNG both decode", () => {
	const transparent = paint(64, 64, (x, y) => (Math.hypot(x - 32, y - 32) < 20 ? RED : [0, 0, 0, 0]));
	expect(paletteFrom([{ px: transparent, kind: "logo" }]).colors[0]).toBeDefined();
	expect(looksLikeLogo(logo)).toBe(true);
	const noisy = paint(64, 64, (x, y) => [(x * 37 + y * 11) % 255, (x * 7 + y * 53) % 255, (x * 91 + y * 3) % 255]);
	expect(looksLikeLogo(noisy)).toBe(false);
	const jpg = encodeJpeg({ width: logo.width, height: logo.height, data: Buffer.from(logo.data) }, 90).data;
	expect(decodeImage(new Uint8Array(jpg))?.width).toBe(96);
	expect(decodeImage(pngBytes(logo))?.height).toBe(96);
	expect(decodeImage(new Uint8Array([0x52, 0x49, 0x46, 0x46]))).toBeUndefined(); // webp/other: skipped, no throw
});

test("readBrand: data URL logo + unreachable facade → still the logo's palette, never throws", async () => {
	globalThis.fetch = (async () => {
		throw new Error("offline");
	}) as unknown as typeof fetch;
	const r = await readBrand({ logo: dataUrl(pngBytes(logo), "image/png"), facade: "https://lh3.googleusercontent.com/p/1" });
	expect(r.logoLooksLikeLogo).toBe(true);
	expect(r.palette.colors.length).toBeGreaterThan(0);
	expect(await readBrand({})).toEqual({ palette: { colors: [], mono: false }, logoLooksLikeLogo: false });
});

test("theme: brand colors beat the model's, keep their hue after the contrast fix", () => {
	const input: SiteInput = { name: "Padaria Estrela", category: "Padaria", brandColors: ["#f5c31e", "#1e3a8a"] };
	const theme = brandTheme(input);
	expect(theme).toEqual({ primary: "#f5c31e", accent: "#1e3a8a" });
	// A light yellow on a light paper fails contrast: it gets darker, the hue stays yellow.
	const t = normalizeTheme({ personality: "classico", primary: "#000000", ...theme });
	expect(t.primary).not.toBe("#f5c31e");
	expect(Math.abs(hue(t.primary) - hue("#f5c31e"))).toBeLessThan(12);
	// Same-hue extras don't become the accent.
	expect(brandTheme({ name: "X", brandColors: ["#c81e28", "#e0303a"] })).toEqual({ primary: "#c81e28" });
});

test("assemble: with brand data → brand colors, logo in the header, Instagram posts as photos; without → unchanged", async () => {
	const base: SiteInput = { name: "Bar do Zeca", category: "Bar", photoUrl: "https://lh3.googleusercontent.com/p/1", whatsapp: "21999990000" };
	const draft = { theme: { personality: "boteco", primary: "#0d6a48", accent: "#f2c230" }, sections: [{ __resolveType: "site/sections/Hero.tsx", title: "Chope gelado" }] };
	const plain = assemble(base, draft);
	expect(plain.theme?.primary).toBe(normalizeTheme(draft.theme).primary);
	expect(plain.sections[0]!.logo).toBeUndefined();

	const branded = assemble(
		{
			...base,
			brandColors: ["#b3261e", "#f6c544"],
			logoUrl: "https://heroidobairro.com.br/m/0123456789abcdef0123/logo.png",
			logoLooksLikeLogo: true,
			instagramPosts: ["https://heroidobairro.com.br/m/0123456789abcdef0123/post-0.jpg"],
		},
		draft,
	);
	expect(Math.abs(hue(branded.theme!.primary!) - hue("#b3261e"))).toBeLessThan(12);
	expect(branded.sections[0]!.logo).toBe("https://heroidobairro.com.br/m/0123456789abcdef0123/logo.png");
	// The model saying "not a logo" wins over the heuristic.
	expect(assemble({ ...base, logoUrl: "https://x.com/l.png", logoLooksLikeLogo: true }, { ...draft, logo: false }).sections[0]!.logo).toBeUndefined();
	const html = await renderPage(branded);
	expect(html).toContain('class="logo-img"');
	// Offline template also takes the brand colors.
	const t = template({ ...base, brandColors: ["#1e3a8a"] });
	expect(Math.abs(hue(t.theme!.primary!) - hue("#1e3a8a"))).toBeLessThan(12);
});

test("saveBrand → loadBrand → withBrand: images to R2, palette to D1, site input enriched", async () => {
	const DB = fakeD1();
	await ensureSchema(DB);
	const puts: Record<string, Uint8Array> = {};
	const SITES = { put: async (k: string, v: Uint8Array) => void (puts[k] = v), get: async () => null, head: async () => null } as any;
	const env = { DB, SITES } as any;
	globalThis.fetch = (async () => new Response("no", { status: 404 })) as unknown as typeof fetch;
	const b = { name: "Padaria Estrela", address: "R. Dias da Cruz, 100 - Méier", photoUrl: "https://lh3.googleusercontent.com/p/1" };
	const ig = { handle: "padariaestrela", via: "site" as const, followers: 1200, photo: dataUrl(pngBytes(logo), "image/png"), postImages: [dataUrl(pngBytes(logo), "image/png")], bio: "Pão quentinho desde 1980" };

	const saved = await saveBrand(env, b, ig);
	const key = await brandKey(b);
	expect(Object.keys(puts).sort()).toEqual([`brands/${key}/logo.png`, `brands/${key}/post-0.png`]);
	expect(saved?.logo).toBe(`https://heroidobairro.com.br/m/${key}/logo.png`);
	expect(saved?.colors.length).toBeGreaterThan(0);
	expect((await loadBrand(env, b))?.handle).toBe("padariaestrela");

	const input = await withBrand(env, b, { name: b.name, address: b.address });
	expect(input).toMatchObject({ instagram: "padariaestrela", logoUrl: saved!.logo, logoLooksLikeLogo: true, instagramFollowers: 1200, instagramBio: "Pão quentinho desde 1980" });
	expect(input.brandColors?.[0]).toBe(saved!.colors[0]!);

	// Never in a raio-x, facade unreachable: the input goes through untouched.
	const other = { name: "Chaveiro Central", photoUrl: "https://lh3.googleusercontent.com/p/9" };
	expect(await withBrand(env, other, { name: other.name })).toEqual({ name: other.name });
	expect(brandInput({ colors: [], mono: false })).toEqual({
		instagram: undefined,
		brandColors: undefined,
		brandMono: undefined,
		logoUrl: undefined,
		logoLooksLikeLogo: undefined,
		instagramPosts: undefined,
		instagramFollowers: undefined,
		instagramBio: undefined,
	});
	// The current site's content (raio-x, Firecrawl) rides along: its text for the copy, its WhatsApp.
	const content = { url: "https://estrela.com.br/", text: "Pão quentinho desde 1980.", whatsapp: "5521988887777" };
	await saveBrand(env, b, ig, undefined, content);
	expect(await withBrand(env, b, { name: b.name, address: b.address })).toMatchObject({ currentSite: content, whatsapp: "5521988887777" });
});

test("/m/<key>/<file> serves brand images from R2, rejects anything else", async () => {
	const { default: app } = await import("../src/index.ts");
	const key = "0123456789abcdef0123";
	const SITES = {
		get: async (k: string) => (k === `brands/${key}/logo.png` ? { body: pngBytes(logo), httpMetadata: { contentType: "image/png" }, httpEtag: '"e"' } : null),
	};
	const env = { DB: fakeD1(), SITES } as any;
	const get = (url: string) => app.fetch(new Request(url), env, { waitUntil() {}, passThroughOnException() {} } as any);
	const ok = await get(`https://heroidobairro.com.br/m/${key}/logo.png`);
	expect(ok.status).toBe(200);
	expect(ok.headers.get("content-type")).toBe("image/png");
	expect((await get(`https://padaria.heroidobairro.com.br/m/${key}/logo.png`)).status).toBe(200);
	expect((await get(`https://heroidobairro.com.br/m/${key}/x.gif`)).status).toBe(404);
	expect((await get(`https://heroidobairro.com.br/m/nope/logo.png`)).status).toBe(404);
});
