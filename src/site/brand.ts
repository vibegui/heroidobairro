// The shop's brand, read from what it already shows: the Instagram profile picture (usually the
// logo), the facade (Google's first photo) and the newest posts. Colors come from an algorithm,
// never from the model: decode (pure JS, no canvas in a Worker), sample, cluster in OKLab, keep
// the chromatic clusters, rank by frequency × chroma. The logo weighs most.
import { decode as decodeJpeg } from "jpeg-js";
import { decode as decodePng } from "fast-png";
import { oklabToRgb, rgbToHex, rgbToOklab, hexToOklch } from "./color.ts";

export interface Palette {
	/** Brand colors, strongest first (#rrggbb). Empty when nothing chromatic was found. */
	colors: string[];
	/** The logo (or the facade) is black/white/gray only: a monochrome brand. */
	mono: boolean;
	/** Dominant neutral when mono (near-black or near-white), else undefined. */
	ink?: string;
}

// ---- decoding
export interface Pixels {
	width: number;
	height: number;
	/** RGBA, 8 bits. */
	data: Uint8Array;
}

/** JPEG or PNG bytes → RGBA. WebP and anything else: undefined (we skip it, never throw). */
export function decodeImage(bytes: Uint8Array): Pixels | undefined {
	try {
		if (bytes[0] === 0xff && bytes[1] === 0xd8) {
			const img = decodeJpeg(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 12, maxMemoryUsageInMB: 128 });
			return { width: img.width, height: img.height, data: img.data as Uint8Array };
		}
		if (bytes[0] === 0x89 && bytes[1] === 0x50) {
			const img = decodePng(bytes);
			const ch = img.channels;
			const src = img.data as Uint8Array | Uint16Array;
			const shift = img.depth === 16 ? 8 : 0;
			const out = new Uint8Array(img.width * img.height * 4);
			for (let i = 0, j = 0; i < img.width * img.height; i++, j += ch) {
				const v = (k: number) => (src[j + k]! >> shift) & 255;
				if (ch >= 3) [out[i * 4], out[i * 4 + 1], out[i * 4 + 2]] = [v(0), v(1), v(2)];
				else out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v(0);
				out[i * 4 + 3] = ch === 4 ? v(3) : ch === 2 ? v(1) : 255;
			}
			return { width: img.width, height: img.height, data: out };
		}
	} catch {
		return;
	}
}

/** `data:image/…;base64,…` → bytes. */
export function dataUrlBytes(url: string): Uint8Array | undefined {
	const m = /^data:image\/[a-z]+;base64,(.+)$/i.exec(url);
	if (!m) return;
	const bin = atob(m[1]!);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

// ---- palette
type Sample = { L: number; a: number; b: number; w: number };

/** Up to ~4096 opaque pixels on a grid (≈64×64), in OKLab. */
function samples(px: Pixels, weight: number, center = false): Sample[] {
	const step = Math.max(1, Math.floor(Math.sqrt((px.width * px.height) / 4096)));
	const out: Sample[] = [];
	for (let y = 0; y < px.height; y += step) {
		for (let x = 0; x < px.width; x += step) {
			const i = (y * px.width + x) * 4;
			if (px.data[i + 3]! < 128) continue; // transparent background of a PNG logo
			const [L, a, b] = rgbToOklab(px.data[i]!, px.data[i + 1]!, px.data[i + 2]!);
			// A photo's center matters more than its edges (sky, street).
			const dx = x / px.width - 0.5;
			const dy = y / px.height - 0.5;
			const w = center ? weight * (1.4 - Math.min(1, Math.hypot(dx, dy) * 1.6)) : weight;
			out.push({ L, a, b, w });
		}
	}
	return out;
}

/** Weighted k-means in OKLab, deterministic (seeded by sorted lightness). */
function kmeans(pts: Sample[], k: number): { L: number; a: number; b: number; w: number }[] {
	if (!pts.length) return [];
	const sorted = [...pts].sort((p, q) => p.L - q.L);
	let centers = Array.from({ length: Math.min(k, pts.length) }, (_, i) => {
		const p = sorted[Math.floor(((i + 0.5) / k) * sorted.length)]!;
		return { L: p.L, a: p.a, b: p.b, w: 0 };
	});
	for (let it = 0; it < 12; it++) {
		const acc = centers.map(() => ({ L: 0, a: 0, b: 0, w: 0 }));
		for (const p of pts) {
			let best = 0;
			let bd = Infinity;
			for (let c = 0; c < centers.length; c++) {
				const d = (p.L - centers[c]!.L) ** 2 + (p.a - centers[c]!.a) ** 2 + (p.b - centers[c]!.b) ** 2;
				if (d < bd) [bd, best] = [d, c];
			}
			const s = acc[best]!;
			s.L += p.L * p.w;
			s.a += p.a * p.w;
			s.b += p.b * p.w;
			s.w += p.w;
		}
		centers = acc.map((s, i) => (s.w ? { L: s.L / s.w, a: s.a / s.w, b: s.b / s.w, w: s.w } : { ...centers[i]!, w: 0 }));
	}
	return centers.filter((c) => c.w > 0);
}

const CHROMA_MIN = 0.045; // below: gray, white, black

/**
 * Brand palette from weighted images. `logo` first (weight 3), then facade/posts (weight 1, center
 * weighted). Clusters below CHROMA_MIN are neutrals; the rest are ranked by share × chroma, and
 * near-duplicate hues merged. A logo with no chromatic share ≥ 4% is a monochrome brand.
 */
export function paletteFrom(images: { px: Pixels; kind: "logo" | "photo" }[]): Palette {
	const logo = images.filter((i) => i.kind === "logo").flatMap((i) => samples(i.px, 3));
	const photos = images.filter((i) => i.kind === "photo").flatMap((i) => samples(i.px, 1, true));
	const all = [...logo, ...photos];
	if (!all.length) return { colors: [], mono: false };
	const total = all.reduce((s, p) => s + p.w, 0);
	const clusters = kmeans(all, 8).map((c) => ({ ...c, C: Math.hypot(c.a, c.b), share: c.w / total }));
	const chromatic = clusters.filter((c) => c.C >= CHROMA_MIN && c.L > 0.18 && c.L < 0.95 && c.share >= 0.02);

	if (logo.length) {
		const logoTotal = logo.reduce((s, p) => s + p.w, 0);
		const logoChroma = logo.filter((p) => Math.hypot(p.a, p.b) >= CHROMA_MIN && p.L > 0.18 && p.L < 0.95).reduce((s, p) => s + p.w, 0) / logoTotal;
		if (logoChroma < 0.04) {
			// Black/white logo: the ink is its darkest big cluster (or the lightest, on a dark logo).
			const neutrals = kmeans(logo, 3).sort((p, q) => q.w - p.w);
			const bg = neutrals[0]!;
			const ink = neutrals.find((n) => Math.abs(n.L - bg.L) > 0.3) ?? bg;
			return { colors: [], mono: true, ink: rgbToHex(...oklabToRgb(ink.L, ink.a, ink.b)) };
		}
	}

	const ranked = chromatic.sort((p, q) => q.share * q.C ** 1.2 - p.share * p.C ** 1.2);
	const picked: typeof ranked = [];
	for (const c of ranked) {
		const h = Math.atan2(c.b, c.a);
		const near = picked.some((p) => {
			const d = Math.abs(Math.atan2(Math.sin(h - Math.atan2(p.b, p.a)), Math.cos(h - Math.atan2(p.b, p.a))));
			return d < 0.35 && Math.abs(p.L - c.L) < 0.2;
		});
		if (!near) picked.push(c);
		if (picked.length === 4) break;
	}
	return { colors: picked.map((c) => rgbToHex(...oklabToRgb(c.L, c.a, c.b))), mono: false };
}

/** Primary = strongest brand color; accent = the next one with a clearly different hue. */
export function brandPair(p: Palette): { primary?: string; accent?: string } {
	if (p.mono) return { primary: p.ink };
	const [primary, ...rest] = p.colors;
	if (!primary) return {};
	const [, , H] = hexToOklch(primary);
	const accent = rest.find((c) => {
		const [, , h] = hexToOklch(c);
		return Math.abs(Math.atan2(Math.sin(h - H), Math.cos(h - H))) > 0.6;
	});
	return { primary, accent };
}

/**
 * Looks like a logo (not a selfie or a food photo): few colors, a flat dominant background.
 * Heuristic, used when the model didn't say.
 */
export function looksLikeLogo(px: Pixels): boolean {
	const s = samples(px, 1);
	if (s.length < 50) return false;
	const cl = kmeans(s, 6).sort((p, q) => q.w - p.w);
	const total = cl.reduce((a, c) => a + c.w, 0);
	const top2 = (cl[0]!.w + (cl[1]?.w ?? 0)) / total;
	return cl[0]!.w / total > 0.35 && top2 > 0.65;
}

// ---- fetching
const MAX_BYTES = 1_500_000;

/** https URL or data URL → bytes (≤1.5 MB, 4s). Undefined on anything odd. */
export async function imageBytes(src: string): Promise<Uint8Array | undefined> {
	if (src.startsWith("data:")) return dataUrlBytes(src);
	if (!/^https:\/\//.test(src)) return;
	try {
		const res = await fetch(src, { signal: AbortSignal.timeout(4_000) });
		if (!res.ok || !/^image\//.test(res.headers.get("content-type") ?? "")) return;
		const buf = new Uint8Array(await res.arrayBuffer());
		return buf.length <= MAX_BYTES ? buf : undefined;
	} catch {
		return;
	}
}

export interface BrandSources {
	logo?: string;
	facade?: string;
	posts?: string[];
}

/** Sources (URLs or data URLs) → palette + whether the profile picture looks like a logo. Never throws. */
export async function readBrand(src: BrandSources): Promise<{ palette: Palette; logoLooksLikeLogo: boolean }> {
	const load = async (u?: string) => (u ? decodeImage((await imageBytes(u)) ?? new Uint8Array()) : undefined);
	const [logo, facade, ...posts] = await Promise.all([load(src.logo), load(src.facade), ...(src.posts ?? []).slice(0, 2).map(load)]);
	const isLogo = !!logo && looksLikeLogo(logo);
	const images: { px: Pixels; kind: "logo" | "photo" }[] = [];
	if (logo) images.push({ px: logo, kind: isLogo ? "logo" : "photo" });
	if (facade) images.push({ px: facade, kind: "photo" });
	for (const p of posts) if (p) images.push({ px: p, kind: "photo" });
	return { palette: paletteFrom(images), logoLooksLikeLogo: isLogo };
}
