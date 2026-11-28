export interface Props {
	/**
	 * @title HTML
	 * @format textarea
	 */
	html: string;
	/**
	 * @title CSS (só variáveis do tema: var(--primary)…)
	 * @format textarea
	 */
	css?: string;
}

/**
 * Escape hatch for what the library doesn't cover. Rendered inside its own scope; render.ts runs
 * sanitizeHtml first. CSS is nested under the section, and color literals/url()/@import are dropped,
 * so it can only use the theme variables.
 */
export default function Custom({ html, css }: Props) {
	const id = `cx-${hash(html + (css ?? ""))}`;
	const scoped = sanitizeCss(css);
	return (
		<section id={id} class="cx">
			{scoped && <style>{`#${id}{${scoped}}`}</style>}
			<div class="wrap" dangerouslySetInnerHTML={{ __html: html }} />
		</section>
	);
}

export const css = `.cx{padding:calc(var(--space)*8) 0}`;

const hash = (s: string) => {
	let h = 5381;
	for (let i = 0; i < s.length; i++) h = Math.imul(h, 33) ^ s.charCodeAt(i);
	return (h >>> 0).toString(36);
};

const COLOR_WORD = String.raw`(?<![\w-])(?:white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|brown|navy|teal|gold|silver|maroon|olive|lime|aqua|fuchsia|beige|crimson|coral|salmon|violet|indigo|tan|khaki)(?![\w-])`;
const LITERAL = new RegExp(String.raw`[^{};]*(?:#[0-9a-f]{3,8}(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|${COLOR_WORD})[^{};]*;?`, "gi");

/** Theme-variables-only CSS: no closing tags, imports, external urls or color literals. */
export function sanitizeCss(css = ""): string {
	return css
		.replace(/<\/?\s*style|<!--|-->|</gi, "")
		.replace(/@import[^;]*;?/gi, "")
		.replace(/url\([^)]*\)/gi, "none")
		.replace(/expression\s*\(/gi, "")
		.replace(LITERAL, "")
		.slice(0, 8000);
}

const URL_ATTR = /^(href|src|action|formaction|xlink:href|poster|data|background)$/i;

/** Drop scripts, embeds, forms, inline handlers/styles, js: urls, and iframes other than Google Maps. */
export async function sanitizeHtml(html = ""): Promise<string> {
	const rw = new HTMLRewriter()
		.on("script,style,link,meta,base,object,embed,frame,frameset,form,input,button,textarea,select,noscript,template,foreignObject", {
			element: (e) => void e.remove(),
		})
		.on("iframe", {
			element: (e) => {
				if (!/^https:\/\/(www\.)?google\.com\/maps[/?]/.test(e.getAttribute("src") ?? "")) e.remove();
			},
		})
		.on("*", {
			element: (e) => {
				for (const [name, value] of [...e.attributes]) {
					if (/^on/i.test(name) || name === "style" || name === "srcdoc" || (URL_ATTR.test(name) && !/^\s*(https:|#|mailto:|tel:)/i.test(value)))
						e.removeAttribute(name);
				}
			},
		});
	return (await rw.transform(new Response(html.slice(0, 30_000))).text()).trim();
}
