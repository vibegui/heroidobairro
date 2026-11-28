import { expect, test } from "bun:test";
import { PERSONALITIES } from "../src/site/personality.ts";
import { contrast, derivedColors, mix, normalizeTheme, renderPage } from "../src/site/render.ts";

// Brand colors that broke sites: yellow on white, pastels, dark-on-dark, neon, mid tones, Pet Fun's navy accent.
const NASTY: [string, string][] = [
	["#ffff00", "#ffffff"],
	["#ffd1dc", "#c1f0e0"],
	["#111111", "#0a0a0a"],
	["#39ff14", "#ff00ff"],
	["#777777", "#808080"],
	["#e85822", "#021e64"],
	["#46816e", "#d4aa6a"],
	["#00ffff", "#ffeb3b"],
];
const RAW = [
	{ background: "#000000", text: "#111111", muted: "#222222", surface: "#050505" },
	{ background: "#ffffff", text: "#eeeeee", muted: "#dddddd", surface: "#fafafa" },
	{ background: "#7f7f7f", text: "#808080", muted: "#888888" },
	{ background: "#fff6e0", text: "#17130f", primaryContrast: "#fff000" },
];

/** Every foreground/background pair the site CSS puts text (4.5) or UI (3) on. */
function pairs(theme: any): [string, string, string, number][] {
	const t = normalizeTheme(theme);
	const d = derivedColors(t);
	const tint = mix(t.background, t.primary, 0.07);
	const out: [string, string, string, number][] = [];
	for (const [n, bg] of [["bg", t.background], ["surface", t.surface], ["tint", tint], ["wash", d.wash]] as const) {
		out.push([`text/${n}`, t.text, bg, 7], [`muted/${n}`, t.muted, bg, 4.5]);
		if (n !== "wash") out.push([`accentInk/${n}`, d.accentInk, bg, 4.5], [`primaryInk/${n}`, d.primaryInk, bg, 4.5]);
	}
	out.push(
		["primaryContrast/primary", t.primaryContrast!, t.primary, 4.5],
		["accentContrast/accent", d.accentContrast, t.accent, 4.5],
		["bg/text (dark footer, boards)", t.background, t.text, 4.5],
		["accentOnText/text", d.accentOnText, t.text, 4.5],
		["primary/bg (buttons, focus)", t.primary, t.background, 3],
		["primary/surface", t.primary, t.surface, 3],
	);
	return out;
}

test("contrast: every text/UI pair meets WCAG AA for nasty palettes, in every personality", () => {
	const themes: any[] = [...RAW];
	for (const [primary, accent] of NASTY) {
		themes.push({ primary, accent }, { primary, accent, background: "#121212", text: "#1a1a1a" });
		for (const personality of Object.keys(PERSONALITIES)) themes.push({ personality, primary, accent });
	}
	const fails: string[] = [];
	for (const theme of themes) for (const [name, fg, bg, min] of pairs(theme)) if (contrast(fg, bg) < min) fails.push(`${JSON.stringify(theme)} ${name}: ${fg} on ${bg} = ${contrast(fg, bg).toFixed(2)} < ${min}`);
	expect(fails).toEqual([]);
});

test("contrast: brand hue survives the fix (lightness moves, not the color)", () => {
	const t = normalizeTheme({ personality: "feira", primary: "#ffff00" });
	expect(t.primary).not.toBe("#ffff00");
	const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(t.primary.slice(i, i + 2), 16));
	expect(r! > b! && g! > b!).toBe(true); // still a yellow/olive, not black
});

test("contrast: the derived vars reach the CSS", async () => {
	const html = await renderPage({ name: "x", __resolveType: "website/pages/Page.tsx", path: "/", seo: { __resolveType: "website/sections/Seo/SeoV2.tsx", title: "x", description: "x", noIndexing: true }, theme: { primary: "#ffff00" }, sections: [] });
	for (const v of ["--accent-contrast:", "--accent-ink:#", "--primary-ink:#", "--accent-on-text:#", "--wash:#"]) expect(html).toContain(v);
});
