// /lab/componentes/marca: the brand reading at work on example shops. For each one, the logo and a
// post (public/assets/lab/) are decoded here, the palette extracted (src/site/brand.ts) and the
// offline template renders the site with those colors and the logo. Businesses are illustrative.
import { Hono } from "hono";
import type { Env } from "../db.ts";
import { decodeImage, looksLikeLogo, type Palette, paletteFrom, type Pixels } from "./brand.ts";
import { type SiteInput, template } from "./generate.ts";
import { renderPage } from "./render.ts";

const SHOPS: Record<string, { label: string; logo: string; post: string; input: SiteInput }> = {
	estrela: {
		label: "Padaria Estrela · logo vermelho com estrela",
		logo: "/assets/lab/logo-estrela.png",
		post: "/assets/lab/post-estrela.jpg",
		input: {
			name: "Padaria Estrela",
			category: "Padaria",
			neighborhood: "Méier",
			address: "R. Dias da Cruz, 120 · Méier",
			whatsapp: "(21) 99123-4567",
			rating: 4.7,
			reviews: 312,
			hours: [{ days: "Todos os dias", time: "6h às 20h" }],
		},
	},
	zeca: {
		label: "Bar do Zeca · listras verde e amarelo",
		logo: "/assets/lab/logo-zeca.png",
		post: "/assets/lab/post-zeca.jpg",
		input: {
			name: "Bar do Zeca",
			category: "Bar",
			neighborhood: "Grajaú",
			address: "Praça Edmundo Rêgo, 12 · Grajaú",
			whatsapp: "(21) 98120-4433",
			rating: 4.5,
			reviews: 189,
			hours: [{ days: "Terça a domingo", time: "17h à 1h" }],
		},
	},
	linho: {
		label: "Ateliê Linho · logo preto e branco",
		logo: "/assets/lab/logo-linho.png",
		post: "/assets/lab/post-linho.jpg",
		input: {
			name: "Ateliê Linho",
			category: "Loja de roupas",
			neighborhood: "Vila Isabel",
			address: "R. Teodoro da Silva, 301 · Vila Isabel",
			whatsapp: "(21) 98877-6543",
			hours: [{ days: "Segunda a sábado", time: "10h às 19h" }],
		},
	},
};

async function asset(env: Env, origin: string, path: string): Promise<Pixels | undefined> {
	try {
		const res = env.ASSETS ? await env.ASSETS.fetch(new Request(new URL(path, origin))) : await fetch(new URL(path, origin));
		if (!res.ok) return;
		return decodeImage(new Uint8Array(await res.arrayBuffer()));
	} catch {
		return;
	}
}

/** The shop's input with what the brand reading finds (the same fields src/brand.ts fills in production). */
async function branded(env: Env, origin: string, key: string): Promise<{ input: SiteInput; palette: Palette; isLogo: boolean }> {
	const shop = SHOPS[key] ?? SHOPS.estrela!;
	const [logo, post] = await Promise.all([asset(env, origin, shop.logo), asset(env, origin, shop.post)]);
	const isLogo = !!logo && looksLikeLogo(logo);
	const palette = paletteFrom([...(logo ? [{ px: logo, kind: isLogo ? ("logo" as const) : ("photo" as const) }] : []), ...(post ? [{ px: post, kind: "photo" as const }] : [])]);
	const input: SiteInput = {
		...shop.input,
		photoUrl: shop.post,
		brandColors: palette.mono && palette.ink ? [palette.ink] : palette.colors,
		brandMono: palette.mono || undefined,
		logoUrl: shop.logo,
		logoLooksLikeLogo: isLogo,
	};
	return { input, palette, isLogo };
}

export const marca = new Hono<{ Bindings: Env }>();

marca.get("/render", async (c) => {
	const { input } = await branded(c.env, new URL(c.req.url).origin, c.req.query("loja") ?? "estrela");
	return c.html(await renderPage(template(input)));
});

marca.get("/", async (c) => {
	const origin = new URL(c.req.url).origin;
	const token = c.req.query("token");
	const tq = token ? `&token=${encodeURIComponent(token)}` : "";
	const rows = await Promise.all(
		Object.entries(SHOPS).map(async ([k, s]) => {
			const { palette, isLogo, input } = await branded(c.env, origin, k);
			const page = template(input);
			const t = page.theme!;
			const sw = (hex: string, label: string) => `<span class="sw"><i style="background:${hex}"></i>${label} ${hex}</span>`;
			return `<section><div class="meta"><img src="${s.logo}" alt=""><img src="${s.post}" alt=""><div><h2>${s.label}</h2>
<p>Lido: ${palette.mono ? `marca monocromática ${sw(palette.ink ?? "#000000", "tinta")}` : palette.colors.map((x, i) => sw(x, i ? "" : "principal")).join(" ")}</p>
<p>No site: ${sw(t.primary!, "primary")} ${sw(t.accent!, "accent")} · personalidade <b>${t.personality ?? "—"}</b> · logo no topo: <b>${isLogo ? "sim" : "não"}</b></p></div></div>
<iframe loading="lazy" src="/lab/componentes/marca/render?loja=${k}${tq}"></iframe></section>`;
		}),
	);
	return c.html(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Marca · Herói do Bairro</title>
<style>body{margin:0;padding:24px;background:#f6f3ee;color:#16130f;font:14px/1.5 ui-sans-serif,system-ui,sans-serif}h1{font-size:17px;margin:0 0 20px}section{margin-bottom:36px}.meta{display:flex;gap:16px;align-items:center;margin-bottom:12px}.meta img{width:84px;height:84px;object-fit:cover;border-radius:6px;border:1px solid #e4ded4}h2{font-size:15px;margin:0 0 4px}p{margin:2px 0;color:#4a443c}.sw{display:inline-flex;align-items:center;gap:6px;margin-right:10px;font:12px ui-monospace,monospace}.sw i{width:16px;height:16px;border-radius:4px;border:1px solid #0002}iframe{width:100%;height:640px;border:1px solid #e4ded4;border-radius:8px;background:#fff}</style></head>
<body><h1>Marca da loja: cores lidas do logo e dos posts → site</h1>${rows.join("")}</body></html>`);
});
