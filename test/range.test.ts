import { expect, test } from "bun:test";
import { assemble, brandTheme, type SiteInput, suggestDirections, template } from "../src/site/generate.ts";
import { grammarFor, PERSONALITIES, PERSONALITY_NAMES } from "../src/site/personality.ts";
import { renderPage } from "../src/site/render.ts";

const photos = ["https://x/1.jpg", "https://x/2.jpg", "https://x/3.jpg", "https://x/4.jpg", "https://x/5.jpg", "https://x/6.jpg"];
const bar: SiteInput = { name: "Telão Bar", category: "Bar", photoUrl: photos[0], photos, whatsapp: "21999998888", rating: 4.5, reviews: 300, address: "Rua A, 1" };

test("range: every direction has a voice, a known grammar and renders a whole page", async () => {
	for (const n of PERSONALITY_NAMES) {
		const l = grammarFor(n, bar.name); // the grammar for THIS business (variants rotated by name)
		expect(PERSONALITIES[n].voice.length).toBeGreaterThan(20);
		expect(l.order[0]).toBe("Hero");
		const page = assemble(bar, { theme: { personality: n }, sections: l.order.map((s) => ({ __resolveType: `site/sections/${s}.tsx`, ...(s === "Marquee" && { items: ["Karaokê", "Jogo no telão"] }) })) });
		// The grammar fills the variants the draft left out.
		for (const s of page.sections) {
			const name = s.__resolveType.replace(/^site\/sections\/|\.tsx$/g, "");
			if (name !== "Hero" && l.variants[name]) expect(`${name}:${s.variant}`).toBe(`${name}:${l.variants[name]}`);
		}
		expect((await renderPage(page)).length).toBeGreaterThan(5000);
	}
});

test("range: poster and collage heroes survive the photo rule; split still becomes photo", () => {
	const hero = (variant: string) => assemble(bar, { sections: [{ __resolveType: "site/sections/Hero.tsx", variant, title: "Karaokê toda noite" }] }).sections[1]!;
	expect(hero("poster").variant).toBe("poster");
	expect(hero("collage").variant).toBe("collage");
	expect(hero("collage").photo2).toBe(photos[2]);
	expect(hero("poster").photo2).toBeUndefined();
	expect(hero("split").variant).toBe("photo");
});

test("range: marquee renders facts as a looping band, still and wrapped with reduced motion, nothing when empty", async () => {
	const page = assemble(bar, { sections: [{ __resolveType: "site/sections/Marquee.tsx", variant: "outline", items: ["Karaokê toda noite", "Jogo no telão", "x".repeat(60)] }] });
	const html = await renderPage(page);
	expect(html).toContain('class="mq mq-outline"');
	expect(html).toContain("Karaokê toda noite");
	expect(html).not.toContain("x".repeat(60)); // over 40 chars: dropped
	expect(html).toContain("prefers-reduced-motion:reduce");
	expect(assemble(bar, { sections: [{ __resolveType: "site/sections/Marquee.tsx", items: [] }] }).sections.some((s) => s.__resolveType.endsWith("Marquee.tsx"))).toBe(false);
});

test("range: muddy brand colors (beige, khaki, near-white) don't become the brand; real ones do", () => {
	expect(brandTheme({ name: "X", brandColors: ["#918653", "#f4dea3", "#fafafa"] })).toEqual({});
	expect(brandTheme({ name: "X", brandColors: ["#ddd19b", "#c8201e"] })).toEqual({ primary: "#c8201e" });
	expect(brandTheme({ name: "X", brandMono: true, brandColors: ["#fafafa"] })).toEqual({});
});

test("range: suggestions and offline looks spread over directions instead of one per category", () => {
	const names = ["Bar do Zé", "Bar Brasil", "Boteco Amarelinho", "Bar Luiz", "Telão Bar", "Bar da Praça", "Chopp do Gordo", "Bar Pavão"];
	const firsts = new Set(names.map((n) => suggestDirections({ name: n, category: "Bar" })[0]));
	expect(firsts.size).toBeGreaterThanOrEqual(3);
	for (const n of names) expect(suggestDirections({ name: n, category: "Bar" })).toHaveLength(3);
	const looks = new Set(names.map((n) => template({ ...bar, name: n }).theme!.personality));
	expect(looks.size).toBeGreaterThanOrEqual(3);
});

test("range: a wall needs 3 quotes, else the spotlight leads with a quote short enough for display size", async () => {
	const long = "Muito bom ".repeat(40).trim();
	const page = assemble({ ...bar, quotes: [{ text: long, author: "Ana" }, { text: "Chope gelado e karaokê até tarde, voltarei.", author: "Bia" }] }, {
		sections: [{ __resolveType: "site/sections/Reviews.tsx", variant: "wall" }],
	});
	const html = await renderPage(page);
	expect(html).toContain("rv-v-spotlight");
	expect(html).toMatch(/<figure class="rv-big"><blockquote[^>]*>Chope gelado/);
});

test("range: one direction, different layouts per business (grammarFor rotates variants and extras, stable per name)", () => {
	for (const n of PERSONALITY_NAMES) {
		const names = ["Padaria Estrela", "Tasca do Manuel", "Bar do Zé", "Ateliê Linho", "Quiosque 9", "Casa Rosa", "Pet Fun", "Banca Real"];
		const layouts = new Set(names.map((x) => JSON.stringify(grammarFor(n, x))));
		expect(layouts.size).toBeGreaterThan(1);
		expect(grammarFor(n, "Bar do Zé")).toEqual(grammarFor(n, "Bar do Zé"));
		for (const x of names) expect(grammarFor(n, x).order[0]).toBe("Hero");
	}
});

test("range: the second version comes from the other register (quiet vs expressive) when the kind has one", async () => {
	const { secondDirections } = await import("../src/site/generate.ts");
	const { QUIET } = await import("../src/site/personality.ts");
	for (const [name, category] of [["Pet Fun", "Pet shop"], ["Boteco Belmonte", "Bar"], ["SO_Lo", "Café e brunch"], ["Salão Elza Pontes", "Salão de beleza"], ["Padaria Estrela", "Padaria"]]) {
		const first = suggestDirections({ name, category })[0]!;
		const second = secondDirections({ name, category });
		expect(second).not.toContain(first);
		expect(QUIET.has(second[0]!)).not.toBe(QUIET.has(first));
	}
});
