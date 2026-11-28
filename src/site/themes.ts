// Named theme presets per kind of business. Plain Theme tokens (render.ts normalizes them), so the
// model can still pick its own; these are the starting points the lab, the offline template and the
// Site Editor can offer. Fonts must be in HEADING_FONTS / BODY_FONTS.
import type { Theme } from "./render.ts";

export interface Preset {
	label: string;
	/** Which kinds of business it suits (shown in the lab). */
	fits: string;
	theme: Theme;
}

export const THEMES = {
	orla: {
		label: "Orla",
		fits: "restaurante, quiosque, bar de praia",
		theme: {
			primary: "#0e5a6f",
			accent: "#f4b23e",
			background: "#fbf7ef",
			surface: "#ffffff",
			text: "#16242a",
			muted: "#566a70",
			radius: 14,
			fontHeading: "Bricolage Grotesque",
			fontBody: "DM Sans",
			spacing: "airy",
		},
	},
	padaria: {
		label: "Padaria",
		fits: "padaria, café, confeitaria, lanchonete",
		theme: {
			primary: "#7a3414",
			accent: "#e9a23b",
			background: "#fbf4ea",
			surface: "#fffcf7",
			text: "#2b1b10",
			muted: "#6b5646",
			radius: 10,
			fontHeading: "Fraunces",
			fontBody: "Nunito Sans",
			spacing: "normal",
		},
	},
	salao: {
		label: "Salão",
		fits: "salão, barbearia, estética, manicure",
		theme: {
			primary: "#2f2433",
			accent: "#c99a7a",
			background: "#f8f4f1",
			surface: "#ffffff",
			text: "#221b24",
			muted: "#6a6068",
			radius: 4,
			fontHeading: "Playfair Display",
			fontBody: "Manrope",
			spacing: "airy",
		},
	},
	boteco: {
		label: "Boteco",
		fits: "boteco, pizzaria, hamburgueria, açaí",
		theme: {
			primary: "#c0262d",
			accent: "#ffcc29",
			background: "#fff8ec",
			surface: "#ffffff",
			text: "#1a1410",
			muted: "#62564c",
			radius: 6,
			fontHeading: "Archivo",
			fontBody: "Work Sans",
			spacing: "compact",
		},
	},
} satisfies Record<string, Preset>;

export type ThemeName = keyof typeof THEMES;
