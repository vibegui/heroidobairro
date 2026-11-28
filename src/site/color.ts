// OKLab / OKLCH helpers (Björn Ottosson's OKLab). sRGB channels 0..255, hex #rrggbb.
// Used to read brand colors (brand.ts) and to move a brand color's lightness without
// changing its hue (render.ts), so the brand stays recognisable after contrast fixes.
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
	const [R, G, B] = [lin(r / 255), lin(g / 255), lin(b / 255)];
	const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
	const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
	const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
	return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
	const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
	const B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
	return [R, G, B].map((c) => Math.round(Math.min(1, Math.max(0, gam(c))) * 255)) as [number, number, number];
}

export const hexToRgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
export const rgbToHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

export function hexToOklch(h: string): [number, number, number] {
	const [L, a, b] = rgbToOklab(...hexToRgb(h));
	return [L, Math.hypot(a, b), Math.atan2(b, a)];
}

export function oklchToHex(L: number, C: number, H: number): string {
	// Out of gamut: drop chroma until it fits, keeping L and the hue (the brand's).
	for (let c = C; c >= 0; c -= 0.005) {
		const a = c * Math.cos(H);
		const b = c * Math.sin(H);
		const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
		const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
		const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
		const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
		if (rgb.every((v) => v >= -0.001 && v <= 1.001)) return rgbToHex(...oklabToRgb(L, a, b));
	}
	return rgbToHex(...oklabToRgb(L, 0, 0));
}

/** Same hue and chroma, lightness moved one step toward `dir` (−1 darker, +1 lighter). */
export const shiftL = (h: string, dir: -1 | 1, step = 0.04) => {
	const [L, C, H] = hexToOklch(h);
	return oklchToHex(Math.min(0.98, Math.max(0.05, L + dir * step)), C, H);
};

